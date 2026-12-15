import type {
  Booking,
  CommercialVehicle,
  KycDocVerificationState,
  LoadItem,
  User
} from '../types';
import { resolveLoadTrackingCode } from './whatsappLoadHelper';
import { resolveLoadHandoverPins } from './handoverPins';
import {
  extractPartnerKycFields,
  resolveDisplayPartnerId
} from './partnerOnboarding';
import {
  extractAuthoritativePartnerFields,
  normalizePartnerMobile10
} from './partnerAssignment';
import {
  extractCancellationMetadata,
  isLoadOrBookingCancelled
} from './loadCancellation';
import { normalizeVehicleNumber } from './vehicleNumber';

export type NormalizedControlStatus =
  | 'open'
  | 'assigned'
  | 'picked_up'
  | 'in_transit'
  | 'delivered'
  | 'cancelled';

export interface NormalizedPartnerRecord {
  raw: User;
  id: string;
  partnerCode: string;
  name: string;
  mobile: string;
  mobile10: string;
  email: string;
  city: string;
  state: string;
  role: User['role'];
  dlNumber: string;
  dlExpiry: string;
  dlVehicleClasses: string;
  panNumber: string;
  aadhaarNumber: string;
  aadhaarLast4: string;
  dateOfBirth: string;
  fatherName: string;
  rcNumber: string;
  rcOwnerName: string;
  vehicleClass: string;
  vehicleFuelType: string;
  fitnessValidUpto: string;
  insuranceValidUpto: string;
  bankAccount: string;
  ifsc: string;
  bankName: string;
  accountHolderName: string;
  upiId: string;
  dlDoc: string;
  panDoc: string;
  aadhaarDoc: string;
  rcDoc: string;
  insuranceDoc: string;
  selfieDoc: string;
  fitnessDoc: string;
  bankProofDoc: string;
  kycExtractedData?: User['kycExtractedData'];
  vehicle: CommercialVehicle | null;
  vehicleNumber: string;
  vehicleCategory: string;
  vehicleModel: string;
  vehicleCapacityTons: number;
  vehicleBodyType: string;
  kycStatus: 'VERIFIED' | 'PENDING' | 'REJECTED';
  accountStatus: 'verified' | 'pending' | 'rejected' | 'blocked' | 'commission_hold';
  isVerified: boolean;
  isBlocked: boolean;
  hasUnpaidCommission: boolean;
  pendingCommissionAmount: number;
  kycRejectionReason: string;
  blockedReason: string;
  docStatuses: {
    rc: KycDocVerificationState;
    dl: KycDocVerificationState;
    pan: KycDocVerificationState;
    aadhaar: KycDocVerificationState;
    insurance: KycDocVerificationState;
    selfie: KycDocVerificationState;
  };
  docNotes: {
    rc: string;
    dl: string;
    pan: string;
    aadhaar: string;
    insurance: string;
    selfie: string;
  };
  uploadedDocCount: number;
  lastLoginAt: string;
  lastSeenAt: string;
}

export interface NormalizedLoadRecord {
  raw: LoadItem;
  booking: Booking | null;
  id: string;
  trackingCode: string;
  createdAt: string;
  status: string;
  controlStatus: NormalizedControlStatus;
  isCancelled: boolean;
  cancelledAt?: string;
  cancellationReason?: string;
  cancelledBy?: string;
  shipperId: string;
  shipperName: string;
  shipperMobile: string;
  pickupCity: string;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropCity: string;
  dropAddress: string;
  dropLat: number;
  dropLng: number;
  distanceKm: number;
  etaText: string;
  goodsDescription: string;
  weightKg: number;
  weightTons: number;
  requiredVehicleCategory: string;
  freightAmountInr: number;
  pickupOtp: string;
  deliveryOtp: string;
  podUrl: string;
  podDocs: Array<{ key: string; label: string; url: string }>;
  partnerId: string;
  assignedPartnerId: string;
  driverId: string;
  partnerName: string;
  driverName: string;
  partnerMobile: string;
  driverMobile: string;
  partnerCode: string;
  vehicleId: string;
  vehicleNumber: string;
  vehicleType: string;
  isAssigned: boolean;
  driverLocation: {
    lat: number;
    lng: number;
    updatedAt?: string;
    speedKmph?: number;
  } | null;
}

