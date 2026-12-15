import express from 'express';
import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  normalizeVehicleNumber,
  isValidVehicleNumber,
  VEHICLE_NUMBER_FORMAT_ERROR
} from './vehicleNumber.js';

export type SupabaseSyncTable =
  | 'zuggi_users'
  | 'zuggi_vehicles'
  | 'zuggi_loads'
  | 'zuggi_bids'
  | 'zuggi_bookings'
  | 'zuggi_support_tickets';

const ALLOWED_SYNC_TABLES = new Set<SupabaseSyncTable>([
  'zuggi_users',
  'zuggi_vehicles',
  'zuggi_loads',
  'zuggi_bids',
  'zuggi_bookings',
  'zuggi_support_tickets'
]);

let cachedClient: SupabaseClient | null = null;
let cachedConfigKey = '';

const PARTNER_ROLES = new Set(['driver', 'vehicle_owner', 'fleet_partner', 'transporter']);

export const SUPER_ADMIN_PHONE_10 = '9678944132';
export const SUPER_ADMIN_CANONICAL_PHONE = '+91 9678944132';
export const SUPER_ADMIN_CANONICAL_NAME = 'Gunjan Pandit';

export function isPartnerRole(role: unknown): boolean {
  return PARTNER_ROLES.has(String(role || '').toLowerCase());
}

export function isAdminRole(role: unknown): boolean {
  const normalized = String(role || '').trim().toLowerCase();
  return normalized === 'admin' || normalized === 'super_admin';
}

export function normalizePhoneForStorage(raw: unknown): string | null {
  const digits10 = extractTenDigits(raw);
  if (digits10) return `+91 ${digits10}`;
  const trimmed = String(raw || '').trim();
  return trimmed ? trimmed : null;
}

// Strong HMAC-SHA256 signing secret for stateless-verified + revocable JWT sessions.
// Uses explicit SESSION_TOKEN_SECRET / TRACKING_TOKEN_SECRET when set, or derives a stable
// restart-safe signing key from existing high-entropy server-only env secrets via HMAC domain separation.
let cachedSessionTokenSecret = '';
function getSessionTokenSecret(): string {
  if (cachedSessionTokenSecret) return cachedSessionTokenSecret;
  const explicit = (process.env.SESSION_TOKEN_SECRET || process.env.TRACKING_TOKEN_SECRET || '').trim();
  if (explicit) {
    cachedSessionTokenSecret = explicit;
    return cachedSessionTokenSecret;
  }
  const serverKeyMaterial = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.ZUGGI_ADMIN_PASSCODE ||
    ''
  ).trim();
  if (serverKeyMaterial) {
    cachedSessionTokenSecret = crypto
      .createHmac('sha256', serverKeyMaterial)
      .update('zuggi:session-signing-key:v1')
      .digest('hex');
    return cachedSessionTokenSecret;
  }
  cachedSessionTokenSecret = crypto.randomBytes(32).toString('hex');
  return cachedSessionTokenSecret;
}

const USER_SESSION_TTL_SEC = 24 * 60 * 60; // 24 hours
const ADMIN_SESSION_TTL_SEC = 12 * 60 * 60; // 12 hours

// Server-side token revocation blacklist (jti -> expEpochMs) + per-subject revocation watermark
const revokedTokenJtis = new Map<string, number>();
const subjectRevokedBeforeSec = new Map<string, number>();

export interface UserSessionInfo {
  userId: string;
  phone10: string;
  role: string;
  issuedAt: number;
  expiresAt: number;
  jti: string;
}

interface SignedTokenClaims {
  sub: string;
  uid: string;
  phone10: string;
  role: string;
  email?: string;
  iat: number;
  exp: number;
  jti: string;
}

function pruneRevokedTokens(): void {
  const nowMs = Date.now();
  if (revokedTokenJtis.size < 200) return;
  for (const [jti, expMs] of revokedTokenJtis.entries()) {
    if (expMs <= nowMs) revokedTokenJtis.delete(jti);
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function signSessionJwt(claims: SignedTokenClaims): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(JSON.stringify(claims));
  const signingInput = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', getSessionTokenSecret()).update(signingInput).digest('base64url');
  return `${signingInput}.${sig}`;
}

function verifySessionJwt(token: string): SignedTokenClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
    if (header?.alg !== 'HS256' || header?.typ !== 'JWT') return null;

    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto
      .createHmac('sha256', getSessionTokenSecret())
      .update(signingInput)
      .digest('base64url');

    const providedBuf = Buffer.from(sigB64);
    const expectedBuf = Buffer.from(expectedSig);
    if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
      return null;
    }

    const claims = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SignedTokenClaims;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!claims || typeof claims.exp !== 'number' || typeof claims.iat !== 'number' || !claims.jti) {
      return null;
    }
    if (claims.exp <= nowSec) {
      return null;
    }

    // Check explicit logout blacklist
    if (revokedTokenJtis.has(claims.jti)) {
      return null;
    }

    // Check per-user revocation watermark (triggered on password reset or account deletion)
    const uidWatermark = claims.uid ? subjectRevokedBeforeSec.get(`uid:${claims.uid}`) || 0 : 0;
    const phoneWatermark = claims.phone10 ? subjectRevokedBeforeSec.get(`phone:${claims.phone10}`) || 0 : 0;
    if (claims.iat < uidWatermark || claims.iat < phoneWatermark) {
      return null;
    }

    return claims;
  } catch {
    return null;
  }
}

function extractTenDigits(raw: unknown): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length > 10) digits = digits.slice(-10);
  return digits.length === 10 ? digits : '';
}

const USER_SESSION_COOKIE = 'zuggi_session';
const ADMIN_SESSION_COOKIE = 'zuggi_admin_session';

function parseCookies(req: express.Request): Record<string, string> {
  const raw = String(req.headers.cookie || '');
  if (!raw) return {};
  const map: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      map[key] = decodeURIComponent(val);
    } catch {
      map[key] = val;
    }
  }
  return map;
}

function isSecureRequest(req: express.Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '').toLowerCase();
  return proto.includes('https') || process.env.NODE_ENV === 'production';
}

function buildSessionCookieHeader(name: string, value: string, maxAgeSec: number, secure: boolean): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
    'HttpOnly'
  ];
  if (secure) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function appendSetCookie(res: express.Response, cookieStr: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieStr]);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing.map(String), cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), cookieStr]);
  }
}

export function setUserSessionCookie(req: express.Request, res: express.Response, token: string): void {
  if (!token) return;
  appendSetCookie(res, buildSessionCookieHeader(USER_SESSION_COOKIE, token, USER_SESSION_TTL_SEC, isSecureRequest(req)));
}

export function setAdminSessionCookie(req: express.Request, res: express.Response, token: string): void {
  if (!token) return;
  appendSetCookie(res, buildSessionCookieHeader(ADMIN_SESSION_COOKIE, token, ADMIN_SESSION_TTL_SEC, isSecureRequest(req)));
}

export function clearSessionCookies(req: express.Request, res: express.Response): void {
  const secure = isSecureRequest(req);
  appendSetCookie(res, buildSessionCookieHeader(USER_SESSION_COOKIE, '', 0, secure));
  appendSetCookie(res, buildSessionCookieHeader(ADMIN_SESSION_COOKIE, '', 0, secure));
}

function hasExplicitAuthHeader(req: express.Request): boolean {
  return Boolean(
    String(req.headers.authorization || '').trim() ||
      String(req.headers['x-zuggi-user-token'] || '').trim() ||
      String(req.headers['x-zuggi-admin-token'] || '').trim()
  );
}

/**
 * Guard cookie-authenticated mutations against cross-site request forgery.
 * Explicit Bearer / custom token headers are inherently CSRF-safe.
 */
export function isCsrfSafeMutation(req: express.Request): boolean {
  if (hasExplicitAuthHeader(req)) return true;
  const xrw = String(req.headers['x-requested-with'] || '').trim().toLowerCase();
  if (xrw === 'xmlhttprequest') return true;
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite === 'same-origin' || secFetchSite === 'same-site' || secFetchSite === 'none') return true;
  const origin = String(req.headers.origin || '').trim();
  const host = String(req.headers.host || '').trim().toLowerCase();
  if (origin && host) {
    try {
      const parsed = new URL(origin);
      if (parsed.host.toLowerCase() === host) return true;
    } catch {
      return false;
    }
  }
  return !origin;
}

function extractRawTokensFromReq(req: express.Request): string[] {
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const adminHdr = String(req.headers['x-zuggi-admin-token'] || '').trim();
  const userHdr = String(req.headers['x-zuggi-user-token'] || '').trim();
  const cookies = parseCookies(req);
  const adminCookie = (cookies[ADMIN_SESSION_COOKIE] || '').trim();
  const userCookie = (cookies[USER_SESSION_COOKIE] || '').trim();
  return [adminHdr, userHdr, bearer, adminCookie, userCookie].filter(Boolean);
}

// Legacy Set kept exported for backwards compatibility; all new tokens are signed expiring JWTs
export const adminSessionTokens = new Set<string>();

export function issueAdminSessionToken(email: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  return signSessionJwt({
    sub: 'owner_baruahg39',
    uid: 'owner_baruahg39',
    phone10: '',
    role: 'admin',
    email: String(email || '').trim().toLowerCase(),
    iat: nowSec,
    exp: nowSec + ADMIN_SESSION_TTL_SEC,
    jti: crypto.randomUUID()
  });
}

export function verifyAdminTokenFromReq(req: express.Request): boolean {
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const custom = String(req.headers['x-zuggi-admin-token'] || '').trim();
  const cookies = parseCookies(req);
  const adminCookie = (cookies[ADMIN_SESSION_COOKIE] || '').trim();
  const candidates = [custom, bearer, adminCookie].filter(Boolean);
  for (const token of candidates) {
    if (adminSessionTokens.has(token)) return true;
    const claims = verifySessionJwt(token);
    if (claims && isAdminRole(claims.role)) return true;
  }
  return false;
}

export function issueUserSessionToken(user: { id?: string; phone?: string; role?: string }): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const uid = String(user.id || '');
  const phone10 = extractTenDigits(user.phone || '');
  const safeRole = isAdminRole(user.role) ? 'customer' : String(user.role || 'customer');
  return signSessionJwt({
    sub: uid || phone10 || 'user',
    uid,
    phone10,
    role: safeRole,
    iat: nowSec,
    exp: nowSec + USER_SESSION_TTL_SEC,
    jti: crypto.randomUUID()
  });
}

export function verifyUserTokenFromReq(req: express.Request): UserSessionInfo | null {
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const custom = String(req.headers['x-zuggi-user-token'] || '').trim();
  const cookies = parseCookies(req);
  const userCookie = (cookies[USER_SESSION_COOKIE] || '').trim();
  const candidates = [custom, bearer, userCookie].filter(Boolean);
  for (const token of candidates) {
    const claims = verifySessionJwt(token);
    if (claims && !isAdminRole(claims.role)) {
      return {
        userId: claims.uid,
        phone10: claims.phone10,
        role: claims.role,
        issuedAt: claims.iat * 1000,
        expiresAt: claims.exp * 1000,
        jti: claims.jti
      };
    }
  }
  return null;
}

/**
 * Blacklists the caller's active JWT session token(s) immediately upon logout.
 */
export function revokeTokenFromReq(req: express.Request): boolean {
  pruneRevokedTokens();
  let revokedAny = false;
  for (const token of extractRawTokensFromReq(req)) {
    if (adminSessionTokens.delete(token)) {
      revokedAny = true;
    }
    const claims = verifySessionJwt(token);
    if (claims?.jti) {
      revokedTokenJtis.set(claims.jti, claims.exp * 1000);
      revokedAny = true;
    }
  }
  return revokedAny;
}

/**
 * Invalidates all tokens issued before now for a given user ID / phone number
 * (called on password reset or account deletion).
 */
export function revokeUserSessions(userId?: string, phone10?: string): void {
  const cutoffSec = Math.floor(Date.now() / 1000) + 1;
  if (userId) {
    subjectRevokedBeforeSec.set(`uid:${userId}`, cutoffSec);
  }
  const targetPhone = extractTenDigits(phone10 || '');
  if (targetPhone) {
    subjectRevokedBeforeSec.set(`phone:${targetPhone}`, cutoffSec);
  }
}

export const ZUGGI_USERS_LIGHT_COLUMNS_ARR = [
  'id',
  'name',
  'phone',
  'role',
  'is_blocked',
  'kyc_status',
  'kyc_rejection_reason',
  'has_unpaid_commission',
  'pending_commission_amount',
  'designation',
  'permissions',
  'created_at',
  'updated_at',
  'last_login_at',
  'last_seen_at'
] as const;

export const ZUGGI_VEHICLES_LIGHT_COLUMNS_ARR = [
  'id',
  'owner_id',
  'registration_number',
  'vehicle_type',
  'capacity_tons',
  'assigned_driver_id',
  'verification_status',
  'kyc_rejection_reason',
  'is_online',
  'is_available',
  'created_at',
  'updated_at',
  'vehicle_number'
] as const;

export const ZUGGI_USERS_LIGHT_COLUMNS = ZUGGI_USERS_LIGHT_COLUMNS_ARR.join(', ');
export const ZUGGI_VEHICLES_LIGHT_COLUMNS = ZUGGI_VEHICLES_LIGHT_COLUMNS_ARR.join(', ');

// Lightweight scalar JSONB projections used ONLY on single-user auth/upsert lookups (NEVER bulk lists, NEVER Base64 URLs)
const ZUGGI_USERS_SINGLE_AUTH_EXTRA_COLS = [
  'email',
  'fcm_token',
  'passcodeHash:data->>passcodeHash',
  'adminPasscodeHash:data->>adminPasscodeHash',
  'passcodeUpdatedAt:data->>passcodeUpdatedAt',
  'partnerCode:data->>partnerCode',
  'onboardingCompleted:data->>onboardingCompleted',
  'onboardingStep:data->>onboardingStep',
  'city:data->>city',
  'state:data->>state',
  'businessName:data->>businessName',
  'isVerified:data->>isVerified',
  'blockedReason:data->>blockedReason',
  'accountStatus:data->>accountStatus',
  'pan:data->>pan',
  'dlNumber:data->>dlNumber',
  'aadhaarNumber:data->>aadhaarNumber',
  'rcNumber:data->>rcNumber'
] as const;

// On-demand single-record KYC document URL columns (fetched ONLY when viewing a single user/vehicle KYC modal)
const ZUGGI_USERS_KYC_DOC_COLS = [
  'id',
  'selfie_url',
  'dl_url',
  'pan_url',
  'aadhaar_url',
  'pan:data->>pan',
  'dlNumber:data->>dlNumber',
  'dlExpiry:data->>dlExpiry',
  'aadhaarNumber:data->>aadhaarNumber',
  'aadhaarLast4:data->>aadhaarLast4',
  'rcNumber:data->>rcNumber',
  'bankProofUrl:data->>bankProofUrl',
  'dateOfBirth:data->>dateOfBirth',
  'fatherName:data->>fatherName',
  'dlVehicleClasses:data->>dlVehicleClasses',
  'kycDocStatuses:data->kycDocStatuses',
  'kycDocNotes:data->kycDocNotes',
  'kycExtractedData:data->kycExtractedData',
  'bankDetails:data->bankDetails',
  'preferredRoutes:data->preferredRoutes',
  'email',
  'city:data->>city',
  'state:data->>state',
  'partnerCode:data->>partnerCode',
  'onboardingCompleted:data->>onboardingCompleted',
  'onboardingStep:data->>onboardingStep',
  'accountStatus:data->>accountStatus',
  'blockedReason:data->>blockedReason'
] as const;

const ZUGGI_VEHICLES_KYC_DOC_COLS = [
  'id',
  'owner_id',
  'rc_url',
  'insurance_url',
  'fitness_url',
  'modelName:data->>modelName',
  'bodyType:data->>bodyType',
  'permitType:data->>permitType',
  'ownerNameOnRc:data->>ownerNameOnRc',
  'fitnessValidUpto:data->>fitnessValidUpto',
  'insuranceValidUpto:data->>insuranceValidUpto',
  'driverName:data->>driverName',
  'driverPhone:data->>driverPhone'
] as const;

// Remember columns absent in live SQL schema so we never repeatedly retry missing columns (NEVER falls back to * or data)
const prunedMissingColumnsByTable = new Map<string, Set<string>>();

async function selectExplicitColumnsWithPruning(
  client: SupabaseClient,
  table: 'zuggi_users' | 'zuggi_vehicles',
  columns: readonly string[],
  applyFilters: (query: any) => any
): Promise<{ data: any[] | null; error: any }> {
  const knownMissing = prunedMissingColumnsByTable.get(table) || new Set<string>();
  let activeCols = columns.filter((col) => {
    const bare = col.includes(':') ? '' : col.toLowerCase();
    return !bare || !knownMissing.has(bare);
  });
  if (activeCols.length === 0) activeCols = ['id'];

  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await applyFilters(client.from(table).select(activeCols.join(', ')));
    if (!res.error) return res;

    const code = String(res.error?.code || '');
    const msg = String(res.error?.message || '');
    const isColErr = code === '42703' || code === 'PGRST204' || /column .* does not exist/i.test(msg);
    if (!isColErr) {
      // If PostgREST rejects JSON arrow alias syntax (PGRST100), strip arrow projections and retry scalar columns only
      if (code === 'PGRST100' && activeCols.some((c) => c.includes('->'))) {
        activeCols = activeCols.filter((c) => !c.includes('->'));
        if (activeCols.length > 0) continue;
      }
      return res;
    }

    const match =
      msg.match(/column\s+(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)\s+does not exist/i) ||
      msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i);
    if (match?.[1]) {
      const missingCol = match[1].toLowerCase();
      if (missingCol === 'data') {
        activeCols = activeCols.filter((c) => !c.includes('data->'));
      } else {
        knownMissing.add(missingCol);
        prunedMissingColumnsByTable.set(table, knownMissing);
        activeCols = activeCols.filter((c) => c.toLowerCase() !== missingCol);
      }
      if (activeCols.length > 0) continue;
    }
    return res;
  }

  return { data: null, error: { message: `Column pruning exhausted for ${table}` } };
}

function withQueryTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, timeoutMs);
    promise
      .then((value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

export function isBase64DataUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim().toLowerCase();
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('data:application/pdf') ||
    trimmed.startsWith('data:application/octet-stream')
  );
}

/**
 * Accepts ONLY valid HTTPS document URLs (e.g. https://lh3.googleusercontent.com/d/...).
 * Strictly rejects Base64 data URIs and unsafe schemes (javascript:, data:, vbscript:).
 */
export function sanitizeExternalDocUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || isBase64DataUrl(trimmed)) return null;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  return null;
}

/**
 * Recursively removes ALL Base64 `data:image/` and `data:application/pdf` strings from any record
 * before persisting to Supabase columns or `data` JSONB.
 */
export function stripBase64FromRecord<T>(value: T, depth = 0): T {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    return (isBase64DataUrl(value) ? '' : value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripBase64FromRecord(item, depth + 1)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (typeof v === 'string' && isBase64DataUrl(v)) {
        continue;
      }
      out[k] = stripBase64FromRecord(v, depth + 1);
    }
    return out as T;
  }
  return value;
}

// Strict server-side upload validator: rejects ALL inline Base64 data URIs in Supabase sync payloads
export function validateSafeUploadDataUris(value: unknown, depth = 0): { ok: boolean; reason?: string } {
  if (depth > 8 || value === null || value === undefined) return { ok: true };
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^data:/i.test(trimmed)) {
      return {
        ok: false,
        reason: 'Inline Base64 image/file data is not allowed in Supabase. Upload documents to Google Drive first.'
      };
    }
    return { ok: true };
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const check = validateSafeUploadDataUris(item, depth + 1);
      if (!check.ok) return check;
    }
    return { ok: true };
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) {
      const check = validateSafeUploadDataUris(v, depth + 1);
      if (!check.ok) return check;
    }
  }
  return { ok: true };
}

function maskAccountNumber(acct?: string): string | undefined {
  const clean = String(acct || '').replace(/\s+/g, '');
  if (!clean) return undefined;
  return clean.length <= 4 ? '****' : `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

function normalizeKycStatusUpper(raw: unknown, isVerified?: boolean): 'PENDING' | 'APPROVED' | 'REJECTED' {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'APPROVED' || val === 'VERIFIED') return 'APPROVED';
  if (val === 'REJECTED') return 'REJECTED';
  if (val === 'PENDING') return 'PENDING';
  return isVerified ? 'APPROVED' : 'PENDING';
}

function normalizeKycStatusLower(raw: unknown, isVerified?: boolean): 'pending' | 'approved' | 'rejected' {
  return normalizeKycStatusUpper(raw, isVerified).toLowerCase() as 'pending' | 'approved' | 'rejected';
}

function pickLatestIsoTimestamp(...candidates: unknown[]): string | undefined {
  let latestMs = -Infinity;
  let latestIso: string | undefined;
  for (const raw of candidates) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const ms = Date.parse(trimmed);
    if (!Number.isFinite(ms)) continue;
    if (ms > latestMs) {
      latestMs = ms;
      latestIso = new Date(ms).toISOString();
    }
  }
  return latestIso;
}

function parseLooseBoolean(val: unknown): boolean | undefined {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
  }
  return undefined;
}

/**
 * Merges a lightweight or single-user Supabase `zuggi_users` row into one unified User object.
 * Never returns inline Base64 strings.
 */
export function mergeUserRowFromSupabase(row: any): Record<string, any> | null {
  if (!row || typeof row !== 'object') return null;
  const jsonb = row.data && typeof row.data === 'object' ? row.data : {};
  // Always prefer the authoritative SQL primary key `row.id` over any nested JSONB id
  const id = String(row.id || jsonb.id || '').trim();
  if (!id) return null;

  const hasExplicitJsonbName = Object.prototype.hasOwnProperty.call(jsonb, 'name');
  const rawJsonbName = typeof jsonb.name === 'string' ? jsonb.name : '';
  const rawTopName = typeof row.name === 'string' ? row.name : '';
  const resolvedName =
    rawJsonbName.trim().length > 0
      ? rawJsonbName
      : hasExplicitJsonbName && rawJsonbName === '' && (!rawTopName || rawTopName === 'User')
      ? ''
      : rawTopName || rawJsonbName || '';

  const resolvedPhone = String(jsonb.phone || row.phone || '').trim();
  const resolvedEmail = String(jsonb.email || row.email || '').trim();
  const resolvedRole = String(jsonb.role || row.role || 'shipper').trim() || 'shipper';
  const rawKyc = jsonb.kycStatus ?? jsonb.kyc_status ?? row.kyc_status;
  const explicitIsVerified =
    parseLooseBoolean(jsonb.isVerified) ??
    parseLooseBoolean(jsonb.is_verified) ??
    parseLooseBoolean(row.isVerified);
  const resolvedIsVerified =
    explicitIsVerified !== undefined
      ? explicitIsVerified
      : normalizeKycStatusUpper(rawKyc, false) === 'APPROVED';
  const kycUpper = normalizeKycStatusUpper(rawKyc, resolvedIsVerified);
  const kycLower = kycUpper.toLowerCase() as 'pending' | 'approved' | 'rejected';
  const resolvedCreatedAt = String(
    jsonb.createdAt || jsonb.created_at || row.created_at || row.updated_at || new Date().toISOString()
  );
  const resolvedUpdatedAt = String(row.updated_at || jsonb.updatedAt || jsonb.updated_at || resolvedCreatedAt);
  const resolvedLastLoginAt = pickLatestIsoTimestamp(row.last_login_at, jsonb.last_login_at, jsonb.lastLoginAt);
  const resolvedLastSeenAt = pickLatestIsoTimestamp(row.last_seen_at, jsonb.last_seen_at, jsonb.lastSeenAt);
  const resolvedOnboardingCompleted =
    parseLooseBoolean(jsonb.onboardingCompleted) ??
    parseLooseBoolean(jsonb.onboarding_completed) ??
    parseLooseBoolean(row.onboardingCompleted);
  const rawOnboardingStep = jsonb.onboardingStep ?? row.onboardingStep;
  const parsedOnboardingStep =
    rawOnboardingStep !== undefined && rawOnboardingStep !== null && String(rawOnboardingStep).trim() !== ''
      ? Number(rawOnboardingStep)
      : undefined;
  const resolvedPasscodeHash = jsonb.passcodeHash || row.passcodeHash || undefined;
  const resolvedAdminPasscodeHash = jsonb.adminPasscodeHash || row.adminPasscodeHash || undefined;

  return {
    ...stripBase64FromRecord(jsonb),
    id,
    name: resolvedName,
    phone: resolvedPhone,
    email: resolvedEmail,
    role: resolvedRole,
    designation: row.designation ?? jsonb.designation ?? undefined,
    permissions: row.permissions ?? jsonb.permissions ?? undefined,
    partnerCode: jsonb.partnerCode || row.partnerCode || undefined,
    businessName: jsonb.businessName || row.businessName || undefined,
    accountStatus: jsonb.accountStatus || row.accountStatus || undefined,
    blockedReason: jsonb.blockedReason || row.blockedReason || undefined,
    pan: jsonb.pan || row.pan || undefined,
    dlNumber: jsonb.dlNumber || row.dlNumber || undefined,
    aadhaarNumber: jsonb.aadhaarNumber || row.aadhaarNumber || undefined,
    rcNumber: normalizeVehicleNumber(jsonb.rcNumber || row.rcNumber) || undefined,
    ...(resolvedOnboardingCompleted !== undefined ? { onboardingCompleted: resolvedOnboardingCompleted } : {}),
    ...(Number.isFinite(parsedOnboardingStep) ? { onboardingStep: parsedOnboardingStep } : {}),
    ...(resolvedPasscodeHash ? { passcodeHash: resolvedPasscodeHash, hasPasscode: true } : {}),
    ...(resolvedAdminPasscodeHash ? { adminPasscodeHash: resolvedAdminPasscodeHash } : {}),
    ...(jsonb.passcodeUpdatedAt || row.passcodeUpdatedAt
      ? { passcodeUpdatedAt: jsonb.passcodeUpdatedAt || row.passcodeUpdatedAt }
      : {}),
    selfieUrl: sanitizeExternalDocUrl(jsonb.selfieUrl || jsonb.selfie_url || row.selfie_url) || undefined,
    dlUrl: sanitizeExternalDocUrl(jsonb.dlUrl || jsonb.dl_url || row.dl_url) || undefined,
    panUrl: sanitizeExternalDocUrl(jsonb.panUrl || jsonb.pan_url || row.pan_url) || undefined,
    aadhaarUrl: sanitizeExternalDocUrl(jsonb.aadhaarUrl || jsonb.aadhaar_url || row.aadhaar_url) || undefined,
    kycStatus: kycUpper,
    kyc_status: kycLower,
    kycRejectionReason: jsonb.kycRejectionReason ?? jsonb.kyc_rejection_reason ?? row.kyc_rejection_reason ?? undefined,
    hasUnpaidCommission: Boolean(
      jsonb.hasUnpaidCommission ?? jsonb.has_unpaid_commission ?? row.has_unpaid_commission ?? false
    ),
    pendingCommissionAmount: Number(
      jsonb.pendingCommissionAmount ?? jsonb.pending_commission_amount ?? row.pending_commission_amount ?? 0
    ),
    fcmToken: jsonb.fcmToken || jsonb.fcm_token || row.fcm_token || undefined,
    lastLoginAt: resolvedLastLoginAt,
    last_login_at: resolvedLastLoginAt,
    lastSeenAt: resolvedLastSeenAt,
    last_seen_at: resolvedLastSeenAt,
    isBlocked: Boolean(jsonb.isBlocked ?? jsonb.is_blocked ?? row.is_blocked ?? false),
    isVerified: resolvedIsVerified,
    city: jsonb.city || row.city || 'Guwahati',
    state: jsonb.state || row.state || 'Assam',
    createdAt: resolvedCreatedAt,
    created_at: resolvedCreatedAt,
    updatedAt: resolvedUpdatedAt
  };
}

/**
 * Merges a lightweight scalar Supabase `zuggi_vehicles` row into a UI-ready CommercialVehicle object.
 * Never reads `data` JSONB in list views and never returns inline Base64 strings.
 */
export function mergeVehicleRowFromSupabase(row: any): Record<string, any> | null {
  if (!row || typeof row !== 'object') return null;
  const jsonb = row.data && typeof row.data === 'object' ? stripBase64FromRecord(row.data) : {};
  const id = String(row.id || jsonb.id || '').trim();
  if (!id) return null;

  const regNo = normalizeVehicleNumber(
    row.registration_number || row.vehicle_number || jsonb.registrationNumber || jsonb.vehicleNumber || ''
  );
  const category = String(row.vehicle_type || jsonb.category || jsonb.vehicleType || 'eicher_17ft').trim() || 'eicher_17ft';
  const capacityTons = Number(row.capacity_tons ?? jsonb.capacityTons ?? 0);
  const capacityKg =
    Number(jsonb.capacityKg) > 0
      ? Number(jsonb.capacityKg)
      : capacityTons > 0
      ? Math.round(capacityTons * 1000)
      : 5000;
  const assignedDriverId = row.assigned_driver_id || jsonb.assignedDriverId || undefined;
  const verificationStatus = String(row.verification_status || jsonb.verificationStatus || 'pending').trim() || 'pending';
  const rejectionReason = row.kyc_rejection_reason ?? jsonb.kycRejectionReason ?? jsonb.rejectionReason ?? undefined;
  const createdAt = String(row.created_at || jsonb.createdAt || row.updated_at || new Date().toISOString());
  const updatedAt = String(row.updated_at || jsonb.updatedAt || createdAt);

  return {
    modelName: category.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase()),
    transporterName: '',
    bodyType: 'open',
    fuelType: 'diesel',
    permitType: 'all_northeast',
    currentLocation: { lat: 26.1445, lng: 91.7362, address: 'Guwahati', city: 'Guwahati' },
    documents: [],
    driverRating: 4.8,
    completedTrips: 0,
    photoUrl: '',
    ...jsonb,
    id,
    ownerId: String(row.owner_id || jsonb.ownerId || ''),
    registrationNumber: regNo,
    vehicleNumber: regNo,
    category,
    vehicleType: category,
    capacityTons: capacityTons || Number((capacityKg / 1000).toFixed(1)),
    capacityKg,
    assignedDriverId,
    verificationStatus,
    ...(rejectionReason ? { rejectionReason, kycRejectionReason: rejectionReason } : {}),
    isOnline: Boolean(row.is_online ?? jsonb.isOnline ?? false),
    isAvailable: row.is_available !== undefined ? Boolean(row.is_available) : jsonb.isAvailable !== false,
    rcUrl: sanitizeExternalDocUrl(row.rc_url || jsonb.rcUrl) || undefined,
    insuranceUrl: sanitizeExternalDocUrl(row.insurance_url || jsonb.insuranceUrl) || undefined,
    fitnessUrl: sanitizeExternalDocUrl(row.fitness_url || jsonb.fitnessUrl) || undefined,
    createdAt,
    updatedAt
  };
}

// Strict field-level allowlist for the signed-in user's own profile (zero password hashes or internal fields)
export function filterSelfUserFields(user: any) {
  if (!user || typeof user !== 'object') return null;
  const kycUpper = normalizeKycStatusUpper(user.kycStatus ?? user.kyc_status, Boolean(user.isVerified));
  const kycLower = kycUpper.toLowerCase() as 'pending' | 'approved' | 'rejected';
  const createdIso = user.createdAt || user.created_at || new Date().toISOString();
  return {
    id: user.id,
    name: user.name || '',
    phone: user.phone || '',
    email: user.email || '',
    role: user.role || 'customer',
    avatarUrl: user.avatarUrl || user.avatar_url,
    selfieUrl: user.selfieUrl || user.selfie_url,
    dlUrl: user.dlUrl || user.dl_url,
    panUrl: user.panUrl || user.pan_url,
    aadhaarUrl: user.aadhaarUrl || user.aadhaar_url,
    rcUrl: user.rcUrl || user.rc_url,
    insuranceUrl: user.insuranceUrl || user.insurance_url,
    fitnessUrl: user.fitnessUrl || user.fitness_url,
    bankProofUrl: user.bankProofUrl || user.bank_proof_url,
    partnerCode: user.partnerCode || user.partner_code,
    onboardingCompleted: Boolean(user.onboardingCompleted ?? user.onboarding_completed),
    onboardingStep: user.onboardingStep ?? user.onboarding_step,
    preferredRoutes: Array.isArray(user.preferredRoutes) ? user.preferredRoutes : undefined,
    dlNumber: user.dlNumber || user.dl_number,
    dlExpiry: user.dlExpiry || user.dl_expiry,
    dlVehicleClasses: user.dlVehicleClasses || user.dl_vehicle_classes,
    aadhaarNumber: user.aadhaarNumber || user.aadhaar_number,
    aadhaarLast4: user.aadhaarLast4 || user.aadhaar_last4,
    rcNumber: normalizeVehicleNumber(user.rcNumber || user.rc_number) || undefined,
    dateOfBirth: user.dateOfBirth || user.date_of_birth,
    fatherName: user.fatherName || user.father_name,
    kycExtractedData: user.kycExtractedData && typeof user.kycExtractedData === 'object' ? user.kycExtractedData : undefined,
    kycDocStatuses: user.kycDocStatuses && typeof user.kycDocStatuses === 'object' ? user.kycDocStatuses : undefined,
    kycDocNotes: user.kycDocNotes && typeof user.kycDocNotes === 'object' ? user.kycDocNotes : undefined,
    accountStatus: user.accountStatus || user.account_status,
    devicePermissions: user.devicePermissions && typeof user.devicePermissions === 'object' ? user.devicePermissions : undefined,
    agreementAccepted: Boolean(user.agreementAccepted ?? user.agreement_accepted),
    agreementVersion: user.agreementVersion || user.agreement_version,
    agreementAcceptedAt: user.agreementAcceptedAt || user.agreement_accepted_at,
    kycStatus: kycUpper,
    kyc_status: kycLower,
    kycRejectionReason: user.kycRejectionReason ?? user.kyc_rejection_reason,
    hasUnpaidCommission: Boolean(user.hasUnpaidCommission ?? user.has_unpaid_commission),
    pendingCommissionAmount: Number(user.pendingCommissionAmount ?? user.pending_commission_amount ?? 0),
    businessName: user.businessName || user.business_name,
    gstin: user.gstin,
    pan: user.pan,
    address: user.address,
    state: user.state || 'Assam',
    city: user.city || 'Guwahati',
    isVerified: Boolean(user.isVerified),
    isBlocked: Boolean(user.isBlocked ?? user.is_blocked),
    blockedReason: user.blockedReason ?? user.blocked_reason,
    hasPasscode: Boolean(user.passcodeHash || user.hasPasscode),
    passcodeUpdatedAt: user.passcodeUpdatedAt,
    bankDetails: user.bankDetails
      ? {
          accountHolderName: user.bankDetails.accountHolderName,
          bankName: user.bankDetails.bankName,
          accountNumber: maskAccountNumber(user.bankDetails.accountNumber),
          ifscCode: user.bankDetails.ifscCode,
          upiId: user.bankDetails.upiId,
          isVerified: Boolean(user.bankDetails.isVerified),
          updatedAt: user.bankDetails.updatedAt
        }
      : undefined,
    lastLoginAt: pickLatestIsoTimestamp(user.lastLoginAt, user.last_login_at),
    last_login_at: pickLatestIsoTimestamp(user.lastLoginAt, user.last_login_at),
    lastSeenAt: pickLatestIsoTimestamp(user.lastSeenAt, user.last_seen_at),
    last_seen_at: pickLatestIsoTimestamp(user.lastSeenAt, user.last_seen_at),
    createdAt: createdIso,
    created_at: createdIso
  };
}

// Strict field-level allowlist for Admin console (masks bank account numbers, strips hashes)
function filterAdminUserFields(user: any) {
  return filterSelfUserFields(user);
}

// Minimal non-PII public display stub for other users referenced in marketplace items (includes driver live selfie for assigned shipper view)
function filterPublicPeerUserFields(user: any) {
  if (!user || typeof user !== 'object') return null;
  const kycUpper = normalizeKycStatusUpper(user.kycStatus ?? user.kyc_status, Boolean(user.isVerified));
  const createdIso = user.createdAt || user.created_at || new Date().toISOString();
  return {
    id: user.id,
    name: user.name || 'Zuggi Member',
    phone: '',
    email: '',
    role: user.role || 'customer',
    selfieUrl: user.selfieUrl || user.selfie_url,
    kycStatus: kycUpper,
    kyc_status: kycUpper.toLowerCase(),
    businessName: user.businessName || user.business_name,
    state: user.state || 'Assam',
    city: user.city || 'Guwahati',
    isVerified: Boolean(user.isVerified),
    createdAt: createdIso,
    created_at: createdIso
  };
}

function filterLoadForViewer(load: any, canSeeContacts: boolean) {
  if (!load || typeof load !== 'object') return load;
  if (canSeeContacts) return load;
  return {
    ...load,
    deliveryOtp: undefined,
    deliveryPodPin: undefined,
    receiverName: undefined,
    receiverPhone: undefined,
    pickup: load.pickup
      ? {
          ...load.pickup,
          contactName: undefined,
          contactPhone: undefined
        }
      : load.pickup,
    delivery: load.delivery
      ? {
          ...load.delivery,
          contactName: undefined,
          contactPhone: undefined
        }
      : load.delivery
  };
}

function filterVehicleForViewer(vehicle: any, canSeePrivateDetails: boolean) {
  if (!vehicle || typeof vehicle !== 'object') return vehicle;
  if (canSeePrivateDetails) return vehicle;
  return {
    ...vehicle,
    driverPhone: undefined
  };
}

/**
 * Permanently delete user profile & vehicles and anonymize personal contact fields
 * in Supabase tables while retaining statutory invoice/booking totals required by law.
 */
export async function deleteAndAnonymizeUserDataInSupabase(
  cleanTenDigits: string,
  userId?: string
): Promise<{ deletedUsers: number; deletedVehicles: number; anonymizedRecords: number }> {
  const result = { deletedUsers: 0, deletedVehicles: 0, anonymizedRecords: 0 };
  const client = getSupabaseClient();
  if (!client) return result;

  try {
    const matchedUserIds = new Set<string>();
    if (userId) matchedUserIds.add(userId);

    if (cleanTenDigits && /^\d{10}$/.test(cleanTenDigits)) {
      const { data: phoneUsers } = await client
        .from('zuggi_users')
        .select('id')
        .ilike('phone', `%${cleanTenDigits}%`)
        .limit(20);
      (phoneUsers || []).forEach((row: any) => {
        if (row?.id && row.id !== 'owner_baruahg39') matchedUserIds.add(String(row.id));
      });
    }

    const ids = Array.from(matchedUserIds).filter((id) => id && id !== 'owner_baruahg39');
    if (ids.length === 0) return result;

    // 1. Permanently delete user profile rows (removes name, phone, email, PAN, GSTIN, address, bankDetails, passcodeHash)
    const { data: delUsers } = await client.from('zuggi_users').delete().in('id', ids).select('id');
    result.deletedUsers = Array.isArray(delUsers) ? delUsers.length : 0;

    // 2. Permanently delete owned vehicles (removes vehicle RC & driver phone)
    const { data: delVehs } = await client.from('zuggi_vehicles').delete().in('owner_id', ids).select('id');
    result.deletedVehicles = Array.isArray(delVehs) ? delVehs.length : 0;

    // 3. Anonymize support tickets authored by this user
    const { data: userTickets } = await client.from('zuggi_support_tickets').select('id, data').in('user_id', ids).limit(200);
    if (Array.isArray(userTickets) && userTickets.length > 0) {
      const anonymizedTickets = userTickets.map((row: any) => ({
        id: row.id,
        user_id: 'deleted_user',
        status: row.data?.status || 'closed',
        data: {
          ...(row.data || {}),
          userId: 'deleted_user',
          userName: 'Deleted User',
          userPhone: '',
          userEmail: ''
        },
        updated_at: new Date().toISOString()
      }));
      await client.from('zuggi_support_tickets').upsert(anonymizedTickets, { onConflict: 'id' });
      result.anonymizedRecords += anonymizedTickets.length;
    }

    // 4. Anonymize contact details on historical loads (preserving freight metrics)
    const { data: userLoads } = await client.from('zuggi_loads').select('id, data').in('customer_id', ids).limit(200);
    if (Array.isArray(userLoads) && userLoads.length > 0) {
      const anonymizedLoads = userLoads.map((row: any) => {
        const d = row.data || {};
        return {
          ...buildRowForTable('zuggi_loads', {
            ...d,
            customerName: 'Deleted User',
            receiverName: 'Deleted User',
            receiverPhone: '',
            pickup: d.pickup ? { ...d.pickup, contactName: 'Deleted User', contactPhone: '' } : d.pickup,
            delivery: d.delivery ? { ...d.delivery, contactName: 'Deleted User', contactPhone: '' } : d.delivery
          })
        };
      });
      await client.from('zuggi_loads').upsert(anonymizedLoads, { onConflict: 'id' });
      result.anonymizedRecords += anonymizedLoads.length;
    }

    // 5. Anonymize personal contact info on bookings (preserving statutory GST/invoice records)
    const { data: custBookings } = await client.from('zuggi_bookings').select('id, data').in('customer_id', ids).limit(200);
    const { data: drvBookings } = await client.from('zuggi_bookings').select('id, data').in('driver_id', ids).limit(200);
    const bookingMap = new Map<string, any>();
    [...(custBookings || []), ...(drvBookings || [])].forEach((row: any) => {
      if (row?.id) bookingMap.set(row.id, row.data || {});
    });
    if (bookingMap.size > 0) {
      const anonymizedBookings = Array.from(bookingMap.values()).map((d: any) =>
        buildRowForTable('zuggi_bookings', {
          ...d,
          customerName: ids.includes(String(d.customerId)) ? 'Deleted User' : d.customerName,
          driverName: ids.includes(String(d.driverId)) ? 'Deleted Driver' : d.driverName,
          driverPhone: ids.includes(String(d.driverId)) ? '' : d.driverPhone
        })
      );
      await client.from('zuggi_bookings').upsert(anonymizedBookings, { onConflict: 'id' });
      result.anonymizedRecords += anonymizedBookings.length;
    }
  } catch {
    console.warn('[Supabase Account Erasure Notice] Partial cleanup error.');
  }

  return result;
}

const BOT_RECORD_IDS = new Set([
  'user_cust_01',
  'user_driver_01',
  'user_trans_01',
  'user_admin_01',
  'user_owner_01',
  'user_fleet_01',
  'user_applicant_02',
  'user_applicant_03',
  'test_shipper_9911',
  'test_driver_9922',
  'test_driver_9933',
  'veh_01',
  'veh_02',
  'veh_03',
  'veh_04',
  'veh_test_driver_9922',
  'veh_test_driver_9933',
  'veh_demo_9678944132',
  'load_active_01',
  'load_pending_02',
  'load_available_03',
  'quote_01',
  'quote_02',
  'booking_01',
  'booking_completed_01',
  'booking_completed_02',
  'booking_completed_03',
  'booking_completed_04',
  'tick_01',
  'tick_02',
  'tick_03'
]);

export function isLegacyBotRecord(rec: any): boolean {
  if (!rec) return false;
  if (rec.id === 'owner_baruahg39') return false;
  if (rec.isTestAccount === true || rec.isTestLoad === true || rec.isTestBid === true || rec.isTestBooking === true) {
    return true;
  }
  const id = String(rec.id || '');
  const ownerId = String(rec.ownerId || '');
  const customerId = String(rec.customerId || '');
  const driverId = String(rec.driverId || '');
  const transporterId = String(rec.transporterId || '');
  const email = String(rec.email || '').toLowerCase();
  const phone = String(rec.phone || '').replace(/\D/g, '').slice(-10);
  if (phone === '9999911111' || phone === '9999922222' || phone === '9999933333') return true;
  if (email.endsWith('@test.vahansetu.in') || email.endsWith('@test.zuggi.in')) return true;
  return (
    BOT_RECORD_IDS.has(id) ||
    id.startsWith('test_') ||
    id.startsWith('veh_test_') ||
    id.startsWith('veh_demo_') ||
    BOT_RECORD_IDS.has(ownerId) ||
    BOT_RECORD_IDS.has(customerId) ||
    BOT_RECORD_IDS.has(driverId) ||
    BOT_RECORD_IDS.has(transporterId)
  );
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): boolean {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/**
 * Deterministically converts any non-UUID string (e.g. `usr_9876543210` or `load_1733...`)
 * into a valid RFC-4122 v4-formatted UUID so inserts succeed whether live Supabase tables
 * use `uuid` or `text` primary keys.
 */
export function toDeterministicUuid(seed: string): string {
  const clean = String(seed || '').trim();
  if (isValidUuid(clean)) return clean.toLowerCase();
  const hash = crypto.createHash('sha256').update(`zuggi-uuid-v1:${clean || crypto.randomUUID()}`).digest('hex');
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    `4${hash.slice(13, 16)}`,
    `${((parseInt(hash.slice(16, 18), 16) & 0x3f) | 0x80).toString(16).padStart(2, '0')}${hash.slice(18, 20)}`,
    hash.slice(20, 32)
  ].join('-');
}

export function generateEntityUuid(): string {
  return crypto.randomUUID();
}

function normalizeSupabaseUrl(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .trim()
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

function cleanEnvSecret(raw: string | undefined): string {
  return String(raw || '')
    .trim()
    .replace(/^['"`]+|['"`]+$/g, '')
    .trim();
}

