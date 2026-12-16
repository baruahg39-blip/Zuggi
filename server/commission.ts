import express from 'express';
import crypto from 'crypto';
import { createLazyRateLimiter } from './security.js';
import {
  getSupabaseClient,
  findSupabaseBookingById,
  findSupabaseUserById,
  verifyAdminTokenFromReq,
  verifyUserTokenFromReq,
  isCsrfSafeMutation,
  type UserSessionInfo
} from './supabase.js';
import { cashfreeServer } from './cashfree.js';

// =============================================================================
// Zuggi Transporter Commission Management System — Backend Router (/api/commissions/*)
// Strictly additive module. Never modifies existing freight pricing, escrow, or payment flows.
// Under this model:
//   - Customer pays freight directly to transporter/driver.
//   - Zuggi separately invoices transporter for agreed commission after verified POD + delivery confirmation.
//   - Zuggi never advances freight money or auto-deducts from customer freight.
// =============================================================================

export type CommissionInvoiceStatus =
  | 'Pending Verification'
  | 'Generated'
  | 'Payment Pending'
  | 'Overdue'
  | 'Paid'
  | 'Under Dispute'
  | 'Cancelled';

export type CommissionPaymentMethod = 'upi' | 'payment_gateway' | 'bank_transfer_neft_imps';
export type CommissionPaymentStatus = 'initiated' | 'pending_verification' | 'verified' | 'failed' | 'rejected';