function pickFirstString(...candidates: unknown[]): string {
  for (const val of candidates) {
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (
        trimmed.length > 0 &&
        trimmed.toLowerCase() !== 'undefined' &&
        trimmed.toLowerCase() !== 'null'
      ) {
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
 * Normalizes Google Drive share / uc links to reliable direct image URLs (`lh3.googleusercontent.com/d/<ID>`)
 * while preserving data URIs and standard HTTPS URLs untouched.
 */
export function normalizeDocumentUrl(rawUrl?: string | null): string {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  if (url.startsWith('data:')) return url;

  const driveFileMatch = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (driveFileMatch?.[1]) {
    return `https://lh3.googleusercontent.com/d/${driveFileMatch[1]}`;
  }
  const driveOpenMatch = url.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([a-zA-Z0-9_-]+)/i);
  if (driveOpenMatch?.[1]) {
    return `https://lh3.googleusercontent.com/d/${driveOpenMatch[1]}`;
  }
  return url;
}

export function mapRawStatusToControlStatus(status?: string | null): NormalizedControlStatus {
  const s = String(status || '').trim().toLowerCase();
  if (s === 'cancelled' || s === 'blocked') return 'cancelled';
  if (s === 'delivered' || s === 'completed') return 'delivered';
  if (s === 'in_transit' || s === 'at_destination') return 'in_transit';
  if (s === 'loading' || s === 'at_pickup' || s === 'picked_up') return 'picked_up';
  if (s === 'assigned' || s === 'booked' || s === 'en_route_pickup') return 'assigned';
  return 'open';
}

function inferDocState(
  rawUser: any,
  nestedData: any,
  vehicle: CommercialVehicle | null,
  kycStatus: 'VERIFIED' | 'PENDING' | 'REJECTED',
  key: 'rc' | 'dl' | 'pan' | 'aadhaar' | 'insurance' | 'selfie'
): KycDocVerificationState {
  const saved =
    rawUser?.kycDocStatuses?.[key] ||
    nestedData?.kycDocStatuses?.[key];
  if (saved === 'verified' || saved === 'pending' || saved === 'rejected') {
    return saved;
  }
  if (key === 'rc' && vehicle) {
    if (vehicle.verificationStatus === 'verified') return 'verified';
    if (vehicle.verificationStatus === 'rejected') return 'rejected';
    return 'pending';
  }
  if (kycStatus === 'VERIFIED') return 'verified';
  if (kycStatus === 'REJECTED') return 'rejected';
  return 'pending';
}

/**
 * Single authoritative Partner normalizer resolving all identifiers, bank details,
 * vehicle specs, KYC statuses, and document URLs across top-level columns,
 * nested Supabase JSONB `data`, and `zuggi_vehicles`.
 */
export function normalizePartner(
  user: User,
  vehicles: CommercialVehicle[] = []
): NormalizedPartnerRecord {
  const src: any = user && typeof user === 'object' ? user : {};
  const nested: any = src.data && typeof src.data === 'object' ? src.data : {};
  const kycObj: any = src.kyc && typeof src.kyc === 'object' ? src.kyc : {};
  const nestedKyc: any = nested.kyc && typeof nested.kyc === 'object' ? nested.kyc : {};

  const matchedVehicle =
    vehicles.find((v) => v.ownerId === src.id) ||
    vehicles.find((v) => v.assignedDriverId === src.id) ||
    vehicles.find(
      (v) =>
        normalizePartnerMobile10(v.driverPhone) &&
        normalizePartnerMobile10(v.driverPhone) === normalizePartnerMobile10(src.phone)
    ) ||
    null;

  const veh: any = matchedVehicle || {};
  const vehNested: any = veh.data && typeof veh.data === 'object' ? veh.data : {};
  const vehDocs = Array.isArray(veh.documents) ? veh.documents : [];

  const baseKyc = extractPartnerKycFields(src, matchedVehicle);

  const bankTop: any = src.bankDetails && typeof src.bankDetails === 'object' ? src.bankDetails : {};
  const bankNested: any =
    nested.bankDetails && typeof nested.bankDetails === 'object' ? nested.bankDetails : {};
  const bankAlt: any = src.bank && typeof src.bank === 'object' ? src.bank : {};

  const bankAccount = pickFirstString(
    src.bankAccount,
    src.bank_account,
    src.accountNumber,
    src.account_number,
    bankTop.accountNumber,
    bankTop.account_number,
    bankNested.accountNumber,
    bankNested.account_number,
    bankAlt.accountNumber,
    nested.bankAccount,
    nested.bank_account,
    nested.accountNumber
  );

  const ifsc = pickFirstString(
    src.ifsc,
    src.ifscCode,
    src.ifsc_code,
    bankTop.ifscCode,
    bankTop.ifsc,
    bankTop.ifsc_code,
    bankNested.ifscCode,
    bankNested.ifsc,
    bankAlt.ifscCode,
    nested.ifsc,
    nested.ifscCode,
    nested.ifsc_code
  ).toUpperCase();

  const bankName = pickFirstString(
    bankTop.bankName,
    bankTop.bank_name,
    bankNested.bankName,
    src.bankName,
    nested.bankName
  );

  const accountHolderName = pickFirstString(
    bankTop.accountHolderName,
    bankNested.accountHolderName,
    src.accountHolderName,
    nested.accountHolderName,
    src.name,
    nested.name
  );

  const upiId = pickFirstString(
    bankTop.upiId,
    bankTop.upi_id,
    bankNested.upiId,
    src.upiId,
    src.upi_id,
    nested.upiId
  );

  const insuranceDocFromArray = vehDocs.find((d: any) => d?.type === 'insurance')?.documentUrl;
  const fitnessDocFromArray = vehDocs.find((d: any) => d?.type === 'fitness')?.documentUrl;

  const dlDoc = normalizeDocumentUrl(
    pickFirstString(
      baseKyc.dlUrl,
      src.dlDoc,
      src.dl_doc,
      nested.dlDoc,
      nested.dl_doc,
      kycObj.dlDoc,
      nestedKyc.dlDoc
    )
  );

  const panDoc = normalizeDocumentUrl(
    pickFirstString(
      baseKyc.panUrl,
      src.panDoc,
      src.pan_doc,
      nested.panDoc,
      nested.pan_doc,
      kycObj.panDoc,
      nestedKyc.panDoc
    )
  );

  const aadhaarDoc = normalizeDocumentUrl(
    pickFirstString(
      baseKyc.aadhaarUrl,
      src.aadhaarDoc,
      src.aadhaar_doc,
      src.aadharDoc,
      nested.aadhaarDoc,
      nested.aadharDoc,
      kycObj.aadhaarDoc,
      nestedKyc.aadhaarDoc
    )
  );

  const rcDoc = normalizeDocumentUrl(
    pickFirstString(
      baseKyc.rcUrl,
      src.rcDoc,
      src.rc_doc,
      nested.rcDoc,
      nested.rc_doc,
      veh.rcDoc,
      vehNested.rcDoc
    )
  );

  const insuranceDoc = normalizeDocumentUrl(
    pickFirstString(
      veh.insuranceUrl,
      veh.insurance_url,
      veh.insuranceDoc,
      vehNested.insuranceUrl,
      vehNested.insuranceDoc,
      insuranceDocFromArray,
      src.insuranceUrl,
      src.insurance_url,
      src.insuranceDoc,
      src.insurance_doc,
      nested.insuranceUrl,
      nested.insurance_url,
      nested.insuranceDoc,
      kycObj.insuranceUrl,
      kycObj.insuranceDoc,
      nestedKyc.insuranceUrl
    )
  );

  const selfieDoc = normalizeDocumentUrl(
    pickFirstString(
      baseKyc.selfieUrl,
      src.selfieDoc,
      src.selfie_doc,
      nested.selfieDoc,
      nested.selfie_doc,
      kycObj.selfieDoc,
      nestedKyc.selfieDoc
    )
  );

  const fitnessDoc = normalizeDocumentUrl(
    pickFirstString(
      veh.fitnessUrl,
      vehNested.fitnessUrl,
      fitnessDocFromArray,
      src.fitnessUrl,
      nested.fitnessUrl
    )
  );

  const rawKyc = String(
    src.kycStatus ?? src.kyc_status ?? nested.kycStatus ?? nested.kyc_status ?? ''
  )
    .trim()
    .toUpperCase();
  const kycStatus: 'VERIFIED' | 'PENDING' | 'REJECTED' =
    rawKyc === 'VERIFIED' || rawKyc === 'APPROVED'
      ? 'VERIFIED'
      : rawKyc === 'REJECTED'
      ? 'REJECTED'
      : src.isVerified || nested.isVerified
      ? 'VERIFIED'
      : 'PENDING';

  const isBlocked = Boolean(
    src.isBlocked ?? src.is_blocked ?? nested.isBlocked ?? nested.is_blocked ?? false
  );
  const pendingCommissionAmount = Number(
    src.pendingCommissionAmount ??
      src.pending_commission_amount ??
      nested.pendingCommissionAmount ??
      nested.pending_commission_amount ??
      0
  );
  const hasUnpaidCommission = Boolean(
    src.hasUnpaidCommission ??
      src.has_unpaid_commission ??
      nested.hasUnpaidCommission ??
      nested.has_unpaid_commission ??
      pendingCommissionAmount > 0
  );

  const rawAccountStatus = String(src.accountStatus || nested.accountStatus || '')
    .trim()
    .toLowerCase();
  const accountStatus: NormalizedPartnerRecord['accountStatus'] =
    rawAccountStatus === 'blocked' || isBlocked
      ? 'blocked'
      : rawAccountStatus === 'commission_hold' || hasUnpaidCommission
      ? 'commission_hold'
      : rawAccountStatus === 'rejected' || kycStatus === 'REJECTED'
      ? 'rejected'
      : rawAccountStatus === 'verified' || kycStatus === 'VERIFIED'
      ? 'verified'
      : 'pending';

  const docStatuses = {
    rc: inferDocState(src, nested, matchedVehicle, kycStatus, 'rc'),
    dl: inferDocState(src, nested, matchedVehicle, kycStatus, 'dl'),
    pan: inferDocState(src, nested, matchedVehicle, kycStatus, 'pan'),
    aadhaar: inferDocState(src, nested, matchedVehicle, kycStatus, 'aadhaar'),
    insurance: inferDocState(src, nested, matchedVehicle, kycStatus, 'insurance'),
    selfie: inferDocState(src, nested, matchedVehicle, kycStatus, 'selfie')
  };

  const rawNotes: any = src.kycDocNotes || nested.kycDocNotes || {};
  const docNotes = {
    rc: String(rawNotes.rc || matchedVehicle?.rejectionReason || ''),
    dl: String(rawNotes.dl || ''),
    pan: String(rawNotes.pan || ''),
    aadhaar: String(rawNotes.aadhaar || ''),
    insurance: String(rawNotes.insurance || ''),
    selfie: String(rawNotes.selfie || '')
  };

  const vehicleNumber = normalizeVehicleNumber(
    pickFirstString(
      matchedVehicle?.registrationNumber,
      matchedVehicle?.vehicleNumber,
      baseKyc.rcNumber,
      src.vehicleNumber,
      nested.vehicleNumber
    )
  );

  const vehicleCategory = pickFirstString(
    matchedVehicle?.vehicleTypeLabel,
    matchedVehicle?.category,
    src.vehicleCategory,
    src.vehicleType,
    nested.vehicleCategory,
    nested.vehicleType
  );

  const vehicleCapacityTons = matchedVehicle
    ? Number(
        matchedVehicle.capacityTons ||
          (matchedVehicle.capacityKg ? Number((matchedVehicle.capacityKg / 1000).toFixed(1)) : 0)
      )
    : Number(src.vehicleCapacityTons || nested.vehicleCapacityTons || 0);

  const mobile = pickFirstString(src.phone, src.mobile, nested.phone, nested.mobile);
  const uploadedDocCount = [dlDoc, panDoc, aadhaarDoc, rcDoc, insuranceDoc, selfieDoc].filter(Boolean).length;
  const extractedObj: User['kycExtractedData'] =
    (src.kycExtractedData && typeof src.kycExtractedData === 'object' ? src.kycExtractedData : undefined) ||
    (nested.kycExtractedData && typeof nested.kycExtractedData === 'object' ? nested.kycExtractedData : undefined);

  const dateOfBirth = pickFirstString(
    src.dateOfBirth,
    src.date_of_birth,
    nested.dateOfBirth,
    nested.date_of_birth,
    extractedObj?.pan?.dateOfBirth,
    extractedObj?.dl?.dateOfBirth,
    extractedObj?.aadhaar?.dateOfBirth
  );
  const fatherName = pickFirstString(
    src.fatherName,
    src.father_name,
    nested.fatherName,
    nested.father_name,
    extractedObj?.pan?.fatherName
  );
  const dlVehicleClasses = pickFirstString(
    src.dlVehicleClasses,
    src.dl_vehicle_classes,
    nested.dlVehicleClasses,
    extractedObj?.dl?.vehicleClasses
  );
  const aadhaarLast4 = pickFirstString(
    src.aadhaarLast4,
    src.aadhaar_last4,
    nested.aadhaarLast4,
    extractedObj?.aadhaar?.aadhaarLast4,
    baseKyc.aadhaarNumber ? baseKyc.aadhaarNumber.replace(/\D/g, '').slice(-4) : ''
  );
  const rcOwnerName = pickFirstString(
    matchedVehicle?.ownerNameOnRc,
    (veh as any)?.owner_name_on_rc,
    vehNested?.ownerNameOnRc,
    extractedObj?.rc?.ownerName
  );
  const vehicleClass = pickFirstString(
    matchedVehicle?.vehicleClass,
    vehNested?.vehicleClass,
    extractedObj?.rc?.vehicleClass
  );
  const vehicleFuelType = pickFirstString(
    extractedObj?.rc?.fuelType,
    matchedVehicle?.fuelType
  );
  const fitnessValidUpto = pickFirstString(
    matchedVehicle?.fitnessValidUpto,
    vehNested?.fitnessValidUpto,
    extractedObj?.rc?.fitnessValidUpto
  );
  const insuranceValidUpto = pickFirstString(
    matchedVehicle?.insuranceValidUpto,
    vehNested?.insuranceValidUpto,
    extractedObj?.rc?.insuranceValidUpto
  );
  const bankProofDoc = normalizeDocumentUrl(
    pickFirstString(
      src.bankProofUrl,
      src.bank_proof_url,
      nested.bankProofUrl,
      nested.bank_proof_url
    )
  );

  return {
    raw: user,
    id: String(src.id || nested.id || '').trim(),
    partnerCode: resolveDisplayPartnerId(user),
    name: pickFirstString(src.name, nested.name, 'Unnamed Partner'),
    mobile,
    mobile10: normalizePartnerMobile10(mobile),
    email: pickFirstString(src.email, nested.email),
    city: pickFirstString(src.city, nested.city, 'Guwahati'),
    state: pickFirstString(src.state, nested.state, 'Assam'),
    role: (src.role || nested.role || 'driver') as User['role'],
    dlNumber: baseKyc.dlNumber,
    dlExpiry: baseKyc.dlExpiry,
    dlVehicleClasses,
    panNumber: baseKyc.pan,
    aadhaarNumber: baseKyc.aadhaarNumber,
    aadhaarLast4,
    dateOfBirth,
    fatherName,
    rcNumber: vehicleNumber || baseKyc.rcNumber,
    rcOwnerName,
    vehicleClass,
    vehicleFuelType,
    fitnessValidUpto,
    insuranceValidUpto,
    bankAccount,
    ifsc,
    bankName,
    accountHolderName,
    upiId,
    dlDoc,
    panDoc,
    aadhaarDoc,
    rcDoc,
    insuranceDoc,
    selfieDoc,
    fitnessDoc,
    bankProofDoc,
    kycExtractedData: extractedObj,
    vehicle: matchedVehicle,
    vehicleNumber,
    vehicleCategory,
    vehicleModel: pickFirstString(matchedVehicle?.modelName, extractedObj?.rc?.vehicleModel, src.vehicleModel, nested.vehicleModel),
    vehicleCapacityTons,
    vehicleBodyType: pickFirstString(matchedVehicle?.bodyType, 'open'),
    kycStatus,
    accountStatus,
    isVerified: kycStatus === 'VERIFIED' && !isBlocked,
    isBlocked,
    hasUnpaidCommission,
    pendingCommissionAmount,
    kycRejectionReason: pickFirstString(
      src.kycRejectionReason,
      src.kyc_rejection_reason,
      nested.kycRejectionReason,
      nested.kyc_rejection_reason
    ),
    blockedReason: pickFirstString(src.blockedReason, nested.blockedReason),
    docStatuses,
    docNotes,
    uploadedDocCount,
    lastLoginAt: pickFirstString(src.lastLoginAt, src.last_login_at, nested.lastLoginAt, nested.last_login_at),
    lastSeenAt: pickFirstString(src.lastSeenAt, src.last_seen_at, nested.lastSeenAt, nested.last_seen_at)
  };
}

/**
 * Single authoritative Load normalizer resolving trackingCode, handover PINs, e-POD URLs,
 * partner/driver/vehicle assignment, cancellation state, and live GPS consistently from
 * both top-level columns and nested `load.data`.
 */
export function normalizeLoad(
  load: LoadItem,
  booking?: Booking | null,
  users: User[] = [],
  vehicles: CommercialVehicle[] = []
): NormalizedLoadRecord {
  const src: any = load && typeof load === 'object' ? load : {};
  const nested: any = src.data && typeof src.data === 'object' ? src.data : {};
  const bk: any = booking || null;

  const cancelled = isLoadOrBookingCancelled(load, booking);
  const cancelMeta = extractCancellationMetadata(load, booking);

  // Cancellation strictly takes precedence; otherwise honor fresh load reassignment status
  const rawEffectiveStatus = cancelled
    ? 'CANCELLED'
    : src.reassignedAt || nested.reassignedAt
    ? pickFirstString(src.status, nested.status, bk?.status, 'posted')
    : pickFirstString(bk?.status, src.status, nested.status, 'posted');

  const controlStatus: NormalizedControlStatus = cancelled
    ? 'cancelled'
    : mapRawStatusToControlStatus(rawEffectiveStatus);

  const partnerFields = extractAuthoritativePartnerFields(load, booking);
  const partnerUser = partnerFields.partnerId
    ? users.find((u) => u.id === partnerFields.partnerId)
    : partnerFields.partnerMobile
    ? users.find(
        (u) =>
          normalizePartnerMobile10(u.phone) &&
          normalizePartnerMobile10(u.phone) === normalizePartnerMobile10(partnerFields.partnerMobile)
      )
    : undefined;

  const matchedVehicle = partnerFields.vehicleId
    ? vehicles.find((v) => v.id === partnerFields.vehicleId)
    : partnerUser
    ? vehicles.find((v) => v.ownerId === partnerUser.id || v.assignedDriverId === partnerUser.id)
    : undefined;

  const partnerId = partnerFields.partnerId || partnerUser?.id || '';
  const partnerName = partnerFields.partnerName || partnerUser?.name || '';
  const partnerMobile = partnerFields.partnerMobile || partnerUser?.phone || '';
  const partnerCode =
    partnerFields.partnerCode || (partnerUser ? resolveDisplayPartnerId(partnerUser) : '');
  const vehicleId = partnerFields.vehicleId || matchedVehicle?.id || '';
  const vehicleNumber = normalizeVehicleNumber(
    partnerFields.vehicleNumber ||
      matchedVehicle?.registrationNumber ||
      matchedVehicle?.vehicleNumber ||
      partnerUser?.rcNumber ||
      ''
  );
  const vehicleType =
    partnerFields.vehicleType ||
    matchedVehicle?.vehicleTypeLabel ||
    matchedVehicle?.category ||
    src.requiredVehicleCategory ||
    '';

  const { pickupOtp, deliveryOtp } = resolveLoadHandoverPins(load, booking);
  const trackingCode = resolveLoadTrackingCode(load);

  const primaryPodUrl = normalizeDocumentUrl(
    pickFirstString(
      bk?.podUrl,
      bk?.podPhotoUrl,
      bk?.podDocumentUrl,
      src.podUrl,
      src.podPhotoUrl,
      nested.podUrl,
      nested.podPhotoUrl,
      nested.podDocumentUrl
    )
  );

  const podDocs: Array<{ key: string; label: string; url: string }> = [];
  const seenUrls = new Set<string>();
  const pushPodDoc = (key: string, label: string, candidate?: string | null) => {
    const clean = normalizeDocumentUrl(candidate);
    if (!clean || seenUrls.has(clean)) return;
    seenUrls.add(clean);
    podDocs.push({ key, label, url: clean });
  };

  pushPodDoc('pod_photo', 'Delivery e-POD Photo', primaryPodUrl);
  pushPodDoc('pod_doc', 'Signed Bilty / LR Copy', bk?.podDocumentUrl || nested.podDocumentUrl);
  pushPodDoc('pod_sig', 'Consignee Signature', bk?.podSignatureUrl || nested.podSignatureUrl);
  pushPodDoc('loading_proof', 'Loading Proof Photo', bk?.loadingProofUrl || nested.loadingProofUrl);

  const rawLoc =
    src.driverLocation ||
    nested.driverLocation ||
    bk?.currentLiveLocation ||
    null;

  const driverLocation =
    rawLoc &&
    typeof Number(rawLoc.lat) === 'number' &&
    Number.isFinite(Number(rawLoc.lat)) &&
    Number.isFinite(Number(rawLoc.lng)) &&
    Number(rawLoc.lat) !== 0 &&
    Number(rawLoc.lng) !== 0
      ? {
          lat: Number(rawLoc.lat),
          lng: Number(rawLoc.lng),
          updatedAt: rawLoc.updatedAt || rawLoc.timestamp || undefined,
          speedKmph:
            typeof rawLoc.speedKmph === 'number' ? rawLoc.speedKmph : undefined
        }
      : null;

  const weightKg = Number(src.weightKg ?? nested.weightKg ?? 0);
  const weightTons = weightKg > 0 ? Number((weightKg / 1000).toFixed(1)) : 0;
  const distanceKm = Number(src.estimatedDistanceKm ?? nested.estimatedDistanceKm ?? 0);
  const freightAmountInr = Number(
    bk?.totalAgreedAmountInr || src.targetBudgetInr || nested.targetBudgetInr || 0
  );

  const etaText = pickFirstString(
    src.etaText,
    nested.etaText,
    bk?.liveEta?.formattedDuration,
    controlStatus === 'delivered'
      ? 'Delivered'
      : controlStatus === 'cancelled'
      ? 'Cancelled'
      : distanceKm > 0
      ? distanceKm / 38 < 1
        ? `${Math.max(20, Math.round((distanceKm / 38) * 60))} mins`
        : distanceKm / 38 < 24
        ? `~${(distanceKm / 38).toFixed(1)} hrs`
        : `~${(distanceKm / 38 / 24).toFixed(1)} days`
      : '—'
  );

  return {
    raw: load,
    booking: booking || null,
    id: String(src.id || '').trim(),
    trackingCode,
    createdAt: pickFirstString(src.createdAt, src.created_at, nested.createdAt, new Date().toISOString()),
    status: rawEffectiveStatus,
    controlStatus,
    isCancelled: cancelled,
    cancelledAt: cancelMeta.cancelledAt || undefined,
    cancellationReason: cancelMeta.cancellationReason || undefined,
    cancelledBy: cancelMeta.cancelledBy || undefined,
    shipperId: pickFirstString(src.customerId, nested.customerId),
    shipperName: pickFirstString(src.customerName, nested.customerName, src.pickup?.contactName, 'Shipper'),
    shipperMobile: pickFirstString(src.customerPhone, nested.customerPhone, src.pickup?.contactPhone),
    pickupCity: pickFirstString(src.pickup?.city, nested.pickup?.city, 'Pickup'),
    pickupAddress: pickFirstString(src.pickup?.address, nested.pickup?.address, src.pickup?.city),
    pickupLat: Number(src.pickupLat ?? src.pickup?.lat ?? nested.pickupLat ?? 26.1445),
    pickupLng: Number(src.pickupLng ?? src.pickup?.lng ?? nested.pickupLng ?? 91.7362),
    dropCity: pickFirstString(src.delivery?.city, nested.delivery?.city, 'Drop'),
    dropAddress: pickFirstString(src.delivery?.address, nested.delivery?.address, src.delivery?.city),
    dropLat: Number(src.dropLat ?? src.delivery?.lat ?? nested.dropLat ?? 24.8333),
    dropLng: Number(src.dropLng ?? src.delivery?.lng ?? nested.dropLng ?? 92.7789),
    distanceKm,
    etaText,
    goodsDescription: pickFirstString(src.goodsDescription, nested.goodsDescription, 'Commercial Freight'),
    weightKg,
    weightTons,
    requiredVehicleCategory: pickFirstString(src.requiredVehicleCategory, nested.requiredVehicleCategory, 'truck'),
    freightAmountInr,
    pickupOtp,
    deliveryOtp,
    podUrl: primaryPodUrl,
    podDocs,
    partnerId,
    assignedPartnerId: partnerId,
    driverId: partnerId,
    partnerName,
    driverName: partnerName,
    partnerMobile,
    driverMobile: partnerMobile,
    partnerCode,
    vehicleId,
    vehicleNumber,
    vehicleType,
    isAssigned: Boolean(partnerId || partnerName || vehicleNumber),
    driverLocation
  };
}
