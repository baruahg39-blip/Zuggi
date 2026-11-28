import { logisticsStore } from './store';

export type OtpType = 'trip_start' | 'delivery_confirm';
export type PartnerVerificationStatus =
  | 'unverified'
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'documents_required'
  | 'suspended';
export type PartnerTier = 'Standard Partner' | 'Trusted Partner' | 'Premium Partner';
export type ComplaintCategory =
  | 'Driver did not arrive'
  | 'Vehicle unavailable'
  | 'Driver cancelled'
  | 'Payment-related issue'
  | 'Delivery-related issue'
  | 'Other complaint';
export type ComplaintStatus = 'Open' | 'Under Review' | 'Resolved' | 'Rejected';

export const COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  'Driver did not arrive',
  'Vehicle unavailable',
  'Driver cancelled',
  'Payment-related issue',
  'Delivery-related issue',
  'Other complaint'
];

export const COMPLAINT_STATUSES: ComplaintStatus[] = [
  'Open',
  'Under Review',
  'Resolved',
  'Rejected'
];

export const BOOKING_PROTECTION_PROMISE =
  'Book through Zuggi for recorded bookings, verified partners, trip updates and customer support.';

export interface OtpStatusSummary {
  id: string;
  bookingId: string;
  bookingReference: string;
  otpType: OtpType;
  status: 'active' | 'verified' | 'expired' | 'locked' | 'invalidated';
  attempts: number;
  maxAttempts: number;
  expiresAt: string;
  deliveryChannel: 'sms' | 'in_app_authenticated';
  smsDispatched: boolean;
  smsProviderNote: string | null;
  verifiedAt: string | null;
  verifiedByUserId: string | null;
  createdAt: string;
}

export interface PartnerBadgeInfo {
  partnerUserId: string;
  badgeActive: boolean;
  verificationStatus: PartnerVerificationStatus;
  tier: PartnerTier;
  visibilityPriorityScore: number;
  completedTrips: number;
  averageRating: number;
}

export interface PartnerPerformanceData {
  partnerUserId: string;
  partnerName: string;
  partnerRole: string;
  acceptedBookings: number;
  completedTrips: number;
  cancelledTrips: number;
  averageRating: number;
  completionRate: number;
  tier: PartnerTier;
  badgeActive: boolean;
  verificationStatus: PartnerVerificationStatus;
  verification: any | null;
  recentTrips: Array<{
    bookingId: string;
    bookingReference: string;
    pickupLocation: string;
    dropLocation: string;
    status: string;
    totalAmountInr: number;
    paymentStatus: string;
    createdAt: string;
  }>;
  settlementHistory: Array<{
    bookingId: string;
    bookingReference: string;
    grossAmountInr: number;
    paymentStatus: string;
    settlementStatus: string;
    recordedAt: string;
  }>;
  visibilityPriorityScore: number;
}

export interface LoyaltySummaryResponse {
  success: boolean;
  loyaltyEnabled: boolean;
  nonWithdrawableNotice: string;
  account: {
    user_id: string;
    available_credits_inr: number;
    lifetime_earned_inr: number;
    lifetime_redeemed_inr: number;
    verified_completed_trips: number;
  };
  milestones: Array<{
    code: string;
    tripsRequired: number;
    creditInr: number;
    label: string;
    achieved: boolean;
  }>;
  rules: {
    minBookingValueInr: number;
    maxRedemptionPerBookingInr: number;
  };
  transactions: Array<{
    id: string;
    booking_id: string | null;
    booking_reference: string | null;
    tx_type: string;
    milestone_code: string | null;
    amount_inr: number;
    is_withdrawable: false;
    status: string;
    description: string;
    created_at: string;
  }>;
}

export interface ReferralSummaryResponse {
  success: boolean;
  role: 'customer' | 'partner';
  programEnabled: boolean;
  partnerVerified: boolean;
  referralCode: string | null;
  eligibilityNotice: string;
  rules: Record<string, any>;
  stats: {
    totalReferred: number;
    creditedCount: number;
    pendingCount: number;
    totalCreditedInr: number;
  };
  history: Array<{
    id: string;
    referral_type: 'customer' | 'partner';
    referral_code: string;
    referrer_user_id: string;
    referred_user_id: string;
    qualifying_trips_count: number;
    reward_amount_inr: number;
    reward_benefit_label: string | null;
    status: string;
    created_at: string;
    credited_at: string | null;
    reversed_at: string | null;
    reversal_reason: string | null;
  }>;
}

