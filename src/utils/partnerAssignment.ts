import { Booking, CommercialVehicle, LoadItem, User } from '../types';
import { resolveDisplayPartnerId } from './partnerOnboarding';
import { normalizeVehicleNumber } from './vehicleNumber';

export function normalizePartnerMobile10(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(2, 12);
  }
  return digits.slice(-10);
}

export interface ResolvedLoadPartnerInfo {
  partnerId: string;
  partnerName: string;
  partnerMobile: string;
  partnerCode: string;
  vehicleId: string;
  vehicleNumber: string;
  vehicleType: string;
  reassignedAt?: string;
  hasExplicitLoadAssignment: boolean;
}

/**
 * Extracts authoritative partner/driver/vehicle fields from a LoadItem (checking both top-level
 * and nested `load.data`) with optional Booking fallback ONLY when the load itself has no explicit
 * partner assignment. Guarantees stale old-driver fields never override a fresh reassignment.
 */
export function extractAuthoritativePartnerFields(
  load?: LoadItem | null,
  booking?: Booking | null
): ResolvedLoadPartnerInfo {
  const nested: Record<string, any> =
    load && typeof (load as any).data === 'object' && (load as any).data !== null
      ? (load as any).data
      : {};

  const loadPartnerId = String(
    load?.partnerId ||
      load?.assignedPartnerId ||
      load?.driverId ||
      nested.partnerId ||
      nested.assignedPartnerId ||
      nested.driverId ||
      ''
  ).trim();

  const loadPartnerName = String(
    load?.partnerName ||
      load?.driverName ||
      load?.assignedPartnerName ||
      load?.assignedDriverName ||
      nested.partnerName ||
      nested.driverName ||
      nested.assignedPartnerName ||
      nested.assignedDriverName ||
      ''
  ).trim();

  const loadPartnerMobile = String(
    load?.partnerMobile ||
      load?.driverMobile ||
      load?.partnerPhone ||
      load?.assignedDriverPhone ||
      nested.partnerMobile ||
      nested.driverMobile ||
      nested.partnerPhone ||
      nested.assignedDriverPhone ||
      ''
  ).trim();

  const loadPartnerCode = String(
    load?.partnerCode || nested.partnerCode || ''
  ).trim();

  const loadVehicleId = String(
    load?.assignedVehicleId || nested.assignedVehicleId || ''
  ).trim();

  const loadVehicleNumber = normalizeVehicleNumber(
    load?.vehicleNumber ||
      load?.assignedVehicleReg ||
      nested.vehicleNumber ||
      nested.assignedVehicleReg ||
      ''
  );

  const loadVehicleType = String(
    load?.vehicleType ||
      nested.vehicleType ||
      load?.requiredVehicleCategory ||
      ''
  ).trim();

  const reassignedAt = String(load?.reassignedAt || nested.reassignedAt || '').trim() || undefined;

  const hasExplicitLoadAssignment = Boolean(
    loadPartnerId || loadPartnerMobile || loadPartnerName
  );

  // If the load carries an explicit partner assignment, NEVER let a stale booking overwrite it
  const partnerId = hasExplicitLoadAssignment
    ? loadPartnerId
    : String(
        booking?.partnerId ||
          booking?.assignedPartnerId ||
          booking?.driverId ||
          booking?.transporterId ||
          ''
      ).trim();

  const partnerName = hasExplicitLoadAssignment
    ? loadPartnerName
    : String(booking?.partnerName || booking?.driverName || '').trim();

  const partnerMobile = hasExplicitLoadAssignment
    ? loadPartnerMobile
    : String(
        booking?.partnerMobile ||
          booking?.driverMobile ||
          booking?.partnerPhone ||
          ''
      ).trim();

  const partnerCode = hasExplicitLoadAssignment
    ? loadPartnerCode
    : String(booking?.partnerCode || '').trim();

  const vehicleId = hasExplicitLoadAssignment
    ? loadVehicleId
    : String(booking?.vehicleId || '').trim();

  const vehicleNumber = hasExplicitLoadAssignment
    ? loadVehicleNumber
    : normalizeVehicleNumber(booking?.vehicleNumber || '');

  const vehicleType = hasExplicitLoadAssignment
    ? loadVehicleType
    : String(booking?.vehicleType || loadVehicleType || '').trim();

  return {
    partnerId,
    partnerName,
    partnerMobile,
    partnerCode,
    vehicleId,
    vehicleNumber,
    vehicleType,
    reassignedAt,
    hasExplicitLoadAssignment
  };
}

/**
 * Strictly checks whether a LoadItem is currently assigned to the given Partner user.
 * Matches against `partnerId / assignedPartnerId / driverId` OR normalized 10-digit
 * `partnerMobile / driverMobile / partnerPhone`.
 */
