import express from 'express';
import crypto from 'crypto';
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

const PARTNER_ROLES = new Set(['driver', 'vehicle_owner', 'fleet_partner', 'transporter']);

export const SUPER_ADMIN_PHONE_10 = '9678944132';
export const SUPER_ADMIN_CANONICAL_PHONE = '+91 9678944132';
export const SUPER_ADMIN_CANONICAL_NAME = 'Gunjan Pandit';

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[]; success?: boolean; error?: string }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success?: boolean; error?: string; meta?: Record<string, unknown> }>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

function getD1Database(): D1DatabaseLike | null {
  const g = globalThis as { __ZUGGI_D1_DB__?: D1DatabaseLike | null };
  return g.__ZUGGI_D1_DB__ || null;
}

async function d1All<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = getD1Database();
  if (!db) return [];
  const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
  const res = await stmt.all<T>();
  return Array.isArray(res?.results) ? res.results : [];
}

async function d1First<T = Record<string, any>>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await d1All<T>(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

async function d1Run(sql: string, params: unknown[] = []): Promise<{ ok: boolean; error?: string }> {
  const db = getD1Database();
  if (!db) return { ok: false, error: 'Cloudflare D1 binding (DB) is not configured.' };
  try {
    const stmt = params.length > 0 ? db.prepare(sql).bind(...params) : db.prepare(sql);
    const res = await stmt.run();
    if (res && res.success === false) {
      return { ok: false, error: res.error || 'D1 query execution failed' };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'D1 query exception' };
  }
}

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

let cachedSessionTokenSecret = '';
function getSessionTokenSecret(): string {
  if (cachedSessionTokenSecret) return cachedSessionTokenSecret;
  const explicit = (process.env.SESSION_TOKEN_SECRET || process.env.TRACKING_TOKEN_SECRET || '').trim();
  if (explicit) {
    cachedSessionTokenSecret = explicit;
    return cachedSessionTokenSecret;
  }
  const serverKeyMaterial = (
    process.env.ZUGGI_ADMIN_PASSCODE ||
    process.env.DIOTP_API_KEY ||
    process.env.GDRIVE_WEBHOOK_URL ||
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

const USER_SESSION_TTL_SEC = 24 * 60 * 60;
const ADMIN_SESSION_TTL_SEC = 12 * 60 * 60;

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
    if (claims.exp <= nowSec) return null;
    if (revokedTokenJtis.has(claims.jti)) return null;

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

export function revokeTokenFromReq(req: express.Request): boolean {
  pruneRevokedTokens();
  let revokedAny = false;
  for (const token of extractRawTokensFromReq(req)) {
    if (adminSessionTokens.delete(token)) revokedAny = true;
    const claims = verifySessionJwt(token);
    if (claims?.jti) {
      revokedTokenJtis.set(claims.jti, claims.exp * 1000);
      revokedAny = true;
    }
  }
  return revokedAny;
}

export function revokeUserSessions(userId?: string, phone10?: string): void {
  const cutoffSec = Math.floor(Date.now() / 1000) + 1;
  if (userId) subjectRevokedBeforeSec.set(`uid:${userId}`, cutoffSec);
  const targetPhone = extractTenDigits(phone10 || '');
  if (targetPhone) subjectRevokedBeforeSec.set(`phone:${targetPhone}`, cutoffSec);
}

// ============================================================================
// GOOGLE DRIVE AUTO-UPLOAD BRIDGE (DL, PAN, AADHAAR, SELFIE, RC, POD -> GDRIVE)
// ============================================================================

export function isBase64DataUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim().toLowerCase();
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('data:application/pdf') ||
    trimmed.startsWith('data:application/octet-stream')
  );
}

export function sanitizeExternalDocUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || isBase64DataUrl(trimmed)) return null;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function inferDocCategoryFromField(fieldKey: string): string {
  const k = fieldKey.toLowerCase();
  if (k.includes('dl')) return 'DL';
  if (k.includes('pan')) return 'PAN';
  if (k.includes('aadhaar') || k.includes('aadhar')) return 'AADHAAR';
  if (k.includes('selfie') || k.includes('avatar') || k.includes('profile')) return 'SELFIE';
  if (k.includes('pod') || k.includes('loadingproof') || k.includes('signature')) return 'POD';
  if (k.includes('rc')) return 'RC';
  if (k.includes('insurance')) return 'INSURANCE';
  if (k.includes('fitness')) return 'FITNESS';
  if (k.includes('bank')) return 'BANK_PROOF';
  return 'DOCUMENTS';
}

async function uploadBase64ToGoogleDrive(
  dataUrl: string,
  docType: string,
  ownerHint: string
): Promise<string | null> {
  const webhookUrl = String(process.env.GDRIVE_WEBHOOK_URL || '').trim();
  if (!webhookUrl) return null;

  try {
    const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/i);
    const mimeType = mimeMatch?.[1] || 'image/jpeg';
    const ext = mimeType.includes('pdf') ? 'pdf' : mimeType.includes('png') ? 'png' : 'jpg';
    const safeHint = String(ownerHint || 'zuggi').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
    const fileName = `${docType}_${safeHint}_${Date.now()}.${ext}`;

    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        base64: dataUrl,
        mimeType,
        docType,
        fileName
      })
    });

    if (!res.ok) return null;
    const json: any = await res.json();
    if (json?.success && typeof json?.url === 'string' && json.url.startsWith('https://')) {
      return json.url;
    }
    return null;
  } catch (err) {
    console.error('[Google Drive Upload Error]', err);
    return null;
  }
}

/**
 * Automatically intercepts any Base64 image/PDF in incoming records, uploads it
 * to Google Drive via GDRIVE_WEBHOOK_URL, and replaces the field with the Drive URL
 * so zero binary files ever touch Cloudflare D1.
 */
async function offloadBase64FieldsToGoogleDrive<T>(
  value: T,
  ownerHint = 'zuggi',
  fieldKey = '',
  depth = 0
): Promise<T> {
  if (depth > 8 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (isBase64DataUrl(value)) {
      const category = inferDocCategoryFromField(fieldKey);
      const driveUrl = await uploadBase64ToGoogleDrive(value, category, ownerHint);
      return (driveUrl || '') as unknown as T;
    }
    return value;
  }
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) {
      out.push(await offloadBase64FieldsToGoogleDrive(item, ownerHint, fieldKey, depth + 1));
    }
    return out as unknown as T;
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, any>;
    const nextHint = String(obj.phone || obj.registrationNumber || obj.id || ownerHint);
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (typeof v === 'string' && isBase64DataUrl(v)) {
        const category = inferDocCategoryFromField(k);
        const driveUrl = await uploadBase64ToGoogleDrive(v, category, nextHint);
        if (driveUrl) {
          out[k] = driveUrl;
        }
        continue;
      }
      out[k] = await offloadBase64FieldsToGoogleDrive(v, nextHint, k, depth + 1);
    }
    return out as T;
  }
  return value;
}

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
      if (typeof v === 'string' && isBase64DataUrl(v)) continue;
      out[k] = stripBase64FromRecord(v, depth + 1);
    }
    return out as T;
  }
  return value;
}

