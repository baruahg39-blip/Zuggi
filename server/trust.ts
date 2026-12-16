import express from 'express';
import crypto from 'crypto';
import {
  getSupabaseClient,
  findSupabaseBookingById,
  findSupabaseUserById,
  findSupabaseVehiclesByOwner,
  verifyAdminTokenFromReq,
  verifyUserTokenFromReq,
  isCsrfSafeMutation,
  type UserSessionInfo
} from './supabase.js';
import {
  normalizeVehicleNumber,
  isValidVehicleNumber,
  VEHICLE_NUMBER_FORMAT_ERROR
} from './vehicleNumber.js';
import { createLazyRateLimiter } from './security.js';

const trustActionRateLimiter = createLazyRateLimiter({
  windowMs: 60 * 1000,
  limit: 25,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many verification requests. Please wait a minute and try again.' }
});

// =============================================================================
// Zuggi Trust, Retention & Anti-Disintermediation Backend Router
// Strictly additive module mounted at /api (routes under /api/trust/*)
// Never alters existing pricing, commission, gateway fee, refund, or Cashfree logic.
// =============================================================================

export type OtpType = 'trip_start' | 'delivery_confirm';
export type PartnerVerificationStatus =
  | 'unverified'
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'documents_required'
  | 'suspended';
export type PartnerTier = 'Standard Partner' | 'Trusted Partner' | 'Premium Partner';
export type ComplaintCategory =
  | 'Driver did not arrive'
  | 'Vehicle unavailable'
  | 'Driver cancelled'
  | 'Payment-related issue'
  | 'Delivery-related issue'
  | 'Other complaint';
export type ComplaintStatus = 'Open' | 'Under Review' | 'Resolved' | 'Rejected';

export const ALLOWED_COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  'Driver did not arrive',
  'Vehicle unavailable',
  'Driver cancelled',
  'Payment-related issue',
  'Delivery-related issue',
  'Other complaint'
];

export const ALLOWED_COMPLAINT_STATUSES: ComplaintStatus[] = [
  'Open',
  'Under Review',
  'Resolved',
  'Rejected'
];

export const BOOKING_PROTECTION_PROMISE =
  'Book through Zuggi for recorded bookings, verified partners, trip updates and customer support.';

export interface TrustProgramSettings {
  id: string;
  loyalty_enabled: boolean;
  loyalty_milestone_2_credit_inr: number;
  loyalty_milestone_5_credit_inr: number;
  loyalty_milestone_10_credit_inr: number;
  loyalty_milestone_10_label: string;
  loyalty_min_booking_value_inr: number;
  loyalty_max_redemption_per_booking_inr: number;
  customer_referral_enabled: boolean;
  customer_referral_reward_inr: number;
  customer_referral_min_booking_inr: number;
  customer_referral_max_reward_cap_inr: number;
  partner_referral_enabled: boolean;
  partner_referral_required_trips: number;
  partner_referral_benefit_label: string;
  partner_referral_credit_inr: number;
  partner_referral_max_reward_cap_inr: number;
  trusted_min_completed_trips: number;
  trusted_min_rating: number;
  trusted_min_completion_rate: number;
  premium_min_completed_trips: number;
  premium_min_rating: number;
  premium_min_completion_rate: number;
  updated_by?: string | null;
  updated_at: string;
}

interface OtpRecord {
  id: string;
  booking_id: string;
  booking_reference: string;
  otp_type: OtpType;
  otp_hash: string;
  otp_salt: string;
  status: 'active' | 'verified' | 'expired' | 'locked' | 'invalidated';
  attempts: number;
  max_attempts: number;
  expires_at: string;
  delivery_channel: 'sms' | 'in_app_authenticated';
  sms_dispatched: boolean;
  sms_provider_note: string | null;
  issued_for_customer_id: string;
  assigned_driver_id: string | null;
  issued_by_user_id: string;
  verified_by_user_id: string | null;
  verified_at: string | null;
  last_attempt_at: string | null;
  audit_events: Array<{ at: string; event: string; actor: string; note?: string }>;
  created_at: string;
  updated_at: string;
}

interface PartnerVerificationRecord {
  id: string;
  partner_user_id: string;
  partner_name: string | null;
  partner_role: string | null;
  status: PartnerVerificationStatus;
  vehicle_docs_submitted: boolean;
  identity_verified: boolean;
  vehicle_info_verified: boolean;
  admin_approved: boolean;
  account_suspended: boolean;
  badge_active: boolean;
  approved_by: string | null;
  approved_at: string | null;
  revoked_at: string | null;
  admin_notes: string | null;
  requested_documents: string | null;
  created_at: string;
  updated_at: string;
}