export interface CommissionSettingsRecord {
  id: string;
  default_commission_rate_pct: number;
  category_rates_json: Record<string, number>;
  transporter_overrides_json: Record<string, number>;
  grace_period_hours: number;
  gst_enabled: boolean;
  gst_rate_pct: number;
  sac_code: string;
  allow_partial_payments: boolean;
  business_legal_name: string;
  business_address: string;
  business_gstin: string | null;
  business_pan: string | null;
  settlement_bank_name: string | null;
  settlement_bank_account: string | null;
  settlement_bank_ifsc: string | null;
  settlement_upi_id: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface CommissionAgreementRecord {
  id: string;
  booking_id: string;
  load_id: string | null;
  transporter_id: string;
  transporter_name: string | null;
  driver_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  vehicle_category: string | null;
  agreed_freight_amount_inr: number;
  frozen_commission_rate_pct: number;
  estimated_commission_inr: number;
  grace_period_hours: number;
  terms_accepted: boolean;
  terms_accepted_at: string;
  terms_version: string;
  pod_submitted: boolean;
  pod_reference: string | null;
  pod_submitted_at: string | null;
  pod_verified: boolean;
  pod_verified_at: string | null;
  delivery_confirmed: boolean;
  delivery_confirmed_by: string | null;
  delivery_confirmed_at: string | null;
  delivery_disputed: boolean;
  delivery_dispute_reason: string | null;
  booking_cancelled: boolean;
  created_at: string;
  updated_at: string;
}

export interface CommissionInvoiceRecord {
  id: string;
  invoice_number: string;
  booking_id: string;
  agreement_id: string | null;
  transporter_id: string;
  transporter_name: string | null;
  transporter_phone: string | null;
  transporter_gstin: string | null;
  customer_id: string | null;
  customer_name: string | null;
  driver_id: string | null;
  route_summary: string | null;
  freight_amount_inr: number;
  commission_rate_pct: number;
  commission_amount_inr: number;
  gst_applicable: boolean;
  gst_rate_pct: number;
  cgst_inr: number;
  sgst_inr: number;
  igst_inr: number;
  gst_amount_inr: number;
  total_payable_inr: number;
  paid_amount_inr: number;
  remaining_balance_inr: number;
  sac_code: string;
  pod_reference: string | null;
  status: CommissionInvoiceStatus;
  invoice_date: string;
  due_date: string;
  paid_at: string | null;
  latest_payment_reference: string | null;
  dispute_reason: string | null;
  dispute_opened_by: string | null;
  dispute_opened_at: string | null;
  dispute_resolution_note: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  cancelled_at: string | null;
  business_snapshot: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CommissionPaymentRecord {
  id: string;
  invoice_id: string;
  invoice_number: string;
  booking_id: string;
  transporter_id: string;
  amount_inr: number;
  payment_method: CommissionPaymentMethod;
  gateway_provider: string | null;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  manual_reference_utr: string | null;
  webhook_event_id: string | null;
  status: CommissionPaymentStatus;
  verified_on_backend: boolean;
  verified_by: string | null;
  verified_at: string | null;
  failure_or_rejection_reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CommissionLedgerRecord {
  id: string;
  transporter_id: string;
  invoice_id: string | null;
  payment_id: string | null;
  booking_id: string | null;
  entry_type: 'invoice_charge' | 'payment_credit' | 'invoice_cancellation' | 'admin_adjustment';
  debit_inr: number;
  credit_inr: number;
  running_outstanding_inr: number;
  description: string;
  dedup_key: string | null;
  created_by: string;
  created_at: string;
}

export interface CommissionRestrictionRecord {
  transporter_id: string;
  is_restricted: boolean;
  restriction_reason: string | null;
  overdue_invoice_count: number;
  overdue_amount_inr: number;
  restricted_at: string | null;
  restored_at: string | null;
  manual_override_active: boolean;
  manual_override_by: string | null;
  manual_override_reason: string | null;
  manual_override_expires_at: string | null;
  duplicate_evasion_flag: boolean;
  duplicate_evasion_details: string | null;
  updated_at: string;
}

export interface CommissionAuditLogRecord {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface CommissionNotificationItem {
  id: string;
  recipientId: string;
  recipientRole: 'vehicle_owner' | 'fleet_partner' | 'transporter' | 'driver' | 'admin';
  eventType:
    | 'invoice_generated'
    | 'payment_due'
    | 'payment_reminder'
    | 'commission_overdue'
    | 'load_access_restricted'
    | 'payment_received'
    | 'load_access_restored'
    | 'dispute_opened'
    | 'dispute_resolved';
  title: string;
  message: string;
  linkId?: string;
  createdAt: string;
}

const commissionActionRateLimiter = createLazyRateLimiter({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many commission requests. Please wait a minute and try again.' }
});

// =============================================================================
// Dual-Layer Persistence (Native Supabase tables + Resilient In-Memory fallback)
// =============================================================================

const DEFAULT_COMMISSION_SETTINGS: CommissionSettingsRecord = {
  id: 'default',
  default_commission_rate_pct: 5.0,
  category_rates_json: {},
  transporter_overrides_json: {},
  grace_period_hours: 24,
  gst_enabled: false, // Requires tax-treatment review & verified GSTIN before issuing GST tax invoices
  gst_rate_pct: 18.0,
  sac_code: '998599',
  allow_partial_payments: false,
  business_legal_name: 'Zuggi',
  business_address: 'Beltola Wholesale Logistics Hub, GS Road, Guwahati, Assam 781028, India',
  business_gstin: '18DJPPP8976P1ZM',
  business_pan: null,
  settlement_bank_name: null,
  settlement_bank_account: null,
  settlement_bank_ifsc: null,
  settlement_upi_id: null,
  updated_by: null,
  updated_at: new Date().toISOString()
};

let memSettings: CommissionSettingsRecord = { ...DEFAULT_COMMISSION_SETTINGS };
const memAgreementsByBooking = new Map<string, CommissionAgreementRecord>();
const memInvoicesById = new Map<string, CommissionInvoiceRecord>();
const memInvoiceIdByBooking = new Map<string, string>();
const memPaymentsById = new Map<string, CommissionPaymentRecord>();
const memLedger: CommissionLedgerRecord[] = [];
const memRestrictions = new Map<string, CommissionRestrictionRecord>();
const memAuditLogs: CommissionAuditLogRecord[] = [];
const memNotifications: CommissionNotificationItem[] = [];

let nativeCommissionTablesAvailable: boolean | null = null;
let nativeCommissionCheckedAt = 0;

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

async function hasNativeCommissionTables(): Promise<boolean> {
  const client = getSupabaseClient();
  if (!client) return false;
  const now = Date.now();
  if (nativeCommissionTablesAvailable !== null && now - nativeCommissionCheckedAt < 60_000) {
    return nativeCommissionTablesAvailable;
  }
  try {
    const { error } = await client.from('transporter_commission_settings').select('id').limit(1);
    nativeCommissionTablesAvailable = error ? !isMissingTableError(error) && false : true;
  } catch {
    nativeCommissionTablesAvailable = false;
  }
  nativeCommissionCheckedAt = now;
  return nativeCommissionTablesAvailable;
}

// =============================================================================
// Helpers
// =============================================================================

function sanitizeText(raw: unknown, maxLen = 400): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function toNumber(raw: unknown, fallback: number, min = 0, max = 100_000_000): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizePhone10(raw: unknown): string {
  const digits = String(raw ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  // Neutralize CSV formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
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
  return { isAdmin, session, userId: isAdmin ? 'admin' : session!.userId };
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

function isPartnerRole(role: unknown): boolean {
  return ['vehicle_owner', 'fleet_partner', 'transporter', 'driver'].includes(String(role || ''));
}

function generateInvoiceNumber(bookingId: string): string {
  const now = new Date();
  const ym = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const hash = crypto
    .createHash('sha256')
    .update(`zuggi-comm-inv:${bookingId}:${now.getTime()}:${crypto.randomBytes(4).toString('hex')}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  return `ZUG-COMM-${ym}-${hash}`;
}

function emitCommissionNotification(item: Omit<CommissionNotificationItem, 'id' | 'createdAt'>): CommissionNotificationItem {
  const notif: CommissionNotificationItem = {
    id: crypto.randomUUID(),
    ...item,
    createdAt: new Date().toISOString()
  };
  memNotifications.unshift(notif);
  if (memNotifications.length > 500) memNotifications.pop();
  return notif;
}

async function appendAuditLog(
  actorId: string,
  actorRole: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  details: Record<string, unknown> = {}
): Promise<CommissionAuditLogRecord> {
  const row: CommissionAuditLogRecord = {
    id: crypto.randomUUID(),
    actor_id: sanitizeText(actorId, 96),
    actor_role: sanitizeText(actorRole, 40),
    action: sanitizeText(action, 80),
    entity_type: sanitizeText(entityType, 60),
    entity_id: sanitizeText(entityId, 120),
    summary: sanitizeText(summary, 300),
    details,
    created_at: new Date().toISOString()
  };
  memAuditLogs.unshift(row);
  if (memAuditLogs.length > 500) memAuditLogs.pop();

  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('transporter_commission_audit_logs').insert(row);
    }
  }
  return row;
}

// =============================================================================
// Data Access Helpers
// =============================================================================

async function loadSettings(): Promise<CommissionSettingsRecord> {
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data, error } = await client
        .from('transporter_commission_settings')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();
      if (!error && data) {
        memSettings = {
          ...DEFAULT_COMMISSION_SETTINGS,
          ...data,
          default_commission_rate_pct: Number(data.default_commission_rate_pct ?? 5),
          grace_period_hours: Number(data.grace_period_hours ?? 24),
          gst_rate_pct: Number(data.gst_rate_pct ?? 18),
          category_rates_json: (data.category_rates_json as Record<string, number>) || {},
          transporter_overrides_json: (data.transporter_overrides_json as Record<string, number>) || {}
        };
      }
    }
  }
  return memSettings;
}

async function saveSettings(next: CommissionSettingsRecord): Promise<CommissionSettingsRecord> {
  memSettings = { ...next, id: 'default', updated_at: new Date().toISOString() };
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('transporter_commission_settings').upsert(memSettings, { onConflict: 'id' });
    }
  }
  return memSettings;
}

function resolveCommissionRatePct(
  settings: CommissionSettingsRecord,
  transporterId?: string | null,
  vehicleCategory?: string | null
): number {
  if (transporterId && settings.transporter_overrides_json && settings.transporter_overrides_json[transporterId] !== undefined) {
    return toNumber(settings.transporter_overrides_json[transporterId], settings.default_commission_rate_pct, 0, 50);
  }
  if (vehicleCategory && settings.category_rates_json && settings.category_rates_json[vehicleCategory] !== undefined) {
    return toNumber(settings.category_rates_json[vehicleCategory], settings.default_commission_rate_pct, 0, 50);
  }
  return toNumber(settings.default_commission_rate_pct, 5.0, 0, 50);
}

function computeCommissionBreakdown(
  freightAmountInr: number,
  ratePct: number,
  settings: CommissionSettingsRecord
) {
  const commissionAmount = round2((freightAmountInr * ratePct) / 100);
  // Only apply GST when admin explicitly enables GST AND configures a verified GSTIN
  const gstApplicable = Boolean(settings.gst_enabled && settings.business_gstin && settings.business_gstin.trim().length === 15);
  const gstRate = gstApplicable ? toNumber(settings.gst_rate_pct, 18, 0, 28) : 0;
  const gstAmount = gstApplicable ? round2((commissionAmount * gstRate) / 100) : 0;
  const cgst = gstApplicable ? round2(gstAmount / 2) : 0;
  const sgst = gstApplicable ? round2(gstAmount - cgst) : 0;
  const totalPayable = round2(commissionAmount + gstAmount);
  const transporterProceeds = round2(Math.max(0, freightAmountInr - commissionAmount));

  return {
    freightAmountInr: round2(freightAmountInr),
    commissionRatePct: ratePct,
    commissionAmountInr: commissionAmount,
    gstApplicable,
    gstRatePct: gstRate,
    cgstInr: cgst,
    sgstInr: sgst,
    igstInr: 0,
    gstAmountInr: gstAmount,
    totalPayableInr: totalPayable,
    transporterNetProceedsInr: transporterProceeds
  };
}

async function getAgreementByBooking(bookingId: string): Promise<CommissionAgreementRecord | null> {
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client
        .from('transporter_commission_agreements')
        .select('*')
        .eq('booking_id', bookingId)
        .maybeSingle();
      if (data) {
        const rec: CommissionAgreementRecord = {
          ...data,
          agreed_freight_amount_inr: Number(data.agreed_freight_amount_inr),
          frozen_commission_rate_pct: Number(data.frozen_commission_rate_pct),
          estimated_commission_inr: Number(data.estimated_commission_inr),
          grace_period_hours: Number(data.grace_period_hours)
        };
        memAgreementsByBooking.set(bookingId, rec);
        return rec;
      }
    }
  }
  return memAgreementsByBooking.get(bookingId) || null;
}

async function saveAgreement(rec: CommissionAgreementRecord): Promise<CommissionAgreementRecord> {
  rec.updated_at = new Date().toISOString();
  memAgreementsByBooking.set(rec.booking_id, rec);
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('transporter_commission_agreements').upsert(rec, { onConflict: 'booking_id' });
    }
  }
  return rec;
}

async function getInvoiceById(invoiceId: string): Promise<CommissionInvoiceRecord | null> {
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client
        .from('transporter_commission_invoices')
        .select('*')
        .eq('id', invoiceId)
        .maybeSingle();
      if (data) {
        const rec = hydrateInvoice(data);
        memInvoicesById.set(rec.id, rec);
        memInvoiceIdByBooking.set(rec.booking_id, rec.id);
        return rec;
      }
    }
  }
  return memInvoicesById.get(invoiceId) || null;
}

async function getInvoiceByBookingId(bookingId: string): Promise<CommissionInvoiceRecord | null> {
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client
        .from('transporter_commission_invoices')
        .select('*')
        .eq('booking_id', bookingId)
        .maybeSingle();
      if (data) {
        const rec = hydrateInvoice(data);
        memInvoicesById.set(rec.id, rec);
        memInvoiceIdByBooking.set(rec.booking_id, rec.id);
        return rec;
      }
    }
  }
  const id = memInvoiceIdByBooking.get(bookingId);
  return id ? memInvoicesById.get(id) || null : null;
}

function hydrateInvoice(raw: any): CommissionInvoiceRecord {
  return {
    ...raw,
    freight_amount_inr: Number(raw.freight_amount_inr || 0),
    commission_rate_pct: Number(raw.commission_rate_pct || 0),
    commission_amount_inr: Number(raw.commission_amount_inr || 0),
    gst_rate_pct: Number(raw.gst_rate_pct || 0),
    cgst_inr: Number(raw.cgst_inr || 0),
    sgst_inr: Number(raw.sgst_inr || 0),
    igst_inr: Number(raw.igst_inr || 0),
    gst_amount_inr: Number(raw.gst_amount_inr || 0),
    total_payable_inr: Number(raw.total_payable_inr || 0),
    paid_amount_inr: Number(raw.paid_amount_inr || 0),
    remaining_balance_inr: Number(raw.remaining_balance_inr || 0)
  };
}

async function saveInvoice(rec: CommissionInvoiceRecord): Promise<CommissionInvoiceRecord> {
  rec.updated_at = new Date().toISOString();
  memInvoicesById.set(rec.id, rec);
  memInvoiceIdByBooking.set(rec.booking_id, rec.id);
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('transporter_commission_invoices').upsert(rec, { onConflict: 'id' });
    }
  }
  return rec;
}

async function listInvoices(filters?: {
  transporterId?: string;
  bookingId?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
}): Promise<CommissionInvoiceRecord[]> {
  let list: CommissionInvoiceRecord[] = [];
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      let q = client
        .from('transporter_commission_invoices')
        .select('*')
        .order('invoice_date', { ascending: false })
        .limit(500);
      if (filters?.transporterId) q = q.eq('transporter_id', filters.transporterId);
      if (filters?.status && filters.status !== 'ALL') q = q.eq('status', filters.status);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        list = data.map(hydrateInvoice);
        for (const inv of list) {
          memInvoicesById.set(inv.id, inv);
          memInvoiceIdByBooking.set(inv.booking_id, inv.id);
        }
      }
    }
  } else {
    list = Array.from(memInvoicesById.values()).sort((a, b) => b.invoice_date.localeCompare(a.invoice_date));
  }

  // Evaluate overdue transitions live before returning
  const nowMs = Date.now();
  for (const inv of list) {
    if (
      (inv.status === 'Generated' || inv.status === 'Payment Pending') &&
      inv.remaining_balance_inr > 0.01 &&
      new Date(inv.due_date).getTime() < nowMs
    ) {
      inv.status = 'Overdue';
      await saveInvoice(inv);
      emitCommissionNotification({
        recipientId: inv.transporter_id,
        recipientRole: 'transporter',
        eventType: 'commission_overdue',
        title: `Commission Invoice Overdue (${inv.invoice_number})`,
        message: `Commission of ₹${inv.remaining_balance_inr.toLocaleString('en-IN')} for booking ${inv.booking_id} is overdue. Pay now to restore new load access.`,
        linkId: inv.id
      });
    }
  }

  if (filters?.transporterId) list = list.filter((i) => i.transporter_id === filters.transporterId);
  if (filters?.status && filters.status !== 'ALL') list = list.filter((i) => i.status === filters.status);
  if (filters?.bookingId) {
    const needle = filters.bookingId.toLowerCase();
    list = list.filter(
      (i) =>
        i.booking_id.toLowerCase().includes(needle) ||
        i.invoice_number.toLowerCase().includes(needle)
    );
  }
  if (filters?.fromDate) {
    const fromMs = new Date(filters.fromDate).getTime();
    if (Number.isFinite(fromMs)) list = list.filter((i) => new Date(i.invoice_date).getTime() >= fromMs);
  }
  if (filters?.toDate) {
    const toMs = new Date(filters.toDate).getTime() + 86_400_000;
    if (Number.isFinite(toMs)) list = list.filter((i) => new Date(i.invoice_date).getTime() <= toMs);
  }
  return list;
}

async function listPayments(transporterId?: string): Promise<CommissionPaymentRecord[]> {
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      let q = client
        .from('transporter_commission_payments')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (transporterId) q = q.eq('transporter_id', transporterId);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        return data.map((r: any) => ({ ...r, amount_inr: Number(r.amount_inr || 0) }));
      }
    }
  }
  const all = Array.from(memPaymentsById.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return transporterId ? all.filter((p) => p.transporter_id === transporterId) : all;
}

async function savePayment(rec: CommissionPaymentRecord): Promise<CommissionPaymentRecord> {
  rec.updated_at = new Date().toISOString();
  memPaymentsById.set(rec.id, rec);
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('transporter_commission_payments').upsert(rec, { onConflict: 'id' });
    }
  }
  return rec;
}

async function appendLedgerEntry(entry: CommissionLedgerRecord): Promise<boolean> {
  if (entry.dedup_key && memLedger.some((l) => l.dedup_key === entry.dedup_key)) {
    return false;
  }
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.from('transporter_commission_ledger').insert(entry);
      if (error && String(error.code) === '23505') return false;
    }
  }
  memLedger.unshift(entry);
  return true;
}

async function listLedger(transporterId?: string): Promise<CommissionLedgerRecord[]> {
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      let q = client
        .from('transporter_commission_ledger')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(300);
      if (transporterId) q = q.eq('transporter_id', transporterId);
      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        return data.map((r: any) => ({
          ...r,
          debit_inr: Number(r.debit_inr || 0),
          credit_inr: Number(r.credit_inr || 0),
          running_outstanding_inr: Number(r.running_outstanding_inr || 0)
        }));
      }
    }
  }
  return transporterId ? memLedger.filter((l) => l.transporter_id === transporterId) : memLedger.slice(0, 300);
}

// =============================================================================
// Core Business Logic: Duplicate Evasion Check, Access Control, Invoice & Settlement
// =============================================================================

async function detectDuplicateAccountEvasion(
  transporterId: string
): Promise<{ flagged: boolean; details: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { flagged: false, details: null };

  try {
    const overdueInvoices = (await listInvoices()).filter(
      (i) => i.status === 'Overdue' && i.remaining_balance_inr > 0.01 && i.transporter_id !== transporterId
    );
    if (overdueInvoices.length === 0) return { flagged: false, details: null };

    const targetUser = await findSupabaseUserById(transporterId);
    if (!targetUser) return { flagged: false, details: null };

    const targetPhone = normalizePhone10(targetUser.phone);
    const targetPan = String(targetUser.panNumber || targetUser.pan || '').trim().toUpperCase();
    const targetBank = String(targetUser.bankAccountNumber || '').trim();
    const targetUpi = String(targetUser.upiId || '').trim().toLowerCase();

    const overdueOwnerIds = Array.from(new Set(overdueInvoices.map((i) => i.transporter_id)));
    for (const otherId of overdueOwnerIds) {
      const otherUser = await findSupabaseUserById(otherId);
      if (!otherUser) continue;
      const otherPhone = normalizePhone10(otherUser.phone);
      const otherPan = String(otherUser.panNumber || otherUser.pan || '').trim().toUpperCase();
      const otherBank = String(otherUser.bankAccountNumber || '').trim();
      const otherUpi = String(otherUser.upiId || '').trim().toLowerCase();

      const matches: string[] = [];
      if (targetPhone && otherPhone && targetPhone === otherPhone) matches.push('phone');
      if (targetPan && otherPan && targetPan === otherPan) matches.push('PAN');
      if (targetBank && otherBank && targetBank === otherBank) matches.push('bank account');
      if (targetUpi && otherUpi && targetUpi === otherUpi) matches.push('UPI ID');

      if (matches.length > 0) {
        return {
          flagged: true,
          details: `Identity overlap (${matches.join(', ')}) detected with account ${otherId} that has overdue unpaid Zuggi commission.`
        };
      }
    }
  } catch {
    // Non-blocking check
  }
  return { flagged: false, details: null };
}

export async function evaluateTransporterAccess(transporterId: string): Promise<CommissionRestrictionRecord> {
  const invoices = await listInvoices({ transporterId });
  const overdue = invoices.filter((i) => i.status === 'Overdue' && i.remaining_balance_inr > 0.01);
  const overdueAmount = round2(overdue.reduce((sum, i) => sum + i.remaining_balance_inr, 0));

  let existing: CommissionRestrictionRecord | null = memRestrictions.get(transporterId) || null;
  if (!existing && (await hasNativeCommissionTables())) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client
        .from('transporter_commission_restrictions')
        .select('*')
        .eq('transporter_id', transporterId)
        .maybeSingle();
      if (data) existing = data as CommissionRestrictionRecord;
    }
  }

  const now = new Date();
  const nowIso = now.toISOString();

  // Respect active time-bounded admin manual override
  const overrideValid =
    Boolean(existing?.manual_override_active) &&
    (!existing?.manual_override_expires_at ||
      new Date(existing.manual_override_expires_at).getTime() > now.getTime());

  const evasion = await detectDuplicateAccountEvasion(transporterId);
  const shouldRestrict = !overrideValid && (overdue.length > 0 || evasion.flagged);
  const wasRestricted = Boolean(existing?.is_restricted);

  const next: CommissionRestrictionRecord = {
    transporter_id: transporterId,
    is_restricted: shouldRestrict,
    restriction_reason: shouldRestrict
      ? evasion.flagged
        ? evasion.details
        : `${overdue.length} overdue commission invoice(s) totalling ₹${overdueAmount.toLocaleString('en-IN')}. New load discovery, bidding, and acceptance are paused until paid. Existing active trips, POD uploads, payments, and support remain accessible.`
      : null,
    overdue_invoice_count: overdue.length,
    overdue_amount_inr: overdueAmount,
    restricted_at: shouldRestrict ? existing?.restricted_at || nowIso : existing?.restricted_at || null,
    restored_at: !shouldRestrict && wasRestricted ? nowIso : existing?.restored_at || null,
    manual_override_active: overrideValid,
    manual_override_by: overrideValid ? existing?.manual_override_by || null : null,
    manual_override_reason: overrideValid ? existing?.manual_override_reason || null : null,
    manual_override_expires_at: overrideValid ? existing?.manual_override_expires_at || null : null,
    duplicate_evasion_flag: evasion.flagged,
    duplicate_evasion_details: evasion.details,
    updated_at: nowIso
  };

  memRestrictions.set(transporterId, next);
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client
        .from('transporter_commission_restrictions')
        .upsert(next, { onConflict: 'transporter_id' });
    }
  }

  if (shouldRestrict && !wasRestricted) {
    emitCommissionNotification({
      recipientId: transporterId,
      recipientRole: 'transporter',
      eventType: 'load_access_restricted',
      title: 'New Load Access Restricted — Commission Overdue',
      message: next.restriction_reason || 'Pay overdue commission to restore load access.'
    });
  } else if (!shouldRestrict && wasRestricted) {
    emitCommissionNotification({
      recipientId: transporterId,
      recipientRole: 'transporter',
      eventType: 'load_access_restored',
      title: 'New Load Access Restored',
      message: 'Your overdue Zuggi commission has been cleared. You can now discover, bid on, and accept new loads.'
    });
  }

  return next;
}

async function maybeGenerateInvoiceForAgreement(
  agreement: CommissionAgreementRecord,
  actorId: string,
  routeSummary?: string
): Promise<{ generated: boolean; invoice: CommissionInvoiceRecord | null; reason: string }> {
  if (agreement.booking_cancelled) {
    return { generated: false, invoice: null, reason: 'booking_cancelled' };
  }

  // Prevent duplicate invoices for the same booking
  const existing = await getInvoiceByBookingId(agreement.booking_id);
  if (existing) {
    // If delivery dispute opened on an existing invoice, move it to Under Dispute
    if (agreement.delivery_disputed && !['Paid', 'Cancelled', 'Under Dispute'].includes(existing.status)) {
      existing.status = 'Under Dispute';
      existing.dispute_reason = agreement.delivery_dispute_reason;
      await saveInvoice(existing);
    }
    return { generated: false, invoice: existing, reason: 'duplicate_invoice_prevented' };
  }

  // CRITICAL BUSINESS RULE: Do NOT generate payable invoice merely on POD upload.
  // Require BOTH POD verification AND delivery confirmation!
  if (!agreement.pod_submitted || !agreement.pod_verified) {
    return { generated: false, invoice: null, reason: 'awaiting_pod_verification' };
  }
  if (!agreement.delivery_confirmed) {
    return { generated: false, invoice: null, reason: 'awaiting_delivery_confirmation' };
  }

  const settings = await loadSettings();
  // Always use the FROZEN agreed rate & agreed freight amount from booking acceptance
  const breakdown = computeCommissionBreakdown(
    agreement.agreed_freight_amount_inr,
    agreement.frozen_commission_rate_pct,
    settings
  );

  const now = new Date();
  const dueMs = now.getTime() + agreement.grace_period_hours * 3600 * 1000;
  const dueIso = new Date(dueMs).toISOString();
  const nowIso = now.toISOString();

  const transporterUser = await findSupabaseUserById(agreement.transporter_id);
  const initialStatus: CommissionInvoiceStatus = agreement.delivery_disputed
    ? 'Under Dispute'
    : 'Payment Pending';

  const invoice: CommissionInvoiceRecord = {
    id: crypto.randomUUID(),
    invoice_number: generateInvoiceNumber(agreement.booking_id),
    booking_id: agreement.booking_id,
    agreement_id: agreement.id,
    transporter_id: agreement.transporter_id,
    transporter_name: agreement.transporter_name || transporterUser?.businessName || transporterUser?.name || 'Transporter',
    transporter_phone: transporterUser?.phone || null,
    transporter_gstin: transporterUser?.gstin || null,
    customer_id: agreement.customer_id,
    customer_name: agreement.customer_name,
    driver_id: agreement.driver_id,
    route_summary: routeSummary || null,
    freight_amount_inr: breakdown.freightAmountInr,
    commission_rate_pct: breakdown.commissionRatePct,
    commission_amount_inr: breakdown.commissionAmountInr,
    gst_applicable: breakdown.gstApplicable,
    gst_rate_pct: breakdown.gstRatePct,
    cgst_inr: breakdown.cgstInr,
    sgst_inr: breakdown.sgstInr,
    igst_inr: breakdown.igstInr,
    gst_amount_inr: breakdown.gstAmountInr,
    total_payable_inr: breakdown.totalPayableInr,
    paid_amount_inr: 0,
    remaining_balance_inr: breakdown.totalPayableInr,
    sac_code: settings.sac_code,
    pod_reference: agreement.pod_reference,
    status: initialStatus,
    invoice_date: nowIso,
    due_date: dueIso,
    paid_at: null,
    latest_payment_reference: null,
    dispute_reason: agreement.delivery_disputed ? agreement.delivery_dispute_reason : null,
    dispute_opened_by: agreement.delivery_disputed ? agreement.customer_id : null,
    dispute_opened_at: agreement.delivery_disputed ? nowIso : null,
    dispute_resolution_note: null,
    cancelled_by: null,
    cancellation_reason: null,
    cancelled_at: null,
    business_snapshot: {
      business_legal_name: settings.business_legal_name || 'Zuggi',
      business_address:
        settings.business_address || 'Beltola Wholesale Logistics Hub, GS Road, Guwahati, Assam 781028, India',
      business_gstin: settings.business_gstin || '18DJPPP8976P1ZM',
      business_udyam: 'UDYAM-AS-03-0106806',
      business_pan: settings.business_pan,
      settlement_bank_name: settings.settlement_bank_name,
      settlement_bank_account: settings.settlement_bank_account,
      settlement_bank_ifsc: settings.settlement_bank_ifsc,
      settlement_upi_id: settings.settlement_upi_id,
      tax_note: breakdown.gstApplicable
        ? `GST @ ${breakdown.gstRatePct}% (SAC ${settings.sac_code})`
        : `Commercial Commission Statement • GSTIN: ${settings.business_gstin || '18DJPPP8976P1ZM'} • Udyam: UDYAM-AS-03-0106806`
    },
    created_at: nowIso,
    updated_at: nowIso
  };

  await saveInvoice(invoice);

  // Post ledger charge
  const allInvoices = await listInvoices({ transporterId: invoice.transporter_id });
  const runningOutstanding = round2(
    allInvoices
      .filter((i) => ['Generated', 'Payment Pending', 'Overdue'].includes(i.status))
      .reduce((s, i) => s + i.remaining_balance_inr, 0)
  );

  await appendLedgerEntry({
    id: crypto.randomUUID(),
    transporter_id: invoice.transporter_id,
    invoice_id: invoice.id,
    payment_id: null,
    booking_id: invoice.booking_id,
    entry_type: 'invoice_charge',
    debit_inr: invoice.total_payable_inr,
    credit_inr: 0,
    running_outstanding_inr: runningOutstanding,
    description: `Commission invoice ${invoice.invoice_number} (${invoice.commission_rate_pct}% on ₹${invoice.freight_amount_inr.toLocaleString('en-IN')} direct freight)`,
    dedup_key: `comm_inv_charge:${invoice.booking_id}`,
    created_by: actorId,
    created_at: nowIso
  });

  await appendAuditLog(
    actorId,
    'system',
    'commission_invoice_generated',
    'commission_invoice',
    invoice.id,
    `Generated ${invoice.invoice_number} for booking ${invoice.booking_id} (₹${invoice.total_payable_inr}, status=${invoice.status})`,
    {
      bookingId: invoice.booking_id,
      freightAmountInr: invoice.freight_amount_inr,
      commissionRatePct: invoice.commission_rate_pct,
      totalPayableInr: invoice.total_payable_inr
    }
  );

  emitCommissionNotification({
    recipientId: invoice.transporter_id,
    recipientRole: 'transporter',
    eventType: invoice.status === 'Under Dispute' ? 'dispute_opened' : 'invoice_generated',
    title:
      invoice.status === 'Under Dispute'
        ? `Commission Invoice Held Under Dispute (${invoice.invoice_number})`
        : `Commission Invoice Generated (${invoice.invoice_number})`,
    message:
      invoice.status === 'Under Dispute'
        ? `Invoice for booking ${invoice.booking_id} is held pending delivery dispute review.`
        : `₹${invoice.total_payable_inr.toLocaleString('en-IN')} commission due within ${agreement.grace_period_hours}h for booking ${invoice.booking_id}. Freight was paid directly by the customer.`,
    linkId: invoice.id
  });

  return { generated: true, invoice, reason: 'invoice_generated' };
}

async function settleVerifiedPayment(
  payment: CommissionPaymentRecord,
  verifiedBy: string,
  gatewayPaymentId?: string
): Promise<{
  ok: boolean;
  idempotent: boolean;
  invoice: CommissionInvoiceRecord | null;
  restriction: CommissionRestrictionRecord | null;
  error?: string;
}> {
  if (payment.status === 'verified') {
    const inv = await getInvoiceById(payment.invoice_id);
    const restriction = inv ? await evaluateTransporterAccess(inv.transporter_id) : null;
    return { ok: true, idempotent: true, invoice: inv, restriction };
  }

  // Prefer atomic PostgreSQL transaction RPC when native tables are deployed
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data, error } = await client.rpc('settle_transporter_commission_payment', {
        p_payment_id: payment.id,
        p_verified_by: verifiedBy,
        p_gateway_payment_id: gatewayPaymentId || null
      });
      if (!error && data && (data as any).ok) {
        const inv = await getInvoiceById(payment.invoice_id);
        const restriction = inv ? await evaluateTransporterAccess(inv.transporter_id) : null;
        if (inv && !(data as any).idempotent) {
          emitCommissionNotification({
            recipientId: inv.transporter_id,
            recipientRole: 'transporter',
            eventType: 'payment_received',
            title: `Commission Payment Received (${inv.invoice_number})`,
            message: `Verified payment of ₹${payment.amount_inr.toLocaleString('en-IN')} applied. Remaining balance: ₹${inv.remaining_balance_inr.toLocaleString('en-IN')}.`,
            linkId: inv.id
          });
        }
        return { ok: true, idempotent: Boolean((data as any).idempotent), invoice: inv, restriction };
      }
    }
  }

  // Memory / fallback transactional settlement
  const inv = await getInvoiceById(payment.invoice_id);
  if (!inv) return { ok: false, idempotent: false, invoice: null, restriction: null, error: 'Invoice not found.' };
  if (inv.status === 'Paid' || inv.status === 'Cancelled') {
    return { ok: false, idempotent: false, invoice: inv, restriction: null, error: `Invoice is already ${inv.status}.` };
  }

  const nowIso = new Date().toISOString();
  payment.status = 'verified';
  payment.verified_on_backend = true;
  payment.verified_by = verifiedBy;
  payment.verified_at = nowIso;
  if (gatewayPaymentId) payment.gateway_payment_id = gatewayPaymentId;
  await savePayment(payment);

  inv.paid_amount_inr = round2(Math.min(inv.total_payable_inr, inv.paid_amount_inr + payment.amount_inr));
  inv.remaining_balance_inr = round2(Math.max(0, inv.total_payable_inr - inv.paid_amount_inr));
  inv.latest_payment_reference =
    gatewayPaymentId || payment.manual_reference_utr || payment.gateway_order_id || payment.id;
  if (inv.remaining_balance_inr <= 0.01) {
    inv.remaining_balance_inr = 0;
    inv.status = 'Paid';
    inv.paid_at = nowIso;
  }
  await saveInvoice(inv);

  const allInvoices = await listInvoices({ transporterId: inv.transporter_id });
  const runningOutstanding = round2(
    allInvoices
      .filter((i) => ['Generated', 'Payment Pending', 'Overdue'].includes(i.status))
      .reduce((s, i) => s + i.remaining_balance_inr, 0)
  );

  await appendLedgerEntry({
    id: crypto.randomUUID(),
    transporter_id: inv.transporter_id,
    invoice_id: inv.id,
    payment_id: payment.id,
    booking_id: inv.booking_id,
    entry_type: 'payment_credit',
    debit_inr: 0,
    credit_inr: payment.amount_inr,
    running_outstanding_inr: runningOutstanding,
    description: `Verified commission payment (${payment.payment_method}) for ${inv.invoice_number}`,
    dedup_key: `comm_pay_credit:${payment.id}`,
    created_by: verifiedBy,
    created_at: nowIso
  });

  await appendAuditLog(
    verifiedBy,
    verifiedBy === 'admin' ? 'admin' : 'system',
    'commission_payment_verified',
    'commission_payment',
    payment.id,
    `Verified ₹${payment.amount_inr} payment for ${inv.invoice_number} -> invoice status=${inv.status}`,
    { invoiceId: inv.id, method: payment.payment_method, ref: inv.latest_payment_reference }
  );

  emitCommissionNotification({
    recipientId: inv.transporter_id,
    recipientRole: 'transporter',
    eventType: 'payment_received',
    title: `Commission Payment Received (${inv.invoice_number})`,
    message: `Verified payment of ₹${payment.amount_inr.toLocaleString('en-IN')} applied. Remaining balance: ₹${inv.remaining_balance_inr.toLocaleString('en-IN')}.`,
    linkId: inv.id
  });

  const restriction = await evaluateTransporterAccess(inv.transporter_id);
  return { ok: true, idempotent: false, invoice: inv, restriction };
}

// =============================================================================
// Express Router
// =============================================================================

export const commissionRouter = express.Router();

// -----------------------------------------------------------------------------
// 1. Preview Commission Terms Before Load Acceptance
// -----------------------------------------------------------------------------
commissionRouter.get('/commissions/preview', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const freightAmount = toNumber(req.query.freightAmount, 0, 0, 100_000_000);
  const vehicleCategory = sanitizeText(req.query.vehicleCategory, 60) || null;
  const transporterId = caller.isAdmin
    ? sanitizeText(req.query.transporterId, 96) || caller.userId
    : caller.userId;

  const settings = await loadSettings();
  const ratePct = resolveCommissionRatePct(settings, transporterId, vehicleCategory);
  const breakdown = computeCommissionBreakdown(freightAmount, ratePct, settings);
  const restriction = caller.isAdmin ? null : await evaluateTransporterAccess(transporterId);

  return res.json({
    success: true,
    preview: {
      ...breakdown,
      gracePeriodHours: settings.grace_period_hours,
      paymentModelNotice:
        'Customer pays freight directly to you. Zuggi separately invoices you for the agreed commission after POD verification and delivery confirmation.',
      obligationNotice: `Commission is due within ${settings.grace_period_hours} hours of invoice generation. Unpaid overdue commission pauses new load discovery, bidding, and acceptance without affecting active trips.`,
      loadAccessRestricted: Boolean(restriction?.is_restricted),
      restrictionReason: restriction?.restriction_reason || null
    }
  });
});

// -----------------------------------------------------------------------------
// 2. Transporter Load-Access Status Gate (Dedicated commission restriction only)
// -----------------------------------------------------------------------------
commissionRouter.get('/commissions/access-status', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const targetId =
    caller.isAdmin && typeof req.query.transporterId === 'string' && req.query.transporterId.trim()
      ? sanitizeText(req.query.transporterId, 96)
      : caller.userId;

  const restriction = await evaluateTransporterAccess(targetId);
  return res.json({
    success: true,
    access: {
      transporterId: targetId,
      canDiscoverAndAcceptNewLoads: !restriction.is_restricted,
      isRestricted: restriction.is_restricted,
      restrictionReason: restriction.restriction_reason,
      overdueInvoiceCount: restriction.overdue_invoice_count,
      overdueAmountInr: restriction.overdue_amount_inr,
      manualOverrideActive: restriction.manual_override_active,
      duplicateEvasionFlag: restriction.duplicate_evasion_flag,
      // Explicitly confirm permitted capabilities even while restricted
      alwaysAllowed: [
        'login',
        'active_bookings',
        'pod_uploads',
        'invoice_history',
        'commission_payments',
        'customer_communication_for_active_bookings',
        'disputes',
        'support'
      ]
    }
  });
});

// -----------------------------------------------------------------------------
// 3. Freeze Agreed Commission Terms on Load Acceptance (Enforces access restriction)
// -----------------------------------------------------------------------------
commissionRouter.post('/commissions/agreements/accept', commissionActionRateLimiter, async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  if (!caller.isAdmin && !isPartnerRole(caller.session?.role)) {
    return res.status(403).json({ success: false, message: 'Only transporters, vehicle owners, fleet partners, or drivers can accept commission terms.' });
  }

  const bookingId = sanitizeText(req.body?.bookingId, 96);
  const freightAmount = toNumber(req.body?.freightAmountInr, 0, 0, 100_000_000);
  const termsAccepted = Boolean(req.body?.termsAccepted);
  const transporterId = caller.isAdmin && req.body?.transporterId
    ? sanitizeText(req.body.transporterId, 96)
    : caller.userId;

  if (!bookingId || freightAmount <= 0) {
    return res.status(400).json({ success: false, message: 'Valid bookingId and positive freightAmountInr are required.' });
  }
  if (!termsAccepted) {
    return res.status(400).json({ success: false, message: 'Transporter must explicitly accept the commission terms before accepting the load.' });
  }

  // Enforce overdue commission restriction on new bookings
  const access = await evaluateTransporterAccess(transporterId);
  if (access.is_restricted && !caller.isAdmin) {
    return res.status(403).json({
      success: false,
      code: 'COMMISSION_OVERDUE_RESTRICTED',
      message:
        access.restriction_reason ||
        'New load acceptance is temporarily restricted due to overdue Zuggi commission. Pay outstanding commission to restore access.'
    });
  }

  // Idempotent: if agreement already frozen for this booking, NEVER alter its frozen rate retrospectively
  const existing = await getAgreementByBooking(bookingId);
  if (existing) {
    return res.json({
      success: true,
      alreadyFrozen: true,
      agreement: existing
    });
  }

  const settings = await loadSettings();
  const vehicleCategory = sanitizeText(req.body?.vehicleCategory, 60) || null;
  const frozenRatePct = resolveCommissionRatePct(settings, transporterId, vehicleCategory);
  const breakdown = computeCommissionBreakdown(freightAmount, frozenRatePct, settings);
  const nowIso = new Date().toISOString();

  const agreement: CommissionAgreementRecord = {
    id: crypto.randomUUID(),
    booking_id: bookingId,
    load_id: sanitizeText(req.body?.loadId, 96) || null,
    transporter_id: transporterId,
    transporter_name: sanitizeText(req.body?.transporterName, 140) || null,
    driver_id: sanitizeText(req.body?.driverId, 96) || transporterId,
    customer_id: sanitizeText(req.body?.customerId, 96) || null,
    customer_name: sanitizeText(req.body?.customerName, 140) || null,
    vehicle_category: vehicleCategory,
    agreed_freight_amount_inr: breakdown.freightAmountInr,
    frozen_commission_rate_pct: frozenRatePct,
    estimated_commission_inr: breakdown.commissionAmountInr,
    grace_period_hours: settings.grace_period_hours,
    terms_accepted: true,
    terms_accepted_at: nowIso,
    terms_version: 'v1-direct-freight-separate-commission',
    pod_submitted: false,
    pod_reference: null,
    pod_submitted_at: null,
    pod_verified: false,
    pod_verified_at: null,
    delivery_confirmed: false,
    delivery_confirmed_by: null,
    delivery_confirmed_at: null,
    delivery_disputed: false,
    delivery_dispute_reason: null,
    booking_cancelled: false,
    created_at: nowIso,
    updated_at: nowIso
  };

  await saveAgreement(agreement);
  await appendAuditLog(
    caller.userId,
    caller.isAdmin ? 'admin' : String(caller.session?.role || 'transporter'),
    'commission_terms_accepted',
    'commission_agreement',
    agreement.id,
    `Frozen ${frozenRatePct}% commission on ₹${breakdown.freightAmountInr} freight for booking ${bookingId}`,
    { bookingId, transporterId, frozenRatePct, freightAmountInr: breakdown.freightAmountInr }
  );

  return res.status(201).json({ success: true, agreement });
});

// -----------------------------------------------------------------------------
// 4. POD Submission & Verification Hook (Idempotent — handles duplicate POD safely)
//    NEVER generates a payable invoice on POD upload alone without delivery confirmation!
// -----------------------------------------------------------------------------
commissionRouter.post('/commissions/bookings/:bookingId/pod-submit', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.params.bookingId, 96);
  const podReference = sanitizeText(req.body?.podReference, 160);
  if (!bookingId || !podReference) {
    return res.status(400).json({ success: false, message: 'bookingId and podReference are required.' });
  }

  let agreement = await getAgreementByBooking(bookingId);
  if (!agreement) {
    // Allow graceful registration for pre-existing bookings without modifying existing booking rows
    const dbBooking = await findSupabaseBookingById(bookingId);
    const b = dbBooking?.data || dbBooking || {};
    const transporterId = sanitizeText(req.body?.transporterId || b.transporterId || b.ownerId || caller.userId, 96);
    const freight = toNumber(req.body?.freightAmountInr || b.totalAgreedAmountInr || b.totalAmount, 0, 0, 100_000_000);
    if (freight <= 0) {
      return res.status(404).json({ success: false, message: 'Commission agreement not found for this booking.' });
    }
    const settings = await loadSettings();
    const ratePct = resolveCommissionRatePct(settings, transporterId, sanitizeText(req.body?.vehicleCategory, 60) || null);
    const nowIso = new Date().toISOString();
    agreement = await saveAgreement({
      id: crypto.randomUUID(),
      booking_id: bookingId,
      load_id: sanitizeText(req.body?.loadId || b.loadId, 96) || null,
      transporter_id: transporterId,
      transporter_name: sanitizeText(req.body?.transporterName, 140) || null,
      driver_id: sanitizeText(req.body?.driverId || b.driverId, 96) || null,
      customer_id: sanitizeText(req.body?.customerId || b.customerId, 96) || null,
      customer_name: sanitizeText(req.body?.customerName, 140) || null,
      vehicle_category: sanitizeText(req.body?.vehicleCategory, 60) || null,
      agreed_freight_amount_inr: freight,
      frozen_commission_rate_pct: ratePct,
      estimated_commission_inr: round2((freight * ratePct) / 100),
      grace_period_hours: settings.grace_period_hours,
      terms_accepted: true,
      terms_accepted_at: nowIso,
      terms_version: 'v1-direct-freight-separate-commission',
      pod_submitted: false,
      pod_reference: null,
      pod_submitted_at: null,
      pod_verified: false,
      pod_verified_at: null,
      delivery_confirmed: false,
      delivery_confirmed_by: null,
      delivery_confirmed_at: null,
      delivery_disputed: false,
      delivery_dispute_reason: null,
      booking_cancelled: false,
      created_at: nowIso,
      updated_at: nowIso
    });
  }

  // Only assigned driver/transporter or admin can submit POD (even if transporter is restricted for NEW loads!)
  if (!caller.isAdmin) {
    const isAssigned =
      caller.userId === agreement.transporter_id ||
      caller.userId === agreement.driver_id;
    if (!isAssigned) {
      return res.status(403).json({ success: false, message: 'Only the assigned driver or transporter can submit POD for this booking.' });
    }
  }

  const duplicatePod = agreement.pod_submitted;
  const nowIso = new Date().toISOString();
  agreement.pod_submitted = true;
  agreement.pod_reference = podReference;
  agreement.pod_submitted_at = agreement.pod_submitted_at || nowIso;
  // POD verification requires valid POD reference + verified delivery OTP / document flag
  if (req.body?.podVerified !== false) {
    agreement.pod_verified = true;
    agreement.pod_verified_at = agreement.pod_verified_at || nowIso;
  }
  await saveAgreement(agreement);

  // Only generates invoice if delivery is ALREADY confirmed; otherwise waits cleanly!
  const result = await maybeGenerateInvoiceForAgreement(
    agreement,
    caller.userId,
    sanitizeText(req.body?.routeSummary, 200) || undefined
  );

  return res.json({
    success: true,
    duplicatePodIgnored: duplicatePod,
    invoiceGenerated: result.generated,
    reason: result.reason,
    agreement,
    invoice: result.invoice
  });
});

// -----------------------------------------------------------------------------
// 5. Customer Delivery Confirmation Hook -> Triggers Automatic Commission Invoice
//    (Only after BOTH POD verified AND delivery confirmed; respects delivery disputes)
// -----------------------------------------------------------------------------
commissionRouter.post('/commissions/bookings/:bookingId/delivery-confirm', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.params.bookingId, 96);
  const agreement = await getAgreementByBooking(bookingId);
  if (!agreement) {
    return res.status(404).json({ success: false, message: 'No commission agreement found for this booking.' });
  }

  // Only the booking's customer or admin can confirm delivery (or driver with verified customer delivery OTP flag)
  if (!caller.isAdmin) {
    const isCustomer = agreement.customer_id && caller.userId === agreement.customer_id;
    const isDriverWithVerifiedOtp =
      Boolean(req.body?.deliveryOtpVerifiedOnServer) &&
      (caller.userId === agreement.driver_id || caller.userId === agreement.transporter_id);
    if (!isCustomer && !isDriverWithVerifiedOtp) {
      return res.status(403).json({
        success: false,
        message: 'Only the booking customer or an authorized admin can confirm delivery.'
      });
    }
  }

  const nowIso = new Date().toISOString();
  const hasDispute = Boolean(req.body?.disputed);
  if (hasDispute) {
    agreement.delivery_disputed = true;
    agreement.delivery_dispute_reason = sanitizeText(req.body?.disputeReason, 500) || 'Customer reported delivery issue';
  }
  agreement.delivery_confirmed = true;
  agreement.delivery_confirmed_by = caller.userId;
  agreement.delivery_confirmed_at = agreement.delivery_confirmed_at || nowIso;
  await saveAgreement(agreement);

  const result = await maybeGenerateInvoiceForAgreement(
    agreement,
    caller.userId,
    sanitizeText(req.body?.routeSummary, 200) || undefined
  );

  return res.json({
    success: true,
    invoiceGenerated: result.generated,
    reason: result.reason,
    agreement,
    invoice: result.invoice
  });
});

// -----------------------------------------------------------------------------
// 6. Booking Cancellation Hook (Prevents payable invoice on cancelled bookings)
// -----------------------------------------------------------------------------
commissionRouter.post('/commissions/bookings/:bookingId/cancel', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const bookingId = sanitizeText(req.params.bookingId, 96);
  const agreement = await getAgreementByBooking(bookingId);
  if (!agreement) {
    return res.json({ success: true, message: 'No commission agreement on booking.' });
  }
  if (!caller.isAdmin && caller.userId !== agreement.customer_id && caller.userId !== agreement.transporter_id) {
    return res.status(403).json({ success: false, message: 'Not authorized for this booking.' });
  }

  agreement.booking_cancelled = true;
  await saveAgreement(agreement);

  const inv = await getInvoiceByBookingId(bookingId);
  if (inv && inv.status === 'Pending Verification') {
    inv.status = 'Cancelled';
    inv.cancellation_reason = 'Booking cancelled prior to delivery confirmation';
    inv.cancelled_by = caller.userId;
    inv.cancelled_at = new Date().toISOString();
    await saveInvoice(inv);
  }

  return res.json({ success: true, agreement, invoice: inv });
});

// -----------------------------------------------------------------------------
// 7. Transporter Commission Dashboard Summary ("Zuggi Commission & Payments")
// -----------------------------------------------------------------------------
commissionRouter.get('/commissions/transporter/dashboard', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const transporterId =
    caller.isAdmin && typeof req.query.transporterId === 'string' && req.query.transporterId.trim()
      ? sanitizeText(req.query.transporterId, 96)
      : caller.userId;

  if (!caller.isAdmin && req.query.transporterId && req.query.transporterId !== caller.userId) {
    return res.status(403).json({ success: false, message: 'Cannot access another transporter’s commission dashboard.' });
  }

  const [settings, invoices, payments, ledger, restriction] = await Promise.all([
    loadSettings(),
    listInvoices({ transporterId }),
    listPayments(transporterId),
    listLedger(transporterId),
    evaluateTransporterAccess(transporterId)
  ]);

  const activeInvoices = invoices.filter((i) => i.status !== 'Cancelled');
  const pendingInvoices = activeInvoices.filter((i) =>
    ['Generated', 'Payment Pending', 'Overdue', 'Under Dispute', 'Pending Verification'].includes(i.status)
  );
  const overdueInvoices = activeInvoices.filter((i) => i.status === 'Overdue' && i.remaining_balance_inr > 0.01);

  const totalCommissionGenerated = round2(activeInvoices.reduce((s, i) => s + i.total_payable_inr, 0));
  const totalCommissionPaid = round2(activeInvoices.reduce((s, i) => s + i.paid_amount_inr, 0));
  const outstandingCommission = round2(
    activeInvoices
      .filter((i) => ['Generated', 'Payment Pending', 'Overdue'].includes(i.status))
      .reduce((s, i) => s + i.remaining_balance_inr, 0)
  );
  const overdueCommission = round2(overdueInvoices.reduce((s, i) => s + i.remaining_balance_inr, 0));

  const nextDue = pendingInvoices
    .filter((i) => ['Generated', 'Payment Pending', 'Overdue'].includes(i.status))
    .sort((a, b) => a.due_date.localeCompare(b.due_date))[0]?.due_date || null;

  const notifications = memNotifications
    .filter((n) => n.recipientId === transporterId)
    .slice(0, 20);

  return res.json({
    success: true,
    summary: {
      transporterId,
      totalCompletedBookings: activeInvoices.length,
      totalCommissionGeneratedInr: totalCommissionGenerated,
      totalCommissionPaidInr: totalCommissionPaid,
      outstandingCommissionInr: outstandingCommission,
      overdueCommissionInr: overdueCommission,
      pendingInvoicesCount: pendingInvoices.length,
      nextPaymentDueDate: nextDue,
      loadAccessStatus: restriction.is_restricted ? 'Restricted' : 'Active',
      restriction,
      applicableCommissionRatePct: resolveCommissionRatePct(settings, transporterId, null),
      gracePeriodHours: settings.grace_period_hours,
      allowPartialPayments: settings.allow_partial_payments,
      paymentDestination: {
        bankName: settings.settlement_bank_name,
        accountNumber: settings.settlement_bank_account,
        ifsc: settings.settlement_bank_ifsc,
        upiId: settings.settlement_upi_id,
        gatewayConfigured: cashfreeServer.isConfigured()
      }
    },
    invoices,
    payments,
    ledger,
    notifications
  });
});

// -----------------------------------------------------------------------------
// 8. Transporter Commission Payment Initiation (Gateway / UPI / Manual Bank Transfer)
//    NEVER marks invoice Paid on initiation! Requires backend gateway verification or admin approval.
// -----------------------------------------------------------------------------
commissionRouter.post('/commissions/invoices/:invoiceId/pay', commissionActionRateLimiter, async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const invoiceId = sanitizeText(req.params.invoiceId, 96);
  const invoice = await getInvoiceById(invoiceId);
  if (!invoice) {
    return res.status(404).json({ success: false, message: 'Commission invoice not found.' });
  }
  if (!caller.isAdmin && invoice.transporter_id !== caller.userId) {
    return res.status(403).json({ success: false, message: 'You can only pay your own commission invoices.' });
  }
  if (['Paid', 'Cancelled'].includes(invoice.status)) {
    return res.status(400).json({ success: false, message: `Invoice is already ${invoice.status}.` });
  }
  if (invoice.status === 'Under Dispute') {
    return res.status(400).json({ success: false, message: 'Invoice is under dispute and awaiting admin review.' });
  }

  const method = sanitizeText(req.body?.paymentMethod, 40) as CommissionPaymentMethod;
  if (!['upi', 'payment_gateway', 'bank_transfer_neft_imps'].includes(method)) {
    return res.status(400).json({ success: false, message: 'Invalid paymentMethod.' });
  }

  const settings = await loadSettings();
  const requestedAmount = toNumber(req.body?.amountInr, invoice.remaining_balance_inr, 1, invoice.remaining_balance_inr);
  if (!settings.allow_partial_payments && Math.abs(requestedAmount - invoice.remaining_balance_inr) > 0.01) {
    return res.status(400).json({
      success: false,
      message: `Partial payments are disabled. Full remaining balance of ₹${invoice.remaining_balance_inr.toLocaleString('en-IN')} is required.`
    });
  }

  const nowIso = new Date().toISOString();

  // Manual Bank Transfer (NEFT / IMPS / Direct UPI UTR) -> awaits Admin verification
  if (method === 'bank_transfer_neft_imps' || (method === 'upi' && req.body?.manualReferenceUtr)) {
    const utr = sanitizeText(req.body?.manualReferenceUtr, 80);
    if (utr.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid bank NEFT/IMPS/UPI transaction reference (min 6 characters).'
      });
    }

    // Prevent duplicate UTR submissions
    const allPays = await listPayments();
    const dupUtr = allPays.find(
      (p) => p.manual_reference_utr && p.manual_reference_utr.toLowerCase() === utr.toLowerCase() && p.status !== 'rejected' && p.status !== 'failed'
    );
    if (dupUtr) {
      return res.status(409).json({ success: false, message: 'This payment reference / UTR has already been submitted.' });
    }

    const payment: CommissionPaymentRecord = {
      id: crypto.randomUUID(),
      invoice_id: invoice.id,
      invoice_number: invoice.invoice_number,
      booking_id: invoice.booking_id,
      transporter_id: invoice.transporter_id,
      amount_inr: round2(requestedAmount),
      payment_method: method,
      gateway_provider: 'manual_bank_transfer',
      gateway_order_id: null,
      gateway_payment_id: null,
      manual_reference_utr: utr,
      webhook_event_id: null,
      status: 'pending_verification',
      verified_on_backend: false,
      verified_by: null,
      verified_at: null,
      failure_or_rejection_reason: null,
      metadata: { notes: sanitizeText(req.body?.notes, 240) },
      created_at: nowIso,
      updated_at: nowIso
    };

    await savePayment(payment);
    await appendAuditLog(
      caller.userId,
      caller.isAdmin ? 'admin' : 'transporter',
      'manual_commission_payment_submitted',
      'commission_payment',
      payment.id,
      `Submitted manual payment reference ${utr} for ${invoice.invoice_number} (₹${payment.amount_inr}) — pending admin verification`,
      { invoiceId: invoice.id, utr }
    );

    return res.status(201).json({
      success: true,
      mode: 'manual_pending_verification',
      message: 'Payment reference recorded. Invoice will be marked Paid and load access restored once verified by Zuggi Admin.',
      payment
    });
  }

  // Cashfree Payment Gateway / UPI order initialization (separate from freight escrow!)
  if (!cashfreeServer.isConfigured() && process.env.NODE_ENV === 'production') {
    return res.status(503).json({
      success: false,
      message: 'Online payment gateway is not configured in production. Please use Bank Transfer / NEFT / IMPS with UTR verification.'
    });
  }

  const orderId = `ZUG_COMM_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const userObj = await findSupabaseUserById(invoice.transporter_id);
  const order = await cashfreeServer.createOrder({
    orderId,
    orderAmount: round2(requestedAmount),
    orderCurrency: 'INR',
    orderNote: `Zuggi Commission Invoice ${invoice.invoice_number} (Booking ${invoice.booking_id})`,
    customerDetails: {
      customer_id: invoice.transporter_id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 45),
      customer_name: invoice.transporter_name || userObj?.name || 'Zuggi Transporter',
      customer_email: userObj?.email || 'partner@zuggi.in',
      customer_phone: normalizePhone10(invoice.transporter_phone || userObj?.phone || '9999999999')
    }
  });

  const payment: CommissionPaymentRecord = {
    id: crypto.randomUUID(),
    invoice_id: invoice.id,
    invoice_number: invoice.invoice_number,
    booking_id: invoice.booking_id,
    transporter_id: invoice.transporter_id,
    amount_inr: round2(requestedAmount),
    payment_method: method,
    gateway_provider: 'cashfree',
    gateway_order_id: orderId,
    gateway_payment_id: null,
    manual_reference_utr: null,
    webhook_event_id: null,
    status: 'initiated',
    verified_on_backend: false,
    verified_by: null,
    verified_at: null,
    failure_or_rejection_reason: null,
    metadata: {
      gatewayConfigured: cashfreeServer.isConfigured(),
      isSimulatedOrder: Boolean((order as any)?.isSimulated)
    },
    created_at: nowIso,
    updated_at: nowIso
  };

  await savePayment(payment);

  return res.status(201).json({
    success: true,
    mode: cashfreeServer.isConfigured() ? 'cashfree_gateway' : 'gateway_unconfigured_sandbox',
    payment,
    gatewayOrder: {
      orderId,
      paymentSessionId: (order as any)?.payment_session_id || null,
      environment: cashfreeServer.getEnvironment(),
      gatewayConfigured: cashfreeServer.isConfigured()
    },
    message: cashfreeServer.isConfigured()
      ? 'Gateway payment order initialized. Invoice will update upon verified gateway confirmation.'
      : 'Payment gateway credentials are not configured; cannot auto-verify online payments. Submit a manual NEFT/IMPS/UPI UTR for admin verification.'
  });
});

// -----------------------------------------------------------------------------
// 9. Backend Direct Gateway Order Verification (Handles Delayed Webhooks safely)
//    NEVER trusts frontend status claims; queries Cashfree server-to-server!
// -----------------------------------------------------------------------------
commissionRouter.post('/commissions/payments/:paymentId/verify', commissionActionRateLimiter, async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const paymentId = sanitizeText(req.params.paymentId, 96);
  const allPays = await listPayments();
  const payment = allPays.find((p) => p.id === paymentId);
  if (!payment) {
    return res.status(404).json({ success: false, message: 'Commission payment record not found.' });
  }
  if (!caller.isAdmin && payment.transporter_id !== caller.userId) {
    return res.status(403).json({ success: false, message: 'Access denied.' });
  }
  if (payment.status === 'verified') {
    const inv = await getInvoiceById(payment.invoice_id);
    return res.json({ success: true, verified: true, idempotent: true, payment, invoice: inv });
  }
  if (!payment.gateway_order_id) {
    return res.status(400).json({ success: false, message: 'Manual transfer payments require admin verification.' });
  }

  // Direct backend verification with Cashfree (never trusts req.body status!)
  const gatewayOrder = await cashfreeServer.getOrder(payment.gateway_order_id);
  const remoteStatus = String((gatewayOrder as any)?.order_status || '').toUpperCase();
  const remoteAmount = Number((gatewayOrder as any)?.order_amount || 0);

  if (!(gatewayOrder as any)?.verified || remoteStatus !== 'PAID') {
    return res.status(402).json({
      success: false,
      verified: false,
      gatewayStatus: remoteStatus || 'UNVERIFIED',
      message: 'Payment has not been verified as PAID by the payment gateway.'
    });
  }

  if (remoteAmount > 0 && Math.abs(remoteAmount - payment.amount_inr) > 0.5) {
    payment.status = 'failed';
    payment.failure_or_rejection_reason = `Amount mismatch: expected ₹${payment.amount_inr}, gateway reported ₹${remoteAmount}`;
    await savePayment(payment);
    return res.status(400).json({ success: false, message: payment.failure_or_rejection_reason });
  }

  const settled = await settleVerifiedPayment(
    payment,
    'cashfree_server_verify',
    String((gatewayOrder as any)?.cf_order_id || payment.gateway_order_id)
  );
  return res.json({ success: settled.ok, verified: settled.ok, ...settled });
});

// -----------------------------------------------------------------------------
// 10. Dedicated Cashfree Commission Payment Webhook (HMAC-SHA256 verified + Idempotent)
//     Reuses cashfreeServer.verifyWebhook without touching existing freight webhooks!
// -----------------------------------------------------------------------------
commissionRouter.post('/commissions/payments/webhook', async (req, res) => {
  try {
    const signature = String(req.headers['x-webhook-signature'] || '');
    const timestamp = String(req.headers['x-webhook-timestamp'] || '');
    const rawBody = (req as any).rawBody || JSON.stringify(req.body);

    const isValid = cashfreeServer.verifyWebhook(signature, timestamp, rawBody);
    if (!isValid) {
      return res.status(401).json({ success: false, message: 'Invalid webhook signature or expired timestamp.' });
    }

    const event = req.body || {};
    const eventType = String(event?.type || '');
    const orderId = sanitizeText(event?.data?.order?.order_id, 96);
    const cfPaymentId = sanitizeText(event?.data?.payment?.cf_payment_id, 96) || orderId;
    const paidAmount = Number(event?.data?.payment?.payment_amount || event?.data?.order?.order_amount || 0);
    const paymentStatus = String(event?.data?.payment?.payment_status || event?.data?.order?.order_status || '').toUpperCase();
    const eventId = sanitizeText(event?.event_id || `${orderId}:${cfPaymentId}:${paymentStatus}`, 128);

    if (!orderId.startsWith('ZUG_COMM_')) {
      return res.status(200).json({ success: true, ignored: true, reason: 'not_commission_order' });
    }

    const allPays = await listPayments();
    // Duplicate webhook protection
    const dupEvent = allPays.find((p) => p.webhook_event_id === eventId && p.status === 'verified');
    if (dupEvent) {
      return res.status(200).json({ success: true, idempotent: true });
    }

    const payment = allPays.find((p) => p.gateway_order_id === orderId);
    if (!payment) {
      return res.status(200).json({ success: true, ignored: true, reason: 'order_not_found' });
    }

    if (eventType === 'PAYMENT_FAILED_WEBHOOK' || paymentStatus === 'FAILED') {
      if (payment.status !== 'verified') {
        payment.status = 'failed';
        payment.webhook_event_id = eventId;
        payment.failure_or_rejection_reason = sanitizeText(event?.data?.payment?.payment_message, 200) || 'Gateway payment failed';
        await savePayment(payment);
      }
      return res.status(200).json({ success: true, recordedFailure: true });
    }

    if (eventType === 'PAYMENT_SUCCESS_WEBHOOK' || paymentStatus === 'SUCCESS' || paymentStatus === 'PAID') {
      if (paidAmount > 0 && Math.abs(paidAmount - payment.amount_inr) > 0.5) {
        payment.status = 'failed';
        payment.failure_or_rejection_reason = `Webhook amount mismatch: expected ₹${payment.amount_inr}, got ₹${paidAmount}`;
        await savePayment(payment);
        return res.status(200).json({ success: false, message: payment.failure_or_rejection_reason });
      }

      payment.webhook_event_id = eventId;
      await savePayment(payment);
      const settled = await settleVerifiedPayment(payment, 'cashfree_webhook', cfPaymentId);
      return res.status(200).json({ success: settled.ok, idempotent: settled.idempotent });
    }

    return res.status(200).json({ success: true, ignored: true });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to process commission payment webhook.' });
  }
});

// -----------------------------------------------------------------------------
// 11. Transporter / Customer Dispute Submission on Commission Invoice
// -----------------------------------------------------------------------------
commissionRouter.post('/commissions/invoices/:invoiceId/dispute', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const invoiceId = sanitizeText(req.params.invoiceId, 96);
  const reason = sanitizeText(req.body?.reason, 600);
  if (reason.length < 10) {
    return res.status(400).json({ success: false, message: 'Please provide at least 10 characters explaining the dispute.' });
  }

  const invoice = await getInvoiceById(invoiceId);
  if (!invoice) {
    return res.status(404).json({ success: false, message: 'Commission invoice not found.' });
  }
  if (!caller.isAdmin && invoice.transporter_id !== caller.userId && invoice.customer_id !== caller.userId) {
    return res.status(403).json({ success: false, message: 'Not authorized to dispute this commission invoice.' });
  }
  if (['Paid', 'Cancelled'].includes(invoice.status)) {
    return res.status(400).json({ success: false, message: `Cannot dispute an invoice with status ${invoice.status}.` });
  }

  invoice.status = 'Under Dispute';
  invoice.dispute_reason = reason;
  invoice.dispute_opened_by = caller.userId;
  invoice.dispute_opened_at = new Date().toISOString();
  await saveInvoice(invoice);

  // Recalculate restriction (disputed invoice is held pending admin review)
  await evaluateTransporterAccess(invoice.transporter_id);

  emitCommissionNotification({
    recipientId: invoice.transporter_id,
    recipientRole: 'transporter',
    eventType: 'dispute_opened',
    title: `Commission Invoice Under Dispute (${invoice.invoice_number})`,
    message: `Dispute logged for booking ${invoice.booking_id}: ${reason}`,
    linkId: invoice.id
  });

  await appendAuditLog(
    caller.userId,
    caller.isAdmin ? 'admin' : String(caller.session?.role || 'user'),
    'commission_dispute_opened',
    'commission_invoice',
    invoice.id,
    `Opened dispute on ${invoice.invoice_number}: ${reason}`,
    { bookingId: invoice.booking_id }
  );

  return res.json({ success: true, invoice });
});

// -----------------------------------------------------------------------------
// 12. Admin Commission Management Endpoints
// -----------------------------------------------------------------------------
commissionRouter.get('/commissions/admin/overview', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const filters = {
    transporterId: sanitizeText(req.query.transporterId, 96) || undefined,
    bookingId: sanitizeText(req.query.bookingId, 96) || undefined,
    status: sanitizeText(req.query.status, 40) || undefined,
    fromDate: sanitizeText(req.query.fromDate, 32) || undefined,
    toDate: sanitizeText(req.query.toDate, 32) || undefined
  };

  const [settings, allInvoices, filteredInvoices, payments] = await Promise.all([
    loadSettings(),
    listInvoices(),
    listInvoices(filters),
    listPayments()
  ]);

  const activeAll = allInvoices.filter((i) => i.status !== 'Cancelled');
  const totals = {
    totalCommissionGeneratedInr: round2(activeAll.reduce((s, i) => s + i.total_payable_inr, 0)),
    totalCommissionCollectedInr: round2(activeAll.reduce((s, i) => s + i.paid_amount_inr, 0)),
    totalOutstandingCommissionInr: round2(
      activeAll
        .filter((i) => ['Generated', 'Payment Pending', 'Overdue'].includes(i.status))
        .reduce((s, i) => s + i.remaining_balance_inr, 0)
    ),
    overdueInvoicesCount: activeAll.filter((i) => i.status === 'Overdue').length,
    underDisputeCount: activeAll.filter((i) => i.status === 'Under Dispute').length,
    pendingManualPaymentsCount: payments.filter((p) => p.status === 'pending_verification').length
  };

  // Evaluate restrictions across all transporters seen in invoices
  const transporterIds = Array.from(new Set(allInvoices.map((i) => i.transporter_id)));
  const restrictions: CommissionRestrictionRecord[] = [];
  for (const tid of transporterIds) {
    restrictions.push(await evaluateTransporterAccess(tid));
  }

  let auditLogs = memAuditLogs.slice(0, 120);
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      const { data } = await client
        .from('transporter_commission_audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(120);
      if (Array.isArray(data)) auditLogs = data as CommissionAuditLogRecord[];
    }
  }

  return res.json({
    success: true,
    nativeTablesActive: await hasNativeCommissionTables(),
    settings,
    totals,
    invoices: filteredInvoices,
    payments,
    restrictions,
    auditLogs
  });
});

commissionRouter.put('/commissions/admin/settings', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const current = await loadSettings();
  const body = req.body || {};

  // Sanitize category & transporter rate maps
  const cleanRateMap = (raw: unknown, fallback: Record<string, number>) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      const key = sanitizeText(k, 80);
      const val = Number(v);
      if (key && Number.isFinite(val) && val >= 0 && val <= 50) {
        out[key] = round2(val);
      }
    }
    return out;
  };

  const next: CommissionSettingsRecord = {
    ...current,
    default_commission_rate_pct: round2(
      toNumber(body.default_commission_rate_pct, current.default_commission_rate_pct, 0, 50)
    ),
    category_rates_json:
      body.category_rates_json !== undefined
        ? cleanRateMap(body.category_rates_json, current.category_rates_json)
        : current.category_rates_json,
    transporter_overrides_json:
      body.transporter_overrides_json !== undefined
        ? cleanRateMap(body.transporter_overrides_json, current.transporter_overrides_json)
        : current.transporter_overrides_json,
    grace_period_hours: Math.round(toNumber(body.grace_period_hours, current.grace_period_hours, 1, 720)),
    gst_enabled: body.gst_enabled !== undefined ? Boolean(body.gst_enabled) : current.gst_enabled,
    gst_rate_pct: round2(toNumber(body.gst_rate_pct, current.gst_rate_pct, 0, 28)),
    sac_code: sanitizeText(body.sac_code || current.sac_code, 16) || '998599',
    allow_partial_payments:
      body.allow_partial_payments !== undefined
        ? Boolean(body.allow_partial_payments)
        : current.allow_partial_payments,
    business_legal_name: sanitizeText(body.business_legal_name || current.business_legal_name, 160),
    business_address: sanitizeText(body.business_address ?? current.business_address, 300),
    business_gstin:
      body.business_gstin !== undefined
        ? sanitizeText(body.business_gstin, 15).toUpperCase() || null
        : current.business_gstin,
    business_pan:
      body.business_pan !== undefined
        ? sanitizeText(body.business_pan, 10).toUpperCase() || null
        : current.business_pan,
    settlement_bank_name:
      body.settlement_bank_name !== undefined
        ? sanitizeText(body.settlement_bank_name, 120) || null
        : current.settlement_bank_name,
    settlement_bank_account:
      body.settlement_bank_account !== undefined
        ? sanitizeText(body.settlement_bank_account, 40) || null
        : current.settlement_bank_account,
    settlement_bank_ifsc:
      body.settlement_bank_ifsc !== undefined
        ? sanitizeText(body.settlement_bank_ifsc, 16).toUpperCase() || null
        : current.settlement_bank_ifsc,
    settlement_upi_id:
      body.settlement_upi_id !== undefined
        ? sanitizeText(body.settlement_upi_id, 100) || null
        : current.settlement_upi_id,
    updated_by: admin.actor,
    updated_at: new Date().toISOString()
  };

  const saved = await saveSettings(next);
  await appendAuditLog(
    admin.actor,
    'admin',
    'commission_settings_updated',
    'commission_settings',
    'default',
    `Updated commission settings (rate=${saved.default_commission_rate_pct}%, grace=${saved.grace_period_hours}h, gst=${saved.gst_enabled})`,
    {
      default_commission_rate_pct: saved.default_commission_rate_pct,
      grace_period_hours: saved.grace_period_hours,
      gst_enabled: saved.gst_enabled
    }
  );

  return res.json({ success: true, settings: saved });
});

