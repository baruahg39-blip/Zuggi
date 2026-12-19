import type { User, UserRole, VehicleCategoryType } from '../types';
import { ZUGGI_ADMIN_WHATSAPP } from '../constants/whatsapp';
import { normalizeVehicleNumber } from './vehicleNumber';

export const PARTNER_OPERATING_HUBS = [
  'Guwahati',
  'Dibrugarh',
  'Jorhat',
  'Silchar',
  'Agartala',
  'Dimapur',
  'Shillong',
  'Kolkata',
  'Other'
] as const;

export const PARTNER_POPULAR_ROUTES = [
  'Guwahati ↔ Dibrugarh',
  'Guwahati ↔ Jorhat',
  'Guwahati ↔ Silchar',
  'Guwahati ↔ Agartala',
  'Guwahati ↔ Dimapur',
  'Guwahati ↔ Shillong',
  'Guwahati ↔ Kolkata',
  'Guwahati ↔ Tinsukia',
  'Guwahati ↔ Nagaon',
  'Guwahati ↔ Tezpur'
] as const;

export interface PartnerVehicleTypeOption {
  label: string;
  category: VehicleCategoryType;
  defaultTons: number;
  bodyType: 'open' | 'closed_container' | 'tarpaulin' | 'refrigerated' | 'flatbed';
}

export const PARTNER_VEHICLE_TYPES: PartnerVehicleTypeOption[] = [
  { label: 'Tata Ace', category: 'tata_ace', defaultTons: 1.0, bodyType: 'open' },
  { label: 'Pickup 8ft', category: 'bolero_pickup', defaultTons: 1.7, bodyType: 'open' },
  { label: '14ft', category: 'eicher_14ft', defaultTons: 4.0, bodyType: 'open' },
  { label: '17ft', category: 'eicher_17ft', defaultTons: 6.5, bodyType: 'open' },
  { label: '19ft', category: 'eicher_17ft', defaultTons: 8.0, bodyType: 'open' },
  { label: '22ft', category: 'truck_20ft', defaultTons: 10.0, bodyType: 'open' },
  { label: '6-Wheeler', category: 'truck_20ft', defaultTons: 9.0, bodyType: 'open' },
  { label: '10-Wheeler', category: 'container_32ft', defaultTons: 16.0, bodyType: 'open' },
  { label: 'Trailer', category: 'trailer_40ft', defaultTons: 25.0, bodyType: 'flatbed' }
];

export function isPartnerUserRole(role?: UserRole | string | null): boolean {
  const normalized = String(role || '').trim().toLowerCase();
  return (
    normalized === 'driver' ||
    normalized === 'vehicle_owner' ||
    normalized === 'transporter' ||
    normalized === 'fleet_partner'
  );
}

/**
 * Normalizes any Indian mobile number string (+91, spaces, dashes, brackets)
 * to its canonical 10-digit form, or empty string if invalid.
 */
export function normalizePartnerPhone10(raw?: string | null): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  if (digits.length > 10) {
    digits = digits.slice(-10);
  }
  return digits.length === 10 ? digits : '';
}

const VERIFIED_PARTNER_STATUSES = new Set(['VERIFIED', 'APPROVED', 'ACTIVE']);
const SUBMITTED_PARTNER_STATUSES = new Set([
  'UNDER_REVIEW',
  'PENDING_REVIEW',
  'SUBMITTED'
]);
const INCOMPLETE_PARTNER_STATUSES = new Set(['NOT_STARTED', 'DRAFT', 'INCOMPLETE']);

function readNormalizedPartnerStatuses(user?: User | null): string[] {
  if (!user) return [];
  const raw = [
    user.kycStatus,
    user.kyc_status,
    user.accountStatus,
    (user as any).status,
    (user as any).verificationStatus,
    (user as any).verification_status
  ];
  return raw
    .map((v) => String(v || '').trim().toUpperCase())
    .filter(Boolean);
}

function isOnboardingCompletedFlag(user?: User | null): boolean {
  if (!user) return false;
  return user.onboardingCompleted === true || user.onboarding_completed === true;
}

