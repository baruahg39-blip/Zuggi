import { Booking, CommercialVehicle, LoadItem, User } from '../types';
import { isLoadOrBookingCancelled } from './loadCancellation';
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

const ACTIVE_TRIP_LOCK_STATUSES = new Set([
  'accepted',
  'booked',
  'assigned',
  'en_route_pickup',
  'at_pickup',
  'loading',
  'in_transit',
  'at_destination',
  'pod_pending',
  'awaiting_pod',
  'awaiting_drop_verification'
]);

const UNASSIGNED_OR_CLOSED_STATUSES = new Set([
  '',
  'posted',
  'bidding',
  'open',
  'cancelled',
  'blocked'
]);

export function hasUploadedPodAndVerifiedPin(
  booking?: Booking | null,
  linkedLoad?: LoadItem | null
): boolean {
  const effectiveStatus = String(
    linkedLoad?.reassignedAt
      ? linkedLoad.status || booking?.status || ''
      : booking?.status || linkedLoad?.status || ''
  )
    .trim()
    .toLowerCase();

  const hasPodPhoto = Boolean(
    booking?.podDocumentUrl ||
      booking?.podPhotoUrl ||
      booking?.podUrl ||
      linkedLoad?.podDocumentUrl ||
      linkedLoad?.podPhotoUrl ||
      linkedLoad?.podUrl
  );

  // 'completed' bookings are finalized after POD + Drop PIN verification (and covers historical completed bookings)
  if (effectiveStatus === 'completed') {
    return true;
  }

  // 'delivered' still remains locked until BOTH POD photo is uploaded AND drop verification / completion is recorded
  if (effectiveStatus === 'delivered') {
    return Boolean(
      hasPodPhoto &&
        (booking?.podVerified === true ||
          linkedLoad?.podVerified === true ||
          Boolean(booking?.completedAt || linkedLoad?.completedAt))
    );
  }

  return false;
}

export function isTripActiveOrAwaitingCompletion(
  booking?: Booking | null,
  linkedLoad?: LoadItem | null
): boolean {
  if (!booking) return false;
  if (isLoadOrBookingCancelled(linkedLoad, booking)) return false;

  const effectiveStatus = String(
    linkedLoad?.reassignedAt
      ? linkedLoad.status || booking.status || ''
      : booking.status || linkedLoad?.status || ''
  )
    .trim()
    .toLowerCase();

  if (UNASSIGNED_OR_CLOSED_STATUSES.has(effectiveStatus)) {
    return false;
  }

  if (ACTIVE_TRIP_LOCK_STATUSES.has(effectiveStatus)) {
    return true;
  }

  if (effectiveStatus === 'delivered' || effectiveStatus === 'completed') {
    return !hasUploadedPodAndVerifiedPin(booking, linkedLoad);
  }

  return true;
}

export function findPartnerActiveTripBooking(
  bookings: Booking[],
  loads: LoadItem[],
  partner: Pick<User, 'id' | 'phone' | 'isTestAccount'> | null | undefined
): Booking | undefined {
  if (!partner) return undefined;
  const loadsById = new Map(loads.map((l) => [l.id, l]));
  return bookings.find((b) => {
    const linkedLoad = loadsById.get(b.loadId);
    const belongsToPartner =
      (partner.isTestAccount && b.isTestBooking) ||
      isBookingAssignedToPartner(b, linkedLoad, partner);
    if (!belongsToPartner) return false;
    return isTripActiveOrAwaitingCompletion(b, linkedLoad);
  });
}

export interface PartnerActiveTripResolution {
  booking?: Booking;
  load?: LoadItem;
  bookingId: string | null;
}

/**
 * Resolves the partner's active/ongoing trip (including 'delivered' trips awaiting POD upload + 4-digit Drop PIN).
 * Checks assigned bookings first and falls back to directly assigned non-completed loads.
 */
export function resolvePartnerActiveTrip(
  bookings: Booking[],
  loads: LoadItem[],
  partner: Pick<User, 'id' | 'phone' | 'isTestAccount'> | null | undefined
): PartnerActiveTripResolution | null {
  if (!partner) return null;
  const loadsById = new Map(loads.map((l) => [l.id, l]));
  const activeBooking = findPartnerActiveTripBooking(bookings, loads, partner);
  if (activeBooking) {
    return {
      booking: activeBooking,
      load: loadsById.get(activeBooking.loadId),
      bookingId: activeBooking.id
    };
  }

  const activeAssignedLoad = loads.find((l) => {
    if (isLoadOrBookingCancelled(l, null)) return false;
    if (!isLoadAssignedToPartner(l, partner)) return false;
    const statusLower = String(l.status || '').trim().toLowerCase();
    if (UNASSIGNED_OR_CLOSED_STATUSES.has(statusLower)) return false;
    if (statusLower === 'completed') return false;
    if (statusLower === 'delivered') {
      return !hasUploadedPodAndVerifiedPin(null, l);
    }
    return true;
  });

  if (activeAssignedLoad) {
    const linkedBooking = activeAssignedLoad.assignedBookingId
      ? bookings.find((b) => b.id === activeAssignedLoad.assignedBookingId)
      : undefined;
    return {
      booking: linkedBooking,
      load: activeAssignedLoad,
      bookingId: linkedBooking?.id || activeAssignedLoad.assignedBookingId || null
    };
  }

  return null;
}