interface PartnerVerificationLog {
  id: string;
  partner_user_id: string;
  action: string;
  previous_status: string | null;
  new_status: string;
  actor_id: string;
  actor_role: string;
  notes: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

interface LoyaltyAccount {
  user_id: string;
  available_credits_inr: number;
  lifetime_earned_inr: number;
  lifetime_redeemed_inr: number;
  verified_completed_trips: number;
  created_at: string;
  updated_at: string;
}

interface LoyaltyTransaction {
  id: string;
  user_id: string;
  booking_id: string | null;
  booking_reference: string | null;
  tx_type: 'milestone_credit' | 'referral_credit' | 'redemption' | 'admin_reversal' | 'admin_adjustment';
  milestone_code: string | null;
  amount_inr: number;
  is_withdrawable: false;
  status: 'posted' | 'reversed';
  description: string;
  dedup_key: string | null;
  created_by: string;
  created_at: string;
}

interface ReferralCodeRecord {
  id: string;
  user_id: string;
  user_role: 'customer' | 'partner';
  referral_code: string;
  owner_phone_hash: string | null;
  active: boolean;
  created_at: string;
}

interface ReferralEventRecord {
  id: string;
  referral_type: 'customer' | 'partner';
  referral_code: string;
  referrer_user_id: string;
  referred_user_id: string;
  referred_phone_hash: string | null;
  device_fingerprint_hash: string | null;
  qualifying_booking_id: string | null;
  qualifying_trips_count: number;
  reward_amount_inr: number;
  reward_benefit_label: string | null;
  status: 'registered' | 'qualified' | 'credited' | 'reversed' | 'rejected_fraud';
  fraud_reason: string | null;
  credited_at: string | null;
  reversed_at: string | null;
  reversed_by: string | null;
  reversal_reason: string | null;
  created_at: string;
  updated_at: string;
}

interface BookingComplaintRecord {
  id: string;
  complaint_code: string;
  booking_id: string;
  booking_reference: string | null;
  customer_id: string;
  customer_name: string | null;
  partner_id: string | null;
  category: ComplaintCategory;
  description: string;
  status: ComplaintStatus;
  internal_notes: string | null;
  resolution_details: string | null;
  history: Array<{ at: string; actor: string; status: ComplaintStatus; note: string }>;
  created_at: string;
  updated_at: string;
}

interface ProtectionIncidentRecord {
  id: string;
  booking_id: string;
  booking_reference: string | null;
  customer_id: string;
  original_driver_id: string | null;
  original_vehicle_id: string | null;
  incident_type: 'driver_cancellation' | 'vehicle_unavailable' | 'dispatch_assistance';
  cancellation_reason: string;
  status: 'customer_notified' | 'seeking_replacement' | 'replacement_assigned' | 'fallback_policy_applied' | 'closed';
  customer_notified_at: string;
  replacement_vehicle_id: string | null;
  replacement_driver_name: string | null;
  replacement_driver_phone: string | null;
  replacement_vehicle_number: string | null;
  admin_notes: string | null;
  handled_by: string | null;
  history: Array<{ at: string; actor: string; status: string; note: string }>;
  created_at: string;
  updated_at: string;
}

interface AdminAuditLogRecord {
  id: string;
  admin_actor: string;
  action: string;
  target_type: string;
  target_id: string;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

// =============================================================================
// Resilient Dual-Layer Store (Native Supabase tables + In-Memory fallback)
// =============================================================================

const DEFAULT_SETTINGS: TrustProgramSettings = {
  id: 'default',
  // Explicitly disabled by default until admin enables & configures in Admin Dashboard
  loyalty_enabled: false,
  loyalty_milestone_2_credit_inr: 50,
  loyalty_milestone_5_credit_inr: 150,
  loyalty_milestone_10_credit_inr: 300,
  loyalty_milestone_10_label: 'Special Repeat Shipper Reward',
  loyalty_min_booking_value_inr: 500,
  loyalty_max_redemption_per_booking_inr: 250,
  customer_referral_enabled: false,
  customer_referral_reward_inr: 100,
  customer_referral_min_booking_inr: 1000,
  customer_referral_max_reward_cap_inr: 1000,
  partner_referral_enabled: false,
  partner_referral_required_trips: 3,
  partner_referral_benefit_label: 'Priority Visibility Boost + ₹250 Non-Withdrawable Partner Credit',
  partner_referral_credit_inr: 250,
  partner_referral_max_reward_cap_inr: 2500,
  trusted_min_completed_trips: 5,
  trusted_min_rating: 4.2,
  trusted_min_completion_rate: 85,
  premium_min_completed_trips: 15,
  premium_min_rating: 4.6,
  premium_min_completion_rate: 92,
  updated_by: null,
  updated_at: new Date().toISOString()
};

let memSettings: TrustProgramSettings = { ...DEFAULT_SETTINGS };
const memOtps = new Map<string, OtpRecord>();
const memPartnerVerifications = new Map<string, PartnerVerificationRecord>();
const memPartnerVerificationLogs: PartnerVerificationLog[] = [];
const memLoyaltyAccounts = new Map<string, LoyaltyAccount>();
const memLoyaltyTransactions: LoyaltyTransaction[] = [];
const memReferralCodesByUser = new Map<string, ReferralCodeRecord>();
const memReferralCodesByCode = new Map<string, ReferralCodeRecord>();
const memReferralEvents = new Map<string, ReferralEventRecord>();
const memComplaints = new Map<string, BookingComplaintRecord>();
const memProtectionIncidents = new Map<string, ProtectionIncidentRecord>();
const memAdminAuditLogs: AdminAuditLogRecord[] = [];

let nativeTrustTablesAvailable: boolean | null = null;
let nativeTrustCheckedAt = 0;

function isMissingTableError(error: any): boolean {
  const code = String(error?.code || '');
  const msg = String(error?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

async function hasNativeTrustTables(): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const now = Date.now();
  if (nativeTrustTablesAvailable !== null && now - nativeTrustCheckedAt < 60_000) {
    return nativeTrustTablesAvailable;
  }
  try {
    const { error } = await client.from('trust_program_settings').select('id').limit(1);
    if (error && isMissingTableError(error)) {
      nativeTrustTablesAvailable = false;
    } else {
      nativeTrustTablesAvailable = !error;
    }
  } catch {
    nativeTrustTablesAvailable = false;
  }
  nativeTrustCheckedAt = now;
  return nativeTrustTablesAvailable;
}

// =============================================================================
// Helpers: Sanitization, Crypto OTP, Booking Reference, Auth & SMS
// =============================================================================

function sanitizeText(raw: unknown, maxLen = 400): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function toFiniteNumber(raw: unknown, fallback: number, min = 0, max = 1_000_000): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizePhone10(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function hashIdentifier(value: string): string {
  return crypto.createHash('sha256').update(`zuggi-trust:${value}`).digest('hex');
}

function hashOtpCode(code: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function timingSafeHexEqual(a: string, b: string): boolean {
  try {
    const ba = Buffer.from(a, 'hex');
    const bb = Buffer.from(b, 'hex');
    if (ba.length !== bb.length || ba.length === 0) return false;
    return crypto.timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

export function generateBookingReference(bookingId: string): string {
  const clean = sanitizeText(bookingId, 80);
  const digest = crypto.createHash('sha256').update(`zuggi-ref:${clean}`).digest('hex').slice(0, 8).toUpperCase();
  return `ZUG-${digest}`;
}

function isConfirmedContactStage(status: unknown): boolean {
  const s = String(status ?? '').toLowerCase();
  return [
    'advance_paid',
    'confirmed',
    'driver_assigned',
    'assigned',
    'at_pickup',
    'loading',
    'in_transit',
    'reached_drop',
    'unloading',
    'delivered',
    'completed'
  ].includes(s);
}

function isCompletedBookingStatus(status: unknown): boolean {
  const s = String(status ?? '').toLowerCase();
  return s === 'delivered' || s === 'completed';
}

function isCancelledOrRefundedStatus(status: unknown, paymentStatus?: unknown): boolean {
  const s = String(status ?? '').toLowerCase();
  const p = String(paymentStatus ?? '').toLowerCase();
  return s === 'cancelled' || s === 'canceled' || s === 'refunded' || p === 'refunded' || p === 'failed';
}

function requireCaller(
  req: express.Request,
  res: express.Response
): { isAdmin: boolean; session: UserSessionInfo | null; userId: string } | null {
  if (req.method !== 'GET' && !isCsrfSafeMutation(req)) {
    res.status(403).json({ success: false, message: 'Forbidden cross-site mutation request.' });
    return null;
  }
  const isAdmin = verifyAdminTokenFromReq(req);
  const session = isAdmin ? null : verifyUserTokenFromReq(req);
  if (!isAdmin && !session) {
    res.status(401).json({ success: false, message: 'Authentication required.' });
    return null;
  }
  const userId = isAdmin ? 'admin' : session!.userId;
  return { isAdmin, session, userId };
}

function requireAdminCaller(req: express.Request, res: express.Response): { actor: string } | null {
  if (req.method !== 'GET' && !isCsrfSafeMutation(req)) {
    res.status(403).json({ success: false, message: 'Forbidden cross-site mutation request.' });
    return null;
  }
  if (!verifyAdminTokenFromReq(req)) {
    res.status(403).json({ success: false, message: 'Admin authorization required.' });
    return null;
  }
  return { actor: 'admin' };
}

async function tryDispatchHttpSms(phone: string, content: string): Promise<{ dispatched: boolean; note: string }> {
  const apiKey = (process.env.HTTPSMS_API_KEY || '').trim();
  const rawFrom = (process.env.MY_JIO_PHONE_NUMBER || '').trim();
  const from10 = normalizePhone10(rawFrom);
  const to10 = normalizePhone10(phone);

  if (!apiKey || from10.length !== 10 || to10.length !== 10) {
    return {
      dispatched: false,
      note: 'httpSMS gateway not configured in environment; OTP delivered via authenticated in-app channel only.'
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const resp = await fetch('https://api.httpsms.com/v1/messages/send', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json'
      },
      body: JSON.stringify({
        content,
        from: `+91${from10}`,
        to: `+91${to10}`
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (resp.ok) {
      return { dispatched: true, note: 'Dispatched via httpSMS.' };
    }
    return {
      dispatched: false,
      note: `httpSMS returned HTTP ${resp.status}; OTP available via authenticated in-app channel.`
    };
  } catch {
    return {
      dispatched: false,
      note: 'httpSMS unreachable; OTP available via authenticated in-app channel.'
    };
  }
}

// =============================================================================
// Data Access Layer Helpers
// =============================================================================

async function loadSettings(): Promise<TrustProgramSettings> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data, error } = await client
        .from('trust_program_settings')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();
      if (!error && data) {
        memSettings = {
          ...DEFAULT_SETTINGS,
          ...data,
          loyalty_milestone_2_credit_inr: Number(data.loyalty_milestone_2_credit_inr ?? 50),
          loyalty_milestone_5_credit_inr: Number(data.loyalty_milestone_5_credit_inr ?? 150),
          loyalty_milestone_10_credit_inr: Number(data.loyalty_milestone_10_credit_inr ?? 300),
          loyalty_min_booking_value_inr: Number(data.loyalty_min_booking_value_inr ?? 500),
          loyalty_max_redemption_per_booking_inr: Number(data.loyalty_max_redemption_per_booking_inr ?? 250),
          customer_referral_reward_inr: Number(data.customer_referral_reward_inr ?? 100),
          customer_referral_min_booking_inr: Number(data.customer_referral_min_booking_inr ?? 1000),
          customer_referral_max_reward_cap_inr: Number(data.customer_referral_max_reward_cap_inr ?? 1000),
          partner_referral_required_trips: Number(data.partner_referral_required_trips ?? 3),
          partner_referral_credit_inr: Number(data.partner_referral_credit_inr ?? 250),
          partner_referral_max_reward_cap_inr: Number(data.partner_referral_max_reward_cap_inr ?? 2500),
          trusted_min_completed_trips: Number(data.trusted_min_completed_trips ?? 5),
          trusted_min_rating: Number(data.trusted_min_rating ?? 4.2),
          trusted_min_completion_rate: Number(data.trusted_min_completion_rate ?? 85),
          premium_min_completed_trips: Number(data.premium_min_completed_trips ?? 15),
          premium_min_rating: Number(data.premium_min_rating ?? 4.6),
          premium_min_completion_rate: Number(data.premium_min_completion_rate ?? 92)
        };
      }
    }
  }
  return memSettings;
}

async function saveSettings(next: TrustProgramSettings): Promise<TrustProgramSettings> {
  memSettings = { ...next, id: 'default', updated_at: new Date().toISOString() };
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('trust_program_settings').upsert(memSettings, { onConflict: 'id' });
    }
  }
  return memSettings;
}

async function appendAdminAuditLog(
  adminActor: string,
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
  details: Record<string, unknown> = {}
): Promise<AdminAuditLogRecord> {
  const row: AdminAuditLogRecord = {
    id: crypto.randomUUID(),
    admin_actor: sanitizeText(adminActor, 80),
    action: sanitizeText(action, 80),
    target_type: sanitizeText(targetType, 60),
    target_id: sanitizeText(targetId, 120),
    summary: sanitizeText(summary, 300),
    details,
    created_at: new Date().toISOString()
  };
  memAdminAuditLogs.unshift(row);
  if (memAdminAuditLogs.length > 500) memAdminAuditLogs.pop();

  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('trust_admin_audit_logs').insert(row);
    }
  }
  return row;
}

async function listSupabaseTableData(table: string, limit = 500): Promise<any[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  try {
    const { data, error } = await client.from(table).select('id, data, updated_at').limit(limit);
    if (error || !Array.isArray(data)) return [];
    return data.map((row: any) => ({ ...(row.data || {}), id: row.data?.id || row.id }));
  } catch {
    return [];
  }
}

async function resolveBookingContext(
  bookingId: string,
  fallback?: {
    customerId?: string;
    driverId?: string;
    ownerId?: string;
    status?: string;
    totalAmount?: number;
    paymentStatus?: string;
    customerPhone?: string;
    bookingReference?: string;
  }
): Promise<{
  id: string;
  bookingReference: string;
  customerId: string;
  driverId: string | null;
  ownerId: string | null;
  status: string;
  totalAmount: number;
  paymentStatus: string;
  customerPhone: string;
  fromDb: boolean;
} | null> {
  const dbBooking = await findSupabaseBookingById(bookingId);
  if (dbBooking) {
    const b = dbBooking?.data || dbBooking;
    return {
      id: bookingId,
      bookingReference: b.bookingReference || generateBookingReference(bookingId),
      customerId: String(b.customerId || ''),
      driverId: b.driverId ? String(b.driverId) : null,
      ownerId: b.ownerId ? String(b.ownerId) : (b.transporterId ? String(b.transporterId) : null),
      status: String(b.status || ''),
      totalAmount: Number(b.totalAmount || b.agreedPrice || b.amount || 0),
      paymentStatus: String(b.paymentStatus || ''),
      customerPhone: String(b.customerPhone || ''),
      fromDb: true
    };
  }
  if (fallback && fallback.customerId) {
    return {
      id: bookingId,
      bookingReference: fallback.bookingReference || generateBookingReference(bookingId),
      customerId: sanitizeText(fallback.customerId, 96),
      driverId: fallback.driverId ? sanitizeText(fallback.driverId, 96) : null,
      ownerId: fallback.ownerId ? sanitizeText(fallback.ownerId, 96) : null,
      status: sanitizeText(fallback.status || 'confirmed', 60),
      totalAmount: toFiniteNumber(fallback.totalAmount, 0, 0, 100_000_000),
      paymentStatus: sanitizeText(fallback.paymentStatus || 'advance_paid', 60),
      customerPhone: sanitizeText(fallback.customerPhone || '', 24),
      fromDb: false
    };
  }
  return null;
}

async function getPartnerVerification(partnerUserId: string): Promise<PartnerVerificationRecord | null> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data, error } = await client
        .from('partner_verifications')
        .select('*')
        .eq('partner_user_id', partnerUserId)
        .maybeSingle();
      if (!error && data) {
        memPartnerVerifications.set(partnerUserId, data as PartnerVerificationRecord);
        return data as PartnerVerificationRecord;
      }
    }
  }
  return memPartnerVerifications.get(partnerUserId) || null;
}

async function listAllPartnerVerifications(): Promise<PartnerVerificationRecord[]> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data, error } = await client
        .from('partner_verifications')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(500);
      if (!error && Array.isArray(data)) {
        for (const r of data as PartnerVerificationRecord[]) {
          memPartnerVerifications.set(r.partner_user_id, r);
        }
        return data as PartnerVerificationRecord[];
      }
    }
  }
  return Array.from(memPartnerVerifications.values()).sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at)
  );
}

function computeBadgeActive(rec: Pick<
  PartnerVerificationRecord,
  'status' | 'vehicle_docs_submitted' | 'identity_verified' | 'vehicle_info_verified' | 'admin_approved' | 'account_suspended'
>): boolean {
  if (rec.account_suspended) return false;
  if (rec.status !== 'verified') return false;
  return Boolean(
    rec.vehicle_docs_submitted &&
    rec.identity_verified &&
    rec.vehicle_info_verified &&
    rec.admin_approved
  );
}

function computePartnerTier(
  metrics: { completedTrips: number; averageRating: number; completionRate: number; isVerified: boolean },
  settings: TrustProgramSettings
): PartnerTier {
  // Tiers are strictly performance-based & never self-assignable or purchasable
  if (
    metrics.isVerified &&
    metrics.completedTrips >= settings.premium_min_completed_trips &&
    metrics.averageRating >= settings.premium_min_rating &&
    metrics.completionRate >= settings.premium_min_completion_rate
  ) {
    return 'Premium Partner';
  }
  if (
    metrics.completedTrips >= settings.trusted_min_completed_trips &&
    metrics.averageRating >= settings.trusted_min_rating &&
    metrics.completionRate >= settings.trusted_min_completion_rate
  ) {
    return 'Trusted Partner';
  }
  return 'Standard Partner';
}

