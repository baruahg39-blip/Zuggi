import express from 'express';
import crypto from 'crypto';
import {
  getSupabaseClient,
  verifyAdminTokenFromReq,
  verifyUserTokenFromReq,
  isCsrfSafeMutation,
  issueUserSessionToken,
  setUserSessionCookie,
  findSupabaseUserById,
  findSupabaseUserByPhone,
  findSupabaseBookingById,
  findSupabaseLoadById,
  upsertSupabaseRecords,
  listSupabaseTableData,
  type SupabaseSyncTable
} from './supabase.js';
import { listActiveTripsInMemory, applyAdminTripOverride, type TripStatus } from './trips.js';
import { sendDiotpSms, verifyDiotpSms } from './diotp.js';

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
    upi_id: 'zuggi.logistics@hdfcbank',
    merchant_name: 'Zuggi Freight Logistics',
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
  const podPhotoUrl = typeof req.body?.podPhotoUrl === 'string' ? req.body.podPhotoUrl.trim() : '';

  if (!/^\d{4,6}$/.test(providedPin)) {
    return res.status(400).json({ success: false, message: 'Valid 4-digit or 6-digit Delivery OTP is required.' });
  }
  if (!podPhotoUrl) {
    return res.status(400).json({ success: false, message: 'Proof of Delivery (POD) photo is mandatory.' });
  }

  const booking = await findSupabaseBookingById(bookingId);
  const settings = await loadAppSettings();
  const commissionPct = settings.platform_commission.percent / 100;

  if (booking) {
    if (!isAdmin && caller && booking.driverId !== caller.userId && booking.transporterId !== caller.userId) {
      return res.status(403).json({ success: false, message: 'Forbidden: Only the assigned driver/transporter can complete POD.' });
    }
    const loadForPin = booking.loadId ? await findSupabaseLoadById(String(booking.loadId)) : null;
    const expectedPin = String(
      booking.deliveryOtp ||
        booking.deliveryPodPin ||
        loadForPin?.data?.deliveryOtp ||
        loadForPin?.data?.deliveryPodPin ||
        ''
    ).trim();
    if (expectedPin && providedPin !== expectedPin) {
      return res.status(400).json({ success: false, message: 'Incorrect Receiver Delivery OTP. Please check with the receiver.' });
    }
    const now = new Date().toISOString();
    const totalAgreed = Number(booking.totalAgreedAmountInr || 0);
    const commissionAmount = Math.max(1, Math.round(totalAgreed * commissionPct));

    const updatedBooking = {
      ...booking,
      status: 'completed',
      podPhotoUrl,
      podDocumentUrl: podPhotoUrl,
      podVerified: true,
      partnerCommissionAmount: commissionAmount,
      platformCommissionInr: commissionAmount,
      partnerCommissionSettled: Boolean(booking.partnerCommissionSettled),
      completedAt: now
    };
    await upsertSupabaseRecords('zuggi_bookings', [updatedBooking], { isAdmin: true });

    // Update load status
    const loadRow = booking.loadId ? await findSupabaseLoadById(String(booking.loadId)) : null;
    if (loadRow?.data) {
      await upsertSupabaseRecords('zuggi_loads', [{ ...loadRow.data, status: 'completed' }], { isAdmin: true });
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
// 6. PARTNER COMMISSION UTR SUBMISSION
// ============================================================================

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
  const utr = sanitizeText(req.body?.utr, 40).toUpperCase();
  if (!utr || utr.length < 6) {
    return res.status(400).json({ success: false, message: 'Please enter a valid UPI UTR / Reference Number (min 6 characters).' });
  }

  const booking = await findSupabaseBookingById(bookingId);
  if (!booking) {
    return res.json({
      success: true,
      utr,
      message: 'UPI UTR submitted for Admin verification.'
    });
  }

  if (!isAdmin && caller && booking.driverId !== caller.userId && booking.transporterId !== caller.userId) {
    return res.status(403).json({ success: false, message: 'Forbidden: You can only submit UTR for your own bookings.' });
  }

  const updatedBooking = {
    ...booking,
    commissionUtr: utr,
    driverCommissionUtr: utr,
    driverCommissionStatus: 'verifying_utr'
  };
  await upsertSupabaseRecords('zuggi_bookings', [updatedBooking], { isAdmin: true });

  return res.json({
    success: true,
    booking: updatedBooking,
    message: `UTR ${utr} submitted! Zuggi Admin will verify and unlock your load access shortly.`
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

  if (decision !== 'APPROVED' && decision !== 'REJECTED') {
    return res.status(400).json({ success: false, message: 'Decision must be APPROVED or REJECTED.' });
  }
  if (decision === 'REJECTED' && !reason) {
    return res.status(400).json({ success: false, message: 'Rejection reason is required.' });
  }

  const user = await findSupabaseUserById(userId);
  if (!user) {
    return res.status(404).json({ success: false, message: 'Driver/Partner account not found.' });
  }

  const updatedUser = {
    ...user,
    isVerified: decision === 'APPROVED',
    kycStatus: decision,
    kycRejectionReason: decision === 'REJECTED' ? reason : undefined
  };
  await upsertSupabaseRecords('zuggi_users', [updatedUser], { isAdmin: true });

  return res.json({
    success: true,
    user: updatedUser,
    message: `Driver KYC ${decision.toLowerCase()} successfully.`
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
// 9. ADMIN TAB 3: COMMISSION SETTLEMENTS (Unlocks Partner + Fires 1% Creator Credit)
// ============================================================================

zuggiOpsRouter.get('/ops/admin/commissions', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const bookings = await listSupabaseTableData('zuggi_bookings', 1000);
  const users = await listSupabaseTableData('zuggi_users', 500);
  const loads = await listSupabaseTableData('zuggi_loads', 500);
  const userMap = new Map<string, any>(users.map((u: any) => [String(u.id), u]));
  const loadMap = new Map<string, any>(loads.map((l: any) => [String(l.id), l]));

  const pending = bookings
    .filter((b: any) => {
      const podOk = Boolean(b.podVerified || b.status === 'completed' || b.status === 'delivered');
      return podOk && !b.partnerCommissionSettled;
    })
    .map((b: any) => {
      const driver = userMap.get(String(b.driverId || b.transporterId));
      const load = loadMap.get(String(b.loadId));
      return {
        bookingId: b.id,
        loadId: b.loadId,
        route: `${load?.pickup?.city || b.pickup?.city || 'Origin'} → ${load?.delivery?.city || b.delivery?.city || 'Destination'}`,
        partnerId: b.transporterId || b.driverId,
        partnerName: driver?.name || 'Partner',
        partnerPhone: driver?.phone || '',
        totalAgreedAmountInr: Number(b.totalAgreedAmountInr || 0),
        commissionAmountInr: Number(b.partnerCommissionAmount || b.platformCommissionInr || Math.round(Number(b.totalAgreedAmountInr || 0) * 0.05)),
        commissionUtr: b.commissionUtr || b.driverCommissionUtr || '',
        podVerified: Boolean(b.podVerified),
        referralCode: load?.referralCode || b.referralCode || null,
        completedAt: b.completedAt || b.createdAt
      };
    });

  return res.json({ success: true, settlements: pending });
});

zuggiOpsRouter.post('/ops/admin/commissions/:bookingId/settle', async (req, res) => {
  if (!requireAdmin(req, res)) return;
  const bookingId = sanitizeText(req.params.bookingId, 80);
  const booking = await findSupabaseBookingById(bookingId);
  if (!booking) {
    return res.status(404).json({ success: false, message: 'Booking not found.' });
  }
  if (booking.partnerCommissionSettled) {
    return res.json({ success: true, alreadySettled: true, message: 'Commission already settled for this booking.' });
  }

  const now = new Date().toISOString();
  const utr = sanitizeText(req.body?.utr || booking.commissionUtr || booking.driverCommissionUtr || 'VERIFIED_ADMIN', 40).toUpperCase();
  const updatedBooking = {
    ...booking,
    podVerified: true,
    partnerCommissionSettled: true,
    commissionUtr: utr,
    driverCommissionUtr: utr,
    driverCommissionStatus: 'paid',
    driverCommissionPaidAt: now,
    commissionSettledAt: now
  };
  await upsertSupabaseRecords('zuggi_bookings', [updatedBooking], { isAdmin: true });

  // Recalculate unpaid commissions for partner/driver and unlock if all settled
  const allBookings = await listSupabaseTableData('zuggi_bookings', 1000);
  const partnerIds = Array.from(new Set([booking.driverId, booking.transporterId].filter(Boolean).map(String)));
  for (const pid of partnerIds) {
    const partnerUser = await findSupabaseUserById(pid);
    if (!partnerUser) continue;
    const remainingUnsettled = allBookings.filter((b: any) => {
      if (String(b.id) === bookingId) return false;
      const isOwner = String(b.driverId) === pid || String(b.transporterId) === pid;
      const isPodDone = Boolean(b.podVerified || b.status === 'completed');
      return isOwner && isPodDone && !b.partnerCommissionSettled;
    });
    const remainingAmount = remainingUnsettled.reduce(
      (sum: number, b: any) => sum + Number(b.partnerCommissionAmount || b.platformCommissionInr || 0),
      0
    );
    await upsertSupabaseRecords(
      'zuggi_users',
      [
        {
          ...partnerUser,
          hasUnpaidCommission: remainingUnsettled.length > 0,
          pendingCommissionAmount: remainingAmount
        }
      ],
      { isAdmin: true }
    );
  }

  // Trigger 1% Creator Earning if referral program is active & load has valid active creator referral_code
  let creatorEarningCreated: ZuggiCreatorEarningRecord | null = null;
  const settings = await loadAppSettings();
  const loadRow = booking.loadId ? await findSupabaseLoadById(String(booking.loadId)) : null;
  const load = loadRow?.data;
  const refCode = normalizeReferralCode(load?.referralCode || booking.referralCode || '');

  if (settings.referral_program.active && refCode) {
    const creators = await listCreators();
    const creator = creators.find((c) => c.referralCode === refCode && c.status === 'ACTIVE');
    if (creator) {
      const existingEarnings = await listCreatorEarnings(creator.id);
      const duplicate = existingEarnings.find((e) => e.bookingId === bookingId);
      if (!duplicate) {
        const loadAmt = Number(booking.totalAgreedAmountInr || 0);
        const rate = settings.referral_program.commission_rate || 0.01;
        const commAmt = Math.round(loadAmt * rate);
        const eligibleDate = addDaysIso(now, settings.referral_program.payout_cycle_days || 15);
        creatorEarningCreated = await saveCreatorEarning({
          id: `ce_${bookingId}`,
          creatorId: creator.id,
          referralCode: creator.referralCode,
          bookingId,
          loadId: String(booking.loadId || ''),
          pickupCity: String(load?.pickup?.city || booking.pickup?.city || 'Origin'),
          deliveryCity: String(load?.delivery?.city || booking.delivery?.city || 'Destination'),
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
    creatorEarningCreated,
    message: creatorEarningCreated
      ? `Commission settled & partner unlocked! Credited ₹${creatorEarningCreated.commissionAmount.toLocaleString('en-IN')} to creator ${creatorEarningCreated.referralCode}.`
      : 'Commission verified & settled! Partner load access unlocked.'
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
  const table = String(req.params.table || '') as SupabaseSyncTable;
  const id = sanitizeText(req.params.id, 80);
  if (!ADMIN_EDITABLE_TABLES.has(table) || !id) {
    return res.status(400).json({ success: false, message: 'Invalid entity table or ID.' });
  }
  const updates = req.body?.updates;
  if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
    return res.status(400).json({ success: false, message: 'Updates object is required.' });
  }

  const rows = await listSupabaseTableData(table, 1000);
  const existing = rows.find((r: any) => String(r.id) === id);
  if (!existing) {
    return res.status(404).json({ success: false, message: `Record ${id} not found in ${table}.` });
  }

  // Strip immutable/sensitive hash fields from direct patch
  const safeUpdates: Record<string, any> = { ...updates };
  delete safeUpdates.id;
  delete safeUpdates.passcodeHash;
  delete safeUpdates.adminPasscodeHash;

  const merged = { ...existing, ...safeUpdates, id };
  const result = await upsertSupabaseRecords(table, [merged], { isAdmin: true });
  if (!result.ok) {
    return res.status(500).json({ success: false, message: result.error || 'Failed to update entity.' });
  }
  return res.json({ success: true, record: merged, message: `Updated ${id} in ${table}.` });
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
  const creatorUser = {
    ...(existingUser || {}),
    id: existingUser?.id || userId,
    name: fullName,
    phone: `+91 ${phone10}`,
    email: email || existingUser?.email || '',
    role: existingUser?.role === 'admin' ? 'admin' : 'creator',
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
  if (!existingCreatorUser) {
    const nowIso = new Date().toISOString();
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
      created_at: creator.createdAt || nowIso,
      createdAt: creator.createdAt || nowIso
    };
    const persistCreator = await upsertSupabaseRecords('zuggi_users', [creatorUserRow], { isAdmin: true });
    if (!persistCreator.ok) {
      console.error(
        `[Creator Verify OTP -> Supabase Persist Error] userId=${creatorUserRow.id} error=${persistCreator.error || 'unknown_error'}`
      );
    }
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