export interface BookingComplaintItem {
  id: string;
  complaint_code: string;
  booking_id: string;
  booking_reference: string | null;
  customer_id: string;
  customer_name: string | null;
  partner_id: string | null;
  category: ComplaintCategory;
  description: string;
  status: ComplaintStatus;
  internal_notes?: string | null;
  resolution_details: string | null;
  history: Array<{ at: string; actor: string; status: ComplaintStatus; note: string }>;
  created_at: string;
  updated_at: string;
}

export interface ProtectionIncidentItem {
  id: string;
  booking_id: string;
  booking_reference: string | null;
  customer_id: string;
  original_driver_id: string | null;
  original_vehicle_id: string | null;
  incident_type: string;
  cancellation_reason: string;
  status: string;
  customer_notified_at: string;
  replacement_vehicle_id: string | null;
  replacement_driver_name: string | null;
  replacement_driver_phone: string | null;
  replacement_vehicle_number: string | null;
  admin_notes: string | null;
  handled_by: string | null;
  history: Array<{ at: string; actor: string; status: string; note: string }>;
  created_at: string;
  updated_at: string;
}

export interface TrustProgramSettingsClient {
  id: string;
  loyalty_enabled: boolean;
  loyalty_milestone_2_credit_inr: number;
  loyalty_milestone_5_credit_inr: number;
  loyalty_milestone_10_credit_inr: number;
  loyalty_milestone_10_label: string;
  loyalty_min_booking_value_inr: number;
  loyalty_max_redemption_per_booking_inr: number;
  customer_referral_enabled: boolean;
  customer_referral_reward_inr: number;
  customer_referral_min_booking_inr: number;
  customer_referral_max_reward_cap_inr: number;
  partner_referral_enabled: boolean;
  partner_referral_required_trips: number;
  partner_referral_benefit_label: string;
  partner_referral_credit_inr: number;
  partner_referral_max_reward_cap_inr: number;
  trusted_min_completed_trips: number;
  trusted_min_rating: number;
  trusted_min_completion_rate: number;
  premium_min_completed_trips: number;
  premium_min_rating: number;
  premium_min_completion_rate: number;
  updated_by?: string | null;
  updated_at?: string;
}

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