function isPlaceholderValue(val: string): boolean {
  const lower = val.toLowerCase();
  return (
    !val ||
    lower.includes('your-project-id') ||
    lower.includes('your_supabase') ||
    lower.includes('postgres:postgres') ||
    lower.includes('changeme') ||
    lower === 'placeholder' ||
    lower === 'none' ||
    lower === 'null' ||
    lower === 'undefined'
  );
}

function resolveSupabaseCredentials(): {
  url: string;
  key: string;
  anonKey: string;
  keyMode: 'service_role' | 'anon' | 'none';
  urlValid: boolean;
} {
  const url = normalizeSupabaseUrl(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '');
  const serviceKey = cleanEnvSecret(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY);
  const anonKey = cleanEnvSecret(process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY);

  let urlValid = false;
  if (url && !isPlaceholderValue(url)) {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0';
      if (
        parsed.protocol === 'https:' &&
        !parsed.username &&
        !parsed.password &&
        !(process.env.NODE_ENV === 'production' && isLocal)
      ) {
        urlValid = true;
      }
    } catch {
      urlValid = false;
    }
  }

  const validServiceKey = !isPlaceholderValue(serviceKey) ? serviceKey : '';
  const validAnonKey = !isPlaceholderValue(anonKey) ? anonKey : '';
  const key = validServiceKey || validAnonKey;
  const keyMode: 'service_role' | 'anon' | 'none' = validServiceKey
    ? 'service_role'
    : validAnonKey
    ? 'anon'
    : 'none';

  return {
    url: urlValid ? url : '',
    key,
    anonKey: validAnonKey,
    keyMode,
    urlValid
  };
}

export function getSupabaseConfigInfo(): {
  configured: boolean;
  supabaseUrlConfigured: boolean;
  keyMode: 'service_role' | 'anon' | 'none';
  publicUrl: string;
  publicAnonKey: string;
} {
  const creds = resolveSupabaseCredentials();
  return {
    configured: Boolean(creds.urlValid && creds.key),
    supabaseUrlConfigured: creds.urlValid,
    keyMode: creds.keyMode,
    publicUrl: creds.url,
    publicAnonKey: creds.anonKey
  };
}

export function isSupabaseConfigured(): boolean {
  const creds = resolveSupabaseCredentials();
  return Boolean(creds.urlValid && creds.key);
}

export function getSupabaseClient(): SupabaseClient | null {
  const creds = resolveSupabaseCredentials();
  if (!creds.urlValid || !creds.key) return null;
  const configKey = `${creds.url}:${creds.keyMode}:${creds.key.slice(0, 12)}`;

  if (!cachedClient || cachedConfigKey !== configKey) {
    cachedClient = createClient(creds.url, creds.key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      }
    });
    cachedConfigKey = configKey;
  }
  return cachedClient;
}

export async function runSupabaseHealthCheck(): Promise<{
  connected: boolean;
  supabaseUrlConfigured: boolean;
  keyMode: 'service_role' | 'anon' | 'none';
  counts: Record<string, number | null>;
  tableErrors?: Record<string, string>;
  error?: string;
}> {
  const info = getSupabaseConfigInfo();
  const tables = [
    'zuggi_users',
    'zuggi_loads',
    'zuggi_bookings',
    'zuggi_bids',
    'zuggi_vehicles',
    'zuggi_trips'
  ] as const;

  const emptyCounts: Record<string, number | null> = {
    zuggi_users: null,
    zuggi_loads: null,
    zuggi_bookings: null,
    zuggi_bids: null,
    zuggi_vehicles: null,
    zuggi_trips: null
  };

  if (!info.supabaseUrlConfigured) {
    return {
      connected: false,
      supabaseUrlConfigured: false,
      keyMode: info.keyMode,
      counts: emptyCounts,
      error: 'SUPABASE_URL is missing or not a valid HTTPS Supabase project URL.'
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      connected: false,
      supabaseUrlConfigured: true,
      keyMode: info.keyMode,
      counts: emptyCounts,
      error: 'Supabase API key is missing. Set SUPABASE_SERVICE_ROLE_KEY (recommended) or SUPABASE_ANON_KEY.'
    };
  }

  try {
    const results = await Promise.all(
      tables.map(async (tableName) => {
        const { count, error } = await client
          .from(tableName)
          .select('id', { count: 'exact', head: true });
        return { tableName, count: typeof count === 'number' ? count : null, error };
      })
    );

    const counts: Record<string, number | null> = { ...emptyCounts };
    const tableErrors: Record<string, string> = {};
    for (const r of results) {
      counts[r.tableName] = r.count;
      if (r.error) {
        tableErrors[r.tableName] = `${r.error.code || 'ERROR'}: ${r.error.message}`;
      }
    }

    const coreErrors = [tableErrors.zuggi_users, tableErrors.zuggi_loads].filter(Boolean);
    const connected = coreErrors.length === 0;

    return {
      connected,
      supabaseUrlConfigured: true,
      keyMode: info.keyMode,
      counts,
      ...(Object.keys(tableErrors).length > 0 ? { tableErrors } : {}),
      ...(!connected ? { error: coreErrors.join(' | ') } : {})
    };
  } catch (err: any) {
    return {
      connected: false,
      supabaseUrlConfigured: true,
      keyMode: info.keyMode,
      counts: emptyCounts,
      error: err?.message || 'Unexpected error querying Supabase.'
    };
  }
}

function normalizeUserJsonbData(record: any, now: string): Record<string, any> {
  const cleanedRecord = stripBase64FromRecord(record || {});
  const phone10 = extractTenDigits(cleanedRecord.phone);
  const isSuperAdminPhone = phone10 === SUPER_ADMIN_PHONE_10;
  const normalizedPhone = normalizePhoneForStorage(cleanedRecord.phone) || '';
  const effectiveIsVerified = isSuperAdminPhone ? true : Boolean(cleanedRecord.isVerified);
  const kycUpper = normalizeKycStatusUpper(cleanedRecord.kycStatus ?? cleanedRecord.kyc_status, effectiveIsVerified);
  const kycLower = kycUpper.toLowerCase() as 'pending' | 'approved' | 'rejected';
  const createdIso = String(cleanedRecord.created_at || cleanedRecord.createdAt || now);
  const lastLoginIso = pickLatestIsoTimestamp(cleanedRecord.last_login_at, cleanedRecord.lastLoginAt);
  const lastSeenIso = pickLatestIsoTimestamp(cleanedRecord.last_seen_at, cleanedRecord.lastSeenAt);
  const safeSelfie = sanitizeExternalDocUrl(cleanedRecord.selfieUrl || cleanedRecord.selfie_url);
  const safeDl = sanitizeExternalDocUrl(cleanedRecord.dlUrl || cleanedRecord.dl_url);
  const safePan = sanitizeExternalDocUrl(cleanedRecord.panUrl || cleanedRecord.pan_url);
  const safeAadhaar = sanitizeExternalDocUrl(cleanedRecord.aadhaarUrl || cleanedRecord.aadhaar_url);
  return {
    ...cleanedRecord,
    id: String(cleanedRecord.id),
    phone: isSuperAdminPhone ? SUPER_ADMIN_CANONICAL_PHONE : normalizedPhone,
    name: isSuperAdminPhone
      ? SUPER_ADMIN_CANONICAL_NAME
      : typeof cleanedRecord.name === 'string'
      ? cleanedRecord.name
      : '',
    role: isSuperAdminPhone ? 'super_admin' : String(cleanedRecord.role || 'shipper'),
    ...(isSuperAdminPhone
      ? {
          designation: 'Super Admin',
          isVerified: true,
          isBlocked: false,
          is_blocked: false
        }
      : {}),
    selfieUrl: safeSelfie || undefined,
    dlUrl: safeDl || undefined,
    panUrl: safePan || undefined,
    aadhaarUrl: safeAadhaar || undefined,
    kyc_status: kycLower,
    kycStatus: kycUpper,
    ...(lastLoginIso ? { last_login_at: lastLoginIso, lastLoginAt: lastLoginIso } : {}),
    ...(lastSeenIso ? { last_seen_at: lastSeenIso, lastSeenAt: lastSeenIso } : {}),
    created_at: createdIso,
    createdAt: createdIso
  };
}

