import express from 'express';
import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { createLazyRateLimiter } from './security.js';
import {
  getSupabaseClient,
  findSupabaseUserById,
  findSupabaseVehiclesByOwner,
  findDuplicateVehicleByRegNumber,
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

// =============================================================================
// Zuggi Partner KYC & Vehicle Document Verification Backend (/api/kyc/*)
// Google Drive Storage + Gemini AI OCR + Cloudflare D1 Compatible
// =============================================================================

export type KycPartnerType = 'individual_driver' | 'vehicle_owner' | 'fleet_partner';

export type KycDocStatus =
  | 'Not Submitted'
  | 'Uploaded'
  | 'Pending Verification'
  | 'Under Review'
  | 'Verified'
  | 'Rejected'
  | 'Expired'
  | 'Resubmission Required';

export type VerificationSource = 'none' | 'manual_admin' | 'authorised_provider_api';

export type PartnerDocType =
  | 'profile_photo'
  | 'pan_card'
  | 'driving_licence'
  | 'bank_account_proof'
  | 'vehicle_authorisation_proof'
  | 'business_registration_proof'
  | 'gst_certificate'
  | 'mca_cin_llpin_proof'
  | 'authorisation_letter';

export type VehicleDocType =
  | 'rc'
  | 'insurance'
  | 'fitness'
  | 'permit'
  | 'puc'
  | 'ownership_authorisation';

export interface PartnerKycProfileRecord {
  id: string;
  user_id: string;
  partner_type: KycPartnerType;
  full_legal_name: string;
  date_of_birth: string | null;
  mobile_number: string;
  address: string;
  pan_number: string | null;
  driving_licence_number: string | null;
  driving_licence_class: string | null;
  driving_licence_valid_upto: string | null;
  bank_account_holder: string | null;
  bank_name: string | null;
  bank_account_last4: string | null;
  bank_ifsc: string | null;
  ownership_or_authorisation_type: string | null;
  legal_business_name: string | null;
  trade_name: string | null;
  business_type: string | null;
  gst_registered: boolean;
  gstin: string | null;
  cin_or_llpin: string | null;
  business_address: string | null;
  authorised_rep_name: string | null;
  authorised_rep_phone: string | null;
  authorised_rep_designation: string | null;
  personal_kyc_status: KycDocStatus;
  business_kyc_status: KycDocStatus;
  overall_status: KycDocStatus;
  verification_source: VerificationSource;
  government_verified: boolean;
  rejection_remarks: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PartnerKycDocumentRecord {
  id: string;
  profile_id: string;
  user_id: string;
  doc_type: PartnerDocType;
  document_number: string | null;
  holder_name: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  storage_bucket: string;
  storage_path: string | null;
  file_name: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  status: KycDocStatus;
  verification_source: VerificationSource;
  government_verified: boolean;
  provider_name: string | null;
  provider_reference_id: string | null;
  provider_summary: Record<string, unknown>;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  uploaded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PartnerVehicleRecord {
  id: string;
  user_id: string;
  profile_id: string | null;
  legacy_vehicle_id: string | null;
  registration_number: string;
  vehicle_category: string;
  model_name: string | null;
  capacity_kg: number;
  permit_type: string;
  ownership_type: string;
  owner_name_on_rc: string | null;
  chassis_last5: string | null;
  fitness_applicable: boolean;
  permit_applicable: boolean;
  puc_applicable: boolean;
  approval_status: KycDocStatus;
  verification_source: VerificationSource;
  government_verified: boolean;
  rejection_remarks: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VehicleDocumentRecord {
  id: string;
  vehicle_id: string;
  user_id: string;
  doc_type: VehicleDocType;
  document_number: string | null;
  holder_name: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  storage_bucket: string;
  storage_path: string | null;
  file_name: string | null;
  mime_type: string | null;
  file_size_bytes: number | null;
  status: KycDocStatus;
  verification_source: VerificationSource;
  government_verified: boolean;
  provider_name: string | null;
  provider_reference_id: string | null;
  provider_summary: Record<string, unknown>;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  uploaded_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface KycVerificationLogRecord {
  id: string;
  scope: 'partner' | 'vehicle';
  profile_id?: string | null;
  vehicle_id?: string | null;
  document_id?: string | null;
  user_id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  verification_source: VerificationSource;
  remarks: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface KycNotificationItem {
  id: string;
  recipientId: string;
  recipientRole: 'driver' | 'vehicle_owner' | 'fleet_partner' | 'admin';
  eventType:
    | 'kyc_submitted'
    | 'kyc_verified'
    | 'kyc_rejected'
    | 'kyc_resubmission_required'
    | 'vehicle_verified'
    | 'vehicle_rejected'
    | 'doc_expiry_30d'
    | 'doc_expiry_15d'
    | 'doc_expiry_7d'
    | 'doc_expired';
  title: string;
  message: string;
  linkId?: string;
  createdAt: string;
}

const kycWriteRateLimiter = createLazyRateLimiter({
  windowMs: 60 * 1000,
  limit: 40,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many KYC requests. Please wait a minute and try again.' }
});

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024; // 5 MB
const STORAGE_BUCKET = 'google-drive-zuggi';
const SIGNED_URL_TTL_SECONDS = 300;

let cachedBlobSigningSecret: string | null = null;
function getBlobSigningSecret(): string {
  if (cachedBlobSigningSecret) return cachedBlobSigningSecret;
  const envSecret = (process.env.SESSION_TOKEN_SECRET || '').trim();
  cachedBlobSigningSecret = envSecret || crypto.randomBytes(32).toString('hex');
  return cachedBlobSigningSecret;
}

const memProfilesByUser = new Map<string, PartnerKycProfileRecord>();
const memProfilesById = new Map<string, PartnerKycProfileRecord>();
const memPartnerDocsById = new Map<string, PartnerKycDocumentRecord>();
const memVehiclesById = new Map<string, PartnerVehicleRecord>();
const memVehicleDocsById = new Map<string, VehicleDocumentRecord>();
const memPartnerLogs: KycVerificationLogRecord[] = [];
const memVehicleLogs: KycVerificationLogRecord[] = [];
const memBlobStore = new Map<string, { buffer: Buffer; mimeType: string; fileName: string; ownerId: string }>();
const memDriveUrlByPath = new Map<string, string>();
const memNotifications: KycNotificationItem[] = [];
const emittedExpiryKeys = new Set<string>();

async function hasNativeKycTables(): Promise<boolean> {
  // Always use resilient D1/memory persistence (never queries legacy Supabase tables)
  return false;
}

function sanitizeText(raw: unknown, maxLen = 300): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function sanitizeDate(raw: unknown): string | null {
  const s = sanitizeText(raw, 20);
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const parsed = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : s;
}

function normalizePan(raw: unknown): string | null {
  const v = sanitizeText(raw, 16).toUpperCase().replace(/\s+/g, '');
  return v || null;
}

function isValidPan(pan: string): boolean {
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan);
}

function isValidGstin(gstin: string): boolean {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin);
}

function isValidIfsc(ifsc: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc);
}

function normalizeRegNo(raw: unknown): string {
  return normalizeVehicleNumber(sanitizeText(raw, 24));
}

function inferPartnerTypeFromRole(role: unknown, requested?: unknown): KycPartnerType {
  const req = sanitizeText(requested, 32);
  if (req === 'individual_driver' || req === 'vehicle_owner' || req === 'fleet_partner') {
    return req;
  }
  const r = String(role || '').toLowerCase();
  if (r === 'driver') return 'individual_driver';
  if (r === 'fleet_partner' || r === 'transporter') return 'fleet_partner';
  return 'vehicle_owner';
}

function isPartnerSessionRole(role: unknown): boolean {
  return ['driver', 'vehicle_owner', 'fleet_partner', 'transporter'].includes(String(role || '').toLowerCase());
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

function requireAdmin(req: express.Request, res: express.Response): { actor: string } | null {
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

function validateFileMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 8) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (mimeType === 'application/pdf') {
    return buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

function decodeBase64Upload(
  dataUrlOrBase64: string,
  declaredMime?: string
): { ok: true; buffer: Buffer; mimeType: string } | { ok: false; error: string } {
  const raw = String(dataUrlOrBase64 || '').trim();
  if (!raw) return { ok: false, error: 'Document file payload is required.' };

  let mimeType = sanitizeText(declaredMime, 64).toLowerCase();
  let b64 = raw;
  const dataUrlMatch = /^data:([a-z0-9.+\/-]+);base64,([a-zA-Z0-9+/=\s]+)$/i.exec(raw);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase();
    b64 = dataUrlMatch[2].replace(/\s+/g, '');
  }
  if (mimeType === 'image/jpg') mimeType = 'image/jpeg';

  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return {
      ok: false,
      error: 'Unsupported document format. Allowed types: JPEG, PNG, WebP, or PDF only.'
    };
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(b64, 'base64');
  } catch {
    return { ok: false, error: 'Invalid base64 document payload.' };
  }

  if (buffer.length === 0 || buffer.length > MAX_DOCUMENT_BYTES) {
    return {
      ok: false,
      error: `Document size must be between 1 byte and ${Math.round(MAX_DOCUMENT_BYTES / (1024 * 1024))} MB.`
    };
  }

  if (!validateFileMagicBytes(buffer, mimeType)) {
    return {
      ok: false,
      error: 'Document binary signature does not match the declared file type.'
    };
  }

  return { ok: true, buffer, mimeType };
}

function signBlobViewToken(storagePath: string, viewerId: string): string {
  const exp = Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ p: storagePath, v: viewerId, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', getBlobSigningSecret()).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyBlobViewToken(token: string): { storagePath: string; viewerId: string } | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', getBlobSigningSecret()).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.p || typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { storagePath: String(parsed.p), viewerId: String(parsed.v || '') };
  } catch {
    return null;
  }
}

async function storePrivateDocumentBinary(
  storagePath: string,
  buffer: Buffer,
  mimeType: string,
  fileName: string,
  ownerId: string
): Promise<{ storedInSupabase: boolean; driveUrl?: string }> {
  memBlobStore.set(storagePath, { buffer, mimeType, fileName, ownerId });

  const webhookUrl = String(process.env.GDRIVE_WEBHOOK_URL || '').trim();
  if (!webhookUrl) {
    throw new Error('GDRIVE_WEBHOOK_URL is not configured in Cloudflare Worker variables.');
  }

  const parts = storagePath.split('/');
  const docType = (parts[parts.length - 1] || 'KYC').split('_')[0].toUpperCase();
  const base64Data = `data:${mimeType};base64,${buffer.toString('base64')}`;

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      base64: base64Data,
      mimeType,
      docType,
      fileName: fileName || `${docType}_${ownerId}_${Date.now()}`
    })
  });

  if (!res.ok) {
    throw new Error(`Google Drive webhook returned HTTP ${res.status}`);
  }

  const data: any = await res.json();
  if (!data?.success || !data?.url) {
    throw new Error(data?.error || 'Google Drive upload failed');
  }

  const driveUrl = String(data.url);
  memDriveUrlByPath.set(storagePath, driveUrl);
  return { storedInSupabase: true, driveUrl };
}

async function createPrivateSignedViewUrl(storagePath: string, viewerId: string): Promise<{
  signedUrl: string;
  expiresInSeconds: number;
  storageMode: 'supabase_signed_url' | 'server_signed_blob';
}> {
  if (storagePath.startsWith('https://')) {
    return {
      signedUrl: storagePath,
      expiresInSeconds: SIGNED_URL_TTL_SECONDS,
      storageMode: 'supabase_signed_url'
    };
  }
  const cachedDriveUrl = memDriveUrlByPath.get(storagePath);
  if (cachedDriveUrl) {
    return {
      signedUrl: cachedDriveUrl,
      expiresInSeconds: SIGNED_URL_TTL_SECONDS,
      storageMode: 'supabase_signed_url'
    };
  }
  const token = signBlobViewToken(storagePath, viewerId);
  return {
    signedUrl: `/api/kyc/documents/blob/${encodeURIComponent(token)}`,
    expiresInSeconds: SIGNED_URL_TTL_SECONDS,
    storageMode: 'server_signed_blob'
  };
}

export function getRequiredPartnerDocs(profile: PartnerKycProfileRecord): PartnerDocType[] {
  if (profile.partner_type === 'individual_driver') {
    return ['profile_photo', 'pan_card', 'driving_licence', 'bank_account_proof'];
  }
  if (profile.partner_type === 'vehicle_owner') {
    const req: PartnerDocType[] = ['pan_card', 'bank_account_proof'];
    if (profile.ownership_or_authorisation_type && profile.ownership_or_authorisation_type !== 'self_owned') {
      req.push('vehicle_authorisation_proof');
    }
    return req;
  }
  const req: PartnerDocType[] = ['pan_card', 'business_registration_proof', 'bank_account_proof'];
  if (profile.gst_registered) {
    req.push('gst_certificate');
  }
  if (profile.business_type === 'private_limited' || profile.business_type === 'public_limited' || profile.business_type === 'llp') {
    req.push('mca_cin_llpin_proof');
  }
  if (profile.authorised_rep_name) {
    req.push('authorisation_letter');
  }
  return req;
}

export function getRequiredVehicleDocs(vehicle: PartnerVehicleRecord): VehicleDocType[] {
  const req: VehicleDocType[] = ['rc', 'insurance'];
  if (vehicle.fitness_applicable) req.push('fitness');
  if (vehicle.permit_applicable) req.push('permit');
  if (vehicle.puc_applicable) req.push('puc');
  if (vehicle.ownership_type !== 'self_owned') req.push('ownership_authorisation');
  return req;
}

