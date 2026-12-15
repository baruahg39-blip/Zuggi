import express from 'express';
import crypto from 'crypto';
import {
  getSupabaseClient,
  adminSessionTokens,
  verifyAdminTokenFromReq,
  verifyUserTokenFromReq,
  isCsrfSafeMutation,
  issueUserSessionToken,
  setUserSessionCookie,
  setAdminSessionCookie,
  clearSessionCookies,
  revokeUserSessions,
  findSupabaseUserById,
  findSupabaseUserByPhone,
  findSupabaseVehicleById,
  findSupabaseBookingById,
  findSupabaseLoadById,
  findDuplicateVehicleByRegNumber,
  upsertSupabaseRecords,
  listSupabaseTableData,
  touchUserActivityInSupabase,
  isAdminRole,
  type SupabaseSyncTable
} from './supabase.js';
import {
  normalizeVehicleNumber,
  isValidVehicleNumber,
  VEHICLE_NUMBER_FORMAT_ERROR
} from './vehicleNumber.js';
import { listActiveTripsInMemory, applyAdminTripOverride, type TripStatus } from './trips.js';
import { isDiotpConfigured, sendDiotpSms, verifyDiotpSms } from './diotp.js';
import { loginRateLimiter, authActionRateLimiter } from './security.js';

export interface ZuggiAppSettingsPayload {
  platform_commission: {
    percent: number;
  };
  referral_program: {
    active: boolean;
    commission_rate: number;
    payout_cycle_days: number;
  };
  upi_settlement: {
    upi_id: string;
    merchant_name: string;
    support_phone: string;
  };
}

export interface ZuggiCreatorRecord {
  id: string;
  userId?: string;
  fullName: string;
  phone: string;
  email?: string;
  referralCode: string;
  status: 'ACTIVE' | 'PAUSED' | 'DISABLED';
  upiId?: string;
  bankDetails?: {
    accountHolderName?: string;
    bankName?: string;
    accountNumber?: string;
    ifscCode?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface ZuggiCreatorEarningRecord {
  id: string;
  creatorId: string;
  referralCode: string;
  bookingId: string;
  loadId: string;
  pickupCity: string;
  deliveryCity: string;
  loadAmount: number;
  commissionRate: number;
  commissionAmount: number;
  settledDate: string;
  payoutEligibleDate: string;
  payoutStatus: 'ELIGIBLE' | 'PAID';
  payoutUtr?: string;
  paidAt?: string;
  createdAt: string;
}

const DEFAULT_APP_SETTINGS: ZuggiAppSettingsPayload = {
  platform_commission: { percent: 5 },
  referral_program: { active: true, commission_rate: 0.01, payout_cycle_days: 15 },
  upi_settlement: {
    upi_id: process.env.VITE_ZUGGI_UPI_ID || '9678944132@upi',
    merchant_name: 'Zuggi',
    support_phone: '+91 96789 44132'
  }
};

// Resilient in-memory caches synced with Supabase zuggi_* tables
let cachedSettings: ZuggiAppSettingsPayload = { ...DEFAULT_APP_SETTINGS };
const memoryCreators = new Map<string, ZuggiCreatorRecord>();
const memoryCreatorEarnings = new Map<string, ZuggiCreatorEarningRecord>();
const creatorOtpStore = new Map<string, { otpHash: string; expiresAt: number; attempts: number }>();

function normalizeTenDigitPhone(raw: unknown): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) return digits.slice(2, 12);
  return digits.slice(-10);
}

function sanitizeText(val: unknown, maxLen = 200): string {
  return String(val ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function normalizeReferralCode(raw: unknown): string {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
}

function hashOtp(phone10: string, otp: string): string {
  return crypto.createHash('sha256').update(`zuggi_creator_otp:${phone10}:${otp}`).digest('hex');
}

function addDaysIso(baseIso: string, days: number): string {
  const dt = new Date(baseIso);
  if (Number.isNaN(dt.getTime())) return new Date(Date.now() + days * 86400_000).toISOString();
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString();
}

async function loadAppSettings(): Promise<ZuggiAppSettingsPayload> {
  const client = getSupabaseClient();
  if (!client) return cachedSettings;
  try {
    const { data, error } = await client.from('zuggi_app_settings').select('key, value').limit(20);
    if (!error && Array.isArray(data) && data.length > 0) {
      const next: ZuggiAppSettingsPayload = {
        platform_commission: { ...cachedSettings.platform_commission },
        referral_program: { ...cachedSettings.referral_program },
        upi_settlement: { ...cachedSettings.upi_settlement }
      };
      for (const row of data) {
        if (row?.key === 'platform_commission' && row.value && typeof row.value === 'object') {
          next.platform_commission = {
            percent: Math.max(0, Math.min(30, Number((row.value as any).percent ?? 5)))
          };
        } else if (row?.key === 'referral_program' && row.value && typeof row.value === 'object') {
          next.referral_program = {
            active: Boolean((row.value as any).active),
            commission_rate: Math.max(0, Math.min(0.25, Number((row.value as any).commission_rate ?? 0.01))),
            payout_cycle_days: Math.max(1, Math.min(90, Math.round(Number((row.value as any).payout_cycle_days ?? 15))))
          };
        } else if (row?.key === 'upi_settlement' && row.value && typeof row.value === 'object') {
          next.upi_settlement = {
            upi_id: sanitizeText((row.value as any).upi_id || next.upi_settlement.upi_id, 100),
            merchant_name: sanitizeText((row.value as any).merchant_name || next.upi_settlement.merchant_name, 100),
            support_phone: sanitizeText((row.value as any).support_phone || next.upi_settlement.support_phone, 24)
          };
        }
      }
      cachedSettings = next;
    }
  } catch {
    // Graceful memory fallback
  }
  return cachedSettings;
}

async function saveAppSettings(patch: Partial<ZuggiAppSettingsPayload>): Promise<ZuggiAppSettingsPayload> {
  const current = await loadAppSettings();
  const next: ZuggiAppSettingsPayload = {
    platform_commission: patch.platform_commission
      ? { percent: Math.max(0, Math.min(30, Number(patch.platform_commission.percent ?? current.platform_commission.percent))) }
      : current.platform_commission,
    referral_program: patch.referral_program
      ? {
          active:
            patch.referral_program.active !== undefined
              ? Boolean(patch.referral_program.active)
              : current.referral_program.active,
          commission_rate: Math.max(
            0,
            Math.min(0.25, Number(patch.referral_program.commission_rate ?? current.referral_program.commission_rate))
          ),
          payout_cycle_days: Math.max(
            1,
            Math.min(90, Math.round(Number(patch.referral_program.payout_cycle_days ?? current.referral_program.payout_cycle_days)))
          )
        }
      : current.referral_program,
    upi_settlement: patch.upi_settlement
      ? {
          upi_id: sanitizeText(patch.upi_settlement.upi_id || current.upi_settlement.upi_id, 100),
          merchant_name: sanitizeText(patch.upi_settlement.merchant_name || current.upi_settlement.merchant_name, 100),
          support_phone: sanitizeText(patch.upi_settlement.support_phone || current.upi_settlement.support_phone, 24)
        }
      : current.upi_settlement
  };
  cachedSettings = next;

  const client = getSupabaseClient();
  if (client) {
    try {
      const now = new Date().toISOString();
      await client.from('zuggi_app_settings').upsert(
        [
          { key: 'platform_commission', value: next.platform_commission, updated_at: now },
          { key: 'referral_program', value: next.referral_program, updated_at: now },
          { key: 'upi_settlement', value: next.upi_settlement, updated_at: now }
        ],
        { onConflict: 'key' }
      );
    } catch {
      // Non-fatal fallback
    }
  }
  return next;
}

function mapCreatorRow(row: any): ZuggiCreatorRecord {
  const d = row?.data && typeof row.data === 'object' ? row.data : row;
  return {
    id: String(row.id || d.id),
    userId: row.user_id || d.userId || undefined,
    fullName: String(row.full_name || d.fullName || d.name || 'Zuggi Creator'),
    phone: String(row.phone || d.phone || ''),
    email: row.email || d.email || undefined,
    referralCode: normalizeReferralCode(row.referral_code || d.referralCode || ''),
    status: (String(row.status || d.status || 'ACTIVE').toUpperCase() as any) || 'ACTIVE',
    upiId: row.upi_id || d.upiId || undefined,
    bankDetails: row.bank_details || d.bankDetails || undefined,
    createdAt: String(row.created_at || d.createdAt || new Date().toISOString()),
    updatedAt: String(row.updated_at || d.updatedAt || new Date().toISOString())
  };
}

async function listCreators(): Promise<ZuggiCreatorRecord[]> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from('zuggi_creators')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (!error && Array.isArray(data)) {
        data.forEach((row: any) => {
          const rec = mapCreatorRow(row);
          if (rec.id) memoryCreators.set(rec.id, rec);
        });
      }
    } catch {
      // Fallback to in-memory
    }
  }
  return Array.from(memoryCreators.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

async function saveCreator(record: ZuggiCreatorRecord): Promise<ZuggiCreatorRecord> {
  memoryCreators.set(record.id, record);
  const client = getSupabaseClient();
  if (client) {
    try {
      const row: Record<string, any> = {
        id: record.id,
        user_id: record.userId || null,
        full_name: record.fullName,
        phone: record.phone,
        email: record.email || null,
        referral_code: record.referralCode,
        status: record.status,
        upi_id: record.upiId || null,
        bank_details: record.bankDetails || null,
        created_at: record.createdAt,
        updated_at: record.updatedAt
      };
      await client.from('zuggi_creators').upsert(row, { onConflict: 'id' });
    } catch {
      // Non-fatal fallback
    }
  }
  return record;
}

function mapEarningRow(row: any): ZuggiCreatorEarningRecord {
  const d = row?.data && typeof row.data === 'object' ? row.data : row;
  return {
    id: String(row.id || d.id),
    creatorId: String(row.creator_id || d.creatorId || ''),
    referralCode: normalizeReferralCode(row.referral_code || d.referralCode || ''),
    bookingId: String(row.booking_id || d.bookingId || ''),
    loadId: String(row.load_id || d.loadId || ''),
    pickupCity: String(row.pickup_city || d.pickupCity || 'Origin'),
    deliveryCity: String(row.delivery_city || d.deliveryCity || 'Destination'),
    loadAmount: Number(row.load_amount ?? d.loadAmount ?? 0),
    commissionRate: Number(row.commission_rate ?? d.commissionRate ?? 0.01),
    commissionAmount: Number(row.commission_amount ?? d.commissionAmount ?? 0),
    settledDate: String(row.settled_date || d.settledDate || row.created_at || new Date().toISOString()),
    payoutEligibleDate: String(row.payout_eligible_date || d.payoutEligibleDate || new Date().toISOString()),
    payoutStatus: String(row.payout_status || d.payoutStatus || 'ELIGIBLE').toUpperCase() === 'PAID' ? 'PAID' : 'ELIGIBLE',
    payoutUtr: row.payout_utr || d.payoutUtr || undefined,
    paidAt: row.paid_at || d.paidAt || undefined,
    createdAt: String(row.created_at || d.createdAt || new Date().toISOString())
  };
}

async function listCreatorEarnings(creatorId?: string): Promise<ZuggiCreatorEarningRecord[]> {
  const client = getSupabaseClient();
  if (client) {
    try {
      let query = client.from('zuggi_creator_earnings').select('*').order('settled_date', { ascending: false }).limit(500);
      if (creatorId) query = query.eq('creator_id', creatorId);
      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        data.forEach((row: any) => {
          const rec = mapEarningRow(row);
          if (rec.id) memoryCreatorEarnings.set(rec.id, rec);
        });
      }
    } catch {
      // Fallback to in-memory
    }
  }
  const all = Array.from(memoryCreatorEarnings.values()).filter((e) => !creatorId || e.creatorId === creatorId);
  return all.sort((a, b) => new Date(b.settledDate).getTime() - new Date(a.settledDate).getTime());
}

async function saveCreatorEarning(record: ZuggiCreatorEarningRecord): Promise<ZuggiCreatorEarningRecord> {
  memoryCreatorEarnings.set(record.id, record);
  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('zuggi_creator_earnings').upsert(
        {
          id: record.id,
          creator_id: record.creatorId,
          referral_code: record.referralCode,
          booking_id: record.bookingId,
          load_id: record.loadId,
          pickup_city: record.pickupCity,
          delivery_city: record.deliveryCity,
          load_amount: record.loadAmount,
          commission_rate: record.commissionRate,
          commission_amount: record.commissionAmount,
          settled_date: record.settledDate,
          payout_eligible_date: record.payoutEligibleDate,
          payout_status: record.payoutStatus,
          payout_utr: record.payoutUtr || null,
          paid_at: record.paidAt || null,
          created_at: record.createdAt
        },
        { onConflict: 'id' }
      );
    } catch {
      // Non-fatal fallback
    }
  }
  return record;
}

async function dispatchSmsViaGateway(toRawPhone: string, message: string): Promise<{ sent: boolean; gateway: string }> {
  const apiKey = (process.env.HTTPSMS_API_KEY || '').trim();
  const fromPhone = (process.env.MY_JIO_PHONE_NUMBER || '').trim();
  const phone10 = normalizeTenDigitPhone(toRawPhone);
  if (!phone10 || phone10.length !== 10) return { sent: false, gateway: 'invalid_phone' };

  if (apiKey && fromPhone) {
    try {
      const response = await fetch('https://api.httpsms.com/v1/messages/send', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          content: message,
          from: fromPhone.startsWith('+') ? fromPhone : `+91${normalizeTenDigitPhone(fromPhone)}`,
          to: `+91${phone10}`
        })
      });
      return { sent: response.ok, gateway: 'httpSMS' };
    } catch {
      return { sent: false, gateway: 'httpSMS_error' };
    }
  }
  return { sent: true, gateway: 'platform_relay' };
}

function requireAdmin(req: express.Request, res: express.Response): boolean {
  if (req.method !== 'GET' && !isCsrfSafeMutation(req)) {
    res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
    return false;
  }
  if (!verifyAdminTokenFromReq(req)) {
    res.status(403).json({ success: false, message: 'Admin authentication required.' });
    return false;
  }
  return true;
}

export const zuggiOpsRouter = express.Router();

// ============================================================================
// 1. GLOBAL APP SETTINGS (zuggi_app_settings)
// ============================================================================

zuggiOpsRouter.get('/ops/settings', async (_req, res) => {
  const settings = await loadAppSettings();
  return res.json({ success: true, settings });
});

zuggiOpsRouter.put('/ops/settings', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const updated = await saveAppSettings(req.body || {});
  return res.json({ success: true, settings: updated });
});

// ============================================================================
// 2. REFERRAL CODE VALIDATION (zuggi_creators + zuggi_app_settings)
// ============================================================================

zuggiOpsRouter.get('/ops/referral/validate/:code', async (req, res) => {
  const settings = await loadAppSettings();
  if (!settings.referral_program.active) {
    return res.json({
      success: true,
      valid: false,
      programActive: false,
      message: 'Referral program is currently paused.'
    });
  }
  const code = normalizeReferralCode(req.params.code);
  if (!code || code.length < 3) {
    return res.json({ success: true, valid: false, programActive: true, message: 'Enter a valid referral code.' });
  }
  const creators = await listCreators();
  const match = creators.find((c) => c.referralCode === code && c.status === 'ACTIVE');
  if (!match) {
    return res.json({
      success: true,
      valid: false,
      programActive: true,
      message: 'Referral code not found or inactive.'
    });
  }
  return res.json({
    success: true,
    valid: true,
    programActive: true,
    code: match.referralCode,
    creatorName: match.fullName
  });
});

// ============================================================================
// 3. DRIVER LOOKUP BY PHONE (For Transporter -> Truck Driver Assignment)
// ============================================================================

zuggiOpsRouter.get('/ops/driver/lookup-by-phone', async (req, res) => {
  const isAdmin = verifyAdminTokenFromReq(req);
  const caller = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !caller) {
    return res.status(401).json({ success: false, message: 'Authentication required to look up a driver.' });
  }
  const phone10 = normalizeTenDigitPhone(req.query.phone);
  if (phone10.length !== 10) {
    return res.status(400).json({ success: false, message: 'Enter a valid 10-digit driver mobile number.' });
  }
  const user = await findSupabaseUserByPhone(phone10);
  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'No registered driver found with this mobile number. Ask the driver to sign up and complete KYC first.'
    });
  }
  const kycStatus = user.kycStatus || (user.isVerified ? 'APPROVED' : 'PENDING');
  return res.json({
    success: true,
    driver: {
      id: user.id,
      name: user.name,
      phone: user.phone,
      role: user.role,
      selfieUrl: user.selfieUrl || null,
      kycStatus,
      isVerified: Boolean(user.isVerified || kycStatus === 'APPROVED'),
      city: user.city || 'Guwahati'
    }
  });
});

// ============================================================================
// 4. RESEND 4-DIGIT DELIVERY POD PIN TO RECEIVER
// ============================================================================

zuggiOpsRouter.post('/ops/loads/:loadId/resend-pin', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const isAdmin = verifyAdminTokenFromReq(req);
  const caller = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !caller) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  const loadId = sanitizeText(req.params.loadId, 80);
  const dbLoad = await findSupabaseLoadById(loadId);
  const load = dbLoad?.data;
  const allBookings = load ? await listSupabaseTableData('zuggi_bookings', 500) : [];
  const linkedBooking = allBookings.find((b: any) => String(b.loadId) === loadId);

  const receiverPhone = normalizeTenDigitPhone(
    req.body?.receiverPhone ||
      load?.receiverPhone ||
      load?.delivery?.contactPhone ||
      linkedBooking?.delivery?.contactPhone
  );
  const receiverName = sanitizeText(
    req.body?.receiverName ||
      load?.receiverName ||
      load?.delivery?.contactName ||
      linkedBooking?.delivery?.contactName ||
      'Receiver',
    80
  );

  // Verify caller is Admin, the Shipper who owns the load, OR the Assigned Driver/Transporter
  if (!isAdmin && caller) {
    const isShipperOwner = Boolean(load && load.customerId === caller.userId);
    const isAssignedPartner = Boolean(
      linkedBooking &&
        (linkedBooking.driverId === caller.userId || linkedBooking.transporterId === caller.userId)
    );
    if (load && !isShipperOwner && !isAssignedPartner) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Only the shipper, assigned driver, or admin can send the Delivery OTP to the receiver.'
      });
    }
  }

  let pin = sanitizeText(
    load?.deliveryOtp ||
      load?.deliveryPodPin ||
      linkedBooking?.deliveryOtp ||
      linkedBooking?.deliveryPodPin ||
      req.body?.pin ||
      '',
    6
  );

  // Auto-generate a 4-digit Delivery OTP if none existed yet and persist it to zuggi_loads & zuggi_bookings
  if (!pin && (load || linkedBooking)) {
    pin = String(crypto.randomInt(1000, 10000));
    if (load) {
      await upsertSupabaseRecords('zuggi_loads', [{ ...load, deliveryOtp: pin, deliveryPodPin: pin }], { isAdmin: true });
    }
    if (linkedBooking) {
      await upsertSupabaseRecords(
        'zuggi_bookings',
        [{ ...linkedBooking, deliveryOtp: pin, deliveryPodPin: pin }],
        { isAdmin: true }
      );
    }
  }

  if (!receiverPhone || receiverPhone.length !== 10 || !pin) {
    return res.status(400).json({ success: false, message: 'Valid receiver 10-digit phone and Delivery OTP are required.' });
  }

  const smsMsg = `Zuggi Delivery OTP: Hello ${receiverName}, share Delivery OTP ${pin} with the driver ONLY after inspecting and receiving your shipment (#${loadId.slice(-6).toUpperCase()}).`;
  const smsRes = await dispatchSmsViaGateway(receiverPhone, smsMsg);

  return res.json({
    success: true,
    sent: smsRes.sent,
    gateway: smsRes.gateway,
    receiverPhone: `+91 ${receiverPhone}`,
    message: `Delivery OTP sent to receiver ${receiverName} (+91 ${receiverPhone}).`
  });
});

function generateDistinct4DigitPinsServer(
  existingPickup?: unknown,
  existingDelivery?: unknown
): { pickupOtp: string; deliveryOtp: string } {
  const cleanDelivery =
    typeof existingDelivery === 'string' && /^\d{4,6}$/.test(existingDelivery.trim())
      ? existingDelivery.trim()
      : String(crypto.randomInt(1000, 10000));

  const cleanPickupCandidate =
    typeof existingPickup === 'string' && /^\d{4,6}$/.test(existingPickup.trim())
      ? existingPickup.trim()
      : '';

  let pickupOtp = cleanPickupCandidate;
  if (!pickupOtp || pickupOtp === cleanDelivery) {
    do {
      pickupOtp = String(crypto.randomInt(1000, 10000));
    } while (pickupOtp === cleanDelivery);
  }

  return { pickupOtp, deliveryOtp: cleanDelivery };
}