function buildRowForTable(table: SupabaseSyncTable, record: any): Record<string, any> {
  const now = new Date().toISOString();
  const cleanRec = stripBase64FromRecord(record || {});
  switch (table) {
    case 'zuggi_users': {
      const jsonbData = normalizeUserJsonbData(cleanRec, now);
      const normalizedTopPhone = normalizePhoneForStorage(jsonbData.phone);
      return {
        id: jsonbData.id,
        name: String(jsonbData.name || 'User'),
        phone: normalizedTopPhone,
        email: jsonbData.email ? String(jsonbData.email).trim() : null,
        role: jsonbData.role,
        designation: jsonbData.designation || null,
        permissions: jsonbData.permissions || null,
        is_blocked: Boolean(jsonbData.isBlocked ?? jsonbData.is_blocked),
        selfie_url: sanitizeExternalDocUrl(jsonbData.selfieUrl || jsonbData.selfie_url),
        dl_url: sanitizeExternalDocUrl(jsonbData.dlUrl || jsonbData.dl_url),
        pan_url: sanitizeExternalDocUrl(jsonbData.panUrl || jsonbData.pan_url),
        aadhaar_url: sanitizeExternalDocUrl(jsonbData.aadhaarUrl || jsonbData.aadhaar_url),
        kyc_status: jsonbData.kyc_status,
        kyc_rejection_reason: jsonbData.kycRejectionReason || jsonbData.kyc_rejection_reason || null,
        has_unpaid_commission: Boolean(jsonbData.hasUnpaidCommission ?? jsonbData.has_unpaid_commission),
        pending_commission_amount: Number(jsonbData.pendingCommissionAmount ?? jsonbData.pending_commission_amount ?? 0),
        fcm_token: jsonbData.fcmToken || jsonbData.fcm_token || null,
        last_login_at: jsonbData.last_login_at || jsonbData.lastLoginAt || null,
        last_seen_at: jsonbData.last_seen_at || jsonbData.lastSeenAt || null,
        data: jsonbData,
        created_at: jsonbData.created_at,
        updated_at: now
      };
    }
    case 'zuggi_vehicles': {
      const hasAssignedDriver = Boolean(cleanRec.assignedDriverId);
      const normalizedReg = normalizeVehicleNumber(
        cleanRec.registrationNumber || cleanRec.vehicleNumber || cleanRec.registration_number
      );
      const safeRc = sanitizeExternalDocUrl(cleanRec.rcUrl || cleanRec.rc_url);
      const safeInsurance = sanitizeExternalDocUrl(cleanRec.insuranceUrl || cleanRec.insurance_url);
      const safeFitness = sanitizeExternalDocUrl(cleanRec.fitnessUrl || cleanRec.fitness_url);
      const normalizedRecord = {
        ...cleanRec,
        registrationNumber: normalizedReg,
        vehicleNumber: normalizedReg,
        rcUrl: safeRc || undefined,
        insuranceUrl: safeInsurance || undefined,
        fitnessUrl: safeFitness || undefined
      };
      return {
        id: String(cleanRec.id),
        owner_id: String(cleanRec.ownerId || ''),
        registration_number: normalizedReg,
        vehicle_number: normalizedReg,
        vehicle_type: String(cleanRec.category || cleanRec.vehicleType || ''),
        capacity_tons: Number(cleanRec.capacityTons || (cleanRec.capacityKg ? Number(cleanRec.capacityKg) / 1000 : 0)),
        assigned_driver_id: cleanRec.assignedDriverId || null,
        rc_url: safeRc,
        insurance_url: safeInsurance,
        fitness_url: safeFitness,
        kyc_rejection_reason: cleanRec.kycRejectionReason || cleanRec.rejectionReason || null,
        is_online: Boolean(cleanRec.isOnline) && hasAssignedDriver,
        is_available: cleanRec.isAvailable !== false && hasAssignedDriver,
        verification_status: String(cleanRec.verificationStatus || 'pending'),
        data: normalizedRecord,
        updated_at: now
      };
    }
    case 'zuggi_loads':
      return {
        id: String(cleanRec.id),
        customer_id: String(cleanRec.customerId || ''),
        status: String(cleanRec.status || 'posted'),
        pickup_city: cleanRec.pickup?.city || null,
        delivery_city: cleanRec.delivery?.city || null,
        pickup_lat: Number.isFinite(Number(cleanRec.pickup?.lat)) ? Number(cleanRec.pickup.lat) : null,
        pickup_lng: Number.isFinite(Number(cleanRec.pickup?.lng)) ? Number(cleanRec.pickup.lng) : null,
        drop_lat: Number.isFinite(Number(cleanRec.delivery?.lat)) ? Number(cleanRec.delivery.lat) : null,
        drop_lng: Number.isFinite(Number(cleanRec.delivery?.lng)) ? Number(cleanRec.delivery.lng) : null,
        receiver_name: cleanRec.receiverName || cleanRec.delivery?.contactName || null,
        receiver_phone: cleanRec.receiverPhone || cleanRec.delivery?.contactPhone || null,
        delivery_otp: cleanRec.deliveryOtp || cleanRec.deliveryPodPin || null,
        delivery_pod_pin: cleanRec.deliveryPodPin || cleanRec.deliveryOtp || null,
        referral_code: cleanRec.referralCode || null,
        weight_kg: Number(cleanRec.weightKg || 0),
        data: cleanRec,
        created_at: cleanRec.createdAt || now,
        updated_at: now
      };
    case 'zuggi_bids':
      return {
        id: String(cleanRec.id),
        load_id: String(cleanRec.loadId || ''),
        transporter_id: String(cleanRec.transporterId || ''),
        driver_id: cleanRec.driverId || null,
        status: String(cleanRec.status || 'submitted'),
        quote_amount_inr: Number(cleanRec.quoteAmountInr || 0),
        data: cleanRec,
        created_at: cleanRec.createdAt || now,
        updated_at: now
      };
    case 'zuggi_bookings':
      return {
        id: String(cleanRec.id),
        load_id: String(cleanRec.loadId || ''),
        customer_id: String(cleanRec.customerId || ''),
        transporter_id: String(cleanRec.transporterId || ''),
        driver_id: cleanRec.driverId || null,
        vehicle_id: cleanRec.vehicleId || null,
        status: String(cleanRec.status || 'assigned'),
        total_agreed_amount_inr: Number(cleanRec.totalAgreedAmountInr || 0),
        delivery_otp: cleanRec.deliveryOtp || cleanRec.deliveryPodPin || null,
        delivery_pod_pin: cleanRec.deliveryPodPin || cleanRec.deliveryOtp || null,
        pod_photo_url: sanitizeExternalDocUrl(cleanRec.podPhotoUrl || cleanRec.podDocumentUrl),
        pod_verified: Boolean(cleanRec.podVerified),
        partner_commission_amount: Number(cleanRec.partnerCommissionAmount || cleanRec.platformCommissionInr || 0),
        partner_commission_settled: Boolean(cleanRec.partnerCommissionSettled),
        commission_utr: cleanRec.commissionUtr || cleanRec.driverCommissionUtr || null,
        commission_settled_at: cleanRec.commissionSettledAt || null,
        data: cleanRec,
        created_at: cleanRec.createdAt || now,
        updated_at: now
      };
    case 'zuggi_support_tickets':
      return {
        id: String(cleanRec.id),
        user_id: String(cleanRec.userId || ''),
        status: String(cleanRec.status || 'open'),
        data: cleanRec,
        updated_at: now
      };
  }
}

function buildMinimalRowForTable(table: SupabaseSyncTable, record: any): Record<string, any> {
  const now = new Date().toISOString();
  const cleanRec = stripBase64FromRecord(record || {});
  switch (table) {
    case 'zuggi_users': {
      const jsonbData = normalizeUserJsonbData(cleanRec, now);
      const normalizedTopPhone = normalizePhoneForStorage(jsonbData.phone);
      return {
        id: jsonbData.id,
        name: String(jsonbData.name || 'User'),
        phone: normalizedTopPhone,
        email: jsonbData.email ? String(jsonbData.email).trim() : null,
        role: jsonbData.role,
        is_blocked: Boolean(jsonbData.isBlocked ?? jsonbData.is_blocked),
        selfie_url: sanitizeExternalDocUrl(jsonbData.selfieUrl || jsonbData.selfie_url),
        dl_url: sanitizeExternalDocUrl(jsonbData.dlUrl || jsonbData.dl_url),
        pan_url: sanitizeExternalDocUrl(jsonbData.panUrl || jsonbData.pan_url),
        aadhaar_url: sanitizeExternalDocUrl(jsonbData.aadhaarUrl || jsonbData.aadhaar_url),
        kyc_status: jsonbData.kyc_status,
        data: jsonbData,
        created_at: jsonbData.created_at,
        updated_at: now
      };
    }
    case 'zuggi_vehicles': {
      const normalizedReg = normalizeVehicleNumber(
        cleanRec.registrationNumber || cleanRec.vehicleNumber || cleanRec.registration_number
      );
      const safeRc = sanitizeExternalDocUrl(cleanRec.rcUrl || cleanRec.rc_url);
      const safeInsurance = sanitizeExternalDocUrl(cleanRec.insuranceUrl || cleanRec.insurance_url);
      const safeFitness = sanitizeExternalDocUrl(cleanRec.fitnessUrl || cleanRec.fitness_url);
      const normalizedRecord = {
        ...cleanRec,
        registrationNumber: normalizedReg,
        vehicleNumber: normalizedReg,
        rcUrl: safeRc || undefined,
        insuranceUrl: safeInsurance || undefined,
        fitnessUrl: safeFitness || undefined
      };
      return {
        id: String(cleanRec.id),
        owner_id: String(cleanRec.ownerId || ''),
        registration_number: normalizedReg,
        rc_url: safeRc,
        insurance_url: safeInsurance,
        fitness_url: safeFitness,
        is_online: Boolean(cleanRec.isOnline),
        is_available: cleanRec.isAvailable !== false,
        verification_status: String(cleanRec.verificationStatus || 'pending'),
        data: normalizedRecord,
        updated_at: now
      };
    }
    case 'zuggi_loads':
      return {
        id: String(record.id),
        customer_id: String(record.customerId || ''),
        status: String(record.status || 'posted'),
        pickup_city: record.pickup?.city || null,
        delivery_city: record.delivery?.city || null,
        weight_kg: Number(record.weightKg || 0),
        data: record,
        updated_at: now
      };
    case 'zuggi_bids':
      return {
        id: String(record.id),
        load_id: String(record.loadId || ''),
        transporter_id: String(record.transporterId || ''),
        status: String(record.status || 'submitted'),
        quote_amount_inr: Number(record.quoteAmountInr || 0),
        data: record,
        updated_at: now
      };
    case 'zuggi_bookings':
      return {
        id: String(record.id),
        load_id: String(record.loadId || ''),
        customer_id: String(record.customerId || ''),
        transporter_id: String(record.transporterId || ''),
        driver_id: record.driverId || null,
        vehicle_id: record.vehicleId || null,
        status: String(record.status || 'assigned'),
        total_agreed_amount_inr: Number(record.totalAgreedAmountInr || 0),
        data: record,
        updated_at: now
      };
    case 'zuggi_support_tickets':
      return {
        id: String(record.id),
        user_id: String(record.userId || ''),
        status: String(record.status || 'open'),
        data: record,
        updated_at: now
      };
  }
}