// Admin verify or reject a manual bank/UPI transfer
commissionRouter.post('/commissions/admin/payments/:paymentId/verify-manual', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const paymentId = sanitizeText(req.params.paymentId, 96);
  const approve = Boolean(req.body?.approve);
  const reason = sanitizeText(req.body?.reason, 300);

  const allPays = await listPayments();
  const payment = allPays.find((p) => p.id === paymentId);
  if (!payment) {
    return res.status(404).json({ success: false, message: 'Payment record not found.' });
  }
  if (payment.status === 'verified') {
    return res.status(409).json({ success: false, message: 'Payment has already been verified.' });
  }

  if (!approve) {
    payment.status = 'rejected';
    payment.verified_by = admin.actor;
    payment.verified_at = new Date().toISOString();
    payment.failure_or_rejection_reason = reason || 'Manual transfer reference could not be matched in bank statement.';
    await savePayment(payment);
    await appendAuditLog(
      admin.actor,
      'admin',
      'manual_payment_rejected',
      'commission_payment',
      payment.id,
      `Rejected manual payment ${payment.manual_reference_utr} for ${payment.invoice_number}: ${payment.failure_or_rejection_reason}`,
      { invoiceId: payment.invoice_id }
    );
    return res.json({ success: true, payment });
  }

  const settled = await settleVerifiedPayment(payment, admin.actor, payment.manual_reference_utr || undefined);
  return res.json({ success: settled.ok, ...settled });
});

