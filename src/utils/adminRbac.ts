import { AdminModuleKey, AdminPermissionsMap, User } from '../types';
import {
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_NAME,
  SUPER_ADMIN_PHONE,
  SUPER_ADMIN_PHONE_10
} from '../services/firebase';

export interface AdminNavItem {
  key: AdminModuleKey;
  label: string;
  subtitle: string;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { key: 'dashboard', label: 'Zuggi Dashboard', subtitle: 'Live Dispatch & Load Control' },
  { key: 'customers', label: 'Zuggi Customers', subtitle: 'Shippers & POD Vault' },
  { key: 'partners', label: 'Zuggi Partners', subtitle: 'Fleet, KYC & Commission' },
  { key: 'finance', label: 'Zuggi Finance', subtitle: 'Commission Ledger & Settlements' },
  { key: 'influencer', label: 'Zuggi Influencer', subtitle: 'Referrals & Field Agents' },
  { key: 'supports', label: 'Zuggi Supports', subtitle: 'Issue Resolution' },
  { key: 'reports', label: 'Zuggi Reports', subtitle: 'CSV Exports & Analytics' },
  { key: 'staff_roles', label: 'Staff & Roles', subtitle: 'Super Admin Access Manager' }
];

export type AdminRolePresetName =
  | 'Super Admin'
  | 'Operations & Dispatch'
  | 'KYC & Fleet Officer'
  | 'Finance & Recovery'
  | 'Support Executive';

export const ADMIN_ROLE_PRESETS: Record<
  AdminRolePresetName,
  { description: string; permissions: AdminPermissionsMap }
> = {
  'Super Admin': {
    description: 'Full unrestricted access across all 8 operations, finance, KYC, reports, and staff role controls.',
    permissions: {
      dashboard: { view: true, edit: true },
      customers: { view: true, edit: true },
      partners: { view: true, edit: true },
      finance: { view: true, edit: true },
      influencer: { view: true, edit: true },
      supports: { view: true, edit: true },
      reports: { view: true, edit: true },
      staff_roles: { view: true, edit: true }
    }
  },
  'Operations & Dispatch': {
    description: 'Manage live loads, WhatsApp load posting, partner assignment, trip status, and customer coordination.',
    permissions: {
      dashboard: { view: true, edit: true },
      customers: { view: true, edit: true },
      partners: { view: true, edit: false },
      finance: { view: false, edit: false },
      influencer: { view: false, edit: false },
      supports: { view: true, edit: true },
      reports: { view: true, edit: false },
      staff_roles: { view: false, edit: false }
    }
  },
  'KYC & Fleet Officer': {
    description: 'Verify RC, DL, PAN, Aadhaar, profile photos, bank details, and approve/reject partner onboarding.',
    permissions: {
      dashboard: { view: true, edit: false },
      customers: { view: false, edit: false },
      partners: { view: true, edit: true },
      finance: { view: false, edit: false },
      influencer: { view: false, edit: false },
      supports: { view: true, edit: false },
      reports: { view: true, edit: false },
      staff_roles: { view: false, edit: false }
    }
  },
  'Finance & Recovery': {
    description: 'Track Zuggi commission collections, send WhatsApp payment reminders, settle UTRs, and manage influencer payouts.',
    permissions: {
      dashboard: { view: true, edit: false },
      customers: { view: true, edit: false },
      partners: { view: true, edit: true },
      finance: { view: true, edit: true },
      influencer: { view: true, edit: true },
      supports: { view: false, edit: false },
      reports: { view: true, edit: true },
      staff_roles: { view: false, edit: false }
    }
  },
  'Support Executive': {
    description: 'Resolve shipper and driver tickets, inspect live load progress, and assist with POD or route queries.',
    permissions: {
      dashboard: { view: true, edit: false },
      customers: { view: true, edit: false },
      partners: { view: true, edit: false },
      finance: { view: false, edit: false },
      influencer: { view: false, edit: false },
      supports: { view: true, edit: true },
      reports: { view: false, edit: false },
      staff_roles: { view: false, edit: false }
    }
  }
};