/**
 * Authoritative verification check: accepts canonical `VERIFIED`, `APPROVED`, and `ACTIVE`
 * while ensuring rejected or blocked accounts never pass the gate.
 */
export function isPartnerKycVerified(user?: User | null): boolean {
  if (!user || !isPartnerUserRole(user.role)) return false;
  if (user.isBlocked) return false;
  const statuses = readNormalizedPartnerStatuses(user);
  if (statuses.includes('REJECTED')) return false;
  return (
    statuses.some((s) => VERIFIED_PARTNER_STATUSES.has(s)) ||
    user.isVerified === true
  );
}

export function isPartnerKycRejected(user?: User | null): boolean {
  if (!user) return false;
  const statuses = readNormalizedPartnerStatuses(user);
  return statuses.includes('REJECTED');
}

export function isPartnerKycPending(user?: User | null): boolean {
  if (!user || !isPartnerUserRole(user.role)) return false;
  if (isPartnerKycVerified(user) || isPartnerKycRejected(user)) return false;
  const statuses = readNormalizedPartnerStatuses(user);
  if (statuses.some((s) => SUBMITTED_PARTNER_STATUSES.has(s))) return true;
  return isOnboardingCompletedFlag(user) && (statuses.includes('PENDING') || statuses.length === 0);
}

/**
 * Returns true if the partner's Supabase record confirms they have already been
 * verified/approved/active, submitted for review, or completed onboarding.
 */
export function isPartnerDashboardEligible(user?: User | null): boolean {
  if (!user || !isPartnerUserRole(user.role)) return false;
  if (isPartnerKycVerified(user)) return true;
  if (isPartnerKycRejected(user)) return false;
  if (isOnboardingCompletedFlag(user)) return true;
  const statuses = readNormalizedPartnerStatuses(user);
  return statuses.some(
    (s) => VERIFIED_PARTNER_STATUSES.has(s) || SUBMITTED_PARTNER_STATUSES.has(s)
  );
}

/**
 * Returns true ONLY when a partner genuinely needs the Onboarding Wizard:
 * - record does not exist, or
 * - status is incomplete (`NOT_STARTED`, `DRAFT`, empty) with `onboarding_completed !== true`, or
 * - KYC was explicitly `REJECTED` and needs re-submission.
 *
 * Partners with `VERIFIED`, `APPROVED`, `ACTIVE`, `UNDER_REVIEW`, `PENDING_REVIEW`,
 * `SUBMITTED`, or `onboarding_completed === true` are ALWAYS routed straight to the
 * Partner Dashboard.
 */
export function shouldGatePartnerOnboarding(user?: User | null): boolean {
  if (!user || !isPartnerUserRole(user.role)) return false;
  if (isPartnerDashboardEligible(user)) return false;
  if (isPartnerKycRejected(user)) return true;
  const statuses = readNormalizedPartnerStatuses(user);
  if (statuses.some((s) => INCOMPLETE_PARTNER_STATUSES.has(s))) return true;
  return true;
}

/**
 * Generates a unique human-readable Partner ID (`ZUG-PRT-XXXX`, 1000–9999).
 * Uses a stable hash of phone/userId when provided so the same partner gets a consistent code,
 * and increments cleanly if colliding with any existing code.
 */
