import type { Booking, BusinessPaymentSettings, LoadItem, User, ZuggiAppSettings } from '../types';
import { ZUGGI_OFFICIAL_UPI_ID, ZUGGI_UPI_PAYEE_NAME } from '../constants/businessRegistration';

export type PartnerTripCommissionStatus = 'PENDING' | 'VERIFICATION_PENDING' | 'PAID';

export interface PartnerCommissionItem {
  key: string;
  bookingId?: string;
  loadId?: string;
  trackingCode: string;
  route: string;
  tripDate: string;
  totalFreightInr: number;
  commissionAmountInr: number;
  status: PartnerTripCommissionStatus;
  utr: string;
  receiptUrl: string;
  paidAt?: string;
  rejectionReason?: string;
}

export interface PartnerCommissionSummary {
  items: PartnerCommissionItem[];
  pendingItems: PartnerCommissionItem[];
  verifyingItems: PartnerCommissionItem[];
  paidItems: PartnerCommissionItem[];
  actionableItems: PartnerCommissionItem[];
  pendingAmountInr: number;
  verifyingAmountInr: number;
  paidAmountInr: number;
  hasUnpaid: boolean;
  hasVerifying: boolean;
}

export function resolveTripCommissionStatus(
  booking?: Booking | null,
  load?: LoadItem | null
): PartnerTripCommissionStatus {
  if (
    booking?.partnerCommissionSettled === true ||
    booking?.commissionStatus === 'PAID' ||
    booking?.driverCommissionStatus === 'paid' ||
    load?.partnerCommissionSettled === true ||
    load?.commissionStatus === 'PAID'
  ) {
    return 'PAID';
  }
  if (
    booking?.commissionStatus === 'VERIFICATION_PENDING' ||
    booking?.driverCommissionStatus === 'verifying_utr' ||
    load?.commissionStatus === 'VERIFICATION_PENDING'
  ) {
    return 'VERIFICATION_PENDING';
  }
  return 'PENDING';
}

export function resolveConfiguredMerchantUpi(
  appSettings?: ZuggiAppSettings | null,
  businessPayment?: BusinessPaymentSettings | null
): { upiId: string; payeeName: string; hasConfiguredUpi: boolean } {
  const fromSettings = appSettings?.upi_settlement?.upi_id?.trim();
  const fromBusiness = businessPayment?.upiId?.trim();
  const envUpi =
    ((import.meta as any).env?.VITE_ZUGGI_MERCHANT_UPI as string | undefined)?.trim() ||
    ((import.meta as any).env?.VITE_ZUGGI_UPI_ID as string | undefined)?.trim() ||
    '';

  const validSettingsUpi =
    fromSettings && fromSettings !== 'zuggi.logistics@hdfcbank' ? fromSettings : '';
  const validBusinessUpi =
    fromBusiness && fromBusiness !== 'zuggi.logistics@hdfcbank' ? fromBusiness : '';

  const upiId = validSettingsUpi || validBusinessUpi || envUpi || ZUGGI_OFFICIAL_UPI_ID;
  const payeeName =
    businessPayment?.businessName?.trim() || ZUGGI_UPI_PAYEE_NAME || 'Zuggi';

  return {
    upiId,
    payeeName,
    hasConfiguredUpi: Boolean(upiId && upiId.trim().length > 0)
  };
}