async function computePartnerPerformanceForUser(
  partnerUserId: string,
  settings: TrustProgramSettings,
  cachedBookings?: any[],
  cachedUsers?: any[],
  cachedVehicles?: any[]
) {
  const bookings = cachedBookings ?? (await listSupabaseTableData('zuggi_bookings', 1000));
  const vehicles = cachedVehicles ?? (await findSupabaseVehiclesByOwner(partnerUserId));
  const ownedVehicleIds = new Set(
    vehicles
      .filter((v: any) => v?.ownerId === partnerUserId || v?.driverId === partnerUserId)
      .map((v: any) => String(v.id))
  );

  const partnerBookings = bookings.filter((b: any) => {
    const pid = String(b?.ownerId || b?.transporterId || '');
    const did = String(b?.driverId || '');
    const vid = String(b?.vehicleId || '');
    return pid === partnerUserId || did === partnerUserId || (vid && ownedVehicleIds.has(vid));
  });

  const acceptedBookings = partnerBookings.length;
  const completedBookings = partnerBookings.filter((b: any) => isCompletedBookingStatus(b?.status));
  const cancelledBookings = partnerBookings.filter((b: any) => isCancelledOrRefundedStatus(b?.status, b?.paymentStatus));
  const completedTrips = completedBookings.length;
  const cancelledTrips = cancelledBookings.length;
  const completionRate =
    acceptedBookings > 0 ? Number(((completedTrips / acceptedBookings) * 100).toFixed(1)) : 0;

  // Ratings from existing user/booking records without modifying them
  const userObj =
    cachedUsers?.find((u: any) => String(u?.id) === partnerUserId) ||
    (await findSupabaseUserById(partnerUserId));
  const ratingSamples: number[] = [];
  for (const b of partnerBookings) {
    const r = Number(b?.rating ?? b?.customerRating ?? b?.feedbackRating);
    if (Number.isFinite(r) && r >= 1 && r <= 5) ratingSamples.push(r);
  }
  const profileRating = Number(userObj?.rating);
  const averageRating =
    ratingSamples.length > 0
      ? Number((ratingSamples.reduce((s, n) => s + n, 0) / ratingSamples.length).toFixed(2))
      : Number.isFinite(profileRating) && profileRating > 0
        ? Number(profileRating.toFixed(2))
        : 0;

  const verification = await getPartnerVerification(partnerUserId);
  // Enforce account suspension check against existing user status too
  const userSuspended =
    String(userObj?.status || '').toLowerCase() === 'suspended' ||
    String(userObj?.status || '').toLowerCase() === 'blocked' ||
    Boolean(verification?.account_suspended);
  const badgeActive = verification ? computeBadgeActive({ ...verification, account_suspended: userSuspended }) : false;

  const tier = computePartnerTier(
    {
      completedTrips,
      averageRating,
      completionRate,
      isVerified: badgeActive
    },
    settings
  );

  // Recent trip & settlement records derived strictly from existing booking/payment fields
  const recentTrips = partnerBookings
    .slice()
    .sort((a: any, b: any) => String(b?.createdAt || '').localeCompare(String(a?.createdAt || '')))
    .slice(0, 10)
    .map((b: any) => ({
      bookingId: String(b.id),
      bookingReference: b.bookingReference || generateBookingReference(String(b.id)),
      pickupLocation: String(b.pickupLocation || b.pickupCity || 'Pickup'),
      dropLocation: String(b.dropLocation || b.dropCity || 'Drop'),
      status: String(b.status || 'pending'),
      totalAmountInr: Number(b.totalAmount || b.agreedPrice || 0),
      paymentStatus: String(b.paymentStatus || 'pending'),
      createdAt: String(b.createdAt || '')
    }));

  const settlementHistory = partnerBookings
    .filter((b: any) => Number(b.totalAmount || b.agreedPrice || 0) > 0)
    .slice(0, 10)
    .map((b: any) => ({
      bookingId: String(b.id),
      bookingReference: b.bookingReference || generateBookingReference(String(b.id)),
      grossAmountInr: Number(b.totalAmount || b.agreedPrice || 0),
      paymentStatus: String(b.paymentStatus || 'pending'),
      settlementStatus: String(b.payoutStatus || b.settlementStatus || (isCompletedBookingStatus(b.status) ? 'eligible' : 'in_progress')),
      recordedAt: String(b.updatedAt || b.createdAt || '')
    }));

  return {
    partnerUserId,
    partnerName: String(userObj?.name || verification?.partner_name || 'Partner'),
    partnerRole: String(userObj?.role || verification?.partner_role || 'vehicle_owner'),
    acceptedBookings,
    completedTrips,
    cancelledTrips,
    averageRating,
    completionRate,
    tier,
    badgeActive,
    verificationStatus: userSuspended
      ? 'suspended'
      : (verification?.status || 'unverified'),
    verification,
    recentTrips,
    settlementHistory,
    visibilityPriorityScore:
      (badgeActive ? 100 : 0) +
      (tier === 'Premium Partner' ? 40 : tier === 'Trusted Partner' ? 20 : 0) +
      Math.min(20, completedTrips)
  };
}

async function getOrCreateLoyaltyAccount(userId: string): Promise<LoyaltyAccount> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client.from('loyalty_accounts').select('*').eq('user_id', userId).maybeSingle();
      if (data) {
        const acc: LoyaltyAccount = {
          user_id: data.user_id,
          available_credits_inr: Number(data.available_credits_inr || 0),
          lifetime_earned_inr: Number(data.lifetime_earned_inr || 0),
          lifetime_redeemed_inr: Number(data.lifetime_redeemed_inr || 0),
          verified_completed_trips: Number(data.verified_completed_trips || 0),
          created_at: data.created_at,
          updated_at: data.updated_at
        };
        memLoyaltyAccounts.set(userId, acc);
        return acc;
      }
    }
  }
  const existing = memLoyaltyAccounts.get(userId);
  if (existing) return existing;
  const now = new Date().toISOString();
  const created: LoyaltyAccount = {
    user_id: userId,
    available_credits_inr: 0,
    lifetime_earned_inr: 0,
    lifetime_redeemed_inr: 0,
    verified_completed_trips: 0,
    created_at: now,
    updated_at: now
  };
  memLoyaltyAccounts.set(userId, created);
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('loyalty_accounts').upsert(created, { onConflict: 'user_id' });
    }
  }
  return created;
}

async function saveLoyaltyAccount(acc: LoyaltyAccount): Promise<void> {
  acc.updated_at = new Date().toISOString();
  memLoyaltyAccounts.set(acc.user_id, acc);
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('loyalty_accounts').upsert(acc, { onConflict: 'user_id' });
    }
  }
}

async function insertLoyaltyTransaction(tx: LoyaltyTransaction): Promise<{ inserted: boolean; reason?: string }> {
  if (tx.dedup_key) {
    const dupMem = memLoyaltyTransactions.find((t) => t.dedup_key === tx.dedup_key);
    if (dupMem) return { inserted: false, reason: 'duplicate_reward_blocked' };
  }
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.from('loyalty_transactions').insert(tx);
      if (error) {
        if (String(error.code) === '23505') {
          return { inserted: false, reason: 'duplicate_reward_blocked' };
        }
      }
    }
  }
  memLoyaltyTransactions.unshift(tx);
  return { inserted: true };
}

async function listLoyaltyTransactionsForUser(userId?: string): Promise<LoyaltyTransaction[]> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      let q = client.from('loyalty_transactions').select('*').order('created_at', { ascending: false }).limit(200);
      if (userId) q = q.eq('user_id', userId);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        return data.map((r: any) => ({
          ...r,
          amount_inr: Number(r.amount_inr || 0),
          is_withdrawable: false
        }));
      }
    }
  }
  return userId
    ? memLoyaltyTransactions.filter((t) => t.user_id === userId)
    : memLoyaltyTransactions.slice(0, 200);
}

// =============================================================================
// Express Router
// =============================================================================

export const trustRouter = express.Router();

// -----------------------------------------------------------------------------
// MODULE 1 & 8: Booking Protection Info & Driver Cancellation Assistance
// -----------------------------------------------------------------------------

trustRouter.get('/trust/bookings/:bookingId/protection', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.params.bookingId, 96);
  if (!bookingId) {
    return res.status(400).json({ success: false, message: 'Missing bookingId.' });
  }

  const booking = await resolveBookingContext(bookingId);
  if (booking && !caller.isAdmin) {
    const isParty =
      booking.customerId === caller.userId ||
      booking.driverId === caller.userId ||
      booking.ownerId === caller.userId;
    if (!isParty) {
      return res.status(403).json({ success: false, message: 'Access denied for this booking.' });
    }
  }

  const bookingReference = booking?.bookingReference || generateBookingReference(bookingId);
  const contactDetailsUnlocked = booking ? isConfirmedContactStage(booking.status) : false;

  // Fetch OTP statuses (never return raw OTP)
  const otpRecords = await listOtpRecordsForBooking(bookingId);
  const latestStart = otpRecords.find((o) => o.otp_type === 'trip_start') || null;
  const latestDelivery = otpRecords.find((o) => o.otp_type === 'delivery_confirm') || null;

  // Fetch protection incidents
  const incidents = await listProtectionIncidents(bookingId);

  return res.json({
    success: true,
    protection: {
      bookingId,
      bookingReference,
      promiseText: BOOKING_PROTECTION_PROMISE,
      contactDetailsUnlocked,
      tripStartOtp: latestStart ? sanitizeOtpForClient(latestStart) : null,
      deliveryConfirmOtp: latestDelivery ? sanitizeOtpForClient(latestDelivery) : null,
      incidents
    }
  });
});

trustRouter.post('/trust/bookings/:bookingId/driver-cancel', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.params.bookingId, 96);
  const reason = sanitizeText(req.body?.reason, 400);
  if (!bookingId || reason.length < 3) {
    return res.status(400).json({
      success: false,
      message: 'Booking ID and a cancellation reason (min 3 chars) are required.'
    });
  }

  const booking = await resolveBookingContext(bookingId, {
    customerId: sanitizeText(req.body?.customerId, 96),
    driverId: caller.isAdmin ? sanitizeText(req.body?.driverId, 96) : caller.userId,
    status: sanitizeText(req.body?.status, 40)
  });

  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found.' });
  }

  if (!caller.isAdmin) {
    const isAssignedParty =
      booking.driverId === caller.userId ||
      booking.ownerId === caller.userId ||
      booking.customerId === caller.userId;
    if (!isAssignedParty) {
      return res.status(403).json({ success: false, message: 'Not authorized to record cancellation for this booking.' });
    }
  }

  const now = new Date().toISOString();
  const incident: ProtectionIncidentRecord = {
    id: crypto.randomUUID(),
    booking_id: bookingId,
    booking_reference: booking.bookingReference,
    customer_id: booking.customerId,
    original_driver_id: booking.driverId,
    original_vehicle_id: sanitizeText(req.body?.vehicleId, 96) || null,
    incident_type: 'driver_cancellation',
    cancellation_reason: reason,
    status: 'customer_notified',
    customer_notified_at: now,
    replacement_vehicle_id: null,
    replacement_driver_name: null,
    replacement_driver_phone: null,
    replacement_vehicle_number: null,
    admin_notes: null,
    handled_by: null,
    history: [
      {
        at: now,
        actor: caller.userId,
        status: 'customer_notified',
        note: `Driver cancellation recorded: ${reason}. Customer notified and dispatch assistance opened.`
      }
    ],
    created_at: now,
    updated_at: now
  };

  memProtectionIncidents.set(incident.id, incident);
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('booking_protection_incidents').insert(incident);
    }
  }

  return res.status(201).json({
    success: true,
    incident,
    customerNotification:
      'Your assigned driver reported a cancellation. Zuggi dispatch has been alerted to assist with arranging an alternative vehicle or applying the existing cancellation/refund policy.'
  });
});

trustRouter.post('/trust/admin/protection/:incidentId/resolve', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const incidentId = sanitizeText(req.params.incidentId, 96);
  const incident = await getProtectionIncidentById(incidentId);
  if (!incident) {
    return res.status(404).json({ success: false, message: 'Protection incident not found.' });
  }

  const action = sanitizeText(req.body?.action, 40);
  const allowedActions = ['seeking_replacement', 'replacement_assigned', 'fallback_policy_applied', 'closed'];
  if (!allowedActions.includes(action)) {
    return res.status(400).json({ success: false, message: 'Invalid protection resolution action.' });
  }

  const now = new Date().toISOString();
  incident.status = action as ProtectionIncidentRecord['status'];
  incident.handled_by = admin.actor;
  incident.admin_notes = sanitizeText(req.body?.adminNotes, 500) || incident.admin_notes;

  if (action === 'replacement_assigned') {
    const repDriverName = sanitizeText(req.body?.replacementDriverName, 120);
    const repDriverPhone = sanitizeText(req.body?.replacementDriverPhone, 24);
    const repVehicleNumber = normalizeVehicleNumber(sanitizeText(req.body?.replacementVehicleNumber, 40));
    if (!repDriverName || !repVehicleNumber) {
      return res.status(400).json({
        success: false,
        message: 'Replacement driver name and vehicle number are required when assigning a replacement.'
      });
    }
    if (!isValidVehicleNumber(repVehicleNumber)) {
      return res.status(400).json({
        success: false,
        message: VEHICLE_NUMBER_FORMAT_ERROR
      });
    }
    incident.replacement_vehicle_id = sanitizeText(req.body?.replacementVehicleId, 96) || null;
    incident.replacement_driver_name = repDriverName;
    incident.replacement_driver_phone = repDriverPhone || null;
    incident.replacement_vehicle_number = repVehicleNumber;
  }

  const historyNote =
    action === 'replacement_assigned'
      ? `Replacement vehicle ${incident.replacement_vehicle_number} (${incident.replacement_driver_name}) logged and customer notified.`
      : action === 'fallback_policy_applied'
        ? `No replacement assigned; existing cancellation/refund policy applied. ${incident.admin_notes || ''}`.trim()
        : `Status updated to ${action}. ${incident.admin_notes || ''}`.trim();

  incident.history = [...(incident.history || []), { at: now, actor: admin.actor, status: action, note: historyNote }];
  incident.updated_at = now;

  memProtectionIncidents.set(incident.id, incident);
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('booking_protection_incidents').upsert(incident, { onConflict: 'id' });
    }
  }

  await appendAdminAuditLog(
    admin.actor,
    'protection_incident_updated',
    'booking_protection_incident',
    incident.id,
    `Updated protection incident for ${incident.booking_reference || incident.booking_id} -> ${action}`,
    { bookingId: incident.booking_id, status: action }
  );

  return res.json({ success: true, incident });
});