export function isPrimarySuperAdminOwner(user?: User | null): boolean {
  const roleStr = String(user?.role || '').toLowerCase();
  if (!user || (roleStr !== 'admin' && roleStr !== 'super_admin')) return false;
  const email = String(user.email || '').trim().toLowerCase();
  const phone10 = String(user.phone || '').replace(/\D/g, '').slice(-10);
  return (
    roleStr === 'super_admin' ||
    email === SUPER_ADMIN_EMAIL.toLowerCase() ||
    user.id === 'owner_baruahg39' ||
    phone10 === SUPER_ADMIN_PHONE_10
  );
}

export function isSuperAdminUser(user?: User | null): boolean {
  return isPrimarySuperAdminOwner(user);
}

export function normalizeSuperAdminIdentity<T extends User | null | undefined>(user: T): T {
  if (!user || !isSuperAdminUser(user)) return user;
  const rawName = String(user.name || '').trim();
  const isStalePlaceholderName =
    !rawName ||
    /g\.?\s*baruah/i.test(rawName) ||
    /^platform owner(\s*\(super admin\))?$/i.test(rawName) ||
    /^zuggi admin$/i.test(rawName);
  return {
    ...user,
    id: user.id || 'owner_baruahg39',
    name: isStalePlaceholderName ? SUPER_ADMIN_NAME : rawName,
    phone: SUPER_ADMIN_PHONE,
    email: SUPER_ADMIN_EMAIL,
    role: 'admin',
    designation: 'Super Admin',
    isVerified: true,
    isBlocked: false
  } as T;
}

export function resolveEffectivePermissions(user?: User | null): AdminPermissionsMap {
  const roleStr = String(user?.role || '').toLowerCase();
  if (!user || (roleStr !== 'admin' && roleStr !== 'super_admin')) {
    return {
      dashboard: { view: false, edit: false },
      customers: { view: false, edit: false },
      partners: { view: false, edit: false },
      finance: { view: false, edit: false },
      influencer: { view: false, edit: false },
      supports: { view: false, edit: false },
      reports: { view: false, edit: false },
      staff_roles: { view: false, edit: false }
    };
  }

  if (isPrimarySuperAdminOwner(user)) {
    return { ...ADMIN_ROLE_PRESETS['Super Admin'].permissions };
  }

  const preset =
    (user.designation && ADMIN_ROLE_PRESETS[user.designation as AdminRolePresetName]?.permissions) ||
    ADMIN_ROLE_PRESETS['Operations & Dispatch'].permissions;

  const raw = user.permissions || {};
  const result = {} as AdminPermissionsMap;
  for (const item of ADMIN_NAV_ITEMS) {
    if (item.key === 'staff_roles') {
      // Strictly restricted to Primary Super Admin (Gunjan Pandit: 9678944132 / baruahg39@gmail.com)
      result.staff_roles = { view: false, edit: false };
      continue;
    }
    const entry = raw[item.key];
    if (entry && typeof entry === 'object') {
      const edit = Boolean(entry.edit);
      const view = Boolean(entry.view || edit);
      result[item.key] = { view, edit };
    } else {
      result[item.key] = { ...preset[item.key] };
    }
  }
  return result;
}

export function canViewModule(user: User | null | undefined, moduleKey: AdminModuleKey): boolean {
  const perms = resolveEffectivePermissions(user);
  return Boolean(perms[moduleKey]?.view);
}

export function canEditModule(user: User | null | undefined, moduleKey: AdminModuleKey): boolean {
  const perms = resolveEffectivePermissions(user);
  return Boolean(perms[moduleKey]?.edit);
}

export function normalizePhoneForWhatsApp(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length > 10 && digits.startsWith('0')) return `91${digits.slice(-10)}`;
  return digits;
}