export function computePartnerCommissionSummary(
  user: User,
  bookings: Booking[],
  loads: LoadItem[]
): PartnerCommissionSummary {
  const uid = String(user.id || '');
  const loadMap = new Map<string, LoadItem>(loads.map((l) => [String(l.id), l]));
  const seenLoadIds = new Set<string>();
  const items: PartnerCommissionItem[] = [];

  for (const b of bookings) {
    const anyB = b as Booking & { partnerId?: string; assignedPartnerId?: string };
    const isMine =
      String(b.driverId || '') === uid ||
      String(b.transporterId || '') === uid ||
      String(anyB.partnerId || '') === uid ||
      String(anyB.assignedPartnerId || '') === uid;
    if (!isMine) continue;

    const load = b.loadId ? loadMap.get(String(b.loadId)) : undefined;
    const st = String(b.status || '').toLowerCase();
    const loadSt = String(load?.status || '').toLowerCase();
    const commStatus = resolveTripCommissionStatus(b, load);
    const isCompleted =
      st === 'completed' ||
      st === 'delivered' ||
      loadSt === 'completed' ||
      loadSt === 'delivered' ||
      b.podVerified === true ||
      commStatus !== 'PENDING';
    if (!isCompleted) continue;

    if (b.loadId) seenLoadIds.add(String(b.loadId));

    const totalFreight = Number(
      b.totalAgreedAmountInr || load?.agreedAmountInr || load?.estimatedPriceInr || 0
    );
    const rawComm =
      b.commissionAmountInr ??
      b.partnerCommissionAmount ??
      b.platformCommissionInr ??
      b.driverCommissionDueInr ??
      load?.commissionAmountInr ??
      Math.round(totalFreight * 0.05);
    const commissionAmountInr = Math.max(0, Math.round(Number(rawComm) || 0));
    const trackingCode =
      load?.trackingCode ||
      `ZUG-LD-${String(b.id).replace(/\D/g, '').slice(-4) || String(b.id).slice(-4).toUpperCase()}`;

    items.push({
      key: `b_${b.id}`,
      bookingId: b.id,
      loadId: b.loadId || load?.id,
      trackingCode,
      route: `${load?.pickup?.city || b.pickup?.city || 'Origin'} → ${
        load?.delivery?.city || b.delivery?.city || 'Destination'
      }`,
      tripDate: b.completedAt || load?.completedAt || b.createdAt,
      totalFreightInr: totalFreight,
      commissionAmountInr,
      status: commStatus,
      utr: b.commissionUtr || b.driverCommissionUtr || load?.commissionUtr || '',
      receiptUrl: b.commissionReceiptUrl || load?.commissionReceiptUrl || '',
      paidAt:
        b.commissionPaidAt ||
        b.commissionSettledAt ||
        b.driverCommissionPaidAt ||
        load?.commissionPaidAt,
      rejectionReason:
        b.commissionRejectionReason ||
        b.driverCommissionRejectionNote ||
        load?.commissionRejectionReason
    });
  }

  for (const load of loads) {
    if (seenLoadIds.has(String(load.id))) continue;
    const anyLoad = load as LoadItem & {
      partnerId?: string;
      assignedPartnerId?: string;
      driverId?: string;
      transporterId?: string;
    };
    const isMine =
      String(anyLoad.partnerId || '') === uid ||
      String(anyLoad.assignedPartnerId || '') === uid ||
      String(anyLoad.driverId || '') === uid ||
      String(anyLoad.transporterId || '') === uid;
    if (!isMine) continue;

    const st = String(load.status || '').toLowerCase();
    const commStatus = resolveTripCommissionStatus(null, load);
    if (st !== 'completed' && st !== 'delivered' && commStatus === 'PENDING') continue;

    const totalFreight = Number(load.agreedAmountInr || load.estimatedPriceInr || 0);
    const commissionAmountInr = Math.max(
      0,
      Math.round(Number(load.commissionAmountInr ?? Math.round(totalFreight * 0.05)) || 0)
    );

    items.push({
      key: `l_${load.id}`,
      loadId: load.id,
      trackingCode: load.trackingCode || `ZUG-LD-${String(load.id).slice(-4).toUpperCase()}`,
      route: `${load.pickup?.city || 'Origin'} → ${load.delivery?.city || 'Destination'}`,
      tripDate: load.completedAt || load.createdAt,
      totalFreightInr: totalFreight,
      commissionAmountInr,
      status: commStatus,
      utr: load.commissionUtr || '',
      receiptUrl: load.commissionReceiptUrl || '',
      paidAt: load.commissionPaidAt,
      rejectionReason: load.commissionRejectionReason
    });
  }

  items.sort((a, b) => new Date(b.tripDate).getTime() - new Date(a.tripDate).getTime());

  const pendingItems = items.filter((it) => it.status === 'PENDING');
  const verifyingItems = items.filter((it) => it.status === 'VERIFICATION_PENDING');
  const paidItems = items.filter((it) => it.status === 'PAID');

  const pendingSumFromRows = pendingItems.reduce((sum, it) => sum + it.commissionAmountInr, 0);
  const verifyingAmountInr = verifyingItems.reduce((sum, it) => sum + it.commissionAmountInr, 0);
  const paidAmountInr = paidItems.reduce((sum, it) => sum + it.commissionAmountInr, 0);
  const userSyncedPending = Math.max(0, Math.round(Number(user.pendingCommissionAmount) || 0));

  const pendingAmountInr =
    pendingItems.length > 0
      ? pendingSumFromRows
      : verifyingItems.length === 0
      ? userSyncedPending
      : 0;

  return {
    items,
    pendingItems,
    verifyingItems,
    paidItems,
    actionableItems: pendingItems.length > 0 ? pendingItems : verifyingItems,
    pendingAmountInr,
    verifyingAmountInr,
    paidAmountInr,
    hasUnpaid: pendingAmountInr > 0 || Boolean(user.hasUnpaidCommission && verifyingItems.length === 0),
    hasVerifying: verifyingItems.length > 0
  };
}