async function getProtectionIncidentById(id: string): Promise<ProtectionIncidentRecord | null> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client.from('booking_protection_incidents').select('*').eq('id', id).maybeSingle();
      if (data) {
        memProtectionIncidents.set(id, data as ProtectionIncidentRecord);
        return data as ProtectionIncidentRecord;
      }
    }
  }
  return memProtectionIncidents.get(id) || null;
}

async function listProtectionIncidents(bookingId?: string): Promise<ProtectionIncidentRecord[]> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      let q = client
        .from('booking_protection_incidents')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (bookingId) q = q.eq('booking_id', bookingId);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        return data as ProtectionIncidentRecord[];
      }
    }
  }
  const all = Array.from(memProtectionIncidents.values()).sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
  return bookingId ? all.filter((i) => i.booking_id === bookingId) : all;
}

// -----------------------------------------------------------------------------
// MODULE 2: Trip Start OTP & Delivery Confirmation OTP (Hashed, Single-Use)
// -----------------------------------------------------------------------------

function sanitizeOtpForClient(rec: OtpRecord) {
  return {
    id: rec.id,
    bookingId: rec.booking_id,
    bookingReference: rec.booking_reference,
    otpType: rec.otp_type,
    status: rec.status,
    attempts: rec.attempts,
    maxAttempts: rec.max_attempts,
    expiresAt: rec.expires_at,
    deliveryChannel: rec.delivery_channel,
    smsDispatched: rec.sms_dispatched,
    smsProviderNote: rec.sms_provider_note,
    verifiedAt: rec.verified_at,
    verifiedByUserId: rec.verified_by_user_id,
    createdAt: rec.created_at
  };
}

async function listOtpRecordsForBooking(bookingId?: string): Promise<OtpRecord[]> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      let q = client
        .from('trip_otp_verifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (bookingId) q = q.eq('booking_id', bookingId);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        return data as OtpRecord[];
      }
    }
  }
  const all = Array.from(memOtps.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return bookingId ? all.filter((o) => o.booking_id === bookingId) : all;
}

async function saveOtpRecord(rec: OtpRecord): Promise<void> {
  memOtps.set(rec.id, rec);
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('trip_otp_verifications').upsert(rec, { onConflict: 'id' });
    }
  }
}

trustRouter.post('/trust/otp/generate', trustActionRateLimiter, async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.body?.bookingId, 96);
  const otpType = sanitizeText(req.body?.otpType, 32) as OtpType;
  if (!bookingId || (otpType !== 'trip_start' && otpType !== 'delivery_confirm')) {
    return res.status(400).json({
      success: false,
      message: 'Valid bookingId and otpType (trip_start or delivery_confirm) are required.'
    });
  }

  const booking = await resolveBookingContext(bookingId, {
    customerId: caller.isAdmin ? sanitizeText(req.body?.customerId, 96) : caller.userId,
    driverId: sanitizeText(req.body?.driverId, 96),
    ownerId: sanitizeText(req.body?.ownerId, 96),
    status: sanitizeText(req.body?.status, 40),
    customerPhone: sanitizeText(req.body?.customerPhone, 24)
  });

  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found.' });
  }

  // Only booking's customer or admin may generate customer OTPs
  if (!caller.isAdmin && booking.customerId !== caller.userId) {
    return res.status(403).json({
      success: false,
      message: 'Only the booking customer or an authorized admin can generate trip OTPs.'
    });
  }

  if (isCancelledOrRefundedStatus(booking.status, booking.paymentStatus)) {
    return res.status(400).json({
      success: false,
      message: 'Cannot generate OTP for a cancelled or refunded booking.'
    });
  }

  // Invalidate any previous active OTP of the same type for this booking
  const existing = await listOtpRecordsForBooking(bookingId);
  const now = new Date();
  const nowIso = now.toISOString();
  for (const prev of existing) {
    if (prev.otp_type === otpType && prev.status === 'active') {
      prev.status = 'invalidated';
      prev.updated_at = nowIso;
      prev.audit_events = [
        ...(prev.audit_events || []),
        { at: nowIso, event: 'invalidated_on_regenerate', actor: caller.userId }
      ];
      await saveOtpRecord(prev);
    }
  }

  // Cryptographically secure 6-digit OTP; store ONLY salted hash
  const rawOtp = String(crypto.randomInt(100000, 1000000));
  const salt = crypto.randomBytes(16).toString('hex');
  const otpHash = hashOtpCode(rawOtp, salt);

  const ttlMs = otpType === 'trip_start' ? 30 * 60 * 1000 : 120 * 60 * 1000;
  const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

  // Attempt httpSMS if configured; NEVER claim SMS sent if unavailable
  const smsResult = booking.customerPhone
    ? await tryDispatchHttpSms(
        booking.customerPhone,
        `Zuggi ${otpType === 'trip_start' ? 'Trip Start' : 'Delivery Confirmation'} OTP for ${booking.bookingReference}: ${rawOtp}. Share only with your assigned Zuggi driver.`
      )
    : { dispatched: false, note: 'No customer phone on file; OTP delivered via authenticated in-app channel.' };

  const record: OtpRecord = {
    id: crypto.randomUUID(),
    booking_id: bookingId,
    booking_reference: booking.bookingReference,
    otp_type: otpType,
    otp_hash: otpHash,
    otp_salt: salt,
    status: 'active',
    attempts: 0,
    max_attempts: 5,
    expires_at: expiresAt,
    delivery_channel: smsResult.dispatched ? 'sms' : 'in_app_authenticated',
    sms_dispatched: smsResult.dispatched,
    sms_provider_note: smsResult.note,
    issued_for_customer_id: booking.customerId,
    assigned_driver_id: booking.driverId || booking.ownerId,
    issued_by_user_id: caller.userId,
    verified_by_user_id: null,
    verified_at: null,
    last_attempt_at: null,
    audit_events: [
      {
        at: nowIso,
        event: 'generated',
        actor: caller.userId,
        note: smsResult.dispatched ? 'SMS dispatched' : 'In-app authenticated delivery'
      }
    ],
    created_at: nowIso,
    updated_at: nowIso
  };

  await saveOtpRecord(record);

  return res.status(201).json({
    success: true,
    // Returned ONLY in the authenticated creation response to the booking customer / admin; never stored plaintext
    otpCode: rawOtp,
    deliveryMode: record.delivery_channel,
    smsDispatched: record.sms_dispatched,
    smsNote: record.sms_provider_note,
    otp: sanitizeOtpForClient(record)
  });
});

trustRouter.post('/trust/otp/verify', trustActionRateLimiter, async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.body?.bookingId, 96);
  const otpType = sanitizeText(req.body?.otpType, 32) as OtpType;
  const submittedCode = String(req.body?.otpCode ?? '').replace(/\D/g, '').trim();

  if (!bookingId || (otpType !== 'trip_start' && otpType !== 'delivery_confirm')) {
    return res.status(400).json({ success: false, message: 'Valid bookingId and otpType are required.' });
  }
  if (!/^\d{6}$/.test(submittedCode)) {
    return res.status(400).json({ success: false, message: 'Please enter a valid 6-digit OTP.' });
  }

  const booking = await resolveBookingContext(bookingId);
  const records = await listOtpRecordsForBooking(bookingId);
  const latest = records.find((r) => r.otp_type === otpType);

  if (!latest) {
    return res.status(404).json({
      success: false,
      message: 'No OTP has been generated for this booking yet. Ask the customer to generate it.'
    });
  }

  // Authorization check: only assigned driver/owner or admin can verify OTP
  if (!caller.isAdmin) {
    const allowedVerifiers = new Set(
      [booking?.driverId, booking?.ownerId, latest.assigned_driver_id].filter(Boolean) as string[]
    );
    const isPartnerRole = ['driver', 'vehicle_owner', 'fleet_partner', 'transporter'].includes(
      String(caller.session?.role || '')
    );
    // Reject customer trying to verify their own trip OTP or unrelated users
    if (caller.userId === latest.issued_for_customer_id) {
      return res.status(403).json({
        success: false,
        message: 'Trip OTP must be verified by the assigned driver or fleet partner.'
      });
    }
    if (allowedVerifiers.size > 0 && !allowedVerifiers.has(caller.userId)) {
      return res.status(403).json({
        success: false,
        message: 'Only the assigned driver/partner for this booking can verify this OTP.'
      });
    }
    if (allowedVerifiers.size === 0 && !isPartnerRole) {
      return res.status(403).json({
        success: false,
        message: 'Partner or driver role is required to verify trip OTP.'
      });
    }
  }

  const now = new Date();
  const nowIso = now.toISOString();

  // Prevent replay / reuse
  if (latest.status === 'verified') {
    return res.status(409).json({
      success: false,
      message: 'This OTP has already been used and cannot be reused.',
      otp: sanitizeOtpForClient(latest)
    });
  }
  if (latest.status === 'locked') {
    return res.status(423).json({
      success: false,
      message: 'OTP locked due to too many invalid attempts. Ask the customer to generate a fresh OTP.',
      otp: sanitizeOtpForClient(latest)
    });
  }
  if (latest.status !== 'active') {
    return res.status(400).json({
      success: false,
      message: `OTP is no longer active (${latest.status}). Ask the customer to generate a new OTP.`
    });
  }
  if (now.getTime() > new Date(latest.expires_at).getTime()) {
    latest.status = 'expired';
    latest.updated_at = nowIso;
    latest.audit_events = [
      ...(latest.audit_events || []),
      { at: nowIso, event: 'expired_on_verify', actor: caller.userId }
    ];
    await saveOtpRecord(latest);
    return res.status(410).json({
      success: false,
      message: 'OTP has expired. Ask the customer to generate a fresh OTP.',
      otp: sanitizeOtpForClient(latest)
    });
  }

  const candidateHash = hashOtpCode(submittedCode, latest.otp_salt);
  const matches = timingSafeHexEqual(candidateHash, latest.otp_hash);

  latest.attempts += 1;
  latest.last_attempt_at = nowIso;
  latest.updated_at = nowIso;

  if (!matches) {
    if (latest.attempts >= latest.max_attempts) {
      latest.status = 'locked';
      latest.audit_events = [
        ...(latest.audit_events || []),
        { at: nowIso, event: 'locked_max_attempts', actor: caller.userId }
      ];
      await saveOtpRecord(latest);
      return res.status(423).json({
        success: false,
        message: 'Maximum OTP attempts exceeded. OTP is now locked; ask the customer for a new OTP.',
        otp: sanitizeOtpForClient(latest)
      });
    }
    latest.audit_events = [
      ...(latest.audit_events || []),
      { at: nowIso, event: 'invalid_attempt', actor: caller.userId, note: `Attempt ${latest.attempts}/${latest.max_attempts}` }
    ];
    await saveOtpRecord(latest);
    return res.status(400).json({
      success: false,
      message: `Invalid OTP. ${latest.max_attempts - latest.attempts} attempt(s) remaining.`,
      otp: sanitizeOtpForClient(latest)
    });
  }

  // Verified! Mark single-use immediately
  latest.status = 'verified';
  latest.verified_by_user_id = caller.userId;
  latest.verified_at = nowIso;
  latest.audit_events = [
    ...(latest.audit_events || []),
    { at: nowIso, event: 'verified', actor: caller.userId }
  ];
  await saveOtpRecord(latest);

  return res.json({
    success: true,
    verified: true,
    otpType,
    verifiedAt: nowIso,
    otp: sanitizeOtpForClient(latest)
  });
});

trustRouter.get('/trust/otp/:bookingId/status', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.params.bookingId, 96);
  const booking = await resolveBookingContext(bookingId);
  if (booking && !caller.isAdmin) {
    const isParty =
      booking.customerId === caller.userId ||
      booking.driverId === caller.userId ||
      booking.ownerId === caller.userId;
    if (!isParty) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }
  }

  const records = await listOtpRecordsForBooking(bookingId);
  const tripStart = records.find((r) => r.otp_type === 'trip_start') || null;
  const deliveryConfirm = records.find((r) => r.otp_type === 'delivery_confirm') || null;

  return res.json({
    success: true,
    bookingId,
    bookingReference: booking?.bookingReference || generateBookingReference(bookingId),
    tripStart: tripStart ? sanitizeOtpForClient(tripStart) : null,
    deliveryConfirm: deliveryConfirm ? sanitizeOtpForClient(deliveryConfirm) : null
  });
});