export function generatePartnerCode(seed?: string, existingCodes?: Iterable<string>): string {
  const used = new Set<string>();
  if (existingCodes) {
    for (const c of existingCodes) {
      if (c) used.add(c.trim().toUpperCase());
    }
  }

  let baseNum = 1000 + Math.floor(Math.random() * 9000);
  if (seed && seed.trim()) {
    const clean = seed.trim();
    let hash = 2166136261;
    for (let i = 0; i < clean.length; i++) {
      hash ^= clean.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    baseNum = 1000 + (Math.abs(hash) % 9000);
  }

  for (let offset = 0; offset < 9000; offset++) {
    const num = 1000 + ((baseNum - 1000 + offset) % 9000);
    const candidate = `ZUG-PRT-${num}`;
    if (!used.has(candidate)) {
      return candidate;
    }
  }
  return `ZUG-PRT-${baseNum}`;
}

export function resolveDisplayPartnerId(user?: Partial<User> | null): string {
  if (!user) return 'ZUG-PRT-0000';
  const existing = String(user.partnerCode || '').trim().toUpperCase();
  if (/^ZUG-PRT-\d{4,}$/.test(existing)) return existing;
  const digits = String(user.phone || '').replace(/\D/g, '').slice(-10);
  return generatePartnerCode(digits || user.id || 'partner');
}

export function getPartnerSupportWhatsAppUrl(user: Partial<User>): string {
  const partnerCode = resolveDisplayPartnerId(user);
  const msg = [
    '*ZUGGI PARTNER VERIFICATION SUPPORT*',
    `Partner ID: ${partnerCode}`,
    `Name: ${user.name || 'Partner'}`,
    `Mobile: ${user.phone || '—'}`,
    `Status: ${user.kycStatus || 'PENDING'}`,
    'Hi Zuggi Team, I need help with my Partner KYC verification.'
  ].join('\n');
  return `https://wa.me/${ZUGGI_ADMIN_WHATSAPP}?text=${encodeURIComponent(msg)}`;
}

/**
 * Safely validates and compresses an uploaded image (blocks SVG/HTML payloads)
 * into a clean JPEG data URI suitable for syncing to Supabase JSONB.
 */
export async function compressImageFileToDataUrl(
  file: File,
  maxDimension = 1200,
  quality = 0.78
): Promise<string> {
  const mime = String(file.type || '').toLowerCase();
  if (
    !mime.startsWith('image/') ||
    mime.includes('svg') ||
    mime.includes('html') ||
    mime.includes('xml')
  ) {
    throw new Error('Please upload a valid JPG, PNG, or WebP photo.');
  }
  if (file.size > 8 * 1024 * 1024) {
    throw new Error('Image must be smaller than 8 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read selected file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });

  // Compress via canvas so documents stay crisp while remaining fast to sync
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image file.'));
      el.src = rawDataUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return rawDataUrl;
  }
}

export interface NormalizedPartnerKycFields {
  dlNumber: string;
  dlExpiry: string;
  aadhaarNumber: string;
  pan: string;
  rcNumber: string;
  dlUrl: string;
  panUrl: string;
  aadhaarUrl: string;
  selfieUrl: string;
  rcUrl: string;
}

function firstNonEmptyString(...values: Array<unknown>): string {
  for (const val of values) {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed.length > 0 && trimmed.toLowerCase() !== 'undefined' && trimmed.toLowerCase() !== 'null') {
        return trimmed;
      }
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      const str = String(val).trim();
      if (str.length > 0) return str;
    }
  }
  return '';
}

/**
 * Resolves partner KYC identifiers & document URLs reliably across canonical keys,
 * legacy snake_case/alias keys, and nested Supabase JSONB `data` objects so
 * partner-entered DL/PAN/Aadhaar numbers never appear blank in Admin views.
 */