async function ensureLoadAndBookingHandoverPins(
  load?: Record<string, any> | null,
  booking?: Record<string, any> | null
): Promise<{ pickupOtp: string; deliveryOtp: string }> {
  const existingPickup = String(
    load?.pickupOtp ||
      load?.data?.pickupOtp ||
      booking?.pickupOtp ||
      booking?.data?.pickupOtp ||
      ''
  ).trim();
  const existingDelivery = String(
    booking?.deliveryOtp ||
      booking?.deliveryPodPin ||
      load?.deliveryOtp ||
      load?.deliveryPodPin ||
      load?.data?.deliveryOtp ||
      load?.data?.deliveryPodPin ||
      ''
  ).trim();

  const needsGeneration =
    !/^\d{4,6}$/.test(existingPickup) ||
    !/^\d{4,6}$/.test(existingDelivery) ||
    existingPickup === existingDelivery;

  const { pickupOtp, deliveryOtp } = needsGeneration
    ? generateDistinct4DigitPinsServer(existingPickup, existingDelivery)
    : { pickupOtp: existingPickup, deliveryOtp: existingDelivery };

  const loadNeedsUpdate =
    Boolean(load?.id) &&
    (String(load?.pickupOtp || '').trim() !== pickupOtp ||
      String(load?.deliveryOtp || '').trim() !== deliveryOtp ||
      String(load?.deliveryPodPin || '').trim() !== deliveryOtp);

  const bookingNeedsUpdate =
    Boolean(booking?.id) &&
    (String(booking?.pickupOtp || '').trim() !== pickupOtp ||
      String(booking?.deliveryOtp || '').trim() !== deliveryOtp ||
      String(booking?.deliveryPodPin || '').trim() !== deliveryOtp);

  if (loadNeedsUpdate && load) {
    const updatedLoad: Record<string, any> = {
      ...load,
      pickupOtp,
      deliveryOtp,
      deliveryPodPin: deliveryOtp
    };
    load.pickupOtp = pickupOtp;
    load.deliveryOtp = deliveryOtp;
    load.deliveryPodPin = deliveryOtp;
    if (updatedLoad.id) {
      memoryPublicLoads.set(String(updatedLoad.id), updatedLoad);
    }
    if (getSupabaseClient()) {
      await upsertSupabaseRecords('zuggi_loads', [updatedLoad], { isAdmin: true }).catch(() => {});
    }
  }

  if (bookingNeedsUpdate && booking) {
    const updatedBooking: Record<string, any> = {
      ...booking,
      pickupOtp,
      deliveryOtp,
      deliveryPodPin: deliveryOtp
    };
    booking.pickupOtp = pickupOtp;
    booking.deliveryOtp = deliveryOtp;
    booking.deliveryPodPin = deliveryOtp;
    if (getSupabaseClient()) {
      await upsertSupabaseRecords('zuggi_bookings', [updatedBooking], { isAdmin: true }).catch(() => {});
    }
  }

  return { pickupOtp, deliveryOtp };
}

// ============================================================================
// 5A. DRIVER PICKUP PIN VERIFICATION (Mandatory Gate for -> IN_TRANSIT)
// ============================================================================

zuggiOpsRouter.post('/ops/bookings/:bookingId/verify-pickup-pin', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const isAdmin = verifyAdminTokenFromReq(req);
  const caller = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !caller) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  const bookingId = sanitizeText(req.params.bookingId, 80);
  const providedPin = sanitizeText(req.body?.pin, 6);
  const loadingProofUrl = typeof req.body?.loadingProofUrl === 'string' ? req.body.loadingProofUrl.trim() : '';

  if (!/^\d{4}$/.test(providedPin)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid Pickup PIN — Ask shipper for the 4-digit Pickup PIN'
    });
  }

  const booking = await findSupabaseBookingById(bookingId);
  if (!booking) {
    return res.status(404).json({
      success: false,
      message: 'Booking record not found.'
    });
  }

  if (!isAdmin && caller && booking.driverId !== caller.userId && booking.transporterId !== caller.userId) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Only the assigned driver/transporter can verify Pickup PIN.'
    });
  }

  const loadRow = booking.loadId ? await findSupabaseLoadById(String(booking.loadId)) : null;
  const { pickupOtp: expectedPickupPin } = await ensureLoadAndBookingHandoverPins(loadRow?.data || null, booking);

  if (providedPin !== expectedPickupPin) {
    return res.status(400).json({
      success: false,
      message: 'Invalid Pickup PIN — Ask shipper for the 4-digit Pickup PIN'
    });
  }

  const nowIso = new Date().toISOString();
  const updatedBooking = {
    ...booking,
    status: 'in_transit',
    pickupOtp: expectedPickupPin,
    pickedUpAt: nowIso,
    pickupConfirmedAt: booking.pickupConfirmedAt || nowIso,
    ...(loadingProofUrl ? { loadingProofUrl } : {})
  };
  await upsertSupabaseRecords('zuggi_bookings', [updatedBooking], { isAdmin: true });

  if (loadRow?.data) {
    const updatedLoad = {
      ...loadRow.data,
      status: 'in_transit',
      pickupOtp: expectedPickupPin,
      pickedUpAt: nowIso
    };
    await upsertSupabaseRecords('zuggi_loads', [updatedLoad], { isAdmin: true });
    memoryPublicLoads.set(String(updatedLoad.id), updatedLoad);
  }

  return res.json({
    success: true,
    bookingId: booking.id,
    status: 'in_transit',
    pickedUpAt: nowIso,
    message: 'Pickup PIN verified! Loading confirmed and trip is now IN TRANSIT.'
  });
});

// ============================================================================
// 5. DRIVER POD + 4-DIGIT PIN COMPLETION (Triggers Unpaid Commission Lock)
// ============================================================================

zuggiOpsRouter.post('/ops/bookings/:bookingId/complete-pod', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const isAdmin = verifyAdminTokenFromReq(req);
  const caller = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !caller) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  const bookingId = sanitizeText(req.params.bookingId, 80);
  const providedPin = sanitizeText(req.body?.pin, 6);
  const podPhotoUrl =
    typeof req.body?.podUrl === 'string' && req.body.podUrl.trim()
      ? req.body.podUrl.trim()
      : typeof req.body?.podPhotoUrl === 'string'
      ? req.body.podPhotoUrl.trim()
      : '';

  if (!/^\d{4,6}$/.test(providedPin)) {
    return res.status(400).json({ success: false, message: 'Valid 4-digit Delivery PIN is required.' });
  }
  if (!podPhotoUrl) {
    return res.status(400).json({ success: false, message: 'Proof of Delivery (e-POD) photo is mandatory.' });
  }

  const booking = await findSupabaseBookingById(bookingId);
  const settings = await loadAppSettings();
  const commissionPct = settings.platform_commission.percent / 100;

  if (booking) {
    if (!isAdmin && caller && booking.driverId !== caller.userId && booking.transporterId !== caller.userId) {
      return res.status(403).json({ success: false, message: 'Forbidden: Only the assigned driver/transporter can complete POD.' });
    }
    const loadForPin = booking.loadId ? await findSupabaseLoadById(String(booking.loadId)) : null;
    const { deliveryOtp: expectedPin } = await ensureLoadAndBookingHandoverPins(loadForPin?.data || null, booking);
    if (!expectedPin || providedPin !== expectedPin) {
      return res.status(400).json({
        success: false,
        message: 'Invalid Delivery PIN — Ask shipper/receiver for the 4-digit Delivery PIN'
      });
    }
    const now = new Date().toISOString();
    const totalAgreed = Number(booking.totalAgreedAmountInr || 0);
    const commissionAmount = Math.max(1, Math.round(totalAgreed * commissionPct));

    const updatedBooking = {
      ...booking,
      status: 'completed',
      podUrl: podPhotoUrl,
      podPhotoUrl,
      podDocumentUrl: podPhotoUrl,
      podVerified: true,
      partnerCommissionAmount: commissionAmount,
      platformCommissionInr: commissionAmount,
      commissionAmountInr: commissionAmount,
      commissionStatus: booking.partnerCommissionSettled ? 'PAID' : (booking.commissionStatus || 'PENDING'),
      partnerCommissionSettled: Boolean(booking.partnerCommissionSettled),
      completedAt: now
    };
    await upsertSupabaseRecords('zuggi_bookings', [updatedBooking], { isAdmin: true });

    // Update load status & attach e-POD URL (load.podUrl / load.data.podUrl) so /track and Shipper Dashboard see it immediately
    const loadRow = booking.loadId ? await findSupabaseLoadById(String(booking.loadId)) : null;
    if (loadRow?.data) {
      const updatedLoadWithPod = {
        ...loadRow.data,
        status: 'completed',
        podUrl: podPhotoUrl,
        podPhotoUrl,
        podDocumentUrl: podPhotoUrl,
        podVerified: true,
        agreedAmountInr: totalAgreed || Number(loadRow.data.agreedAmountInr || loadRow.data.estimatedPriceInr || 0),
        commissionAmountInr: commissionAmount,
        commissionStatus: booking.partnerCommissionSettled ? 'PAID' : (loadRow.data.commissionStatus || 'PENDING'),
        partnerCommissionSettled: Boolean(booking.partnerCommissionSettled),
        completedAt: now
      };
      await upsertSupabaseRecords('zuggi_loads', [updatedLoadWithPod], { isAdmin: true });
      memoryPublicLoads.set(String(updatedLoadWithPod.id), updatedLoadWithPod);
    }

    // Lock partner account until platform commission is settled via UPI UTR & Admin verification
    const partnerIds = Array.from(new Set([booking.driverId, booking.transporterId].filter(Boolean).map(String)));
    for (const pid of partnerIds) {
      const partnerUser = await findSupabaseUserById(pid);
      if (partnerUser && !updatedBooking.partnerCommissionSettled) {
        const nextPending = Number(partnerUser.pendingCommissionAmount || 0) + commissionAmount;
        await upsertSupabaseRecords(
          'zuggi_users',
          [
            {
              ...partnerUser,
              hasUnpaidCommission: true,
              pendingCommissionAmount: nextPending
            }
          ],
          { isAdmin: true }
        );
      }
    }

    return res.json({
      success: true,
      booking: updatedBooking,
      commissionDue: commissionAmount,
      message: `POD & PIN verified! Trip completed. Platform commission of ₹${commissionAmount.toLocaleString('en-IN')} is now due.`
    });
  }

  return res.json({
    success: true,
    message: 'POD & PIN recorded locally.'
  });
});

// ============================================================================
// 6. PARTNER COMMISSION PROOF & UTR SUBMISSION (SINGLE + BATCH)
// ============================================================================

async function applyCommissionProofToTarget(params: {
  bookingId?: string;
  loadId?: string;
  utr: string;
  receiptUrl: string;
  now: string;
  isAdmin: boolean;
  callerUserId?: string;
}): Promise<{ ok: boolean; status?: number; message?: string; booking?: any; load?: any }> {
  const { bookingId, loadId, utr, receiptUrl, now, isAdmin, callerUserId } = params;
  let booking = bookingId ? await findSupabaseBookingById(bookingId) : null;
  let loadRow = loadId ? await findSupabaseLoadById(loadId) : null;

  if (!booking && loadId) {
    const allBookings = await listSupabaseTableData('zuggi_bookings', 1000);
    booking = allBookings.find((b: any) => String(b.loadId) === loadId) || null;
  }
  if (!loadRow && booking?.loadId) {
    loadRow = await findSupabaseLoadById(String(booking.loadId));
  }
  if (!booking && !loadRow && bookingId) {
    // Support callers passing a loadId in the :bookingId slot
    loadRow = await findSupabaseLoadById(bookingId);
  }

  if (!isAdmin && callerUserId) {
    const ownsBooking =
      booking &&
      (String(booking.driverId) === callerUserId ||
        String(booking.transporterId) === callerUserId);
    const l = loadRow?.data;
    const ownsLoad =
      l &&
      (String(l.partnerId) === callerUserId ||
        String(l.assignedPartnerId) === callerUserId ||
        String(l.driverId) === callerUserId ||
        String(l.transporterId) === callerUserId);
    if ((booking || l) && !ownsBooking && !ownsLoad) {
      return {
        ok: false,
        status: 403,
        message: 'Forbidden: You can only submit commission payment proof for your own trips.'
      };
    }
  }

  let updatedBooking: any = null;
  if (booking) {
    const agreed = Number(booking.totalAgreedAmountInr || 0);
    const comm = Number(booking.commissionAmountInr || booking.partnerCommissionAmount || booking.platformCommissionInr || Math.round(agreed * 0.05));
    updatedBooking = {
      ...booking,
      commissionAmountInr: comm,
      partnerCommissionAmount: comm,
      commissionStatus: 'VERIFICATION_PENDING',
      commissionUtr: utr,
      driverCommissionUtr: utr,
      driverCommissionStatus: 'verifying_utr',
      commissionReceiptUrl: receiptUrl || booking.commissionReceiptUrl || '',
      commissionSubmittedAt: now,
      commissionRejectionReason: '',
      driverCommissionRejectionNote: ''
    };
    await upsertSupabaseRecords('zuggi_bookings', [updatedBooking], { isAdmin: true });
  }

  let updatedLoad: any = null;
  if (loadRow?.data) {
    const l = loadRow.data;
    const agreed = Number(l.agreedAmountInr || booking?.totalAgreedAmountInr || l.estimatedPriceInr || 0);
    const comm = Number(l.commissionAmountInr || booking?.partnerCommissionAmount || booking?.platformCommissionInr || Math.round(agreed * 0.05));
    updatedLoad = {
      ...l,
      agreedAmountInr: agreed,
      commissionAmountInr: comm,
      commissionStatus: 'VERIFICATION_PENDING',
      commissionUtr: utr,
      commissionReceiptUrl: receiptUrl || l.commissionReceiptUrl || '',
      commissionSubmittedAt: now,
      commissionRejectionReason: ''
    };
    await upsertSupabaseRecords('zuggi_loads', [updatedLoad], { isAdmin: true });
    memoryPublicLoads.set(String(updatedLoad.id), updatedLoad);
  }

  return { ok: true, booking: updatedBooking, load: updatedLoad };
}

zuggiOpsRouter.post('/ops/bookings/:bookingId/submit-commission-utr', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const isAdmin = verifyAdminTokenFromReq(req);
  const caller = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !caller) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  const bookingId = sanitizeText(req.params.bookingId, 80);
  const loadId = sanitizeText(req.body?.loadId, 80);
  const utr = sanitizeText(req.body?.utr, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const receiptUrl = sanitizeText(req.body?.receiptUrl || req.body?.commissionReceiptUrl, 2000);
  if (!utr || utr.length < 6) {
    return res.status(400).json({ success: false, message: 'Please enter a valid UPI UTR / Reference Number (min 6 characters).' });
  }

  const now = new Date().toISOString();
  const result = await applyCommissionProofToTarget({
    bookingId,
    loadId: loadId || undefined,
    utr,
    receiptUrl,
    now,
    isAdmin,
    callerUserId: caller?.userId
  });
  if (!result.ok) {
    return res.status(result.status || 400).json({ success: false, message: result.message });
  }

  return res.json({
    success: true,
    utr,
    receiptUrl,
    booking: result.booking,
    load: result.load,
    message: `Payment proof submitted (UTR ${utr})! Zuggi Admin will verify and mark your commission paid shortly.`
  });
});

zuggiOpsRouter.post('/ops/partner/submit-commission-proof', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const isAdmin = verifyAdminTokenFromReq(req);
  const caller = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !caller) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  const utr = sanitizeText(req.body?.utr, 40).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const receiptUrl = sanitizeText(req.body?.receiptUrl || req.body?.commissionReceiptUrl, 2000);
  const rawItems: Array<{ bookingId?: string; loadId?: string }> = Array.isArray(req.body?.items)
    ? req.body.items
    : [
        {
          bookingId: req.body?.bookingId,
          loadId: req.body?.loadId
        }
      ];

  if (!utr || utr.length < 10) {
    return res.status(400).json({
      success: false,
      message: 'Please enter a valid 12-digit UPI Reference / UTR Number (at least 10 characters).'
    });
  }

  const validItems = rawItems
    .map((it) => ({
      bookingId: sanitizeText(it?.bookingId, 80) || undefined,
      loadId: sanitizeText(it?.loadId, 80) || undefined
    }))
    .filter((it) => it.bookingId || it.loadId);

  if (validItems.length === 0) {
    return res.status(400).json({ success: false, message: 'No trip selected for commission proof submission.' });
  }

  const now = new Date().toISOString();
  const updatedBookings: any[] = [];
  const updatedLoads: any[] = [];

  for (const item of validItems) {
    const resItem = await applyCommissionProofToTarget({
      bookingId: item.bookingId,
      loadId: item.loadId,
      utr,
      receiptUrl,
      now,
      isAdmin,
      callerUserId: caller?.userId
    });
    if (!resItem.ok) {
      return res.status(resItem.status || 400).json({ success: false, message: resItem.message });
    }
    if (resItem.booking) updatedBookings.push(resItem.booking);
    if (resItem.load) updatedLoads.push(resItem.load);
  }

  return res.json({
    success: true,
    count: validItems.length,
    utr,
    receiptUrl,
    bookings: updatedBookings,
    loads: updatedLoads,
    message:
      validItems.length > 1
        ? `Commission proof (UTR ${utr}) submitted for ${validItems.length} trips! Awaiting Zuggi Admin verification.`
        : `Commission proof (UTR ${utr}) submitted! Awaiting Zuggi Admin verification.`
  });
});

// ============================================================================
// 7. ADMIN TAB 1: LIVE TRIPS & GEOFENCE OVERRIDE
// ============================================================================

zuggiOpsRouter.get('/ops/admin/live-trips', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const memoryTrips = listActiveTripsInMemory();
  const bookings = await listSupabaseTableData('zuggi_bookings', 500);
  const loads = await listSupabaseTableData('zuggi_loads', 500);
  const users = await listSupabaseTableData('zuggi_users', 500);
  const vehicles = await listSupabaseTableData('zuggi_vehicles', 500);

  const loadMap = new Map<string, any>(loads.map((l: any) => [String(l.id), l]));
  const userMap = new Map<string, any>(users.map((u: any) => [String(u.id), u]));
  const vehicleMap = new Map<string, any>(vehicles.map((v: any) => [String(v.id), v]));
  const tripMap = new Map(memoryTrips.map((t) => [String(t.id), t]));

  const items: any[] = [];
  const seen = new Set<string>();

  for (const b of bookings) {
    if (!b?.id) continue;
    const isActive = !['cancelled', 'blocked'].includes(String(b.status || ''));
    if (!isActive) continue;
    seen.add(String(b.id));
    const load = loadMap.get(String(b.loadId));
    const driver = userMap.get(String(b.driverId));
    const vehicle = vehicleMap.get(String(b.vehicleId));
    const trip = tripMap.get(String(b.id)) || tripMap.get(String(b.loadId));
    items.push({
      id: b.id,
      bookingId: b.id,
      loadId: b.loadId,
      status: b.status,
      pickupCity: load?.pickup?.city || b.pickup?.city || 'Origin',
      deliveryCity: load?.delivery?.city || b.delivery?.city || 'Destination',
      pickupLat: load?.pickup?.lat ?? b.pickup?.lat ?? trip?.pickup?.lat ?? null,
      pickupLng: load?.pickup?.lng ?? b.pickup?.lng ?? trip?.pickup?.lng ?? null,
      dropLat: load?.delivery?.lat ?? b.delivery?.lat ?? trip?.drop?.lat ?? null,
      dropLng: load?.delivery?.lng ?? b.delivery?.lng ?? trip?.drop?.lng ?? null,
      latestLat: trip?.latest_ping?.lat ?? b.latestLat ?? null,
      latestLng: trip?.latest_ping?.lng ?? b.latestLng ?? null,
      driverId: b.driverId,
      driverName: driver?.name || vehicle?.driverName || 'Assigned Driver',
      driverPhone: driver?.phone || vehicle?.driverPhone || '',
      driverSelfieUrl: driver?.selfieUrl || null,
      vehicleReg: vehicle?.registrationNumber || 'N/A',
      receiverName: load?.receiverName || load?.delivery?.contactName || '',
      receiverPhone: load?.receiverPhone || load?.delivery?.contactPhone || '',
      pickupOtp: load?.pickupOtp || b.pickupOtp || '',
      deliveryPodPin: load?.deliveryPodPin || load?.deliveryOtp || b.deliveryPodPin || b.deliveryOtp || '',
      podVerified: Boolean(b.podVerified),
      geofenceOverridden: Boolean(trip?.geofence_overridden || b.geofenceOverridden),
      geofenceOverrideReason: trip?.geofence_override_reason || b.geofenceOverrideReason || '',
      updatedAt: trip?.updated_at || b.createdAt
    });
  }

  for (const t of memoryTrips) {
    if (seen.has(t.id) || seen.has(t.load_id)) continue;
    items.push({
      id: t.id,
      bookingId: t.id,
      loadId: t.load_id,
      status: t.status.toLowerCase(),
      pickupCity: t.pickup?.city || 'Origin',
      deliveryCity: t.drop?.city || 'Destination',
      pickupLat: t.pickup?.lat ?? null,
      pickupLng: t.pickup?.lng ?? null,
      dropLat: t.drop?.lat ?? null,
      dropLng: t.drop?.lng ?? null,
      latestLat: t.latest_ping?.lat ?? null,
      latestLng: t.latest_ping?.lng ?? null,
      driverId: t.assigned_driver_id,
      driverName: 'Live Tracked Driver',
      driverPhone: '',
      driverSelfieUrl: null,
      vehicleReg: t.assigned_vehicle_id,
      receiverName: t.drop?.contact_name || '',
      receiverPhone: t.drop?.contact_phone || '',
      deliveryPodPin: '',
      podVerified: t.status === 'DELIVERED',
      geofenceOverridden: Boolean(t.geofence_overridden),
      geofenceOverrideReason: t.geofence_override_reason || '',
      updatedAt: t.updated_at
    });
  }

  return res.json({ success: true, trips: items });
});

zuggiOpsRouter.post('/ops/admin/trips/:tripId/geofence-override', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const tripId = sanitizeText(req.params.tripId, 80);
  const reason = sanitizeText(req.body?.reason || 'Admin emergency geofence override', 240);
  const nextStatus = sanitizeText(req.body?.status || '', 32);

  const mappedTripStatus: TripStatus | undefined =
    nextStatus === 'at_pickup' || nextStatus === 'AT_PICKUP'
      ? 'AT_PICKUP'
      : nextStatus === 'in_transit' || nextStatus === 'IN_TRANSIT'
      ? 'IN_TRANSIT'
      : nextStatus === 'delivered' || nextStatus === 'completed' || nextStatus === 'DELIVERED'
      ? 'DELIVERED'
      : undefined;

  await applyAdminTripOverride(tripId, {
    geofenceOverridden: true,
    reason,
    status: mappedTripStatus
  });

  const booking = await findSupabaseBookingById(tripId);
  if (booking) {
    const updatedBooking = {
      ...booking,
      geofenceOverridden: true,
      geofenceOverrideReason: reason,
      ...(nextStatus ? { status: nextStatus.toLowerCase() } : {})
    };
    await upsertSupabaseRecords('zuggi_bookings', [updatedBooking], { isAdmin: true });
    if (nextStatus && booking.loadId) {
      const loadRow = await findSupabaseLoadById(String(booking.loadId));
      if (loadRow?.data) {
        await upsertSupabaseRecords('zuggi_loads', [{ ...loadRow.data, status: nextStatus.toLowerCase() }], { isAdmin: true });
      }
    }
  }

  return res.json({
    success: true,
    tripId,
    geofenceOverridden: true,
    reason,
    message: `Geofence override applied for trip ${tripId}.`
  });
});