// -----------------------------------------------------------------------------
// MODULE 3 & 4: Zuggi Verified Partner & Partner Performance / Tiers
// -----------------------------------------------------------------------------

trustRouter.get('/trust/partners/verified-map', async (_req, res) => {
  // Non-PII public badge & tier map for vehicle cards, quotations, and profiles
  const settings = await loadSettings();
  const verifications = await listAllPartnerVerifications();
  const bookings = await listSupabaseTableData('zuggi_bookings', 1000);
  const users = await listSupabaseTableData('zuggi_users', 500);

  const badgeMap: Record<
    string,
    {
      partnerUserId: string;
      badgeActive: boolean;
      verificationStatus: PartnerVerificationStatus;
      tier: PartnerTier;
      visibilityPriorityScore: number;
      completedTrips: number;
      averageRating: number;
    }
  > = {};

  const partnerIds = new Set<string>(verifications.map((v) => v.partner_user_id));
  for (const u of users) {
    if (['driver', 'vehicle_owner', 'fleet_partner', 'transporter'].includes(String(u?.role || ''))) {
      partnerIds.add(String(u.id));
    }
  }

  for (const pid of partnerIds) {
    const perf = await computePartnerPerformanceForUser(pid, settings, bookings, users, []);
    badgeMap[pid] = {
      partnerUserId: pid,
      badgeActive: perf.badgeActive,
      verificationStatus: perf.verificationStatus as PartnerVerificationStatus,
      tier: perf.tier,
      visibilityPriorityScore: perf.visibilityPriorityScore,
      completedTrips: perf.completedTrips,
      averageRating: perf.averageRating
    };
  }

  return res.json({ success: true, partners: badgeMap });
});

trustRouter.get('/trust/partner/performance', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const requestedPartnerId = sanitizeText(req.query.partnerId, 96);
  const targetPartnerId = caller.isAdmin && requestedPartnerId ? requestedPartnerId : caller.userId;

  if (!caller.isAdmin && requestedPartnerId && requestedPartnerId !== caller.userId) {
    return res.status(403).json({ success: false, message: 'You can only view your own partner performance.' });
  }

  const settings = await loadSettings();
  const performance = await computePartnerPerformanceForUser(targetPartnerId, settings);
  const verificationHistory = await listPartnerVerificationLogs(targetPartnerId);

  return res.json({
    success: true,
    performance,
    verificationHistory,
    tierCriteria: {
      trusted: {
        minCompletedTrips: settings.trusted_min_completed_trips,
        minRating: settings.trusted_min_rating,
        minCompletionRate: settings.trusted_min_completion_rate
      },
      premium: {
        minCompletedTrips: settings.premium_min_completed_trips,
        minRating: settings.premium_min_rating,
        minCompletionRate: settings.premium_min_completion_rate,
        requiresVerifiedBadge: true
      }
    }
  });
});

trustRouter.post('/trust/partner/verification/request', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;
  if (caller.isAdmin) {
    return res.status(400).json({ success: false, message: 'Use admin verification endpoint to update partners.' });
  }

  const existing = await getPartnerVerification(caller.userId);
  if (existing?.account_suspended) {
    return res.status(403).json({ success: false, message: 'Suspended accounts cannot request verification.' });
  }

  const now = new Date().toISOString();
  const next: PartnerVerificationRecord = {
    id: existing?.id || crypto.randomUUID(),
    partner_user_id: caller.userId,
    partner_name: sanitizeText(req.body?.partnerName || existing?.partner_name || '', 120) || null,
    partner_role: sanitizeText(caller.session?.role || existing?.partner_role || 'vehicle_owner', 40),
    status: existing?.status === 'verified' ? 'verified' : 'pending',
    vehicle_docs_submitted: Boolean(req.body?.vehicleDocsSubmitted ?? existing?.vehicle_docs_submitted ?? true),
    // Never allow partner self-verification of admin/identity/vehicle checks
    identity_verified: existing?.identity_verified ?? false,
    vehicle_info_verified: existing?.vehicle_info_verified ?? false,
    admin_approved: existing?.admin_approved ?? false,
    account_suspended: existing?.account_suspended ?? false,
    badge_active: existing ? computeBadgeActive(existing) : false,
    approved_by: existing?.approved_by ?? null,
    approved_at: existing?.approved_at ?? null,
    revoked_at: existing?.revoked_at ?? null,
    admin_notes: existing?.admin_notes ?? null,
    requested_documents: existing?.requested_documents ?? null,
    created_at: existing?.created_at || now,
    updated_at: now
  };

  await savePartnerVerification(next);
  await addPartnerVerificationLog({
    id: crypto.randomUUID(),
    partner_user_id: caller.userId,
    action: 'partner_submitted_for_review',
    previous_status: existing?.status || 'unverified',
    new_status: next.status,
    actor_id: caller.userId,
    actor_role: String(caller.session?.role || 'partner'),
    notes: sanitizeText(req.body?.notes, 300) || 'Partner submitted verification documents for admin review.',
    metadata: { vehicleDocsSubmitted: next.vehicle_docs_submitted },
    created_at: now
  });

  return res.json({ success: true, verification: next });
});

trustRouter.post('/trust/admin/partners/:partnerId/verification', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const partnerId = sanitizeText(req.params.partnerId, 96);
  const action = sanitizeText(req.body?.action, 40);
  const allowedActions = ['approve', 'reject', 'request_documents', 'suspend', 'reinstate'];
  if (!partnerId || !allowedActions.includes(action)) {
    return res.status(400).json({
      success: false,
      message: 'Valid partnerId and action (approve, reject, request_documents, suspend, reinstate) are required.'
    });
  }

  const existing = await getPartnerVerification(partnerId);
  const userObj = await findSupabaseUserById(partnerId);
  const now = new Date().toISOString();

  const vehicleDocsSubmitted =
    req.body?.vehicleDocsSubmitted !== undefined
      ? Boolean(req.body.vehicleDocsSubmitted)
      : (existing?.vehicle_docs_submitted ?? false);
  const identityVerified =
    req.body?.identityVerified !== undefined
      ? Boolean(req.body.identityVerified)
      : (existing?.identity_verified ?? false);
  const vehicleInfoVerified =
    req.body?.vehicleInfoVerified !== undefined
      ? Boolean(req.body.vehicleInfoVerified)
      : (existing?.vehicle_info_verified ?? false);

  let status: PartnerVerificationStatus = existing?.status || 'unverified';
  let adminApproved = existing?.admin_approved ?? false;
  let accountSuspended = existing?.account_suspended ?? false;
  let approvedBy = existing?.approved_by ?? null;
  let approvedAt = existing?.approved_at ?? null;
  let revokedAt = existing?.revoked_at ?? null;

  if (action === 'approve') {
    if (!vehicleDocsSubmitted || !identityVerified || !vehicleInfoVerified) {
      return res.status(400).json({
        success: false,
        message:
          'All verification criteria (vehicle documents submitted, identity verified, and vehicle information verified) must be confirmed before granting Zuggi Verified Partner status.'
      });
    }
    status = 'verified';
    adminApproved = true;
    accountSuspended = false;
    approvedBy = admin.actor;
    approvedAt = now;
    revokedAt = null;
  } else if (action === 'reject') {
    status = 'rejected';
    adminApproved = false;
    revokedAt = existing?.badge_active ? now : existing?.revoked_at ?? null;
  } else if (action === 'request_documents') {
    status = 'documents_required';
    adminApproved = false;
    revokedAt = existing?.badge_active ? now : existing?.revoked_at ?? null;
  } else if (action === 'suspend') {
    // Automatically remove Verified Partner badge when suspended
    status = 'suspended';
    adminApproved = false;
    accountSuspended = true;
    revokedAt = now;
  } else if (action === 'reinstate') {
    // Reinstating moves to pending; admin must explicitly re-approve after review
    status = 'pending';
    accountSuspended = false;
    adminApproved = false;
  }

  const next: PartnerVerificationRecord = {
    id: existing?.id || crypto.randomUUID(),
    partner_user_id: partnerId,
    partner_name: sanitizeText(req.body?.partnerName || userObj?.name || existing?.partner_name || '', 120) || null,
    partner_role: sanitizeText(req.body?.partnerRole || userObj?.role || existing?.partner_role || 'vehicle_owner', 40),
    status,
    vehicle_docs_submitted: vehicleDocsSubmitted,
    identity_verified: identityVerified,
    vehicle_info_verified: vehicleInfoVerified,
    admin_approved: adminApproved,
    account_suspended: accountSuspended,
    badge_active: false,
    approved_by: approvedBy,
    approved_at: approvedAt,
    revoked_at: revokedAt,
    admin_notes: sanitizeText(req.body?.notes, 500) || existing?.admin_notes || null,
    requested_documents:
      action === 'request_documents'
        ? sanitizeText(req.body?.requestedDocuments, 400) || 'Please submit RC, Insurance, Permit & ID proof.'
        : (existing?.requested_documents ?? null),
    created_at: existing?.created_at || now,
    updated_at: now
  };
  next.badge_active = computeBadgeActive(next);

  await savePartnerVerification(next);
  await addPartnerVerificationLog({
    id: crypto.randomUUID(),
    partner_user_id: partnerId,
    action: `admin_${action}`,
    previous_status: existing?.status || 'unverified',
    new_status: next.status,
    actor_id: admin.actor,
    actor_role: 'admin',
    notes: next.admin_notes,
    metadata: {
      badgeActive: next.badge_active,
      vehicleDocsSubmitted: next.vehicle_docs_submitted,
      identityVerified: next.identity_verified,
      vehicleInfoVerified: next.vehicle_info_verified
    },
    created_at: now
  });

  await appendAdminAuditLog(
    admin.actor,
    `partner_verification_${action}`,
    'partner_verification',
    partnerId,
    `Admin ${action} for partner ${next.partner_name || partnerId} (badgeActive=${next.badge_active})`,
    { status: next.status, badgeActive: next.badge_active }
  );

  return res.json({ success: true, verification: next });
});

async function savePartnerVerification(rec: PartnerVerificationRecord): Promise<void> {
  memPartnerVerifications.set(rec.partner_user_id, rec);
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('partner_verifications').upsert(rec, { onConflict: 'partner_user_id' });
    }
  }
}

async function addPartnerVerificationLog(log: PartnerVerificationLog): Promise<void> {
  memPartnerVerificationLogs.unshift(log);
  if (memPartnerVerificationLogs.length > 500) memPartnerVerificationLogs.pop();
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('partner_verification_logs').insert(log);
    }
  }
}

async function listPartnerVerificationLogs(partnerUserId?: string): Promise<PartnerVerificationLog[]> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      let q = client
        .from('partner_verification_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (partnerUserId) q = q.eq('partner_user_id', partnerUserId);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) return data as PartnerVerificationLog[];
    }
  }
  return partnerUserId
    ? memPartnerVerificationLogs.filter((l) => l.partner_user_id === partnerUserId)
    : memPartnerVerificationLogs.slice(0, 100);
}

// -----------------------------------------------------------------------------
// MODULE 5: Customer Loyalty & Repeat Booking Credits
// -----------------------------------------------------------------------------

trustRouter.get('/trust/loyalty/summary', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const targetUserId =
    caller.isAdmin && typeof req.query.userId === 'string' && req.query.userId.trim()
      ? sanitizeText(req.query.userId, 96)
      : caller.userId;

  const settings = await loadSettings();
  const account = await getOrCreateLoyaltyAccount(targetUserId);
  const transactions = await listLoyaltyTransactionsForUser(targetUserId);

  return res.json({
    success: true,
    loyaltyEnabled: settings.loyalty_enabled,
    nonWithdrawableNotice:
      'Zuggi Loyalty Credits are non-withdrawable and redeemable only as platform booking credits without modifying partner payouts or existing settlement rules.',
    account,
    milestones: [
      {
        code: 'MILESTONE_2',
        tripsRequired: 2,
        creditInr: settings.loyalty_milestone_2_credit_inr,
        label: '2nd Completed Booking',
        achieved: account.verified_completed_trips >= 2
      },
      {
        code: 'MILESTONE_5',
        tripsRequired: 5,
        creditInr: settings.loyalty_milestone_5_credit_inr,
        label: '5th Completed Booking',
        achieved: account.verified_completed_trips >= 5
      },
      {
        code: 'MILESTONE_10',
        tripsRequired: 10,
        creditInr: settings.loyalty_milestone_10_credit_inr,
        label: settings.loyalty_milestone_10_label,
        achieved: account.verified_completed_trips >= 10
      }
    ],
    rules: {
      minBookingValueInr: settings.loyalty_min_booking_value_inr,
      maxRedemptionPerBookingInr: settings.loyalty_max_redemption_per_booking_inr
    },
    transactions
  });
});