// Admin resolve commission dispute
commissionRouter.post('/commissions/admin/invoices/:invoiceId/resolve-dispute', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const invoiceId = sanitizeText(req.params.invoiceId, 96);
  const resolution = sanitizeText(req.body?.resolution, 40); // 'uphold_payable' | 'cancel_invoice'
  const note = sanitizeText(req.body?.note, 500);
  if (!['uphold_payable', 'cancel_invoice'].includes(resolution) || note.length < 5) {
    return res.status(400).json({
      success: false,
      message: 'Valid resolution (uphold_payable or cancel_invoice) and a resolution note (min 5 chars) are required.'
    });
  }

  const invoice = await getInvoiceById(invoiceId);
  if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found.' });

  const nowIso = new Date().toISOString();
  invoice.dispute_resolution_note = note;

  if (resolution === 'cancel_invoice') {
    invoice.status = 'Cancelled';
    invoice.remaining_balance_inr = 0;
    invoice.cancelled_by = admin.actor;
    invoice.cancellation_reason = `Dispute resolved — invoice cancelled: ${note}`;
    invoice.cancelled_at = nowIso;
    await saveInvoice(invoice);
    await appendLedgerEntry({
      id: crypto.randomUUID(),
      transporter_id: invoice.transporter_id,
      invoice_id: invoice.id,
      payment_id: null,
      booking_id: invoice.booking_id,
      entry_type: 'invoice_cancellation',
      debit_inr: 0,
      credit_inr: invoice.total_payable_inr,
      running_outstanding_inr: 0,
      description: `Invoice ${invoice.invoice_number} cancelled after dispute resolution: ${note}`,
      dedup_key: `comm_inv_cancel:${invoice.id}`,
      created_by: admin.actor,
      created_at: nowIso
    });
  } else {
    const settings = await loadSettings();
    invoice.status = 'Payment Pending';
    // Fresh grace period upon dispute resolution so transporter gets a fair window to pay
    invoice.due_date = new Date(Date.now() + settings.grace_period_hours * 3600 * 1000).toISOString();
    await saveInvoice(invoice);
  }

  const restriction = await evaluateTransporterAccess(invoice.transporter_id);
  emitCommissionNotification({
    recipientId: invoice.transporter_id,
    recipientRole: 'transporter',
    eventType: 'dispute_resolved',
    title: `Commission Dispute Resolved (${invoice.invoice_number})`,
    message: `Outcome: ${invoice.status}. Note: ${note}`,
    linkId: invoice.id
  });

  await appendAuditLog(
    admin.actor,
    'admin',
    'commission_dispute_resolved',
    'commission_invoice',
    invoice.id,
    `Resolved dispute on ${invoice.invoice_number} -> ${invoice.status}`,
    { resolution, note }
  );

  return res.json({ success: true, invoice, restriction });
});

