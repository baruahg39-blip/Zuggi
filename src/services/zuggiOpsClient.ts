import { logisticsStore } from './store';
import { sanitizeOversizedImagesInRecord } from './driveUpload';
import { ZUGGI_OFFICIAL_UPI_ID, ZUGGI_UPI_PAYEE_NAME } from '../constants/businessRegistration';
import type { AdminPermissionsMap, User, ZuggiAppSettings, ZuggiCreator, ZuggiCreatorEarning } from '../types';

const CREATOR_TOKEN_KEY = 'zuggi_creator_token';

function buildCreatorHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest'
  };
  if (includeJson) headers['Content-Type'] = 'application/json';
  try {
    const token = sessionStorage.getItem(CREATOR_TOKEN_KEY);
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
      headers['x-zuggi-user-token'] = token;
    }
  } catch {
    // ignore storage errors
  }
  return headers;
}

export interface LiveAdminTripRow {
  id: string;
  bookingId: string;
  loadId: string;
  status: string;
  pickupCity: string;
  deliveryCity: string;
  pickupLat: number | null;
  pickupLng: number | null;
  dropLat: number | null;
  dropLng: number | null;
  latestLat: number | null;
  latestLng: number | null;
  driverId: string;
  driverName: string;
  driverPhone: string;
  driverSelfieUrl: string | null;
  vehicleReg: string;
  receiverName: string;
  receiverPhone: string;
  pickupOtp?: string;
  deliveryPodPin: string;
  podVerified: boolean;
  geofenceOverridden: boolean;
  geofenceOverrideReason: string;
  updatedAt: string;
}

export interface AdminCommissionRow {
  bookingId: string;
  loadId: string;
  trackingCode?: string;
  route: string;
  partnerId: string;
  partnerName: string;
  partnerPhone: string;
  totalAgreedAmountInr: number;
  commissionAmountInr: number;
  commissionStatus?: 'PENDING' | 'VERIFICATION_PENDING' | 'PAID';
  commissionUtr: string;
  commissionReceiptUrl?: string;
  commissionSubmittedAt?: string;
  commissionPaidAt?: string;
  commissionRejectionReason?: string;
  partnerCommissionSettled?: boolean;
  podVerified: boolean;
  referralCode: string | null;
  completedAt: string;
}

export interface CreatorDashboardResponse {
  success: boolean;
  programActive?: boolean;
  commissionRate?: number;
  payoutCycleDays?: number;
  creator?: ZuggiCreator;
  summary?: {
    todayConfirmedEarnings: number;
    nextPayoutDue: number;
    nextEligibleDate: string | null;
    totalPaidToDate: number;
  };
  earnings?: Array<{
    id: string;
    settledDate: string;
    pickupCity: string;
    deliveryCity: string;
    loadAmount: number;
    commissionRate: number;
    commissionAmount: number;
    payoutEligibleDate: string;
    payoutStatus: 'ELIGIBLE' | 'PAID';
    payoutUtr: string | null;
    paidAt: string | null;
  }>;
  message?: string;
}