// ============================================================================
// 8. ADMIN TAB 2: KYC & FLEET APPROVALS
// ============================================================================

zuggiOpsRouter.post('/ops/admin/kyc/driver/:userId', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const userId = sanitizeText(req.params.userId, 80);
  const decision = String(req.body?.decision || '').toUpperCase();
  const reason = sanitizeText(req.body?.reason || '', 300);

  const isApproveDecision = decision === 'APPROVED' || decision === 'VERIFIED';
  if (!isApproveDecision && decision !== 'REJECTED') {
    return res.status(400).json({ success: false, message: 'Decision must be VERIFIED, APPROVED, or REJECTED.' });
  }
  if (decision === 'REJECTED' && !reason) {
    return res.status(400).json({ success: false, message: 'Rejection reason is required.' });
  }

  const user = await findSupabaseUserById(userId);
  if (!user) {
    return res.status(404).json({ success: false, message: 'Driver/Partner account not found.' });
  }

  const nextKycStatus = isApproveDecision ? 'VERIFIED' : 'REJECTED';
  const updatedUser = {
    ...user,
    isVerified: isApproveDecision,
    kycStatus: nextKycStatus,
    kyc_status: nextKycStatus.toLowerCase(),
    accountStatus: isApproveDecision ? 'verified' : 'rejected',
    onboardingCompleted: isApproveDecision ? true : Boolean(user.onboardingCompleted),
    kycRejectionReason: decision === 'REJECTED' ? reason : ''
  };
  await upsertSupabaseRecords('zuggi_users', [updatedUser], { isAdmin: true });

  const safeResponse: Record<string, any> = { ...updatedUser };
  delete safeResponse.passcodeHash;
  delete safeResponse.adminPasscodeHash;
  return res.json({
    success: true,
    user: safeResponse,
    message: `Partner KYC ${nextKycStatus.toLowerCase()} successfully.`
  });
});

zuggiOpsRouter.post('/ops/admin/kyc/vehicle/:vehicleId', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const vehicleId = sanitizeText(req.params.vehicleId, 80);
  const decision = String(req.body?.decision || '').toUpperCase();
  const reason = sanitizeText(req.body?.reason || '', 300);

  if (decision !== 'APPROVED' && decision !== 'REJECTED') {
    return res.status(400).json({ success: false, message: 'Decision must be APPROVED or REJECTED.' });
  }
  if (decision === 'REJECTED' && !reason) {
    return res.status(400).json({ success: false, message: 'Rejection reason is required.' });
  }

  const vehicles = await listSupabaseTableData('zuggi_vehicles', 500);
  const vehicle = vehicles.find((v: any) => String(v.id) === vehicleId);
  if (!vehicle) {
    return res.status(404).json({ success: false, message: 'Vehicle not found.' });
  }

  const hasDriver = Boolean(vehicle.assignedDriverId);
  const updatedVehicle = {
    ...vehicle,
    verificationStatus: decision === 'APPROVED' ? 'verified' : 'rejected',
    rejectionReason: decision === 'REJECTED' ? reason : undefined,
    isAvailable: decision === 'APPROVED' && hasDriver
  };
  await upsertSupabaseRecords('zuggi_vehicles', [updatedVehicle], { isAdmin: true });

  return res.json({
    success: true,
    vehicle: updatedVehicle,
    message: `Vehicle ${vehicle.registrationNumber} ${decision.toLowerCase()}.`
  });
});

// ============================================================================
// 9. ADMIN TAB 3: COMMISSION SETTLEMENTS (Verify, Approve, Reject + 1% Creator Credit)
// ============================================================================

function resolveServerCommissionStatus(booking: any, load: any): 'PENDING' | 'VERIFICATION_PENDING' | 'PAID' {
  if (
    booking?.partnerCommissionSettled === true ||
    booking?.commissionStatus === 'PAID' ||
    booking?.driverCommissionStatus === 'paid' ||
    load?.partnerCommissionSettled === true ||
    load?.commissionStatus === 'PAID'
  ) {
    return 'PAID';
  }
  if (
    booking?.commissionStatus === 'VERIFICATION_PENDING' ||
    booking?.driverCommissionStatus === 'verifying_utr' ||
    load?.commissionStatus === 'VERIFICATION_PENDING'
  ) {
    return 'VERIFICATION_PENDING';
  }
  return 'PENDING';
}

async function recalculatePartnerCommissionLock(partnerIds: string[]) {
  if (partnerIds.length === 0) return;
  const allBookings = await listSupabaseTableData('zuggi_bookings', 1000);
  const allLoads = await listSupabaseTableData('zuggi_loads', 1000);
  const bookingLoadIds = new Set(allBookings.map((b: any) => String(b.loadId || '')).filter(Boolean));

  for (const pid of partnerIds) {
    const partnerUser = await findSupabaseUserById(pid);
    if (!partnerUser) continue;

    const unsettledBookings = allBookings.filter((b: any) => {
      const isOwner = String(b.driverId) === pid || String(b.transporterId) === pid;
      const isPodDone = Boolean(b.podVerified || b.status === 'completed' || b.status === 'delivered');
      return isOwner && isPodDone && resolveServerCommissionStatus(b, null) !== 'PAID';
    });

    const standaloneUnsettledLoads = allLoads.filter((l: any) => {
      if (bookingLoadIds.has(String(l.id))) return false;
      const isOwner =
        String(l.partnerId) === pid ||
        String(l.assignedPartnerId) === pid ||
        String(l.driverId) === pid ||
        String(l.transporterId) === pid;
      const st = String(l.status || '').toLowerCase();
      const isDone = st === 'completed' || st === 'delivered';
      return isOwner && isDone && resolveServerCommissionStatus(null, l) !== 'PAID';
    });

    const remainingAmount =
      unsettledBookings.reduce(
        (sum: number, b: any) =>
          sum + Number(b.commissionAmountInr || b.partnerCommissionAmount || b.platformCommissionInr || Math.round(Number(b.totalAgreedAmountInr || 0) * 0.05)),
        0
      ) +
      standaloneUnsettledLoads.reduce(
        (sum: number, l: any) =>
          sum + Number(l.commissionAmountInr || Math.round(Number(l.agreedAmountInr || l.estimatedPriceInr || 0) * 0.05)),
        0
      );

    const hasUnpaid = unsettledBookings.length + standaloneUnsettledLoads.length > 0;
    const nextAccountStatus =
      !hasUnpaid && String(partnerUser.accountStatus || '').toLowerCase() === 'commission_hold'
        ? 'verified'
        : partnerUser.accountStatus;

    await upsertSupabaseRecords(
      'zuggi_users',
      [
        {
          ...partnerUser,
          hasUnpaidCommission: hasUnpaid,
          pendingCommissionAmount: remainingAmount,
          ...(nextAccountStatus ? { accountStatus: nextAccountStatus } : {})
        }
      ],
      { isAdmin: true }
    );
  }
}

zuggiOpsRouter.get('/ops/admin/commissions', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const bookings = await listSupabaseTableData('zuggi_bookings', 1000);
  const users = await listSupabaseTableData('zuggi_users', 500);
  const loads = await listSupabaseTableData('zuggi_loads', 1000);
  const userMap = new Map<string, any>(users.map((u: any) => [String(u.id), u]));
  const loadMap = new Map<string, any>(loads.map((l: any) => [String(l.id), l]));

  const rows: any[] = [];
  const seenLoadIds = new Set<string>();

  for (const b of bookings) {
    const podOk = Boolean(b.podVerified || b.status === 'completed' || b.status === 'delivered');
    const load = loadMap.get(String(b.loadId));
    const commStatus = resolveServerCommissionStatus(b, load);
    if (!podOk && commStatus === 'PENDING') continue;
    if (b.loadId) seenLoadIds.add(String(b.loadId));

    const driver = userMap.get(String(b.driverId || b.transporterId || load?.partnerId || load?.assignedPartnerId));
    const totalAgreed = Number(b.totalAgreedAmountInr || load?.agreedAmountInr || load?.estimatedPriceInr || 0);
    const commAmt = Number(
      b.commissionAmountInr ||
        b.partnerCommissionAmount ||
        b.platformCommissionInr ||
        load?.commissionAmountInr ||
        Math.round(totalAgreed * 0.05)
    );

    rows.push({
      bookingId: b.id,
      loadId: b.loadId || '',
      trackingCode: load?.trackingCode || `ZUG-LD-${String(b.id).slice(-4).toUpperCase()}`,
      route: `${load?.pickup?.city || b.pickup?.city || 'Origin'} → ${load?.delivery?.city || b.delivery?.city || 'Destination'}`,
      partnerId: b.transporterId || b.driverId || load?.partnerId || '',
      partnerName: driver?.name || load?.partnerName || load?.driverName || 'Partner',
      partnerPhone: driver?.phone || load?.partnerMobile || load?.driverMobile || '',
      totalAgreedAmountInr: totalAgreed,
      commissionAmountInr: commAmt,
      commissionStatus: commStatus,
      commissionUtr: b.commissionUtr || b.driverCommissionUtr || load?.commissionUtr || '',
      commissionReceiptUrl: b.commissionReceiptUrl || load?.commissionReceiptUrl || '',
      commissionSubmittedAt: b.commissionSubmittedAt || load?.commissionSubmittedAt || '',
      commissionPaidAt: b.commissionPaidAt || b.commissionSettledAt || load?.commissionPaidAt || '',
      commissionRejectionReason: b.commissionRejectionReason || b.driverCommissionRejectionNote || load?.commissionRejectionReason || '',
      partnerCommissionSettled: commStatus === 'PAID',
      podVerified: Boolean(b.podVerified || load?.podVerified),
      referralCode: load?.referralCode || b.referralCode || null,
      completedAt: b.completedAt || load?.completedAt || b.createdAt
    });
  }

  for (const load of loads) {
    if (seenLoadIds.has(String(load.id))) continue;
    const st = String(load.status || '').toLowerCase();
    const commStatus = resolveServerCommissionStatus(null, load);
    if (st !== 'completed' && st !== 'delivered' && commStatus === 'PENDING') continue;

    const pid = String(load.partnerId || load.assignedPartnerId || load.driverId || '');
    const driver = pid ? userMap.get(pid) : null;
    const totalAgreed = Number(load.agreedAmountInr || load.estimatedPriceInr || 0);
    const commAmt = Number(load.commissionAmountInr || Math.round(totalAgreed * 0.05));

    rows.push({
      bookingId: load.id,
      loadId: load.id,
      trackingCode: load.trackingCode || `ZUG-LD-${String(load.id).slice(-4).toUpperCase()}`,
      route: `${load.pickup?.city || 'Origin'} → ${load.delivery?.city || 'Destination'}`,
      partnerId: pid,
      partnerName: driver?.name || load.partnerName || load.driverName || 'Partner',
      partnerPhone: driver?.phone || load.partnerMobile || load.driverMobile || '',
      totalAgreedAmountInr: totalAgreed,
      commissionAmountInr: commAmt,
      commissionStatus: commStatus,
      commissionUtr: load.commissionUtr || '',
      commissionReceiptUrl: load.commissionReceiptUrl || '',
      commissionSubmittedAt: load.commissionSubmittedAt || '',
      commissionPaidAt: load.commissionPaidAt || '',
      commissionRejectionReason: load.commissionRejectionReason || '',
      partnerCommissionSettled: commStatus === 'PAID',
      podVerified: Boolean(load.podVerified || st === 'completed' || st === 'delivered'),
      referralCode: load.referralCode || null,
      completedAt: load.completedAt || load.createdAt
    });
  }

  return res.json({ success: true, settlements: rows });
});

zuggiOpsRouter.post('/ops/admin/commissions/:bookingId/settle', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const targetId = sanitizeText(req.params.bookingId, 80);
  const explicitLoadId = sanitizeText(req.body?.loadId, 80);
  let booking = await findSupabaseBookingById(targetId);
  let loadRow = explicitLoadId ? await findSupabaseLoadById(explicitLoadId) : null;

  if (!booking && explicitLoadId) {
    const allBookings = await listSupabaseTableData('zuggi_bookings', 1000);
    booking = allBookings.find((b: any) => String(b.loadId) === explicitLoadId) || null;
  }
  if (!loadRow && booking?.loadId) {
    loadRow = await findSupabaseLoadById(String(booking.loadId));
  }
  if (!booking && !loadRow) {
    loadRow = await findSupabaseLoadById(targetId);
  }

  if (!booking && !loadRow?.data) {
    return res.status(404).json({ success: false, message: 'Trip or booking record not found.' });
  }

  const existingStatus = resolveServerCommissionStatus(booking, loadRow?.data);
  if (existingStatus === 'PAID') {
    return res.json({ success: true, alreadySettled: true, message: 'Commission is already marked PAID for this trip.' });
  }

  const now = new Date().toISOString();
  const utr = sanitizeText(
    req.body?.utr || booking?.commissionUtr || booking?.driverCommissionUtr || loadRow?.data?.commissionUtr || 'VERIFIED_ADMIN',
    40
  ).toUpperCase();

  let updatedBooking: any = null;
  if (booking) {
    const agreed = Number(booking.totalAgreedAmountInr || loadRow?.data?.agreedAmountInr || 0);
    const comm = Number(booking.commissionAmountInr || booking.partnerCommissionAmount || booking.platformCommissionInr || Math.round(agreed * 0.05));
    updatedBooking = {
      ...booking,
      podVerified: true,
      partnerCommissionSettled: true,
      commissionStatus: 'PAID',
      commissionAmountInr: comm,
      partnerCommissionAmount: comm,
      commissionUtr: utr,
      driverCommissionUtr: utr,
      driverCommissionStatus: 'paid',
      driverCommissionPaidAt: now,
      commissionPaidAt: now,
      commissionSettledAt: now,
      commissionRejectionReason: '',
      driverCommissionRejectionNote: ''
    };
    await upsertSupabaseRecords('zuggi_bookings', [updatedBooking], { isAdmin: true });
  }

  let updatedLoad: any = null;
  if (loadRow?.data) {
    const l = loadRow.data;
    const agreed = Number(l.agreedAmountInr || booking?.totalAgreedAmountInr || l.estimatedPriceInr || 0);
    const comm = Number(l.commissionAmountInr || booking?.partnerCommissionAmount || booking?.platformCommissionInr || Math.round(agreed * 0.05));
    updatedLoad = {
      ...l,
      agreedAmountInr: agreed,
      commissionAmountInr: comm,
      commissionStatus: 'PAID',
      partnerCommissionSettled: true,
      commissionUtr: utr,
      commissionPaidAt: now,
      commissionRejectionReason: ''
    };
    await upsertSupabaseRecords('zuggi_loads', [updatedLoad], { isAdmin: true });
    memoryPublicLoads.set(String(updatedLoad.id), updatedLoad);
  }

  const partnerIds = Array.from(
    new Set(
      [
        booking?.driverId,
        booking?.transporterId,
        loadRow?.data?.partnerId,
        loadRow?.data?.assignedPartnerId,
        loadRow?.data?.driverId
      ]
        .filter(Boolean)
        .map(String)
    )
  );
  await recalculatePartnerCommissionLock(partnerIds);

  // Trigger 1% Creator Earning if referral program is active & load has valid active creator referral_code
  let creatorEarningCreated: ZuggiCreatorEarningRecord | null = null;
  const settings = await loadAppSettings();
  const load = updatedLoad || loadRow?.data;
  const refCode = normalizeReferralCode(load?.referralCode || booking?.referralCode || '');

  if (settings.referral_program.active && refCode) {
    const creators = await listCreators();
    const creator = creators.find((c) => c.referralCode === refCode && c.status === 'ACTIVE');
    if (creator) {
      const existingEarnings = await listCreatorEarnings(creator.id);
      const duplicate = existingEarnings.find((e) => e.bookingId === (booking?.id || targetId));
      if (!duplicate) {
        const loadAmt = Number(booking?.totalAgreedAmountInr || load?.agreedAmountInr || load?.estimatedPriceInr || 0);
        const rate = settings.referral_program.commission_rate || 0.01;
        const commAmt = Math.round(loadAmt * rate);
        const eligibleDate = addDaysIso(now, settings.referral_program.payout_cycle_days || 15);
        creatorEarningCreated = await saveCreatorEarning({
          id: `ce_${booking?.id || targetId}`,
          creatorId: creator.id,
          referralCode: creator.referralCode,
          bookingId: booking?.id || targetId,
          loadId: String(load?.id || booking?.loadId || ''),
          pickupCity: String(load?.pickup?.city || booking?.pickup?.city || 'Origin'),
          deliveryCity: String(load?.delivery?.city || booking?.delivery?.city || 'Destination'),
          loadAmount: loadAmt,
          commissionRate: rate,
          commissionAmount: commAmt,
          settledDate: now,
          payoutEligibleDate: eligibleDate,
          payoutStatus: 'ELIGIBLE',
          createdAt: now
        });
      }
    }
  }

  return res.json({
    success: true,
    booking: updatedBooking,
    load: updatedLoad,
    creatorEarningCreated,
    message: creatorEarningCreated
      ? `Commission approved & marked PAID! Partner unlocked & credited ₹${creatorEarningCreated.commissionAmount.toLocaleString('en-IN')} to creator ${creatorEarningCreated.referralCode}.`
      : 'Commission approved & marked PAID! Partner GST receipt unlocked and Load Board hold cleared.'
  });
});

zuggiOpsRouter.post('/ops/admin/commissions/:bookingId/reject', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const targetId = sanitizeText(req.params.bookingId, 80);
  const explicitLoadId = sanitizeText(req.body?.loadId, 80);
  const reason = sanitizeText(req.body?.reason, 300);

  if (!reason || reason.length < 3) {
    return res.status(400).json({ success: false, message: 'Please provide a clear rejection reason for the partner.' });
  }

  let booking = await findSupabaseBookingById(targetId);
  let loadRow = explicitLoadId ? await findSupabaseLoadById(explicitLoadId) : null;

  if (!booking && explicitLoadId) {
    const allBookings = await listSupabaseTableData('zuggi_bookings', 1000);
    booking = allBookings.find((b: any) => String(b.loadId) === explicitLoadId) || null;
  }
  if (!loadRow && booking?.loadId) {
    loadRow = await findSupabaseLoadById(String(booking.loadId));
  }
  if (!booking && !loadRow) {
    loadRow = await findSupabaseLoadById(targetId);
  }

  if (!booking && !loadRow?.data) {
    return res.status(404).json({ success: false, message: 'Trip or booking record not found.' });
  }

  let updatedBooking: any = null;
  if (booking) {
    updatedBooking = {
      ...booking,
      commissionStatus: 'PENDING',
      partnerCommissionSettled: false,
      driverCommissionStatus: 'due',
      commissionRejectionReason: reason,
      driverCommissionRejectionNote: reason
    };
    await upsertSupabaseRecords('zuggi_bookings', [updatedBooking], { isAdmin: true });
  }

  let updatedLoad: any = null;
  if (loadRow?.data) {
    updatedLoad = {
      ...loadRow.data,
      commissionStatus: 'PENDING',
      partnerCommissionSettled: false,
      commissionRejectionReason: reason
    };
    await upsertSupabaseRecords('zuggi_loads', [updatedLoad], { isAdmin: true });
    memoryPublicLoads.set(String(updatedLoad.id), updatedLoad);
  }

  const partnerIds = Array.from(
    new Set(
      [
        booking?.driverId,
        booking?.transporterId,
        loadRow?.data?.partnerId,
        loadRow?.data?.assignedPartnerId,
        loadRow?.data?.driverId
      ]
        .filter(Boolean)
        .map(String)
    )
  );
  await recalculatePartnerCommissionLock(partnerIds);

  return res.json({
    success: true,
    booking: updatedBooking,
    load: updatedLoad,
    message: `Commission proof rejected. Partner notified with reason: "${reason}".`
  });
});

// ============================================================================
// 10. ADMIN TAB 4: FULL EDIT ACCESS (ALL ENTITIES)
// ============================================================================

const ADMIN_EDITABLE_TABLES = new Set<SupabaseSyncTable>([
  'zuggi_users',
  'zuggi_vehicles',
  'zuggi_loads',
  'zuggi_bids',
  'zuggi_bookings',
  'zuggi_support_tickets'
]);