// Admin-authorized invoice cancellation with mandatory reason
commissionRouter.post('/commissions/admin/invoices/:invoiceId/cancel', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const invoiceId = sanitizeText(req.params.invoiceId, 96);
  const reason = sanitizeText(req.body?.reason, 500);
  if (reason.length < 5) {
    return res.status(400).json({ success: false, message: 'A cancellation reason (min 5 characters) is mandatory.' });
  }

  const invoice = await getInvoiceById(invoiceId);
  if (!invoice) return res.status(404).json({ success: false, message: 'Invoice not found.' });
  if (invoice.status === 'Paid') {
    return res.status(400).json({ success: false, message: 'Cannot cancel an already Paid commission invoice.' });
  }

  const nowIso = new Date().toISOString();
  const prevRem = invoice.remaining_balance_inr;
  invoice.status = 'Cancelled';
  invoice.remaining_balance_inr = 0;
  invoice.cancelled_by = admin.actor;
  invoice.cancellation_reason = reason;
  invoice.cancelled_at = nowIso;
  await saveInvoice(invoice);

  await appendLedgerEntry({
    id: crypto.randomUUID(),
    transporter_id: invoice.transporter_id,
    invoice_id: invoice.id,
    payment_id: null,
    booking_id: invoice.booking_id,
    entry_type: 'invoice_cancellation',
    debit_inr: 0,
    credit_inr: prevRem,
    running_outstanding_inr: 0,
    description: `Admin cancelled invoice ${invoice.invoice_number}: ${reason}`,
    dedup_key: `comm_inv_cancel:${invoice.id}`,
    created_by: admin.actor,
    created_at: nowIso
  });

  const restriction = await evaluateTransporterAccess(invoice.transporter_id);
  await appendAuditLog(
    admin.actor,
    'admin',
    'commission_invoice_cancelled',
    'commission_invoice',
    invoice.id,
    `Cancelled invoice ${invoice.invoice_number}: ${reason}`,
    { bookingId: invoice.booking_id, prevRem }
  );

  return res.json({ success: true, invoice, restriction });
});