export async function upsertSupabaseRecords(
  table: SupabaseSyncTable,
  records: any[],
  options?: { isAdmin?: boolean; ignoreDuplicates?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    console.error(`[Supabase Upsert Error] table=${table} reason=client_not_configured (check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)`);
    return { ok: false, error: 'Supabase client is not configured' };
  }
  if (records.length === 0) return { ok: false, error: 'Empty records array' };
  const isAdmin = Boolean(options?.isAdmin);
  try {
    let prepared =
      table === 'zuggi_users'
        ? records.filter((r) => r && (r.id || extractTenDigits(r.phone)))
        : records.filter((r) => r && r.id);
    if (prepared.length === 0) return { ok: true };

    // Resolve existing zuggi_users rows by BOTH normalized phone and id so we always preserve the original
    // primary key `id`, prevent `zuggi_users_phone_key` duplicate-key violations, preserve server-side
    // passcodeHash, protect super_admin identity (9678944132), and prevent non-admin privilege escalation.
    if (table === 'zuggi_users') {
      const idCandidates = new Set<string>();
      const phone10List = new Set<string>();
      for (const rec of prepared) {
        const rawId = String(rec.id || '').trim();
        if (rawId) {
          idCandidates.add(rawId);
          if (!isValidUuid(rawId)) {
            idCandidates.add(toDeterministicUuid(rawId));
          }
        }
        const p10 = extractTenDigits(rec.phone);
        if (p10) {
          phone10List.add(p10);
        }
      }

      const existingByIdMap = new Map<string, Record<string, any>>();
      if (idCandidates.size > 0) {
        const preLookupCols = [
          ...ZUGGI_USERS_LIGHT_COLUMNS_ARR,
          ...ZUGGI_USERS_SINGLE_AUTH_EXTRA_COLS,
          'selfie_url',
          'dl_url',
          'pan_url',
          'aadhaar_url'
        ];
        const { data: existingRows, error: lookupError } = await selectExplicitColumnsWithPruning(
          client,
          'zuggi_users',
          preLookupCols,
          (q) => q.in('id', Array.from(idCandidates))
        );
        if (lookupError) {
          console.warn(`[Supabase Pre-Upsert Lookup Warning] table=zuggi_users code=${lookupError.code || 'unknown'} message=${lookupError.message}`);
        }
        for (const row of Array.isArray(existingRows) ? existingRows : []) {
          const merged = mergeUserRowFromSupabase(row);
          if (merged && merged.id) {
            existingByIdMap.set(String(merged.id), merged);
            if (merged.legacyId) {
              existingByIdMap.set(String(merged.legacyId), merged);
            }
          }
        }
      }

      const existingByPhone10Map = new Map<string, Record<string, any>>();
      if (phone10List.size > 0) {
        const phoneLookups = await Promise.all(
          Array.from(phone10List).map(async (p10) => ({
            p10,
            user: await findSupabaseUserByPhone(p10)
          }))
        );
        for (const { p10, user } of phoneLookups) {
          if (user && user.id) {
            existingByPhone10Map.set(p10, user);
            existingByIdMap.set(String(user.id), user);
          }
        }
      }

      const mergedById = new Map<string, Record<string, any>>();
      const mergedIdByPhone10 = new Map<string, string>();

      for (const rec of prepared) {
        const phone10 = extractTenDigits(rec.phone);
        const normalizedPhone = normalizePhoneForStorage(rec.phone);
        const rawRecId = String(rec.id || '').trim();
        const existingByPhone = phone10 ? existingByPhone10Map.get(phone10) : undefined;
        const existingById =
          (rawRecId ? existingByIdMap.get(rawRecId) : undefined) ||
          (rawRecId && !isValidUuid(rawRecId) ? existingByIdMap.get(toDeterministicUuid(rawRecId)) : undefined);

        // If an existing row matches by normalized phone, ALWAYS preserve its original primary key `id`
        const authoritativePrev = existingByPhone || existingById || {};
        const fallbackId =
          rawRecId ||
          (phone10 === SUPER_ADMIN_PHONE_10
            ? 'owner_baruahg39'
            : phone10
            ? `usr_${phone10}`
            : '');
        const resolvedId =
          String(
            existingByPhone?.id ||
              (phone10 ? mergedIdByPhone10.get(phone10) : '') ||
              existingById?.id ||
              fallbackId
          ).trim();
        if (!resolvedId) continue;

        const batchPrev = mergedById.get(resolvedId) || {};
        const prev: Record<string, any> = {
          ...(existingById || {}),
          ...(existingByPhone || {}),
          ...batchPrev
        };

        const next: Record<string, any> = {
          ...prev,
          ...rec,
          id: resolvedId
        };

        // Always normalize phone when a 10-digit phone is present
        if (phone10) {
          next.phone = `+91 ${phone10}`;
        } else if (normalizedPhone !== null) {
          next.phone = normalizedPhone;
        } else if (prev.phone) {
          next.phone = normalizePhoneForStorage(prev.phone) || prev.phone;
        }

        const effectivePhone10 = extractTenDigits(next.phone);
        const isSuperAdminAccount = effectivePhone10 === SUPER_ADMIN_PHONE_10;

        // Preserve original created_at / createdAt timestamp if already persisted
        const preservedCreatedAt =
          prev.created_at || prev.createdAt || next.created_at || next.createdAt || new Date().toISOString();
        next.created_at = preservedCreatedAt;
        next.createdAt = preservedCreatedAt;

        // Preserve server-side passcodeHash and adminPasscodeHash if omitted by client sync
        if (!next.passcodeHash && prev.passcodeHash) {
          next.hasPasscode = true;
          next.passcodeHash = prev.passcodeHash;
          next.passcodeUpdatedAt = next.passcodeUpdatedAt || prev.passcodeUpdatedAt;
        }
        if (!next.adminPasscodeHash && prev.adminPasscodeHash) {
          next.adminPasscodeHash = prev.adminPasscodeHash;
          next.adminPasscodeUpdatedAt = next.adminPasscodeUpdatedAt || prev.adminPasscodeUpdatedAt;
        }
        if (!next.fcmToken && (prev.fcmToken || prev.fcm_token)) {
          next.fcmToken = prev.fcmToken || prev.fcm_token;
        }
        // Preserve existing valid Drive document URLs on lightweight updates when omitted
        if (!next.selfieUrl && !next.selfie_url && prev.selfieUrl) {
          next.selfieUrl = sanitizeExternalDocUrl(prev.selfieUrl) || undefined;
        }
        if (!next.dlUrl && !next.dl_url && prev.dlUrl) {
          next.dlUrl = sanitizeExternalDocUrl(prev.dlUrl) || undefined;
        }
        if (!next.panUrl && !next.pan_url && prev.panUrl) {
          next.panUrl = sanitizeExternalDocUrl(prev.panUrl) || undefined;
        }
        if (!next.aadhaarUrl && !next.aadhaar_url && prev.aadhaarUrl) {
          next.aadhaarUrl = sanitizeExternalDocUrl(prev.aadhaarUrl) || undefined;
        }
        // Preserve server-tracked activity timestamps so stale client syncs never erase or roll them back
        const preservedLastLoginAt = pickLatestIsoTimestamp(
          prev.last_login_at,
          prev.lastLoginAt,
          next.last_login_at,
          next.lastLoginAt
        );
        if (preservedLastLoginAt) {
          next.last_login_at = preservedLastLoginAt;
          next.lastLoginAt = preservedLastLoginAt;
        }
        const preservedLastSeenAt = pickLatestIsoTimestamp(
          prev.last_seen_at,
          prev.lastSeenAt,
          next.last_seen_at,
          next.lastSeenAt
        );
        if (preservedLastSeenAt) {
          next.last_seen_at = preservedLastSeenAt;
          next.lastSeenAt = preservedLastSeenAt;
        }

        if (!isAdmin) {
          // Non-admin clients can never self-assign admin or super_admin role
          if (isAdminRole(next.role) && !isAdminRole(prev.role)) {
            next.role = prev.role || 'shipper';
          }
          // Preserve server-controlled block flags & commission lock flags
          if (typeof prev.isBlocked === 'boolean') {
            next.isBlocked = prev.isBlocked;
            next.blockedReason = prev.blockedReason;
          }
          if (prev.hasUnpaidCommission === true) {
            next.hasUnpaidCommission = true;
            next.pendingCommissionAmount = Number(prev.pendingCommissionAmount || next.pendingCommissionAmount || 0);
          }
          // Strictly enforce backend Admin approval for all partner roles (drivers, owners, fleet partners)
          if (isPartnerRole(next.role)) {
            next.isVerified = prev.isVerified === true;
            const prevKycUpper = normalizeKycStatusUpper(prev.kycStatus ?? prev.kyc_status, prev.isVerified === true);
            next.kycStatus = prevKycUpper;
            next.kyc_status = prevKycUpper.toLowerCase();
            next.kycRejectionReason = prev.kycRejectionReason;
          }
        }

        // Enforce immutable canonical identity for Super Admin phone 9678944132 while preserving its primary key `id`
        if (isSuperAdminAccount) {
          next.id = String(existingByPhone?.id || prev.id || resolvedId);
          next.phone = SUPER_ADMIN_CANONICAL_PHONE;
          next.name = SUPER_ADMIN_CANONICAL_NAME;
          next.role = 'super_admin';
          next.designation = 'Super Admin';
          next.isVerified = true;
          next.isBlocked = false;
          next.is_blocked = false;
        }

        // Normalize kyc_status & kycStatus consistently on every write
        const finalKycUpper = normalizeKycStatusUpper(
          next.kycStatus ?? next.kyc_status,
          next.isVerified === true && !isPartnerRole(next.role) ? undefined : false
        );
        const explicitRawKyc = next.kycStatus ?? next.kyc_status;
        if (explicitRawKyc !== undefined && explicitRawKyc !== null && String(explicitRawKyc).trim() !== '') {
          next.kycStatus = normalizeKycStatusUpper(explicitRawKyc, Boolean(next.isVerified));
          next.kyc_status = normalizeKycStatusLower(explicitRawKyc, Boolean(next.isVerified));
        } else {
          next.kycStatus = finalKycUpper;
          next.kyc_status = finalKycUpper.toLowerCase();
        }

        // Keep original record object's id aligned for callers that inspect it after upsert
        if (authoritativePrev?.id) {
          next.id = String(authoritativePrev.id);
        }

        mergedById.set(next.id, next);
        if (effectivePhone10) {
          mergedIdByPhone10.set(effectivePhone10, next.id);
        }
      }

      prepared = Array.from(mergedById.values());
    }

    // Normalize, validate, and enforce global uniqueness on zuggi_vehicles registration numbers
    if (table === 'zuggi_vehicles') {
      const batchSeenRegs = new Map<string, string>();
      for (const rec of prepared) {
        const normalizedReg = normalizeVehicleNumber(
          rec.registrationNumber || rec.vehicleNumber || rec.registration_number
        );
        if (!normalizedReg) {
          return { ok: false, error: 'INVALID_VEHICLE: Vehicle registration number is required (e.g., AS01DH3748).' };
        }
        if (!isValidVehicleNumber(normalizedReg)) {
          return { ok: false, error: `INVALID_VEHICLE: ${VEHICLE_NUMBER_FORMAT_ERROR}` };
        }
        const recId = String(rec.id || '').trim();
        const batchOwner = batchSeenRegs.get(normalizedReg);
        if (batchOwner && batchOwner !== recId) {
          return {
            ok: false,
            error: `DUPLICATE_VEHICLE: Vehicle ${normalizedReg} is already registered on Zuggi.`
          };
        }
        batchSeenRegs.set(normalizedReg, recId);
        rec.registrationNumber = normalizedReg;
        rec.vehicleNumber = normalizedReg;

        const existingDup = await findDuplicateVehicleByRegNumber(normalizedReg, recId ? [recId] : []);
        if (existingDup) {
          return {
            ok: false,
            error: `DUPLICATE_VEHICLE: Vehicle ${normalizedReg} is already registered on Zuggi.`
          };
        }
      }
    }

    // Preserve existing Drive document URLs and enforce non-admin verification/availability rules on zuggi_vehicles
    if (table === 'zuggi_vehicles') {
      const ids = prepared.map((r) => String(r.id));
      const { data: existingRows } = await selectExplicitColumnsWithPruning(
        client,
        'zuggi_vehicles',
        [...ZUGGI_VEHICLES_LIGHT_COLUMNS_ARR, 'rc_url', 'insurance_url', 'fitness_url'],
        (q) => q.in('id', ids)
      );
      const existingMap = new Map(
        (Array.isArray(existingRows) ? existingRows : [])
          .map((row: any) => mergeVehicleRowFromSupabase(row))
          .filter(Boolean)
          .map((v: any) => [String(v.id), v])
      );

      prepared = prepared.map((rec) => {
        const prev = existingMap.get(String(rec.id));
        const mergedDocs = {
          rcUrl: sanitizeExternalDocUrl(rec.rcUrl || rec.rc_url || prev?.rcUrl) || undefined,
          insuranceUrl: sanitizeExternalDocUrl(rec.insuranceUrl || rec.insurance_url || prev?.insuranceUrl) || undefined,
          fitnessUrl: sanitizeExternalDocUrl(rec.fitnessUrl || rec.fitness_url || prev?.fitnessUrl) || undefined
        };
        if (isAdmin) {
          return { ...rec, ...mergedDocs };
        }
        const authoritativeStatus = prev?.verificationStatus || 'pending';
        const hasAssignedDriver = Boolean(rec.assignedDriverId);
        return {
          ...rec,
          ...mergedDocs,
          verificationStatus: authoritativeStatus,
          isBlocked: typeof prev?.isBlocked === 'boolean' ? prev.isBlocked : Boolean(rec.isBlocked),
          blockedReason: prev?.blockedReason ?? rec.blockedReason,
          isOnline: authoritativeStatus === 'verified' && hasAssignedDriver ? Boolean(rec.isOnline) : false,
          isAvailable: authoritativeStatus === 'verified' && hasAssignedDriver ? rec.isAvailable !== false : false
        };
      });
    }

    // Prevent non-admin clients from self-settling partner commissions or self-overriding geofence on zuggi_bookings
    if (table === 'zuggi_bookings' && !isAdmin) {
      const ids = prepared.map((r) => String(r.id));
      const { data: existingRows } = await client
        .from('zuggi_bookings')
        .select('id, data')
        .in('id', ids);
      const existingMap = new Map(
        (Array.isArray(existingRows) ? existingRows : []).map((row: any) => [String(row.id), row.data || {}])
      );

      prepared = prepared.map((rec) => {
        const prev = existingMap.get(String(rec.id));
        return {
          ...rec,
          partnerCommissionSettled: Boolean(prev?.partnerCommissionSettled),
          commissionSettledAt: prev?.commissionSettledAt,
          geofenceOverridden: Boolean(prev?.geofenceOverridden),
          geofenceOverrideReason: prev?.geofenceOverrideReason
        };
      });
    }

    const isMissingColumnErr = (err: any) => err && (err.code === '42703' || err.code === 'PGRST204');
    const isUuidSyntaxErr = (err: any) =>
      Boolean(err && (err.code === '22P02' || /invalid input syntax for type uuid/i.test(String(err.message || ''))));

    const UUID_FK_COLUMNS = new Set([
      'id',
      'owner_id',
      'customer_id',
      'load_id',
      'transporter_id',
      'driver_id',
      'vehicle_id',
      'user_id',
      'assigned_driver_id',
      'assigned_vehicle_id'
    ]);

    const coerceRowUuids = (row: Record<string, any>): Record<string, any> => {
      const next: Record<string, any> = { ...row };
      for (const col of UUID_FK_COLUMNS) {
        if (typeof next[col] === 'string' && next[col].trim() && !isValidUuid(next[col])) {
          next[col] = toDeterministicUuid(next[col]);
        }
      }
      if (next.data && typeof next.data === 'object') {
        next.data = {
          ...next.data,
          ...(next.id && next.data.id !== next.id ? { legacyId: next.data.id, id: next.id } : {})
        };
      }
      return next;
    };

    const upsertOpts = options?.ignoreDuplicates
      ? { onConflict: 'id', ignoreDuplicates: true }
      : { onConflict: 'id' };

    const isPhoneUniqueViolation = (err: any) =>
      Boolean(
        err &&
          err.code === '23505' &&
          /zuggi_users_phone_key|unique constraint.*phone/i.test(`${err.message || ''} ${err.details || ''}`)
      );

    const resolvePhoneConflictAndUpdate = async (recordsToRecover: any[]) => {
      for (const rec of recordsToRecover) {
        const phone10 = extractTenDigits(rec.phone);
        const normalizedPhone = normalizePhoneForStorage(rec.phone);
        let existingRow: Record<string, any> | null = null;

        if (normalizedPhone) {
          const conflictCols = [
            ...ZUGGI_USERS_LIGHT_COLUMNS_ARR,
            ...ZUGGI_USERS_SINGLE_AUTH_EXTRA_COLS,
            'selfie_url',
            'dl_url',
            'pan_url',
            'aadhaar_url'
          ];
          const { data: exactRows } = await selectExplicitColumnsWithPruning(
            client,
            'zuggi_users',
            conflictCols,
            (q) => q.eq('phone', normalizedPhone).limit(1)
          );
          if (Array.isArray(exactRows) && exactRows.length > 0) {
            existingRow = mergeUserRowFromSupabase(exactRows[0]);
          }
        }
        if (!existingRow && phone10) {
          existingRow = await findSupabaseUserByPhone(phone10);
        }

        if (existingRow?.id) {
          const isSuperAdminAccount = phone10 === SUPER_ADMIN_PHONE_10;
          const mergedRec: Record<string, any> = {
            ...existingRow,
            ...rec,
            id: String(existingRow.id),
            phone: isSuperAdminAccount
              ? SUPER_ADMIN_CANONICAL_PHONE
              : normalizedPhone || existingRow.phone || rec.phone,
            ...(isSuperAdminAccount
              ? {
                  name: SUPER_ADMIN_CANONICAL_NAME,
                  role: 'super_admin',
                  designation: 'Super Admin',
                  isVerified: true,
                  isBlocked: false,
                  is_blocked: false
                }
              : {}),
            created_at: existingRow.created_at || existingRow.createdAt || rec.created_at || rec.createdAt,
            createdAt: existingRow.createdAt || existingRow.created_at || rec.createdAt || rec.created_at
          };
          if (!mergedRec.passcodeHash && existingRow.passcodeHash) {
            mergedRec.passcodeHash = existingRow.passcodeHash;
            mergedRec.hasPasscode = true;
          }
          if (!mergedRec.adminPasscodeHash && existingRow.adminPasscodeHash) {
            mergedRec.adminPasscodeHash = existingRow.adminPasscodeHash;
          }
          const conflictLastLogin = pickLatestIsoTimestamp(
            existingRow.last_login_at,
            existingRow.lastLoginAt,
            rec.last_login_at,
            rec.lastLoginAt
          );
          if (conflictLastLogin) {
            mergedRec.last_login_at = conflictLastLogin;
            mergedRec.lastLoginAt = conflictLastLogin;
          }
          const conflictLastSeen = pickLatestIsoTimestamp(
            existingRow.last_seen_at,
            existingRow.lastSeenAt,
            rec.last_seen_at,
            rec.lastSeenAt
          );
          if (conflictLastSeen) {
            mergedRec.last_seen_at = conflictLastSeen;
            mergedRec.lastSeenAt = conflictLastSeen;
          }

          if (options?.ignoreDuplicates) {
            continue;
          }

          const fullRow = buildRowForTable('zuggi_users', mergedRec);
          const { id: targetId, ...updateFields } = fullRow;
          let updRes = await client.from('zuggi_users').update(updateFields).eq('id', targetId);
          if (isMissingColumnErr(updRes.error)) {
            const minRow = buildMinimalRowForTable('zuggi_users', mergedRec);
            const { id: minTargetId, ...minUpdateFields } = minRow;
            updRes = await client.from('zuggi_users').update(minUpdateFields).eq('id', minTargetId);
          }
          if (isMissingColumnErr(updRes.error)) {
            const nowIso = new Date().toISOString();
            updRes = await client
              .from('zuggi_users')
              .update({ data: normalizeUserJsonbData(mergedRec, nowIso), updated_at: nowIso })
              .eq('id', targetId);
          }
          if (updRes.error) return updRes.error;
        } else {
          const phoneUpsertOpts = options?.ignoreDuplicates
            ? { onConflict: 'phone', ignoreDuplicates: true }
            : { onConflict: 'phone' };
          const row = buildRowForTable('zuggi_users', rec);
          let fallbackRes = await client.from('zuggi_users').upsert([row], phoneUpsertOpts);
          if (isUuidSyntaxErr(fallbackRes.error)) {
            fallbackRes = await client.from('zuggi_users').upsert([coerceRowUuids(row)], phoneUpsertOpts);
          }
          if (isMissingColumnErr(fallbackRes.error)) {
            const minRow = buildMinimalRowForTable('zuggi_users', rec);
            fallbackRes = await client.from('zuggi_users').upsert([minRow], phoneUpsertOpts);
          }
          if (fallbackRes.error) return fallbackRes.error;
        }
      }
      return null;
    };

    const executeUpsertWithFallbacks = async (recordsToWrite: any[]) => {
      const rows = recordsToWrite.map((r) => buildRowForTable(table, r));
      let res = await client.from(table).upsert(rows, upsertOpts);

      // If live table uses UUID primary/foreign keys and a legacy string ID was supplied, coerce to deterministic valid UUIDs and retry
      if (isUuidSyntaxErr(res.error)) {
        console.warn(`[Supabase Upsert UUID Coercion] table=${table} code=${res.error?.code} message=${res.error?.message}`);
        const coercedRows = rows.map(coerceRowUuids);
        res = await client.from(table).upsert(coercedRows, upsertOpts);
      }

      // Recover cleanly from zuggi_users_phone_key unique constraint violations (e.g., concurrent insert or format variant)
      if (table === 'zuggi_users' && isPhoneUniqueViolation(res.error)) {
        console.warn(`[Supabase Upsert Phone-Conflict Recovery] table=zuggi_users code=${res.error?.code} message=${res.error?.message}`);
        return await resolvePhoneConflictAndUpdate(recordsToWrite);
      }

      // Graceful fallback 1: minimal structured columns + data JSONB
      if (isMissingColumnErr(res.error)) {
        console.warn(`[Supabase Upsert Fallback 1] table=${table} code=${res.error?.code} message=${res.error?.message}`);
        let minimalRows = recordsToWrite.map((r) => buildMinimalRowForTable(table, r));
        res = await client.from(table).upsert(minimalRows, upsertOpts);
        if (isUuidSyntaxErr(res.error)) {
          minimalRows = minimalRows.map(coerceRowUuids);
          res = await client.from(table).upsert(minimalRows, upsertOpts);
        }
        if (table === 'zuggi_users' && isPhoneUniqueViolation(res.error)) {
          return await resolvePhoneConflictAndUpdate(recordsToWrite);
        }
      }

      // Graceful fallback 2: bare id + data JSONB + updated_at
      if (isMissingColumnErr(res.error)) {
        console.warn(`[Supabase Upsert Fallback 2] table=${table} code=${res.error?.code} message=${res.error?.message}`);
        const nowIso = new Date().toISOString();
        let bareRows = recordsToWrite.map((r) => ({
          id: String(r.id),
          data: table === 'zuggi_users' ? normalizeUserJsonbData(r, nowIso) : stripBase64FromRecord(r),
          updated_at: nowIso
        }));
        res = await client.from(table).upsert(bareRows, upsertOpts);
        if (isUuidSyntaxErr(res.error)) {
          bareRows = bareRows.map(coerceRowUuids) as any;
          res = await client.from(table).upsert(bareRows, upsertOpts);
        }
      }

      // Graceful fallback 3: bare id + data JSONB only
      if (isMissingColumnErr(res.error)) {
        console.warn(`[Supabase Upsert Fallback 3] table=${table} code=${res.error?.code} message=${res.error?.message}`);
        const nowIso = new Date().toISOString();
        let ultraBareRows = recordsToWrite.map((r) => ({
          id: String(r.id),
          data: table === 'zuggi_users' ? normalizeUserJsonbData(r, nowIso) : stripBase64FromRecord(r)
        }));
        res = await client.from(table).upsert(ultraBareRows, upsertOpts);
        if (isUuidSyntaxErr(res.error)) {
          ultraBareRows = ultraBareRows.map(coerceRowUuids) as any;
          res = await client.from(table).upsert(ultraBareRows, upsertOpts);
        }
      }

      return res.error;
    };

    const error = await executeUpsertWithFallbacks(prepared);

    if (error) {
      const detailedError = `${error.code ? `[${error.code}] ` : ''}${error.message}${error.hint ? ` (${error.hint})` : ''}`;
      console.error(`[Supabase Upsert Error] table=${table} count=${prepared.length} ids=${prepared.map((r) => r.id).join(',')} error=${detailedError}`, {
        details: error.details || null,
        hint: error.hint || null
      });
      return { ok: false, error: detailedError };
    }
    invalidateBootstrapTableCache(table);
    return { ok: true };
  } catch (err: any) {
    console.error(`[Supabase Upsert Exception] table=${table} message=${err?.message || 'Supabase upsert failed'}`);
    return { ok: false, error: err?.message || 'Supabase upsert failed' };
  }
}