export const zuggiOpsClient = {
  async getAppSettings(): Promise<ZuggiAppSettings> {
    try {
      const res = await fetch('/api/ops/settings', { cache: 'no-store' });
      const data = await res.json();
      if (data?.success && data.settings) return data.settings;
    } catch {
      // fallback
    }
    return {
      platform_commission: { percent: 5 },
      referral_program: { active: true, commission_rate: 0.01, payout_cycle_days: 15 },
      upi_settlement: {
        upi_id: ZUGGI_OFFICIAL_UPI_ID,
        merchant_name: ZUGGI_UPI_PAYEE_NAME,
        support_phone: '+91 96789 44132'
      }
    };
  },

  async updateAppSettings(patch: Partial<ZuggiAppSettings>): Promise<{ success: boolean; settings?: ZuggiAppSettings; message?: string }> {
    const res = await fetch('/api/ops/settings', {
      method: 'PUT',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify(patch)
    });
    return res.json();
  },

  async validateReferralCode(code: string): Promise<{
    success: boolean;
    valid: boolean;
    programActive: boolean;
    code?: string;
    creatorName?: string;
    message?: string;
  }> {
    const clean = encodeURIComponent(code.trim().toUpperCase());
    const res = await fetch(`/api/ops/referral/validate/${clean}`, { cache: 'no-store' });
    return res.json();
  },

  async lookupDriverByPhone(phone: string): Promise<{
    success: boolean;
    driver?: {
      id: string;
      name: string;
      phone: string;
      role: string;
      selfieUrl: string | null;
      kycStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
      isVerified: boolean;
      city: string;
    };
    message?: string;
  }> {
    const res = await fetch(`/api/ops/driver/lookup-by-phone?phone=${encodeURIComponent(phone)}`, {
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(false)
    });
    return res.json();
  },

  async resendDeliveryPin(loadId: string, payload?: { receiverPhone?: string; receiverName?: string; pin?: string }): Promise<{
    success: boolean;
    message?: string;
  }> {
    const res = await fetch(`/api/ops/loads/${encodeURIComponent(loadId)}/resend-pin`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify(payload || {})
    });
    return res.json();
  },

  async completePodAndPin(bookingId: string, pin: string, podPhotoUrl: string): Promise<{
    success: boolean;
    commissionDue?: number;
    message?: string;
  }> {
    const cleanPayload = await sanitizeOversizedImagesInRecord({
      pin,
      podPhotoUrl,
      podUrl: podPhotoUrl
    });
    const res = await fetch(`/api/ops/bookings/${encodeURIComponent(bookingId)}/complete-pod`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify(cleanPayload)
    });
    return res.json();
  },

  async submitCommissionUtr(
    bookingId: string,
    utr: string,
    receiptUrl?: string,
    loadId?: string
  ): Promise<{ success: boolean; message?: string }> {
    const res = await fetch(`/api/ops/bookings/${encodeURIComponent(bookingId)}/submit-commission-utr`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify({ utr, receiptUrl, loadId })
    });
    return res.json();
  },

  async submitCommissionProof(payload: {
    items: Array<{ bookingId?: string; loadId?: string }>;
    utr: string;
    receiptUrl?: string;
  }): Promise<{ success: boolean; count?: number; message?: string }> {
    const res = await fetch('/api/ops/partner/submit-commission-proof', {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  // --- Admin Operations ---
  async getAdminLiveTrips(): Promise<{ success: boolean; trips: LiveAdminTripRow[] }> {
    const res = await fetch('/api/ops/admin/live-trips', {
      credentials: 'include',
      cache: 'no-store',
      headers: logisticsStore.buildAuthHeaders(false)
    });
    return res.json();
  },

  async overrideTripGeofence(tripId: string, reason: string, status?: string): Promise<{ success: boolean; message?: string }> {
    const res = await fetch(`/api/ops/admin/trips/${encodeURIComponent(tripId)}/geofence-override`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify({ reason, status })
    });
    return res.json();
  },

  async reviewDriverKyc(userId: string, decision: 'APPROVED' | 'REJECTED', reason?: string): Promise<{ success: boolean; message?: string }> {
    const res = await fetch(`/api/ops/admin/kyc/driver/${encodeURIComponent(userId)}`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify({ decision, reason })
    });
    return res.json();
  },

  async reviewVehicleKyc(vehicleId: string, decision: 'APPROVED' | 'REJECTED', reason?: string): Promise<{ success: boolean; message?: string }> {
    const res = await fetch(`/api/ops/admin/kyc/vehicle/${encodeURIComponent(vehicleId)}`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify({ decision, reason })
    });
    return res.json();
  },

  async getAdminPendingCommissions(): Promise<{ success: boolean; settlements: AdminCommissionRow[] }> {
    const res = await fetch('/api/ops/admin/commissions', {
      credentials: 'include',
      cache: 'no-store',
      headers: logisticsStore.buildAuthHeaders(false)
    });
    return res.json();
  },

  async settleAdminCommission(
    bookingId: string,
    utr?: string,
    loadId?: string
  ): Promise<{ success: boolean; message?: string }> {
    const res = await fetch(`/api/ops/admin/commissions/${encodeURIComponent(bookingId)}/settle`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify({ utr, loadId })
    });
    return res.json();
  },

  async rejectAdminCommission(
    bookingId: string,
    reason: string,
    loadId?: string
  ): Promise<{ success: boolean; message?: string }> {
    const res = await fetch(`/api/ops/admin/commissions/${encodeURIComponent(bookingId)}/reject`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify({ reason, loadId })
    });
    return res.json();
  },

  async patchAdminEntity(
    table: 'zuggi_users' | 'zuggi_vehicles' | 'zuggi_loads' | 'zuggi_bookings' | 'zuggi_bids' | 'zuggi_support_tickets',
    id: string,
    updates: Record<string, any>
  ): Promise<{ success: boolean; record?: any; message?: string }> {
    const cleanUpdates =
      table === 'zuggi_users' ||
      table === 'zuggi_loads' ||
      table === 'zuggi_vehicles' ||
      table === 'zuggi_bookings'
        ? await sanitizeOversizedImagesInRecord(updates)
        : updates;
    const res = await fetch(`/api/ops/admin/entity/${table}/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify({ updates: cleanUpdates })
    });
    return res.json();
  },

  // --- Admin Staff & Roles RBAC Management ---
  async getAdminStaff(): Promise<{
    success: boolean;
    staff: User[];
    diotpEnabled?: boolean;
    message?: string;
  }> {
    const res = await fetch('/api/ops/admin/staff', {
      credentials: 'include',
      cache: 'no-store',
      headers: logisticsStore.buildAuthHeaders(false)
    });
    const data = await res.json().catch(() => ({ success: false, staff: [] }));
    return {
      success: Boolean(res.ok && data?.success),
      staff: Array.isArray(data?.staff) ? data.staff : [],
      diotpEnabled: Boolean(data?.diotpEnabled),
      message: data?.message
    };
  },

  async createAdminStaff(payload: {
    name: string;
    phone: string;
    email?: string;
    designation: string;
    pin: string;
    permissions: AdminPermissionsMap;
  }): Promise<{ success: boolean; staff?: User; message?: string }> {
    const res = await fetch('/api/ops/admin/staff', {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify(payload)
    });
    return res.json().catch(() => ({ success: false, message: 'Request failed.' }));
  },

  async updateAdminStaff(
    id: string,
    payload: {
      name?: string;
      phone?: string;
      email?: string;
      designation?: string;
      pin?: string;
      permissions?: AdminPermissionsMap;
      isBlocked?: boolean;
      blockedReason?: string;
    }
  ): Promise<{ success: boolean; staff?: User; message?: string }> {
    const res = await fetch(`/api/ops/admin/staff/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify(payload)
    });
    return res.json().catch(() => ({ success: false, message: 'Request failed.' }));
  },

  async revokeAdminStaff(id: string): Promise<{ success: boolean; revokedId?: string; message?: string }> {
    const res = await fetch(`/api/ops/admin/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(false)
    });
    return res.json().catch(() => ({ success: false, message: 'Request failed.' }));
  },

  async getAdminCreators(): Promise<{
    success: boolean;
    creators: ZuggiCreator[];
    earnings: ZuggiCreatorEarning[];
    settings: ZuggiAppSettings;
  }> {
    const res = await fetch('/api/ops/admin/creators', {
      credentials: 'include',
      cache: 'no-store',
      headers: logisticsStore.buildAuthHeaders(false)
    });
    return res.json();
  },

  async createCreator(payload: {
    fullName: string;
    phone: string;
    email?: string;
    referralCode: string;
    upiId?: string;
  }): Promise<{ success: boolean; creator?: ZuggiCreator; message?: string }> {
    const res = await fetch('/api/ops/admin/creators', {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  async updateCreator(id: string, patch: { status?: string; fullName?: string; upiId?: string }): Promise<{ success: boolean; creator?: ZuggiCreator }> {
    const res = await fetch(`/api/ops/admin/creators/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify(patch)
    });
    return res.json();
  },

  async markCreatorEarningPaid(id: string, payoutUtr: string): Promise<{ success: boolean; message?: string }> {
    const res = await fetch(`/api/ops/admin/creator-earnings/${encodeURIComponent(id)}/pay`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify({ payoutUtr })
    });
    return res.json();
  },

  // --- Creator Portal ---
  getCreatorToken(): string | null {
    try {
      return sessionStorage.getItem(CREATOR_TOKEN_KEY);
    } catch {
      return null;
    }
  },

  setCreatorToken(token: string | null) {
    try {
      if (token) sessionStorage.setItem(CREATOR_TOKEN_KEY, token);
      else sessionStorage.removeItem(CREATOR_TOKEN_KEY);
    } catch {
      // ignore
    }
  },

  async sendCreatorOtp(phone: string): Promise<{
    ok?: boolean;
    success: boolean;
    request_id?: string;
    expires_at?: string;
    retry_after?: number;
    message?: string;
    previewOtp?: string;
  }> {
    const res = await fetch('/api/creator/send-otp', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ phone })
    });
    return res.json();
  },

  async verifyCreatorOtp(phone: string, requestId: string, code: string): Promise<{
    ok?: boolean;
    success: boolean;
    verified?: boolean;
    sessionToken?: string;
    creator?: ZuggiCreator;
    message?: string;
  }> {
    const res = await fetch('/api/creator/verify-otp', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ phone, request_id: requestId, code, otp: code })
    });
    const data = await res.json();
    if ((data?.ok || data?.success) && data.sessionToken) {
      this.setCreatorToken(data.sessionToken);
    }
    return data;
  },

  async getCreatorDashboard(): Promise<CreatorDashboardResponse> {
    const res = await fetch('/api/creator/dashboard', {
      cache: 'no-store',
      headers: buildCreatorHeaders(false)
    });
    return res.json();
  },

  async updateCreatorPayoutSettings(payload: {
    upiId?: string;
    bankDetails?: {
      accountHolderName?: string;
      bankName?: string;
      accountNumber?: string;
      ifscCode?: string;
    };
  }): Promise<{ success: boolean; creator?: ZuggiCreator; message?: string }> {
    const res = await fetch('/api/creator/payout-settings', {
      method: 'PUT',
      headers: buildCreatorHeaders(true),
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  async syncLoadDriverLocation(
    loadId: string,
    payload: { lat: number; lng: number; heading?: number; speedKmh?: number; status?: string }
  ): Promise<{ success: boolean; driverLocation?: { lat: number; lng: number; heading?: number; updatedAt: string }; message?: string }> {
    const res = await fetch(`/api/ops/loads/${encodeURIComponent(loadId)}/driver-location`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify(payload)
    });
    return res.json();
  },

  async verifyPickupPin(
    bookingId: string,
    pin: string,
    loadingProofUrl?: string
  ): Promise<{ success: boolean; status?: string; pickedUpAt?: string; message?: string }> {
    const res = await fetch(`/api/ops/bookings/${encodeURIComponent(bookingId)}/verify-pickup-pin`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify({ pin, loadingProofUrl })
    });
    return res.json();
  },

  async trackShipment(
    trackingCode: string,
    mobile: string
  ): Promise<{
    success: boolean;
    message?: string;
    shipment?: {
      id: string;
      trackingCode: string;
      status: string;
      createdAt: string;
      reassignedAt?: string | null;
      cancelledAt?: string | null;
      cancellationReason?: string | null;
      cancelledBy?: string | null;
      customerName: string;
      pickup: { city: string; address: string; state: string; lat: number; lng: number };
      delivery: { city: string; address: string; state: string; lat: number; lng: number };
      goodsDescription: string;
      weightKg: number;
      requiredVehicleCategory: string;
      pinsUnlocked: boolean;
      pickupOtp: string;
      deliveryOtp: string;
      pickedUpAt: string | null;
      driverLocation: { lat: number; lng: number; heading?: number; speedKmh?: number; updatedAt: string } | null;
      driver: {
        partnerId?: string;
        partnerCode?: string;
        name: string;
        phone: string;
        contactDisabled?: boolean;
        vehicleReg: string;
        vehicleType?: string;
        isVerified: boolean;
      } | null;
      podPhotoUrl: string | null;
      podVerified: boolean;
      completedAt: string | null;
      agreedAmountInr: number;
    };
  }> {
    const params = new URLSearchParams({
      id: trackingCode.trim().toUpperCase(),
      mobile: mobile.replace(/\D/g, '').slice(-10)
    });
    const res = await fetch(`/api/track?${params.toString()}`, {
      credentials: 'include',
      cache: 'no-store',
      headers: logisticsStore.buildAuthHeaders(false)
    });
    return res.json();
  },

  async findLoadsByMobile(mobile: string): Promise<{
    success: boolean;
    mobile?: string;
    unlocked?: boolean;
    message?: string;
    loads?: Array<{
      id: string;
      trackingCode: string;
      pickupCity: string;
      dropCity: string;
      createdAt: string;
      requiredVehicleCategory: string;
      goodsDescription: string;
      weightKg: number;
      status: string;
      milestoneLabel: string;
      hasAssignedTruck: boolean;
      hasPod: boolean;
      locked: boolean;
      cancelledAt?: string | null;
      cancellationReason?: string | null;
      cancelledBy?: string | null;
    }>;
  }> {
    const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
    const params = new URLSearchParams({ mobile: cleanMobile });
    const res = await fetch(`/api/track/by-mobile?${params.toString()}`, {
      credentials: 'include',
      cache: 'no-store',
      headers: logisticsStore.buildAuthHeaders(false)
    });
    return res.json();
  },

  async getShipperShipments(): Promise<{
    success: boolean;
    loads?: any[];
    bookings?: any[];
    message?: string;
  }> {
    const res = await fetch('/api/shipper/shipments', {
      credentials: 'include',
      cache: 'no-store',
      headers: logisticsStore.buildAuthHeaders(false)
    });
    return res.json();
  },

  async cancelShipperLoad(
    loadId: string,
    reason?: string
  ): Promise<{
    success: boolean;
    load?: any;
    message?: string;
  }> {
    const res = await fetch(`/api/shipper/loads/${encodeURIComponent(loadId)}/cancel`, {
      method: 'POST',
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(true),
      body: JSON.stringify({ reason: reason || 'Cancelled by Shipper' })
    });
    return res.json();
  },

  async fetchUserKycDocuments(userId: string): Promise<{
    success: boolean;
    userId?: string;
    documents?: {
      selfieUrl?: string;
      dlUrl?: string;
      panUrl?: string;
      aadhaarUrl?: string;
      bankProofUrl?: string;
    };
    kycMeta?: {
      email?: string;
      city?: string;
      state?: string;
      partnerCode?: string;
      pan?: string;
      dlNumber?: string;
      dlExpiry?: string;
      aadhaarNumber?: string;
      aadhaarLast4?: string;
      rcNumber?: string;
      dateOfBirth?: string;
      fatherName?: string;
      dlVehicleClasses?: string;
      accountStatus?: string;
      blockedReason?: string;
      kycDocStatuses?: Record<string, any>;
      kycDocNotes?: Record<string, string>;
      kycExtractedData?: Record<string, any>;
      preferredRoutes?: string[];
      bankDetails?: {
        accountHolderName?: string;
        bankName?: string;
        accountNumber?: string;
        ifscCode?: string;
        upiId?: string;
        isVerified?: boolean;
        updatedAt?: string;
      };
    };
    message?: string;
  }> {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), 5000)
        : null;
    try {
      const res = await fetch(`/api/db/kyc-documents/user/${encodeURIComponent(userId)}`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: logisticsStore.buildAuthHeaders(false),
        ...(controller ? { signal: controller.signal } : {})
      });
      return await res.json();
    } catch {
      return { success: false, message: 'Could not load user KYC documents.' };
    } finally {
      if (timer !== null && typeof window !== 'undefined') window.clearTimeout(timer);
    }
  },

  async fetchVehicleKycDocuments(vehicleId: string): Promise<{
    success: boolean;
    vehicleId?: string;
    documents?: {
      rcUrl?: string;
      insuranceUrl?: string;
      fitnessUrl?: string;
    };
    vehicleMeta?: {
      modelName?: string;
      bodyType?: string;
      permitType?: string;
      ownerNameOnRc?: string;
      fitnessValidUpto?: string;
      insuranceValidUpto?: string;
      driverName?: string;
      driverPhone?: string;
    };
    message?: string;
  }> {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), 5000)
        : null;
    try {
      const res = await fetch(`/api/db/kyc-documents/vehicle/${encodeURIComponent(vehicleId)}`, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: logisticsStore.buildAuthHeaders(false),
        ...(controller ? { signal: controller.signal } : {})
      });
      return await res.json();
    } catch {
      return { success: false, message: 'Could not load vehicle KYC documents.' };
    } finally {
      if (timer !== null && typeof window !== 'undefined') window.clearTimeout(timer);
    }
  }
};


