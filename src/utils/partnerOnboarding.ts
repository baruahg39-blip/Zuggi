import type { User, UserRole, VehicleCategoryType } from '../types';
import { ZUGGI_ADMIN_WHATSAPP } from '../constants/whatsapp';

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
 * Authoritative verification check: accepts both canonical `VERIFIED` and legacy `APPROVED`
 * while ensuring rejected or blocked accounts never pass the gate.
 */
export function isPartnerKycVerified(user?: User | null): boolean {
  if (!user || !isPartnerUserRole(user.role)) return false;
  if (user.isBlocked) return false;
  const kyc = String(user.kycStatus || user.kyc_status || '').trim().toUpperCase();
  if (kyc === 'REJECTED' || user.accountStatus === 'rejected') return false;
  return (
    kyc === 'VERIFIED' ||
    kyc === 'APPROVED' ||
    user.accountStatus === 'verified' ||
    user.isVerified === true
  );
}

export function isPartnerKycRejected(user?: User | null): boolean {
  if (!user) return false;
  const kyc = String(user.kycStatus || user.kyc_status || '').trim().toUpperCase();
  return kyc === 'REJECTED' || user.accountStatus === 'rejected';
}

export function isPartnerKycPending(user?: User | null): boolean {
  if (!user || !isPartnerUserRole(user.role)) return false;
  if (isPartnerKycVerified(user) || isPartnerKycRejected(user)) return false;
  const kyc = String(user.kycStatus || user.kyc_status || '').trim().toUpperCase();
  return Boolean(user.onboardingCompleted) && (kyc === 'PENDING' || kyc === '');
}

/**
 * Returns true whenever a signed-in partner must be routed into the Swiggy/Shipsy-style
 * Device Permissions + 6-Step Onboarding Wizard or Verification Status screen instead of
 * the Live Load Board / Bidding dashboard.
 */
export function shouldGatePartnerOnboarding(user?: User | null): boolean {
  if (!user || !isPartnerUserRole(user.role)) return false;
  if (!isPartnerKycVerified(user)) return true;
  if (user.onboardingCompleted === false) return true;
  return false;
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