trustRouter.post('/trust/loyalty/evaluate-trip', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.body?.bookingId, 96);
  if (!bookingId) {
    return res.status(400).json({ success: false, message: 'bookingId is required.' });
  }

  const settings = await loadSettings();
  if (!settings.loyalty_enabled) {
    return res.json({
      success: true,
      awarded: false,
      reason: 'loyalty_program_inactive',
      message: 'Loyalty program is currently disabled in Admin settings.'
    });
  }

  const booking = await resolveBookingContext(bookingId, {
    customerId: caller.isAdmin ? sanitizeText(req.body?.customerId, 96) : caller.userId,
    status: sanitizeText(req.body?.status, 40),
    totalAmount: Number(req.body?.totalAmount || 0),
    paymentStatus: sanitizeText(req.body?.paymentStatus, 40)
  });

  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found.' });
  }
  if (!caller.isAdmin && booking.customerId !== caller.userId) {
    return res.status(403).json({ success: false, message: 'Cannot evaluate loyalty for another customer.' });
  }
  if (isCancelledOrRefundedStatus(booking.status, booking.paymentStatus)) {
    return res.json({
      success: true,
      awarded: false,
      reason: 'booking_cancelled_or_refunded',
      message: 'Cancelled or refunded bookings are not eligible for loyalty credits.'
    });
  }
  if (!isCompletedBookingStatus(booking.status)) {
    return res.json({
      success: true,
      awarded: false,
      reason: 'trip_not_completed',
      message: 'Loyalty credits are awarded only after a verified completed trip.'
    });
  }
  if (booking.totalAmount < settings.loyalty_min_booking_value_inr) {
    return res.json({
      success: true,
      awarded: false,
      reason: 'below_min_booking_value',
      message: `Booking value must be at least ₹${settings.loyalty_min_booking_value_inr} to qualify.`
    });
  }

  const account = await getOrCreateLoyaltyAccount(booking.customerId);
  const tripDedupKey = `loyalty_trip:${booking.customerId}:${booking.id}`;
  const existingTxs = await listLoyaltyTransactionsForUser(booking.customerId);
  const alreadyCounted = existingTxs.some((t) => t.booking_id === booking.id && t.tx_type === 'milestone_credit');

  // Count completed trip idempotently via trip completion tracking
  const tripCountMarkerKey = `trip_counted:${booking.customerId}:${booking.id}`;
  const seenMarker = memLoyaltyTripCounted.has(tripCountMarkerKey) || alreadyCounted;
  if (!seenMarker) {
    memLoyaltyTripCounted.add(tripCountMarkerKey);
    account.verified_completed_trips += 1;
    await saveLoyaltyAccount(account);
  }

  const milestoneMap: Array<{ count: number; code: string; amount: number; label: string }> = [
    { count: 2, code: 'MILESTONE_2', amount: settings.loyalty_milestone_2_credit_inr, label: '2nd Completed Booking Reward' },
    { count: 5, code: 'MILESTONE_5', amount: settings.loyalty_milestone_5_credit_inr, label: '5th Completed Booking Reward' },
    { count: 10, code: 'MILESTONE_10', amount: settings.loyalty_milestone_10_credit_inr, label: settings.loyalty_milestone_10_label }
  ];

  const matched = milestoneMap.find((m) => m.count === account.verified_completed_trips && m.amount > 0);
  if (!matched) {
    return res.json({
      success: true,
      awarded: false,
      reason: 'milestone_not_reached',
      verifiedCompletedTrips: account.verified_completed_trips,
      account
    });
  }

  const dedupKey = `loyalty_milestone:${booking.customerId}:${matched.code}`;
  const tx: LoyaltyTransaction = {
    id: crypto.randomUUID(),
    user_id: booking.customerId,
    booking_id: booking.id,
    booking_reference: booking.bookingReference,
    tx_type: 'milestone_credit',
    milestone_code: matched.code,
    amount_inr: matched.amount,
    is_withdrawable: false,
    status: 'posted',
    description: `${matched.label} (non-withdrawable credit for ${booking.bookingReference})`,
    dedup_key: `${dedupKey}:${tripDedupKey.slice(0, 0)}`.replace(/:$/, ''),
    created_by: caller.isAdmin ? 'admin' : 'system',
    created_at: new Date().toISOString()
  };

  const ins = await insertLoyaltyTransaction(tx);
  if (!ins.inserted) {
    return res.json({
      success: true,
      awarded: false,
      reason: 'duplicate_reward_blocked',
      account
    });
  }

  account.available_credits_inr = Number((account.available_credits_inr + matched.amount).toFixed(2));
  account.lifetime_earned_inr = Number((account.lifetime_earned_inr + matched.amount).toFixed(2));
  await saveLoyaltyAccount(account);

  return res.json({
    success: true,
    awarded: true,
    milestone: matched.code,
    creditedInr: matched.amount,
    account,
    transaction: tx
  });
});

const memLoyaltyTripCounted = new Set<string>();

trustRouter.post('/trust/loyalty/redeem', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const settings = await loadSettings();
  if (!settings.loyalty_enabled) {
    return res.status(400).json({ success: false, message: 'Loyalty credit redemption is currently disabled by admin.' });
  }

  const bookingId = sanitizeText(req.body?.bookingId, 96);
  const requestedAmount = toFiniteNumber(req.body?.amountInr, 0, 0, settings.loyalty_max_redemption_per_booking_inr);

  if (!bookingId || requestedAmount <= 0) {
    return res.status(400).json({ success: false, message: 'Valid bookingId and positive redemption amount are required.' });
  }

  const account = await getOrCreateLoyaltyAccount(caller.userId);
  if (account.available_credits_inr < requestedAmount) {
    return res.status(400).json({ success: false, message: 'Insufficient available loyalty credits.' });
  }

  const dedupKey = `loyalty_redeem:${caller.userId}:${bookingId}`;
  const tx: LoyaltyTransaction = {
    id: crypto.randomUUID(),
    user_id: caller.userId,
    booking_id: bookingId,
    booking_reference: generateBookingReference(bookingId),
    tx_type: 'redemption',
    milestone_code: null,
    amount_inr: -requestedAmount,
    is_withdrawable: false,
    status: 'posted',
    description: `Loyalty credit applied to booking ${generateBookingReference(bookingId)} (non-withdrawable)`,
    dedup_key: dedupKey,
    created_by: caller.userId,
    created_at: new Date().toISOString()
  };

  const ins = await insertLoyaltyTransaction(tx);
  if (!ins.inserted) {
    return res.status(409).json({ success: false, message: 'Loyalty credit has already been applied to this booking.' });
  }

  account.available_credits_inr = Number((account.available_credits_inr - requestedAmount).toFixed(2));
  account.lifetime_redeemed_inr = Number((account.lifetime_redeemed_inr + requestedAmount).toFixed(2));
  await saveLoyaltyAccount(account);

  return res.json({ success: true, redeemedInr: requestedAmount, account, transaction: tx });
});

// -----------------------------------------------------------------------------
// MODULE 6: Customer & Partner Referral System (Anti-Fraud & Admin Reversal)
// -----------------------------------------------------------------------------

