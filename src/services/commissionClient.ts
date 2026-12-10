import { logisticsStore } from './store';

export type CommissionInvoiceStatus =
  | 'Pending Verification'
  | 'Generated'
  | 'Payment Pending'
  | 'Overdue'
  | 'Paid'
  | 'Under Dispute'
  | 'Cancelled';

export type CommissionPaymentMethod = 'upi' | 'payment_gateway' | 'bank_transfer_neft_imps';
export type CommissionPaymentStatus = 'initiated' | 'pending_verification' | 'verified' | 'failed' | 'rejected';

export interface CommissionSettings {
  id: string;
  default_commission_rate_pct: number;
  category_rates_json: Record<string, number>;
  transporter_overrides_json: Record<string, number>;
  grace_period_hours: number;
  gst_enabled: boolean;
  gst_rate_pct: number;
  sac_code: string;
  allow_partial_payments: boolean;
  business_legal_name: string;
  business_address: string;
  business_gstin: string | null;
  business_pan: string | null;
  settlement_bank_name: string | null;
  settlement_bank_account: string | null;
  settlement_bank_ifsc: string | null;
  settlement_upi_id: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface CommissionPreview {
  freightAmountInr: number;
  commissionRatePct: number;
  commissionAmountInr: number;
  gstApplicable: boolean;
  gstRatePct: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  gstAmountInr: number;
  totalPayableInr: number;
  transporterNetProceedsInr: number;
  gracePeriodHours: number;
  paymentModelNotice: string;
  obligationNotice: string;
  loadAccessRestricted: boolean;
  restrictionReason: string | null;
}

export interface CommissionAccessStatus {
  transporterId: string;
  canDiscoverAndAcceptNewLoads: boolean;
  isRestricted: boolean;
  restrictionReason: string | null;
  overdueInvoiceCount: number;
  overdueAmountInr: number;
  manualOverrideActive: boolean;
  duplicateEvasionFlag: boolean;
  alwaysAllowed: string[];
}

export interface CommissionInvoice {
  id: string;
  invoice_number: string;
  booking_id: string;
  agreement_id: string | null;
  transporter_id: string;
  transporter_name: string | null;
  transporter_phone: string | null;
  transporter_gstin: string | null;
  customer_id: string | null;
  customer_name: string | null;
  driver_id: string | null;
  route_summary: string | null;
  freight_amount_inr: number;
  commission_rate_pct: number;
  commission_amount_inr: number;
  gst_applicable: boolean;
  gst_rate_pct: number;
  cgst_inr: number;
  sgst_inr: number;
  igst_inr: number;
  gst_amount_inr: number;
  total_payable_inr: number;
  paid_amount_inr: number;
  remaining_balance_inr: number;
  sac_code: string;
  pod_reference: string | null;
  status: CommissionInvoiceStatus;
  invoice_date: string;
  due_date: string;
  paid_at: string | null;
  latest_payment_reference: string | null;
  dispute_reason: string | null;
  dispute_opened_by: string | null;
  dispute_opened_at: string | null;
  dispute_resolution_note: string | null;
  cancelled_by: string | null;
  cancellation_reason: string | null;
  cancelled_at: string | null;
  business_snapshot: {
    business_legal_name?: string;
    business_address?: string;
    business_gstin?: string | null;
    business_udyam?: string | null;
    business_pan?: string | null;
    settlement_bank_name?: string | null;
    settlement_bank_account?: string | null;
    settlement_bank_ifsc?: string | null;
    settlement_upi_id?: string | null;
    tax_note?: string;
  };
  created_at: string;
  updated_at: string;
}

export interface CommissionPayment {
  id: string;
  invoice_id: string;
  invoice_number: string;
  booking_id: string;
  transporter_id: string;
  amount_inr: number;
  payment_method: CommissionPaymentMethod;
  gateway_provider: string | null;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  manual_reference_utr: string | null;
  webhook_event_id: string | null;
  status: CommissionPaymentStatus;
  verified_on_backend: boolean;
  verified_by: string | null;
  verified_at: string | null;
  failure_or_rejection_reason: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface CommissionLedgerEntry {
  id: string;
  transporter_id: string;
  invoice_id: string | null;
  payment_id: string | null;
  booking_id: string | null;
  entry_type: 'invoice_charge' | 'payment_credit' | 'invoice_cancellation' | 'admin_adjustment';
  debit_inr: number;
  credit_inr: number;
  running_outstanding_inr: number;
  description: string;
  dedup_key: string | null;
  created_by: string;
  created_at: string;
}

export interface CommissionRestriction {
  transporter_id: string;
  is_restricted: boolean;
  restriction_reason: string | null;
  overdue_invoice_count: number;
  overdue_amount_inr: number;
  restricted_at: string | null;
  restored_at: string | null;
  manual_override_active: boolean;
  manual_override_by: string | null;
  manual_override_reason: string | null;
  manual_override_expires_at: string | null;
  duplicate_evasion_flag: boolean;
  duplicate_evasion_details: string | null;
  updated_at: string;
}

export interface CommissionAuditLog {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface CommissionNotificationItem {
  id: string;
  recipientId: string;
  recipientRole: 'vehicle_owner' | 'fleet_partner' | 'transporter' | 'driver' | 'admin';
  eventType:
    | 'invoice_generated'
    | 'payment_due'
    | 'payment_reminder'
    | 'commission_overdue'
    | 'load_access_restricted'
    | 'payment_received'
    | 'load_access_restored'
    | 'dispute_opened'
    | 'dispute_resolved';
  title: string;
  message: string;
  linkId?: string;
  createdAt: string;
}

export interface TransporterCommissionDashboardResponse {
  success: boolean;
  summary: {
    transporterId: string;
    totalCompletedBookings: number;
    totalCommissionGeneratedInr: number;
    totalCommissionPaidInr: number;
    outstandingCommissionInr: number;
    overdueCommissionInr: number;
    pendingInvoicesCount: number;
    nextPaymentDueDate: string | null;
    loadAccessStatus: 'Active' | 'Restricted';
    restriction: CommissionRestriction;
    applicableCommissionRatePct: number;
    gracePeriodHours: number;
    allowPartialPayments: boolean;
    paymentDestination: {
      bankName: string | null;
      accountNumber: string | null;
      ifsc: string | null;
      upiId: string | null;
      gatewayConfigured: boolean;
    };
  };
  invoices: CommissionInvoice[];
  payments: CommissionPayment[];
  ledger: CommissionLedgerEntry[];
  notifications: CommissionNotificationItem[];
}

export interface AdminCommissionOverviewResponse {
  success: boolean;
  nativeTablesActive: boolean;
  settings: CommissionSettings;
  totals: {
    totalCommissionGeneratedInr: number;
    totalCommissionCollectedInr: number;
    totalOutstandingCommissionInr: number;
    overdueInvoicesCount: number;
    underDisputeCount: number;
    pendingManualPaymentsCount: number;
  };
  invoices: CommissionInvoice[];
  payments: CommissionPayment[];
  restrictions: CommissionRestriction[];
  auditLogs: CommissionAuditLog[];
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
    const err = new Error(data?.message || `Request failed (${resp.status})`) as Error & {
      code?: string;
      status?: number;
    };
    err.code = data?.code;
    err.status = resp.status;
    throw err;
  }
  return data as T;
}

// Track which server commission notification IDs we already bridged into the existing logisticsStore notification feed
const syncedCommissionNotificationIds = new Set<string>();

export function syncCommissionNotificationsToStore(
  notifications: CommissionNotificationItem[] | undefined
): void {
  if (!Array.isArray(notifications) || notifications.length === 0) return;
  for (const item of notifications) {
    if (!item?.id || syncedCommissionNotificationIds.has(item.id)) continue;
    syncedCommissionNotificationIds.add(item.id);

    const mappedType: 'payment_received' | 'alert' | 'booking_confirmed' =
      item.eventType === 'payment_received' || item.eventType === 'load_access_restored'
        ? 'payment_received'
        : item.eventType === 'commission_overdue' ||
            item.eventType === 'load_access_restricted' ||
            item.eventType === 'dispute_opened'
          ? 'alert'
          : 'booking_confirmed';

    const mappedRole: 'driver' | 'admin' | 'vehicle_owner' | 'fleet_partner' =
      item.recipientRole === 'driver'
        ? 'driver'
        : item.recipientRole === 'admin'
          ? 'admin'
          : item.recipientRole === 'fleet_partner'
            ? 'fleet_partner'
            : 'vehicle_owner';

    logisticsStore.addNotification({
      recipientRole: mappedRole,
      recipientId: item.recipientId,
      title: item.title,
      message: item.message,
      type: mappedType,
      linkId: item.linkId
    });
  }
}

export const commissionClient = {
  getPreview(params: { freightAmount: number; vehicleCategory?: string; transporterId?: string }) {
    const qs = new URLSearchParams();
    qs.set('freightAmount', String(params.freightAmount || 0));
    if (params.vehicleCategory) qs.set('vehicleCategory', params.vehicleCategory);
    if (params.transporterId) qs.set('transporterId', params.transporterId);
    return apiJson<{ success: boolean; preview: CommissionPreview }>(`/api/commissions/preview?${qs.toString()}`);
  },

  getAccessStatus(transporterId?: string) {
    const qs = transporterId ? `?transporterId=${encodeURIComponent(transporterId)}` : '';
    return apiJson<{ success: boolean; access: CommissionAccessStatus }>(`/api/commissions/access-status${qs}`);
  },

  acceptCommissionTerms(payload: {
    bookingId: string;
    loadId?: string;
    freightAmountInr: number;
    vehicleCategory?: string;
    transporterId?: string;
    transporterName?: string;
    driverId?: string;
    customerId?: string;
    customerName?: string;
    termsAccepted: boolean;
  }) {
    return apiJson<{ success: boolean; alreadyFrozen?: boolean; agreement: any }>(
      '/api/commissions/agreements/accept',
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  submitPod(
    bookingId: string,
    payload: {
      podReference: string;
      podVerified?: boolean;
      routeSummary?: string;
      transporterId?: string;
      transporterName?: string;
      driverId?: string;
      customerId?: string;
      customerName?: string;
      freightAmountInr?: number;
      vehicleCategory?: string;
      loadId?: string;
    }
  ) {
    return apiJson<{
      success: boolean;
      duplicatePodIgnored: boolean;
      invoiceGenerated: boolean;
      reason: string;
      invoice: CommissionInvoice | null;
    }>(`/api/commissions/bookings/${encodeURIComponent(bookingId)}/pod-submit`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  confirmDelivery(
    bookingId: string,
    payload?: {
      deliveryOtpVerifiedOnServer?: boolean;
      disputed?: boolean;
      disputeReason?: string;
      routeSummary?: string;
    }
  ) {
    return apiJson<{
      success: boolean;
      invoiceGenerated: boolean;
      reason: string;
      invoice: CommissionInvoice | null;
    }>(`/api/commissions/bookings/${encodeURIComponent(bookingId)}/delivery-confirm`, {
      method: 'POST',
      body: JSON.stringify(payload || {})
    });
  },

  cancelBookingAgreement(bookingId: string) {
    return apiJson<{ success: boolean }>(
      `/api/commissions/bookings/${encodeURIComponent(bookingId)}/cancel`,
      { method: 'POST', body: JSON.stringify({}) }
    );
  },

  getTransporterDashboard(transporterId?: string) {
    const qs = transporterId ? `?transporterId=${encodeURIComponent(transporterId)}` : '';
    return apiJson<TransporterCommissionDashboardResponse>(`/api/commissions/transporter/dashboard${qs}`);
  },

  initiatePayment(
    invoiceId: string,
    payload: {
      paymentMethod: CommissionPaymentMethod;
      amountInr?: number;
      manualReferenceUtr?: string;
      notes?: string;
    }
  ) {
    return apiJson<{
      success: boolean;
      mode: string;
      message: string;
      payment: CommissionPayment;
      gatewayOrder?: {
        orderId: string;
        paymentSessionId: string | null;
        environment: string;
        gatewayConfigured: boolean;
      };
    }>(`/api/commissions/invoices/${encodeURIComponent(invoiceId)}/pay`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  verifyGatewayPayment(paymentId: string) {
    return apiJson<{
      success: boolean;
      verified: boolean;
      idempotent?: boolean;
      invoice?: CommissionInvoice;
      restriction?: CommissionRestriction;
      message?: string;
    }>(`/api/commissions/payments/${encodeURIComponent(paymentId)}/verify`, {
      method: 'POST',
      body: JSON.stringify({})
    });
  },

  openDispute(invoiceId: string, reason: string) {
    return apiJson<{ success: boolean; invoice: CommissionInvoice }>(
      `/api/commissions/invoices/${encodeURIComponent(invoiceId)}/dispute`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    );
  },

  // --- Admin Endpoints ---
  getAdminOverview(filters?: {
    transporterId?: string;
    bookingId?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
  }) {
    const qs = new URLSearchParams();
    if (filters?.transporterId) qs.set('transporterId', filters.transporterId);
    if (filters?.bookingId) qs.set('bookingId', filters.bookingId);
    if (filters?.status && filters.status !== 'ALL') qs.set('status', filters.status);
    if (filters?.fromDate) qs.set('fromDate', filters.fromDate);
    if (filters?.toDate) qs.set('toDate', filters.toDate);
    const query = qs.toString();
    return apiJson<AdminCommissionOverviewResponse>(
      `/api/commissions/admin/overview${query ? `?${query}` : ''}`
    );
  },

  updateAdminSettings(payload: Partial<CommissionSettings>) {
    return apiJson<{ success: boolean; settings: CommissionSettings }>('/api/commissions/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
  },

  verifyManualPayment(paymentId: string, payload: { approve: boolean; reason?: string }) {
    return apiJson<{ success: boolean; invoice?: CommissionInvoice; payment?: CommissionPayment }>(
      `/api/commissions/admin/payments/${encodeURIComponent(paymentId)}/verify-manual`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  resolveDispute(invoiceId: string, payload: { resolution: 'uphold_payable' | 'cancel_invoice'; note: string }) {
    return apiJson<{ success: boolean; invoice: CommissionInvoice; restriction: CommissionRestriction }>(
      `/api/commissions/admin/invoices/${encodeURIComponent(invoiceId)}/resolve-dispute`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  cancelInvoice(invoiceId: string, reason: string) {
    return apiJson<{ success: boolean; invoice: CommissionInvoice; restriction: CommissionRestriction }>(
      `/api/commissions/admin/invoices/${encodeURIComponent(invoiceId)}/cancel`,
      { method: 'POST', body: JSON.stringify({ reason }) }
    );
  },

  restoreTransporterAccess(transporterId: string, payload: { reason: string; durationHours: number }) {
    return apiJson<{ success: boolean; restriction: CommissionRestriction }>(
      `/api/commissions/admin/transporters/${encodeURIComponent(transporterId)}/restore-access`,
      { method: 'POST', body: JSON.stringify(payload) }
    );
  },

  async downloadAdminCsv(filters?: {
    transporterId?: string;
    bookingId?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
  }): Promise<void> {
    const qs = new URLSearchParams();
    if (filters?.transporterId) qs.set('transporterId', filters.transporterId);
    if (filters?.bookingId) qs.set('bookingId', filters.bookingId);
    if (filters?.status && filters.status !== 'ALL') qs.set('status', filters.status);
    if (filters?.fromDate) qs.set('fromDate', filters.fromDate);
    if (filters?.toDate) qs.set('toDate', filters.toDate);
    const query = qs.toString();

    const resp = await fetch(`/api/commissions/admin/export-csv${query ? `?${query}` : ''}`, {
      credentials: 'include',
      headers: logisticsStore.buildAuthHeaders(false)
    });
    if (!resp.ok) {
      throw new Error('Failed to export commission CSV report.');
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `zuggi-commission-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }
};