export async function findSupabaseUserById(userId: string): Promise<any | null> {
  const client = getSupabaseClient();
  if (!client || !userId) return null;
  try {
    const singleUserCols = [...ZUGGI_USERS_LIGHT_COLUMNS_ARR, ...ZUGGI_USERS_SINGLE_AUTH_EXTRA_COLS];
    let { data, error } = await selectExplicitColumnsWithPruning(client, 'zuggi_users', singleUserCols, (q) =>
      q.eq('id', userId).limit(1)
    );
    if ((error || !Array.isArray(data) || data.length === 0) && !isValidUuid(userId)) {
      const retry = await selectExplicitColumnsWithPruning(client, 'zuggi_users', singleUserCols, (q) =>
        q.eq('id', toDeterministicUuid(userId)).limit(1)
      );
      data = retry.data;
      error = retry.error;
    }
    if (error || !Array.isArray(data) || data.length === 0) return null;
    return mergeUserRowFromSupabase(data[0]);
  } catch {
    return null;
  }
}

export async function findSupabaseVehicleById(vehicleId: string): Promise<any | null> {
  const client = getSupabaseClient();
  if (!client || !vehicleId) return null;
  try {
    let { data, error } = await selectExplicitColumnsWithPruning(
      client,
      'zuggi_vehicles',
      ZUGGI_VEHICLES_LIGHT_COLUMNS_ARR,
      (q) => q.eq('id', vehicleId).limit(1)
    );
    if ((error || !Array.isArray(data) || data.length === 0) && !isValidUuid(vehicleId)) {
      const retry = await selectExplicitColumnsWithPruning(
        client,
        'zuggi_vehicles',
        ZUGGI_VEHICLES_LIGHT_COLUMNS_ARR,
        (q) => q.eq('id', toDeterministicUuid(vehicleId)).limit(1)
      );
      data = retry.data;
      error = retry.error;
    }
    if (error || !Array.isArray(data) || data.length === 0) return null;
    return mergeVehicleRowFromSupabase(data[0]);
  } catch {
    return null;
  }
}

export async function findSupabaseVehiclesByOwner(ownerId: string): Promise<any[]> {
  const client = getSupabaseClient();
  if (!client || !ownerId) return [];
  try {
    let { data, error } = await selectExplicitColumnsWithPruning(
      client,
      'zuggi_vehicles',
      ZUGGI_VEHICLES_LIGHT_COLUMNS_ARR,
      (q) => q.eq('owner_id', ownerId).limit(50)
    );
    if ((error || !Array.isArray(data) || data.length === 0) && !isValidUuid(ownerId)) {
      const retry = await selectExplicitColumnsWithPruning(
        client,
        'zuggi_vehicles',
        ZUGGI_VEHICLES_LIGHT_COLUMNS_ARR,
        (q) => q.eq('owner_id', toDeterministicUuid(ownerId)).limit(50)
      );
      data = retry.data;
      error = retry.error;
    }
    if (error || !Array.isArray(data)) return [];
    return data.map((r: any) => mergeVehicleRowFromSupabase(r)).filter(Boolean);
  } catch {
    return [];
  }
}

export async function findSupabaseUserByPhone(cleanTenDigits: string): Promise<any | null> {
  const client = getSupabaseClient();
  if (!client || !cleanTenDigits || !/^\d{10}$/.test(cleanTenDigits)) return null;
  try {
    const spacedPattern = `%${cleanTenDigits.slice(0, 5)}%${cleanTenDigits.slice(5)}%`;
    const deterministicId = `usr_${cleanTenDigits}`;
    const deterministicUuid = toDeterministicUuid(deterministicId);
    const candidates: Array<Record<string, any>> = [];
    const singleUserCols = [...ZUGGI_USERS_LIGHT_COLUMNS_ARR, ...ZUGGI_USERS_SINGLE_AUTH_EXTRA_COLS];

    // 1. Primary lookup: explicit lightweight + scalar auth columns (NEVER SELECT * or full data JSONB)
    const { data: phoneRows, error: phoneErr } = await selectExplicitColumnsWithPruning(
      client,
      'zuggi_users',
      singleUserCols,
      (q) => q.or(`id.eq.${deterministicUuid},phone.ilike.%${cleanTenDigits}%,phone.ilike.${spacedPattern}`).limit(10)
    );

    if (!phoneErr && Array.isArray(phoneRows)) {
      for (const row of phoneRows) {
        const merged = mergeUserRowFromSupabase(row);
        if (
          merged &&
          (merged.id === deterministicUuid ||
            merged.id === deterministicId ||
            extractTenDigits(merged.phone) === cleanTenDigits)
        ) {
          candidates.push(merged);
        }
      }
    } else if (phoneErr) {
      const { data: uuidRows } = await selectExplicitColumnsWithPruning(client, 'zuggi_users', singleUserCols, (q) =>
        q.eq('id', deterministicUuid).limit(1)
      );
      if (Array.isArray(uuidRows)) {
        for (const row of uuidRows) {
          const merged = mergeUserRowFromSupabase(row);
          if (merged) candidates.push(merged);
        }
      }
      if (candidates.length === 0) {
        const { data: idRows } = await selectExplicitColumnsWithPruning(client, 'zuggi_users', singleUserCols, (q) =>
          q.eq('id', deterministicId).limit(1)
        );
        if (Array.isArray(idRows)) {
          for (const row of idRows) {
            const merged = mergeUserRowFromSupabase(row);
            if (merged) candidates.push(merged);
          }
        }
      }
    }

    // 2. Fallback scan using ONLY lightweight scalar columns (NEVER SELECT * or Base64 columns)
    if (candidates.length === 0) {
      const { data: recentRows } = await selectExplicitColumnsWithPruning(
        client,
        'zuggi_users',
        ZUGGI_USERS_LIGHT_COLUMNS_ARR,
        (q) => q.limit(300)
      );
      if (Array.isArray(recentRows)) {
        for (const row of recentRows) {
          const merged = mergeUserRowFromSupabase(row);
          if (
            merged &&
            (merged.id === deterministicId ||
              merged.id === deterministicUuid ||
              extractTenDigits(merged.phone) === cleanTenDigits)
          ) {
            // Hydrate single matching user's scalar auth columns
            const fullSingle = await findSupabaseUserById(merged.id);
            candidates.push(fullSingle || merged);
          }
        }
      }
    }

    if (candidates.length === 0) return null;
    if (cleanTenDigits === SUPER_ADMIN_PHONE_10) {
      const superAdminRow = candidates.find((u) => String(u.role || '').trim().toLowerCase() === 'super_admin');
      if (superAdminRow) return superAdminRow;
      const adminRow = candidates.find((u) => isAdminRole(u.role));
      if (adminRow) return adminRow;
    }
    const normalizedTarget = `+91 ${cleanTenDigits}`;
    const exactNormalized = candidates.find((u) => String(u.phone || '').trim() === normalizedTarget);
    if (exactNormalized) return exactNormalized;
    const withPasscode = candidates.find((u) => Boolean(u.passcodeHash));
    if (withPasscode) return withPasscode;
    const withName = candidates.find((u) => typeof u.name === 'string' && u.name.trim().length > 0);
    return withName || candidates[0];
  } catch (err: any) {
    console.error(`[Supabase User Lookup Error] phone_suffix=${cleanTenDigits.slice(-4)} message=${err?.message || 'lookup_failed'}`);
    return null;
  }
}

export async function findSupabaseBookingById(bookingId: string): Promise<any | null> {
  const client = getSupabaseClient();
  const safeId = String(bookingId || '').trim();
  if (!client || !safeId || !/^[a-zA-Z0-9_-]{1,80}$/.test(safeId)) return null;
  try {
    let { data, error } = await client
      .from('zuggi_bookings')
      .select('data')
      .eq('id', safeId)
      .limit(1);
    if ((error || !Array.isArray(data) || data.length === 0) && !isValidUuid(safeId)) {
      const retry = await client
        .from('zuggi_bookings')
        .select('data')
        .eq('id', toDeterministicUuid(safeId))
        .limit(1);
      data = retry.data;
      error = retry.error;
    }
    if (error || !Array.isArray(data) || data.length === 0) return null;
    return data[0]?.data || null;
  } catch {
    return null;
  }
}

export async function listSupabaseLoads(limit = 300): Promise<Array<{ data: any; updated_at?: string }>> {
  const client = getSupabaseClient();
  if (!client) return [];
  try {
    const { data, error } = await client
      .from('zuggi_loads')
      .select('data, updated_at')
      .order('updated_at', { ascending: false })
      .limit(limit);
    if (error || !Array.isArray(data)) return [];
    return data.filter((row: any) => row && row.data && row.data.id);
  } catch {
    return [];
  }
}

export async function findSupabaseLoadById(loadId: string): Promise<{ data: any; updated_at?: string } | null> {
  const client = getSupabaseClient();
  if (!client || !loadId) return null;
  try {
    let { data, error } = await client
      .from('zuggi_loads')
      .select('data, updated_at')
      .eq('id', loadId)
      .limit(1);
    if ((error || !Array.isArray(data) || data.length === 0) && !isValidUuid(loadId)) {
      const retry = await client
        .from('zuggi_loads')
        .select('data, updated_at')
        .eq('id', toDeterministicUuid(loadId))
        .limit(1);
      data = retry.data;
      error = retry.error;
    }
    if (error || !Array.isArray(data) || data.length === 0 || !data[0]?.data) return null;
    return data[0];
  } catch {
    return null;
  }
}

export async function listSupabaseTableData(table: SupabaseSyncTable, limit = 500): Promise<any[]> {
  const client = getSupabaseClient();
  if (!client) return [];
  try {
    if (table === 'zuggi_users') {
      const { data, error } = await selectExplicitColumnsWithPruning(
        client,
        'zuggi_users',
        ZUGGI_USERS_LIGHT_COLUMNS_ARR,
        (q) => q.order('updated_at', { ascending: false }).limit(limit)
      );
      if (error || !Array.isArray(data)) return [];
      return data
        .map((row: any) => mergeUserRowFromSupabase(row))
        .filter((item: any) => item && typeof item === 'object' && item.id);
    }
    if (table === 'zuggi_vehicles') {
      const { data, error } = await selectExplicitColumnsWithPruning(
        client,
        'zuggi_vehicles',
        ZUGGI_VEHICLES_LIGHT_COLUMNS_ARR,
        (q) => q.order('updated_at', { ascending: false }).limit(limit)
      );
      if (error || !Array.isArray(data)) return [];
      return data
        .map((row: any) => mergeVehicleRowFromSupabase(row))
        .filter((item: any) => item && typeof item === 'object' && item.id);
    }
    const { data, error } = await client
      .from(table)
      .select('data, updated_at')
      .order('updated_at', { ascending: false })
      .limit(limit);
    if (error || !Array.isArray(data)) return [];
    return data
      .map((row: any) => row?.data)
      .filter((item: any) => item && typeof item === 'object' && item.id);
  } catch {
    return [];
  }
}

export async function persistTripToSupabase(trip: {
  id: string;
  load_id: string;
  assigned_vehicle_id: string;
  assigned_driver_id: string;
  status: string;
  tracking_token: string;
  latest_ping?: { lat: number; lng: number };
  geofence_overridden?: boolean;
  geofence_override_reason?: string;
  [key: string]: any;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    const errMsg = 'Supabase client is not configured (check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY/SUPABASE_ANON_KEY).';
    console.error('[Supabase Trip Persist Error]', errMsg);
    return { ok: false, error: errMsg };
  }
  try {
    const nowIso = new Date().toISOString();
    const tripId = String(trip.id || generateEntityUuid());
    const tripData = { ...trip, id: tripId, updated_at: nowIso };
    const payload: Record<string, any> = {
      id: tripId,
      load_id: trip.load_id || '',
      assigned_vehicle_id: trip.assigned_vehicle_id || '',
      assigned_driver_id: trip.assigned_driver_id || '',
      status: trip.status || 'ASSIGNED',
      tracking_token: trip.tracking_token || '',
      latest_lat: trip.latest_ping?.lat ?? null,
      latest_lng: trip.latest_ping?.lng ?? null,
      geofence_overridden: Boolean(trip.geofence_overridden),
      geofence_override_reason: trip.geofence_override_reason || null,
      data: tripData,
      updated_at: nowIso
    };
    const isMissingCol = (e: any) => e && (e.code === '42703' || e.code === 'PGRST204');
    const isUuidErr = (e: any) => e && (e.code === '22P02' || /invalid input syntax for type uuid/i.test(String(e.message || '')));

    let { error } = await client.from('zuggi_trips').upsert(payload, { onConflict: 'id' });
    if (isUuidErr(error)) {
      payload.id = toDeterministicUuid(payload.id);
      if (payload.load_id) payload.load_id = toDeterministicUuid(payload.load_id);
      if (payload.assigned_vehicle_id) payload.assigned_vehicle_id = toDeterministicUuid(payload.assigned_vehicle_id);
      if (payload.assigned_driver_id) payload.assigned_driver_id = toDeterministicUuid(payload.assigned_driver_id);
      payload.data = { ...tripData, legacyId: tripId, id: payload.id };
      const retryUuid = await client.from('zuggi_trips').upsert(payload, { onConflict: 'id' });
      error = retryUuid.error;
    }
    if (isMissingCol(error)) {
      delete payload.geofence_overridden;
      delete payload.geofence_override_reason;
      const retry1 = await client.from('zuggi_trips').upsert(payload, { onConflict: 'id' });
      error = retry1.error;
    }
    if (isMissingCol(error)) {
      const retry2 = await client.from('zuggi_trips').upsert({ id: payload.id, data: payload.data }, { onConflict: 'id' });
      error = retry2.error;
    }
    if (error) {
      const msg = `${error.code ? `[${error.code}] ` : ''}${error.message}`;
      console.error(`[Supabase Trip Persist Error] tripId=${tripId} error=${msg}`);
      return { ok: false, id: payload.id, error: msg };
    }
    return { ok: true, id: payload.id };
  } catch (err: any) {
    const msg = err?.message || 'Trip persist failed';
    console.error(`[Supabase Trip Persist Exception] tripId=${trip?.id} error=${msg}`);
    return { ok: false, error: msg };
  }
}

export async function persistLocationPingsToSupabase(
  tripId: string,
  pings: Array<{
    lat: number;
    lng: number;
    speed: number;
    heading: number;
    battery_level: number;
    is_buffered?: boolean;
    recorded_at: string;
  }>
): Promise<void> {
  const client = getSupabaseClient();
  if (!client || pings.length === 0) return;
  try {
    const rows = pings.map((p) => ({
      trip_id: tripId,
      lat: p.lat,
      lng: p.lng,
      speed: p.speed,
      heading: p.heading,
      battery_level: p.battery_level,
      is_buffered: Boolean(p.is_buffered),
      recorded_at: p.recorded_at
    }));
    await client.from('zuggi_location_pings').insert(rows);
  } catch {
    // Non-blocking fallback
  }
}

export async function loadTripFromSupabase(tripIdOrLoadId: string): Promise<any | null> {
  const client = getSupabaseClient();
  const safeId = String(tripIdOrLoadId || '').trim();
  if (!client || !safeId || !/^[a-zA-Z0-9_-]{1,80}$/.test(safeId)) return null;
  try {
    // Parameterized equality lookups (avoids PostgREST .or() string interpolation)
    let { data: tripRows, error } = await client
      .from('zuggi_trips')
      .select('data')
      .eq('id', safeId)
      .limit(1);

    if (!error && (!tripRows || tripRows.length === 0)) {
      const byLoadRes = await client
        .from('zuggi_trips')
        .select('data')
        .eq('load_id', safeId)
        .limit(1);
      tripRows = byLoadRes.data;
      error = byLoadRes.error;
    }

    if (error || !tripRows || tripRows.length === 0 || !tripRows[0]?.data) {
      return null;
    }

    const trip = tripRows[0].data;
    const { data: pingRows } = await client
      .from('zuggi_location_pings')
      .select('trip_id, lat, lng, speed, heading, battery_level, is_buffered, recorded_at')
      .eq('trip_id', trip.id)
      .order('recorded_at', { ascending: true })
      .limit(100);

    if (Array.isArray(pingRows) && pingRows.length > 0) {
      trip.history = pingRows;
      trip.latest_ping = pingRows[pingRows.length - 1];
    }
    return trip;
  } catch {
    return null;
  }
}