function emitKycNotification(item: Omit<KycNotificationItem, 'id' | 'createdAt'>): void {
  const notif: KycNotificationItem = {
    id: crypto.randomUUID(),
    ...item,
    createdAt: new Date().toISOString()
  };
  memNotifications.unshift(notif);
  if (memNotifications.length > 600) memNotifications.pop();
}

function partnerTypeToRole(partnerType?: KycPartnerType): 'driver' | 'vehicle_owner' | 'fleet_partner' {
  if (partnerType === 'individual_driver') return 'driver';
  if (partnerType === 'fleet_partner') return 'fleet_partner';
  return 'vehicle_owner';
}

async function appendPartnerLog(entry: {
  profile_id?: string | null;
  document_id?: string | null;
  user_id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  previous_status?: string | null;
  new_status?: string | null;
  verification_source?: VerificationSource;
  remarks?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const row: KycVerificationLogRecord = {
    id: crypto.randomUUID(),
    scope: 'partner',
    profile_id: entry.profile_id || null,
    document_id: entry.document_id || null,
    user_id: entry.user_id,
    actor_id: sanitizeText(entry.actor_id, 96),
    actor_role: sanitizeText(entry.actor_role, 40),
    action: sanitizeText(entry.action, 80),
    previous_status: entry.previous_status || null,
    new_status: entry.new_status || null,
    verification_source: entry.verification_source || 'none',
    remarks: entry.remarks ? sanitizeText(entry.remarks, 500) : null,
    metadata: entry.metadata || {},
    created_at: new Date().toISOString()
  };
  memPartnerLogs.unshift(row);
  if (memPartnerLogs.length > 500) memPartnerLogs.pop();
}

async function appendVehicleLog(entry: {
  vehicle_id?: string | null;
  document_id?: string | null;
  user_id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  previous_status?: string | null;
  new_status?: string | null;
  verification_source?: VerificationSource;
  remarks?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const row: KycVerificationLogRecord = {
    id: crypto.randomUUID(),
    scope: 'vehicle',
    vehicle_id: entry.vehicle_id || null,
    document_id: entry.document_id || null,
    user_id: entry.user_id,
    actor_id: sanitizeText(entry.actor_id, 96),
    actor_role: sanitizeText(entry.actor_role, 40),
    action: sanitizeText(entry.action, 80),
    previous_status: entry.previous_status || null,
    new_status: entry.new_status || null,
    verification_source: entry.verification_source || 'none',
    remarks: entry.remarks ? sanitizeText(entry.remarks, 500) : null,
    metadata: entry.metadata || {},
    created_at: new Date().toISOString()
  };
  memVehicleLogs.unshift(row);
  if (memVehicleLogs.length > 500) memVehicleLogs.pop();
}

async function getProfileByUserId(userId: string): Promise<PartnerKycProfileRecord | null> {
  return memProfilesByUser.get(userId) || null;
}

async function getProfileById(profileId: string): Promise<PartnerKycProfileRecord | null> {
  return memProfilesById.get(profileId) || null;
}

async function saveProfile(rec: PartnerKycProfileRecord): Promise<PartnerKycProfileRecord> {
  rec.updated_at = new Date().toISOString();
  memProfilesByUser.set(rec.user_id, rec);
  memProfilesById.set(rec.id, rec);
  return rec;
}

async function listAllProfiles(): Promise<PartnerKycProfileRecord[]> {
  return Array.from(memProfilesById.values()).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

async function listPartnerDocs(userId?: string): Promise<PartnerKycDocumentRecord[]> {
  const all = Array.from(memPartnerDocsById.values()).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return userId ? all.filter((d) => d.user_id === userId) : all;
}

async function savePartnerDoc(rec: PartnerKycDocumentRecord): Promise<PartnerKycDocumentRecord> {
  rec.updated_at = new Date().toISOString();
  memPartnerDocsById.set(rec.id, rec);
  return rec;
}

async function listVehicles(userId?: string): Promise<PartnerVehicleRecord[]> {
  const all = Array.from(memVehiclesById.values()).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return userId ? all.filter((v) => v.user_id === userId) : all;
}

async function getVehicleById(vehicleId: string): Promise<PartnerVehicleRecord | null> {
  return memVehiclesById.get(vehicleId) || null;
}

async function saveVehicle(rec: PartnerVehicleRecord): Promise<PartnerVehicleRecord> {
  rec.updated_at = new Date().toISOString();
  memVehiclesById.set(rec.id, rec);
  return rec;
}

async function listVehicleDocs(filter?: { vehicleId?: string; userId?: string }): Promise<VehicleDocumentRecord[]> {
  let all = Array.from(memVehicleDocsById.values()).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  if (filter?.vehicleId) all = all.filter((d) => d.vehicle_id === filter.vehicleId);
  if (filter?.userId) all = all.filter((d) => d.user_id === filter.userId);
  return all;
}

async function saveVehicleDoc(rec: VehicleDocumentRecord): Promise<VehicleDocumentRecord> {
  rec.updated_at = new Date().toISOString();
  memVehicleDocsById.set(rec.id, rec);
  return rec;
}

export interface ExpiryReminderSummary {
  docId: string;
  scope: 'partner' | 'vehicle';
  userId: string;
  vehicleRegNumber?: string;
  docType: string;
  expiryDate: string;
  daysRemaining: number;
  bucket: 'expired' | '7d' | '15d' | '30d';
}

function daysUntilDate(dateStr: string): number {
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const target = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(target)) return 9999;
  return Math.floor((target - todayUtc) / 86_400_000);
}

async function evaluateDocumentExpiries(userId?: string): Promise<ExpiryReminderSummary[]> {
  const [pDocs, vDocs, vehicles, profiles] = await Promise.all([
    listPartnerDocs(userId),
    listVehicleDocs(userId ? { userId } : undefined),
    listVehicles(userId),
    userId ? getProfileByUserId(userId).then((p) => (p ? [p] : [])) : listAllProfiles()
  ]);

  const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
  const profileByUser = new Map(profiles.map((p) => [p.user_id, p]));
  const reminders: ExpiryReminderSummary[] = [];

  const handleExpiryCheck = async (
    scope: 'partner' | 'vehicle',
    doc: PartnerKycDocumentRecord | VehicleDocumentRecord,
    vehicle?: PartnerVehicleRecord
  ) => {
    if (!doc.expiry_date) return;
    if (doc.status === 'Not Submitted' || doc.status === 'Rejected') return;

    const daysLeft = daysUntilDate(doc.expiry_date);
    let bucket: 'expired' | '7d' | '15d' | '30d' | null = null;
    if (daysLeft <= 0) bucket = 'expired';
    else if (daysLeft <= 7) bucket = '7d';
    else if (daysLeft <= 15) bucket = '15d';
    else if (daysLeft <= 30) bucket = '30d';

    if (!bucket) return;

    reminders.push({
      docId: doc.id,
      scope,
      userId: doc.user_id,
      vehicleRegNumber: vehicle?.registration_number,
      docType: doc.doc_type,
      expiryDate: doc.expiry_date,
      daysRemaining: daysLeft,
      bucket
    });

    if (bucket === 'expired' && doc.status !== 'Expired') {
      const prevStatus = doc.status;
      doc.status = 'Expired';
      if (scope === 'partner') {
        await savePartnerDoc(doc as PartnerKycDocumentRecord);
        const prof = profileByUser.get(doc.user_id);
        if (prof && doc.doc_type === 'driving_licence' && prof.overall_status === 'Verified') {
          prof.personal_kyc_status = 'Expired';
          prof.overall_status = 'Expired';
          await saveProfile(prof);
        }
        await appendPartnerLog({
          profile_id: (doc as PartnerKycDocumentRecord).profile_id,
          document_id: doc.id,
          user_id: doc.user_id,
          actor_id: 'system_expiry_monitor',
          actor_role: 'system',
          action: 'document_expired',
          previous_status: prevStatus,
          new_status: 'Expired',
          remarks: `Document ${doc.doc_type} expired on ${doc.expiry_date}`
        });
      } else {
        await saveVehicleDoc(doc as VehicleDocumentRecord);
        if (vehicle && vehicle.approval_status === 'Verified') {
          vehicle.approval_status = 'Expired';
          await saveVehicle(vehicle);
        }
        await appendVehicleLog({
          vehicle_id: (doc as VehicleDocumentRecord).vehicle_id,
          document_id: doc.id,
          user_id: doc.user_id,
          actor_id: 'system_expiry_monitor',
          actor_role: 'system',
          action: 'vehicle_document_expired',
          previous_status: prevStatus,
          new_status: 'Expired',
          remarks: `Vehicle ${vehicle?.registration_number || ''} ${doc.doc_type} expired on ${doc.expiry_date}`
        });
      }
    }

    const dedupKey = `${doc.id}:${doc.expiry_date}:${bucket}`;
    if (!emittedExpiryKeys.has(dedupKey)) {
      emittedExpiryKeys.add(dedupKey);
      const prof = profileByUser.get(doc.user_id);
      const partnerRole = partnerTypeToRole(prof?.partner_type);
      const label =
        scope === 'vehicle'
          ? `${vehicle?.registration_number || 'Vehicle'} ${doc.doc_type.toUpperCase()}`
          : doc.doc_type.replace(/_/g, ' ').toUpperCase();

      const eventType =
        bucket === 'expired'
          ? 'doc_expired'
          : bucket === '7d'
            ? 'doc_expiry_7d'
            : bucket === '15d'
              ? 'doc_expiry_15d'
              : 'doc_expiry_30d';

      const partnerTitle =
        bucket === 'expired'
          ? `Document Expired: ${label}`
          : `Document Expiring in ${daysLeft} Day(s): ${label}`;
      const partnerMsg =
        bucket === 'expired'
          ? `Your ${label} expired on ${doc.expiry_date}. New load acceptance for affected profile/vehicle is paused until renewed and verified.`
          : `Your ${label} expires on ${doc.expiry_date} (${daysLeft} days left). Upload renewed document early to avoid any pause on new loads.`;

      emitKycNotification({
        recipientId: doc.user_id,
        recipientRole: partnerRole,
        eventType,
        title: partnerTitle,
        message: partnerMsg,
        linkId: doc.id
      });

      emitKycNotification({
        recipientId: 'admin',
        recipientRole: 'admin',
        eventType,
        title: `Partner ${partnerTitle}`,
        message: `Partner ${prof?.full_legal_name || doc.user_id}: ${label} (${doc.expiry_date}).`,
        linkId: doc.id
      });
    }
  };

  for (const d of pDocs) await handleExpiryCheck('partner', d);
  for (const d of vDocs) await handleExpiryCheck('vehicle', d, vehicleById.get(d.vehicle_id));

  return reminders.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h === '169.254.169.254' ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isAuthorisedProviderConfigured(): boolean {
  const baseUrl = (process.env.KYC_PROVIDER_BASE_URL || '').trim();
  const apiKey = (process.env.KYC_PROVIDER_API_KEY || '').trim();
  return Boolean(baseUrl && apiKey && isSafeExternalHttpsUrl(baseUrl));
}

async function runAuthorisedProviderCheck(params: {
  checkType: 'pan' | 'driving_licence' | 'vahan_rc' | 'gstin' | 'mca_cin';
  documentNumber: string;
  holderName?: string | null;
  dob?: string | null;
}): Promise<{
  providerConfigured: boolean;
  governmentVerified: boolean;
  providerName: string | null;
  referenceId: string | null;
  summary: Record<string, unknown>;
  message: string;
}> {
  const baseUrl = (process.env.KYC_PROVIDER_BASE_URL || '').trim();
  const apiKey = (process.env.KYC_PROVIDER_API_KEY || '').trim();
  const clientId = (process.env.KYC_PROVIDER_CLIENT_ID || '').trim();

  if (!baseUrl || !apiKey || !isSafeExternalHttpsUrl(baseUrl)) {
    return {
      providerConfigured: false,
      governmentVerified: false,
      providerName: null,
      referenceId: null,
      summary: { checkType: params.checkType, status: 'provider_not_configured' },
      message:
        'Authorised external verification provider is not configured. Document queued for Zuggi Admin manual review.'
    };
  }

  try {
    const endpoint = `${baseUrl.replace(/\/+$/, '')}/verify/${params.checkType}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    };
    if (clientId) headers['x-client-id'] = clientId;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        document_number: params.documentNumber,
        holder_name: params.holderName || undefined,
        date_of_birth: params.dob || undefined
      }),
      signal: controller.signal
    });
    clearTimeout(timeout);

    const data: any = await resp.json().catch(() => ({}));
    const verified = Boolean(resp.ok && (data?.verified === true || data?.status === 'VALID' || data?.status === 'VERIFIED'));

    return {
      providerConfigured: true,
      governmentVerified: verified,
      providerName: String(data?.provider || new URL(baseUrl).hostname),
      referenceId: data?.reference_id ? String(data.reference_id) : null,
      summary: {
        httpStatus: resp.status,
        verified,
        matchedName: data?.holder_name || null,
        validUpto: data?.valid_upto || null,
        licenceClass: data?.licence_class || null,
        vehicleStatus: data?.rc_status || null
      },
      message: verified
        ? `Verified via authorised provider (${new URL(baseUrl).hostname}).`
        : data?.message || 'Authorised provider did not confirm document validity; requires manual review.'
    };
  } catch {
    return {
      providerConfigured: true,
      governmentVerified: false,
      providerName: null,
      referenceId: null,
      summary: { checkType: params.checkType, status: 'provider_unreachable' },
      message: 'Authorised verification provider could not be reached. Document queued for Admin review.'
    };
  }
}

export interface KycEligibilityResult {
  userId: string;
  hasKycProfile: boolean;
  partnerEligibleForNewLoads: boolean;
  partnerKycStatus: KycDocStatus;
  vehicleEligibilityChecked: boolean;
  vehicleEligibleForNewLoads: boolean;
  eligibleVehiclesCount: number;
  totalRegisteredVehiclesCount: number;
  expiredDocumentsCount: number;
  blockingReasons: string[];
  alwaysAllowed: string[];
}

export async function evaluateKycEligibility(
  userId: string,
  vehicleIdOrReg?: string
): Promise<KycEligibilityResult> {
  await evaluateDocumentExpiries(userId);

  const [profile, pDocs, vehicles, vDocs] = await Promise.all([
    getProfileByUserId(userId),
    listPartnerDocs(userId),
    listVehicles(userId),
    listVehicleDocs({ userId })
  ]);

  const blockingReasons: string[] = [];
  const expiredPartnerDocs = pDocs.filter((d) => d.status === 'Expired');
  const expiredVehicleDocs = vDocs.filter((d) => d.status === 'Expired');

  if (!profile) {
    blockingReasons.push('Partner KYC profile has not been submitted yet. Complete Verification & Documents to accept new loads.');
  } else {
    if (profile.overall_status !== 'Verified') {
      blockingReasons.push(`Partner KYC status is "${profile.overall_status}". Verification must be approved before accepting new loads.`);
    }
    if (expiredPartnerDocs.length > 0) {
      blockingReasons.push(
        `Mandatory partner document(s) expired: ${expiredPartnerDocs.map((d) => d.doc_type.replace(/_/g, ' ')).join(', ')}.`
      );
    }
  }

  const eligibleVehicles = vehicles.filter((v) => {
    if (v.approval_status !== 'Verified') return false;
    const docsForVeh = vDocs.filter((d) => d.vehicle_id === v.id);
    const hasExpired = docsForVeh.some((d) => d.status === 'Expired');
    return !hasExpired;
  });

  let vehicleEligibleForNewLoads = true;
  let vehicleEligibilityChecked = false;

  if (vehicleIdOrReg) {
    vehicleEligibilityChecked = true;
    const norm = normalizeRegNo(vehicleIdOrReg);
    const targetVeh = vehicles.find(
      (v) => v.id === vehicleIdOrReg || v.legacy_vehicle_id === vehicleIdOrReg || v.registration_number === norm
    );
    if (!targetVeh) {
      vehicleEligibleForNewLoads = false;
      blockingReasons.push('Selected vehicle is not registered in Vehicle Verification. Register and verify its RC & Insurance first.');
    } else {
      const targetDocs = vDocs.filter((d) => d.vehicle_id === targetVeh.id);
      const expiredForTarget = targetDocs.filter((d) => d.status === 'Expired');
      if (targetVeh.approval_status !== 'Verified') {
        vehicleEligibleForNewLoads = false;
        blockingReasons.push(
          `Vehicle ${targetVeh.registration_number} status is "${targetVeh.approval_status}". Only independently verified vehicles can be assigned to new loads.`
        );
      } else if (expiredForTarget.length > 0) {
        vehicleEligibleForNewLoads = false;
        blockingReasons.push(
          `Vehicle ${targetVeh.registration_number} has expired document(s): ${expiredForTarget.map((d) => d.doc_type.toUpperCase()).join(', ')}.`
        );
      }
    }
  } else if (profile && (profile.partner_type === 'vehicle_owner' || profile.partner_type === 'fleet_partner')) {
    if (vehicles.length > 0 && eligibleVehicles.length === 0) {
      vehicleEligibleForNewLoads = false;
      blockingReasons.push('None of your registered vehicles are currently verified with valid (non-expired) documents.');
    }
  }

  const partnerEligibleForNewLoads =
    Boolean(profile && profile.overall_status === 'Verified' && expiredPartnerDocs.length === 0) &&
    vehicleEligibleForNewLoads;

  return {
    userId,
    hasKycProfile: Boolean(profile),
    partnerEligibleForNewLoads,
    partnerKycStatus: profile?.overall_status || 'Not Submitted',
    vehicleEligibilityChecked,
    vehicleEligibleForNewLoads,
    eligibleVehiclesCount: eligibleVehicles.length,
    totalRegisteredVehiclesCount: vehicles.length,
    expiredDocumentsCount: expiredPartnerDocs.length + expiredVehicleDocs.length,
    blockingReasons,
    alwaysAllowed: [
      'login',
      'existing_active_bookings',
      'documents_and_resubmission',
      'payments_and_commissions',
      'pod_upload',
      'support'
    ]
  };
}

export const kycRouter = express.Router();

kycRouter.get('/kyc/me', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const targetUserId =
    caller.isAdmin && typeof req.query.userId === 'string' && req.query.userId.trim()
      ? sanitizeText(req.query.userId, 96)
      : caller.userId;

  if (!caller.isAdmin && req.query.userId && req.query.userId !== caller.userId) {
    return res.status(403).json({ success: false, message: 'Cannot access another partner’s KYC records.' });
  }

  const reminders = await evaluateDocumentExpiries(targetUserId);
  const [profile, documents, vehicles, vehicleDocs, eligibility, existingUser, existingLegacyVehicles] = await Promise.all([
    getProfileByUserId(targetUserId),
    listPartnerDocs(targetUserId),
    listVehicles(targetUserId),
    listVehicleDocs({ userId: targetUserId }),
    evaluateKycEligibility(targetUserId),
    findSupabaseUserById(targetUserId),
    findSupabaseVehiclesByOwner(targetUserId)
  ]);

  const requiredPartnerDocs = profile ? getRequiredPartnerDocs(profile) : [];
  const docByType = new Map(documents.map((d) => [d.doc_type, d]));
  const missingPartnerDocs = requiredPartnerDocs.filter((dt) => {
    const d = docByType.get(dt);
    return !d || d.status === 'Not Submitted';
  });

  const vehiclesWithDocs = vehicles.map((v) => {
    const docs = vehicleDocs.filter((d) => d.vehicle_id === v.id);
    const reqDocs = getRequiredVehicleDocs(v);
    const dMap = new Map(docs.map((d) => [d.doc_type, d]));
    const missing = reqDocs.filter((dt) => {
      const found = dMap.get(dt);
      return !found || found.status === 'Not Submitted';
    });
    return {
      ...v,
      requiredDocuments: reqDocs,
      missingDocuments: missing,
      documents: docs
    };
  });

  const notifications = memNotifications.filter((n) => n.recipientId === targetUserId).slice(0, 25);
  const history = [
    ...memPartnerLogs.filter((l) => l.user_id === targetUserId),
    ...memVehicleLogs.filter((l) => l.user_id === targetUserId)
  ]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 40);

  return res.json({
    success: true,
    providerConfigured: isAuthorisedProviderConfigured(),
    profile,
    prefillFromAccount: existingUser
      ? {
          fullLegalName: existingUser.name || '',
          mobileNumber: existingUser.phone || '',
          businessName: existingUser.businessName || '',
          city: existingUser.city || '',
          role: existingUser.role || ''
        }
      : null,
    legacyVehiclesAvailableToImport: (existingLegacyVehicles || []).map((v: any) => ({
      id: v.id,
      registrationNumber: normalizeVehicleNumber(v.registrationNumber || v.registration_number || ''),
      category: v.category || 'truck_14ft',
      modelName: v.modelName || '',
      capacityKg: Number(v.capacityKg || 0),
      permitType: v.permitType || 'state'
    })),
    requiredPartnerDocs,
    missingPartnerDocs,
    documents,
    vehicles: vehiclesWithDocs,
    eligibility,
    expiryReminders: reminders,
    notifications,
    history
  });
});

kycRouter.get('/kyc/eligibility', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const targetUserId =
    caller.isAdmin && typeof req.query.userId === 'string' && req.query.userId.trim()
      ? sanitizeText(req.query.userId, 96)
      : caller.userId;

  const vehicleId = typeof req.query.vehicleId === 'string' ? sanitizeText(req.query.vehicleId, 96) : undefined;
  const eligibility = await evaluateKycEligibility(targetUserId, vehicleId);
  return res.json({ success: true, eligibility });
});

kycRouter.post('/kyc/profile', kycWriteRateLimiter, async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  if (!caller.isAdmin && !isPartnerSessionRole(caller.session?.role)) {
    return res.status(403).json({
      success: false,
      message: 'Only drivers, vehicle owners, fleet partners, or transporters can submit Partner KYC.'
    });
  }

  const userId = caller.isAdmin && req.body?.userId ? sanitizeText(req.body.userId, 96) : caller.userId;
  const partnerType = inferPartnerTypeFromRole(caller.session?.role, req.body?.partner_type);
  const fullLegalName = sanitizeText(req.body?.full_legal_name, 140);
  const mobileNumber = sanitizeText(req.body?.mobile_number || caller.session?.phone10, 20);
  const address = sanitizeText(req.body?.address, 400);

  if (fullLegalName.length < 2 || mobileNumber.length < 10 || address.length < 5) {
    return res.status(400).json({
      success: false,
      message: 'Full legal name, valid mobile number, and address are required.'
    });
  }

  const panNumber = normalizePan(req.body?.pan_number);
  if (panNumber && !isValidPan(panNumber)) {
    return res.status(400).json({ success: false, message: 'Invalid PAN format (expected e.g. ABCDE1234F).' });
  }

  const gstRegistered = Boolean(req.body?.gst_registered);
  const gstin = sanitizeText(req.body?.gstin, 15).toUpperCase() || null;
  if (gstRegistered && gstin && !isValidGstin(gstin)) {
    return res.status(400).json({ success: false, message: 'Invalid 15-character GSTIN format.' });
  }

  const bankIfsc = sanitizeText(req.body?.bank_ifsc, 16).toUpperCase() || null;
  if (bankIfsc && !isValidIfsc(bankIfsc)) {
    return res.status(400).json({ success: false, message: 'Invalid bank IFSC code format (e.g. SBIN0001234).' });
  }

  const rawAcct = sanitizeText(req.body?.bank_account_number || req.body?.bank_account_last4, 32).replace(/\D/g, '');
  const bankLast4 = rawAcct ? rawAcct.slice(-4) : null;

  const existing = await getProfileByUserId(userId);
  const nowIso = new Date().toISOString();
  const prevStatus = existing?.overall_status || 'Not Submitted';

  const profile: PartnerKycProfileRecord = {
    id: existing?.id || crypto.randomUUID(),
    user_id: userId,
    partner_type: partnerType,
    full_legal_name: fullLegalName,
    date_of_birth: sanitizeDate(req.body?.date_of_birth),
    mobile_number: mobileNumber,
    address,
    pan_number: panNumber,
    driving_licence_number: sanitizeText(req.body?.driving_licence_number, 32).toUpperCase() || null,
    driving_licence_class: sanitizeText(req.body?.driving_licence_class, 40).toUpperCase() || null,
    driving_licence_valid_upto: sanitizeDate(req.body?.driving_licence_valid_upto),
    bank_account_holder: sanitizeText(req.body?.bank_account_holder, 140) || null,
    bank_name: sanitizeText(req.body?.bank_name, 120) || null,
    bank_account_last4: bankLast4 || existing?.bank_account_last4 || null,
    bank_ifsc: bankIfsc,
    ownership_or_authorisation_type: sanitizeText(req.body?.ownership_or_authorisation_type, 40) || 'self_owned',
    legal_business_name: sanitizeText(req.body?.legal_business_name, 180) || null,
    trade_name: sanitizeText(req.body?.trade_name, 180) || null,
    business_type: sanitizeText(req.body?.business_type, 40) || null,
    gst_registered: gstRegistered,
    gstin: gstRegistered ? gstin : null,
    cin_or_llpin: sanitizeText(req.body?.cin_or_llpin, 30).toUpperCase() || null,
    business_address: sanitizeText(req.body?.business_address, 400) || null,
    authorised_rep_name: sanitizeText(req.body?.authorised_rep_name, 140) || null,
    authorised_rep_phone: sanitizeText(req.body?.authorised_rep_phone, 20) || null,
    authorised_rep_designation: sanitizeText(req.body?.authorised_rep_designation, 80) || null,
    personal_kyc_status:
      existing?.personal_kyc_status === 'Verified' ? 'Verified' : 'Pending Verification',
    business_kyc_status:
      partnerType === 'fleet_partner'
        ? existing?.business_kyc_status === 'Verified'
          ? 'Verified'
          : 'Pending Verification'
        : 'Not Submitted',
    overall_status:
      existing?.overall_status === 'Verified' ? 'Verified' : 'Pending Verification',
    verification_source: existing?.verification_source || 'none',
    government_verified: existing?.government_verified || false,
    rejection_remarks: existing?.overall_status === 'Verified' ? existing.rejection_remarks : null,
    reviewed_by: existing?.reviewed_by || null,
    reviewed_at: existing?.reviewed_at || null,
    submitted_at: existing?.submitted_at || nowIso,
    created_at: existing?.created_at || nowIso,
    updated_at: nowIso
  };

  await saveProfile(profile);
  await appendPartnerLog({
    profile_id: profile.id,
    user_id: userId,
    actor_id: caller.userId,
    actor_role: caller.isAdmin ? 'admin' : String(caller.session?.role || 'partner'),
    action: existing ? 'kyc_profile_updated' : 'kyc_profile_submitted',
    previous_status: prevStatus,
    new_status: profile.overall_status,
    remarks: `Partner KYC profile saved (${partnerType})`
  });

  emitKycNotification({
    recipientId: 'admin',
    recipientRole: 'admin',
    eventType: 'kyc_submitted',
    title: `Partner KYC Submitted (${partnerType.replace(/_/g, ' ')})`,
    message: `${profile.full_legal_name} submitted KYC details for review.`,
    linkId: profile.id
  });

  return res.status(existing ? 200 : 201).json({ success: true, profile });
});

kycRouter.post('/kyc/documents/upload', kycWriteRateLimiter, async (req, res) => {
  try {
    const caller = requireCaller(req, res);
    if (!caller) return;

    const userId = caller.isAdmin && req.body?.userId ? sanitizeText(req.body.userId, 96) : caller.userId;
    const profile = await getProfileByUserId(userId);
    if (!profile) {
      return res.status(400).json({
        success: false,
        message: 'Please save your Partner KYC Profile details first before uploading documents.'
      });
    }

    const docType = sanitizeText(req.body?.doc_type, 48) as PartnerDocType;
    const validDocTypes = new Set<PartnerDocType>([
      'profile_photo',
      'pan_card',
      'driving_licence',
      'bank_account_proof',
      'vehicle_authorisation_proof',
      'business_registration_proof',
      'gst_certificate',
      'mca_cin_llpin_proof',
      'authorisation_letter'
    ]);
    if (!validDocTypes.has(docType)) {
      return res.status(400).json({ success: false, message: 'Invalid partner document type.' });
    }

    const decoded = decodeBase64Upload(req.body?.file_base64, req.body?.mime_type);
    if (!decoded.ok) {
      return res.status(400).json({ success: false, message: decoded.error });
    }

    const safeName = sanitizeText(req.body?.file_name || `${docType}`, 100).replace(/[^a-zA-Z0-9._-]/g, '_');
    const ext = decoded.mimeType === 'application/pdf' ? 'pdf' : decoded.mimeType.split('/')[1] || 'bin';
    const storagePath = `partners/${userId}/${docType}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;

    const uploadRes = await storePrivateDocumentBinary(storagePath, decoded.buffer, decoded.mimeType, safeName, userId);
    const savedPath = uploadRes.driveUrl || storagePath;

    const existingDocs = await listPartnerDocs(userId);
    const existing = existingDocs.find((d) => d.doc_type === docType);
    const prevStatus = existing?.status || 'Not Submitted';
    const nowIso = new Date().toISOString();

    const documentNumber = sanitizeText(req.body?.document_number, 64).toUpperCase() || null;
    const holderName = sanitizeText(req.body?.holder_name, 140) || profile.full_legal_name;
    const expiryDate = sanitizeDate(req.body?.expiry_date);

    let status: KycDocStatus = 'Pending Verification';
    let verificationSource: VerificationSource = 'none';
    let governmentVerified = false;
    let providerName: string | null = null;
    let providerRef: string | null = null;
    let providerSummary: Record<string, unknown> = {};

    if (
      isAuthorisedProviderConfigured() &&
      documentNumber &&
      (docType === 'pan_card' || docType === 'driving_licence' || docType === 'gst_certificate' || docType === 'mca_cin_llpin_proof')
    ) {
      const checkType =
        docType === 'pan_card'
          ? 'pan'
          : docType === 'driving_licence'
            ? 'driving_licence'
            : docType === 'gst_certificate'
              ? 'gstin'
              : 'mca_cin';
      const checkRes = await runAuthorisedProviderCheck({
        checkType,
        documentNumber,
        holderName,
        dob: profile.date_of_birth
      });
      providerName = checkRes.providerName;
      providerRef = checkRes.referenceId;
      providerSummary = checkRes.summary;
      if (checkRes.governmentVerified) {
        status = 'Verified';
        verificationSource = 'authorised_provider_api';
        governmentVerified = true;
      }
    }

    const docRecord: PartnerKycDocumentRecord = {
      id: existing?.id || crypto.randomUUID(),
      profile_id: profile.id,
      user_id: userId,
      doc_type: docType,
      document_number: documentNumber,
      holder_name: holderName,
      issue_date: sanitizeDate(req.body?.issue_date),
      expiry_date: expiryDate,
      storage_bucket: STORAGE_BUCKET,
      storage_path: savedPath,
      file_name: safeName,
      mime_type: decoded.mimeType,
      file_size_bytes: decoded.buffer.length,
      status,
      verification_source: verificationSource,
      government_verified: governmentVerified,
      provider_name: providerName,
      provider_reference_id: providerRef,
      provider_summary: providerSummary,
      rejection_reason: null,
      reviewed_by: governmentVerified ? 'authorised_provider_api' : null,
      reviewed_at: governmentVerified ? nowIso : null,
      uploaded_at: nowIso,
      created_at: existing?.created_at || nowIso,
      updated_at: nowIso
    };

    await savePartnerDoc(docRecord);

    if (['Rejected', 'Resubmission Required', 'Expired', 'Not Submitted'].includes(profile.overall_status)) {
      profile.overall_status = 'Pending Verification';
      profile.personal_kyc_status = 'Pending Verification';
      if (profile.partner_type === 'fleet_partner') profile.business_kyc_status = 'Pending Verification';
      await saveProfile(profile);
    }

    await appendPartnerLog({
      profile_id: profile.id,
      document_id: docRecord.id,
      user_id: userId,
      actor_id: caller.userId,
      actor_role: caller.isAdmin ? 'admin' : String(caller.session?.role || 'partner'),
      action: existing ? 'partner_document_resubmitted' : 'partner_document_uploaded',
      previous_status: prevStatus,
      new_status: docRecord.status,
      verification_source: docRecord.verification_source,
      remarks: `Uploaded ${docType} to Google Drive`
    });

    return res.status(201).json({ success: true, url: savedPath, document: docRecord });
  } catch (err: any) {
    console.error('[kyc/documents/upload] error:', err?.message || err);
    return res.status(502).json({
      success: false,
      message: err?.message || 'Document upload to Google Drive failed. Please try again.'
    });
  }
});

kycRouter.post('/kyc/vehicles', kycWriteRateLimiter, async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  if (!caller.isAdmin && !isPartnerSessionRole(caller.session?.role)) {
    return res.status(403).json({ success: false, message: 'Only partner accounts can register vehicles.' });
  }

  const userId = caller.isAdmin && req.body?.userId ? sanitizeText(req.body.userId, 96) : caller.userId;
  const regNo = normalizeRegNo(req.body?.registration_number);
  if (!isValidVehicleNumber(regNo)) {
    return res.status(400).json({
      success: false,
      message: VEHICLE_NUMBER_FORMAT_ERROR
    });
  }

  const allKycVehicles = await listVehicles();
  const kycDup = allKycVehicles.find((v) => normalizeRegNo(v.registration_number) === regNo);
  if (kycDup) {
    const sameOwner = String(kycDup.user_id || '') === userId;
    return res.status(409).json({
      success: false,
      message: sameOwner
        ? `Vehicle ${regNo} is already registered under your account.`
        : `Vehicle ${regNo} is already registered on Zuggi under another partner account.`,
      ...(sameOwner ? { vehicle: kycDup } : {})
    });
  }

  const legacyVehicleId = sanitizeText(req.body?.legacy_vehicle_id, 96) || null;
  const globalDup = await findDuplicateVehicleByRegNumber(regNo, legacyVehicleId ? [legacyVehicleId] : []);
  if (globalDup && String(globalDup.ownerId || '') !== userId) {
    return res.status(409).json({
      success: false,
      message: `Vehicle ${regNo} is already registered on Zuggi under another partner account.`
    });
  }

  const profile = await getProfileByUserId(userId);
  const nowIso = new Date().toISOString();

  const vehicle: PartnerVehicleRecord = {
    id: crypto.randomUUID(),
    user_id: userId,
    profile_id: profile?.id || null,
    legacy_vehicle_id: sanitizeText(req.body?.legacy_vehicle_id, 96) || null,
    registration_number: regNo,
    vehicle_category: sanitizeText(req.body?.vehicle_category || 'truck_14ft', 60),
    model_name: sanitizeText(req.body?.model_name, 120) || null,
    capacity_kg: Math.max(0, Number(req.body?.capacity_kg || 0) || 0),
    permit_type: sanitizeText(req.body?.permit_type || 'state', 32),
    ownership_type: sanitizeText(req.body?.ownership_type || 'self_owned', 32),
    owner_name_on_rc: sanitizeText(req.body?.owner_name_on_rc, 140) || null,
    chassis_last5: sanitizeText(req.body?.chassis_last5, 10).toUpperCase() || null,
    fitness_applicable: req.body?.fitness_applicable !== false,
    permit_applicable: req.body?.permit_applicable !== false,
    puc_applicable: req.body?.puc_applicable !== false,
    approval_status: 'Not Submitted',
    verification_source: 'none',
    government_verified: false,
    rejection_remarks: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: nowIso,
    updated_at: nowIso
  };

  await saveVehicle(vehicle);
  await appendVehicleLog({
    vehicle_id: vehicle.id,
    user_id: userId,
    actor_id: caller.userId,
    actor_role: caller.isAdmin ? 'admin' : String(caller.session?.role || 'partner'),
    action: 'vehicle_registered_for_kyc',
    previous_status: null,
    new_status: vehicle.approval_status,
    remarks: `Registered vehicle ${regNo} for independent verification`
  });

  return res.status(201).json({ success: true, vehicle });
});

kycRouter.post('/kyc/vehicles/:vehicleId/documents/upload', kycWriteRateLimiter, async (req, res) => {
  try {
    const caller = requireCaller(req, res);
    if (!caller) return;

    const vehicleId = sanitizeText(req.params.vehicleId, 96);
    const vehicle = await getVehicleById(vehicleId);
    if (!vehicle) {
      return res.status(404).json({ success: false, message: 'Vehicle not found.' });
    }
    if (!caller.isAdmin && vehicle.user_id !== caller.userId) {
      return res.status(403).json({ success: false, message: 'You can only upload documents for your own vehicles.' });
    }

    const docType = sanitizeText(req.body?.doc_type, 40) as VehicleDocType;
    const validTypes = new Set<VehicleDocType>(['rc', 'insurance', 'fitness', 'permit', 'puc', 'ownership_authorisation']);
    if (!validTypes.has(docType)) {
      return res.status(400).json({ success: false, message: 'Invalid vehicle document type.' });
    }

    const decoded = decodeBase64Upload(req.body?.file_base64, req.body?.mime_type);
    if (!decoded.ok) {
      return res.status(400).json({ success: false, message: decoded.error });
    }

    const safeName = sanitizeText(req.body?.file_name || `${vehicle.registration_number}_${docType}`, 100).replace(
      /[^a-zA-Z0-9._-]/g,
      '_'
    );
    const ext = decoded.mimeType === 'application/pdf' ? 'pdf' : decoded.mimeType.split('/')[1] || 'bin';
    const storagePath = `vehicles/${vehicle.user_id}/${vehicle.id}/${docType}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${ext}`;

    const uploadRes = await storePrivateDocumentBinary(storagePath, decoded.buffer, decoded.mimeType, safeName, vehicle.user_id);
    const savedPath = uploadRes.driveUrl || storagePath;

    const existingDocs = await listVehicleDocs({ vehicleId: vehicle.id });
    const existing = existingDocs.find((d) => d.doc_type === docType);
    const prevStatus = existing?.status || 'Not Submitted';
    const nowIso = new Date().toISOString();

    const documentNumber = sanitizeText(req.body?.document_number || (docType === 'rc' ? vehicle.registration_number : ''), 64).toUpperCase() || null;
    const expiryDate = sanitizeDate(req.body?.expiry_date);

    let status: KycDocStatus = 'Pending Verification';
    let verificationSource: VerificationSource = 'none';
    let governmentVerified = false;
    let providerName: string | null = null;
    let providerRef: string | null = null;
    let providerSummary: Record<string, unknown> = {};

    if (docType === 'rc' && isAuthorisedProviderConfigured()) {
      const vahanRes = await runAuthorisedProviderCheck({
        checkType: 'vahan_rc',
        documentNumber: vehicle.registration_number,
        holderName: vehicle.owner_name_on_rc
      });
      providerName = vahanRes.providerName;
      providerRef = vahanRes.referenceId;
      providerSummary = vahanRes.summary;
      if (vahanRes.governmentVerified) {
        status = 'Verified';
        verificationSource = 'authorised_provider_api';
        governmentVerified = true;
      }
    }

    const docRecord: VehicleDocumentRecord = {
      id: existing?.id || crypto.randomUUID(),
      vehicle_id: vehicle.id,
      user_id: vehicle.user_id,
      doc_type: docType,
      document_number: documentNumber,
      holder_name: sanitizeText(req.body?.holder_name, 140) || vehicle.owner_name_on_rc,
      issue_date: sanitizeDate(req.body?.issue_date),
      expiry_date: expiryDate,
      storage_bucket: STORAGE_BUCKET,
      storage_path: savedPath,
      file_name: safeName,
      mime_type: decoded.mimeType,
      file_size_bytes: decoded.buffer.length,
      status,
      verification_source: verificationSource,
      government_verified: governmentVerified,
      provider_name: providerName,
      provider_reference_id: providerRef,
      provider_summary: providerSummary,
      rejection_reason: null,
      reviewed_by: governmentVerified ? 'authorised_provider_api' : null,
      reviewed_at: governmentVerified ? nowIso : null,
      uploaded_at: nowIso,
      created_at: existing?.created_at || nowIso,
      updated_at: nowIso
    };

    await saveVehicleDoc(docRecord);

    if (['Not Submitted', 'Rejected', 'Resubmission Required', 'Expired'].includes(vehicle.approval_status)) {
      vehicle.approval_status = 'Pending Verification';
      await saveVehicle(vehicle);
    }

    await appendVehicleLog({
      vehicle_id: vehicle.id,
      document_id: docRecord.id,
      user_id: vehicle.user_id,
      actor_id: caller.userId,
      actor_role: caller.isAdmin ? 'admin' : String(caller.session?.role || 'partner'),
      action: existing ? 'vehicle_document_resubmitted' : 'vehicle_document_uploaded',
      previous_status: prevStatus,
      new_status: docRecord.status,
      verification_source: docRecord.verification_source,
      remarks: `Uploaded ${docType.toUpperCase()} for ${vehicle.registration_number} to Google Drive`
    });

    return res.status(201).json({ success: true, url: savedPath, document: docRecord });
  } catch (err: any) {
    console.error('[kyc/vehicles/documents/upload] error:', err?.message || err);
    return res.status(502).json({
      success: false,
      message: err?.message || 'Vehicle document upload to Google Drive failed. Please try again.'
    });
  }
});

kycRouter.get('/kyc/documents/:scope/:docId/view-url', async (req, res) => {
  const caller = requireCaller(req, res);
  if (!caller) return;

  const scope = sanitizeText(req.params.scope, 16);
  const docId = sanitizeText(req.params.docId, 96);

  let doc: PartnerKycDocumentRecord | VehicleDocumentRecord | undefined;
  if (scope === 'partner') {
    const all = await listPartnerDocs(caller.isAdmin ? undefined : caller.userId);
    doc = all.find((d) => d.id === docId);
  } else if (scope === 'vehicle') {
    const all = await listVehicleDocs(caller.isAdmin ? undefined : { userId: caller.userId });
    doc = all.find((d) => d.id === docId);
  } else {
    return res.status(400).json({ success: false, message: 'Invalid scope (partner or vehicle).' });
  }

  if (!doc) {
    return res.status(404).json({ success: false, message: 'Document not found or access denied.' });
  }
  if (!caller.isAdmin && doc.user_id !== caller.userId) {
    return res.status(403).json({ success: false, message: 'Access denied.' });
  }
  if (!doc.storage_path) {
    return res.status(404).json({ success: false, message: 'No uploaded file found for this document.' });
  }

  const signed = await createPrivateSignedViewUrl(doc.storage_path, caller.userId);
  return res.json({
    success: true,
    ...signed,
    fileName: doc.file_name,
    mimeType: doc.mime_type
  });
});

kycRouter.get('/kyc/documents/blob/:token', (req, res) => {
  const verified = verifyBlobViewToken(req.params.token);
  if (!verified) {
    return res.status(401).json({ success: false, message: 'Signed document link expired or invalid.' });
  }
  const blob = memBlobStore.get(verified.storagePath);
  if (!blob) {
    return res.status(404).json({ success: false, message: 'Document file not found.' });
  }
  res.setHeader('Content-Type', blob.mimeType);
  res.setHeader('Content-Disposition', `inline; filename="${blob.fileName.replace(/"/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  return res.send(blob.buffer);
});

kycRouter.get('/kyc/admin/overview', async (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const reminders = await evaluateDocumentExpiries();
  const [profiles, partnerDocs, vehicles, vehicleDocs] = await Promise.all([
    listAllProfiles(),
    listPartnerDocs(),
    listVehicles(),
    listVehicleDocs()
  ]);

  const partnerTypeFilter = sanitizeText(req.query.partnerType, 40);
  const statusFilter = sanitizeText(req.query.status, 40);
  const search = sanitizeText(req.query.q, 80).toLowerCase();

  let applications = profiles.map((p) => {
    const pDocs = partnerDocs.filter((d) => d.user_id === p.user_id);
    const pVehs = vehicles
      .filter((v) => v.user_id === p.user_id)
      .map((v) => ({
        ...v,
        documents: vehicleDocs.filter((d) => d.vehicle_id === v.id)
      }));
    return {
      profile: p,
      requiredPartnerDocs: getRequiredPartnerDocs(p),
      documents: pDocs,
      vehicles: pVehs
    };
  });

  if (partnerTypeFilter && partnerTypeFilter !== 'ALL') {
    applications = applications.filter((a) => a.profile.partner_type === partnerTypeFilter);
  }
  if (statusFilter && statusFilter !== 'ALL') {
    applications = applications.filter((a) => a.profile.overall_status === statusFilter);
  }
  if (search) {
    applications = applications.filter(
      (a) =>
        a.profile.full_legal_name.toLowerCase().includes(search) ||
        a.profile.mobile_number.toLowerCase().includes(search) ||
        (a.profile.legal_business_name || '').toLowerCase().includes(search) ||
        (a.profile.pan_number || '').toLowerCase().includes(search) ||
        a.vehicles.some((v) => v.registration_number.toLowerCase().includes(search))
    );
  }

  const auditLogs = [...memPartnerLogs, ...memVehicleLogs]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 150);

  const summary = {
    totalApplications: profiles.length,
    pendingReviewCount: profiles.filter((p) =>
      ['Uploaded', 'Pending Verification', 'Under Review'].includes(p.overall_status)
    ).length,
    verifiedPartnersCount: profiles.filter((p) => p.overall_status === 'Verified').length,
    resubmissionOrRejectedCount: profiles.filter((p) =>
      ['Rejected', 'Resubmission Required'].includes(p.overall_status)
    ).length,
    totalVehiclesCount: vehicles.length,
    pendingVehiclesCount: vehicles.filter((v) =>
      ['Uploaded', 'Pending Verification', 'Under Review'].includes(v.approval_status)
    ).length,
    verifiedVehiclesCount: vehicles.filter((v) => v.approval_status === 'Verified').length,
    expiringOrExpiredDocsCount: reminders.length
  };

  return res.json({
    success: true,
    nativeTablesActive: await hasNativeKycTables(),
    providerConfigured: isAuthorisedProviderConfigured(),
    summary,
    applications,
    vehicles: vehicles.map((v) => ({
      ...v,
      documents: vehicleDocs.filter((d) => d.vehicle_id === v.id)
    })),
    expiryReminders: reminders,
    auditLogs,
    notifications: memNotifications.filter((n) => n.recipientRole === 'admin').slice(0, 30)
  });
});

kycRouter.post('/kyc/admin/documents/:scope/:docId/review', async (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const scope = sanitizeText(req.params.scope, 16);
  const docId = sanitizeText(req.params.docId, 96);
  const decision = sanitizeText(req.body?.status, 40) as KycDocStatus;
  const remarks = sanitizeText(req.body?.remarks, 500);

  const allowedDecisions = new Set<KycDocStatus>([
    'Under Review',
    'Verified',
    'Rejected',
    'Resubmission Required'
  ]);
  if (!allowedDecisions.has(decision)) {
    return res.status(400).json({ success: false, message: 'Invalid review decision.' });
  }
  if ((decision === 'Rejected' || decision === 'Resubmission Required') && remarks.length < 5) {
    return res.status(400).json({
      success: false,
      message: 'Rejection or resubmission remarks (min 5 characters) are mandatory.'
    });
  }

  const nowIso = new Date().toISOString();

  if (scope === 'partner') {
    const docs = await listPartnerDocs();
    const doc = docs.find((d) => d.id === docId);
    if (!doc) return res.status(404).json({ success: false, message: 'Partner document not found.' });

    const prevStatus = doc.status;
    doc.status = decision;
    if (decision === 'Verified') {
      doc.verification_source = doc.government_verified ? 'authorised_provider_api' : 'manual_admin';
      doc.rejection_reason = null;
    } else if (decision === 'Rejected' || decision === 'Resubmission Required') {
      doc.verification_source = 'manual_admin';
      doc.government_verified = false;
      doc.rejection_reason = remarks;
    }
    doc.reviewed_by = admin.actor;
    doc.reviewed_at = nowIso;
    await savePartnerDoc(doc);

    await appendPartnerLog({
      profile_id: doc.profile_id,
      document_id: doc.id,
      user_id: doc.user_id,
      actor_id: admin.actor,
      actor_role: 'admin',
      action: `admin_partner_doc_${decision.toLowerCase().replace(/\s+/g, '_')}`,
      previous_status: prevStatus,
      new_status: decision,
      verification_source: doc.verification_source,
      remarks: remarks || `Admin marked ${doc.doc_type} as ${decision}`
    });

    if (decision === 'Rejected' || decision === 'Resubmission Required') {
      const prof = await getProfileById(doc.profile_id);
      emitKycNotification({
        recipientId: doc.user_id,
        recipientRole: partnerTypeToRole(prof?.partner_type),
        eventType: decision === 'Rejected' ? 'kyc_rejected' : 'kyc_resubmission_required',
        title: `Document ${decision}: ${doc.doc_type.replace(/_/g, ' ').toUpperCase()}`,
        message: remarks,
        linkId: doc.id
      });
    }

    return res.json({ success: true, document: doc });
  }

  if (scope === 'vehicle') {
    const docs = await listVehicleDocs();
    const doc = docs.find((d) => d.id === docId);
    if (!doc) return res.status(404).json({ success: false, message: 'Vehicle document not found.' });

    const prevStatus = doc.status;
    doc.status = decision;
    if (decision === 'Verified') {
      doc.verification_source = doc.government_verified ? 'authorised_provider_api' : 'manual_admin';
      doc.rejection_reason = null;
    } else if (decision === 'Rejected' || decision === 'Resubmission Required') {
      doc.verification_source = 'manual_admin';
      doc.government_verified = false;
      doc.rejection_reason = remarks;
    }
    doc.reviewed_by = admin.actor;
    doc.reviewed_at = nowIso;
    await saveVehicleDoc(doc);

    await appendVehicleLog({
      vehicle_id: doc.vehicle_id,
      document_id: doc.id,
      user_id: doc.user_id,
      actor_id: admin.actor,
      actor_role: 'admin',
      action: `admin_vehicle_doc_${decision.toLowerCase().replace(/\s+/g, '_')}`,
      previous_status: prevStatus,
      new_status: decision,
      verification_source: doc.verification_source,
      remarks: remarks || `Admin marked vehicle ${doc.doc_type} as ${decision}`
    });

    return res.json({ success: true, document: doc });
  }

  return res.status(400).json({ success: false, message: 'Invalid scope.' });
});

kycRouter.post('/kyc/admin/profiles/:profileId/review', async (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const profileId = sanitizeText(req.params.profileId, 96);
  const decision = sanitizeText(req.body?.status, 40) as KycDocStatus;
  const remarks = sanitizeText(req.body?.remarks, 500);

  const allowed = new Set<KycDocStatus>(['Under Review', 'Verified', 'Rejected', 'Resubmission Required']);
  if (!allowed.has(decision)) {
    return res.status(400).json({ success: false, message: 'Invalid KYC decision.' });
  }
  if ((decision === 'Rejected' || decision === 'Resubmission Required') && remarks.length < 5) {
    return res.status(400).json({ success: false, message: 'Remarks (min 5 characters) are mandatory.' });
  }

  const profile = await getProfileById(profileId);
  if (!profile) return res.status(404).json({ success: false, message: 'Partner KYC profile not found.' });

  const prevStatus = profile.overall_status;
  const nowIso = new Date().toISOString();
  const docs = await listPartnerDocs(profile.user_id);
  const allDocsGovVerified = docs.length > 0 && docs.every((d) => d.government_verified);

  profile.overall_status = decision;
  profile.personal_kyc_status = decision;
  if (profile.partner_type === 'fleet_partner') {
    profile.business_kyc_status = decision;
  }
  profile.verification_source = decision === 'Verified' && allDocsGovVerified ? 'authorised_provider_api' : 'manual_admin';
  profile.government_verified = decision === 'Verified' && allDocsGovVerified;
  profile.rejection_remarks = decision === 'Verified' ? null : remarks || null;
  profile.reviewed_by = admin.actor;
  profile.reviewed_at = nowIso;

  await saveProfile(profile);

  await appendPartnerLog({
    profile_id: profile.id,
    user_id: profile.user_id,
    actor_id: admin.actor,
    actor_role: 'admin',
    action: `admin_partner_kyc_${decision.toLowerCase().replace(/\s+/g, '_')}`,
    previous_status: prevStatus,
    new_status: decision,
    verification_source: profile.verification_source,
    remarks: remarks || `Admin set Partner KYC status to ${decision} (vehicles remain independently verified)`
  });

  emitKycNotification({
    recipientId: profile.user_id,
    recipientRole: partnerTypeToRole(profile.partner_type),
    eventType:
      decision === 'Verified'
        ? 'kyc_verified'
        : decision === 'Rejected'
          ? 'kyc_rejected'
          : 'kyc_resubmission_required',
    title: `Partner KYC ${decision}`,
    message:
      decision === 'Verified'
        ? 'Your Partner KYC has been verified by Zuggi Admin. Ensure each vehicle has verified RC & Insurance to accept loads.'
        : remarks || `Your Partner KYC status is now ${decision}.`,
    linkId: profile.id
  });

  return res.json({ success: true, profile });
});

kycRouter.post('/kyc/admin/vehicles/:vehicleId/review', async (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const vehicleId = sanitizeText(req.params.vehicleId, 96);
  const decision = sanitizeText(req.body?.status, 40) as KycDocStatus;
  const remarks = sanitizeText(req.body?.remarks, 500);

  const allowed = new Set<KycDocStatus>(['Under Review', 'Verified', 'Rejected', 'Resubmission Required']);
  if (!allowed.has(decision)) {
    return res.status(400).json({ success: false, message: 'Invalid vehicle review decision.' });
  }
  if ((decision === 'Rejected' || decision === 'Resubmission Required') && remarks.length < 5) {
    return res.status(400).json({ success: false, message: 'Remarks (min 5 characters) are mandatory.' });
  }

  const vehicle = await getVehicleById(vehicleId);
  if (!vehicle) return res.status(404).json({ success: false, message: 'Vehicle not found.' });

  const docs = await listVehicleDocs({ vehicleId: vehicle.id });
  const expiredDocs = docs.filter((d) => d.status === 'Expired');
  if (decision === 'Verified' && expiredDocs.length > 0) {
    return res.status(400).json({
      success: false,
      message: `Cannot approve vehicle ${vehicle.registration_number} while mandatory document(s) are expired: ${expiredDocs.map((d) => d.doc_type.toUpperCase()).join(', ')}.`
    });
  }

  const prevStatus = vehicle.approval_status;
  const nowIso = new Date().toISOString();
  const rcDoc = docs.find((d) => d.doc_type === 'rc');
  const isGovVerified = Boolean(decision === 'Verified' && rcDoc?.government_verified);

  vehicle.approval_status = decision;
  vehicle.verification_source = isGovVerified ? 'authorised_provider_api' : 'manual_admin';
  vehicle.government_verified = isGovVerified;
  vehicle.rejection_remarks = decision === 'Verified' ? null : remarks || null;
  vehicle.reviewed_by = admin.actor;
  vehicle.reviewed_at = nowIso;
  await saveVehicle(vehicle);

  await appendVehicleLog({
    vehicle_id: vehicle.id,
    user_id: vehicle.user_id,
    actor_id: admin.actor,
    actor_role: 'admin',
    action: `admin_vehicle_${decision.toLowerCase().replace(/\s+/g, '_')}`,
    previous_status: prevStatus,
    new_status: decision,
    verification_source: vehicle.verification_source,
    remarks: remarks || `Admin set vehicle ${vehicle.registration_number} status to ${decision}`
  });

  const prof = await getProfileByUserId(vehicle.user_id);
  emitKycNotification({
    recipientId: vehicle.user_id,
    recipientRole: partnerTypeToRole(prof?.partner_type),
    eventType: decision === 'Verified' ? 'vehicle_verified' : 'vehicle_rejected',
    title: `Vehicle ${vehicle.registration_number} ${decision}`,
    message:
      decision === 'Verified'
        ? `Vehicle ${vehicle.registration_number} has been verified and is eligible for load assignments.`
        : remarks || `Vehicle ${vehicle.registration_number} status changed to ${decision}.`,
    linkId: vehicle.id
  });

  return res.json({ success: true, vehicle });
});

kycRouter.post('/kyc/admin/documents/:scope/:docId/provider-verify', async (req, res) => {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const scope = sanitizeText(req.params.scope, 16);
  const docId = sanitizeText(req.params.docId, 96);

  if (scope === 'partner') {
    const docs = await listPartnerDocs();
    const doc = docs.find((d) => d.id === docId);
    if (!doc) return res.status(404).json({ success: false, message: 'Partner document not found.' });
    if (!doc.document_number) {
      return res.status(400).json({ success: false, message: 'Document number is required for provider verification.' });
    }
    const checkMap: Partial<Record<PartnerDocType, 'pan' | 'driving_licence' | 'gstin' | 'mca_cin'>> = {
      pan_card: 'pan',
      driving_licence: 'driving_licence',
      gst_certificate: 'gstin',
      mca_cin_llpin_proof: 'mca_cin'
    };
    const checkType = checkMap[doc.doc_type];
    if (!checkType) {
      return res.status(400).json({ success: false, message: 'Automated provider check is not applicable for this document type.' });
    }

    const prof = await getProfileById(doc.profile_id);
    const result = await runAuthorisedProviderCheck({
      checkType,
      documentNumber: doc.document_number,
      holderName: doc.holder_name || prof?.full_legal_name,
      dob: prof?.date_of_birth
    });

    doc.provider_name = result.providerName;
    doc.provider_reference_id = result.referenceId;
    doc.provider_summary = result.summary;
    if (result.governmentVerified) {
      doc.status = 'Verified';
      doc.verification_source = 'authorised_provider_api';
      doc.government_verified = true;
      doc.reviewed_by = admin.actor;
      doc.reviewed_at = new Date().toISOString();
    }
    await savePartnerDoc(doc);
    await appendPartnerLog({
      profile_id: doc.profile_id,
      document_id: doc.id,
      user_id: doc.user_id,
      actor_id: admin.actor,
      actor_role: 'admin',
      action: 'provider_api_verification_attempt',
      new_status: doc.status,
      verification_source: doc.verification_source,
      remarks: result.message
    });
    return res.json({ success: true, result, document: doc });
  }

  if (scope === 'vehicle') {
    const docs = await listVehicleDocs();
    const doc = docs.find((d) => d.id === docId);
    if (!doc) return res.status(404).json({ success: false, message: 'Vehicle document not found.' });
    const veh = await getVehicleById(doc.vehicle_id);
    if (!veh) return res.status(404).json({ success: false, message: 'Vehicle not found.' });

    const result = await runAuthorisedProviderCheck({
      checkType: 'vahan_rc',
      documentNumber: doc.document_number || veh.registration_number,
      holderName: veh.owner_name_on_rc
    });

    doc.provider_name = result.providerName;
    doc.provider_reference_id = result.referenceId;
    doc.provider_summary = result.summary;
    if (result.governmentVerified) {
      doc.status = 'Verified';
      doc.verification_source = 'authorised_provider_api';
      doc.government_verified = true;
      doc.reviewed_by = admin.actor;
      doc.reviewed_at = new Date().toISOString();
    }
    await saveVehicleDoc(doc);
    await appendVehicleLog({
      vehicle_id: doc.vehicle_id,
      document_id: doc.id,
      user_id: doc.user_id,
      actor_id: admin.actor,
      actor_role: 'admin',
      action: 'vahan_provider_verification_attempt',
      new_status: doc.status,
      verification_source: doc.verification_source,
      remarks: result.message
    });
    return res.json({ success: true, result, document: doc });
  }

  return res.status(400).json({ success: false, message: 'Invalid scope.' });
});

// =============================================================================
// AI-POWERED KYC DOCUMENT AUTO-CAPTURE (OCR) — POST /api/kyc/extract-document
// =============================================================================

type KycOcrDocumentType = 'pan' | 'dl' | 'rc' | 'aadhaar' | 'bank';

const ALLOWED_OCR_DOC_TYPES = new Set<KycOcrDocumentType>(['pan', 'dl', 'rc', 'aadhaar', 'bank']);
const ALLOWED_OCR_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const MAX_OCR_DECODED_BYTES = 5 * 1024 * 1024;
const MAX_OCR_MULTIPART_BYTES = 7 * 1024 * 1024;

const kycOcrRateLimiter = createLazyRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many document scan attempts. Please wait a minute and try again.'
  }
});

function normalizeOcrMimeType(raw?: string | null): string {
  const clean = String(raw || '').split(';')[0].trim().toLowerCase();
  if (clean === 'image/jpg') return 'image/jpeg';
  return clean;
}

function normalizeExtractedDate(raw: unknown): string {
  const str = String(raw || '').trim();
  if (!str) return '';
  const iso = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (iso) {
    const [, y, m, d] = iso;
    const mm = m.padStart(2, '0');
    const dd = d.padStart(2, '0');
    const yearNum = Number(y);
    const monthNum = Number(mm);
    const dayNum = Number(dd);
    if (yearNum >= 1900 && yearNum <= 2100 && monthNum >= 1 && monthNum <= 12 && dayNum >= 1 && dayNum <= 31) {
      return `${y}-${mm}-${dd}`;
    }
    return '';
  }
  const dmy = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (dmy) {
    const [, d, m, y] = dmy;
    const mm = m.padStart(2, '0');
    const dd = d.padStart(2, '0');
    const yearNum = Number(y);
    const monthNum = Number(mm);
    const dayNum = Number(dd);
    if (yearNum >= 1900 && yearNum <= 2100 && monthNum >= 1 && monthNum <= 12 && dayNum >= 1 && dayNum <= 31) {
      return `${y}-${mm}-${dd}`;
    }
    return '';
  }
  return '';
}

function cleanTextField(raw: unknown, maxLen = 160): string {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s.toLowerCase() === 'null' || s.toLowerCase() === 'n/a' || s.toLowerCase() === 'none') {
    return '';
  }
  return s.slice(0, maxLen);
}

async function readRawRequestBuffer(req: express.Request, maxBytes: number): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk: Buffer | string) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > maxBytes) {
        fail(Object.assign(new Error('Uploaded file exceeds maximum allowed size (5 MB).'), { statusCode: 413 }));
        req.resume();
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => fail(err));
  });
}

function parseMultipartFormData(
  rawBody: Buffer,
  contentTypeHeader: string
): { fields: Record<string, string>; file?: { buffer: Buffer; mimeType: string; fileName: string } } {
  const boundaryMatch = contentTypeHeader.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  const boundary = boundaryMatch ? (boundaryMatch[1] || boundaryMatch[2]) : '';
  if (!boundary) {
    throw Object.assign(new Error('Invalid multipart/form-data boundary.'), { statusCode: 400 });
  }

  const delimiter = Buffer.from(`--${boundary}`);
  const headerSeparator = Buffer.from('\r\n\r\n');
  const fields: Record<string, string> = {};
  let file: { buffer: Buffer; mimeType: string; fileName: string } | undefined;

  let pos = rawBody.indexOf(delimiter);
  while (pos !== -1) {
    pos += delimiter.length;
    if (rawBody.slice(pos, pos + 2).equals(Buffer.from('--'))) break;
    if (rawBody.slice(pos, pos + 2).equals(Buffer.from('\r\n'))) pos += 2;

    const nextDelim = rawBody.indexOf(delimiter, pos);
    if (nextDelim === -1) break;

    const partBuf = rawBody.slice(pos, nextDelim);
    const sepIdx = partBuf.indexOf(headerSeparator);
    if (sepIdx !== -1) {
      const headersText = partBuf.slice(0, sepIdx).toString('utf8');
      let bodyBuf = partBuf.slice(sepIdx + 4);
      if (bodyBuf.length >= 2 && bodyBuf[bodyBuf.length - 2] === 13 && bodyBuf[bodyBuf.length - 1] === 10) {
        bodyBuf = bodyBuf.slice(0, bodyBuf.length - 2);
      }

      const nameMatch = headersText.match(/name="([^"]+)"/i);
      const fileNameMatch = headersText.match(/filename="([^"]*)"/i);
      const ctMatch = headersText.match(/content-type:\s*([^\r\n]+)/i);
      const fieldName = nameMatch ? nameMatch[1] : '';

      if (fileNameMatch || ctMatch) {
        if (!file && bodyBuf.length > 0) {
          file = {
            buffer: bodyBuf,
            mimeType: normalizeOcrMimeType(ctMatch ? ctMatch[1] : ''),
            fileName: fileNameMatch ? fileNameMatch[1] : 'document'
          };
        }
      } else if (fieldName) {
        fields[fieldName] = bodyBuf.toString('utf8').trim();
      }
    }
    pos = nextDelim;
  }

  return { fields, file };
}

function buildOcrSchemaAndPrompt(documentType: KycOcrDocumentType): {
  prompt: string;
  responseSchema: any;
} {
  const baseInstructions =
    'You are an accurate Indian KYC document OCR extractor for a commercial logistics onboarding platform. ' +
    'Inspect the image carefully. If the image is too blurry, dark, cropped, upside-down/illegible, or is clearly NOT the requested document type, set isReadable=false, confidence<=0.2, provide a brief helpful unreadableReason asking the user to upload a clearer well-lit photo, and leave all fields as empty strings "". ' +
    'Never guess, fabricate, or hallucinate any values. Return "" for any field not clearly printed on the document. ' +
    'Format every date strictly as YYYY-MM-DD (convert DD/MM/YYYY or DD-MM-YYYY to YYYY-MM-DD).';

  if (documentType === 'pan') {
    return {
      prompt:
        `${baseInstructions} Extract fields from this Indian PAN Card: ` +
        'fullName (cardholder full name), panNumber (10-character uppercase format [A-Z]{5}[0-9]{4}[A-Z]), ' +
        'dateOfBirth (YYYY-MM-DD), fatherName (father\'s full name printed below holder name).',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isReadable: { type: Type.BOOLEAN },
          unreadableReason: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
          fullName: { type: Type.STRING },
          panNumber: { type: Type.STRING },
          dateOfBirth: { type: Type.STRING },
          fatherName: { type: Type.STRING }
        },
        required: ['isReadable', 'unreadableReason', 'confidence', 'fullName', 'panNumber', 'dateOfBirth', 'fatherName']
      }
    };
  }

  if (documentType === 'dl') {
    return {
      prompt:
        `${baseInstructions} Extract fields from this Indian Driving Licence (DL): ` +
        'fullName (licence holder name), dlNumber (uppercase DL number), dateOfBirth (YYYY-MM-DD), ' +
        'validUpto (prefer Transport/TR validity date if shown, else Non-Transport/NT validity date, in YYYY-MM-DD), ' +
        'vehicleClasses (comma-separated classes of vehicles e.g. "LMV, TRANS, HMV").',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isReadable: { type: Type.BOOLEAN },
          unreadableReason: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
          fullName: { type: Type.STRING },
          dlNumber: { type: Type.STRING },
          dateOfBirth: { type: Type.STRING },
          validUpto: { type: Type.STRING },
          vehicleClasses: { type: Type.STRING }
        },
        required: ['isReadable', 'unreadableReason', 'confidence', 'fullName', 'dlNumber', 'dateOfBirth', 'validUpto', 'vehicleClasses']
      }
    };
  }

  if (documentType === 'rc') {
    return {
      prompt:
        `${baseInstructions} Extract fields from this Indian Vehicle Registration Certificate (RC): ` +
        'registrationNumber (uppercase alphanumeric with NO spaces or hyphens, e.g. AS01EC4921), ' +
        'ownerName (registered owner full name), vehicleModel (maker and model name), ' +
        'vehicleClass (vehicle class e.g. GOODS CARRIER / LGV / HGV / LMV), ' +
        'fuelType (e.g. DIESEL, PETROL, CNG, ELECTRIC), ' +
        'fitnessValidUpto (REG/Fitness valid upto date in YYYY-MM-DD), ' +
        'insuranceValidUpto (insurance validity date if printed, else "", in YYYY-MM-DD).',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isReadable: { type: Type.BOOLEAN },
          unreadableReason: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
          registrationNumber: { type: Type.STRING },
          ownerName: { type: Type.STRING },
          vehicleModel: { type: Type.STRING },
          vehicleClass: { type: Type.STRING },
          fuelType: { type: Type.STRING },
          fitnessValidUpto: { type: Type.STRING },
          insuranceValidUpto: { type: Type.STRING }
        },
        required: [
          'isReadable',
          'unreadableReason',
          'confidence',
          'registrationNumber',
          'ownerName',
          'vehicleModel',
          'vehicleClass',
          'fuelType',
          'fitnessValidUpto',
          'insuranceValidUpto'
        ]
      }
    };
  }

  if (documentType === 'aadhaar') {
    return {
      prompt:
        `${baseInstructions} Extract fields from this Indian Aadhaar Card (front or back): ` +
        'fullName (holder full name), aadhaarLast4 (CRITICAL COMPLIANCE: return ONLY the LAST 4 DIGITS of the Aadhaar number, e.g. "9012" — NEVER output the full 12-digit number), ' +
        'dateOfBirth (YYYY-MM-DD if full DOB is shown, else ""), address (residential address if visible, else "").',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          isReadable: { type: Type.BOOLEAN },
          unreadableReason: { type: Type.STRING },
          confidence: { type: Type.NUMBER },
          fullName: { type: Type.STRING },
          aadhaarLast4: { type: Type.STRING },
          dateOfBirth: { type: Type.STRING },
          address: { type: Type.STRING }
        },
        required: ['isReadable', 'unreadableReason', 'confidence', 'fullName', 'aadhaarLast4', 'dateOfBirth', 'address']
      }
    };
  }

  return {
    prompt:
      `${baseInstructions} Extract bank account details from this Indian Cancelled Cheque, Bank Passbook, or Bank Statement photo: ` +
      'accountHolderName (account holder full name), accountNumber (digits only, no spaces), ' +
      'ifscCode (11-character uppercase IFSC code e.g. SBIN0001234), bankName (bank name e.g. State Bank of India).',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        isReadable: { type: Type.BOOLEAN },
        unreadableReason: { type: Type.STRING },
        confidence: { type: Type.NUMBER },
        accountHolderName: { type: Type.STRING },
        accountNumber: { type: Type.STRING },
        ifscCode: { type: Type.STRING },
        bankName: { type: Type.STRING }
      },
      required: ['isReadable', 'unreadableReason', 'confidence', 'accountHolderName', 'accountNumber', 'ifscCode', 'bankName']
    }
  };
}

function sanitizeExtractedPayload(
  documentType: KycOcrDocumentType,
  raw: Record<string, any>
): { extractedData: Record<string, string>; hasMeaningfulField: boolean } {
  if (documentType === 'pan') {
    const rawPan = cleanTextField(raw.panNumber, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const panNumber = /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(rawPan) ? rawPan : '';
    const fullName = cleanTextField(raw.fullName, 120);
    const dateOfBirth = normalizeExtractedDate(raw.dateOfBirth);
    const fatherName = cleanTextField(raw.fatherName, 120);
    const extractedData = { fullName, panNumber, dateOfBirth, fatherName };
    return {
      extractedData,
      hasMeaningfulField: Boolean(panNumber || fullName)
    };
  }

  if (documentType === 'dl') {
    const fullName = cleanTextField(raw.fullName, 120);
    const dlNumber = cleanTextField(raw.dlNumber, 40).toUpperCase().replace(/[^A-Z0-9\-\s]/g, '').trim();
    const dateOfBirth = normalizeExtractedDate(raw.dateOfBirth);
    const validUpto = normalizeExtractedDate(raw.validUpto);
    const vehicleClasses = cleanTextField(raw.vehicleClasses, 100).toUpperCase();
    const extractedData = { fullName, dlNumber, dateOfBirth, validUpto, vehicleClasses };
    return {
      extractedData,
      hasMeaningfulField: Boolean(dlNumber || fullName)
    };
  }

  if (documentType === 'rc') {
    const registrationNumber = normalizeVehicleNumber(cleanTextField(raw.registrationNumber, 30));
    const ownerName = cleanTextField(raw.ownerName, 120);
    const vehicleModel = cleanTextField(raw.vehicleModel, 120);
    const vehicleClass = cleanTextField(raw.vehicleClass, 80);
    const fuelType = cleanTextField(raw.fuelType, 40).toUpperCase();
    const fitnessValidUpto = normalizeExtractedDate(raw.fitnessValidUpto);
    const insuranceValidUpto = normalizeExtractedDate(raw.insuranceValidUpto);
    const extractedData = {
      registrationNumber,
      ownerName,
      vehicleModel,
      vehicleClass,
      fuelType,
      fitnessValidUpto,
      insuranceValidUpto
    };
    return {
      extractedData,
      hasMeaningfulField: Boolean(registrationNumber || ownerName)
    };
  }

  if (documentType === 'aadhaar') {
    const fullName = cleanTextField(raw.fullName, 120);
    const digitsOnly = String(raw.aadhaarLast4 || '').replace(/\D/g, '');
    const aadhaarLast4 = digitsOnly.length >= 4 ? digitsOnly.slice(-4) : '';
    const dateOfBirth = normalizeExtractedDate(raw.dateOfBirth);
    const address = cleanTextField(raw.address, 260);
    const extractedData = { fullName, aadhaarLast4, dateOfBirth, address };
    return {
      extractedData,
      hasMeaningfulField: Boolean(aadhaarLast4 || fullName)
    };
  }

  const accountHolderName = cleanTextField(raw.accountHolderName, 120);
  const accountNumber = String(raw.accountNumber || '').replace(/\D/g, '').slice(0, 22);
  const rawIfsc = cleanTextField(raw.ifscCode, 20).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
  const ifscCode = /^[A-Z]{4}0[A-Z0-9]{6}$/.test(rawIfsc) ? rawIfsc : rawIfsc.length === 11 ? rawIfsc : '';
  const bankName = cleanTextField(raw.bankName, 120);
  const extractedData = { accountHolderName, accountNumber, ifscCode, bankName };
  return {
    extractedData,
    hasMeaningfulField: Boolean(accountNumber || ifscCode || bankName || accountHolderName)
  };
}

kycRouter.post('/kyc/extract-document', kycOcrRateLimiter, async (req, res) => {
  try {
    if (!isCsrfSafeMutation(req)) {
      return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
    }
    const userSession = verifyUserTokenFromReq(req);
    const isAdmin = verifyAdminTokenFromReq(req);
    if (!userSession && !isAdmin) {
      return res.status(401).json({ success: false, message: 'Please sign in to scan KYC documents.' });
    }

    let rawDocType = '';
    let base64Data = '';
    let mimeType = '';
    let decodedByteLength = 0;

    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    if (contentType.includes('multipart/form-data')) {
      const rawBuf = await readRawRequestBuffer(req, MAX_OCR_MULTIPART_BYTES);
      const parsed = parseMultipartFormData(rawBuf, String(req.headers['content-type'] || ''));
      rawDocType = (parsed.fields.documentType || parsed.fields.document_type || '').trim().toLowerCase();
      if (!parsed.file || !parsed.file.buffer.length) {
        return res.status(400).json({
          success: false,
          message: 'Please attach a document image file.'
        });
      }
      decodedByteLength = parsed.file.buffer.length;
      mimeType = normalizeOcrMimeType(parsed.file.mimeType || parsed.fields.mimeType || 'image/jpeg');
      base64Data = parsed.file.buffer.toString('base64');
    } else {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
      rawDocType = String(body.documentType || body.document_type || '').trim().toLowerCase();
      const rawInput = String(
        body.imageBase64 || body.image || body.file_base64 || body.dataUrl || ''
      ).trim();
      const explicitMime = normalizeOcrMimeType(body.mimeType || body.mime_type || '');

      if (!rawInput) {
        return res.status(400).json({
          success: false,
          message: 'Missing document image data.'
        });
      }

      const dataUrlMatch = rawInput.match(/^data:([^;]+);base64,(.+)$/is);
      if (dataUrlMatch) {
        mimeType = normalizeOcrMimeType(dataUrlMatch[1]);
        base64Data = dataUrlMatch[2].replace(/\s+/g, '');
      } else {
        mimeType = explicitMime || 'image/jpeg';
        base64Data = rawInput.replace(/\s+/g, '');
      }

      try {
        const buf = Buffer.from(base64Data, 'base64');
        decodedByteLength = buf.length;
      } catch {
        return res.status(400).json({ success: false, message: 'Invalid base64 image payload.' });
      }
    }

    if (!ALLOWED_OCR_DOC_TYPES.has(rawDocType as KycOcrDocumentType)) {
      return res.status(400).json({
        success: false,
        message: 'Unsupported documentType. Allowed values: pan, dl, rc, aadhaar, bank.'
      });
    }
    const documentType = rawDocType as KycOcrDocumentType;

    if (!ALLOWED_OCR_MIMES.has(mimeType)) {
      return res.status(400).json({
        success: false,
        message: 'Unsupported file format. Please upload a clear JPG, PNG, WebP, or PDF document.'
      });
    }

    if (decodedByteLength <= 0 || decodedByteLength > MAX_OCR_DECODED_BYTES) {
      return res.status(413).json({
        success: false,
        message: 'Document image must be under 5 MB. Please upload a smaller or clearer photo.'
      });
    }

    const geminiApiKey = String(process.env.GEMINI_API_KEY || '').trim();
    if (!geminiApiKey) {
      return res.status(503).json({
        success: false,
        message: 'Document auto-scan is not configured right now. You can enter your document details manually.'
      });
    }

    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });

    const { prompt, responseSchema } = buildOcrSchemaAndPrompt(documentType);

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: {
        parts: [
          {
            inlineData: {
              data: base64Data,
              mimeType
            }
          },
          { text: prompt }
        ]
      },
      config: {
        responseMimeType: 'application/json',
        responseSchema,
        temperature: 0.1
      }
    });

    const rawText = String(response.text || '').trim();
    if (!rawText) {
      return res.status(200).json({
        success: false,
        unreadable: true,
        confidence: 0,
        extractedData: {},
        message: 'Could not read details from this image. Please upload a clearer, well-lit photo of the document.'
      });
    }

    let parsedJson: Record<string, any> = {};
    try {
      parsedJson = JSON.parse(rawText);
    } catch {
      return res.status(200).json({
        success: false,
        unreadable: true,
        confidence: 0,
        extractedData: {},
        message: 'The photo appears blurry or unreadable. Please re-upload a clearer photo of the document.'
      });
    }

    const rawConfidence = Number(parsedJson.confidence);
    const confidence = Number.isFinite(rawConfidence)
      ? Math.max(0, Math.min(1, Number(rawConfidence.toFixed(2))))
      : 0;
    const isReadable = parsedJson.isReadable !== false;
    const { extractedData, hasMeaningfulField } = sanitizeExtractedPayload(documentType, parsedJson);

    if (!isReadable || !hasMeaningfulField || confidence < 0.25) {
      const reason = cleanTextField(parsedJson.unreadableReason, 220);
      return res.status(200).json({
        success: false,
        unreadable: true,
        confidence,
        extractedData,
        message:
          reason ||
          'This document photo looks blurry, glare-affected, or cropped. Please re-upload a clearer, well-lit photo or enter the details manually.'
      });
    }

    return res.status(200).json({
      success: true,
      documentType,
      extractedData,
      confidence
    });
  } catch (err: any) {
    const statusCode = Number(err?.statusCode || err?.status || 0);
    if (statusCode === 413 || statusCode === 400) {
      return res.status(statusCode).json({
        success: false,
        message: err?.message || 'Invalid document image.'
      });
    }
    if (statusCode === 429) {
      return res.status(429).json({
        success: false,
        message: 'Document scanning is temporarily busy. Please try again in a few seconds or fill details manually.'
      });
    }
    console.error('[kyc/extract-document] error:', err?.message || err);
    return res.status(502).json({
      success: false,
      unreadable: true,
      message: 'Could not scan this document right now. Please re-upload a clearer photo or fill in the fields manually.'
    });
  }
});

// Direct Google Drive Relay Endpoint for Partner Onboarding, POD & Receipts
kycRouter.post('/kyc/upload-drive', kycWriteRateLimiter, async (req, res) => {
  try {
    if (!isCsrfSafeMutation(req)) {
      return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
    }

    const userSession = verifyUserTokenFromReq(req);
    const isAdmin = verifyAdminTokenFromReq(req);
    if (!userSession && !isAdmin) {
      return res.status(401).json({ success: false, message: 'Please sign in before uploading documents.' });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
    const rawBase64 = String(body.base64 || '').trim();
    const mimeType = normalizeOcrMimeType(body.mimeType || 'image/jpeg');
    const docType = sanitizeText(body.docType || 'Partner_KYC', 48);
    const fileName = sanitizeText(body.fileName || `ZUGGI_${Date.now()}.jpg`, 120);

    if (!rawBase64) {
      return res.status(400).json({ success: false, message: 'Document image data is required.' });
    }

    const webhookUrl = String(
      process.env.GDRIVE_WEBHOOK_URL ||
      'https://script.google.com/macros/s/AKfycbz_36KHWoQmY2b7FD8hFxbvrfMDjMyDmHuBGJirvf5H1LfnYZpbvPTDayxkoUwbIWYq/exec'
    ).trim();

    const dataUrl = rawBase64.startsWith('data:') ? rawBase64 : `data:${mimeType};base64,${rawBase64}`;

    const driveRes = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base64: dataUrl,
        mimeType,
        docType,
        fileName
      })
    });

    const rawText = await driveRes.text();
    let parsed: any = {};
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return res.status(502).json({
        success: false,
        message: 'Google Drive script returned an invalid response. Verify Apps Script access is set to Anyone.'
      });
    }

    if (!driveRes.ok || !parsed?.success || !parsed?.url) {
      return res.status(502).json({
        success: false,
        message: parsed?.error || 'Google Drive upload failed.'
      });
    }

    return res.status(200).json({
      success: true,
      url: String(parsed.url),
      fileId: parsed.fileId || undefined
    });
  } catch (err: any) {
    console.error('[kyc/upload-drive] error:', err?.message || err);
    return res.status(502).json({
      success: false,
      message: 'Document upload to Google Drive failed. Please try again.'
    });
  }
});

// Quick health check to verify if GEMINI_API_KEY is active on Cloudflare Worker
kycRouter.get('/kyc/ocr-status', (_req, res) => {
  const key = String(process.env.GEMINI_API_KEY || '').trim();
  return res.json({
    success: true,
    geminiConfigured: Boolean(key),
    keyPrefix: key ? `${key.slice(0, 6)}...` : null
  });
});

// =============================================================================
// KYC CROSS-DOCUMENT & FACE MATCH VERIFICATION — POST /api/kyc/verify-match
// =============================================================================

const IGNORED_NAME_TOKENS = new Set([
  'mr',
  'mrs',
  'ms',
  'miss',
  'mx',
  'dr',
  'shri',
  'sri',
  'smt',
  'late',
  'kumar',
  'kumari',
  'kr',
  'km'
]);

function tokenizePersonName(rawName: unknown): string[] {
  const cleaned = cleanTextField(rawName, 160)
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  const rawTokens = cleaned.split(' ').filter(Boolean);
  const filtered = rawTokens.filter((t) => t.length > 1 && !IGNORED_NAME_TOKENS.has(t));
  if (filtered.length > 0) return filtered;
  return rawTokens.filter((t) => !['mr', 'mrs', 'ms', 'miss', 'dr', 'shri', 'sri', 'smt'].includes(t));
}

function tokenEditDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function fuzzyNamesMatch(nameA: unknown, nameB: unknown): boolean {
  const tokensA = tokenizePersonName(nameA);
  const tokensB = tokenizePersonName(nameB);
  if (tokensA.length === 0 || tokensB.length === 0) return true;

  let matches = 0;
  const usedB = new Set<number>();
  for (const ta of tokensA) {
    const idx = tokensB.findIndex((tb, j) => {
      if (usedB.has(j)) return false;
      if (ta === tb) return true;
      return Math.min(ta.length, tb.length) >= 4 && tokenEditDistance(ta, tb) <= 1;
    });
    if (idx !== -1) {
      usedB.add(idx);
      matches += 1;
    }
  }

  const minLen = Math.min(tokensA.length, tokensB.length);
  return matches / minLen >= 0.6;
}

function parseFaceMatchImage(
  rawInput: unknown
): { ok: true; base64: string; mimeType: string } | { ok: false; error: string } {
  const raw = String(rawInput || '').trim();
  if (!raw) return { ok: false, error: 'Image payload is empty.' };

  let mimeType = 'image/jpeg';
  let base64 = raw;
  const match = raw.match(/^data:([^;]+);base64,(.+)$/is);
  if (match) {
    mimeType = normalizeOcrMimeType(match[1]);
    base64 = match[2].replace(/\s+/g, '');
  } else {
    base64 = raw.replace(/\s+/g, '');
  }

  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
    return { ok: false, error: 'Face matching supports JPEG, PNG, or WebP images only.' };
  }

  let buf: Buffer;
  try {
    buf = Buffer.from(base64, 'base64');
  } catch {
    return { ok: false, error: 'Invalid base64 image payload.' };
  }

  if (!buf.length || buf.length > MAX_OCR_DECODED_BYTES || !validateFileMagicBytes(buf, mimeType)) {
    return { ok: false, error: 'Invalid or oversized image payload (max 5 MB).' };
  }

  return { ok: true, base64, mimeType };
}

kycRouter.post('/kyc/verify-match', kycOcrRateLimiter, async (req, res) => {
  try {
    if (!isCsrfSafeMutation(req)) {
      return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
    }
    const userSession = verifyUserTokenFromReq(req);
    const isAdmin = verifyAdminTokenFromReq(req);
    if (!userSession && !isAdmin) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
    const pan = (body.pan && typeof body.pan === 'object' ? body.pan : {}) as Record<string, any>;
    const aadhaar = (body.aadhaar && typeof body.aadhaar === 'object' ? body.aadhaar : {}) as Record<string, any>;
    const dl = (body.dl && typeof body.dl === 'object' ? body.dl : {}) as Record<string, any>;
    const rc = (body.rc && typeof body.rc === 'object' ? body.rc : {}) as Record<string, any>;

    const flags: string[] = [];
    const hardRejectReasons: string[] = [];
    let requiresManualReview = false;

    // 1. PAN format check
    const rawPan = String(pan.panNumber ?? pan.number ?? pan.pan ?? '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '');
    if (!rawPan || !isValidPan(rawPan)) {
      hardRejectReasons.push('PAN number is missing or invalid (expected format: ABCDE1234F).');
    }

    // 2. DL & RC expiry checks
    const dlValidUpto = normalizeExtractedDate(dl.validUpto ?? dl.expiryDate ?? dl.expiry ?? dl.dlExpiry);
    if (dlValidUpto && daysUntilDate(dlValidUpto) < 0) {
      hardRejectReasons.push(`Driving Licence expired on ${dlValidUpto}. Please upload a valid renewed DL.`);
    }

    const rcValidUpto = normalizeExtractedDate(
      rc.fitnessValidUpto ?? rc.validUpto ?? rc.expiryDate ?? rc.regValidUpto ?? rc.expiry
    );
    if (rcValidUpto && daysUntilDate(rcValidUpto) < 0) {
      requiresManualReview = true;
      flags.push(`RC / Vehicle validity expired on ${rcValidUpto} — flagged for manual review.`);
    }

    // 3. Fuzzy name & DOB comparison between PAN, Aadhaar, and DL
    const panName = cleanTextField(pan.fullName ?? pan.name, 140);
    const aadhaarName = cleanTextField(aadhaar.fullName ?? aadhaar.name, 140);
    const dlName = cleanTextField(dl.fullName ?? dl.name, 140);

    const namePairs: Array<[string, string, string, string]> = [
      ['PAN', panName, 'Aadhaar', aadhaarName],
      ['PAN', panName, 'Driving Licence', dlName],
      ['Aadhaar', aadhaarName, 'Driving Licence', dlName]
    ];
    for (const [labelA, valA, labelB, valB] of namePairs) {
      if (valA && valB && !fuzzyNamesMatch(valA, valB)) {
        requiresManualReview = true;
        flags.push(`Name mismatch between ${labelA} ("${valA}") and ${labelB} ("${valB}").`);
      }
    }

    const panDob = normalizeExtractedDate(pan.dateOfBirth ?? pan.dob);
    const aadhaarDob = normalizeExtractedDate(aadhaar.dateOfBirth ?? aadhaar.dob);
    const dlDob = normalizeExtractedDate(dl.dateOfBirth ?? dl.dob);
    const distinctDobs = new Set([panDob, aadhaarDob, dlDob].filter(Boolean));
    if (distinctDobs.size > 1) {
      requiresManualReview = true;
      flags.push('Date of Birth differs across PAN, Aadhaar, and Driving Licence.');
    }

    // 4. RC owner name vs PAN name (soft flag only — do not reject)
    const rcOwnerName = cleanTextField(rc.ownerName ?? rc.owner_name ?? rc.fullName ?? rc.name, 140);
    if (rcOwnerName && panName && !fuzzyNamesMatch(rcOwnerName, panName)) {
      flags.push(
        `Soft flag: RC owner name ("${rcOwnerName}") differs from PAN name ("${panName}") — allowed for fleet/hired vehicles.`
      );
    }

    // 5. Optional Gemini face match (selfieBase64 vs idPhotoBase64)
    const rawSelfie = typeof body.selfieBase64 === 'string' ? body.selfieBase64.trim() : '';
    const rawIdPhoto = typeof body.idPhotoBase64 === 'string' ? body.idPhotoBase64.trim() : '';
    const geminiApiKey = String(process.env.GEMINI_API_KEY || '').trim();

    let faceMatch: {
      checked: boolean;
      isSamePerson: boolean | null;
      confidence: number | null;
      reason: string;
    } = {
      checked: false,
      isSamePerson: null,
      confidence: null,
      reason: !rawSelfie || !rawIdPhoto
        ? 'Selfie and ID photo not both provided; face match skipped.'
        : 'GEMINI_API_KEY is not configured; face match skipped.'
    };

    if (geminiApiKey && rawSelfie && rawIdPhoto) {
      const selfieParsed = parseFaceMatchImage(rawSelfie);
      const idParsed = parseFaceMatchImage(rawIdPhoto);

      if (!selfieParsed.ok || !idParsed.ok) {
        requiresManualReview = true;
        const errMsg = !selfieParsed.ok ? selfieParsed.error : (!idParsed.ok ? idParsed.error : 'Invalid image');
        faceMatch = {
          checked: true,
          isSamePerson: false,
          confidence: 0,
          reason: errMsg
        };
        flags.push(`Face comparison could not verify images (${errMsg}) — flagged for manual review.`);
      } else {
        try {
          const ai = new GoogleGenAI({
            apiKey: geminiApiKey,
            httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
          });

          const interaction = await ai.interactions.create({
            model: 'gemini-2.5-flash',
            input: [
              {
                type: 'image',
                mime_type: selfieParsed.mimeType,
                data: selfieParsed.base64
              },
              {
                type: 'image',
                mime_type: idParsed.mimeType,
                data: idParsed.base64
              },
              {
                type: 'text',
                text:
                  'Compare the person in the first photo (live selfie) and the person in the second photo (Indian government ID card such as PAN, Aadhaar, or Driving Licence). ' +
                  'Determine whether both images show the same person. Account for normal aging, lighting, or beard differences. ' +
                  'Return strict JSON with isSamePerson (boolean), confidence (number from 0.0 to 1.0), and reason (brief string).'
              }
            ],
            store: false,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  isSamePerson: { type: 'boolean', description: 'True if both images depict the same person.' },
                  confidence: { type: 'number', description: 'Confidence score between 0.0 and 1.0.' },
                  reason: { type: 'string', description: 'Brief visual comparison summary.' }
                },
                required: ['isSamePerson', 'confidence', 'reason']
              }
            }
          });

          const outText = String(interaction.output_text || '').trim();
          const parsedFace = JSON.parse(outText || '{}') as Record<string, any>;
          const isSame = Boolean(parsedFace.isSamePerson);
          const rawConf = Number(parsedFace.confidence);
          const confidence = Number.isFinite(rawConf)
            ? Math.max(0, Math.min(1, Number(rawConf.toFixed(2))))
            : 0;
          const reason = cleanTextField(parsedFace.reason, 240) || (isSame ? 'Faces match.' : 'Faces do not match.');

          faceMatch = {
            checked: true,
            isSamePerson: isSame,
            confidence,
            reason
          };

          if (!isSame || confidence < 0.65) {
            requiresManualReview = true;
            flags.push(
              `Selfie vs ID face match flagged for manual review (isSamePerson=${isSame}, confidence=${confidence}): ${reason}`
            );
          }
        } catch (faceErr: any) {
          console.error('[kyc/verify-match] Gemini face match error:', faceErr?.message || faceErr);
          requiresManualReview = true;
          faceMatch = {
            checked: true,
            isSamePerson: null,
            confidence: 0,
            reason: 'Automated face match unavailable; queued for manual review.'
          };
          flags.push('Automated selfie vs ID face verification failed — flagged for manual review.');
        }
      }
    }

    const decision: 'AUTO_FLAG_CLEAN' | 'MANUAL_REVIEW' | 'REUPLOAD_REQUIRED' =
      hardRejectReasons.length > 0
        ? 'REUPLOAD_REQUIRED'
        : requiresManualReview
        ? 'MANUAL_REVIEW'
        : 'AUTO_FLAG_CLEAN';

    return res.status(200).json({
      success: true,
      decision,
      flags,
      hardRejectReasons,
      faceMatch
    });
  } catch (err: any) {
    console.error('[kyc/verify-match] error:', err?.message || err);
    return res.status(500).json({
      success: false,
      message: 'Could not run KYC cross-document verification right now.'
    });
  }
});
