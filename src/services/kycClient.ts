import { logisticsStore } from './store';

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

export interface PartnerKycProfile {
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

export interface PartnerKycDocument {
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

export interface VehicleDocument {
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

export interface PartnerVehicleWithDocs {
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
  requiredDocuments?: VehicleDocType[];
  missingDocuments?: VehicleDocType[];
  documents: VehicleDocument[];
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

export interface ExpiryReminderItem {
  docId: string;
  scope: 'partner' | 'vehicle';
  userId: string;
  vehicleRegNumber?: string;
  docType: string;
  expiryDate: string;
  daysRemaining: number;
  bucket: 'expired' | '7d' | '15d' | '30d';
}

export interface KycVerificationLog {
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
  created_at: string;
}

export interface KycNotificationItem {
  id: string;
  recipientId: string;
  recipientRole: 'driver' | 'vehicle_owner' | 'fleet_partner' | 'admin';
  eventType: string;
  title: string;
  message: string;
  linkId?: string;
  createdAt: string;
}

export interface PartnerKycMeResponse {
  success: boolean;
  providerConfigured: boolean;
  profile: PartnerKycProfile | null;
  prefillFromAccount: {
    fullLegalName: string;
    mobileNumber: string;
    businessName: string;
    city: string;
    role: string;
  } | null;
  legacyVehiclesAvailableToImport: Array<{
    id: string;
    registrationNumber: string;
    category: string;
    modelName: string;
    capacityKg: number;
    permitType: string;
  }>;
  requiredPartnerDocs: PartnerDocType[];
  missingPartnerDocs: PartnerDocType[];
  documents: PartnerKycDocument[];
  vehicles: PartnerVehicleWithDocs[];
  eligibility: KycEligibilityResult;
  expiryReminders: ExpiryReminderItem[];
  notifications: KycNotificationItem[];
  history: KycVerificationLog[];
}

export interface AdminKycOverviewResponse {
  success: boolean;
  nativeTablesActive: boolean;
  providerConfigured: boolean;
  summary: {
    totalApplications: number;
    pendingReviewCount: number;
    verifiedPartnersCount: number;
    resubmissionOrRejectedCount: number;
    totalVehiclesCount: number;
    pendingVehiclesCount: number;
    verifiedVehiclesCount: number;
    expiringOrExpiredDocsCount: number;
  };
  applications: Array<{
    profile: PartnerKycProfile;
    requiredPartnerDocs: PartnerDocType[];
    documents: PartnerKycDocument[];
    vehicles: PartnerVehicleWithDocs[];
  }>;
  vehicles: PartnerVehicleWithDocs[];
  expiryReminders: ExpiryReminderItem[];
  auditLogs: KycVerificationLog[];
  notifications: KycNotificationItem[];
}

export const PARTNER_DOC_LABELS: Record<PartnerDocType, { label: string; needsNumber?: boolean; needsExpiry?: boolean }> = {
  profile_photo: { label: 'Profile Photograph' },
  pan_card: { label: 'PAN Card Document', needsNumber: true },
  driving_licence: { label: 'Driving Licence (Front/Back)', needsNumber: true, needsExpiry: true },
  bank_account_proof: { label: 'Bank Account Proof (Cancelled Cheque / Passbook)' },
  vehicle_authorisation_proof: { label: 'Vehicle Ownership / Operator Authorisation' },
  business_registration_proof: { label: 'Business Registration Proof (Shop Act / MSME / Trade Licence)', needsNumber: true },
  gst_certificate: { label: 'GST Registration Certificate (If Registered)', needsNumber: true },
  mca_cin_llpin_proof: { label: 'MCA Certificate of Incorporation (CIN / LLPIN)', needsNumber: true },
  authorisation_letter: { label: 'Authorised Representative Letter' }
};

export const VEHICLE_DOC_LABELS: Record<VehicleDocType, { label: string; needsNumber?: boolean; needsExpiry?: boolean }> = {
  rc: { label: 'Registration Certificate (RC)', needsNumber: true, needsExpiry: true },
  insurance: { label: 'Commercial Vehicle Insurance', needsNumber: true, needsExpiry: true },
  fitness: { label: 'Fitness Certificate (FC)', needsNumber: true, needsExpiry: true },
  permit: { label: 'Commercial Goods Permit', needsNumber: true, needsExpiry: true },
  puc: { label: 'PUC Certificate', needsNumber: true, needsExpiry: true },
  ownership_authorisation: { label: 'Lease / Owner Authorisation Letter' }
};

async function apiJson<T = any>(path: string, init?: RequestInit): Promise<T> {
  const isMutation = Boolean(init?.method && init.method.toUpperCase() !== 'GET');
  const headers: Record<string, string> = {
    ...logisticsStore.buildAuthHeaders(isMutation),
    ...((init?.headers as Record<string, string>) || {})
  };
  const resp = await fetch(path, {
    credentials: 'include',
    ...init,
    headers
  });
  const data = await resp.json().catch(() => ({ success: false, message: `HTTP ${resp.status}` }));
  if (!resp.ok) {
    throw new Error(data?.message || `Request failed (${resp.status})`);
  }
  return data as T;
}

const syncedKycNotificationIds = new Set<string>();

export function syncKycNotificationsToStore(notifications: KycNotificationItem[] | undefined): void {
  if (!Array.isArray(notifications) || notifications.length === 0) return;
  for (const item of notifications) {
    if (!item?.id || syncedKycNotificationIds.has(item.id)) continue;
    syncedKycNotificationIds.add(item.id);
    const isAlert =
      item.eventType.includes('rejected') ||
      item.eventType.includes('resubmission') ||
      item.eventType.includes('expiry') ||
      item.eventType.includes('expired');

    logisticsStore.addNotification({
      recipientRole: item.recipientRole,
      recipientId: item.recipientId,
      title: item.title,
      message: item.message,
      type: isAlert ? 'alert' : 'document_verified',
      linkId: item.linkId
    });
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export const kycClient = {
  getMe(userId?: string) {
    const qs = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    return apiJson<PartnerKycMeResponse>(`/api/kyc/me${qs}`);
  },

  getEligibility(params?: { userId?: string; vehicleId?: string }) {
    const qs = new URLSearchParams();
    if (params?.userId) qs.set('userId', params.userId);
    if (params?.vehicleId) qs.set('vehicleId', params.vehicleId);
    const query = qs.toString();
    return apiJson<{ success: boolean; eligibility: KycEligibilityResult }>(
      `/api/kyc/eligibility${query ? `?${query}` : ''}`
    );
  },

  saveProfile(payload: Record<string, unknown>) {
    return apiJson<{ success: boolean; profile: PartnerKycProfile }>('/api/kyc/profile', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  uploadPartnerDocument(payload: {
    doc_type: PartnerDocType;
    file_base64: string;
    file_name: string;
    mime_type: string;
    document_number?: string;
    holder_name?: string;
    issue_date?: string;
    expiry_date?: string;
  }) {
    return apiJson<{ success: boolean; document: PartnerKycDocument }>('/api/kyc/documents/upload', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  registerVehicle(payload: {
    registration_number: string;
    vehicle_category: string;
    model_name?: string;
    capacity_kg?: number;
    permit_type?: string;
    ownership_type?: string;
    owner_name_on_rc?: string;
    chassis_last5?: string;
    fitness_applicable?: boolean;
    permit_applicable?: boolean;
    puc_applicable?: boolean;
    legacy_vehicle_id?: string;
  }) {
    return apiJson<{ success: boolean; vehicle: PartnerVehicleWithDocs }>('/api/kyc/vehicles', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  uploadVehicleDocument(
    vehicleId: string,
    payload: {
      doc_type: VehicleDocType;
      file_base64: string;
      file_name: string;
      mime_type: string;
      document_number?: string;
      holder_name?: string;
      issue_date?: string;
      expiry_date?: string;
    }
  ) {
    return apiJson<{ success: boolean; document: VehicleDocument }>(
      `/api/kyc/vehicles/${encodeURIComponent(vehicleId)}/documents/upload`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  getSignedViewUrl(scope: 'partner' | 'vehicle', docId: string) {
    return apiJson<{
      success: boolean;
      signedUrl: string;
      expiresInSeconds: number;
      storageMode: string;
      fileName: string | null;
      mimeType: string | null;
    }>(`/api/kyc/documents/${scope}/${encodeURIComponent(docId)}/view-url`);
  },

  // --- Admin ---
  getAdminOverview(filters?: { partnerType?: string; status?: string; q?: string }) {
    const qs = new URLSearchParams();
    if (filters?.partnerType && filters.partnerType !== 'ALL') qs.set('partnerType', filters.partnerType);
    if (filters?.status && filters.status !== 'ALL') qs.set('status', filters.status);
    if (filters?.q) qs.set('q', filters.q);
    const query = qs.toString();
    return apiJson<AdminKycOverviewResponse>(`/api/kyc/admin/overview${query ? `?${query}` : ''}`);
  },

  adminReviewDocument(
    scope: 'partner' | 'vehicle',
    docId: string,
    payload: { status: KycDocStatus; remarks?: string }
  ) {
    return apiJson<{ success: boolean }>(
      `/api/kyc/admin/documents/${scope}/${encodeURIComponent(docId)}/review`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  adminReviewProfile(profileId: string, payload: { status: KycDocStatus; remarks?: string }) {
    return apiJson<{ success: boolean; profile: PartnerKycProfile }>(
      `/api/kyc/admin/profiles/${encodeURIComponent(profileId)}/review`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  adminReviewVehicle(vehicleId: string, payload: { status: KycDocStatus; remarks?: string }) {
    return apiJson<{ success: boolean; vehicle: PartnerVehicleWithDocs }>(
      `/api/kyc/admin/vehicles/${encodeURIComponent(vehicleId)}/review`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  adminTriggerProviderVerify(scope: 'partner' | 'vehicle', docId: string) {
    return apiJson<{ success: boolean; result: { message: string; governmentVerified: boolean } }>(
      `/api/kyc/admin/documents/${scope}/${encodeURIComponent(docId)}/provider-verify`,
      { method: 'POST', body: JSON.stringify({}) }
    );
  },

  async extractDocument(
    file: File,
    documentType: KycOcrDocumentType
  ): Promise<KycExtractDocumentResponse> {
    const { imageBase64, mimeType } = await prepareFileForOcr(file);
    const headers: Record<string, string> = {
      ...logisticsStore.buildAuthHeaders(true),
      'Content-Type': 'application/json'
    };
    const resp = await fetch('/api/kyc/extract-document', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify({
        documentType,
        imageBase64,
        mimeType
      })
    });
    const data = (await resp.json().catch(() => ({
      success: false,
      unreadable: true,
      message: 'Could not read document details right now. Please try again or enter manually.'
    }))) as KycExtractDocumentResponse;

    if (!resp.ok && !data.unreadable) {
      return {
        success: false,
        unreadable: true,
        confidence: 0,
        extractedData: {},
        message: data.message || `Document scan failed (${resp.status}). You can enter details manually.`
      };
    }
    return data;
  }
};

export type KycOcrDocumentType = 'pan' | 'dl' | 'rc' | 'aadhaar' | 'bank';

export interface PanOcrData {
  fullName?: string;
  panNumber?: string;
  dateOfBirth?: string;
  fatherName?: string;
}

export interface DlOcrData {
  fullName?: string;
  dlNumber?: string;
  dateOfBirth?: string;
  validUpto?: string;
  vehicleClasses?: string;
}

export interface RcOcrData {
  registrationNumber?: string;
  ownerName?: string;
  vehicleModel?: string;
  vehicleClass?: string;
  fuelType?: string;
  fitnessValidUpto?: string;
  insuranceValidUpto?: string;
}

export interface AadhaarOcrData {
  fullName?: string;
  aadhaarLast4?: string;
  dateOfBirth?: string;
  address?: string;
}

export interface BankOcrData {
  accountHolderName?: string;
  accountNumber?: string;
  ifscCode?: string;
  bankName?: string;
}

export interface KycExtractDocumentResponse {
  success: boolean;
  documentType?: KycOcrDocumentType;
  extractedData?: PanOcrData & DlOcrData & RcOcrData & AadhaarOcrData & BankOcrData & Record<string, string>;
  confidence?: number;
  unreadable?: boolean;
  message?: string;
}

export const GOVT_KYC_PORTAL_URLS = {
  pan: 'https://eportal.incometax.gov.in/iec/foservices/#/pre-login/verifyYourPAN',
  dl: 'https://parivahan.gov.in/rcdlstatus/?pur_cd=101',
  rc: 'https://parivahan.gov.in/rcdlstatus/?pur_cd=102'
} as const;

async function prepareFileForOcr(file: File): Promise<{ imageBase64: string; mimeType: string }> {
  const rawMime = String(file.type || '').toLowerCase();
  if (rawMime === 'application/pdf') {
    const dataUrl = await fileToDataUrl(file);
    return { imageBase64: dataUrl, mimeType: 'application/pdf' };
  }
  const dataUrl = await fileToDataUrl(file);
  if (!rawMime.startsWith('image/') || rawMime.includes('svg')) {
    return { imageBase64: dataUrl, mimeType: rawMime || 'image/jpeg' };
  }
  // Resize oversized camera photos to max 1600px JPEG @ 0.86 for crisp OCR & fast upload
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image'));
      el.src = dataUrl;
    });
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    if (scale === 1 && file.size <= 1.5 * 1024 * 1024 && (rawMime === 'image/jpeg' || rawMime === 'image/png' || rawMime === 'image/webp')) {
      return { imageBase64: dataUrl, mimeType: rawMime };
    }
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return { imageBase64: dataUrl, mimeType: rawMime };
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return { imageBase64: canvas.toDataURL('image/jpeg', 0.86), mimeType: 'image/jpeg' };
  } catch {
    return { imageBase64: dataUrl, mimeType: rawMime || 'image/jpeg' };
  }
}