export function validateSafeUploadDataUris(value: unknown, depth = 0): { ok: boolean; reason?: string } {
  if (depth > 8 || value === null || value === undefined) return { ok: true };
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^data:/i.test(trimmed) && !isBase64DataUrl(trimmed)) {
      return { ok: false, reason: 'Unsupported data URI format. Only JPEG, PNG, WebP, or PDF allowed.' };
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

function parseJsonSafe<T = Record<string, any>>(raw: unknown, fallback: T): T {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? (parsed as T) : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function maskAccountNumber(acct?: string): string | undefined {
  const clean = String(acct || '').replace(/\s+/g, '');
  if (!clean) return undefined;
  return clean.length <= 4 ? '****' : `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

const VERIFIED_KYC_STATUS_SET = new Set(['APPROVED', 'VERIFIED', 'ACTIVE']);
const SUBMITTED_KYC_STATUS_SET = new Set(['UNDER_REVIEW', 'PENDING_REVIEW', 'SUBMITTED']);
const INCOMPLETE_KYC_STATUS_SET = new Set(['NOT_STARTED', 'DRAFT', 'INCOMPLETE']);

function normalizeKycStatusUpper(raw: unknown, isVerified?: boolean): 'PENDING' | 'APPROVED' | 'REJECTED' {
  const val = String(raw || '').trim().toUpperCase();
  if (VERIFIED_KYC_STATUS_SET.has(val)) return 'APPROVED';
  if (val === 'REJECTED') return 'REJECTED';
  if (val === 'PENDING' || SUBMITTED_KYC_STATUS_SET.has(val)) return 'PENDING';
  return isVerified ? 'APPROVED' : 'PENDING';
}

function normalizePartnerStatusPreserveGranular(raw: unknown, isVerified?: boolean): string {
  const val = String(raw || '').trim().toUpperCase();
  if (val === 'VERIFIED' || val === 'APPROVED' || val === 'ACTIVE') return val;
  if (val === 'UNDER_REVIEW' || val === 'PENDING_REVIEW' || val === 'SUBMITTED') return val;
  if (val === 'REJECTED') return 'REJECTED';
  if (val === 'NOT_STARTED' || val === 'DRAFT' || val === 'INCOMPLETE') return val;
  if (val === 'PENDING') return 'PENDING';
  return isVerified ? 'VERIFIED' : 'NOT_STARTED';
}

function resolveAuthoritativeOnboardingCompleted(rowOrUser: any, rawStatus?: unknown, isVerified?: boolean): boolean {
  const explicit =
    parseLooseBoolean(rowOrUser?.onboardingCompleted) ??
    parseLooseBoolean(rowOrUser?.onboarding_completed);
  const statusUpper = String(rawStatus || '').trim().toUpperCase();
  if (isVerified === true || VERIFIED_KYC_STATUS_SET.has(statusUpper) || SUBMITTED_KYC_STATUS_SET.has(statusUpper)) {
    return true;
  }
  return Boolean(explicit);
}

function rankUserCandidate(u: Record<string, any>, cleanTenDigits: string): number {
  let score = 0;
  if (cleanTenDigits === SUPER_ADMIN_PHONE_10 && isAdminRole(u.role)) {
    score += 10_000;
  }
  const statusUpper = String(u.kycStatus || u.kyc_status || u.accountStatus || '').trim().toUpperCase();
  if (u.isVerified === true || VERIFIED_KYC_STATUS_SET.has(statusUpper)) {
    score += 1_000;
  }
  if (u.onboardingCompleted === true || u.onboarding_completed === true || SUBMITTED_KYC_STATUS_SET.has(statusUpper)) {
    score += 400;
  }
  if (statusUpper === 'REJECTED') {
    score += 100;
  }
  if (u.passcodeHash) {
    score += 200;
  }
  if (u.name && String(u.name).trim() && String(u.name).trim().toLowerCase() !== 'user') {
    score += 80;
  }
  if (u.dlNumber || u.pan || u.aadhaarNumber || u.dlUrl || u.panUrl || u.aadhaarUrl) {
    score += 60;
  }
  return score;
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
  if (typeof val === 'number') return val !== 0;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === 'true' || lower === '1') return true;
    if (lower === 'false' || lower === '0') return false;
  }
  return undefined;
}

export function mergeUserRowFromSupabase(row: any): Record<string, any> | null {
  if (!row || typeof row !== 'object') return null;
  const jsonb = parseJsonSafe<Record<string, any>>(row.data, {});
  const id = String(row.id || jsonb.id || '').trim();
  if (!id) return null;

  const rawJsonbName = typeof jsonb.name === 'string' ? jsonb.name : '';
  const rawTopName = typeof row.name === 'string' ? row.name : '';
  const resolvedName = rawJsonbName.trim().length > 0 ? rawJsonbName : rawTopName || rawJsonbName || '';

  const resolvedPhone = String(jsonb.phone || row.phone || '').trim();
  const resolvedEmail = String(jsonb.email || row.email || '').trim();
  const resolvedRole = String(jsonb.role || row.role || 'shipper').trim() || 'shipper';
  const rawKyc = jsonb.kycStatus ?? jsonb.kyc_status ?? row.kyc_status ?? jsonb.accountStatus;
  const rawKycUpper = String(rawKyc || '').trim().toUpperCase();
  const explicitIsVerified =
    parseLooseBoolean(jsonb.isVerified) ??
    parseLooseBoolean(jsonb.is_verified) ??
    parseLooseBoolean(row.isVerified);
  const resolvedIsVerified =
    explicitIsVerified === true ||
    VERIFIED_KYC_STATUS_SET.has(rawKycUpper) ||
    (explicitIsVerified !== false && normalizeKycStatusUpper(rawKyc, false) === 'APPROVED');
  const kycUpper = normalizePartnerStatusPreserveGranular(rawKyc, resolvedIsVerified);
  const kycColLower = normalizeKycStatusLower(rawKyc, resolvedIsVerified);
  const resolvedOnboardingCompleted = resolveAuthoritativeOnboardingCompleted(
    { ...row, ...jsonb },
    rawKyc,
    resolvedIsVerified
  );
  const resolvedCreatedAt = String(
    jsonb.createdAt || jsonb.created_at || row.created_at || row.updated_at || new Date().toISOString()
  );
  const resolvedUpdatedAt = String(row.updated_at || jsonb.updatedAt || jsonb.updated_at || resolvedCreatedAt);
  const resolvedLastLoginAt = pickLatestIsoTimestamp(row.last_login_at, jsonb.last_login_at, jsonb.lastLoginAt);
  const resolvedLastSeenAt = pickLatestIsoTimestamp(row.last_seen_at, jsonb.last_seen_at, jsonb.lastSeenAt);

  return {
    ...stripBase64FromRecord(jsonb),
    id,
    name: resolvedName,
    phone: resolvedPhone,
    email: resolvedEmail,
    role: resolvedRole,
    designation: row.designation ?? jsonb.designation ?? undefined,
    permissions: parseJsonSafe(row.permissions, jsonb.permissions) ?? undefined,
    selfieUrl: sanitizeExternalDocUrl(jsonb.selfieUrl || jsonb.selfie_url || row.selfie_url) || undefined,
    dlUrl: sanitizeExternalDocUrl(jsonb.dlUrl || jsonb.dl_url || row.dl_url) || undefined,
    panUrl: sanitizeExternalDocUrl(jsonb.panUrl || jsonb.pan_url || row.pan_url) || undefined,
    aadhaarUrl: sanitizeExternalDocUrl(jsonb.aadhaarUrl || jsonb.aadhaar_url || row.aadhaar_url) || undefined,
    kycStatus: kycUpper,
    kyc_status: jsonb.kyc_status || kycColLower,
    onboardingCompleted: resolvedOnboardingCompleted,
    onboarding_completed: resolvedOnboardingCompleted,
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

export function mergeVehicleRowFromSupabase(row: any): Record<string, any> | null {
  if (!row || typeof row !== 'object') return null;
  const jsonb = stripBase64FromRecord(parseJsonSafe<Record<string, any>>(row.data, {}));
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

export function filterSelfUserFields(user: any) {
  if (!user || typeof user !== 'object') return null;
  const rawKyc = user.kycStatus ?? user.kyc_status ?? user.accountStatus;
  const isUserVerified = Boolean(user.isVerified) || VERIFIED_KYC_STATUS_SET.has(String(rawKyc || '').trim().toUpperCase());
  const kycUpper = normalizePartnerStatusPreserveGranular(rawKyc, isUserVerified);
  const kycColLower = normalizeKycStatusLower(rawKyc, isUserVerified);
  const onboardingDone = resolveAuthoritativeOnboardingCompleted(user, rawKyc, isUserVerified);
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
    onboardingCompleted: onboardingDone,
    onboarding_completed: onboardingDone,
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
    kyc_status: user.kyc_status || kycColLower,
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

function filterAdminUserFields(user: any) {
  return filterSelfUserFields(user);
}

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
    pickup: load.pickup ? { ...load.pickup, contactName: undefined, contactPhone: undefined } : load.pickup,
    delivery: load.delivery ? { ...load.delivery, contactName: undefined, contactPhone: undefined } : load.delivery
  };
}

function filterVehicleForViewer(vehicle: any, canSeePrivateDetails: boolean) {
  if (!vehicle || typeof vehicle !== 'object') return vehicle;
  if (canSeePrivateDetails) return vehicle;
  return { ...vehicle, driverPhone: undefined };
}

export async function deleteAndAnonymizeUserDataInSupabase(
  cleanTenDigits: string,
  userId?: string
): Promise<{ deletedUsers: number; deletedVehicles: number; anonymizedRecords: number }> {
  const result = { deletedUsers: 0, deletedVehicles: 0, anonymizedRecords: 0 };
  const db = getD1Database();
  if (!db) return result;

  try {
    const matchedUserIds = new Set<string>();
    if (userId && userId !== 'owner_baruahg39') matchedUserIds.add(userId);
    if (cleanTenDigits && /^\d{10}$/.test(cleanTenDigits)) {
      const byPhone = await findSupabaseUserByPhone(cleanTenDigits);
      if (byPhone?.id && byPhone.id !== 'owner_baruahg39') {
        matchedUserIds.add(String(byPhone.id));
      }
    }

    for (const id of matchedUserIds) {
      await d1Run('DELETE FROM zuggi_users WHERE id = ?', [id]);
      result.deletedUsers += 1;
      await d1Run('DELETE FROM zuggi_vehicles WHERE owner_id = ?', [id]);
      result.deletedVehicles += 1;
    }
  } catch {
    console.warn('[D1 Account Erasure Notice] Partial cleanup error.');
  }
  return result;
}

const BOT_RECORD_IDS = new Set([
  'user_cust_01', 'user_driver_01', 'user_trans_01', 'user_admin_01',
  'user_owner_01', 'user_fleet_01', 'user_applicant_02', 'user_applicant_03',
  'test_shipper_9911', 'test_driver_9922', 'test_driver_9933',
  'veh_01', 'veh_02', 'veh_03', 'veh_04',
  'load_active_01', 'load_pending_02', 'load_available_03',
  'quote_01', 'quote_02', 'booking_01', 'tick_01', 'tick_02', 'tick_03'
]);

export function isLegacyBotRecord(rec: any): boolean {
  if (!rec) return false;
  if (rec.id === 'owner_baruahg39' || rec.id === 'admin-gunjan-001') return false;
  if (rec.isTestAccount === true || rec.isTestLoad === true || rec.isTestBid === true || rec.isTestBooking === true) {
    return true;
  }
  const id = String(rec.id || '');
  return BOT_RECORD_IDS.has(id) || id.startsWith('test_') || id.startsWith('veh_test_') || id.startsWith('veh_demo_');
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): boolean {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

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

// ============================================================================
// CLOUDFLARE D1 CONFIGURATION & HEALTH CHECKS (REPLACES SUPABASE SDK)
// ============================================================================

export function getSupabaseConfigInfo() {
  const configured = Boolean(getD1Database());
  return {
    configured,
    supabaseUrlConfigured: configured,
    keyMode: configured ? ('service_role' as const) : ('none' as const),
    publicUrl: 'cloudflare-d1://zuggi-db',
    publicAnonKey: ''
  };
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getD1Database());
}

export function getSupabaseClient(): any {
  return getD1Database();
}

export async function runSupabaseHealthCheck() {
  const db = getD1Database();
  const tables = ['zuggi_users', 'zuggi_loads', 'zuggi_bookings', 'zuggi_bids', 'zuggi_vehicles', 'zuggi_trips'] as const;
  const counts: Record<string, number | null> = {
    zuggi_users: null,
    zuggi_loads: null,
    zuggi_bookings: null,
    zuggi_bids: null,
    zuggi_vehicles: null,
    zuggi_trips: null
  };

  if (!db) {
    return {
      connected: false,
      supabaseUrlConfigured: false,
      keyMode: 'none' as const,
      counts,
      error: 'Cloudflare D1 binding (DB) is missing in Worker bindings.'
    };
  }

  for (const t of tables) {
    try {
      const row = await d1First<{ cnt: number }>(`SELECT COUNT(*) as cnt FROM ${t}`);
      counts[t] = typeof row?.cnt === 'number' ? row.cnt : 0;
    } catch {
      counts[t] = 0;
    }
  }

  return {
    connected: true,
    supabaseUrlConfigured: true,
    keyMode: 'service_role' as const,
    counts
  };
}

function normalizeUserJsonbData(record: any, now: string): Record<string, any> {
  const cleanedRecord = stripBase64FromRecord(record || {});
  const phone10 = extractTenDigits(cleanedRecord.phone);
  const isSuperAdminPhone = phone10 === SUPER_ADMIN_PHONE_10;
  const normalizedPhone = normalizePhoneForStorage(cleanedRecord.phone) || '';
  const rawKyc = cleanedRecord.kycStatus ?? cleanedRecord.kyc_status ?? cleanedRecord.accountStatus;
  const effectiveIsVerified = isSuperAdminPhone
    ? true
    : Boolean(cleanedRecord.isVerified) || VERIFIED_KYC_STATUS_SET.has(String(rawKyc || '').trim().toUpperCase());
  const kycUpper = isSuperAdminPhone
    ? 'APPROVED'
    : normalizePartnerStatusPreserveGranular(rawKyc, effectiveIsVerified);
  const kycColLower = isSuperAdminPhone
    ? 'approved'
    : normalizeKycStatusLower(rawKyc, effectiveIsVerified);
  const onboardingDone = resolveAuthoritativeOnboardingCompleted(cleanedRecord, rawKyc, effectiveIsVerified);
  const createdIso = String(cleanedRecord.created_at || cleanedRecord.createdAt || now);
  return {
    ...cleanedRecord,
    id: String(cleanedRecord.id),
    phone: isSuperAdminPhone ? SUPER_ADMIN_CANONICAL_PHONE : normalizedPhone,
    name: isSuperAdminPhone ? SUPER_ADMIN_CANONICAL_NAME : String(cleanedRecord.name || ''),
    role: isSuperAdminPhone ? 'super_admin' : String(cleanedRecord.role || 'shipper'),
    ...(isSuperAdminPhone
      ? { designation: 'Super Admin', isVerified: true, isBlocked: false, is_blocked: false }
      : { isVerified: effectiveIsVerified }),
    selfieUrl: sanitizeExternalDocUrl(cleanedRecord.selfieUrl || cleanedRecord.selfie_url) || undefined,
    dlUrl: sanitizeExternalDocUrl(cleanedRecord.dlUrl || cleanedRecord.dl_url) || undefined,
    panUrl: sanitizeExternalDocUrl(cleanedRecord.panUrl || cleanedRecord.pan_url) || undefined,
    aadhaarUrl: sanitizeExternalDocUrl(cleanedRecord.aadhaarUrl || cleanedRecord.aadhaar_url) || undefined,
    kyc_status: cleanedRecord.kyc_status || kycColLower,
    kycStatus: kycUpper,
    onboardingCompleted: onboardingDone,
    onboarding_completed: onboardingDone,
    created_at: createdIso,
    createdAt: createdIso
  };
}

export async function upsertSupabaseRecords(
  table: SupabaseSyncTable,
  records: any[],
  options?: { isAdmin?: boolean; ignoreDuplicates?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const db = getD1Database();
  if (!db) return { ok: false, error: 'Cloudflare D1 binding (DB) is not configured' };
  if (records.length === 0) return { ok: false, error: 'Empty records array' };

  const isAdmin = Boolean(options?.isAdmin);
  const now = new Date().toISOString();

  try {
    for (const rawRec of records) {
      if (!rawRec || typeof rawRec !== 'object') continue;
      // Auto-offload any Base64 DL, PAN, Aadhaar, Selfie, RC, POD images to Google Drive first
      const rec = await offloadBase64FieldsToGoogleDrive(
        rawRec,
        String(rawRec.phone || rawRec.registrationNumber || rawRec.id || 'zuggi')
      );

      if (table === 'zuggi_users') {
        const phone10 = extractTenDigits(rec.phone);
        const existingByPhone = phone10 ? await findSupabaseUserByPhone(phone10) : null;
        const existingById = rec.id ? await findSupabaseUserById(String(rec.id)) : null;
        const prev = { ...(existingById || {}), ...(existingByPhone || {}) };
        const isSuperAdminAccount = phone10 === SUPER_ADMIN_PHONE_10;
        const resolvedId = String(
          existingByPhone?.id ||
            existingById?.id ||
            rec.id ||
            (isSuperAdminAccount ? 'owner_baruahg39' : phone10 ? `usr_${phone10}` : generateEntityUuid())
        );

        const merged: Record<string, any> = {
          ...prev,
          ...rec,
          id: resolvedId
        };
        if (!merged.passcodeHash && prev.passcodeHash) {
          merged.passcodeHash = prev.passcodeHash;
          merged.hasPasscode = true;
        }
        if (!merged.adminPasscodeHash && prev.adminPasscodeHash) {
          merged.adminPasscodeHash = prev.adminPasscodeHash;
        }
        if (!isAdmin) {
          if (isAdminRole(merged.role) && !isAdminRole(prev.role)) {
            merged.role = prev.role || 'shipper';
          }
          if (isPartnerRole(merged.role)) {
            const prevStatusUpper = String(
              prev.kycStatus ?? prev.kyc_status ?? prev.accountStatus ?? ''
            )
              .trim()
              .toUpperCase();
            const incomingStatusUpper = String(
              rec.kycStatus ?? rec.kyc_status ?? rec.accountStatus ?? ''
            )
              .trim()
              .toUpperCase();
            const prevIsVerified =
              prev.isVerified === true || VERIFIED_KYC_STATUS_SET.has(prevStatusUpper);
            const prevIsSubmitted =
              prev.onboardingCompleted === true ||
              prev.onboarding_completed === true ||
              SUBMITTED_KYC_STATUS_SET.has(prevStatusUpper);

            merged.isVerified = prevIsVerified;
            if (prevIsVerified) {
              merged.kycStatus = prev.kycStatus || 'VERIFIED';
              merged.kyc_status = prev.kyc_status || 'approved';
              merged.accountStatus = prev.accountStatus || 'verified';
              merged.onboardingCompleted = true;
              merged.onboarding_completed = true;
            } else if (
              prevIsSubmitted &&
              (!incomingStatusUpper || INCOMPLETE_KYC_STATUS_SET.has(incomingStatusUpper))
            ) {
              merged.kycStatus = prev.kycStatus || 'UNDER_REVIEW';
              merged.kyc_status = prev.kyc_status || 'pending';
              merged.accountStatus = prev.accountStatus || 'pending';
              merged.onboardingCompleted = true;
              merged.onboarding_completed = true;
            } else if (prev.onboardingCompleted === true && rec.onboardingCompleted === false) {
              merged.onboardingCompleted = true;
              merged.onboarding_completed = true;
            }
          }
        }
        const jsonbData = normalizeUserJsonbData(merged, now);
        const res = await d1Run(
          `INSERT INTO zuggi_users (
            id, name, phone, email, role, designation, permissions, is_blocked,
            selfie_url, dl_url, pan_url, aadhaar_url, kyc_status, kyc_rejection_reason,
            has_unpaid_commission, pending_commission_amount, fcm_token,
            last_login_at, last_seen_at, data, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            name=excluded.name,
            phone=excluded.phone,
            email=excluded.email,
            role=excluded.role,
            designation=excluded.designation,
            permissions=excluded.permissions,
            is_blocked=excluded.is_blocked,
            selfie_url=COALESCE(excluded.selfie_url, zuggi_users.selfie_url),
            dl_url=COALESCE(excluded.dl_url, zuggi_users.dl_url),
            pan_url=COALESCE(excluded.pan_url, zuggi_users.pan_url),
            aadhaar_url=COALESCE(excluded.aadhaar_url, zuggi_users.aadhaar_url),
            kyc_status=excluded.kyc_status,
            kyc_rejection_reason=excluded.kyc_rejection_reason,
            has_unpaid_commission=excluded.has_unpaid_commission,
            pending_commission_amount=excluded.pending_commission_amount,
            fcm_token=COALESCE(excluded.fcm_token, zuggi_users.fcm_token),
            last_login_at=COALESCE(excluded.last_login_at, zuggi_users.last_login_at),
            last_seen_at=COALESCE(excluded.last_seen_at, zuggi_users.last_seen_at),
            data=excluded.data,
            updated_at=excluded.updated_at`,
          [
            jsonbData.id,
            String(jsonbData.name || 'User'),
            normalizePhoneForStorage(jsonbData.phone),
            jsonbData.email || null,
            jsonbData.role,
            jsonbData.designation || null,
            jsonbData.permissions ? JSON.stringify(jsonbData.permissions) : null,
            jsonbData.isBlocked ? 1 : 0,
            sanitizeExternalDocUrl(jsonbData.selfieUrl),
            sanitizeExternalDocUrl(jsonbData.dlUrl),
            sanitizeExternalDocUrl(jsonbData.panUrl),
            sanitizeExternalDocUrl(jsonbData.aadhaarUrl),
            normalizeKycStatusLower(jsonbData.kycStatus ?? jsonbData.kyc_status, Boolean(jsonbData.isVerified)),
            jsonbData.kycRejectionReason || null,
            jsonbData.hasUnpaidCommission ? 1 : 0,
            Number(jsonbData.pendingCommissionAmount || 0),
            jsonbData.fcmToken || null,
            jsonbData.last_login_at || null,
            jsonbData.last_seen_at || null,
            JSON.stringify(jsonbData),
            jsonbData.created_at,
            now
          ]
        );
        if (!res.ok) return res;
      } else if (table === 'zuggi_vehicles') {
        const normalizedReg = normalizeVehicleNumber(
          rec.registrationNumber || rec.vehicleNumber || rec.registration_number
        );
        if (!normalizedReg) {
          return { ok: false, error: 'INVALID_VEHICLE: Vehicle registration number is required (e.g., AS01DH3748).' };
        }
        if (!isValidVehicleNumber(normalizedReg)) {
          return { ok: false, error: `INVALID_VEHICLE: ${VEHICLE_NUMBER_FORMAT_ERROR}` };
        }
        const recId = String(rec.id || generateEntityUuid());
        const dup = await findDuplicateVehicleByRegNumber(normalizedReg, [recId]);
        if (dup) {
          return { ok: false, error: `DUPLICATE_VEHICLE: Vehicle ${normalizedReg} is already registered on Zuggi.` };
        }
        const cleanVeh = stripBase64FromRecord({
          ...rec,
          id: recId,
          registrationNumber: normalizedReg,
          vehicleNumber: normalizedReg
        });
        const res = await d1Run(
          `INSERT INTO zuggi_vehicles (
            id, owner_id, registration_number, vehicle_number, vehicle_type,
            capacity_tons, assigned_driver_id, rc_url, insurance_url, fitness_url,
            verification_status, kyc_rejection_reason, is_online, is_available,
            data, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            owner_id=excluded.owner_id,
            registration_number=excluded.registration_number,
            vehicle_number=excluded.vehicle_number,
            vehicle_type=excluded.vehicle_type,
            capacity_tons=excluded.capacity_tons,
            assigned_driver_id=excluded.assigned_driver_id,
            rc_url=COALESCE(excluded.rc_url, zuggi_vehicles.rc_url),
            insurance_url=COALESCE(excluded.insurance_url, zuggi_vehicles.insurance_url),
            fitness_url=COALESCE(excluded.fitness_url, zuggi_vehicles.fitness_url),
            verification_status=excluded.verification_status,
            kyc_rejection_reason=excluded.kyc_rejection_reason,
            is_online=excluded.is_online,
            is_available=excluded.is_available,
            data=excluded.data,
            updated_at=excluded.updated_at`,
          [
            recId,
            String(cleanVeh.ownerId || ''),
            normalizedReg,
            normalizedReg,
            String(cleanVeh.category || cleanVeh.vehicleType || ''),
            Number(cleanVeh.capacityTons || (cleanVeh.capacityKg ? Number(cleanVeh.capacityKg) / 1000 : 0)),
            cleanVeh.assignedDriverId || null,
            sanitizeExternalDocUrl(cleanVeh.rcUrl),
            sanitizeExternalDocUrl(cleanVeh.insuranceUrl),
            sanitizeExternalDocUrl(cleanVeh.fitnessUrl),
            isAdmin ? String(cleanVeh.verificationStatus || 'pending') : 'pending',
            cleanVeh.kycRejectionReason || cleanVeh.rejectionReason || null,
            cleanVeh.isOnline ? 1 : 0,
            cleanVeh.isAvailable !== false ? 1 : 0,
            JSON.stringify(cleanVeh),
            cleanVeh.createdAt || now,
            now
          ]
        );
        if (!res.ok) return res;
      } else if (table === 'zuggi_loads') {
        const cleanLoad = stripBase64FromRecord(rec);
        const loadId = String(cleanLoad.id || generateEntityUuid());
        const res = await d1Run(
          `INSERT INTO zuggi_loads (
            id, customer_id, status, pickup_city, delivery_city,
            pickup_lat, pickup_lng, drop_lat, drop_lng, weight_kg,
            freight_amount, receiver_name, receiver_phone, delivery_otp,
            delivery_pod_pin, referral_code, data, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            customer_id=excluded.customer_id,
            status=excluded.status,
            pickup_city=excluded.pickup_city,
            delivery_city=excluded.delivery_city,
            pickup_lat=excluded.pickup_lat,
            pickup_lng=excluded.pickup_lng,
            drop_lat=excluded.drop_lat,
            drop_lng=excluded.drop_lng,
            weight_kg=excluded.weight_kg,
            freight_amount=excluded.freight_amount,
            receiver_name=excluded.receiver_name,
            receiver_phone=excluded.receiver_phone,
            delivery_otp=excluded.delivery_otp,
            delivery_pod_pin=excluded.delivery_pod_pin,
            referral_code=excluded.referral_code,
            data=excluded.data,
            updated_at=excluded.updated_at`,
          [
            loadId,
            String(cleanLoad.customerId || ''),
            String(cleanLoad.status || 'posted'),
            cleanLoad.pickup?.city || null,
            cleanLoad.delivery?.city || null,
            Number.isFinite(Number(cleanLoad.pickup?.lat)) ? Number(cleanLoad.pickup.lat) : null,
            Number.isFinite(Number(cleanLoad.pickup?.lng)) ? Number(cleanLoad.pickup.lng) : null,
            Number.isFinite(Number(cleanLoad.delivery?.lat)) ? Number(cleanLoad.delivery.lat) : null,
            Number.isFinite(Number(cleanLoad.delivery?.lng)) ? Number(cleanLoad.delivery.lng) : null,
            Number(cleanLoad.weightKg || 0),
            Number(cleanLoad.agreedAmountInr || cleanLoad.targetBudgetInr || cleanLoad.estimatedPriceInr || 0),
            cleanLoad.receiverName || cleanLoad.delivery?.contactName || null,
            cleanLoad.receiverPhone || cleanLoad.delivery?.contactPhone || null,
            cleanLoad.deliveryOtp || cleanLoad.deliveryPodPin || null,
            cleanLoad.deliveryPodPin || cleanLoad.deliveryOtp || null,
            cleanLoad.referralCode || null,
            JSON.stringify({ ...cleanLoad, id: loadId }),
            cleanLoad.createdAt || now,
            now
          ]
        );
        if (!res.ok) return res;
      } else if (table === 'zuggi_bids') {
        const cleanBid = stripBase64FromRecord(rec);
        const bidId = String(cleanBid.id || generateEntityUuid());
        const res = await d1Run(
          `INSERT INTO zuggi_bids (
            id, load_id, driver_id, transporter_id, amount, quote_amount_inr, status, data, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            load_id=excluded.load_id,
            driver_id=excluded.driver_id,
            transporter_id=excluded.transporter_id,
            amount=excluded.amount,
            quote_amount_inr=excluded.quote_amount_inr,
            status=excluded.status,
            data=excluded.data,
            updated_at=excluded.updated_at`,
          [
            bidId,
            String(cleanBid.loadId || ''),
            cleanBid.driverId || null,
            String(cleanBid.transporterId || ''),
            Number(cleanBid.quoteAmountInr || cleanBid.amount || 0),
            Number(cleanBid.quoteAmountInr || cleanBid.amount || 0),
            String(cleanBid.status || 'submitted'),
            JSON.stringify({ ...cleanBid, id: bidId }),
            cleanBid.createdAt || now,
            now
          ]
        );
        if (!res.ok) return res;
      } else if (table === 'zuggi_bookings') {
        const cleanBooking = stripBase64FromRecord(rec);
        const bookingId = String(cleanBooking.id || generateEntityUuid());
        const podUrl = sanitizeExternalDocUrl(
          cleanBooking.podPhotoUrl || cleanBooking.podDocumentUrl || cleanBooking.podUrl
        );
        const res = await d1Run(
          `INSERT INTO zuggi_bookings (
            id, load_id, customer_id, transporter_id, driver_id, vehicle_id,
            status, total_agreed_amount_inr, delivery_otp, delivery_pod_pin,
            pod_photo_url, pod_verified, partner_commission_amount,
            partner_commission_settled, commission_utr, commission_settled_at,
            data, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            status=excluded.status,
            total_agreed_amount_inr=excluded.total_agreed_amount_inr,
            pod_photo_url=COALESCE(excluded.pod_photo_url, zuggi_bookings.pod_photo_url),
            pod_verified=excluded.pod_verified,
            partner_commission_amount=excluded.partner_commission_amount,
            partner_commission_settled=excluded.partner_commission_settled,
            commission_utr=excluded.commission_utr,
            commission_settled_at=excluded.commission_settled_at,
            data=excluded.data,
            updated_at=excluded.updated_at`,
          [
            bookingId,
            String(cleanBooking.loadId || ''),
            String(cleanBooking.customerId || ''),
            String(cleanBooking.transporterId || ''),
            cleanBooking.driverId || null,
            cleanBooking.vehicleId || null,
            String(cleanBooking.status || 'assigned'),
            Number(cleanBooking.totalAgreedAmountInr || 0),
            cleanBooking.deliveryOtp || cleanBooking.deliveryPodPin || null,
            cleanBooking.deliveryPodPin || cleanBooking.deliveryOtp || null,
            podUrl,
            cleanBooking.podVerified ? 1 : 0,
            Number(cleanBooking.partnerCommissionAmount || cleanBooking.platformCommissionInr || 0),
            cleanBooking.partnerCommissionSettled ? 1 : 0,
            cleanBooking.commissionUtr || cleanBooking.driverCommissionUtr || null,
            cleanBooking.commissionSettledAt || null,
            JSON.stringify({ ...cleanBooking, id: bookingId, ...(podUrl ? { podPhotoUrl: podUrl, podUrl } : {}) }),
            cleanBooking.createdAt || now,
            now
          ]
        );
        if (!res.ok) return res;
      } else if (table === 'zuggi_support_tickets') {
        const cleanTicket = stripBase64FromRecord(rec);
        const ticketId = String(cleanTicket.id || generateEntityUuid());
        const res = await d1Run(
          `INSERT INTO zuggi_support_tickets (id, user_id, status, data, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             status=excluded.status,
             data=excluded.data,
             updated_at=excluded.updated_at`,
          [
            ticketId,
            String(cleanTicket.userId || ''),
            String(cleanTicket.status || 'open'),
            JSON.stringify({ ...cleanTicket, id: ticketId }),
            cleanTicket.createdAt || now,
            now
          ]
        );
        if (!res.ok) return res;
      }
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'D1 upsert failed' };
  }
}

export async function findSupabaseUserById(userId: string): Promise<any | null> {
  if (!userId) return null;
  const row = await d1First('SELECT * FROM zuggi_users WHERE id = ? LIMIT 1', [String(userId).trim()]);
  return row ? mergeUserRowFromSupabase(row) : null;
}

export async function findSupabaseVehicleById(vehicleId: string): Promise<any | null> {
  if (!vehicleId) return null;
  const row = await d1First('SELECT * FROM zuggi_vehicles WHERE id = ? LIMIT 1', [String(vehicleId).trim()]);
  return row ? mergeVehicleRowFromSupabase(row) : null;
}

export async function findSupabaseVehiclesByOwner(ownerId: string): Promise<any[]> {
  if (!ownerId) return [];
  const rows = await d1All('SELECT * FROM zuggi_vehicles WHERE owner_id = ? LIMIT 50', [String(ownerId).trim()]);
  return rows.map((r) => mergeVehicleRowFromSupabase(r)).filter(Boolean);
}

export async function findSupabaseUserByPhone(rawPhone: string): Promise<any | null> {
  const cleanTenDigits = extractTenDigits(rawPhone);
  if (!cleanTenDigits || !/^\d{10}$/.test(cleanTenDigits)) return null;
  const rows = await d1All(
    `SELECT * FROM zuggi_users
     WHERE id = ?
        OR phone LIKE ?
        OR REPLACE(REPLACE(REPLACE(REPLACE(phone, ' ', ''), '-', ''), '+91', ''), '+', '') LIKE ?
     LIMIT 25`,
    [`usr_${cleanTenDigits}`, `%${cleanTenDigits}`, `%${cleanTenDigits}`]
  );
  const candidates = rows
    .map((r) => mergeUserRowFromSupabase(r))
    .filter(
      (u): u is Record<string, any> =>
        Boolean(u && (extractTenDigits(u.phone) === cleanTenDigits || u.id === `usr_${cleanTenDigits}`))
    );

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const scoreDiff = rankUserCandidate(b, cleanTenDigits) - rankUserCandidate(a, cleanTenDigits);
    if (scoreDiff !== 0) return scoreDiff;
    const tA = Date.parse(String(a.updatedAt || a.createdAt || '')) || 0;
    const tB = Date.parse(String(b.updatedAt || b.createdAt || '')) || 0;
    return tB - tA;
  });
  return candidates[0];
}

export async function findSupabaseBookingById(bookingId: string): Promise<any | null> {
  const safeId = String(bookingId || '').trim();
  if (!safeId) return null;
  const row = await d1First<{ data: string }>('SELECT data FROM zuggi_bookings WHERE id = ? LIMIT 1', [safeId]);
  return row ? parseJsonSafe(row.data, null) : null;
}

export async function listSupabaseLoads(limit = 300): Promise<Array<{ data: any; updated_at?: string }>> {
  const rows = await d1All<{ data: string; updated_at?: string }>(
    'SELECT data, updated_at FROM zuggi_loads ORDER BY updated_at DESC LIMIT ?',
    [limit]
  );
  return rows
    .map((r) => ({ data: parseJsonSafe(r.data, null), updated_at: r.updated_at }))
    .filter((r) => r.data && r.data.id);
}

export async function findSupabaseLoadById(loadId: string): Promise<{ data: any; updated_at?: string } | null> {
  const safeId = String(loadId || '').trim();
  if (!safeId) return null;
  const row = await d1First<{ data: string; updated_at?: string }>(
    'SELECT data, updated_at FROM zuggi_loads WHERE id = ? LIMIT 1',
    [safeId]
  );
  if (!row) return null;
  const parsed = parseJsonSafe(row.data, null);
  return parsed ? { data: parsed, updated_at: row.updated_at } : null;
}

export async function listSupabaseTableData(table: SupabaseSyncTable, limit = 500): Promise<any[]> {
  if (!ALLOWED_SYNC_TABLES.has(table)) return [];
  const rows = await d1All(`SELECT * FROM ${table} ORDER BY updated_at DESC LIMIT ?`, [limit]);
  if (table === 'zuggi_users') {
    return rows.map((r) => mergeUserRowFromSupabase(r)).filter(Boolean);
  }
  if (table === 'zuggi_vehicles') {
    return rows.map((r) => mergeVehicleRowFromSupabase(r)).filter(Boolean);
  }
  return rows.map((r: any) => parseJsonSafe(r.data, null)).filter((item: any) => item && item.id);
}

export async function persistTripToSupabase(trip: Record<string, any>): Promise<{ ok: boolean; id?: string; error?: string }> {
  const nowIso = new Date().toISOString();
  const tripId = String(trip.id || generateEntityUuid());
  const cleanTrip = stripBase64FromRecord({ ...trip, id: tripId, updated_at: nowIso });
  const res = await d1Run(
    `INSERT INTO zuggi_trips (
      id, load_id, booking_id, assigned_vehicle_id, assigned_driver_id,
      status, tracking_token, latest_lat, latest_lng,
      geofence_overridden, geofence_override_reason, data, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      status=excluded.status,
      latest_lat=excluded.latest_lat,
      latest_lng=excluded.latest_lng,
      geofence_overridden=excluded.geofence_overridden,
      geofence_override_reason=excluded.geofence_override_reason,
      data=excluded.data,
      updated_at=excluded.updated_at`,
    [
      tripId,
      cleanTrip.load_id || '',
      cleanTrip.booking_id || '',
      cleanTrip.assigned_vehicle_id || '',
      cleanTrip.assigned_driver_id || '',
      cleanTrip.status || 'ASSIGNED',
      cleanTrip.tracking_token || '',
      cleanTrip.latest_ping?.lat ?? null,
      cleanTrip.latest_ping?.lng ?? null,
      cleanTrip.geofence_overridden ? 1 : 0,
      cleanTrip.geofence_override_reason || null,
      JSON.stringify(cleanTrip),
      cleanTrip.created_at || nowIso,
      nowIso
    ]
  );
  return res.ok ? { ok: true, id: tripId } : { ok: false, id: tripId, error: res.error };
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
  if (!pings || pings.length === 0) return;
  for (const p of pings) {
    await d1Run(
      `INSERT INTO zuggi_location_pings (id, trip_id, lat, lng, speed, heading, battery_level, is_buffered, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        generateEntityUuid(),
        tripId,
        p.lat,
        p.lng,
        p.speed,
        p.heading || 0,
        p.battery_level ?? 100,
        p.is_buffered ? 1 : 0,
        p.recorded_at || new Date().toISOString()
      ]
    );
  }
}

export async function loadTripFromSupabase(tripIdOrLoadId: string): Promise<any | null> {
  const safeId = String(tripIdOrLoadId || '').trim();
  if (!safeId) return null;
  const row = await d1First<{ data: string }>(
    'SELECT data FROM zuggi_trips WHERE id = ? OR load_id = ? LIMIT 1',
    [safeId, safeId]
  );
  if (!row) return null;
  const trip = parseJsonSafe<Record<string, any>>(row.data, null as any);
  if (!trip) return null;

  const pingRows = await d1All(
    'SELECT trip_id, lat, lng, speed, heading, battery_level, is_buffered, recorded_at FROM zuggi_location_pings WHERE trip_id = ? ORDER BY recorded_at ASC LIMIT 100',
    [trip.id]
  );
  if (pingRows.length > 0) {
    trip.history = pingRows;
    trip.latest_ping = pingRows[pingRows.length - 1];
  }
  return trip;
}

export const supabaseRouter = express.Router();

supabaseRouter.get('/status', async (_req, res) => {
  const configured = isSupabaseConfigured();
  if (!configured) {
    return res.json({ success: true, configured: false, connected: false, tablesReady: false });
  }
  try {
    await d1All('SELECT id FROM zuggi_loads LIMIT 1');
    return res.json({ success: true, configured: true, connected: true, tablesReady: true });
  } catch {
    return res.json({ success: true, configured: true, connected: true, tablesReady: false });
  }
});

supabaseRouter.get('/bootstrap', async (req, res) => {
  if (!isSupabaseConfigured()) {
    return res.json({ success: true, configured: false, tablesReady: false, data: null });
  }

  const isAdmin = verifyAdminTokenFromReq(req);
  const callerSession = !isAdmin ? verifyUserTokenFromReq(req) : null;
  const callerId = callerSession?.userId || '';
  const callerPhone10 = callerSession?.phone10 || '';
  const needsPrivateTables = isAdmin || Boolean(callerSession);

  try {
    const [rawUsers, rawVehicles, rawLoads, rawQuotes, rawBookings, rawTickets] = await Promise.all([
      needsPrivateTables ? listSupabaseTableData('zuggi_users', 500) : Promise.resolve([]),
      listSupabaseTableData('zuggi_vehicles', 500),
      listSupabaseTableData('zuggi_loads', 500),
      needsPrivateTables ? listSupabaseTableData('zuggi_bids', 500) : Promise.resolve([]),
      needsPrivateTables ? listSupabaseTableData('zuggi_bookings', 500) : Promise.resolve([]),
      needsPrivateTables ? listSupabaseTableData('zuggi_support_tickets', 500) : Promise.resolve([])
    ]);

    const cleanUsers = rawUsers.filter((r) => r && !isLegacyBotRecord(r));
    const cleanVehicles = rawVehicles.filter((r) => r && !isLegacyBotRecord(r));
    const cleanLoads = rawLoads.filter((r) => r && !isLegacyBotRecord(r));
    const cleanQuotes = rawQuotes.filter((r) => r && !isLegacyBotRecord(r));
    const cleanBookings = rawBookings.filter((r) => r && !isLegacyBotRecord(r));
    const cleanTickets = rawTickets.filter((r) => r && !isLegacyBotRecord(r));

    const isSelfUser = (u: any) =>
      Boolean(
        callerSession &&
          ((callerId && u.id === callerId) || (callerPhone10 && extractTenDigits(u.phone) === callerPhone10))
      );

    const filteredUsers = isAdmin
      ? cleanUsers.map(filterAdminUserFields)
      : callerSession
      ? cleanUsers.map((u: any) => (isSelfUser(u) ? filterSelfUserFields(u) : filterPublicPeerUserFields(u)))
      : [];

    const filteredVehicles = cleanVehicles.map((v: any) =>
      filterVehicleForViewer(v, isAdmin || Boolean(callerId && (v.ownerId === callerId || v.assignedDriverId === callerId)))
    );

    const callerLoadIds = new Set(cleanLoads.filter((l: any) => callerId && l.customerId === callerId).map((l: any) => l.id));

    const filteredBookings = isAdmin
      ? cleanBookings
      : callerSession
      ? cleanBookings.filter((b: any) => b.customerId === callerId || b.transporterId === callerId || b.driverId === callerId)
      : [];

    const callerBookingLoadIds = new Set(filteredBookings.map((b: any) => b.loadId));
    const filteredLoads = cleanLoads.map((l: any) =>
      filterLoadForViewer(l, isAdmin || callerLoadIds.has(l.id) || callerBookingLoadIds.has(l.id))
    );

    const filteredQuotations = isAdmin
      ? cleanQuotes
      : callerSession
      ? cleanQuotes.filter((q: any) => q.transporterId === callerId || q.driverId === callerId || callerLoadIds.has(q.loadId))
      : [];

    const filteredTickets = isAdmin
      ? cleanTickets
      : callerSession
      ? cleanTickets.filter((t: any) => t.userId === callerId)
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
    return res.json({ success: false, configured: true, tablesReady: false, message: 'Database bootstrap query failed.' });
  }
});

supabaseRouter.post('/sync', async (req, res) => {
  if (!isCsrfSafeMutation(req)) {
    return res.status(403).json({ success: false, message: 'Cross-site request blocked.' });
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
    return res.status(401).json({ success: false, ok: false, message: 'Authentication required to sync records.' });
  }

  const list = Array.isArray(records) ? records : record ? [record] : [];
  if (list.length === 0) {
    return res.status(400).json({ success: false, ok: false, message: 'At least one record is required.' });
  }

  const uploadCheck = validateSafeUploadDataUris(list);
  if (!uploadCheck.ok) {
    return res.status(400).json({ success: false, ok: false, message: uploadCheck.reason || 'Invalid file upload.' });
  }

  const result = await upsertSupabaseRecords(table, list, { isAdmin });
  if (!result.ok) {
    const rawError = String(result.error || 'Failed to save record.');
    if (rawError.startsWith('DUPLICATE_VEHICLE:')) {
      return res.status(409).json({ success: false, ok: false, code: 'DUPLICATE_VEHICLE', message: rawError.replace(/^DUPLICATE_VEHICLE:\s*/, '') });
    }
    if (rawError.startsWith('INVALID_VEHICLE:')) {
      return res.status(400).json({ success: false, ok: false, code: 'INVALID_VEHICLE', message: rawError.replace(/^INVALID_VEHICLE:\s*/, '') });
    }
    return res.status(500).json({ success: false, ok: false, error: rawError, message: rawError });
  }

  return res.json({ success: true, ok: true, syncedCount: list.length });
});

export async function findDuplicateVehicleByRegNumber(
  rawRegNo: string,
  excludeVehicleIds: string[] = []
): Promise<{ id: string; ownerId: string; registrationNumber: string } | null> {
  const normalized = normalizeVehicleNumber(rawRegNo);
  if (!normalized) return null;
  const rows = await d1All<{ id: string; owner_id: string; registration_number: string; vehicle_number: string }>(
    'SELECT id, owner_id, registration_number, vehicle_number FROM zuggi_vehicles WHERE registration_number = ? OR vehicle_number = ? LIMIT 5',
    [normalized, normalized]
  );
  for (const r of rows) {
    if (!excludeVehicleIds.includes(String(r.id))) {
      return { id: String(r.id), ownerId: String(r.owner_id || ''), registrationNumber: normalized };
    }
  }
  return null;
}

supabaseRouter.post('/check-vehicle-duplicate', async (req, res) => {
  const normalized = normalizeVehicleNumber(req.body?.registrationNumber || req.body?.vehicleNumber);
  const excludeVehicleId = String(req.body?.excludeVehicleId || '').trim();
  if (!normalized || !isValidVehicleNumber(normalized)) {
    return res.status(400).json({ success: false, valid: false, duplicate: false, normalized, message: VEHICLE_NUMBER_FORMAT_ERROR });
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

supabaseRouter.get('/kyc-documents/user/:id', async (req, res) => {
  const targetId = String(req.params.id || '').trim();
  const user = await findSupabaseUserById(targetId);
  if (!user) return res.status(404).json({ success: false, message: 'User record not found.' });
  return res.json({
    success: true,
    userId: user.id,
    documents: {
      selfieUrl: sanitizeExternalDocUrl(user.selfieUrl) || '',
      dlUrl: sanitizeExternalDocUrl(user.dlUrl) || '',
      panUrl: sanitizeExternalDocUrl(user.panUrl) || '',
      aadhaarUrl: sanitizeExternalDocUrl(user.aadhaarUrl) || '',
      bankProofUrl: sanitizeExternalDocUrl(user.bankProofUrl) || ''
    },
    kycMeta: {
      email: user.email || '',
      city: user.city || '',
      state: user.state || '',
      partnerCode: user.partnerCode || '',
      pan: user.pan || '',
      dlNumber: user.dlNumber || '',
      dlExpiry: user.dlExpiry || '',
      aadhaarNumber: user.aadhaarNumber || '',
      aadhaarLast4: user.aadhaarLast4 || '',
      rcNumber: user.rcNumber || '',
      kycDocStatuses: user.kycDocStatuses,
      kycDocNotes: user.kycDocNotes,
      bankDetails: user.bankDetails
    }
  });
});

supabaseRouter.get('/kyc-documents/vehicle/:id', async (req, res) => {
  const targetId = String(req.params.id || '').trim();
  const veh = await findSupabaseVehicleById(targetId);
  if (!veh) return res.status(404).json({ success: false, message: 'Vehicle record not found.' });
  return res.json({
    success: true,
    vehicleId: veh.id,
    documents: {
      rcUrl: sanitizeExternalDocUrl(veh.rcUrl) || '',
      insuranceUrl: sanitizeExternalDocUrl(veh.insuranceUrl) || '',
      fitnessUrl: sanitizeExternalDocUrl(veh.fitnessUrl) || ''
    },
    vehicleMeta: {
      modelName: veh.modelName || '',
      bodyType: veh.bodyType || '',
      permitType: veh.permitType || '',
      driverName: veh.driverName || '',
      driverPhone: veh.driverPhone || ''
    }
  });
});

const FCM_DRIVER_ROLES = ['driver', 'vehicle_owner', 'fleet_partner', 'transporter'];

export async function saveUserFcmTokenInSupabase(userId: string, fcmToken: string) {
  return d1Run('UPDATE zuggi_users SET fcm_token = ?, updated_at = ? WHERE id = ?', [
    String(fcmToken).trim(),
    new Date().toISOString(),
    String(userId).trim()
  ]);
}

export async function touchUserActivityInSupabase(params: {
  userId?: string | null;
  phone?: string | null;
  updateLogin?: boolean;
  timestamp?: string;
}) {
  const now = params.timestamp || new Date().toISOString();
  const safeUserId = String(params.userId || '').trim();
  const phone10 = extractTenDigits(params.phone);
  let targetId = safeUserId;
  if (!targetId && phone10) {
    const u = await findSupabaseUserByPhone(phone10);
    if (u?.id) targetId = String(u.id);
  }
  if (!targetId) return { ok: false, error: 'User not found' };

  if (params.updateLogin) {
    await d1Run('UPDATE zuggi_users SET last_login_at = ?, last_seen_at = ?, updated_at = ? WHERE id = ?', [now, now, now, targetId]);
  } else {
    await d1Run('UPDATE zuggi_users SET last_seen_at = ?, updated_at = ? WHERE id = ?', [now, now, targetId]);
  }
  return { ok: true, ...(params.updateLogin ? { lastLoginAt: now } : {}), lastSeenAt: now };
}

export async function getDriverFcmTokensFromSupabase(): Promise<string[]> {
  const rows = await d1All<{ fcm_token: string; role: string; is_blocked: number }>(
    'SELECT fcm_token, role, is_blocked FROM zuggi_users WHERE fcm_token IS NOT NULL AND is_blocked = 0'
  );
  return rows
    .filter((r) => FCM_DRIVER_ROLES.includes(String(r.role || '').toLowerCase()) && r.fcm_token)
    .map((r) => String(r.fcm_token).trim());
}

export async function getUserFcmTokenFromSupabase(targetUserId: string): Promise<string | null> {
  const row = await d1First<{ fcm_token: string }>('SELECT fcm_token FROM zuggi_users WHERE id = ? LIMIT 1', [
    String(targetUserId || '').trim()
  ]);
  return row?.fcm_token || null;
}

export async function clearStaleFcmTokensInSupabase(staleTokens: string[]): Promise<void> {
  for (const tok of staleTokens) {
    if (tok) {
      await d1Run('UPDATE zuggi_users SET fcm_token = NULL WHERE fcm_token = ?', [tok]);
    }
  }
}