zuggiOpsRouter.patch('/ops/admin/entity/:table/:id', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const staffState = await resolveAdminStaffFromReq(req);
  if (staffState.isStaffToken && !staffState.valid) {
    clearSessionCookies(req, res);
    return res.status(403).json({ success: false, message: staffState.reason });
  }

  const table = String(req.params.table || '') as SupabaseSyncTable;
  const id = sanitizeText(req.params.id, 80);
  if (!ADMIN_EDITABLE_TABLES.has(table) || !id) {
    return res.status(400).json({ success: false, message: 'Invalid entity table or ID.' });
  }

  // Enforce module-level edit permissions for individual staff sessions
  if (staffState.isStaffToken && staffState.valid) {
    const actor = staffState.user;
    const isSuper =
      isPrimarySuperAdminRecord(actor) ||
      String(actor.designation || '').trim().toLowerCase() === 'super admin';
    if (!isSuper) {
      const perms = actor.permissions || {};
      const hasEdit = (mod: string) => Boolean(perms[mod]?.edit);
      const allowed =
        table === 'zuggi_loads' || table === 'zuggi_bids' || table === 'zuggi_bookings'
          ? hasEdit('dashboard') || hasEdit('finance')
          : table === 'zuggi_vehicles'
            ? hasEdit('partners') || hasEdit('dashboard')
            : table === 'zuggi_support_tickets'
              ? hasEdit('supports')
              : table === 'zuggi_users'
                ? hasEdit('customers') || hasEdit('partners') || hasEdit('staff_roles')
                : false;
      if (!allowed) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Your role has view-only access for this module.'
        });
      }
    }
  }

  const updates = req.body?.updates;
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    return res.status(400).json({ success: false, message: 'Updates object is required.' });
  }

  let existing: any = null;
  if (table === 'zuggi_users') {
    existing = await findSupabaseUserById(id);
  } else if (table === 'zuggi_vehicles') {
    existing = await findSupabaseVehicleById(id);
  } else {
    const rows = await listSupabaseTableData(table, 1000);
    existing = rows.find((r: any) => String(r.id) === id) || null;
  }
  if (!existing) {
    return res.status(404).json({ success: false, message: `Record ${id} not found in ${table}.` });
  }

  if (table === 'zuggi_users' && isPrimarySuperAdminRecord(existing) && staffState.isStaffToken) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Only the primary Platform Owner can modify the Super Admin record.'
    });
  }

  // Strip immutable/sensitive credential & RBAC privilege fields from generic entity patch
  const safeUpdates: Record<string, any> = { ...updates };
  delete safeUpdates.id;
  delete safeUpdates.passcodeHash;
  delete safeUpdates.adminPasscodeHash;
  delete safeUpdates.hasPasscode;
  if (table === 'zuggi_users') {
    delete safeUpdates.role;
    delete safeUpdates.designation;
    delete safeUpdates.permissions;
    if ('rcNumber' in safeUpdates || 'rc_number' in safeUpdates) {
      const rawRc = safeUpdates.rcNumber ?? safeUpdates.rc_number;
      const normalizedRc = normalizeVehicleNumber(rawRc);
      if (normalizedRc && !isValidVehicleNumber(normalizedRc)) {
        return res.status(400).json({ success: false, message: VEHICLE_NUMBER_FORMAT_ERROR });
      }
      if (normalizedRc) {
        const dupVeh = await findDuplicateVehicleByRegNumber(normalizedRc);
        if (dupVeh && String(dupVeh.ownerId || '') !== id) {
          return res.status(409).json({
            success: false,
            message: `Vehicle ${normalizedRc} is already registered to another partner.`
          });
        }
      }
      safeUpdates.rcNumber = normalizedRc;
      delete safeUpdates.rc_number;
    }
  }

  if (table === 'zuggi_vehicles' && ('registrationNumber' in safeUpdates || 'vehicleNumber' in safeUpdates || 'registration_number' in safeUpdates)) {
    const rawReg = safeUpdates.registrationNumber ?? safeUpdates.vehicleNumber ?? safeUpdates.registration_number;
    const normalizedReg = normalizeVehicleNumber(rawReg);
    if (!normalizedReg || !isValidVehicleNumber(normalizedReg)) {
      return res.status(400).json({ success: false, message: VEHICLE_NUMBER_FORMAT_ERROR });
    }
    const dupVeh = await findDuplicateVehicleByRegNumber(normalizedReg, [id]);
    if (dupVeh) {
      return res.status(409).json({
        success: false,
        message: `Vehicle ${normalizedReg} is already registered on Zuggi.`
      });
    }
    safeUpdates.registrationNumber = normalizedReg;
    safeUpdates.vehicleNumber = normalizedReg;
    delete safeUpdates.registration_number;
  }

  let merged: Record<string, any> = { ...existing, ...safeUpdates, id };

  // Atomic Partner Reassignment Sync for zuggi_loads:
  // Overwrite EVERY top-level AND nested `data` partner/driver/vehicle field simultaneously,
  // clear stale acceptedBid/previousDriver/driverLocation, and keep linked zuggi_bookings in lockstep.
  if (table === 'zuggi_loads') {
    const prevNested: Record<string, any> =
      existing.data && typeof existing.data === 'object' && !Array.isArray(existing.data)
        ? existing.data
        : {};
    const incomingNested: Record<string, any> =
      safeUpdates.data && typeof safeUpdates.data === 'object' && !Array.isArray(safeUpdates.data)
        ? safeUpdates.data
        : {};

    const hasPartnerPatch =
      'partnerId' in safeUpdates ||
      'assignedPartnerId' in safeUpdates ||
      'driverId' in safeUpdates ||
      'partnerName' in safeUpdates ||
      'driverName' in safeUpdates;

    const prevPartnerId = String(
      existing.partnerId ||
        existing.assignedPartnerId ||
        existing.driverId ||
        prevNested.partnerId ||
        prevNested.assignedPartnerId ||
        prevNested.driverId ||
        ''
    ).trim();

    if (hasPartnerPatch) {
      const nextPartnerId = String(
        safeUpdates.partnerId ??
          safeUpdates.assignedPartnerId ??
          safeUpdates.driverId ??
          ''
      ).trim();

      const partnerChanged = Boolean(nextPartnerId && nextPartnerId !== prevPartnerId);
      const unassignedNow = !nextPartnerId && Boolean(prevPartnerId);
      const nowIso = String(safeUpdates.reassignedAt || new Date().toISOString());

      if (nextPartnerId) {
        let partnerUser: Record<string, any> | null = null;
        if (getSupabaseClient()) {
          partnerUser = await findSupabaseUserById(nextPartnerId).catch(() => null);
        }
        const nextVehicleId = String(
          safeUpdates.assignedVehicleId ?? safeUpdates.vehicleId ?? ''
        ).trim();
        let partnerVehicle: Record<string, any> | null = null;
        if (getSupabaseClient()) {
          try {
            const allVehs = await listSupabaseTableData('zuggi_vehicles', 500);
            if (nextVehicleId) {
              partnerVehicle = allVehs.find((v: any) => String(v.id) === nextVehicleId) || null;
            }
            if (!partnerVehicle) {
              partnerVehicle =
                allVehs.find(
                  (v: any) =>
                    String(v.ownerId || '') === nextPartnerId ||
                    String(v.assignedDriverId || '') === nextPartnerId
                ) || null;
            }
          } catch {
            // non-fatal
          }
        }

        const resolvedPartnerName = String(
          safeUpdates.partnerName ||
            safeUpdates.driverName ||
            safeUpdates.assignedPartnerName ||
            safeUpdates.assignedDriverName ||
            partnerUser?.name ||
            ''
        ).trim();
        const resolvedPartnerMobile = String(
          safeUpdates.partnerMobile ||
            safeUpdates.driverMobile ||
            safeUpdates.partnerPhone ||
            safeUpdates.assignedDriverPhone ||
            partnerUser?.phone ||
            ''
        ).trim();
        const resolvedPartnerCode = String(
          safeUpdates.partnerCode ||
            partnerUser?.partnerCode ||
            (partnerUser?.id ? `ZUG-PRT-${String(partnerUser.id).replace(/\D/g, '').slice(-4).padStart(4, '0')}` : '')
        ).trim();
        const resolvedVehicleId = String(
          nextVehicleId || partnerVehicle?.id || ''
        ).trim();
        const resolvedVehicleNumber = normalizeVehicleNumber(
          safeUpdates.vehicleNumber ??
            safeUpdates.assignedVehicleReg ??
            partnerVehicle?.registrationNumber ??
            partnerVehicle?.vehicleNumber ??
            partnerUser?.rcNumber ??
            ''
        );
        const resolvedVehicleType = String(
          safeUpdates.vehicleType ||
            partnerVehicle?.category ||
            existing.vehicleType ||
            existing.requiredVehicleCategory ||
            ''
        ).trim();

        const prevStatusLower = String(existing.status || '').trim().toLowerCase();
        const incomingStatusLower = String(safeUpdates.status || prevStatusLower).trim().toLowerCase();
        const shouldResetToAssigned =
          partnerChanged &&
          ['', 'open', 'posted', 'bidding', 'assigned', 'booked', 'en_route_pickup', 'reached_pickup', 'at_pickup', 'loading'].includes(
            incomingStatusLower
          );
        const effectiveStatus = shouldResetToAssigned
          ? 'assigned'
          : safeUpdates.status || existing.status || 'assigned';

        const atomicPartnerFields: Record<string, any> = {
          partnerId: nextPartnerId,
          assignedPartnerId: nextPartnerId,
          driverId: nextPartnerId,
          partnerName: resolvedPartnerName,
          assignedPartnerName: resolvedPartnerName,
          driverName: resolvedPartnerName,
          assignedDriverName: resolvedPartnerName,
          partnerMobile: resolvedPartnerMobile,
          driverMobile: resolvedPartnerMobile,
          partnerPhone: resolvedPartnerMobile,
          assignedDriverPhone: resolvedPartnerMobile,
          partnerCode: resolvedPartnerCode,
          assignedVehicleId: resolvedVehicleId,
          vehicleNumber: resolvedVehicleNumber,
          assignedVehicleReg: resolvedVehicleNumber,
          vehicleType: resolvedVehicleType,
          acceptedBid: null,
          previousDriver: null,
          status: effectiveStatus,
          ...(partnerChanged || safeUpdates.reassignedAt ? { reassignedAt: nowIso } : {}),
          ...(partnerChanged ? { driverLocation: null } : {})
        };

        const mergedNestedData: Record<string, any> = {
          ...prevNested,
          ...incomingNested,
          ...atomicPartnerFields,
          status: effectiveStatus === 'assigned' ? 'ASSIGNED' : effectiveStatus
        };
        delete mergedNestedData.data;

        merged = {
          ...merged,
          ...atomicPartnerFields,
          data: mergedNestedData
        };

        // Atomically sync any linked zuggi_bookings so old driver immediately loses access
        if (getSupabaseClient()) {
          try {
            const allBookings = await listSupabaseTableData('zuggi_bookings', 1000);
            const linkedBookings = allBookings.filter(
              (b: any) =>
                String(b.loadId || '') === id ||
                (merged.assignedBookingId && String(b.id) === String(merged.assignedBookingId))
            );
            if (linkedBookings.length > 0) {
              const updatedBookings = linkedBookings.map((b: any) => ({
                ...b,
                partnerId: nextPartnerId,
                assignedPartnerId: nextPartnerId,
                driverId: nextPartnerId,
                transporterId: nextPartnerId,
                partnerName: resolvedPartnerName,
                driverName: resolvedPartnerName,
                partnerMobile: resolvedPartnerMobile,
                driverMobile: resolvedPartnerMobile,
                partnerPhone: resolvedPartnerMobile,
                partnerCode: resolvedPartnerCode,
                vehicleId: resolvedVehicleId,
                vehicleNumber: resolvedVehicleNumber,
                vehicleType: resolvedVehicleType,
                status: effectiveStatus,
                acceptedBid: null,
                previousDriver: null,
                ...(partnerChanged ? { quotationId: '', reassignedAt: nowIso } : {})
              }));
              await upsertSupabaseRecords('zuggi_bookings', updatedBookings, { isAdmin: true });
            }
          } catch {
            // non-fatal; load update still proceeds
          }
        }
      } else if (unassignedNow) {
        const clearedFields: Record<string, any> = {
          partnerId: '',
          assignedPartnerId: '',
          driverId: '',
          partnerName: '',
          assignedPartnerName: '',
          driverName: '',
          assignedDriverName: '',
          partnerMobile: '',
          driverMobile: '',
          partnerPhone: '',
          assignedDriverPhone: '',
          partnerCode: '',
          assignedVehicleId: '',
          vehicleNumber: '',
          assignedVehicleReg: '',
          acceptedBid: null,
          previousDriver: null,
          driverLocation: null,
          reassignedAt: nowIso
        };
        const mergedNestedData: Record<string, any> = {
          ...prevNested,
          ...incomingNested,
          ...clearedFields
        };
        delete mergedNestedData.data;
        merged = {
          ...merged,
          ...clearedFields,
          data: mergedNestedData
        };

        if (getSupabaseClient()) {
          try {
            const allBookings = await listSupabaseTableData('zuggi_bookings', 1000);
            const linkedBookings = allBookings.filter(
              (b: any) =>
                String(b.loadId || '') === id ||
                (merged.assignedBookingId && String(b.id) === String(merged.assignedBookingId))
            );
            if (linkedBookings.length > 0) {
              const clearedBookings = linkedBookings.map((b: any) => ({
                ...b,
                partnerId: '',
                assignedPartnerId: '',
                driverId: '',
                transporterId: '',
                partnerName: '',
                driverName: '',
                partnerMobile: '',
                driverMobile: '',
                partnerPhone: '',
                partnerCode: '',
                vehicleId: '',
                vehicleNumber: '',
                quotationId: '',
                acceptedBid: null,
                previousDriver: null,
                status: safeUpdates.status || 'cancelled',
                reassignedAt: nowIso
              }));
              await upsertSupabaseRecords('zuggi_bookings', clearedBookings, { isAdmin: true });
            }
          } catch {
            // non-fatal
          }
        }
      }
    } else if (existing.data && typeof existing.data === 'object' && !Array.isArray(existing.data)) {
      const mergedNestedData: Record<string, any> = {
        ...prevNested,
        ...incomingNested,
        ...(safeUpdates.status ? { status: safeUpdates.status } : {})
      };
      delete mergedNestedData.data;
      merged = { ...merged, data: mergedNestedData };
    }

    // Atomic Load Cancellation Sync: whenever status transitions to CANCELLED, update both
    // top-level and nested `load.data`, clear live GPS, and cancel all linked zuggi_bookings.
    const isCancellingLoad =
      String(safeUpdates.status || '').trim().toUpperCase() === 'CANCELLED' ||
      String(incomingNested.status || '').trim().toUpperCase() === 'CANCELLED';

    if (isCancellingLoad) {
      const cancelNowIso = String(
        safeUpdates.cancelledAt || incomingNested.cancelledAt || existing.cancelledAt || new Date().toISOString()
      );
      const cancelReason =
        sanitizeText(
          safeUpdates.cancellationReason ||
            incomingNested.cancellationReason ||
            existing.cancellationReason ||
            'Cancelled by Admin / Shipper',
          300
        ) || 'Cancelled by Admin / Shipper';
      const cancelActor =
        String(safeUpdates.cancelledBy || incomingNested.cancelledBy || 'ADMIN')
          .trim()
          .toUpperCase() || 'ADMIN';

      const currentNested: Record<string, any> =
        merged.data && typeof merged.data === 'object' && !Array.isArray(merged.data)
          ? { ...merged.data }
          : { ...prevNested, ...incomingNested };
      delete currentNested.data;

      merged = {
        ...merged,
        status: 'CANCELLED',
        cancelledAt: cancelNowIso,
        cancellationReason: cancelReason,
        cancelledBy: cancelActor,
        driverLocation: null,
        data: {
          ...currentNested,
          status: 'CANCELLED',
          cancelledAt: cancelNowIso,
          cancellationReason: cancelReason,
          cancelledBy: cancelActor,
          driverLocation: null
        }
      };

      if (getSupabaseClient()) {
        try {
          const allBookings = await listSupabaseTableData('zuggi_bookings', 1000);
          const linkedBookings = allBookings.filter(
            (b: any) =>
              String(b.loadId || '') === id ||
              (merged.assignedBookingId && String(b.id) === String(merged.assignedBookingId))
          );
          if (linkedBookings.length > 0) {
            const cancelledBookings = linkedBookings.map((b: any) => ({
              ...b,
              status: 'CANCELLED',
              cancelledAt: cancelNowIso,
              cancellationReason: cancelReason,
              cancelledBy: cancelActor
            }));
            await upsertSupabaseRecords('zuggi_bookings', cancelledBookings, { isAdmin: true });
          }
        } catch {
          // non-fatal
        }
      }
    }
  }

  const result = await upsertSupabaseRecords(table, [merged], { isAdmin: true });
  if (!result.ok) {
    return res.status(500).json({ success: false, message: result.error || 'Failed to update entity.' });
  }

  if (table === 'zuggi_loads' && memoryPublicLoads.has(id)) {
    memoryPublicLoads.set(id, merged);
  }

  const responseRecord: Record<string, any> = { ...merged };
  delete responseRecord.passcodeHash;
  delete responseRecord.adminPasscodeHash;
  return res.json({ success: true, record: responseRecord, message: `Updated ${id} in ${table}.` });
});

// ============================================================================
// 11. ADMIN TAB 5: INFLUENCER PROGRAM MANAGER
// ============================================================================

zuggiOpsRouter.get('/ops/admin/creators', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const [creators, earnings, settings] = await Promise.all([
    listCreators(),
    listCreatorEarnings(),
    loadAppSettings()
  ]);
  return res.json({ success: true, creators, earnings, settings });
});

zuggiOpsRouter.post('/ops/admin/creators', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const fullName = sanitizeText(req.body?.fullName, 100);
  const phone10 = normalizeTenDigitPhone(req.body?.phone);
  const email = sanitizeText(req.body?.email || '', 120);
  const referralCode = normalizeReferralCode(req.body?.referralCode || `${fullName.slice(0, 4)}${phone10.slice(-4)}`);
  const upiId = sanitizeText(req.body?.upiId || '', 100);

  if (!fullName || phone10.length !== 10 || referralCode.length < 3) {
    return res.status(400).json({
      success: false,
      message: 'Creator full name, 10-digit phone, and referral code (min 3 chars) are required.'
    });
  }

  const existingCreators = await listCreators();
  if (existingCreators.some((c) => c.referralCode === referralCode)) {
    return res.status(409).json({ success: false, message: `Referral code ${referralCode} is already in use.` });
  }

  const now = new Date().toISOString();
  const creatorId = `crt_${phone10}_${Date.now().toString(36)}`;
  const userId = `usr_creator_${phone10}`;

  // Ensure matching zuggi_users account with role = 'creator'
  const existingUser = await findSupabaseUserByPhone(phone10);
  const isSuperAdminPhone = phone10 === SUPER_ADMIN_CANONICAL_PHONE_10;
  const creatorUser = {
    ...(existingUser || {}),
    id: existingUser?.id || userId,
    name: isSuperAdminPhone ? SUPER_ADMIN_CANONICAL_NAME : fullName,
    phone: `+91 ${phone10}`,
    email: email || existingUser?.email || '',
    role: isSuperAdminPhone ? 'super_admin' : isAdminRole(existingUser?.role) ? existingUser.role : 'creator',
    state: existingUser?.state || 'Assam',
    city: existingUser?.city || 'Guwahati',
    isVerified: true,
    createdAt: existingUser?.createdAt || now
  };
  await upsertSupabaseRecords('zuggi_users', [creatorUser], { isAdmin: true });

  const creator = await saveCreator({
    id: creatorId,
    userId: creatorUser.id,
    fullName,
    phone: `+91 ${phone10}`,
    email: email || undefined,
    referralCode,
    status: 'ACTIVE',
    upiId: upiId || undefined,
    createdAt: now,
    updatedAt: now
  });

  return res.status(201).json({ success: true, creator, message: `Creator ${fullName} (${referralCode}) created.` });
});

zuggiOpsRouter.patch('/ops/admin/creators/:id', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const id = sanitizeText(req.params.id, 80);
  const creators = await listCreators();
  const target = creators.find((c) => c.id === id);
  if (!target) {
    return res.status(404).json({ success: false, message: 'Creator not found.' });
  }
  const updated: ZuggiCreatorRecord = {
    ...target,
    fullName: req.body?.fullName ? sanitizeText(req.body.fullName, 100) : target.fullName,
    status: ['ACTIVE', 'PAUSED', 'DISABLED'].includes(String(req.body?.status || '').toUpperCase())
      ? (String(req.body.status).toUpperCase() as any)
      : target.status,
    upiId: req.body?.upiId !== undefined ? sanitizeText(req.body.upiId, 100) : target.upiId,
    updatedAt: new Date().toISOString()
  };
  await saveCreator(updated);
  return res.json({ success: true, creator: updated });
});

zuggiOpsRouter.post('/ops/admin/creator-earnings/:id/pay', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const id = sanitizeText(req.params.id, 80);
  const payoutUtr = sanitizeText(req.body?.payoutUtr, 50).toUpperCase();
  if (!payoutUtr || payoutUtr.length < 6) {
    return res.status(400).json({ success: false, message: 'Valid Payout UTR Reference Number is required.' });
  }
  const earnings = await listCreatorEarnings();
  const target = earnings.find((e) => e.id === id);
  if (!target) {
    return res.status(404).json({ success: false, message: 'Creator earning record not found.' });
  }
  const updated = await saveCreatorEarning({
    ...target,
    payoutStatus: 'PAID',
    payoutUtr,
    paidAt: new Date().toISOString()
  });
  return res.json({ success: true, earning: updated, message: `Marked PAID with UTR ${payoutUtr}.` });
});

// ============================================================================
// 12. SEPARATE INFLUENCER / CREATOR PORTAL (/api/creator/*)
// ============================================================================

zuggiOpsRouter.post('/creator/send-otp', async (req, res) => {
  const phone10 = normalizeTenDigitPhone(req.body?.phone);
  if (phone10.length !== 10) {
    return res.status(400).json({ ok: false, success: false, message: 'Enter a valid 10-digit registered Creator mobile number.' });
  }
  const creators = await listCreators();
  const creator = creators.find((c) => normalizeTenDigitPhone(c.phone) === phone10);
  if (!creator) {
    return res.status(404).json({
      ok: false,
      success: false,
      message: 'This mobile number is not registered as a Zuggi Creator. Contact Zuggi Admin to enroll.'
    });
  }
  if (creator.status === 'DISABLED') {
    return res.status(403).json({ ok: false, success: false, message: 'This creator account has been disabled by Admin.' });
  }

  const result = await sendDiotpSms({
    phone: phone10,
    correlationId: (req as any).correlationId
  });

  if (!result.ok) {
    return res.status(result.status).json({
      ok: false,
      success: false,
      code: result.code,
      ...(result.retryAfterSeconds ? { retry_after: result.retryAfterSeconds } : {}),
      message: result.message
    });
  }

  return res.json({
    ok: true,
    success: true,
    request_id: result.request_id,
    expires_at: result.expires_at,
    deliveryMode: result.deliveryMode,
    message: result.message,
    ...(result.previewOtp ? { previewOtp: result.previewOtp } : {})
  });
});