export const supabaseRouter = express.Router();

supabaseRouter.get('/status', async (_req, res) => {
  const configured = isSupabaseConfigured();
  const client = getSupabaseClient();
  if (!configured || !client) {
    return res.json({ success: true, configured: false, connected: false, tablesReady: false });
  }

  try {
    const { error } = await client.from('zuggi_loads').select('id').limit(1);
    if (error) {
      console.warn('[Supabase Status Notice] Schema check failed:', error.code || 'schema_not_ready');
      return res.json({
        success: true,
        configured: true,
        connected: true,
        tablesReady: false,
        message: 'Database tables are not initialized yet.'
      });
    }
    return res.json({ success: true, configured: true, connected: true, tablesReady: true });
  } catch {
    console.warn('[Supabase Status Notice] Database connection check failed.');
    return res.json({
      success: true,
      configured: true,
      connected: false,
      tablesReady: false,
      message: 'Database connection unavailable.'
    });
  }
});

const BOOTSTRAP_CACHE_TTL_MS = 10 * 1000;
const bootstrapTableCache = new Map<SupabaseSyncTable, { rows: any[]; fetchedAt: number }>();
const bootstrapInFlight = new Map<SupabaseSyncTable, Promise<{ rows: any[]; schemaMissing: boolean; transientError: boolean }>>();

function invalidateBootstrapTableCache(table?: SupabaseSyncTable): void {
  if (table) {
    bootstrapTableCache.delete(table);
  } else {
    bootstrapTableCache.clear();
  }
}

function isMissingSchemaError(err: any): boolean {
  const code = String(err?.code || '').toUpperCase();
  return code === '42P01' || code === 'PGRST205' || code === '42703';
}

async function fetchBootstrapTableRows(
  client: SupabaseClient,
  table: SupabaseSyncTable,
  orderByUpdatedAt = false
): Promise<{ rows: any[]; schemaMissing: boolean; transientError: boolean }> {
  const cached = bootstrapTableCache.get(table);
  if (cached && Date.now() - cached.fetchedAt < BOOTSTRAP_CACHE_TTL_MS) {
    return { rows: cached.rows, schemaMissing: false, transientError: false };
  }

  const existingFlight = bootstrapInFlight.get(table);
  if (existingFlight) {
    return existingFlight;
  }

  const runFetch = (async () => {
    const executeQuery = async () => {
      if (table === 'zuggi_users') {
        return selectExplicitColumnsWithPruning(client, 'zuggi_users', ZUGGI_USERS_LIGHT_COLUMNS_ARR, (q) =>
          orderByUpdatedAt ? q.order('updated_at', { ascending: false }).limit(500) : q.limit(500)
        );
      }
      if (table === 'zuggi_vehicles') {
        return selectExplicitColumnsWithPruning(client, 'zuggi_vehicles', ZUGGI_VEHICLES_LIGHT_COLUMNS_ARR, (q) =>
          orderByUpdatedAt ? q.order('updated_at', { ascending: false }).limit(500) : q.limit(500)
        );
      }
      const q = client.from(table).select('data');
      return orderByUpdatedAt ? q.order('updated_at', { ascending: false }).limit(500) : q.limit(500);
    };

    try {
      const timeoutSentinel = { data: null as any, error: { code: 'TIMEOUT', message: 'Query timed out after 5s' } };
      let res = await withQueryTimeout(executeQuery(), 5000, timeoutSentinel);
      if (res.error && res.error.code !== 'TIMEOUT' && !isMissingSchemaError(res.error)) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        res = await withQueryTimeout(executeQuery(), 3000, timeoutSentinel);
      }

      if (res.error) {
        if (isMissingSchemaError(res.error)) {
          return { rows: [], schemaMissing: true, transientError: false };
        }
        return {
          rows: cached?.rows || [],
          schemaMissing: false,
          transientError: true
        };
      }

      const cleaned = (res.data || [])
        .map((r: any) =>
          table === 'zuggi_users'
            ? mergeUserRowFromSupabase(r)
            : table === 'zuggi_vehicles'
            ? mergeVehicleRowFromSupabase(r)
            : r?.data
        )
        .filter((r: any) => r && !isLegacyBotRecord(r));
      bootstrapTableCache.set(table, { rows: cleaned, fetchedAt: Date.now() });
      return { rows: cleaned, schemaMissing: false, transientError: false };
    } catch {
      return {
        rows: cached?.rows || [],
        schemaMissing: false,
        transientError: true
      };
    } finally {
      bootstrapInFlight.delete(table);
    }
  })();

  bootstrapInFlight.set(table, runFetch);
  return runFetch;
}

supabaseRouter.get('/bootstrap', async (req, res) => {
  const client = getSupabaseClient();
  if (!client) {
    return res.json({ success: true, configured: false, tablesReady: false, data: null });
  }

  const isAdmin = verifyAdminTokenFromReq(req);
  const callerSession = !isAdmin ? verifyUserTokenFromReq(req) : null;
  const callerId = callerSession?.userId || '';
  const callerPhone10 = callerSession?.phone10 || '';
  const needsPrivateTables = isAdmin || Boolean(callerSession);

  try {
    const emptyTableResult = Promise.resolve({ rows: [] as any[], schemaMissing: false, transientError: false });
    const [usersRes, vehRes, loadsRes, quotesRes, bookingsRes, ticketsRes] = await Promise.all([
      needsPrivateTables ? fetchBootstrapTableRows(client, 'zuggi_users', false) : emptyTableResult,
      fetchBootstrapTableRows(client, 'zuggi_vehicles', false),
      fetchBootstrapTableRows(client, 'zuggi_loads', true),
      needsPrivateTables ? fetchBootstrapTableRows(client, 'zuggi_bids', false) : emptyTableResult,
      needsPrivateTables ? fetchBootstrapTableRows(client, 'zuggi_bookings', true) : emptyTableResult,
      needsPrivateTables ? fetchBootstrapTableRows(client, 'zuggi_support_tickets', false) : emptyTableResult
    ]);

    const coreResults = [vehRes, loadsRes];
    if (coreResults.every((r) => r.schemaMissing)) {
      return res.json({
        success: true,
        configured: true,
        tablesReady: false,
        message: 'Database tables are not ready yet.',
        data: null
      });
    }

    const rawUsers = usersRes.rows;
    const rawVehicles = vehRes.rows;
    const rawLoads = loadsRes.rows;
    const rawQuotes = quotesRes.rows;
    const rawBookings = bookingsRes.rows;
    const rawTickets = ticketsRes.rows;

    const isSelfUser = (u: any) =>
      Boolean(
        callerSession &&
          ((callerId && u.id === callerId) ||
            (callerPhone10 && extractTenDigits(u.phone) === callerPhone10))
      );

    // Field-level & ownership-level filtering:
    // - Admin gets full filtered view (no password hashes, masked bank account numbers)
    // - Signed-in user gets ONLY their own profile + non-PII public display stubs + their own bookings/tickets/quotes
    // - Unauthenticated visitor gets ONLY public marketplace loads/vehicles with personal contact fields stripped
    const filteredUsers = isAdmin
      ? rawUsers.map(filterAdminUserFields)
      : callerSession
      ? rawUsers.map((u: any) => (isSelfUser(u) ? filterSelfUserFields(u) : filterPublicPeerUserFields(u)))
      : [];

    const filteredVehicles = rawVehicles.map((v: any) =>
      filterVehicleForViewer(v, isAdmin || Boolean(callerId && (v.ownerId === callerId || v.assignedDriverId === callerId)))
    );

    const callerLoadIds = new Set(
      rawLoads.filter((l: any) => callerId && l.customerId === callerId).map((l: any) => l.id)
    );

    const filteredBookings = isAdmin
      ? rawBookings
      : callerSession
      ? rawBookings.filter(
          (b: any) => b.customerId === callerId || b.transporterId === callerId || b.driverId === callerId
        )
      : [];

    const callerBookingLoadIds = new Set(filteredBookings.map((b: any) => b.loadId));

    const filteredLoads = rawLoads.map((l: any) =>
      filterLoadForViewer(l, isAdmin || callerLoadIds.has(l.id) || callerBookingLoadIds.has(l.id))
    );

    const filteredQuotations = isAdmin
      ? rawQuotes
      : callerSession
      ? rawQuotes.filter(
          (q: any) =>
            q.transporterId === callerId ||
            q.driverId === callerId ||
            callerLoadIds.has(q.loadId)
        )
      : [];

    const filteredTickets = isAdmin
      ? rawTickets
      : callerSession
      ? rawTickets.filter((t: any) => t.userId === callerId)
      : [];

    return res.json({
      success: true,
      configured: true,
      tablesReady: true,
      data: {
        users: filteredUsers,
        vehicles: filteredVehicles,
        loads: filteredLoads,
        quotations: filteredQuotations,
        bookings: filteredBookings,
        tickets: filteredTickets
      }
    });
  } catch {
    console.warn('[Supabase Bootstrap Notice] Unexpected bootstrap failure.');
    return res.json({
      success: false,
      configured: true,
      tablesReady: false,
      message: 'Database bootstrap query failed.'
    });
  }
});

supabaseRouter.post('/sync', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({
      success: false,
      message: 'Cross-site request blocked.'
    });
  }

  const isAdmin = verifyAdminTokenFromReq(req);
  const callerSession = !isAdmin ? verifyUserTokenFromReq(req) : null;

  const { table: rawTable, record, records } = req.body || {};
  const table = rawTable as SupabaseSyncTable;
  if (!table || !ALLOWED_SYNC_TABLES.has(table)) {
    return res.status(400).json({ success: false, ok: false, message: 'Invalid or unsupported table name.' });
  }

  const isPublicCreateTable = table === 'zuggi_users' || table === 'zuggi_loads';
  if (!isAdmin && !callerSession && !isPublicCreateTable) {
    return res.status(401).json({
      success: false,
      ok: false,
      message: 'Authentication required to sync records.'
    });
  }

  const list = Array.isArray(records) ? records : record ? [record] : [];
  if (list.length === 0) {
    return res.status(400).json({ success: false, ok: false, message: 'At least one record is required.' });
  }
  if (list.length > 200) {
    return res.status(400).json({ success: false, ok: false, message: 'Batch size exceeds maximum limit of 200 records.' });
  }

  // Server-side validation for any embedded file uploads (blocks SVG/HTML XSS & oversized payloads)
  const uploadCheck = validateSafeUploadDataUris(list);
  if (!uploadCheck.ok) {
    return res.status(400).json({
      success: false,
      ok: false,
      message: uploadCheck.reason || 'Invalid file upload content.'
    });
  }

  // Unauthenticated callers may ONLY create brand-new records in zuggi_users or zuggi_loads.
  // Any attempt to overwrite an existing user (by id or phone) or existing load (by id) requires authentication.
  if (!isAdmin && !callerSession) {
    if (list.length > 10) {
      return res.status(400).json({
        success: false,
        ok: false,
        message: 'Batch size exceeds unauthenticated creation limit.'
      });
    }

    for (const item of list) {
      if (!item || typeof item !== 'object') {
        return res.status(400).json({ success: false, ok: false, message: 'Invalid record payload.' });
      }

      if (table === 'zuggi_users') {
        const rawRole = String(item.role || '').trim().toLowerCase();
        const itemId = String(item.id || '').trim();
        const phone10 = extractTenDigits(item.phone);
        if (isAdminRole(rawRole) || phone10 === SUPER_ADMIN_PHONE_10) {
          return res.status(403).json({
            success: false,
            ok: false,
            message: 'Forbidden: Admin accounts cannot be created via public signup.'
          });
        }
        if (!itemId && !phone10) {
          return res.status(400).json({
            success: false,
            ok: false,
            message: 'A valid user id or 10-digit phone number is required for signup.'
          });
        }

        const [existingById, existingByPhone] = await Promise.all([
          itemId ? findSupabaseUserById(itemId) : Promise.resolve(null),
          phone10 ? findSupabaseUserByPhone(phone10) : Promise.resolve(null)
        ]);
        if (existingById || existingByPhone) {
          return res.status(401).json({
            success: false,
            ok: false,
            code: 'AUTH_REQUIRED_FOR_UPDATE',
            message: 'Authentication required to update an existing user account.'
          });
        }

        // Enforce safe defaults on unauthenticated new-user creation (never self-verify partners or inject privileged flags)
        if (isPartnerRole(rawRole)) {
          item.isVerified = false;
          item.kycStatus = 'PENDING';
          item.kyc_status = 'pending';
        }
        item.isBlocked = false;
        delete item.blockedReason;
        item.hasUnpaidCommission = false;
        item.pendingCommissionAmount = 0;
        delete item.passcodeHash;
      } else if (table === 'zuggi_loads') {
        const loadId = String(item.id || '').trim();
        if (!loadId) {
          return res.status(400).json({
            success: false,
            ok: false,
            message: 'A valid load id is required to create a load.'
          });
        }

        const existingLoadRow = await findSupabaseLoadById(loadId);
        if (existingLoadRow?.data) {
          return res.status(401).json({
            success: false,
            ok: false,
            code: 'AUTH_REQUIRED_FOR_UPDATE',
            message: 'Authentication required to update an existing load.'
          });
        }

        // Unauthenticated public load creation can only create newly posted loads
        item.status = 'posted';
      }
    }
  }

  // Strict ownership & anti-IDOR authorization for authenticated non-admin callers
  if (!isAdmin && callerSession) {
    const callerId = callerSession.userId;
    const callerPhone10 = callerSession.phone10;

    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      if (table === 'zuggi_users') {
        const itemPhone10 = extractTenDigits(item.phone);
        const sameId = Boolean(callerId && String(item.id || '') === callerId);
        const samePhone = Boolean(callerPhone10 && itemPhone10 === callerPhone10);
        if (!sameId && !samePhone) {
          return res.status(403).json({
            success: false,
            message: 'Forbidden: You can only update your own user profile.'
          });
        }
        if (itemPhone10 && itemPhone10 !== callerPhone10) {
          const phoneOwner = await findSupabaseUserByPhone(itemPhone10);
          if (phoneOwner && String(phoneOwner.id) !== callerId) {
            return res.status(409).json({
              success: false,
              message: 'This mobile number is already registered to another account.'
            });
          }
        }
      } else if (table === 'zuggi_vehicles') {
        if (!callerId || String(item.ownerId || '') !== callerId) {
          return res.status(403).json({
            success: false,
            message: 'Forbidden: You can only manage vehicles owned by your account.'
          });
        }
      } else if (table === 'zuggi_loads') {
        if (!callerId) {
          return res.status(403).json({
            success: false,
            message: 'Forbidden: Valid account identity is required to publish loads.'
          });
        }
        const existingLoadRow = item.id ? await findSupabaseLoadById(String(item.id)) : null;
        if (existingLoadRow?.data) {
          const existingOwnerId = String(existingLoadRow.data.customerId || '');
          const existingOwnerPhone10 = extractTenDigits(existingLoadRow.data.customerPhone);
          const ownsExisting =
            existingOwnerId === callerId ||
            Boolean(callerPhone10 && existingOwnerPhone10 && existingOwnerPhone10 === callerPhone10);
          if (!ownsExisting) {
            return res.status(403).json({
              success: false,
              message: 'Forbidden: You can only modify loads created by your account.'
            });
          }
          // Enforce authoritative owner ID on existing load updates
          item.customerId = callerId;
        } else {
          // Brand-new load creation: enforce ownership strictly to the authenticated caller
          const providedCustomerId = String(item.customerId || '');
          const itemPhone10 = extractTenDigits(item.customerPhone);
          const isProvisionalOrSelf =
            !providedCustomerId ||
            providedCustomerId === callerId ||
            providedCustomerId.startsWith('shipper_') ||
            providedCustomerId.startsWith('user_') ||
            Boolean(callerPhone10 && itemPhone10 && itemPhone10 === callerPhone10);
          if (!isProvisionalOrSelf) {
            return res.status(403).json({
              success: false,
              message: 'Forbidden: You can only create loads under your own account.'
            });
          }
          item.customerId = callerId;
        }
      } else if (table === 'zuggi_bids') {
        const isPartnerOwner = callerId && (String(item.transporterId || '') === callerId || String(item.driverId || '') === callerId);
        // Allow shipper who owns the target load to update bid acceptance status
        let isLoadShipper = false;
        if (!isPartnerOwner && item.loadId) {
          const loadRow = await findSupabaseLoadById(String(item.loadId));
          if (loadRow?.data?.customerId === callerId) {
            isLoadShipper = true;
          }
        }
        if (!isPartnerOwner && !isLoadShipper) {
          return res.status(403).json({
            success: false,
            message: 'Forbidden: You do not have permission to modify this bid.'
          });
        }
      } else if (table === 'zuggi_bookings') {
        const isParticipant =
          Boolean(
            callerId &&
              (String(item.customerId || '') === callerId ||
                String(item.transporterId || '') === callerId ||
                String(item.driverId || '') === callerId)
          );
        if (!isParticipant) {
          return res.status(403).json({
            success: false,
            message: 'Forbidden: You can only update bookings you participate in.'
          });
        }
      } else if (table === 'zuggi_support_tickets') {
        if (!callerId || String(item.userId || '') !== callerId) {
          return res.status(403).json({
            success: false,
            message: 'Forbidden: You can only create or modify your own support tickets.'
          });
        }
      }
    }
  }

  // Backend enforcement: block unverified or unpaid-commission drivers/owners from submitting bids or accepting loads
  if (!isAdmin && (table === 'zuggi_bids' || table === 'zuggi_bookings')) {
    for (const item of list) {
      if (!item) continue;
      const partnerId = String(item.transporterId || item.driverId || '').trim();
      if (!partnerId) continue;
      const dbUser = await findSupabaseUserById(partnerId);
      if (dbUser && isPartnerRole(dbUser.role) && dbUser.isVerified !== true) {
        return res.status(403).json({
          success: false,
          code: 'PARTNER_UNVERIFIED',
          message: 'Backend verification required: Admin approval is mandatory before bidding on or accepting loads.'
        });
      }
      if (dbUser?.isBlocked) {
        return res.status(403).json({
          success: false,
          code: 'PARTNER_BLOCKED',
          message: `Account suspended: ${dbUser.blockedReason || 'Blocked by Admin'}.`
        });
      }
      if (table === 'zuggi_bids' && dbUser?.hasUnpaidCommission === true) {
        return res.status(403).json({
          success: false,
          code: 'COMMISSION_UNPAID_LOCK',
          message: `Account locked: Clear your pending Zuggi commission of ₹${Number(dbUser.pendingCommissionAmount || 0).toLocaleString('en-IN')} before bidding on new loads.`
        });
      }
    }
  }

  const result = await upsertSupabaseRecords(table, list, { isAdmin });
  if (!result.ok) {
    const rawError = String(result.error || 'Failed to save record to Supabase.');
    if (rawError.startsWith('DUPLICATE_VEHICLE:')) {
      const cleanMessage = rawError.replace(/^DUPLICATE_VEHICLE:\s*/, '');
      return res.status(409).json({
        success: false,
        ok: false,
        code: 'DUPLICATE_VEHICLE',
        error: cleanMessage,
        message: cleanMessage
      });
    }
    if (rawError.startsWith('INVALID_VEHICLE:')) {
      const cleanMessage = rawError.replace(/^INVALID_VEHICLE:\s*/, '');
      return res.status(400).json({
        success: false,
        ok: false,
        code: 'INVALID_VEHICLE',
        error: cleanMessage,
        message: cleanMessage
      });
    }
    const statusCode = isSupabaseConfigured() ? 500 : 503;
    console.error(`[Supabase Sync Error] table=${table} status=${statusCode} error=${rawError}`);
    return res.status(statusCode).json({
      success: false,
      ok: false,
      error: rawError,
      message: `Supabase save failed (${table}): ${rawError}`
    });
  }
  return res.json({ success: true, ok: true, syncedCount: list.length });
});