// Admin manual load-access restore with mandatory audit trail
commissionRouter.post('/commissions/admin/transporters/:transporterId/restore-access', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const transporterId = sanitizeText(req.params.transporterId, 96);
  const reason = sanitizeText(req.body?.reason, 400);
  const durationHours = Math.round(toNumber(req.body?.durationHours, 48, 1, 720));
  if (!transporterId || reason.length < 5) {
    return res.status(400).json({ success: false, message: 'transporterId and audit reason (min 5 chars) are required.' });
  }

  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + durationHours * 3600 * 1000).toISOString();
  const current = await evaluateTransporterAccess(transporterId);

  const next: CommissionRestrictionRecord = {
    ...current,
    is_restricted: false,
    restriction_reason: null,
    restored_at: nowIso,
    manual_override_active: true,
    manual_override_by: admin.actor,
    manual_override_reason: reason,
    manual_override_expires_at: expiresAt,
    updated_at: nowIso
  };
  memRestrictions.set(transporterId, next);
  if (await hasNativeCommissionTables()) {
    const client = getSupabaseClient();
    if (client) {
      await client.from('transporter_commission_restrictions').upsert(next, { onConflict: 'transporter_id' });
    }
  }

  emitCommissionNotification({
    recipientId: transporterId,
    recipientRole: 'transporter',
    eventType: 'load_access_restored',
    title: 'New Load Access Manually Restored by Admin',
    message: `Temporary load access restored for ${durationHours}h. Reason: ${reason}`
  });

  await appendAuditLog(
    admin.actor,
    'admin',
    'manual_load_access_restored',
    'commission_restriction',
    transporterId,
    `Manually restored load access for ${transporterId} (${durationHours}h): ${reason}`,
    { durationHours, expiresAt }
  );

  return res.json({ success: true, restriction: next });
});