zuggiOpsRouter.post('/creator/verify-otp', async (req, res) => {
  const phone10 = normalizeTenDigitPhone(req.body?.phone);
  const requestId = sanitizeText(req.body?.request_id || '', 160);
  const submittedCode = sanitizeText(req.body?.code ?? req.body?.otp ?? '', 10);

  if (phone10.length !== 10 || !requestId || !/^\d{4,8}$/.test(submittedCode)) {
    return res.status(400).json({
      ok: false,
      success: false,
      verified: false,
      message: 'Enter your 10-digit mobile number and the OTP verification code.'
    });
  }

  const verified = await verifyDiotpSms({
    phone: phone10,
    requestId,
    code: submittedCode,
    correlationId: (req as any).correlationId
  });

  if (!verified.ok || !verified.verified) {
    return res.status(verified.status).json({
      ok: false,
      success: false,
      verified: false,
      code: verified.code,
      message: verified.message
    });
  }

  const creators = await listCreators();
  const creator = creators.find((c) => normalizeTenDigitPhone(c.phone) === phone10);
  if (!creator) {
    return res.status(404).json({ ok: false, success: false, message: 'Creator profile not found.' });
  }
  if (creator.status === 'DISABLED') {
    return res.status(403).json({ ok: false, success: false, message: 'This creator account has been disabled by Admin.' });
  }

  const existingCreatorUser = await findSupabaseUserByPhone(phone10);
  const creatorLoginAt = new Date().toISOString();
  if (!existingCreatorUser) {
    const creatorUserRow = {
      id: creator.userId || `usr_${phone10}`,
      name: creator.fullName || 'Zuggi Creator',
      phone: `+91 ${phone10}`,
      email: `${phone10}@creator.zuggi.in`,
      role: 'creator',
      kyc_status: 'pending',
      kycStatus: 'PENDING',
      city: 'Guwahati',
      state: 'Assam',
      isVerified: true,
      lastLoginAt: creatorLoginAt,
      last_login_at: creatorLoginAt,
      lastSeenAt: creatorLoginAt,
      last_seen_at: creatorLoginAt,
      created_at: creator.createdAt || creatorLoginAt,
      createdAt: creator.createdAt || creatorLoginAt
    };
    const persistCreator = await upsertSupabaseRecords('zuggi_users', [creatorUserRow], { isAdmin: true });
    if (!persistCreator.ok) {
      console.error(
        `[Creator Verify OTP -> Supabase Persist Error] userId=${creatorUserRow.id} error=${persistCreator.error || 'unknown_error'}`
      );
    }
  } else {
    await touchUserActivityInSupabase({
      userId: existingCreatorUser.id,
      phone: phone10,
      updateLogin: true,
      timestamp: creatorLoginAt
    }).catch(() => {});
  }

  const sessionToken = issueUserSessionToken({
    id: existingCreatorUser?.id || creator.userId || creator.id,
    phone: creator.phone,
    role: 'creator'
  });
  setUserSessionCookie(req, res, sessionToken);

  return res.json({
    ok: true,
    success: true,
    verified: true,
    sessionToken,
    creator
  });
});

async function resolveAuthenticatedCreator(req: express.Request): Promise<ZuggiCreatorRecord | null> {
  const session = verifyUserTokenFromReq(req);
  if (!session) return null;
  const creators = await listCreators();
  return (
    creators.find(
      (c) =>
        (c.userId && c.userId === session.userId) ||
        c.id === session.userId ||
        (session.phone10 && normalizeTenDigitPhone(c.phone) === session.phone10)
    ) || null
  );
}

zuggiOpsRouter.get('/creator/dashboard', async (req, res) => {
  const creator = await resolveAuthenticatedCreator(req);
  if (!creator) {
    return res.status(401).json({ success: false, message: 'Creator login required.' });
  }

  const [earnings, settings] = await Promise.all([listCreatorEarnings(creator.id), loadAppSettings()]);

  // Strict privacy: return ONLY settled bookings from zuggi_creator_earnings, never shipper PII
  const todayUtc = new Date().toISOString().slice(0, 10);
  const todayConfirmedEarnings = earnings
    .filter((e) => String(e.settledDate || '').slice(0, 10) === todayUtc)
    .reduce((sum, e) => sum + Number(e.commissionAmount || 0), 0);

  const eligibleRows = earnings.filter((e) => e.payoutStatus === 'ELIGIBLE');
  const nextPayoutDue = eligibleRows.reduce((sum, e) => sum + Number(e.commissionAmount || 0), 0);
  const nextEligibleDate =
    eligibleRows
      .map((e) => e.payoutEligibleDate)
      .filter(Boolean)
      .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())[0] || null;

  const totalPaidToDate = earnings
    .filter((e) => e.payoutStatus === 'PAID')
    .reduce((sum, e) => sum + Number(e.commissionAmount || 0), 0);

  return res.json({
    success: true,
    programActive: settings.referral_program.active,
    commissionRate: settings.referral_program.commission_rate,
    payoutCycleDays: settings.referral_program.payout_cycle_days,
    creator,
    summary: {
      todayConfirmedEarnings,
      nextPayoutDue,
      nextEligibleDate,
      totalPaidToDate
    },
    earnings: earnings.map((e) => ({
      id: e.id,
      settledDate: e.settledDate,
      pickupCity: e.pickupCity,
      deliveryCity: e.deliveryCity,
      loadAmount: e.loadAmount,
      commissionRate: e.commissionRate,
      commissionAmount: e.commissionAmount,
      payoutEligibleDate: e.payoutEligibleDate,
      payoutStatus: e.payoutStatus,
      payoutUtr: e.payoutUtr || null,
      paidAt: e.paidAt || null
    }))
  });
});

zuggiOpsRouter.put('/creator/payout-settings', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const creator = await resolveAuthenticatedCreator(req);
  if (!creator) {
    return res.status(401).json({ success: false, message: 'Creator login required.' });
  }

  const upiId = sanitizeText(req.body?.upiId || '', 100);
  const bankDetails = req.body?.bankDetails && typeof req.body.bankDetails === 'object'
    ? {
        accountHolderName: sanitizeText(req.body.bankDetails.accountHolderName || '', 100),
        bankName: sanitizeText(req.body.bankDetails.bankName || '', 80),
        accountNumber: sanitizeText(req.body.bankDetails.accountNumber || '', 30),
        ifscCode: sanitizeText(req.body.bankDetails.ifscCode || '', 16).toUpperCase()
      }
    : creator.bankDetails;

  const updated = await saveCreator({
    ...creator,
    upiId: upiId || undefined,
    bankDetails,
    updatedAt: new Date().toISOString()
  });

  return res.json({
    success: true,
    creator: updated,
    message: 'Payout settings saved.'
  });
});

// ============================================================================
// 13. ADMIN STAFF AUTHENTICATION (PIN + DiOTP) & RBAC LIFECYCLE MANAGEMENT
// ============================================================================

const STAFF_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const ADMIN_COOKIE_NAME = 'zuggi_admin_session';

interface StaffSessionRecord {
  staffId: string;
  phone10: string;
  issuedAt: number;
  expiresAt: number;
}

const staffAdminSessions = new Map<string, StaffSessionRecord>();
const staffLoginAttempts = new Map<string, { count: number; lockedUntil: number }>();
const memoryAdminUsers = new Map<string, Record<string, any>>();

function hashStaffPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyStaffPinHash(pin: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  try {
    const derived = crypto.scryptSync(pin, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function extractAdminCandidateTokens(req: express.Request): string[] {
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const custom = String(req.headers['x-zuggi-admin-token'] || '').trim();
  const cookieHeader = String(req.headers.cookie || '');
  let cookieToken = '';
  if (cookieHeader) {
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx <= 0) continue;
      const k = part.slice(0, idx).trim();
      if (k === ADMIN_COOKIE_NAME) {
        try {
          cookieToken = decodeURIComponent(part.slice(idx + 1).trim());
        } catch {
          cookieToken = part.slice(idx + 1).trim();
        }
        break;
      }
    }
  }
  return [custom, bearer, cookieToken].filter(Boolean);
}

const SUPER_ADMIN_CANONICAL_NAME = 'Gunjan Pandit';
const SUPER_ADMIN_CANONICAL_PHONE = '+91 9678944132';
const SUPER_ADMIN_CANONICAL_PHONE_10 = '9678944132';

function getCanonicalSuperAdminEmail(): string {
  return (process.env.SUPER_ADMIN_EMAIL || 'baruahg39@gmail.com').trim().toLowerCase();
}

function isPrimarySuperAdminRecord(user: any): boolean {
  if (!user) return false;
  const ownerEmail = getCanonicalSuperAdminEmail();
  const id = String(user.id || '').trim().toLowerCase();
  const email = String(user.email || '').trim().toLowerCase();
  const phone10 = normalizeTenDigitPhone(user.phone);
  return (
    id === 'owner_baruahg39' ||
    id.includes('owner') ||
    (email && email === ownerEmail) ||
    phone10 === SUPER_ADMIN_CANONICAL_PHONE_10
  );
}

function normalizePrimarySuperAdminRecord(raw: any): Record<string, any> {
  const ownerEmail = getCanonicalSuperAdminEmail();
  const preservedId = String(raw?.id || 'owner_baruahg39').trim() || 'owner_baruahg39';
  return {
    ...(raw && typeof raw === 'object' ? raw : {}),
    id: preservedId,
    name: SUPER_ADMIN_CANONICAL_NAME,
    phone: SUPER_ADMIN_CANONICAL_PHONE,
    email: ownerEmail,
    role: 'super_admin',
    designation: 'Super Admin',
    businessName: raw?.businessName || 'Zuggi Technologies India',
    city: raw?.city || 'Guwahati',
    state: raw?.state || 'Assam',
    isVerified: true,
    isBlocked: false,
    is_blocked: false,
    createdAt: raw?.createdAt || raw?.created_at || '2026-01-01T00:00:00Z',
    created_at: raw?.created_at || raw?.createdAt || '2026-01-01T00:00:00Z'
  };
}

async function resolvePrimarySuperAdminRecord(): Promise<Record<string, any>> {
  // Always look up existing row by normalized phone FIRST to preserve its original primary key `id`
  const dbOwner =
    (await findSupabaseUserByPhone(SUPER_ADMIN_CANONICAL_PHONE_10)) ||
    (await findSupabaseUserById('owner_baruahg39'));
  const memOwner =
    (dbOwner?.id ? memoryAdminUsers.get(String(dbOwner.id)) : null) ||
    memoryAdminUsers.get('owner_baruahg39') ||
    null;
  const merged =
    dbOwner || memOwner
      ? {
          ...(memOwner || {}),
          ...(dbOwner || {}),
          id: dbOwner?.id || memOwner?.id || 'owner_baruahg39'
        }
      : null;
  const normalized = normalizePrimarySuperAdminRecord(merged);
  const rawDbName = String(dbOwner?.name || '').trim();
  const rawDbPhone10 = normalizeTenDigitPhone(dbOwner?.phone);
  const needsHeal =
    !dbOwner ||
    rawDbName !== SUPER_ADMIN_CANONICAL_NAME ||
    rawDbPhone10 !== SUPER_ADMIN_CANONICAL_PHONE_10 ||
    String(dbOwner?.role || '').trim().toLowerCase() !== 'super_admin';
  memoryAdminUsers.set(normalized.id, normalized);
  if (needsHeal) {
    void upsertSupabaseRecords('zuggi_users', [normalized], { isAdmin: true }).catch(() => {});
  }
  return normalized;
}

function sanitizeAdminPermissions(raw: unknown): Record<string, { view: boolean; edit: boolean }> {
  const allowedKeys = [
    'dashboard',
    'customers',
    'partners',
    'finance',
    'influencer',
    'supports',
    'reports',
    'staff_roles'
  ];
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, any>) : {};
  const result: Record<string, { view: boolean; edit: boolean }> = {};
  for (const key of allowedKeys) {
    const entry = src[key];
    const edit = Boolean(entry && typeof entry === 'object' ? entry.edit : false);
    const view = Boolean(edit || (entry && typeof entry === 'object' ? entry.view : false));
    result[key] = { view, edit };
  }
  return result;
}

export function sanitizeStaffUserForClient(user: any) {
  if (!user || typeof user !== 'object') return null;
  const effective = isPrimarySuperAdminRecord(user) ? normalizePrimarySuperAdminRecord(user) : user;
  const createdIso = String(effective.createdAt || effective.created_at || new Date().toISOString());
  const isBlocked = Boolean(effective.isBlocked ?? effective.is_blocked ?? false);
  return {
    id: String(effective.id || ''),
    name: String(effective.name || ''),
    phone: String(effective.phone || ''),
    email: String(effective.email || ''),
    role: String(effective.role || 'shipper'),
    designation: effective.designation ?? null,
    permissions:
      effective.permissions && typeof effective.permissions === 'object' ? effective.permissions : undefined,
    city: String(effective.city || 'Guwahati'),
    state: String(effective.state || 'Assam'),
    isVerified: Boolean(effective.isVerified ?? true),
    isBlocked,
    is_blocked: isBlocked,
    blockedReason: effective.blockedReason ?? effective.blocked_reason ?? undefined,
    hasPasscode: Boolean(effective.passcodeHash || effective.hasPasscode),
    passcodeUpdatedAt: effective.passcodeUpdatedAt || undefined,
    lastLoginAt: effective.lastLoginAt || effective.last_login_at || undefined,
    last_login_at: effective.last_login_at || effective.lastLoginAt || undefined,
    lastSeenAt: effective.lastSeenAt || effective.last_seen_at || undefined,
    last_seen_at: effective.last_seen_at || effective.lastSeenAt || undefined,
    createdAt: createdIso,
    created_at: createdIso
  };
}

async function listAllAdminStaffRecords(): Promise<Record<string, any>[]> {
  const byId = new Map<string, Record<string, any>>();
  const rows = await listSupabaseTableData('zuggi_users', 1000);
  for (const r of rows) {
    if (!r || !r.id) continue;
    if (isAdminRole(r.role)) {
      const rec = isPrimarySuperAdminRecord(r) ? normalizePrimarySuperAdminRecord(r) : r;
      byId.set(String(rec.id), rec);
    }
  }
  for (const [id, mem] of memoryAdminUsers.entries()) {
    if (isAdminRole(mem.role)) {
      const merged = { ...(byId.get(id) || {}), ...mem };
      const rec = isPrimarySuperAdminRecord(merged) ? normalizePrimarySuperAdminRecord(merged) : merged;
      byId.set(String(rec.id), rec);
    } else {
      byId.delete(id);
    }
  }
  const canonicalOwner = await resolvePrimarySuperAdminRecord();
  // Remove any stale duplicate owner entry before inserting canonicalOwner under its preserved primary key `id`
  for (const [key, val] of byId.entries()) {
    if (key !== canonicalOwner.id && isPrimarySuperAdminRecord(val)) {
      byId.delete(key);
    }
  }
  byId.set(String(canonicalOwner.id), canonicalOwner);
  return Array.from(byId.values()).sort((a, b) => {
    const aOwner = isPrimarySuperAdminRecord(a) ? 0 : 1;
    const bOwner = isPrimarySuperAdminRecord(b) ? 0 : 1;
    if (aOwner !== bOwner) return aOwner - bOwner;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

async function findAdminUserByIdOrPhone(id?: string, phone10?: string): Promise<Record<string, any> | null> {
  if (id === 'owner_baruahg39' || phone10 === SUPER_ADMIN_CANONICAL_PHONE_10) {
    return await resolvePrimarySuperAdminRecord();
  }
  if (id && memoryAdminUsers.has(id)) {
    return memoryAdminUsers.get(id) || null;
  }
  if (phone10) {
    for (const mem of memoryAdminUsers.values()) {
      if (normalizeTenDigitPhone(mem.phone) === phone10) {
        return mem;
      }
    }
  }
  if (id) {
    const dbById = await findSupabaseUserById(id);
    if (dbById) return dbById;
  }
  if (phone10) {
    const dbByPhone = await findSupabaseUserByPhone(phone10);
    if (dbByPhone) return dbByPhone;
  }
  const allRows = await listSupabaseTableData('zuggi_users', 1000);
  for (const r of allRows) {
    if (id && String(r.id) === id) return r;
    if (phone10 && normalizeTenDigitPhone(r.phone) === phone10 && isAdminRole(r.role)) {
      return r;
    }
  }
  if (phone10) {
    for (const r of allRows) {
      if (normalizeTenDigitPhone(r.phone) === phone10) return r;
    }
  }
  return null;
}

export function revokeAdminStaffSessionsByUserId(staffId: string): void {
  for (const [token, sess] of staffAdminSessions.entries()) {
    if (sess.staffId === staffId) {
      staffAdminSessions.delete(token);
      adminSessionTokens.delete(token);
    }
  }
}

export function revokeAdminStaffTokenFromReq(req: express.Request): boolean {
  const candidates = extractAdminCandidateTokens(req);
  let revoked = false;
  for (const token of candidates) {
    if (staffAdminSessions.has(token)) {
      staffAdminSessions.delete(token);
      adminSessionTokens.delete(token);
      revoked = true;
    }
  }
  return revoked;
}

function issueAdminStaffSessionToken(staffUser: Record<string, any>): string {
  const token = `stf_${crypto.randomBytes(32).toString('hex')}`;
  const now = Date.now();
  adminSessionTokens.add(token);
  staffAdminSessions.set(token, {
    staffId: String(staffUser.id),
    phone10: normalizeTenDigitPhone(staffUser.phone),
    issuedAt: now,
    expiresAt: now + STAFF_SESSION_TTL_MS
  });
  return token;
}

/**
 * Resolves whether the incoming request is authenticated as an individual Admin Staff member.
 * Returns:
 * - `{ isStaffToken: false }` when the token is NOT a staff token (e.g. Master Super Admin JWT or anonymous).
 * - `{ isStaffToken: true, valid: true, token, user }` when active and unblocked `role === 'admin'`.
 * - `{ isStaffToken: true, valid: false, reason }` when expired, suspended, or admin role was revoked.
 */
export async function resolveAdminStaffFromReq(req: express.Request): Promise<
  | { isStaffToken: false }
  | { isStaffToken: true; valid: true; token: string; user: Record<string, any> }
  | { isStaffToken: true; valid: false; reason: string }
> {
  const candidates = extractAdminCandidateTokens(req);
  for (const token of candidates) {
    const sess = staffAdminSessions.get(token);
    if (!sess) continue;
    if (sess.expiresAt <= Date.now()) {
      staffAdminSessions.delete(token);
      adminSessionTokens.delete(token);
      return { isStaffToken: true, valid: false, reason: 'Admin staff session expired. Please sign in again.' };
    }
    const latestUser = await findAdminUserByIdOrPhone(sess.staffId, sess.phone10);
    if (!latestUser || !isAdminRole(latestUser.role)) {
      staffAdminSessions.delete(token);
      adminSessionTokens.delete(token);
      return { isStaffToken: true, valid: false, reason: 'Admin access has been revoked for this account.' };
    }
    if (Boolean(latestUser.isBlocked ?? latestUser.is_blocked)) {
      staffAdminSessions.delete(token);
      adminSessionTokens.delete(token);
      return {
        isStaffToken: true,
        valid: false,
        reason: 'Your staff account has been temporarily suspended by Super Admin.'
      };
    }
    return { isStaffToken: true, valid: true, token, user: latestUser };
  }
  return { isStaffToken: false };
}

async function requireStaffManagerAccess(
  req: express.Request,
  res: express.Response,
  needEdit: boolean
): Promise<{ ok: boolean; isMasterOwner: boolean; actorUser?: Record<string, any> }> {
  if (!requireAdmin(req, res)) {
    return { ok: false, isMasterOwner: false };
  }
  const staffState = await resolveAdminStaffFromReq(req);
  if (staffState.isStaffToken) {
    if (!staffState.valid) {
      clearSessionCookies(req, res);
      res.status(403).json({ success: false, message: staffState.reason });
      return { ok: false, isMasterOwner: false };
    }
    const staffUser = staffState.user;
    const isMasterOwner = isPrimarySuperAdminRecord(staffUser);
    if (!isMasterOwner) {
      res.status(403).json({
        success: false,
        message: 'Forbidden: Staff & Roles management is strictly restricted to Super Admin (Gunjan Pandit).'
      });
      return { ok: false, isMasterOwner: false };
    }
    return { ok: true, isMasterOwner: true, actorUser: staffUser };
  }
  // Master Super Admin token
  return { ok: true, isMasterOwner: true };
}

// 13A. Staff Member Login with Mobile Number + 4-6 Digit Staff PIN
zuggiOpsRouter.post('/auth/admin-staff-login', loginRateLimiter, async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const phone10 = normalizeTenDigitPhone(req.body?.phone);
  const pin = String(req.body?.pin || '').replace(/\D/g, '');
  const clientIp = String(req.ip || req.headers['x-forwarded-for'] || 'local').split(',')[0].trim();
  const attemptKey = `${clientIp}:${phone10 || 'unknown'}`;

  const attempt = staffLoginAttempts.get(attemptKey);
  if (attempt && attempt.lockedUntil > Date.now()) {
    return res.status(429).json({
      success: false,
      message: 'Too many failed staff login attempts. Please wait 10 minutes before trying again.'
    });
  }

  const recordFail = () => {
    const prev = staffLoginAttempts.get(attemptKey) || { count: 0, lockedUntil: 0 };
    const next = prev.count + 1;
    staffLoginAttempts.set(attemptKey, {
      count: next,
      lockedUntil: next >= 5 ? Date.now() + 10 * 60 * 1000 : 0
    });
  };

  if (phone10.length !== 10 || !/^\d{4,6}$/.test(pin)) {
    recordFail();
    return res.status(400).json({
      success: false,
      message: 'Enter a valid 10-digit registered mobile number and 4–6 digit Staff PIN.'
    });
  }

  const staffRecord = await findAdminUserByIdOrPhone(undefined, phone10);
  if (!staffRecord || !isAdminRole(staffRecord.role)) {
    recordFail();
    return res.status(401).json({
      success: false,
      message: 'Invalid mobile number or Staff PIN. Contact Super Admin if you need access.'
    });
  }

  if (Boolean(staffRecord.isBlocked ?? staffRecord.is_blocked)) {
    return res.status(403).json({
      success: false,
      message: 'Your staff admin account is currently suspended. Contact Super Admin to reactivate.'
    });
  }

  if (!staffRecord.passcodeHash || !verifyStaffPinHash(pin, String(staffRecord.passcodeHash))) {
    recordFail();
    return res.status(401).json({
      success: false,
      message: 'Invalid mobile number or Staff PIN. Ask Super Admin to reset your PIN if forgotten.'
    });
  }

  staffLoginAttempts.delete(attemptKey);
  const staffLoginAt = new Date().toISOString();
  await touchUserActivityInSupabase({
    userId: staffRecord.id,
    phone: staffRecord.phone || phone10,
    updateLogin: true,
    timestamp: staffLoginAt
  }).catch(() => {});
  const updatedStaffRecord: Record<string, any> = {
    ...staffRecord,
    lastLoginAt: staffLoginAt,
    last_login_at: staffLoginAt,
    lastSeenAt: staffLoginAt,
    last_seen_at: staffLoginAt
  };
  const token = issueAdminStaffSessionToken(updatedStaffRecord);
  setAdminSessionCookie(req, res, token);

  return res.json({
    success: true,
    token,
    user: sanitizeStaffUserForClient(updatedStaffRecord),
    message: `Signed in as ${updatedStaffRecord.name || 'Admin Staff'} (${updatedStaffRecord.designation || 'Admin'}).`
  });
});

// 13B. Staff Member Login via DiOTP SMS OTP (Send)
zuggiOpsRouter.post('/auth/admin-staff-send-otp', authActionRateLimiter, async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const phone10 = normalizeTenDigitPhone(req.body?.phone);
  if (phone10.length !== 10) {
    return res.status(400).json({ success: false, message: 'Enter a valid 10-digit mobile number.' });
  }

  const staffRecord = await findAdminUserByIdOrPhone(undefined, phone10);
  if (!staffRecord || !isAdminRole(staffRecord.role)) {
    return res.status(403).json({
      success: false,
      message: 'No active admin staff account found for this mobile number.'
    });
  }
  if (Boolean(staffRecord.isBlocked ?? staffRecord.is_blocked)) {
    return res.status(403).json({
      success: false,
      message: 'This staff account is currently suspended. Contact Super Admin.'
    });
  }

  const otpRes = await sendDiotpSms({
    phone: phone10,
    correlationId: (req as any).correlationId
  });
  if (!otpRes.ok) {
    return res.status(otpRes.status || 400).json({
      success: false,
      ...(otpRes.retryAfterSeconds ? { retry_after: otpRes.retryAfterSeconds } : {}),
      message: otpRes.message || 'Unable to send SMS OTP right now. Use your Staff PIN instead.'
    });
  }

  return res.json({
    success: true,
    request_id: otpRes.request_id,
    expires_at: otpRes.expires_at,
    smsGatewayConfigured: isDiotpConfigured(),
    ...(otpRes.previewOtp ? { previewOtp: otpRes.previewOtp } : {}),
    message: otpRes.message || 'Verification OTP sent to your registered mobile number.'
  });
});

// 13C. Staff Member Login via DiOTP SMS OTP (Verify)
zuggiOpsRouter.post('/auth/admin-staff-verify-otp', loginRateLimiter, async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const phone10 = normalizeTenDigitPhone(req.body?.phone);
  const requestId = sanitizeText(req.body?.request_id || '', 120);
  const code = String(req.body?.otp || req.body?.code || '').replace(/\D/g, '');

  if (phone10.length !== 10 || !requestId || code.length < 4) {
    return res.status(400).json({
      success: false,
      message: 'Enter your 10-digit mobile number and the 6-digit SMS OTP.'
    });
  }

  const staffRecord = await findAdminUserByIdOrPhone(undefined, phone10);
  if (!staffRecord || !isAdminRole(staffRecord.role)) {
    return res.status(403).json({
      success: false,
      message: 'No active admin staff account found for this mobile number.'
    });
  }
  if (Boolean(staffRecord.isBlocked ?? staffRecord.is_blocked)) {
    return res.status(403).json({
      success: false,
      message: 'This staff account is currently suspended.'
    });
  }

  const verifyRes = await verifyDiotpSms({
    phone: phone10,
    requestId,
    code,
    correlationId: (req as any).correlationId
  });
  if (!verifyRes.ok || !verifyRes.verified) {
    return res.status(verifyRes.status || 401).json({
      success: false,
      message: verifyRes.message || 'Invalid or expired SMS OTP.'
    });
  }

  const staffOtpLoginAt = new Date().toISOString();
  await touchUserActivityInSupabase({
    userId: staffRecord.id,
    phone: staffRecord.phone || phone10,
    updateLogin: true,
    timestamp: staffOtpLoginAt
  }).catch(() => {});
  const updatedStaffRecord: Record<string, any> = {
    ...staffRecord,
    lastLoginAt: staffOtpLoginAt,
    last_login_at: staffOtpLoginAt,
    lastSeenAt: staffOtpLoginAt,
    last_seen_at: staffOtpLoginAt
  };
  const token = issueAdminStaffSessionToken(updatedStaffRecord);
  setAdminSessionCookie(req, res, token);

  return res.json({
    success: true,
    token,
    user: sanitizeStaffUserForClient(updatedStaffRecord),
    message: `Signed in as ${updatedStaffRecord.name || 'Admin Staff'} (${updatedStaffRecord.designation || 'Admin'}).`
  });
});