/**
 * Checks Supabase `zuggi_vehicles` for any existing vehicle with the same normalized
 * uppercase registration number (e.g., "AS01DH3748"), regardless of legacy formatting.
 */
export async function findDuplicateVehicleByRegNumber(
  rawRegNo: string,
  excludeVehicleIds: string[] = []
): Promise<{ id: string; ownerId: string; registrationNumber: string } | null> {
  const normalized = normalizeVehicleNumber(rawRegNo);
  if (!normalized) return null;
  const client = getSupabaseClient();
  if (!client) return null;

  const excludedSet = new Set<string>();
  for (const id of excludeVehicleIds) {
    const clean = String(id || '').trim();
    if (!clean) continue;
    excludedSet.add(clean);
    if (!isValidUuid(clean)) {
      excludedSet.add(toDeterministicUuid(clean));
    }
  }

  try {
    // Query ONLY lightweight registration columns (NEVER pull `data` JSONB or image URLs)
    const { data, error } = await selectExplicitColumnsWithPruning(
      client,
      'zuggi_vehicles',
      ['id', 'owner_id', 'registration_number', 'vehicle_number'],
      (q) => q.limit(2000)
    );
    if (error || !Array.isArray(data)) return null;

    for (const row of data as any[]) {
      const rowId = String(row?.id || '').trim();
      if (excludedSet.has(rowId)) continue;

      const rowReg = normalizeVehicleNumber(row?.registration_number || row?.vehicle_number);
      if (rowReg && rowReg === normalized) {
        return {
          id: rowId,
          ownerId: String(row?.owner_id || ''),
          registrationNumber: rowReg
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

supabaseRouter.post('/check-vehicle-duplicate', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
  }
  const isAdmin = verifyAdminTokenFromReq(req);
  const callerSession = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !callerSession) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  const normalized = normalizeVehicleNumber(req.body?.registrationNumber || req.body?.vehicleNumber);
  const excludeVehicleId = String(req.body?.excludeVehicleId || '').trim();

  if (!normalized) {
    return res.status(400).json({
      success: false,
      valid: false,
      duplicate: false,
      normalized: '',
      message: 'Vehicle registration number is required (e.g., AS01DH3748).'
    });
  }
  if (!isValidVehicleNumber(normalized)) {
    return res.status(400).json({
      success: false,
      valid: false,
      duplicate: false,
      normalized,
      message: VEHICLE_NUMBER_FORMAT_ERROR
    });
  }

  const dup = await findDuplicateVehicleByRegNumber(normalized, excludeVehicleId ? [excludeVehicleId] : []);
  return res.json({
    success: true,
    valid: true,
    normalized,
    duplicate: Boolean(dup),
    ...(dup ? { message: `Vehicle ${normalized} is already registered on Zuggi.` } : {})
  });
});

// ============================================================================
// ON-DEMAND SINGLE-RECORD KYC DOCUMENT FETCH ENDPOINTS (ZERO BULK EGRESS)
// ============================================================================

supabaseRouter.get('/kyc-documents/user/:id', async (req, res) => {
  const isAdmin = verifyAdminTokenFromReq(req);
  const callerSession = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !callerSession) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  const targetId = String(req.params.id || '').trim();
  if (!targetId || !/^[a-zA-Z0-9_-]{1,80}$/.test(targetId)) {
    return res.status(400).json({ success: false, message: 'Invalid user ID.' });
  }

  if (!isAdmin && callerSession) {
    const matchesSelf =
      callerSession.userId === targetId ||
      (!isValidUuid(callerSession.userId) && toDeterministicUuid(callerSession.userId) === targetId);
    if (!matchesSelf) {
      return res.status(403).json({ success: false, message: 'Forbidden: You can only view your own KYC documents.' });
    }
  }

  const client = getSupabaseClient();
  if (!client) {
    return res.json({ success: true, userId: targetId, documents: {}, kycMeta: {} });
  }

  try {
    let { data, error } = await selectExplicitColumnsWithPruning(
      client,
      'zuggi_users',
      ZUGGI_USERS_KYC_DOC_COLS,
      (q) => q.eq('id', targetId).limit(1)
    );
    if ((error || !Array.isArray(data) || data.length === 0) && !isValidUuid(targetId)) {
      const retry = await selectExplicitColumnsWithPruning(
        client,
        'zuggi_users',
        ZUGGI_USERS_KYC_DOC_COLS,
        (q) => q.eq('id', toDeterministicUuid(targetId)).limit(1)
      );
      data = retry.data;
      error = retry.error;
    }

    if (error || !Array.isArray(data) || data.length === 0) {
      return res.status(404).json({ success: false, message: 'User record not found.' });
    }

    const row = data[0] as any;
    const bankDetails =
      row.bankDetails && typeof row.bankDetails === 'object'
        ? {
            accountHolderName: row.bankDetails.accountHolderName || '',
            bankName: row.bankDetails.bankName || '',
            accountNumber: isAdmin
              ? maskAccountNumber(row.bankDetails.accountNumber)
              : maskAccountNumber(row.bankDetails.accountNumber),
            ifscCode: row.bankDetails.ifscCode || '',
            upiId: row.bankDetails.upiId || '',
            isVerified: Boolean(row.bankDetails.isVerified),
            updatedAt: row.bankDetails.updatedAt
          }
        : undefined;

    return res.json({
      success: true,
      userId: String(row.id || targetId),
      documents: {
        selfieUrl: sanitizeExternalDocUrl(row.selfie_url) || '',
        dlUrl: sanitizeExternalDocUrl(row.dl_url) || '',
        panUrl: sanitizeExternalDocUrl(row.pan_url) || '',
        aadhaarUrl: sanitizeExternalDocUrl(row.aadhaar_url) || '',
        bankProofUrl: sanitizeExternalDocUrl(row.bankProofUrl) || ''
      },
      kycMeta: {
        email: row.email || '',
        city: row.city || '',
        state: row.state || '',
        partnerCode: row.partnerCode || '',
        pan: row.pan || '',
        dlNumber: row.dlNumber || '',
        dlExpiry: row.dlExpiry || '',
        aadhaarNumber: row.aadhaarNumber || '',
        aadhaarLast4: row.aadhaarLast4 || '',
        rcNumber: normalizeVehicleNumber(row.rcNumber) || '',
        dateOfBirth: row.dateOfBirth || '',
        fatherName: row.fatherName || '',
        dlVehicleClasses: row.dlVehicleClasses || '',
        accountStatus: row.accountStatus || '',
        blockedReason: row.blockedReason || '',
        kycDocStatuses: row.kycDocStatuses && typeof row.kycDocStatuses === 'object' ? row.kycDocStatuses : undefined,
        kycDocNotes: row.kycDocNotes && typeof row.kycDocNotes === 'object' ? row.kycDocNotes : undefined,
        kycExtractedData: row.kycExtractedData && typeof row.kycExtractedData === 'object' ? row.kycExtractedData : undefined,
        preferredRoutes: Array.isArray(row.preferredRoutes) ? row.preferredRoutes : undefined,
        bankDetails
      }
    });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to load user KYC documents.' });
  }
});

supabaseRouter.get('/kyc-documents/vehicle/:id', async (req, res) => {
  const isAdmin = verifyAdminTokenFromReq(req);
  const callerSession = !isAdmin ? verifyUserTokenFromReq(req) : null;
  if (!isAdmin && !callerSession) {
    return res.status(401).json({ success: false, message: 'Authentication required.' });
  }

  const targetId = String(req.params.id || '').trim();
  if (!targetId || !/^[a-zA-Z0-9_-]{1,80}$/.test(targetId)) {
    return res.status(400).json({ success: false, message: 'Invalid vehicle ID.' });
  }

  const client = getSupabaseClient();
  if (!client) {
    return res.json({ success: true, vehicleId: targetId, documents: {}, vehicleMeta: {} });
  }

  try {
    let { data, error } = await selectExplicitColumnsWithPruning(
      client,
      'zuggi_vehicles',
      ZUGGI_VEHICLES_KYC_DOC_COLS,
      (q) => q.eq('id', targetId).limit(1)
    );
    if ((error || !Array.isArray(data) || data.length === 0) && !isValidUuid(targetId)) {
      const retry = await selectExplicitColumnsWithPruning(
        client,
        'zuggi_vehicles',
        ZUGGI_VEHICLES_KYC_DOC_COLS,
        (q) => q.eq('id', toDeterministicUuid(targetId)).limit(1)
      );
      data = retry.data;
      error = retry.error;
    }

    if (error || !Array.isArray(data) || data.length === 0) {
      return res.status(404).json({ success: false, message: 'Vehicle record not found.' });
    }

    const row = data[0] as any;
    if (!isAdmin && callerSession) {
      const ownerId = String(row.owner_id || '');
      const isOwner =
        ownerId === callerSession.userId ||
        (!isValidUuid(callerSession.userId) && ownerId === toDeterministicUuid(callerSession.userId));
      if (!isOwner) {
        return res.status(403).json({ success: false, message: 'Forbidden: You can only view documents for your own vehicles.' });
      }
    }

    return res.json({
      success: true,
      vehicleId: String(row.id || targetId),
      documents: {
        rcUrl: sanitizeExternalDocUrl(row.rc_url) || '',
        insuranceUrl: sanitizeExternalDocUrl(row.insurance_url) || '',
        fitnessUrl: sanitizeExternalDocUrl(row.fitness_url) || ''
      },
      vehicleMeta: {
        modelName: row.modelName || '',
        bodyType: row.bodyType || '',
        permitType: row.permitType || '',
        ownerNameOnRc: row.ownerNameOnRc || '',
        fitnessValidUpto: row.fitnessValidUpto || '',
        insuranceValidUpto: row.insuranceValidUpto || '',
        driverName: row.driverName || '',
        driverPhone: row.driverPhone || ''
      }
    });
  } catch {
    return res.status(500).json({ success: false, message: 'Failed to load vehicle KYC documents.' });
  }
});

// ============================================================================
// FIREBASE CLOUD MESSAGING (FCM) TOKEN PERSISTENCE HELPERS (SUPABASE)
// ============================================================================

const FCM_DRIVER_ROLES = ['driver', 'vehicle_owner', 'fleet_partner', 'transporter'];

export async function saveUserFcmTokenInSupabase(
  userId: string,
  fcmToken: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  const safeUserId = String(userId || '').trim();
  const safeToken = String(fcmToken || '').trim();
  if (!safeUserId || !safeToken) {
    return { ok: false, error: 'Missing userId or fcmToken' };
  }
  if (!client) {
    return { ok: false, error: 'Supabase not configured' };
  }

  try {
    const now = new Date().toISOString();
    // Direct scalar update on `fcm_token` without reading `data` JSONB
    const { error } = await client
      .from('zuggi_users')
      .update({ fcm_token: safeToken, updated_at: now })
      .eq('id', safeUserId);

    if (error) {
      return { ok: false, error: error.message };
    }

    invalidateBootstrapTableCache('zuggi_users');
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to save FCM token' };
  }
}

export async function touchUserActivityInSupabase(params: {
  userId?: string | null;
  phone?: string | null;
  updateLogin?: boolean;
  timestamp?: string;
}): Promise<{ ok: boolean; lastLoginAt?: string; lastSeenAt?: string; error?: string }> {
  const client = getSupabaseClient();
  const safeUserId = String(params.userId || '').trim();
  const phone10 = extractTenDigits(params.phone);
  if (!safeUserId && !phone10) {
    return { ok: false, error: 'Missing userId or phone' };
  }
  const now = params.timestamp && Number.isFinite(Date.parse(params.timestamp))
    ? new Date(params.timestamp).toISOString()
    : new Date().toISOString();

  if (!client) {
    return {
      ok: false,
      ...(params.updateLogin ? { lastLoginAt: now } : {}),
      lastSeenAt: now,
      error: 'Supabase not configured'
    };
  }

  try {
    let targetId = '';

    const checkRowIdExists = async (candidateId: string): Promise<string | null> => {
      if (!candidateId) return null;
      const { data } = await client
        .from('zuggi_users')
        .select('id')
        .eq('id', candidateId)
        .limit(1);
      if (Array.isArray(data) && data.length > 0 && data[0]?.id) {
        return String(data[0].id);
      }
      return null;
    };

    if (safeUserId) {
      targetId = (await checkRowIdExists(safeUserId)) || '';
      if (!targetId && !isValidUuid(safeUserId)) {
        targetId = (await checkRowIdExists(toDeterministicUuid(safeUserId))) || '';
      }
    }

    if (!targetId && phone10) {
      const byPhone = await findSupabaseUserByPhone(phone10);
      if (byPhone?.id) {
        targetId = String(byPhone.id);
      }
    }

    if (!targetId) {
      return { ok: false, error: 'User record not found in zuggi_users' };
    }

    // Direct lightweight scalar UPDATE (zero `data` JSONB read or write on every 3-minute heartbeat)
    const updatePayload: Record<string, any> = {
      last_seen_at: now,
      ...(params.updateLogin ? { last_login_at: now } : {}),
      updated_at: now
    };

    const { error } = await client
      .from('zuggi_users')
      .update(updatePayload)
      .eq('id', targetId);

    if (error) {
      return { ok: false, error: error.message };
    }

    invalidateBootstrapTableCache('zuggi_users');
    return {
      ok: true,
      ...(params.updateLogin ? { lastLoginAt: now } : {}),
      lastSeenAt: now
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to update user activity' };
  }
}

export async function getDriverFcmTokensFromSupabase(): Promise<string[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  try {
    // Select ONLY lightweight scalar columns (NEVER pull `data` JSONB)
    const { data, error } = await client
      .from('zuggi_users')
      .select('id, role, fcm_token, is_blocked')
      .in('role', FCM_DRIVER_ROLES)
      .not('fcm_token', 'is', null)
      .limit(2000);

    if (error || !Array.isArray(data)) return [];

    const tokens = new Set<string>();
    for (const row of data as any[]) {
      if (row?.is_blocked) continue;
      const tok = String(row?.fcm_token || '').trim();
      if (tok) tokens.add(tok);
    }
    return Array.from(tokens);
  } catch {
    return [];
  }
}

export async function getUserFcmTokenFromSupabase(targetUserId: string): Promise<string | null> {
  const client = getSupabaseClient();
  const safeId = String(targetUserId || '').trim();
  if (!client || !safeId) return null;

  try {
    const { data, error } = await client
      .from('zuggi_users')
      .select('id, fcm_token')
      .eq('id', safeId)
      .limit(1);

    if (!error && Array.isArray(data) && data.length > 0) {
      const row = data[0] as any;
      const tok = String(row?.fcm_token || '').trim();
      return tok || null;
    }

    return null;
  } catch {
    return null;
  }
}

export async function clearStaleFcmTokensInSupabase(staleTokens: string[]): Promise<void> {
  const client = getSupabaseClient();
  const cleanTokens = Array.from(new Set(staleTokens.map((t) => String(t || '').trim()).filter(Boolean)));
  if (!client || cleanTokens.length === 0) return;

  try {
    await client
      .from('zuggi_users')
      .update({ fcm_token: null, updated_at: new Date().toISOString() })
      .in('fcm_token', cleanTokens);
  } catch {
    // Non-fatal cleanup
  }
}