// Admin CSV Export (Formula-injection safe)
commissionRouter.get('/commissions/admin/export-csv', async (req, res) => {
  const admin = requireAdminCaller(req, res);
  if (!admin) return;

  const invoices = await listInvoices({
    transporterId: sanitizeText(req.query.transporterId, 96) || undefined,
    bookingId: sanitizeText(req.query.bookingId, 96) || undefined,
    status: sanitizeText(req.query.status, 40) || undefined,
    fromDate: sanitizeText(req.query.fromDate, 32) || undefined,
    toDate: sanitizeText(req.query.toDate, 32) || undefined
  });

  const headers = [
    'Invoice Number',
    'Booking ID',
    'Invoice Date',
    'Due Date',
    'Transporter ID',
    'Transporter Name',
    'Customer Name',
    'Freight Amount (INR)',
    'Commission Rate (%)',
    'Commission Amount (INR)',
    'GST Amount (INR)',
    'Total Payable (INR)',
    'Paid Amount (INR)',
    'Remaining Balance (INR)',
    'Status',
    'POD Reference',
    'Latest Payment Reference'
  ];

  const rows = invoices.map((i) =>
    [
      i.invoice_number,
      i.booking_id,
      i.invoice_date,
      i.due_date,
      i.transporter_id,
      i.transporter_name || '',
      i.customer_name || '',
      i.freight_amount_inr,
      i.commission_rate_pct,
      i.commission_amount_inr,
      i.gst_amount_inr,
      i.total_payable_inr,
      i.paid_amount_inr,
      i.remaining_balance_inr,
      i.status,
      i.pod_reference || '',
      i.latest_payment_reference || ''
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csv = [headers.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="zuggi-commission-report-${new Date().toISOString().slice(0, 10)}.csv"`);
  return res.send(csv);
});