// 13D. List Admin Staff Directory (includes designation, permissions, isBlocked, hasPasscode — strips hashes)
zuggiOpsRouter.get('/ops/admin/staff', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const staffState = await resolveAdminStaffFromReq(req);
  if (staffState.isStaffToken && !staffState.valid) {
    clearSessionCookies(req, res);
    return res.status(403).json({ success: false, message: staffState.reason });
  }
  const staffRecords = await listAllAdminStaffRecords();
  return res.json({
    success: true,
    staff: staffRecords.map(sanitizeStaffUserForClient).filter(Boolean),
    diotpEnabled: isDiotpConfigured()
  });
});

// 13E. Create Admin Staff Member (Name, 10-Digit Phone, Designation, 4-6 Digit PIN, Permissions)
zuggiOpsRouter.post('/ops/admin/staff', async (req, res) => {
  const access = await requireStaffManagerAccess(req, res, true);
  if (!access.ok) return;

  const name = sanitizeText(req.body?.name, 100);
  const phone10 = normalizeTenDigitPhone(req.body?.phone);
  const email = sanitizeText(req.body?.email || '', 120);
  const designation = sanitizeText(req.body?.designation || 'Operations & Dispatch', 80);
  const pin = String(req.body?.pin || '').replace(/\D/g, '');
  const permissions = sanitizeAdminPermissions(req.body?.permissions);

  if (!name || phone10.length !== 10) {
    return res.status(400).json({
      success: false,
      message: 'Staff Full Name and a valid 10-digit mobile number are required.'
    });
  }
  if (!/^\d{4,6}$/.test(pin)) {
    return res.status(400).json({
      success: false,
      message: 'A 4 to 6-digit numeric Login PIN is required for new staff accounts.'
    });
  }

  const existing = await findAdminUserByIdOrPhone(undefined, phone10);
  if (existing && isPrimarySuperAdminRecord(existing) && !access.isMasterOwner) {
    return res.status(403).json({
      success: false,
      message: 'Only the primary Platform Owner can modify the Super Admin account.'
    });
  }

  const nowIso = new Date().toISOString();
  const isSuperAdminPhone = phone10 === SUPER_ADMIN_CANONICAL_PHONE_10;
  const staffId = existing?.id || (isSuperAdminPhone ? 'owner_baruahg39' : `staff_${phone10}`);
  const staffRecord: Record<string, any> = {
    ...(existing || {}),
    id: staffId,
    name: isSuperAdminPhone ? SUPER_ADMIN_CANONICAL_NAME : name,
    phone: `+91 ${phone10}`,
    email: email || existing?.email || `${phone10}@zuggi.in`,
    role: isSuperAdminPhone ? 'super_admin' : 'admin',
    designation: isSuperAdminPhone ? 'Super Admin' : designation,
    permissions,
    passcodeHash: hashStaffPin(pin),
    hasPasscode: true,
    passcodeUpdatedAt: nowIso,
    isBlocked: false,
    is_blocked: false,
    blockedReason: undefined,
    isVerified: true,
    kycStatus: 'APPROVED',
    kyc_status: 'approved',
    city: existing?.city || 'Guwahati',
    state: existing?.state || 'Assam',
    createdAt: existing?.createdAt || nowIso,
    created_at: existing?.created_at || nowIso
  };

  memoryAdminUsers.set(staffId, staffRecord);
  const syncRes = await upsertSupabaseRecords('zuggi_users', [staffRecord], { isAdmin: true });
  if (!syncRes.ok && getSupabaseClient()) {
    return res.status(500).json({
      success: false,
      message: syncRes.error || 'Failed to persist staff record to zuggi_users.'
    });
  }

  return res.status(201).json({
    success: true,
    staff: sanitizeStaffUserForClient(staffRecord),
    message: `Staff account created for ${name} (${designation}).`
  });
});

// 13F. Update Staff Permissions, Reset PIN, or Suspend / Activate Toggle
zuggiOpsRouter.patch('/ops/admin/staff/:id', async (req, res) => {
  const access = await requireStaffManagerAccess(req, res, true);
  if (!access.ok) return;

  const targetId = sanitizeText(req.params.id, 80);
  if (!targetId) {
    return res.status(400).json({ success: false, message: 'Staff ID is required.' });
  }

  const existing = await findAdminUserByIdOrPhone(targetId);
  if (!existing) {
    return res.status(404).json({ success: false, message: 'Staff record not found in zuggi_users.' });
  }

  const targetIsOwner = isPrimarySuperAdminRecord(existing);
  if (targetIsOwner && req.body?.isBlocked === true) {
    return res.status(403).json({
      success: false,
      message: 'The primary Super Admin owner account cannot be suspended.'
    });
  }
  if (targetIsOwner && !access.isMasterOwner) {
    return res.status(403).json({
      success: false,
      message: 'Only the primary Platform Owner can modify the Super Admin account.'
    });
  }

  const nowIso = new Date().toISOString();
  const updated: Record<string, any> = { ...existing, id: targetId };

  if (typeof req.body?.name === 'string' && req.body.name.trim()) {
    updated.name = sanitizeText(req.body.name, 100);
  }
  if (typeof req.body?.phone === 'string' && req.body.phone.trim()) {
    const p10 = normalizeTenDigitPhone(req.body.phone);
    if (p10.length !== 10) {
      return res.status(400).json({ success: false, message: 'Mobile number must be 10 digits.' });
    }
    const existingPhoneOwner = await findSupabaseUserByPhone(p10);
    if (existingPhoneOwner && String(existingPhoneOwner.id) !== String(existing.id)) {
      return res.status(409).json({
        success: false,
        message: 'This mobile number is already assigned to another user account.'
      });
    }
    updated.phone = `+91 ${p10}`;
  }
  if (typeof req.body?.email === 'string') {
    updated.email = sanitizeText(req.body.email, 120) || existing.email || '';
  }
  if (typeof req.body?.designation === 'string' && req.body.designation.trim()) {
    updated.designation = sanitizeText(req.body.designation, 80);
  }
  if (req.body?.permissions && typeof req.body.permissions === 'object') {
    updated.permissions = sanitizeAdminPermissions(req.body.permissions);
  }
  if (typeof req.body?.pin === 'string' && req.body.pin.trim().length > 0) {
    const cleanPin = req.body.pin.replace(/\D/g, '');
    if (!/^\d{4,6}$/.test(cleanPin)) {
      return res.status(400).json({
        success: false,
        message: 'Staff PIN must be 4 to 6 numeric digits.'
      });
    }
    updated.passcodeHash = hashStaffPin(cleanPin);
    updated.hasPasscode = true;
    updated.passcodeUpdatedAt = nowIso;
  }
  if (typeof req.body?.isBlocked === 'boolean') {
    updated.isBlocked = req.body.isBlocked;
    updated.is_blocked = req.body.isBlocked;
    updated.blockedReason = req.body.isBlocked
      ? sanitizeText(req.body?.blockedReason || 'Suspended by Super Admin', 160)
      : undefined;
    if (req.body.isBlocked) {
      revokeAdminStaffSessionsByUserId(targetId);
      revokeUserSessions(targetId, normalizeTenDigitPhone(updated.phone));
    }
  }

  const isSuperAdminTarget = targetIsOwner || normalizeTenDigitPhone(updated.phone) === SUPER_ADMIN_CANONICAL_PHONE_10;
  updated.id = String(existing.id || targetId);
  updated.role = isSuperAdminTarget ? 'super_admin' : 'admin';
  if (isSuperAdminTarget) {
    updated.name = SUPER_ADMIN_CANONICAL_NAME;
    updated.phone = SUPER_ADMIN_CANONICAL_PHONE;
    updated.designation = 'Super Admin';
  }
  memoryAdminUsers.set(updated.id, updated);
  const syncRes = await upsertSupabaseRecords('zuggi_users', [updated], { isAdmin: true });
  if (!syncRes.ok && getSupabaseClient()) {
    return res.status(500).json({
      success: false,
      message: syncRes.error || 'Failed to update staff account in zuggi_users.'
    });
  }

  return res.json({
    success: true,
    staff: sanitizeStaffUserForClient(updated),
    message:
      typeof req.body?.isBlocked === 'boolean'
        ? req.body.isBlocked
          ? `${updated.name || 'Staff member'} has been suspended.`
          : `${updated.name || 'Staff member'} has been reactivated.`
        : `Updated access & credentials for ${updated.name || targetId}.`
  });
});

// 13G. Permanently Remove / Revoke Admin Access (demotes to role='shipper', designation=null, permissions={})
zuggiOpsRouter.delete('/ops/admin/staff/:id', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const access = await requireStaffManagerAccess(req, res, true);
  if (!access.ok) return;

  const targetId = sanitizeText(req.params.id, 80);
  if (!targetId) {
    return res.status(400).json({ success: false, message: 'Staff ID is required.' });
  }

  const existing = await findAdminUserByIdOrPhone(targetId);
  if (!existing) {
    return res.status(404).json({ success: false, message: 'Staff record not found.' });
  }

  if (isPrimarySuperAdminRecord(existing)) {
    return res.status(403).json({
      success: false,
      message: 'The primary Super Admin owner account cannot be removed.'
    });
  }

  const revokedRecord: Record<string, any> = {
    ...existing,
    id: targetId,
    role: 'shipper',
    designation: null,
    permissions: {},
    passcodeHash: null,
    hasPasscode: false,
    isBlocked: false,
    is_blocked: false
  };

  revokeAdminStaffSessionsByUserId(targetId);
  revokeUserSessions(targetId, normalizeTenDigitPhone(existing.phone));
  memoryAdminUsers.set(targetId, revokedRecord);

  const syncRes = await upsertSupabaseRecords('zuggi_users', [revokedRecord], { isAdmin: true });
  if (!syncRes.ok && getSupabaseClient()) {
    return res.status(500).json({
      success: false,
      message: syncRes.error || 'Failed to revoke admin privileges in zuggi_users.'
    });
  }

  return res.json({
    success: true,
    revokedId: targetId,
    message: `Admin privileges permanently revoked for ${existing.name || targetId}.`
  });
});

// ============================================================================
// 14. SINGLE-SOURCE-OF-TRUTH IDEMPOTENT LOAD CREATION (POST /api/loads)
// ============================================================================

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOAD_IDEMPOTENCY_TTL_MS = 15 * 60 * 1000;

interface IdempotentLoadOutcome {
  status: number;
  body: Record<string, any>;
}

const inFlightLoadCreations = new Map<string, Promise<IdempotentLoadOutcome>>();
const completedLoadCreations = new Map<string, { load: Record<string, any>; createdAtMs: number }>();
const memoryPublicLoads = new Map<string, Record<string, any>>();

function generateTrackingCode(): string {
  const num = crypto.randomInt(1000, 9999);
  return `ZUG-LD-${num}`;
}

async function generateUniqueTrackingCode(): Promise<string> {
  const existingCodes = new Set<string>();
  for (const load of memoryPublicLoads.values()) {
    if (load?.trackingCode) existingCodes.add(String(load.trackingCode).toUpperCase());
  }
  if (getSupabaseClient()) {
    try {
      const rows = await listSupabaseTableData('zuggi_loads', 500);
      for (const r of rows) {
        if (r?.trackingCode) existingCodes.add(String(r.trackingCode).toUpperCase());
      }
    } catch {
      // Fallback to random suffix
    }
  }
  for (let i = 0; i < 15; i += 1) {
    const candidate = generateTrackingCode();
    if (!existingCodes.has(candidate)) return candidate;
  }
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `ZUG-LD-${suffix}`;
}

function isSafeImagePreviewUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function toCanonicalLoadUuid(seed: string): string {
  const trimmed = seed.trim();
  if (UUID_REGEX.test(trimmed)) return trimmed.toLowerCase();
  const hex = crypto.createHash('sha256').update(`zuggi:load:idempotency:${trimmed}`).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    `${((parseInt(hex.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, '0')}${hex.slice(18, 20)}`,
    hex.slice(20, 32)
  ].join('-');
}

function pruneCompletedLoadCache(): void {
  const now = Date.now();
  for (const [k, v] of completedLoadCreations.entries()) {
    if (now - v.createdAtMs > LOAD_IDEMPOTENCY_TTL_MS) {
      completedLoadCreations.delete(k);
    }
  }
  if (completedLoadCreations.size > 500) {
    const oldestKey = completedLoadCreations.keys().next().value;
    if (oldestKey) completedLoadCreations.delete(oldestKey);
  }
}