async function getOrCreateReferralCode(
  userId: string,
  role: 'customer' | 'partner',
  phone?: string
): Promise<ReferralCodeRecord> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client.from('referral_codes').select('*').eq('user_id', userId).maybeSingle();
      if (data) {
        memReferralCodesByUser.set(userId, data as ReferralCodeRecord);
        memReferralCodesByCode.set(data.referral_code, data as ReferralCodeRecord);
        return data as ReferralCodeRecord;
      }
    }
  }
  const existing = memReferralCodesByUser.get(userId);
  if (existing) return existing;

  const prefix = role === 'partner' ? 'ZUGP' : 'ZUGC';
  const suffix = crypto
    .createHash('sha256')
    .update(`refcode:${userId}:${Date.now()}:${crypto.randomBytes(4).toString('hex')}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  const code = `${prefix}-${suffix}`;
  const normPhone = normalizePhone10(phone || '');

  const rec: ReferralCodeRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    user_role: role,
    referral_code: code,
    owner_phone_hash: normPhone.length === 10 ? hashIdentifier(normPhone) : null,
    active: true,
    created_at: new Date().toISOString()
  };
  memReferralCodesByUser.set(userId, rec);
  memReferralCodesByCode.set(code, rec);

  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('referral_codes').upsert(rec, { onConflict: 'user_id' });
    }
  }
  return rec;
}

async function findReferralCode(code: string): Promise<ReferralCodeRecord | null> {
  const clean = sanitizeText(code, 32).toUpperCase();
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client.from('referral_codes').select('*').eq('referral_code', clean).maybeSingle();
      if (data) {
        memReferralCodesByCode.set(clean, data as ReferralCodeRecord);
        memReferralCodesByUser.set(data.user_id, data as ReferralCodeRecord);
        return data as ReferralCodeRecord;
      }
    }
  }
  return memReferralCodesByCode.get(clean) || null;
}

async function listReferralEvents(referrerUserId?: string): Promise<ReferralEventRecord[]> {
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      let q = client.from('referral_events').select('*').order('created_at', { ascending: false }).limit(200);
      if (referrerUserId) q = q.eq('referrer_user_id', referrerUserId);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        return data.map((r: any) => ({ ...r, reward_amount_inr: Number(r.reward_amount_inr || 0) }));
      }
    }
  }
  const all = Array.from(memReferralEvents.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return referrerUserId ? all.filter((e) => e.referrer_user_id === referrerUserId) : all;
}

async function saveReferralEvent(ev: ReferralEventRecord): Promise<void> {
  memReferralEvents.set(ev.id, ev);
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('referral_events').upsert(ev, { onConflict: 'id' });
    }
  }
}

trustRouter.get('/trust/referrals/me', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const settings = await loadSettings();
  const isPartner = ['driver', 'vehicle_owner', 'fleet_partner', 'transporter'].includes(
    String(caller.session?.role || '')
  );
  const role: 'customer' | 'partner' = isPartner ? 'partner' : 'customer';

  // Partner referral requires Verified Partner status to earn partner referral codes/rewards
  let partnerVerified = false;
  if (role === 'partner') {
    const pv = await getPartnerVerification(caller.userId);
    partnerVerified = Boolean(pv?.badge_active);
  }

  const codeRecord =
    role === 'customer' || partnerVerified
      ? await getOrCreateReferralCode(caller.userId, role, caller.session?.phone10)
      : null;

  const events = await listReferralEvents(caller.userId);
  const totalCreditedInr = events
    .filter((e) => e.status === 'credited')
    .reduce((sum, e) => sum + Number(e.reward_amount_inr || 0), 0);

  return res.json({
    success: true,
    role,
    programEnabled: role === 'partner' ? settings.partner_referral_enabled : settings.customer_referral_enabled,
    partnerVerified,
    referralCode: codeRecord?.referral_code || null,
    eligibilityNotice:
      role === 'partner'
        ? partnerVerified
          ? `Refer other vehicle owners. Benefits unlock after the referred partner is verified and completes ${settings.partner_referral_required_trips} eligible trips.`
          : 'Only Zuggi Verified Partners can generate and earn partner referral rewards.'
        : `Share your code. Credits unlock only after the referred customer completes their first eligible paid booking of ₹${settings.customer_referral_min_booking_inr}+.`,
    rules:
      role === 'partner'
        ? {
            requiredTrips: settings.partner_referral_required_trips,
            benefitLabel: settings.partner_referral_benefit_label,
            creditInr: settings.partner_referral_credit_inr,
            maxRewardCapInr: settings.partner_referral_max_reward_cap_inr
          }
        : {
            rewardInr: settings.customer_referral_reward_inr,
            minBookingInr: settings.customer_referral_min_booking_inr,
            maxRewardCapInr: settings.customer_referral_max_reward_cap_inr
          },
    stats: {
      totalReferred: events.length,
      creditedCount: events.filter((e) => e.status === 'credited').length,
      pendingCount: events.filter((e) => e.status === 'registered' || e.status === 'qualified').length,
      totalCreditedInr
    },
    history: events
  });
});

trustRouter.post('/trust/referrals/apply', trustActionRateLimiter, async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const code = sanitizeText(req.body?.referralCode, 32).toUpperCase();
  const deviceFingerprint = sanitizeText(req.body?.deviceFingerprint, 128);
  if (!code) {
    return res.status(400).json({ success: false, message: 'Referral code is required.' });
  }

  const settings = await loadSettings();
  const refCode = await findReferralCode(code);
  if (!refCode || !refCode.active) {
    return res.status(404).json({ success: false, message: 'Referral code not found or inactive.' });
  }

  if (refCode.user_role === 'customer' && !settings.customer_referral_enabled) {
    return res.status(400).json({ success: false, message: 'Customer referral program is currently inactive.' });
  }
  if (refCode.user_role === 'partner' && !settings.partner_referral_enabled) {
    return res.status(400).json({ success: false, message: 'Partner referral program is currently inactive.' });
  }

  // Fraud check 1: Block self-referral by user ID
  if (refCode.user_id === caller.userId) {
    return res.status(400).json({ success: false, message: 'Self-referrals are not allowed.' });
  }

  // Fraud check 2: Block self-referral by same normalized phone number
  const callerPhone10 = normalizePhone10(caller.session?.phone10 || req.body?.phone || '');
  const callerPhoneHash = callerPhone10.length === 10 ? hashIdentifier(callerPhone10) : null;
  if (callerPhoneHash && refCode.owner_phone_hash && callerPhoneHash === refCode.owner_phone_hash) {
    return res.status(400).json({ success: false, message: 'Self-referral detected on matching phone number.' });
  }

  // Fraud check 3: Prevent duplicate referral for same referred user or phone
  const allEvents = await listReferralEvents();
  const duplicateUser = allEvents.find((e) => e.referred_user_id === caller.userId);
  if (duplicateUser) {
    return res.status(409).json({ success: false, message: 'A referral code has already been applied to this account.' });
  }
  if (callerPhoneHash) {
    const duplicatePhone = allEvents.find((e) => e.referred_phone_hash === callerPhoneHash);
    if (duplicatePhone) {
      return res.status(409).json({ success: false, message: 'This phone number has already used a referral code.' });
    }
  }

  const now = new Date().toISOString();
  const event: ReferralEventRecord = {
    id: crypto.randomUUID(),
    referral_type: refCode.user_role,
    referral_code: refCode.referral_code,
    referrer_user_id: refCode.user_id,
    referred_user_id: caller.userId,
    referred_phone_hash: callerPhoneHash,
    device_fingerprint_hash: deviceFingerprint ? hashIdentifier(deviceFingerprint) : null,
    qualifying_booking_id: null,
    qualifying_trips_count: 0,
    reward_amount_inr: 0,
    reward_benefit_label: null,
    status: 'registered',
    fraud_reason: null,
    credited_at: null,
    reversed_at: null,
    reversed_by: null,
    reversal_reason: null,
    created_at: now,
    updated_at: now
  };

  await saveReferralEvent(event);

  return res.status(201).json({
    success: true,
    event,
    message:
      refCode.user_role === 'partner'
        ? `Partner referral code applied. Rewards unlock after verification and ${settings.partner_referral_required_trips} eligible completed trips.`
        : `Referral code applied. Reward unlocks after your first eligible completed paid booking of ₹${settings.customer_referral_min_booking_inr}+.`
  });
});

trustRouter.post('/trust/referrals/evaluate', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const referredUserId =
    caller.isAdmin && req.body?.referredUserId ? sanitizeText(req.body.referredUserId, 96) : caller.userId;

  const settings = await loadSettings();
  const allEvents = await listReferralEvents();
  const ev = allEvents.find((e) => e.referred_user_id === referredUserId);
  if (!ev) {
    return res.json({ success: true, credited: false, reason: 'no_referral_found' });
  }
  if (ev.status === 'credited') {
    return res.json({ success: true, credited: false, reason: 'already_credited', event: ev });
  }
  if (ev.status === 'reversed' || ev.status === 'rejected_fraud') {
    return res.json({ success: true, credited: false, reason: 'blocked_or_reversed', event: ev });
  }

  const referrerEvents = allEvents.filter((e) => e.referrer_user_id === ev.referrer_user_id && e.status === 'credited');
  const alreadyEarned = referrerEvents.reduce((s, e) => s + Number(e.reward_amount_inr || 0), 0);

  if (ev.referral_type === 'customer') {
    if (!settings.customer_referral_enabled) {
      return res.json({ success: true, credited: false, reason: 'program_disabled' });
    }
    const bookingId = sanitizeText(req.body?.bookingId, 96);
    const booking = bookingId
      ? await resolveBookingContext(bookingId, {
          customerId: referredUserId,
          status: sanitizeText(req.body?.status, 40),
          totalAmount: Number(req.body?.totalAmount || 0),
          paymentStatus: sanitizeText(req.body?.paymentStatus, 40)
        })
      : null;

    if (!booking || booking.customerId !== referredUserId) {
      return res.json({ success: true, credited: false, reason: 'qualifying_booking_missing' });
    }
    if (isCancelledOrRefundedStatus(booking.status, booking.paymentStatus) || !isCompletedBookingStatus(booking.status)) {
      return res.json({ success: true, credited: false, reason: 'booking_not_completed_paid' });
    }
    if (booking.totalAmount < settings.customer_referral_min_booking_inr) {
      return res.json({ success: true, credited: false, reason: 'below_min_booking_value' });
    }

    const remainingCap = Math.max(0, settings.customer_referral_max_reward_cap_inr - alreadyEarned);
    const awardAmount = Math.min(settings.customer_referral_reward_inr, remainingCap);
    if (awardAmount <= 0) {
      return res.json({ success: true, credited: false, reason: 'referrer_reward_cap_reached' });
    }

    const dedupKey = `referral_customer_reward:${ev.id}`;
    const tx: LoyaltyTransaction = {
      id: crypto.randomUUID(),
      user_id: ev.referrer_user_id,
      booking_id: booking.id,
      booking_reference: booking.bookingReference,
      tx_type: 'referral_credit',
      milestone_code: 'CUSTOMER_REFERRAL',
      amount_inr: awardAmount,
      is_withdrawable: false,
      status: 'posted',
      description: `Customer referral reward for referred booking ${booking.bookingReference} (non-withdrawable)`,
      dedup_key: dedupKey,
      created_by: 'system',
      created_at: new Date().toISOString()
    };

    const ins = await insertLoyaltyTransaction(tx);
    if (!ins.inserted) {
      return res.json({ success: true, credited: false, reason: 'duplicate_reward_blocked' });
    }

    const acc = await getOrCreateLoyaltyAccount(ev.referrer_user_id);
    acc.available_credits_inr = Number((acc.available_credits_inr + awardAmount).toFixed(2));
    acc.lifetime_earned_inr = Number((acc.lifetime_earned_inr + awardAmount).toFixed(2));
    await saveLoyaltyAccount(acc);

    ev.qualifying_booking_id = booking.id;
    ev.qualifying_trips_count = 1;
    ev.reward_amount_inr = awardAmount;
    ev.reward_benefit_label = `₹${awardAmount} Non-Withdrawable Booking Credit`;
    ev.status = 'credited';
    ev.credited_at = new Date().toISOString();
    ev.updated_at = ev.credited_at;
    await saveReferralEvent(ev);

    return res.json({ success: true, credited: true, event: ev, transaction: tx });
  } else {
    // Partner referral: requires referred partner verification + N eligible completed trips
    if (!settings.partner_referral_enabled) {
      return res.json({ success: true, credited: false, reason: 'program_disabled' });
    }
    const referredVerification = await getPartnerVerification(referredUserId);
    if (!referredVerification?.badge_active) {
      return res.json({
        success: true,
        credited: false,
        reason: 'referred_partner_not_verified',
        message: 'Referred partner must be verified by admin before partner referral rewards unlock.'
      });
    }
    const perf = await computePartnerPerformanceForUser(referredUserId, settings);
    const completedTrips = Math.max(
      perf.completedTrips,
      caller.isAdmin ? toFiniteNumber(req.body?.verifiedCompletedTripsOverride, 0, 0, 1000) : 0
    );
    ev.qualifying_trips_count = completedTrips;

    if (completedTrips < settings.partner_referral_required_trips) {
      ev.updated_at = new Date().toISOString();
      await saveReferralEvent(ev);
      return res.json({
        success: true,
        credited: false,
        reason: 'insufficient_completed_trips',
        completedTrips,
        requiredTrips: settings.partner_referral_required_trips
      });
    }

    const remainingCap = Math.max(0, settings.partner_referral_max_reward_cap_inr - alreadyEarned);
    const awardAmount = Math.min(settings.partner_referral_credit_inr, remainingCap);
    if (awardAmount <= 0) {
      return res.json({ success: true, credited: false, reason: 'referrer_reward_cap_reached' });
    }

    const dedupKey = `referral_partner_reward:${ev.id}`;
    const tx: LoyaltyTransaction = {
      id: crypto.randomUUID(),
      user_id: ev.referrer_user_id,
      booking_id: null,
      booking_reference: null,
      tx_type: 'referral_credit',
      milestone_code: 'PARTNER_REFERRAL',
      amount_inr: awardAmount,
      is_withdrawable: false,
      status: 'posted',
      description: `Partner referral benefit (${settings.partner_referral_benefit_label}) after ${completedTrips} verified trips`,
      dedup_key: dedupKey,
      created_by: 'system',
      created_at: new Date().toISOString()
    };

    const ins = await insertLoyaltyTransaction(tx);
    if (!ins.inserted) {
      return res.json({ success: true, credited: false, reason: 'duplicate_reward_blocked' });
    }

    const acc = await getOrCreateLoyaltyAccount(ev.referrer_user_id);
    acc.available_credits_inr = Number((acc.available_credits_inr + awardAmount).toFixed(2));
    acc.lifetime_earned_inr = Number((acc.lifetime_earned_inr + awardAmount).toFixed(2));
    await saveLoyaltyAccount(acc);

    ev.reward_amount_inr = awardAmount;
    ev.reward_benefit_label = settings.partner_referral_benefit_label;
    ev.status = 'credited';
    ev.credited_at = new Date().toISOString();
    ev.updated_at = ev.credited_at;
    await saveReferralEvent(ev);

    return res.json({ success: true, credited: true, event: ev, transaction: tx });
  }
});

trustRouter.post('/trust/admin/referrals/:referralId/reverse', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const referralId = sanitizeText(req.params.referralId, 96);
  const reason = sanitizeText(req.body?.reason, 300) || 'Admin fraud review reversal';
  const allEvents = await listReferralEvents();
  const ev = allEvents.find((e) => e.id === referralId);
  if (!ev) {
    return res.status(404).json({ success: false, message: 'Referral record not found.' });
  }
  if (ev.status === 'reversed') {
    return res.status(409).json({ success: false, message: 'Referral reward has already been reversed.' });
  }

  const now = new Date().toISOString();
  const wasCredited = ev.status === 'credited' && ev.reward_amount_inr > 0;
  ev.status = 'reversed';
  ev.reversed_at = now;
  ev.reversed_by = admin.actor;
  ev.reversal_reason = reason;
  ev.updated_at = now;
  await saveReferralEvent(ev);

  if (wasCredited) {
    const acc = await getOrCreateLoyaltyAccount(ev.referrer_user_id);
    const deduct = Math.min(acc.available_credits_inr, ev.reward_amount_inr);
    acc.available_credits_inr = Number((acc.available_credits_inr - deduct).toFixed(2));
    await saveLoyaltyAccount(acc);

    await insertLoyaltyTransaction({
      id: crypto.randomUUID(),
      user_id: ev.referrer_user_id,
      booking_id: ev.qualifying_booking_id,
      booking_reference: null,
      tx_type: 'admin_reversal',
      milestone_code: 'REFERRAL_REVERSAL',
      amount_inr: -deduct,
      is_withdrawable: false,
      status: 'posted',
      description: `Admin reversed referral reward (${ev.referral_code}): ${reason}`,
      dedup_key: `referral_reversal:${ev.id}`,
      created_by: admin.actor,
      created_at: now
    });
  }

  await appendAdminAuditLog(
    admin.actor,
    'referral_reward_reversed',
    'referral_event',
    ev.id,
    `Reversed referral ${ev.referral_code} (${ev.referrer_user_id} -> ${ev.referred_user_id}): ${reason}`,
    { amountReversedInr: wasCredited ? ev.reward_amount_inr : 0 }
  );

  return res.json({ success: true, event: ev });
});

// -----------------------------------------------------------------------------
// MODULE 7: Booking Complaint Management (Strictly NO automatic refunds)
// -----------------------------------------------------------------------------

async function listComplaints(filters?: { customerId?: string; bookingId?: string; status?: string }) {
  let list: BookingComplaintRecord[] = [];
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      let q = client.from('booking_complaints').select('*').order('created_at', { ascending: false }).limit(300);
      if (filters?.customerId) q = q.eq('customer_id', filters.customerId);
      if (filters?.bookingId) q = q.eq('booking_id', filters.bookingId);
      if (filters?.status) q = q.eq('status', filters.status);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        list = data as BookingComplaintRecord[];
        return list;
      }
    }
  }
  list = Array.from(memComplaints.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (filters?.customerId) list = list.filter((c) => c.customer_id === filters.customerId);
  if (filters?.bookingId) {
    const needle = filters.bookingId.toLowerCase();
    list = list.filter(
      (c) =>
        c.booking_id.toLowerCase().includes(needle) ||
        String(c.booking_reference || '').toLowerCase().includes(needle)
    );
  }
  if (filters?.status && filters.status !== 'ALL') list = list.filter((c) => c.status === filters.status);
  return list;
}

trustRouter.post('/trust/complaints', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.body?.bookingId, 96);
  const category = sanitizeText(req.body?.category, 80) as ComplaintCategory;
  const description = sanitizeText(req.body?.description, 1500);

  if (!bookingId) {
    return res.status(400).json({ success: false, message: 'Booking ID is required.' });
  }
  if (!ALLOWED_COMPLAINT_CATEGORIES.includes(category)) {
    return res.status(400).json({ success: false, message: 'Invalid complaint category selected.' });
  }
  if (description.length < 10) {
    return res.status(400).json({
      success: false,
      message: 'Please provide at least 10 characters describing the issue.'
    });
  }

  const booking = await resolveBookingContext(bookingId, {
    customerId: caller.isAdmin ? sanitizeText(req.body?.customerId, 96) : caller.userId
  });
  if (booking && !caller.isAdmin && booking.customerId !== caller.userId) {
    return res.status(403).json({ success: false, message: 'You can only file complaints for your own bookings.' });
  }

  const now = new Date().toISOString();
  const code = `CMP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  const complaint: BookingComplaintRecord = {
    id: crypto.randomUUID(),
    complaint_code: code,
    booking_id: bookingId,
    booking_reference: booking?.bookingReference || generateBookingReference(bookingId),
    customer_id: booking?.customerId || caller.userId,
    customer_name: sanitizeText(req.body?.customerName, 120) || null,
    partner_id: booking?.ownerId || booking?.driverId || sanitizeText(req.body?.partnerId, 96) || null,
    category,
    description,
    status: 'Open',
    internal_notes: null,
    resolution_details: null,
    history: [
      {
        at: now,
        actor: caller.userId,
        status: 'Open',
        note: `Complaint logged under "${category}".`
      }
    ],
    created_at: now,
    updated_at: now
  };

  memComplaints.set(complaint.id, complaint);
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('booking_complaints').insert(complaint);
    }
  }

  return res.status(201).json({
    success: true,
    complaint,
    note: 'Complaint recorded for admin review. Any payment or refund decisions follow existing Zuggi verification policies and are never auto-issued.'
  });
});