export function extractPartnerKycFields(raw: any, vehicle?: any): NormalizedPartnerKycFields {
  const src = raw && typeof raw === 'object' ? raw : {};
  const nested = src.data && typeof src.data === 'object' ? src.data : {};
  const kycObj = src.kyc && typeof src.kyc === 'object' ? src.kyc : {};
  const nestedKyc = nested.kyc && typeof nested.kyc === 'object' ? nested.kyc : {};
  const veh = vehicle && typeof vehicle === 'object' ? vehicle : {};
  const vehNested = veh.data && typeof veh.data === 'object' ? veh.data : {};

  const dlNumber = firstNonEmptyString(
    src.dlNumber,
    src.dl_number,
    src.dlNo,
    src.dl_no,
    src.drivingLicense,
    src.driving_license,
    src.drivingLicenseNumber,
    src.driving_license_number,
    src.licenseNumber,
    src.license_number,
    kycObj.dlNumber,
    kycObj.dlNo,
    kycObj.drivingLicense,
    nested.dlNumber,
    nested.dl_number,
    nested.dlNo,
    nested.dl_no,
    nested.drivingLicense,
    nested.driving_license,
    nested.drivingLicenseNumber,
    nested.driving_license_number,
    nested.licenseNumber,
    nestedKyc.dlNumber,
    nestedKyc.dlNo
  ).toUpperCase();

  const dlExpiry = firstNonEmptyString(
    src.dlExpiry,
    src.dl_expiry,
    src.drivingLicenseExpiry,
    kycObj.dlExpiry,
    nested.dlExpiry,
    nested.dl_expiry,
    nested.drivingLicenseExpiry,
    nestedKyc.dlExpiry
  );

  const rawAadhaar = firstNonEmptyString(
    src.aadhaarNumber,
    src.aadhaar_number,
    src.aadhaarNo,
    src.aadhaar_no,
    src.aadharNumber,
    src.aadhar_number,
    src.aadharNo,
    src.aadhar_no,
    src.aadhaar,
    src.aadhar,
    kycObj.aadhaarNumber,
    kycObj.aadhaarNo,
    kycObj.aadharNumber,
    nested.aadhaarNumber,
    nested.aadhaar_number,
    nested.aadhaarNo,
    nested.aadhaar_no,
    nested.aadharNumber,
    nested.aadhar_number,
    nested.aadharNo,
    nested.aadhar_no,
    nested.aadhaar,
    nested.aadhar,
    nestedKyc.aadhaarNumber,
    nestedKyc.aadhaarNo
  );

  const pan = firstNonEmptyString(
    src.pan,
    src.panNumber,
    src.pan_number,
    src.panNo,
    src.pan_no,
    kycObj.pan,
    kycObj.panNumber,
    nested.pan,
    nested.panNumber,
    nested.pan_number,
    nested.panNo,
    nested.pan_no,
    nestedKyc.pan,
    nestedKyc.panNumber
  ).toUpperCase();

  const rcNumber = normalizeVehicleNumber(
    firstNonEmptyString(
      src.rcNumber,
      src.rc_number,
      src.rcNo,
      src.vehicleNumber,
      src.vehicle_number,
      nested.rcNumber,
      nested.rc_number,
      nested.rcNo,
      nested.vehicleNumber,
      veh.registrationNumber,
      veh.vehicleNumber,
      vehNested.registrationNumber,
      vehNested.vehicleNumber
    )
  );

  const dlUrl = firstNonEmptyString(
    src.dlUrl,
    src.dl_url,
    src.drivingLicenseUrl,
    kycObj.dlUrl,
    nested.dlUrl,
    nested.dl_url,
    nested.drivingLicenseUrl,
    nestedKyc.dlUrl
  );

  const panUrl = firstNonEmptyString(
    src.panUrl,
    src.pan_url,
    kycObj.panUrl,
    nested.panUrl,
    nested.pan_url,
    nestedKyc.panUrl
  );

  const aadhaarUrl = firstNonEmptyString(
    src.aadhaarUrl,
    src.aadhaar_url,
    src.aadharUrl,
    src.aadhar_url,
    kycObj.aadhaarUrl,
    nested.aadhaarUrl,
    nested.aadhaar_url,
    nested.aadharUrl,
    nested.aadhar_url,
    nestedKyc.aadhaarUrl
  );

  const selfieUrl = firstNonEmptyString(
    src.selfieUrl,
    src.selfie_url,
    src.profilePhotoUrl,
    src.avatarUrl,
    src.avatar_url,
    kycObj.selfieUrl,
    nested.selfieUrl,
    nested.selfie_url,
    nested.profilePhotoUrl,
    nested.avatarUrl,
    nested.avatar_url,
    nestedKyc.selfieUrl
  );

  const vehDocs = Array.isArray(veh.documents) ? veh.documents : [];
  const rcDocFromArray = vehDocs.find((d: any) => d?.type === 'rc')?.documentUrl;
  const rcUrl = firstNonEmptyString(
    veh.rcUrl,
    veh.rc_url,
    rcDocFromArray,
    vehNested.rcUrl,
    src.rcUrl,
    src.rc_url,
    nested.rcUrl,
    nested.rc_url
  );

  return {
    dlNumber,
    dlExpiry,
    aadhaarNumber: rawAadhaar,
    pan,
    rcNumber,
    dlUrl,
    panUrl,
    aadhaarUrl,
    selfieUrl,
    rcUrl
  };
}