zuggiOpsRouter.post('/loads', authActionRateLimiter, async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ ok: false, success: false, message: 'Cross-site request blocked.' });
  }

  const rawBody = req.body && typeof req.body === 'object' ? req.body : {};
  const payload =
    rawBody.load && typeof rawBody.load === 'object'
      ? rawBody.load
      : rawBody.record && typeof rawBody.record === 'object'
      ? rawBody.record
      : rawBody;

  const rawIdempotencyKey = sanitizeText(
    req.headers['x-idempotency-key'] ||
      rawBody.idempotency_key ||
      rawBody.idempotencyKey ||
      payload.idempotency_key ||
      payload.idempotencyKey ||
      payload.id ||
      '',
    120
  );

  if (!rawIdempotencyKey || rawIdempotencyKey.length < 8) {
    return res.status(400).json({
      ok: false,
      success: false,
      message: 'A valid idempotency_key (or UUID load id) is required to prevent duplicate loads.'
    });
  }

  const canonicalId = toCanonicalLoadUuid(
    UUID_REGEX.test(String(payload.id || '').trim()) ? String(payload.id).trim() : rawIdempotencyKey
  );
  const lockKey = `${canonicalId}:${rawIdempotencyKey}`;

  const activeFlight = inFlightLoadCreations.get(canonicalId);
  if (activeFlight) {
    const outcome = await activeFlight;
    return res.status(outcome.status).json({
      ...outcome.body,
      deduplicated: true
    });
  }

  pruneCompletedLoadCache();
  const cachedCompleted = completedLoadCreations.get(lockKey);
  if (cachedCompleted) {
    return res.status(200).json({
      ok: true,
      success: true,
      deduplicated: true,
      load: cachedCompleted.load,
      trackingCode: cachedCompleted.load.trackingCode,
      message: 'Load already created for this submission.'
    });
  }

  const isAdmin = verifyAdminTokenFromReq(req);
  const callerSession = !isAdmin ? verifyUserTokenFromReq(req) : null;

  if (isAdmin) {
    const staffState = await resolveAdminStaffFromReq(req);
    if (staffState.isStaffToken) {
      if (!staffState.valid) {
        clearSessionCookies(req, res);
        return res.status(403).json({ ok: false, success: false, message: staffState.reason });
      }
      const actor = staffState.user;
      const isSuper =
        isPrimarySuperAdminRecord(actor) ||
        String(actor.designation || '').trim().toLowerCase() === 'super admin';
      if (!isSuper && !Boolean(actor.permissions?.dashboard?.edit)) {
        return res.status(403).json({
          ok: false,
          success: false,
          message: 'Forbidden: Your role does not have edit permission to post loads.'
        });
      }
    }
  }

  const pickupCity = sanitizeText(payload?.pickup?.city || payload?.pickupCity || '', 120);
  const deliveryCity = sanitizeText(payload?.delivery?.city || payload?.deliveryCity || '', 120);
  const weightKg = Number(payload?.weightKg ?? 0);
  const goodsDescription = sanitizeText(payload?.goodsDescription || '', 300);

  if (!pickupCity || !deliveryCity) {
    return res.status(400).json({
      ok: false,
      success: false,
      message: 'Both pickup city and delivery city are required.'
    });
  }
  if (!Number.isFinite(weightKg) || weightKg <= 0 || weightKg > 200000) {
    return res.status(400).json({
      ok: false,
      success: false,
      message: 'Cargo weight must be between 1 kg and 200,000 kg.'
    });
  }
  if (!goodsDescription) {
    return res.status(400).json({
      ok: false,
      success: false,
      message: 'Cargo goods description is required.'
    });
  }

  const executionPromise: Promise<IdempotentLoadOutcome> = (async () => {
    const existingRow = await findSupabaseLoadById(canonicalId);
    if (existingRow?.data) {
      const existingData = existingRow.data;
      const existingIdempKey = String(existingData.idempotencyKey || '');
      const isOwner = Boolean(
        callerSession?.userId && String(existingData.customerId || '') === callerSession.userId
      );
      const createdMs = existingData.createdAt ? new Date(existingData.createdAt).getTime() : 0;
      const isFreshSameKey =
        Boolean(existingIdempKey) &&
        existingIdempKey === rawIdempotencyKey &&
        Number.isFinite(createdMs) &&
        Date.now() - createdMs <= LOAD_IDEMPOTENCY_TTL_MS;

      if (isAdmin || isOwner || isFreshSameKey) {
        completedLoadCreations.set(lockKey, { load: existingData, createdAtMs: Date.now() });
        memoryPublicLoads.set(canonicalId, existingData);
        return {
          status: 200,
          body: {
            ok: true,
            success: true,
            deduplicated: true,
            load: existingData,
            trackingCode: existingData.trackingCode,
            message: 'Load already persisted in database.'
          }
        };
      }

      return {
        status: 409,
        body: {
          ok: false,
          success: false,
          message: 'A load with this ID already exists.'
        }
      };
    }

    const nowIso = new Date().toISOString();
    const { pickupOtp, deliveryOtp } = generateDistinct4DigitPinsServer(
      payload.pickupOtp,
      payload.deliveryOtp || payload.deliveryPodPin
    );

    const sanitizeHttpUrl = (val: unknown): string | undefined => {
      const s = sanitizeText(val || '', 500);
      if (!s) return undefined;
      try {
        const parsed = new URL(s);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : undefined;
      } catch {
        return undefined;
      }
    };

    const rawCustomerPhone = sanitizeText(
      payload.customerPhone || payload.pickup?.contactPhone || '',
      30
    );
    const phone10 = normalizeTenDigitPhone(rawCustomerPhone);
    const formattedCustomerPhone = phone10.length === 10 ? `+91${phone10}` : rawCustomerPhone;
    const customerNameClean = sanitizeText(
      payload.customerName || payload.pickup?.contactName || 'Shipper Customer',
      120
    );

    // Enforce authoritative customer ownership & auto-link/create shipper profile in zuggi_users by mobile number
    let resolvedCustomerId = sanitizeText(payload.customerId || '', 120) || `shipper_${phone10 || Date.now()}`;
    if (!isAdmin && callerSession?.userId) {
      resolvedCustomerId = callerSession.userId;
    } else if (phone10.length === 10 && getSupabaseClient()) {
      try {
        const existingUser = await findSupabaseUserByPhone(phone10);
        if (existingUser?.id) {
          resolvedCustomerId = String(existingUser.id);
        } else {
          const autoCustomerId = `user_shipper_${phone10}`;
          const newShipperProfile = {
            id: autoCustomerId,
            name: customerNameClean,
            phone: formattedCustomerPhone,
            email: '',
            role: 'shipper',
            city: pickupCity,
            state: sanitizeText(payload.pickup?.state || 'Assam', 80),
            isVerified: false,
            autoLinkedFromBooking: true,
            createdAt: nowIso
          };
          const userUpsert = await upsertSupabaseRecords('zuggi_users', [newShipperProfile], {
            isAdmin: true,
            ignoreDuplicates: true
          });
          if (userUpsert.ok) {
            resolvedCustomerId = autoCustomerId;
          }
        }
      } catch {
        // Non-fatal fallback; load still persists with customerPhone
      }
    }

    const trackingCode =
      typeof payload.trackingCode === 'string' && /^ZUG-LD-[A-Z0-9]{4,8}$/i.test(payload.trackingCode.trim())
        ? payload.trackingCode.trim().toUpperCase()
        : await generateUniqueTrackingCode();

    const canonicalLoad: Record<string, any> = {
      ...payload,
      id: canonicalId,
      trackingCode,
      idempotencyKey: rawIdempotencyKey,
      customerId: resolvedCustomerId,
      customerName: customerNameClean,
      customerPhone: formattedCustomerPhone,
      pickup: {
        ...(payload.pickup || {}),
        city: pickupCity,
        address: sanitizeText(payload.pickup?.address || pickupCity, 300),
        state: sanitizeText(payload.pickup?.state || 'Assam', 80),
        contactName: sanitizeText(payload.pickup?.contactName || customerNameClean, 120),
        contactPhone: sanitizeText(payload.pickup?.contactPhone || formattedCustomerPhone, 30)
      },
      delivery: {
        ...(payload.delivery || {}),
        city: deliveryCity,
        address: sanitizeText(payload.delivery?.address || deliveryCity, 300),
        state: sanitizeText(payload.delivery?.state || 'Assam', 80)
      },
      pickupMapsLink: sanitizeHttpUrl(payload.pickupMapsLink),
      dropMapsLink: sanitizeHttpUrl(payload.dropMapsLink),
      goodsDescription,
      weightKg,
      status: 'posted',
      postedByAdmin: isAdmin ? Boolean(payload.postedByAdmin) : false,
      pickupOtp,
      deliveryOtp,
      deliveryPodPin: sanitizeText(payload.deliveryPodPin || deliveryOtp, 10),
      receiverName: sanitizeText(payload.receiverName || payload.delivery?.contactName || '', 120),
      receiverPhone: sanitizeText(payload.receiverPhone || payload.delivery?.contactPhone || '', 30),
      referralCode: payload.referralCode ? sanitizeText(String(payload.referralCode).toUpperCase(), 32) : null,
      createdAt: typeof payload.createdAt === 'string' && payload.createdAt ? payload.createdAt : nowIso
    };

    delete canonicalLoad.passcodeHash;
    delete canonicalLoad.adminPasscodeHash;
    delete canonicalLoad.assignedBookingId;
    delete canonicalLoad.isBlocked;
    delete canonicalLoad.blockedReason;
    delete canonicalLoad.cancelledAt;
    delete canonicalLoad.cancellationReason;

    if (getSupabaseClient()) {
      const writeRes = await upsertSupabaseRecords('zuggi_loads', [canonicalLoad], {
        isAdmin: true,
        ignoreDuplicates: true
      });
      if (!writeRes.ok) {
        return {
          status: 500,
          body: {
            ok: false,
            success: false,
            error: writeRes.error || 'Failed to save load to database.',
            message: writeRes.error || 'Failed to save load to database.'
          }
        };
      }
    }

    memoryPublicLoads.set(canonicalId, canonicalLoad);
    completedLoadCreations.set(lockKey, { load: canonicalLoad, createdAtMs: Date.now() });
    return {
      status: 201,
      body: {
        ok: true,
        success: true,
        deduplicated: false,
        load: canonicalLoad,
        trackingCode,
        trackingUrl: `/track?id=${encodeURIComponent(trackingCode)}${phone10 ? `&mobile=${encodeURIComponent(phone10)}` : ''}`,
        message: 'Load created successfully.'
      }
    };
  })();

  inFlightLoadCreations.set(canonicalId, executionPromise);
  try {
    const outcome = await executionPromise;
    return res.status(outcome.status).json(outcome.body);
  } finally {
    inFlightLoadCreations.delete(canonicalId);
  }
});

// ============================================================================
// 15. PARTNER LIVE GPS SYNC ONTO ZUGGI_LOADS (POST /api/ops/loads/:loadId/driver-location)
// ============================================================================

zuggiOpsRouter.post('/ops/loads/:loadId/driver-location', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }

  const isAdmin = verifyAdminTokenFromReq(req);
  const caller = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !caller) {
    return res.status(401).json({ success: false, message: 'Authentication required to share GPS location.' });
  }

  const loadId = sanitizeText(req.params.loadId, 120);
  const lat = Number(req.body?.lat);
  const lng = Number(req.body?.lng);
  const heading = Number(req.body?.heading ?? 0);
  const speedKmh = Number(req.body?.speedKmh ?? 0);
  const statusUpdate = sanitizeText(req.body?.status || '', 40);

  if (!loadId || !Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ success: false, message: 'Valid GPS latitude and longitude are required.' });
  }

  const nowIso = new Date().toISOString();
  const driverLocation = {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
    heading: Number.isFinite(heading) ? Math.round(((heading % 360) + 360) % 360) : 0,
    speedKmh: Number.isFinite(speedKmh) && speedKmh >= 0 ? Math.round(speedKmh) : 0,
    updatedAt: nowIso
  };

  let existingLoad = memoryPublicLoads.get(loadId) || null;
  if (!existingLoad && getSupabaseClient()) {
    const row = await findSupabaseLoadById(loadId);
    if (row?.data) existingLoad = row.data;
  }

  if (!existingLoad) {
    return res.status(404).json({ success: false, message: 'Load record not found.' });
  }

  // Ownership check: caller must be admin, assigned partner, or assigned booking's driver/transporter
  if (!isAdmin && caller) {
    let authorized =
      String(existingLoad.assignedPartnerId || '') === caller.userId;

    if (!authorized && existingLoad.assignedBookingId) {
      const booking = await findSupabaseBookingById(String(existingLoad.assignedBookingId));
      if (
        booking &&
        (String(booking.driverId || '') === caller.userId ||
          String(booking.transporterId || '') === caller.userId)
      ) {
        authorized = true;
      }
    }

    if (!authorized) {
      const callerUser = await findSupabaseUserById(caller.userId);
      const role = String(callerUser?.role || '');
      const isPartnerRole =
        role === 'driver' || role === 'vehicle_owner' || role === 'fleet_partner' || role === 'transporter';
      if (!isPartnerRole || (existingLoad.assignedPartnerId && existingLoad.assignedPartnerId !== caller.userId)) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: Only the assigned partner can broadcast live GPS for this load.'
        });
      }
    }
  }

  const allowedStatusTransitions = new Set([
    'assigned',
    'en_route_pickup',
    'at_pickup',
    'loading',
    'in_transit',
    'at_destination'
  ]);
  const nextStatus = allowedStatusTransitions.has(statusUpdate) ? statusUpdate : existingLoad.status;

  const updatedLoad: Record<string, any> = {
    ...existingLoad,
    status: nextStatus,
    driverLocation,
    updatedAt: nowIso
  };

  memoryPublicLoads.set(String(updatedLoad.id), updatedLoad);

  if (getSupabaseClient()) {
    const writeRes = await upsertSupabaseRecords('zuggi_loads', [updatedLoad], { isAdmin: true });
    if (!writeRes.ok) {
      return res.status(500).json({ success: false, message: writeRes.error || 'Could not update GPS location.' });
    }
  }

  return res.json({
    success: true,
    driverLocation,
    status: nextStatus
  });
});

// ============================================================================
// 16. PUBLIC SHIPMENT TRACKING LOOKUP (GET /api/track?id=ZUG-LD-XXXX&mobile=...)
// ============================================================================

zuggiOpsRouter.get('/track', authActionRateLimiter, async (req, res) => {
  const rawId = sanitizeText(req.query.id || req.query.trackingCode || '', 64).toUpperCase();
  const mobile10 = normalizeTenDigitPhone(req.query.mobile || req.query.phone || '');

  if (!rawId || mobile10.length !== 10) {
    return res.status(400).json({
      success: false,
      message: 'Please provide both your Tracking ID (e.g. ZUG-LD-1234) and 10-digit registered mobile number.'
    });
  }

  const allLoads: Record<string, any>[] = [];
  const seenIds = new Set<string>();

  if (getSupabaseClient()) {
    try {
      const dbLoads = await listSupabaseTableData('zuggi_loads', 1000);
      for (const l of dbLoads) {
        if (l?.id) {
          seenIds.add(String(l.id));
          allLoads.push(l);
        }
      }
    } catch {
      // Fallback to in-memory cache
    }
  }
  for (const l of memoryPublicLoads.values()) {
    if (l?.id && !seenIds.has(String(l.id))) {
      seenIds.add(String(l.id));
      allLoads.push(l);
    }
  }

  const matchedLoad = allLoads.find((l) => {
    const codeMatch =
      String(l.trackingCode || '').toUpperCase() === rawId ||
      String(l.id || '').toUpperCase() === rawId ||
      String(l.id || '').slice(0, 8).toUpperCase() === rawId;
    if (!codeMatch) return false;
    const phones = [
      normalizeTenDigitPhone(l.customerPhone),
      normalizeTenDigitPhone(l.pickup?.contactPhone),
      normalizeTenDigitPhone(l.receiverPhone),
      normalizeTenDigitPhone(l.delivery?.contactPhone)
    ].filter((p) => p.length === 10);
    return phones.includes(mobile10);
  });

  if (!matchedLoad) {
    return res.status(404).json({
      success: false,
      message: 'No shipment matched that Tracking ID and mobile number. Please double-check both fields.'
    });
  }

  // Enrich with assigned booking, vehicle, driver, and live in-memory trip GPS if available
  let matchedBooking: Record<string, any> | null = null;
  if (getSupabaseClient()) {
    try {
      const bookings = await listSupabaseTableData('zuggi_bookings', 1000);
      matchedBooking =
        bookings.find(
          (b) =>
            (matchedLoad.assignedBookingId && String(b.id) === String(matchedLoad.assignedBookingId)) ||
            String(b.loadId) === String(matchedLoad.id)
        ) || null;
    } catch {
      // ignore
    }
  }

  const loadNestedData: Record<string, any> =
    matchedLoad.data && typeof matchedLoad.data === 'object' && !Array.isArray(matchedLoad.data)
      ? matchedLoad.data
      : {};

  // Always prioritize the load's authoritative latest partner fields over any stale booking/quote record
  const authoritativePartnerId = String(
    matchedLoad.partnerId ||
      matchedLoad.assignedPartnerId ||
      matchedLoad.driverId ||
      loadNestedData.partnerId ||
      loadNestedData.assignedPartnerId ||
      loadNestedData.driverId ||
      ''
  ).trim();
  const hasExplicitLoadPartner = Boolean(
    authoritativePartnerId ||
      matchedLoad.partnerName ||
      matchedLoad.driverName ||
      matchedLoad.assignedPartnerName ||
      matchedLoad.partnerMobile ||
      matchedLoad.driverMobile ||
      loadNestedData.partnerName ||
      loadNestedData.driverName
  );

  const effectivePartnerId = hasExplicitLoadPartner
    ? authoritativePartnerId
    : String(
        matchedBooking?.partnerId ||
          matchedBooking?.assignedPartnerId ||
          matchedBooking?.driverId ||
          matchedBooking?.transporterId ||
          ''
      ).trim();

  let driverName = String(
    matchedLoad.partnerName ||
      matchedLoad.driverName ||
      matchedLoad.assignedPartnerName ||
      matchedLoad.assignedDriverName ||
      loadNestedData.partnerName ||
      loadNestedData.driverName ||
      (!hasExplicitLoadPartner ? matchedBooking?.partnerName || matchedBooking?.driverName || '' : '')
  ).trim();
  let driverPhone = String(
    matchedLoad.partnerMobile ||
      matchedLoad.driverMobile ||
      matchedLoad.partnerPhone ||
      matchedLoad.assignedDriverPhone ||
      loadNestedData.partnerMobile ||
      loadNestedData.driverMobile ||
      loadNestedData.partnerPhone ||
      (!hasExplicitLoadPartner ? matchedBooking?.partnerMobile || matchedBooking?.driverMobile || '' : '')
  ).trim();
  let partnerCode = String(
    matchedLoad.partnerCode ||
      loadNestedData.partnerCode ||
      (!hasExplicitLoadPartner ? matchedBooking?.partnerCode || '' : '')
  ).trim();
  let driverVerified = false;
  let vehicleReg = String(
    matchedLoad.vehicleNumber ||
      matchedLoad.assignedVehicleReg ||
      loadNestedData.vehicleNumber ||
      loadNestedData.assignedVehicleReg ||
      (!hasExplicitLoadPartner ? matchedBooking?.vehicleNumber || '' : '')
  ).trim();
  let vehicleType = String(
    matchedLoad.vehicleType ||
      loadNestedData.vehicleType ||
      matchedLoad.requiredVehicleCategory ||
      ''
  ).trim();

  const liveTrips = listActiveTripsInMemory();
  const liveTrip = liveTrips.find((t) => {
    const idMatches =
      String(t.load_id) === String(matchedLoad.id) ||
      (matchedBooking && String(t.id) === String(matchedBooking.id));
    if (!idMatches) return false;
    // Ignore stale in-memory trip belonging to an old driver after Admin reassignment
    if (
      effectivePartnerId &&
      t.assigned_driver_id &&
      String(t.assigned_driver_id) !== effectivePartnerId
    ) {
      return false;
    }
    return true;
  });

  if (getSupabaseClient() && (effectivePartnerId || matchedBooking)) {
    try {
      if (effectivePartnerId) {
        const partnerUser = await findSupabaseUserById(effectivePartnerId);
        if (partnerUser) {
          if (!driverName) driverName = String(partnerUser.name || '');
          if (!driverPhone) driverPhone = String(partnerUser.phone || '');
          if (!partnerCode && partnerUser.partnerCode) {
            partnerCode = String(partnerUser.partnerCode);
          }
          if (!vehicleReg && partnerUser.rcNumber) {
            vehicleReg = String(partnerUser.rcNumber);
          }
          driverVerified = Boolean(
            partnerUser.isVerified ||
              String(partnerUser.kycStatus || '').toUpperCase() === 'VERIFIED' ||
              String(partnerUser.kycStatus || '').toUpperCase() === 'APPROVED'
          );
        }
      }
      const targetVehId = String(
        hasExplicitLoadPartner
          ? matchedLoad.assignedVehicleId || loadNestedData.assignedVehicleId || ''
          : matchedBooking?.vehicleId || matchedLoad.assignedVehicleId || ''
      ).trim();
      if (!vehicleReg && (targetVehId || effectivePartnerId)) {
        const vehicles = await listSupabaseTableData('zuggi_vehicles', 500);
        const veh =
          (targetVehId ? vehicles.find((v) => String(v.id) === targetVehId) : null) ||
          (effectivePartnerId
            ? vehicles.find(
                (v) =>
                  String(v.ownerId || '') === effectivePartnerId ||
                  String(v.assignedDriverId || '') === effectivePartnerId
              )
            : null);
        if (veh) {
          vehicleReg = String(veh.registrationNumber || veh.vehicleNumber || '');
          if (!vehicleType && veh.category) vehicleType = String(veh.category);
          if (!driverName && veh.driverName) driverName = String(veh.driverName);
          if (!driverPhone && veh.driverPhone) driverPhone = String(veh.driverPhone);
        }
      }
    } catch {
      // ignore enrichment errors
    }
  }

  // Prefer freshest GPS between zuggi_loads.driverLocation and matching liveTrip.latest_ping
  let driverLocation: {
    lat: number;
    lng: number;
    heading?: number;
    speedKmh?: number;
    updatedAt: string;
  } | null = matchedLoad.driverLocation || null;

  if (
    liveTrip?.latest_ping &&
    typeof liveTrip.latest_ping.lat === 'number' &&
    typeof liveTrip.latest_ping.lng === 'number'
  ) {
    const tripUpdated = liveTrip.latest_ping.recorded_at || liveTrip.updated_at || new Date().toISOString();
    const loadUpdatedMs = driverLocation?.updatedAt ? new Date(driverLocation.updatedAt).getTime() : 0;
    const tripUpdatedMs = new Date(tripUpdated).getTime();
    if (!driverLocation || tripUpdatedMs >= loadUpdatedMs) {
      driverLocation = {
        lat: liveTrip.latest_ping.lat,
        lng: liveTrip.latest_ping.lng,
        heading: Number(liveTrip.latest_ping.heading || 0),
        speedKmh: Number(liveTrip.latest_ping.speed || 0),
        updatedAt: tripUpdated
      };
    }
  }

  // Cancellation always takes precedence over any stale booking status
  const isCancelled =
    String(matchedLoad.status || '').trim().toUpperCase() === 'CANCELLED' ||
    String(loadNestedData.status || '').trim().toUpperCase() === 'CANCELLED' ||
    String(matchedBooking?.status || '').trim().toUpperCase() === 'CANCELLED' ||
    Boolean(matchedLoad.cancelledAt || loadNestedData.cancelledAt);

  const cancelledAt = isCancelled
    ? String(
        matchedLoad.cancelledAt ||
          loadNestedData.cancelledAt ||
          matchedBooking?.cancelledAt ||
          ''
      ).trim() || null
    : null;
  const cancellationReason = isCancelled
    ? String(
        matchedLoad.cancellationReason ||
          loadNestedData.cancellationReason ||
          matchedBooking?.cancellationReason ||
          ''
      ).trim() || 'Cancelled by Admin / Shipper'
    : null;
  const cancelledBy = isCancelled
    ? String(
        matchedLoad.cancelledBy ||
          loadNestedData.cancelledBy ||
          matchedBooking?.cancelledBy ||
          'ADMIN'
      )
        .trim()
        .toUpperCase()
    : null;

  // If load was reassigned, load.status is authoritative over any stale booking status
  const effectiveStatus = isCancelled
    ? 'CANCELLED'
    : matchedLoad.reassignedAt
    ? String(matchedLoad.status || matchedBooking?.status || 'assigned')
    : String(matchedBooking?.status || matchedLoad.status || 'posted');

  if (isCancelled) {
    driverLocation = null;
  }

  const podPhotoUrl = isCancelled
    ? null
    : isSafeImagePreviewUrl(
        matchedBooking?.podUrl ||
          matchedBooking?.podPhotoUrl ||
          matchedBooking?.podDocumentUrl ||
          matchedLoad.podUrl ||
          matchedLoad.podPhotoUrl ||
          matchedLoad.podDocumentUrl
      );

  // Ensure every load (including legacy loads) has persisted distinct 4-digit Pickup & Delivery PINs
  const ensuredPins = isCancelled
    ? { pickupOtp: '', deliveryOtp: '' }
    : await ensureLoadAndBookingHandoverPins(matchedLoad, matchedBooking);

  // Cargo Security Safeguard: Only reveal Pickup PIN & Delivery PIN on /track after Shipper OTP sign-in (or Admin)
  // AND NEVER reveal PINs or Driver Phone when shipment is CANCELLED.
  const isTrackAdmin = verifyAdminTokenFromReq(req);
  const trackCaller = !isTrackAdmin ? verifyUserTokenFromReq(req) : null;
  let pinsUnlocked = !isCancelled && isTrackAdmin;

  if (!isCancelled && !pinsUnlocked && trackCaller) {
    const callerUserId = String(trackCaller.userId || '');
    const shipmentPhones = [
      normalizeTenDigitPhone(matchedLoad.customerPhone),
      normalizeTenDigitPhone(matchedLoad.pickup?.contactPhone),
      normalizeTenDigitPhone(matchedLoad.receiverPhone),
      normalizeTenDigitPhone(matchedLoad.delivery?.contactPhone),
      mobile10
    ].filter((p) => p.length === 10);

    if (callerUserId && String(matchedLoad.customerId || '') === callerUserId) {
      pinsUnlocked = true;
    } else if (callerUserId && shipmentPhones.includes(normalizeTenDigitPhone(callerUserId))) {
      pinsUnlocked = true;
    } else if (callerUserId && getSupabaseClient()) {
      try {
        const userRecord = await findSupabaseUserById(callerUserId);
        if (userRecord?.phone && shipmentPhones.includes(normalizeTenDigitPhone(userRecord.phone))) {
          pinsUnlocked = true;
        }
      } catch {
        // Non-fatal: keep PINs masked
      }
    }
  }

  return res.json({
    success: true,
    shipment: {
      id: matchedLoad.id,
      trackingCode: matchedLoad.trackingCode || `ZUG-LD-${String(matchedLoad.id).slice(0, 4).toUpperCase()}`,
      status: effectiveStatus,
      createdAt: matchedLoad.createdAt,
      reassignedAt: matchedLoad.reassignedAt || loadNestedData.reassignedAt || null,
      cancelledAt,
      cancellationReason,
      cancelledBy,
      customerName: matchedLoad.customerName || 'Shipper',
      pickup: {
        city: matchedLoad.pickup?.city || 'Guwahati',
        address: matchedLoad.pickup?.address || matchedLoad.pickup?.city || 'Guwahati',
        state: matchedLoad.pickup?.state || 'Assam',
        lat: Number(matchedLoad.pickupLat ?? matchedLoad.pickup?.lat ?? 26.1445),
        lng: Number(matchedLoad.pickupLng ?? matchedLoad.pickup?.lng ?? 91.7362)
      },
      delivery: {
        city: matchedLoad.delivery?.city || 'Dibrugarh',
        address: matchedLoad.delivery?.address || matchedLoad.delivery?.city || 'Dibrugarh',
        state: matchedLoad.delivery?.state || 'Assam',
        lat: Number(matchedLoad.dropLat ?? matchedLoad.delivery?.lat ?? 27.4728),
        lng: Number(matchedLoad.dropLng ?? matchedLoad.delivery?.lng ?? 94.912)
      },
      goodsDescription: matchedLoad.goodsDescription || 'Commercial Freight',
      weightKg: Number(matchedLoad.weightKg || 0),
      requiredVehicleCategory: vehicleType || matchedLoad.requiredVehicleCategory || 'eicher_14ft',
      pinsUnlocked: isCancelled ? false : pinsUnlocked,
      pickupOtp: !isCancelled && pinsUnlocked ? ensuredPins.pickupOtp : '',
      deliveryOtp: !isCancelled && pinsUnlocked ? ensuredPins.deliveryOtp : '',
      pickedUpAt: matchedBooking?.pickedUpAt || matchedLoad.pickedUpAt || null,
      driverLocation,
      driver: driverName || vehicleReg || effectivePartnerId
        ? {
            partnerId: effectivePartnerId || undefined,
            partnerCode: partnerCode || undefined,
            name: driverName || 'Verified Zuggi Partner',
            phone: isCancelled ? '' : driverPhone,
            contactDisabled: isCancelled,
            vehicleReg: vehicleReg || 'Assigning Truck',
            vehicleType: vehicleType || undefined,
            isVerified: driverVerified || Boolean(matchedBooking || effectivePartnerId)
          }
        : null,
      podPhotoUrl,
      podVerified: !isCancelled && Boolean(matchedBooking?.podVerified || matchedLoad.podVerified || podPhotoUrl),
      completedAt: matchedBooking?.completedAt || matchedLoad.completedAt || null,
      agreedAmountInr: Number(matchedBooking?.totalAgreedAmountInr || matchedLoad.targetBudgetInr || 0)
    }
  });
});