export function formatBookingReference(bookingId: string, existingRef?: string): string {
  if (existingRef && existingRef.trim()) return existingRef.trim();
  const clean = (bookingId || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const suffix = clean.slice(-8).padStart(6, '0');
  return `ZUG-${suffix}`;
}

export const trustClient = {
  getBookingProtection(bookingId: string) {
    return apiJson<{
      success: boolean;
      protection: {
        bookingId: string;
        bookingReference: string;
        promiseText: string;
        contactDetailsUnlocked: boolean;
        tripStartOtp: OtpStatusSummary | null;
        deliveryConfirmOtp: OtpStatusSummary | null;
        incidents: ProtectionIncidentItem[];
      };
    }>(`/api/trust/bookings/${encodeURIComponent(bookingId)}/protection`);
  },

  recordDriverCancellation(
    bookingId: string,
    payload: { reason: string; customerId?: string; driverId?: string; vehicleId?: string; status?: string }
  ) {
    return apiJson<{ success: boolean; incident: ProtectionIncidentItem; customerNotification: string }>(
      `/api/trust/bookings/${encodeURIComponent(bookingId)}/driver-cancel`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  generateTripOtp(payload: {
    bookingId: string;
    otpType: OtpType;
    customerId?: string;
    driverId?: string;
    ownerId?: string;
    status?: string;
    customerPhone?: string;
  }) {
    return apiJson<{
      success: boolean;
      otpCode: string;
      deliveryMode: 'sms' | 'in_app_authenticated';
      smsDispatched: boolean;
      smsNote: string;
      otp: OtpStatusSummary;
    }>('/api/trust/otp/generate', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  verifyTripOtp(payload: { bookingId: string; otpType: OtpType; otpCode: string }) {
    return apiJson<{
      success: boolean;
      verified: boolean;
      otpType: OtpType;
      verifiedAt: string;
      otp: OtpStatusSummary;
    }>('/api/trust/otp/verify', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  getOtpStatus(bookingId: string) {
    return apiJson<{
      success: boolean;
      bookingId: string;
      bookingReference: string;
      tripStart: OtpStatusSummary | null;
      deliveryConfirm: OtpStatusSummary | null;
    }>(`/api/trust/otp/${encodeURIComponent(bookingId)}/status`);
  },

  getVerifiedPartnerMap() {
    return apiJson<{ success: boolean; partners: Record<string, PartnerBadgeInfo> }>(
      '/api/trust/partners/verified-map'
    );
  },

  getPartnerPerformance(partnerId?: string) {
    const qs = partnerId ? `?partnerId=${encodeURIComponent(partnerId)}` : '';
    return apiJson<{
      success: boolean;
      performance: PartnerPerformanceData;
      verificationHistory: any[];
      tierCriteria: any;
    }>(`/api/trust/partner/performance${qs}`);
  },

  requestPartnerVerification(payload: { partnerName?: string; vehicleDocsSubmitted?: boolean; notes?: string }) {
    return apiJson<{ success: boolean; verification: any }>('/api/trust/partner/verification/request', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  getLoyaltySummary() {
    return apiJson<LoyaltySummaryResponse>('/api/trust/loyalty/summary');
  },

  evaluateLoyaltyTrip(payload: {
    bookingId: string;
    customerId?: string;
    status?: string;
    totalAmount?: number;
    paymentStatus?: string;
  }) {
    return apiJson<any>('/api/trust/loyalty/evaluate-trip', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  redeemLoyaltyCredit(payload: { bookingId: string; amountInr: number }) {
    return apiJson<any>('/api/trust/loyalty/redeem', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  getMyReferrals() {
    return apiJson<ReferralSummaryResponse>('/api/trust/referrals/me');
  },

  applyReferralCode(payload: { referralCode: string; phone?: string; deviceFingerprint?: string }) {
    return apiJson<{ success: boolean; message: string; event: any }>('/api/trust/referrals/apply', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  evaluateReferral(payload: {
    bookingId?: string;
    status?: string;
    totalAmount?: number;
    paymentStatus?: string;
    referredUserId?: string;
  }) {
    return apiJson<any>('/api/trust/referrals/evaluate', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  createComplaint(payload: {
    bookingId: string;
    category: ComplaintCategory;
    description: string;
    customerName?: string;
    partnerId?: string;
  }) {
    return apiJson<{ success: boolean; complaint: BookingComplaintItem; note: string }>(
      '/api/trust/complaints',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  getComplaints(params?: { bookingId?: string; status?: string }) {
    const q = new URLSearchParams();
    if (params?.bookingId) q.set('bookingId', params.bookingId);
    if (params?.status) q.set('status', params.status);
    const suffix = q.toString() ? `?${q.toString()}` : '';
    return apiJson<{ success: boolean; complaints: BookingComplaintItem[] }>(`/api/trust/complaints${suffix}`);
  },

  // Admin endpoints
  getAdminOverview() {
    return apiJson<{
      success: boolean;
      nativeTablesActive: boolean;
      settings: TrustProgramSettingsClient;
      partners: PartnerPerformanceData[];
      verificationLogs: any[];
      complaints: BookingComplaintItem[];
      otpLogs: OtpStatusSummary[];
      protectionIncidents: ProtectionIncidentItem[];
      referralEvents: any[];
      rewardTransactions: any[];
      auditLogs: any[];
    }>('/api/trust/admin/overview');
  },

  updateAdminSettings(settings: Partial<TrustProgramSettingsClient>) {
    return apiJson<{ success: boolean; settings: TrustProgramSettingsClient }>('/api/trust/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(settings)
    });
  },

  updatePartnerVerification(
    partnerId: string,
    payload: {
      action: 'approve' | 'reject' | 'request_documents' | 'suspend' | 'reinstate';
      vehicleDocsSubmitted?: boolean;
      identityVerified?: boolean;
      vehicleInfoVerified?: boolean;
      partnerName?: string;
      partnerRole?: string;
      notes?: string;
      requestedDocuments?: string;
    }
  ) {
    return apiJson<{ success: boolean; verification: any }>(
      `/api/trust/admin/partners/${encodeURIComponent(partnerId)}/verification`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  updateAdminComplaint(
    complaintId: string,
    payload: { status: ComplaintStatus; internalNotes?: string; resolutionDetails?: string }
  ) {
    return apiJson<{ success: boolean; complaint: BookingComplaintItem }>(
      `/api/trust/admin/complaints/${encodeURIComponent(complaintId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) }
    );
  },

  resolveProtectionIncident(
    incidentId: string,
    payload: {
      action: 'seeking_replacement' | 'replacement_assigned' | 'fallback_policy_applied' | 'closed';
      replacementDriverName?: string;
      replacementDriverPhone?: string;
      replacementVehicleNumber?: string;
      replacementVehicleId?: string;
      adminNotes?: string;
    }
  ) {
    return apiJson<{ success: boolean; incident: ProtectionIncidentItem }>(
      `/api/trust/admin/protection/${encodeURIComponent(incidentId)}/resolve`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  reverseReferralReward(referralId: string, reason: string) {
    return apiJson<{ success: boolean; event: any }>(
      `/api/trust/admin/referrals/${encodeURIComponent(referralId)}/reverse`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    );
  }
};