trustRouter.get('/trust/complaints', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.query.bookingId, 96) || undefined;
  const status = sanitizeText(req.query.status, 32) || undefined;

  const list = await listComplaints({
    customerId: caller.isAdmin ? undefined : caller.userId,
    bookingId,
    status
  });

  // Never expose internal admin notes to customers
  const sanitized = caller.isAdmin
    ? list
    : list.map(({ internal_notes: _hidden, ...pub }) => pub);

  return res.json({ success: true, complaints: sanitized });
});

trustRouter.patch('/trust/admin/complaints/:complaintId', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const complaintId = sanitizeText(req.params.complaintId, 96);
  let complaint = memComplaints.get(complaintId) || null;
  if (!complaint && (await hasNativeTrustTables())) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client.from('booking_complaints').select('*').eq('id', complaintId).maybeSingle();
      if (data) complaint = data as BookingComplaintRecord;
    }
  }
  if (!complaint) {
    return res.status(404).json({ success: false, message: 'Complaint not found.' });
  }

  const nextStatus = sanitizeText(req.body?.status || complaint.status, 32) as ComplaintStatus;
  if (!ALLOWED_COMPLAINT_STATUSES.includes(nextStatus)) {
    return res.status(400).json({ success: false, message: 'Invalid complaint status.' });
  }

  const internalNotes =
    req.body?.internalNotes !== undefined
      ? sanitizeText(req.body.internalNotes, 1500)
      : complaint.internal_notes;
  const resolutionDetails =
    req.body?.resolutionDetails !== undefined
      ? sanitizeText(req.body.resolutionDetails, 1500)
      : complaint.resolution_details;

  const now = new Date().toISOString();
  complaint.status = nextStatus;
  complaint.internal_notes = internalNotes || null;
  complaint.resolution_details = resolutionDetails || null;
  complaint.history = [
    ...(complaint.history || []),
    {
      at: now,
      actor: admin.actor,
      status: nextStatus,
      note: resolutionDetails || internalNotes || `Status changed to ${nextStatus}`
    }
  ];
  complaint.updated_at = now;

  memComplaints.set(complaint.id, complaint);
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('booking_complaints').upsert(complaint, { onConflict: 'id' });
    }
  }

  await appendAdminAuditLog(
    admin.actor,
    'complaint_updated',
    'booking_complaint',
    complaint.id,
    `Updated complaint ${complaint.complaint_code} (${complaint.booking_reference}) -> ${nextStatus}`,
    { bookingId: complaint.booking_id, status: nextStatus }
  );

  return res.json({ success: true, complaint });
});

// -----------------------------------------------------------------------------
// MODULE 9: Admin Control Center Overview & Program Settings
// -----------------------------------------------------------------------------

trustRouter.get('/trust/admin/overview', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const settings = await loadSettings();
  const [bookings, users, verifications, verificationLogs, complaints, otpLogs, protectionIncidents, referralEvents, rewardTransactions] =
    await Promise.all([
      listSupabaseTableData('zuggi_bookings', 1000),
      listSupabaseTableData('zuggi_users', 500),
      listAllPartnerVerifications(),
      listPartnerVerificationLogs(),
      listComplaints(),
      listOtpRecordsForBooking(),
      listProtectionIncidents(),
      listReferralEvents(),
      listLoyaltyTransactionsForUser()
    ]);

  // Build unified partner directory from existing users + verification records
  const partnerIdSet = new Set<string>(verifications.map((v) => v.partner_user_id));
  for (const u of users) {
    if (['driver', 'vehicle_owner', 'fleet_partner', 'transporter'].includes(String(u?.role || ''))) {
      partnerIdSet.add(String(u.id));
    }
  }

  const partnerPerformance = [];
  for (const pid of partnerIdSet) {
    partnerPerformance.push(await computePartnerPerformanceForUser(pid, settings, bookings, users, []));
  }
  partnerPerformance.sort((a, b) => b.visibilityPriorityScore - a.visibilityPriorityScore);

  let auditLogs = memAdminAuditLogs.slice(0, 100);
  if (await hasNativeTrustTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client
        .from('trust_admin_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      if (Array.isArray(data)) auditLogs = data as AdminAuditLogRecord[];
    }
  }

  return res.json({
    success: true,
    nativeTablesActive: await hasNativeTrustTables(),
    settings,
    partners: partnerPerformance,
    verificationLogs,
    complaints,
    otpLogs: otpLogs.map(sanitizeOtpForClient),
    protectionIncidents,
    referralEvents,
    rewardTransactions,
    auditLogs
  });
});

trustRouter.put('/trust/admin/settings', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const current = await loadSettings();
  const body = req.body || {};

  const next: TrustProgramSettings = {
    ...current,
    loyalty_enabled: body.loyalty_enabled !== undefined ? Boolean(body.loyalty_enabled) : current.loyalty_enabled,
    loyalty_milestone_2_credit_inr: toFiniteNumber(
      body.loyalty_milestone_2_credit_inr,
      current.loyalty_milestone_2_credit_inr,
      0,
      10_000
    ),
    loyalty_milestone_5_credit_inr: toFiniteNumber(
      body.loyalty_milestone_5_credit_inr,
      current.loyalty_milestone_5_credit_inr,
      0,
      25_000
    ),
    loyalty_milestone_10_credit_inr: toFiniteNumber(
      body.loyalty_milestone_10_credit_inr,
      current.loyalty_milestone_10_credit_inr,
      0,
      50_000
    ),
    loyalty_milestone_10_label:
      sanitizeText(body.loyalty_milestone_10_label, 120) || current.loyalty_milestone_10_label,
    loyalty_min_booking_value_inr: toFiniteNumber(
      body.loyalty_min_booking_value_inr,
      current.loyalty_min_booking_value_inr,
      0,
      500_000
    ),
    loyalty_max_redemption_per_booking_inr: toFiniteNumber(
      body.loyalty_max_redemption_per_booking_inr,
      current.loyalty_max_redemption_per_booking_inr,
      0,
      50_000
    ),
    customer_referral_enabled:
      body.customer_referral_enabled !== undefined
        ? Boolean(body.customer_referral_enabled)
        : current.customer_referral_enabled,
    customer_referral_reward_inr: toFiniteNumber(
      body.customer_referral_reward_inr,
      current.customer_referral_reward_inr,
      0,
      10_000
    ),
    customer_referral_min_booking_inr: toFiniteNumber(
      body.customer_referral_min_booking_inr,
      current.customer_referral_min_booking_inr,
      0,
      500_000
    ),
    customer_referral_max_reward_cap_inr: toFiniteNumber(
      body.customer_referral_max_reward_cap_inr,
      current.customer_referral_max_reward_cap_inr,
      0,
      100_000
    ),
    partner_referral_enabled:
      body.partner_referral_enabled !== undefined
        ? Boolean(body.partner_referral_enabled)
        : current.partner_referral_enabled,
    partner_referral_required_trips: Math.round(
      toFiniteNumber(body.partner_referral_required_trips, current.partner_referral_required_trips, 1, 100)
    ),
    partner_referral_benefit_label:
      sanitizeText(body.partner_referral_benefit_label, 180) || current.partner_referral_benefit_label,
    partner_referral_credit_inr: toFiniteNumber(
      body.partner_referral_credit_inr,
      current.partner_referral_credit_inr,
      0,
      25_000
    ),
    partner_referral_max_reward_cap_inr: toFiniteNumber(
      body.partner_referral_max_reward_cap_inr,
      current.partner_referral_max_reward_cap_inr,
      0,
      250_000
    ),
    trusted_min_completed_trips: Math.round(
      toFiniteNumber(body.trusted_min_completed_trips, current.trusted_min_completed_trips, 1, 500)
    ),
    trusted_min_rating: toFiniteNumber(body.trusted_min_rating, current.trusted_min_rating, 0, 5),
    trusted_min_completion_rate: toFiniteNumber(
      body.trusted_min_completion_rate,
      current.trusted_min_completion_rate,
      0,
      100
    ),
    premium_min_completed_trips: Math.round(
      toFiniteNumber(body.premium_min_completed_trips, current.premium_min_completed_trips, 1, 1000)
    ),
    premium_min_rating: toFiniteNumber(body.premium_min_rating, current.premium_min_rating, 0, 5),
    premium_min_completion_rate: toFiniteNumber(
      body.premium_min_completion_rate,
      current.premium_min_completion_rate,
      0,
      100
    ),
    updated_by: admin.actor,
    updated_at: new Date().toISOString()
  };

  const saved = await saveSettings(next);
  await appendAdminAuditLog(
    admin.actor,
    'trust_settings_updated',
    'trust_program_settings',
    'default',
    `Updated Trust & Retention settings (loyalty=${saved.loyalty_enabled}, customerRef=${saved.customer_referral_enabled}, partnerRef=${saved.partner_referral_enabled})`,
    {
      loyalty_enabled: saved.loyalty_enabled,
      customer_referral_enabled: saved.customer_referral_enabled,
      partner_referral_enabled: saved.partner_referral_enabled
    }
  );

  return res.json({ success: true, settings: saved });
});