export function buildDriverTripDispatchWhatsAppUrl(params: {
  driverPhone: string;
  driverName: string;
  loadId: string;
  vehicleReg: string;
  pickupAddress: string;
  pickupLat?: number;
  pickupLng?: number;
  dropAddress: string;
  dropLat?: number;
  dropLng?: number;
  material: string;
  weightTons: string;
  freightAmountInr?: number;
  shipperContactName?: string;
  shipperContactPhone?: string;
  deliveryOtp?: string;
}): string {
  const waPhone = normalizePhoneForWhatsApp(params.driverPhone);
  const pickupMaps =
    typeof params.pickupLat === 'number' && typeof params.pickupLng === 'number'
      ? `https://www.google.com/maps/dir/?api=1&destination=${params.pickupLat},${params.pickupLng}&travelmode=driving`
      : '';
  const dropMaps =
    typeof params.dropLat === 'number' && typeof params.dropLng === 'number'
      ? `https://www.google.com/maps/dir/?api=1&destination=${params.dropLat},${params.dropLng}&travelmode=driving`
      : '';

  const lines = [
    `*ZUGGI TRIP DISPATCH CONFIRMATION*`,
    ``,
    `Hello ${params.driverName || 'Partner'}, you have been assigned a verified load:`,
    `*Load ID:* ${params.loadId}`,
    `*Vehicle:* ${params.vehicleReg || 'Assigned Truck'}`,
    `*Material:* ${params.material} (${params.weightTons} Tons)`,
    params.freightAmountInr && params.freightAmountInr > 0
      ? `*Agreed Freight:* ₹${params.freightAmountInr.toLocaleString('en-IN')}`
      : `*Agreed Freight:* As Confirmed`,
    ``,
    `*Pickup Address:* ${params.pickupAddress}`,
    pickupMaps ? `*Pickup GPS Navigation:* ${pickupMaps}` : '',
    `*Drop Address:* ${params.dropAddress}`,
    dropMaps ? `*Drop GPS Navigation:* ${dropMaps}` : '',
    params.shipperContactName || params.shipperContactPhone
      ? `*Site Contact:* ${[params.shipperContactName, params.shipperContactPhone].filter(Boolean).join(' · ')}`
      : '',
    params.deliveryOtp ? `*Delivery POD PIN:* Ask consignee for 4-digit OTP at unloading` : '',
    ``,
    `Open Partner Dashboard: https://zuggi.in/partner`
  ].filter((l) => l !== '');

  const encoded = encodeURIComponent(lines.join('\n'));
  return waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildCommissionReminderWhatsAppUrl(params: {
  partnerPhone: string;
  partnerName: string;
  bookingId: string;
  route: string;
  freightAmountInr: number;
  commissionAmountInr: number;
  upiId: string;
}): string {
  const waPhone = normalizePhoneForWhatsApp(params.partnerPhone);
  const lines = [
    `*ZUGGI COMMISSION SETTLEMENT REMINDER*`,
    ``,
    `Namaskar ${params.partnerName || 'Partner'},`,
    `Your platform commission settlement is pending for the completed trip below:`,
    ``,
    `*Booking ID:* ${params.bookingId}`,
    `*Route:* ${params.route}`,
    `*Trip Freight:* ₹${Math.round(params.freightAmountInr).toLocaleString('en-IN')}`,
    `*Pending Zuggi Commission:* ₹${Math.round(params.commissionAmountInr).toLocaleString('en-IN')}`,
    ``,
    `*Official UPI ID:* ${params.upiId}`,
    `Please clear the commission and reply with the UTR / UPI Ref screenshot to keep your truck active for priority loads on zuggi.in.`
  ];
  const encoded = encodeURIComponent(lines.join('\n'));
  return waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsvFile(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>
): void {
  const csvLines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => r.map(escapeCsvCell).join(','))
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\n')], {
    type: 'text/csv;charset=utf-8;'
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