export function isLoadAssignedToPartner(
  load: LoadItem | null | undefined,
  partner: Pick<User, 'id' | 'phone'> | null | undefined
): boolean {
  if (!load || !partner) return false;
  const info = extractAuthoritativePartnerFields(load, null);
  if (!info.hasExplicitLoadAssignment) return false;

  const userId = String(partner.id || '').trim();
  const userPhone10 = normalizePartnerMobile10(partner.phone);

  if (info.partnerId && userId && info.partnerId === userId) {
    return true;
  }

  const assignedPhone10 = normalizePartnerMobile10(info.partnerMobile);
  if (assignedPhone10.length === 10 && userPhone10.length === 10 && assignedPhone10 === userPhone10) {
    // If partnerId is also set to a DIFFERENT non-empty ID, trust ID mismatch only if neither is a phone-derived alias
    if (!info.partnerId || info.partnerId === userId || info.partnerId.endsWith(userPhone10)) {
      return true;
    }
  }

  return false;
}

/**
 * Strictly checks whether a Booking currently belongs to the given Partner user.
 * When `linkedLoad` is present and has an explicit partner assignment, `linkedLoad` is the
 * single source of truth—guaranteeing that an old driver immediately loses access upon
 * Admin reassignment even before any local booking cache catches up.
 */
export function isBookingAssignedToPartner(
  booking: Booking | null | undefined,
  linkedLoad: LoadItem | null | undefined,
  partner: Pick<User, 'id' | 'phone'> | null | undefined
): boolean {
  if (!booking || !partner) return false;

  // 1. If the linked load exists and has an explicit partner assignment, strictly enforce it
  if (linkedLoad) {
    const loadInfo = extractAuthoritativePartnerFields(linkedLoad, null);
    if (loadInfo.hasExplicitLoadAssignment) {
      return isLoadAssignedToPartner(linkedLoad, partner);
    }
    // If Admin explicitly unassigned the load back to open/posted, neither old nor new driver owns it
    const loadStatusLower = String(linkedLoad.status || '').toLowerCase();
    if (loadStatusLower === 'posted' || loadStatusLower === 'open') {
      return false;
    }
  }

  // 2. Fallback to booking's direct partner/driver fields (NEVER stale vehicleId-only match)
  const userId = String(partner.id || '').trim();
  const userPhone10 = normalizePartnerMobile10(partner.phone);

  const bookingPartnerIds = [
    booking.partnerId,
    booking.assignedPartnerId,
    booking.driverId,
    booking.transporterId
  ]
    .map((v) => String(v || '').trim())
    .filter(Boolean);

  if (userId && bookingPartnerIds.includes(userId)) {
    return true;
  }

  const bookingPhone10 = normalizePartnerMobile10(
    booking.partnerMobile || booking.driverMobile || booking.partnerPhone
  );
  if (
    bookingPhone10.length === 10 &&
    userPhone10.length === 10 &&
    bookingPhone10 === userPhone10 &&
    bookingPartnerIds.length === 0
  ) {
    return true;
  }

  return false;
}

/**
 * Resolves display-ready partner, driver, and vehicle metadata for Shipper Dashboard,
 * Customer Load Details, and Admin tables—always honoring the latest reassignment.
 */
export function resolveLoadPartnerDisplay(
  load?: LoadItem | null,
  booking?: Booking | null,
  users: User[] = [],
  vehicles: CommercialVehicle[] = []
): ResolvedLoadPartnerInfo & { isAssigned: boolean; partnerUser?: User; vehicle?: CommercialVehicle } {
  const base = extractAuthoritativePartnerFields(load, booking);

  const partnerUser = base.partnerId
    ? users.find((u) => u.id === base.partnerId)
    : base.partnerMobile
    ? users.find(
        (u) =>
          normalizePartnerMobile10(u.phone) === normalizePartnerMobile10(base.partnerMobile) &&
          normalizePartnerMobile10(base.partnerMobile).length === 10
      )
    : undefined;

  const vehicle = base.vehicleId
    ? vehicles.find((v) => v.id === base.vehicleId)
    : partnerUser
    ? vehicles.find((v) => v.ownerId === partnerUser.id || v.assignedDriverId === partnerUser.id)
    : undefined;

  const partnerName = base.partnerName || partnerUser?.name || '';
  const partnerMobile = base.partnerMobile || partnerUser?.phone || '';
  const partnerCode =
    base.partnerCode || (partnerUser ? resolveDisplayPartnerId(partnerUser) : '');
  const vehicleNumber = normalizeVehicleNumber(
    base.vehicleNumber || vehicle?.registrationNumber || partnerUser?.rcNumber || ''
  );
  const vehicleType =
    base.vehicleType || vehicle?.category || load?.requiredVehicleCategory || '';

  return {
    ...base,
    partnerName,
    partnerMobile,
    partnerCode,
    vehicleNumber,
    vehicleType,
    partnerUser,
    vehicle,
    isAssigned: Boolean(base.partnerId || partnerName || vehicleNumber)
  };
}