function resolveMilestoneLabelServer(status: string): string {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'completed' || s === 'delivered') return 'Delivered';
  if (s === 'in_transit' || s === 'at_destination') return 'In Transit';
  if (s === 'at_pickup' || s === 'loading' || s === 'reached_pickup') return 'Reached Pickup';
  if (s === 'assigned' || s === 'en_route_pickup' || s === 'booked') return 'Truck Assigned';
  if (s === 'cancelled') return 'Cancelled';
  return 'Load Confirmed';
}

// 16B. INSTANT MOBILE NUMBER LOAD LOOKUP (GET /api/track/by-mobile?mobile=XXXXXXXXXX)
// Privacy Safeguard: Unauthenticated calls NEVER receive Delivery OTP, Driver Phone, Live GPS, or e-POD URL.
// If the shipper is already signed in via OTP with the matching mobile (or is Admin), `unlocked` is true.
zuggiOpsRouter.get('/track/by-mobile', authActionRateLimiter, async (req, res) => {
  const mobile10 = normalizeTenDigitPhone(req.query.mobile || req.query.phone || '');
  if (mobile10.length !== 10) {
    return res.status(400).json({
      success: false,
      message: 'Please enter a valid 10-digit Indian mobile number.'
    });
  }

  // Check if caller already holds a verified OTP session for this exact mobile number (or is Admin)
  const isAdmin = verifyAdminTokenFromReq(req);
  const caller = !isAdmin ? verifyUserTokenFromReq(req) : null;
  let isOtpVerifiedForMobile = isAdmin;

  if (!isOtpVerifiedForMobile && caller) {
    const callerUserId = String(caller.userId || '');
    if (callerUserId && normalizeTenDigitPhone(callerUserId) === mobile10) {
      isOtpVerifiedForMobile = true;
    } else if (callerUserId && getSupabaseClient()) {
      try {
        const userRecord = await findSupabaseUserById(callerUserId);
        if (userRecord?.phone && normalizeTenDigitPhone(userRecord.phone) === mobile10) {
          isOtpVerifiedForMobile = true;
        }
      } catch {
        // Non-fatal: fall back to locked mode
      }
    }
  }

  const allLoads: Record<string, any>[] = [];
  const seenIds = new Set<string>();
  let allBookings: Record<string, any>[] = [];

  if (getSupabaseClient()) {
    try {
      const [dbLoads, dbBookings] = await Promise.all([
        listSupabaseTableData('zuggi_loads', 1000),
        listSupabaseTableData('zuggi_bookings', 1000)
      ]);
      for (const l of dbLoads) {
        if (l?.id) {
          seenIds.add(String(l.id));
          allLoads.push(l);
        }
      }
      allBookings = dbBookings;
    } catch {
      // Fallback to in-memory cache
    }
  }
  for (const l of memoryPublicLoads.values()) {
    if (l?.id && !seenIds.has(String(l.id))) {
      seenIds.add(String(l.id));
      allLoads.push(l);
    }
  }

  const bookingByLoadId = new Map<string, Record<string, any>>();
  for (const b of allBookings) {
    if (b?.loadId) bookingByLoadId.set(String(b.loadId), b);
  }

  const matched = allLoads
    .filter((l) => {
      const phones = [
        normalizeTenDigitPhone(l.customerPhone),
        normalizeTenDigitPhone(l.pickup?.contactPhone),
        normalizeTenDigitPhone(l.receiverPhone),
        normalizeTenDigitPhone(l.delivery?.contactPhone)
      ].filter((p) => p.length === 10);
      return phones.includes(mobile10);
    })
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
    .slice(0, 30)
    .map((l) => {
      const booking =
        (l.assignedBookingId
          ? allBookings.find((b) => String(b.id) === String(l.assignedBookingId))
          : null) || bookingByLoadId.get(String(l.id)) || null;

      const loadNested =
        l.data && typeof l.data === 'object' && !Array.isArray(l.data) ? l.data : {};
      const rowCancelled =
        String(l.status || '').trim().toUpperCase() === 'CANCELLED' ||
        String(loadNested.status || '').trim().toUpperCase() === 'CANCELLED' ||
        String(booking?.status || '').trim().toUpperCase() === 'CANCELLED' ||
        Boolean(l.cancelledAt || loadNested.cancelledAt);

      const effectiveStatus = rowCancelled
        ? 'CANCELLED'
        : l.reassignedAt
        ? String(l.status || booking?.status || 'assigned')
        : String(booking?.status || l.status || 'posted');
      const trackingCode = String(
        l.trackingCode || `ZUG-LD-${String(l.id).replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase()}`
      ).toUpperCase();
      const hasPod = !rowCancelled && Boolean(
        booking?.podUrl ||
          booking?.podPhotoUrl ||
          booking?.podDocumentUrl ||
          l.podUrl ||
          l.podPhotoUrl ||
          l.podDocumentUrl ||
          booking?.podVerified ||
          l.podVerified
      );
      const hasAssignedTruck = Boolean(
        booking ||
          l.partnerId ||
          l.assignedPartnerId ||
          l.driverId ||
          l.vehicleNumber ||
          l.assignedVehicleReg ||
          l.partnerName ||
          l.driverName ||
          l.assignedDriverName ||
          ['assigned', 'en_route_pickup', 'at_pickup', 'loading', 'in_transit', 'at_destination', 'delivered', 'completed'].includes(
            effectiveStatus.toLowerCase()
          )
      );

      // Strictly mask sensitive PII fields (Delivery OTP, Driver Phone, e-POD URL) when unauthenticated
      return {
        id: String(l.id),
        trackingCode,
        pickupCity: String(l.pickup?.city || 'Guwahati'),
        dropCity: String(l.delivery?.city || 'Dibrugarh'),
        createdAt: String(l.createdAt || new Date().toISOString()),
        requiredVehicleCategory: String(l.requiredVehicleCategory || 'eicher_14ft'),
        goodsDescription: String(l.goodsDescription || 'Commercial Freight'),
        weightKg: Number(l.weightKg || 0),
        status: effectiveStatus,
        milestoneLabel: resolveMilestoneLabelServer(effectiveStatus),
        hasAssignedTruck,
        hasPod,
        locked: !isOtpVerifiedForMobile,
        cancelledAt: rowCancelled
          ? String(l.cancelledAt || loadNested.cancelledAt || booking?.cancelledAt || '') || null
          : null,
        cancellationReason: rowCancelled
          ? String(
              l.cancellationReason ||
                loadNested.cancellationReason ||
                booking?.cancellationReason ||
                'Cancelled by Admin / Shipper'
            )
          : null,
        cancelledBy: rowCancelled
          ? String(l.cancelledBy || loadNested.cancelledBy || booking?.cancelledBy || 'ADMIN').toUpperCase()
          : null
      };
    });

  return res.json({
    success: true,
    mobile: mobile10,
    unlocked: isOtpVerifiedForMobile,
    loads: matched
  });
});

// ============================================================================
// 17. AUTHENTICATED SHIPPER AUTO-LINKED SHIPMENTS (GET /api/shipper/shipments)
// ============================================================================

zuggiOpsRouter.get('/shipper/shipments', async (req, res) => {
  const isAdmin = verifyAdminTokenFromReq(req);
  const caller = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !caller) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  let callerPhone10 = '';
  const callerUserId = caller?.userId || '';
  if (callerUserId && getSupabaseClient()) {
    try {
      const userRecord = await findSupabaseUserById(callerUserId);
      if (userRecord?.phone) {
        callerPhone10 = normalizeTenDigitPhone(userRecord.phone);
      }
    } catch {
      // ignore
    }
  }

  const allLoads: Record<string, any>[] = [];
  const seenLoadIds = new Set<string>();
  let allBookings: Record<string, any>[] = [];

  if (getSupabaseClient()) {
    try {
      const [dbLoads, dbBookings] = await Promise.all([
        listSupabaseTableData('zuggi_loads', 1000),
        listSupabaseTableData('zuggi_bookings', 1000)
      ]);
      for (const l of dbLoads) {
        if (l?.id) {
          seenLoadIds.add(String(l.id));
          allLoads.push(l);
        }
      }
      allBookings = dbBookings;
    } catch {
      // fallback
    }
  }
  for (const l of memoryPublicLoads.values()) {
    if (l?.id && !seenLoadIds.has(String(l.id))) {
      seenLoadIds.add(String(l.id));
      allLoads.push(l);
    }
  }

  const matchedLoads = allLoads
    .filter((l) => {
      if (isAdmin) return true;
      if (callerUserId && String(l.customerId || '') === callerUserId) return true;
      if (callerPhone10.length === 10) {
        const loadPhones = [
          normalizeTenDigitPhone(l.customerPhone),
          normalizeTenDigitPhone(l.pickup?.contactPhone),
          normalizeTenDigitPhone(l.receiverPhone)
        ];
        if (loadPhones.includes(callerPhone10)) return true;
      }
      return false;
    })
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  const matchedLoadIdSet = new Set(matchedLoads.map((l) => String(l.id)));
  const matchedBookings = allBookings
    .filter((b) => {
      if (isAdmin) return true;
      if (callerUserId && String(b.customerId || '') === callerUserId) return true;
      if (matchedLoadIdSet.has(String(b.loadId || ''))) return true;
      return false;
    })
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  // Auto-backfill missing 4-digit Pickup & Delivery PINs on older loads so every load has both PINs persisted
  const bookingByLoadId = new Map<string, Record<string, any>>();
  for (const b of matchedBookings) {
    if (b?.loadId) bookingByLoadId.set(String(b.loadId), b);
  }
  await Promise.all(
    matchedLoads.slice(0, 50).map(async (l) => {
      const linkedB = bookingByLoadId.get(String(l.id)) || null;
      await ensureLoadAndBookingHandoverPins(l, linkedB);
    })
  );

  // Reconcile returned loads & bookings with authoritative reassigned partner fields AND
  // strictly mask driver mobile + handover PINs on any CANCELLED shipment for shippers.
  const loadById = new Map<string, Record<string, any>>();
  const sanitizedLoads = matchedLoads.map((l) => {
    const nested = l.data && typeof l.data === 'object' && !Array.isArray(l.data) ? l.data : {};
    const linkedB = bookingByLoadId.get(String(l.id)) || null;
    const isCancelled =
      String(l.status || '').trim().toUpperCase() === 'CANCELLED' ||
      String(nested.status || '').trim().toUpperCase() === 'CANCELLED' ||
      String(linkedB?.status || '').trim().toUpperCase() === 'CANCELLED' ||
      Boolean(l.cancelledAt || nested.cancelledAt);

    if (!isCancelled) {
      if (l?.id) loadById.set(String(l.id), l);
      return l;
    }

    const cancelledAt = String(l.cancelledAt || nested.cancelledAt || linkedB?.cancelledAt || '') || null;
    const cancellationReason =
      String(l.cancellationReason || nested.cancellationReason || linkedB?.cancellationReason || '').trim() ||
      'Cancelled by Admin / Shipper';
    const cancelledBy =
      String(l.cancelledBy || nested.cancelledBy || linkedB?.cancelledBy || 'ADMIN').trim().toUpperCase();

    const sanitizedLoad: Record<string, any> = {
      ...l,
      status: 'CANCELLED',
      cancelledAt,
      cancellationReason,
      cancelledBy,
      driverLocation: null,
      ...(!isAdmin
        ? {
            partnerMobile: '',
            driverMobile: '',
            partnerPhone: '',
            assignedDriverPhone: '',
            pickupOtp: '',
            deliveryOtp: '',
            deliveryPodPin: ''
          }
        : {}),
      data: {
        ...nested,
        status: 'CANCELLED',
        cancelledAt,
        cancellationReason,
        cancelledBy,
        driverLocation: null,
        ...(!isAdmin
          ? {
              partnerMobile: '',
              driverMobile: '',
              partnerPhone: '',
              assignedDriverPhone: '',
              pickupOtp: '',
              deliveryOtp: '',
              deliveryPodPin: ''
            }
          : {})
      }
    };
    if (l?.id) loadById.set(String(l.id), sanitizedLoad);
    return sanitizedLoad;
  });

  const reconciledBookings = matchedBookings.map((b) => {
    const parentLoad = b?.loadId ? loadById.get(String(b.loadId)) : null;
    const isCancelled =
      String(b.status || '').trim().toUpperCase() === 'CANCELLED' ||
      String(parentLoad?.status || '').trim().toUpperCase() === 'CANCELLED' ||
      Boolean(parentLoad?.cancelledAt || b.cancelledAt);

    const baseBooking: Record<string, any> = { ...b };
    if (parentLoad) {
      const pId = String(parentLoad.partnerId || parentLoad.assignedPartnerId || parentLoad.driverId || '').trim();
      if (pId) {
        baseBooking.partnerId = pId;
        baseBooking.assignedPartnerId = pId;
        baseBooking.driverId = pId;
        baseBooking.transporterId = pId;
        baseBooking.partnerName =
          parentLoad.partnerName || parentLoad.driverName || parentLoad.assignedPartnerName || b.partnerName || b.driverName;
        baseBooking.driverName =
          parentLoad.driverName || parentLoad.partnerName || parentLoad.assignedDriverName || b.driverName;
        baseBooking.partnerMobile =
          parentLoad.partnerMobile || parentLoad.driverMobile || parentLoad.partnerPhone || b.partnerMobile;
        baseBooking.driverMobile =
          parentLoad.driverMobile || parentLoad.partnerMobile || b.driverMobile;
        baseBooking.partnerCode = parentLoad.partnerCode || b.partnerCode;
        baseBooking.vehicleId = parentLoad.assignedVehicleId ?? b.vehicleId;
        baseBooking.vehicleNumber = parentLoad.vehicleNumber || parentLoad.assignedVehicleReg || b.vehicleNumber;
        baseBooking.vehicleType = parentLoad.vehicleType || b.vehicleType;
        baseBooking.reassignedAt = parentLoad.reassignedAt || b.reassignedAt;
        if (parentLoad.reassignedAt && !isCancelled) {
          baseBooking.status = parentLoad.status || b.status;
        }
      }
    }

    if (isCancelled) {
      baseBooking.status = 'CANCELLED';
      baseBooking.cancelledAt = parentLoad?.cancelledAt || b.cancelledAt || null;
      baseBooking.cancellationReason =
        parentLoad?.cancellationReason || b.cancellationReason || 'Cancelled by Admin / Shipper';
      baseBooking.cancelledBy = parentLoad?.cancelledBy || b.cancelledBy || 'ADMIN';
      if (!isAdmin) {
        baseBooking.partnerMobile = '';
        baseBooking.driverMobile = '';
        baseBooking.partnerPhone = '';
        baseBooking.pickupOtp = '';
        baseBooking.deliveryOtp = '';
        baseBooking.deliveryPodPin = '';
      }
    }

    return baseBooking;
  });

  return res.json({
    success: true,
    loads: sanitizedLoads,
    bookings: reconciledBookings
  });
});

// ============================================================================
// 17B. AUTHENTICATED SHIPPER LOAD CANCELLATION (POST /api/shipper/loads/:id/cancel)
// ============================================================================

zuggiOpsRouter.post('/shipper/loads/:id/cancel', authActionRateLimiter, async (req, res) => {
  const isAdmin = verifyAdminTokenFromReq(req);
  const caller = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !caller) {
    return res.status(401).json({ success: false, message: 'Authentication required to cancel a load.' });
  }

  const loadId = sanitizeText(req.params.id, 120);
  if (!loadId) {
    return res.status(400).json({ success: false, message: 'Valid load ID is required.' });
  }

  const reason = sanitizeText(req.body?.reason || '', 300) || (isAdmin ? 'Cancelled by Admin' : 'Cancelled by Shipper');
  const nowIso = new Date().toISOString();

  let targetLoad: Record<string, any> | null = null;
  if (getSupabaseClient()) {
    try {
      const dbLoads = await listSupabaseTableData('zuggi_loads', 1000);
      targetLoad = dbLoads.find((l: any) => String(l.id) === loadId) || null;
    } catch {
      // fallback to memory
    }
  }
  if (!targetLoad && memoryPublicLoads.has(loadId)) {
    targetLoad = memoryPublicLoads.get(loadId) || null;
  }

  if (!targetLoad) {
    return res.status(404).json({ success: false, message: 'Load not found.' });
  }

  // Ownership check for non-admin shippers
  if (!isAdmin && caller) {
    const callerUserId = String(caller.userId || '');
    let callerPhone10 = normalizeTenDigitPhone(callerUserId);
    if (callerPhone10.length !== 10 && callerUserId && getSupabaseClient()) {
      const u = await findSupabaseUserById(callerUserId).catch(() => null);
      if (u?.phone) callerPhone10 = normalizeTenDigitPhone(u.phone);
    }

    const loadPhones = [
      normalizeTenDigitPhone(targetLoad.customerPhone),
      normalizeTenDigitPhone(targetLoad.pickup?.contactPhone),
      normalizeTenDigitPhone(targetLoad.receiverPhone)
    ].filter((p) => p.length === 10);

    const ownsLoad =
      (callerUserId && String(targetLoad.customerId || '') === callerUserId) ||
      (callerPhone10.length === 10 && loadPhones.includes(callerPhone10));

    if (!ownsLoad) {
      return res.status(403).json({ success: false, message: 'Not authorized to cancel this shipment.' });
    }
  }

  const currentStatusLower = String(targetLoad.status || '').trim().toLowerCase();
  if (currentStatusLower === 'completed' || currentStatusLower === 'delivered') {
    return res.status(400).json({
      success: false,
      message: 'Delivered or completed shipments cannot be cancelled.'
    });
  }

  const cancelledBy = isAdmin ? 'ADMIN' : 'SHIPPER';
  const prevNested: Record<string, any> =
    targetLoad.data && typeof targetLoad.data === 'object' && !Array.isArray(targetLoad.data)
      ? { ...targetLoad.data }
      : {};
  delete prevNested.data;

  const cancelledLoad: Record<string, any> = {
    ...targetLoad,
    status: 'CANCELLED',
    cancelledAt: nowIso,
    cancellationReason: reason,
    cancelledBy,
    driverLocation: null,
    data: {
      ...prevNested,
      status: 'CANCELLED',
      cancelledAt: nowIso,
      cancellationReason: reason,
      cancelledBy,
      driverLocation: null
    }
  };

  if (getSupabaseClient()) {
    const upsertRes = await upsertSupabaseRecords('zuggi_loads', [cancelledLoad], { isAdmin: true });
    if (!upsertRes.ok) {
      return res.status(500).json({ success: false, message: upsertRes.error || 'Failed to sync cancellation to Supabase.' });
    }

    // Atomically cancel all linked zuggi_bookings so drivers immediately lose active execution
    try {
      const allBookings = await listSupabaseTableData('zuggi_bookings', 1000);
      const linkedBookings = allBookings.filter(
        (b: any) =>
          String(b.loadId || '') === loadId ||
          (targetLoad?.assignedBookingId && String(b.id) === String(targetLoad.assignedBookingId))
      );
      if (linkedBookings.length > 0) {
        const cancelledBookings = linkedBookings.map((b: any) => ({
          ...b,
          status: 'CANCELLED',
          cancelledAt: nowIso,
          cancellationReason: reason,
          cancelledBy
        }));
        await upsertSupabaseRecords('zuggi_bookings', cancelledBookings, { isAdmin: true });
      }
    } catch {
      // non-fatal
    }
  }

  if (memoryPublicLoads.has(loadId)) {
    memoryPublicLoads.set(loadId, cancelledLoad);
  }

  return res.json({
    success: true,
    load: cancelledLoad,
    message: 'Load cancelled and synced across Shipper & Partner Apps.'
  });
});




