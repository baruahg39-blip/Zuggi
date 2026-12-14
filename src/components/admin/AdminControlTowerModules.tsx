import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  KeyRound,
  Loader2,
  Plus,
  Save,
  Search,
  Send,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Trash2,
  UserCheck,
  UserPlus,
  X
} from 'lucide-react';
import { SUPER_ADMIN_EMAIL, SUPER_ADMIN_NAME, SUPER_ADMIN_PHONE } from '../../services/firebase';
import {
  AdminModuleKey,
  AdminPermissionsMap,
  Booking,
  CommercialVehicle,
  LoadItem,
  SupportTicket,
  TicketStatus,
  User,
  ZuggiAppSettings,
  ZuggiCreator,
  ZuggiCreatorEarning
} from '../../types';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient, type AdminCommissionRow } from '../../services/zuggiOpsClient';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import {
  ADMIN_NAV_ITEMS,
  ADMIN_ROLE_PRESETS,
  AdminRolePresetName,
  buildCommissionReminderWhatsAppUrl,
  downloadCsvFile,
  isPrimarySuperAdminOwner,
  isSuperAdminUser,
  resolveEffectivePermissions
} from '../../utils/adminRbac';
import {
  normalizeIndianPhone10,
  resolveLoadTrackingCode
} from '../../utils/whatsappLoadHelper';
import { isLoadOrBookingCancelled } from '../../utils/loadCancellation';
import {
  ZUGGI_BUSINESS_INFO,
  ZUGGI_OFFICIAL_UPI_ID,
  ZUGGI_UPI_PAYEE_NAME
} from '../../constants/businessRegistration';
import { WhatsAppIcon } from '../shared/FloatingWhatsAppButton';
import { formatIstDateTime } from '../../utils/dateTime';
import { showToast } from '../shared/Toast';
import { DocumentLightboxModal } from './DocumentLightboxModal';
import { CommissionReceiptModal, type CommissionReceiptData } from '../shared/CommissionReceiptModal';
import { AdminTablePagination } from './AdminTablePagination';
import {
  getLastSeenDisplay,
  resolveUserActivityTimestamps
} from '../../utils/activityTime';
import { LastLoginCell, LastSeenBadge } from './UserActivityCells';

// ============================================================================
// MODULE 4 — ZUGGI FINANCE (Commission Ledger & Settlements)
// ============================================================================

interface AdminFinanceModuleProps {
  bookings: Booking[];
  loads?: LoadItem[];
  users: User[];
  commissions: AdminCommissionRow[];
  appSettings: ZuggiAppSettings | null;
  canEdit: boolean;
  initialFilter?: 'all' | 'verify' | 'pending' | 'settled';
  onViewInvoice?: (bookingId: string) => void;
  onRefresh: () => Promise<void> | void;
}

type FinanceLedgerRow = {
  bookingId: string;
  loadId: string;
  trackingCode: string;
  route: string;
  partnerId: string;
  partnerName: string;
  partnerPhone: string;
  partnerCode?: string;
  freightAmountInr: number;
  commissionAmountInr: number;
  status: 'pending' | 'verifying_utr' | 'settled';
  utr: string;
  receiptUrl: string;
  submittedAt?: string;
  settledAt?: string;
  rejectionReason?: string;
  tripDate: string;
};

export const AdminFinanceModule: React.FC<AdminFinanceModuleProps> = ({
  bookings,
  loads = [],
  users,
  commissions,
  appSettings,
  canEdit,
  initialFilter = 'all',
  onViewInvoice,
  onRefresh
}) => {
  const [filter, setFilter] = useState<'all' | 'verify' | 'pending' | 'settled'>(initialFilter);
  const [search, setSearch] = useState('');
  const [financePage, setFinancePage] = useState(1);
  const [financePageSize, setFinancePageSize] = useState(10);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [settleModalRow, setSettleModalRow] = useState<FinanceLedgerRow | null>(null);
  const [modalUtr, setModalUtr] = useState('');
  const [modalDate, setModalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [modalNotes, setModalNotes] = useState('');
  const [rejectModalRow, setRejectModalRow] = useState<FinanceLedgerRow | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [receiptPreviewRow, setReceiptPreviewRow] = useState<FinanceLedgerRow | null>(null);
  const [gstReceiptData, setGstReceiptData] = useState<CommissionReceiptData | null>(null);
  const [commissionPercent, setCommissionPercent] = useState(
    String(appSettings?.platform_commission?.percent ?? 5)
  );
  const configuredUpiRaw = appSettings?.upi_settlement?.upi_id?.trim();
  const [upiId, setUpiId] = useState(
    configuredUpiRaw && configuredUpiRaw !== 'zuggi.logistics@hdfcbank'
      ? configuredUpiRaw
      : ZUGGI_OFFICIAL_UPI_ID
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const userById = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of users) map.set(u.id, u);
    return map;
  }, [users]);

  const loadById = useMemo(() => {
    const map = new Map<string, LoadItem>();
    for (const l of loads) map.set(l.id, l);
    return map;
  }, [loads]);

  const effectivePercent = Number(appSettings?.platform_commission?.percent ?? 5) || 5;
  const effectiveUpi =
    (appSettings?.upi_settlement?.upi_id && appSettings.upi_settlement.upi_id !== 'zuggi.logistics@hdfcbank'
      ? appSettings.upi_settlement.upi_id
      : upiId) || ZUGGI_OFFICIAL_UPI_ID;

  // Combine bookings + server commission rows + standalone completed loads into unified trip-wise ledger
  const ledgerRows = useMemo(() => {
    const map = new Map<string, FinanceLedgerRow>();
    const seenLoadIds = new Set<string>();

    for (const b of bookings) {
      const linkedLoad = loadById.get(b.loadId);
      if (isLoadOrBookingCancelled(b) || (linkedLoad && isLoadOrBookingCancelled(linkedLoad))) {
        continue;
      }
      if (b.loadId) seenLoadIds.add(String(b.loadId));
      const partner = userById.get(b.driverId) || userById.get(b.transporterId);
      const freight = Number(b.totalAgreedAmountInr || linkedLoad?.agreedAmountInr || linkedLoad?.targetBudgetInr || 0);
      const comm =
        Number(
          b.commissionAmountInr ??
            b.partnerCommissionAmount ??
            b.platformCommissionInr ??
            b.driverCommissionDueInr ??
            linkedLoad?.commissionAmountInr ??
            0
        ) || Math.round((freight * effectivePercent) / 100);
      const settled =
        Boolean(b.partnerCommissionSettled) ||
        b.commissionStatus === 'PAID' ||
        b.driverCommissionStatus === 'paid' ||
        b.driverCommissionStatus === 'adjusted_in_payout' ||
        Boolean(linkedLoad?.partnerCommissionSettled) ||
        linkedLoad?.commissionStatus === 'PAID';
      const utr = b.commissionUtr || b.driverCommissionUtr || linkedLoad?.commissionUtr || '';
      const receiptUrl = b.commissionReceiptUrl || linkedLoad?.commissionReceiptUrl || '';
      const isVerifying =
        !settled &&
        (b.commissionStatus === 'VERIFICATION_PENDING' ||
          b.driverCommissionStatus === 'verifying_utr' ||
          linkedLoad?.commissionStatus === 'VERIFICATION_PENDING' ||
          Boolean(receiptUrl));
      const status: 'pending' | 'verifying_utr' | 'settled' = settled
        ? 'settled'
        : isVerifying
        ? 'verifying_utr'
        : 'pending';
      const trackingCode = linkedLoad ? resolveLoadTrackingCode(linkedLoad) : b.id;

      map.set(b.id, {
        bookingId: b.id,
        loadId: b.loadId,
        trackingCode,
        route: `${b.pickup?.city || linkedLoad?.pickup?.city || 'Origin'} → ${b.delivery?.city || linkedLoad?.delivery?.city || 'Drop'}`,
        partnerId: b.driverId || b.transporterId,
        partnerName: partner?.name || linkedLoad?.assignedPartnerName || b.driverId || 'Partner',
        partnerPhone:
          partner?.phone ||
          (linkedLoad as any)?.partnerMobile ||
          (linkedLoad as any)?.driverMobile ||
          (linkedLoad as any)?.assignedPartnerPhone ||
          '',
        partnerCode: partner ? resolveDisplayPartnerId(partner) : undefined,
        freightAmountInr: freight,
        commissionAmountInr: comm,
        status,
        utr,
        receiptUrl,
        submittedAt: b.commissionSubmittedAt || linkedLoad?.commissionSubmittedAt,
        settledAt: b.commissionPaidAt || b.commissionSettledAt || linkedLoad?.commissionPaidAt,
        rejectionReason: b.commissionRejectionReason || b.driverCommissionRejectionNote || linkedLoad?.commissionRejectionReason,
        tripDate: b.completedAt || b.createdAt
      });
    }

    for (const c of commissions) {
      const existing = map.get(c.bookingId);
      const linkedLoad = loadById.get(c.loadId);
      if (linkedLoad && isLoadOrBookingCancelled(linkedLoad)) continue;
      if (c.loadId) seenLoadIds.add(String(c.loadId));

      const statusFromServer: 'pending' | 'verifying_utr' | 'settled' =
        c.commissionStatus === 'PAID' || c.partnerCommissionSettled
          ? 'settled'
          : c.commissionStatus === 'VERIFICATION_PENDING' || Boolean(c.commissionReceiptUrl) || Boolean(c.commissionUtr)
          ? 'verifying_utr'
          : 'pending';

      if (!existing) {
        const partner = userById.get(c.partnerId);
        map.set(c.bookingId, {
          bookingId: c.bookingId,
          loadId: c.loadId,
          trackingCode: c.trackingCode || (linkedLoad ? resolveLoadTrackingCode(linkedLoad) : c.bookingId),
          route: c.route,
          partnerId: c.partnerId,
          partnerName: c.partnerName,
          partnerPhone: c.partnerPhone,
          partnerCode: partner ? resolveDisplayPartnerId(partner) : undefined,
          freightAmountInr: c.totalAgreedAmountInr,
          commissionAmountInr: c.commissionAmountInr,
          status: statusFromServer,
          utr: c.commissionUtr || '',
          receiptUrl: c.commissionReceiptUrl || '',
          submittedAt: c.commissionSubmittedAt,
          settledAt: c.commissionPaidAt,
          rejectionReason: c.commissionRejectionReason,
          tripDate: c.completedAt
        });
      } else {
        // Merge any fresh server receiptUrl / status onto booking row
        map.set(c.bookingId, {
          ...existing,
          utr: c.commissionUtr || existing.utr,
          receiptUrl: c.commissionReceiptUrl || existing.receiptUrl,
          submittedAt: c.commissionSubmittedAt || existing.submittedAt,
          settledAt: c.commissionPaidAt || existing.settledAt,
          rejectionReason: c.commissionRejectionReason ?? existing.rejectionReason,
          status: existing.status === 'settled' ? 'settled' : statusFromServer
        });
      }
    }

    for (const load of loads) {
      if (seenLoadIds.has(String(load.id)) || isLoadOrBookingCancelled(load)) continue;
      const st = String(load.status || '').toLowerCase();
      const hasCommActivity =
        load.commissionStatus === 'VERIFICATION_PENDING' ||
        load.commissionStatus === 'PAID' ||
        Boolean(load.commissionReceiptUrl) ||
        Boolean(load.commissionUtr);
      if (st !== 'completed' && st !== 'delivered' && !hasCommActivity) continue;

      const anyLoad = load as any;
      const pid = String(anyLoad.partnerId || anyLoad.assignedPartnerId || anyLoad.driverId || '');
      const partner = pid ? userById.get(pid) : undefined;
      const freight = Number(load.agreedAmountInr || load.targetBudgetInr || load.estimatedPriceInr || 0);
      const comm = Number(load.commissionAmountInr || Math.round((freight * effectivePercent) / 100));
      const status: 'pending' | 'verifying_utr' | 'settled' =
        load.partnerCommissionSettled || load.commissionStatus === 'PAID'
          ? 'settled'
          : load.commissionStatus === 'VERIFICATION_PENDING' || Boolean(load.commissionReceiptUrl)
          ? 'verifying_utr'
          : 'pending';

      map.set(load.id, {
        bookingId: load.id,
        loadId: load.id,
        trackingCode: resolveLoadTrackingCode(load),
        route: `${load.pickup?.city || 'Origin'} → ${load.delivery?.city || 'Drop'}`,
        partnerId: pid,
        partnerName: partner?.name || anyLoad.partnerName || anyLoad.driverName || 'Partner',
        partnerPhone: partner?.phone || anyLoad.partnerMobile || anyLoad.driverMobile || '',
        partnerCode: partner ? resolveDisplayPartnerId(partner) : undefined,
        freightAmountInr: freight,
        commissionAmountInr: comm,
        status,
        utr: load.commissionUtr || '',
        receiptUrl: load.commissionReceiptUrl || '',
        submittedAt: load.commissionSubmittedAt,
        settledAt: load.commissionPaidAt,
        rejectionReason: load.commissionRejectionReason,
        tripDate: load.completedAt || load.createdAt
      });
    }

    return Array.from(map.values()).sort((a, b) => {
      // Float VERIFICATION_PENDING rows to the top so Admin sees proofs awaiting review first
      if (a.status === 'verifying_utr' && b.status !== 'verifying_utr') return -1;
      if (b.status === 'verifying_utr' && a.status !== 'verifying_utr') return 1;
      return new Date(b.tripDate || 0).getTime() - new Date(a.tripDate || 0).getTime();
    });
  }, [bookings, commissions, loads, loadById, userById, effectivePercent]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ledgerRows.filter((row) => {
      if (filter === 'verify' && row.status !== 'verifying_utr') return false;
      if (filter === 'pending' && row.status === 'settled') return false;
      if (filter === 'settled' && row.status !== 'settled') return false;
      if (!q) return true;
      return (
        row.bookingId.toLowerCase().includes(q) ||
        row.trackingCode.toLowerCase().includes(q) ||
        row.loadId.toLowerCase().includes(q) ||
        row.partnerName.toLowerCase().includes(q) ||
        row.partnerPhone.toLowerCase().includes(q) ||
        row.route.toLowerCase().includes(q) ||
        row.utr.toLowerCase().includes(q)
      );
    });
  }, [ledgerRows, filter, search]);

  useEffect(() => {
    setFinancePage(1);
  }, [filter, search, financePageSize]);

  const safeFinancePage = Math.min(
    financePage,
    Math.max(1, Math.ceil(filteredRows.length / Math.max(1, financePageSize)))
  );
  const paginatedRows = useMemo(() => {
    const start = (safeFinancePage - 1) * financePageSize;
    return filteredRows.slice(start, start + financePageSize);
  }, [filteredRows, safeFinancePage, financePageSize]);

  const totals = useMemo(() => {
    const verifyRows = ledgerRows.filter((r) => r.status === 'verifying_utr');
    const pendingSum = ledgerRows
      .filter((r) => r.status !== 'settled')
      .reduce((acc, r) => acc + r.commissionAmountInr, 0);
    const settledSum = ledgerRows
      .filter((r) => r.status === 'settled')
      .reduce((acc, r) => acc + r.commissionAmountInr, 0);
    return {
      verifyCount: verifyRows.length,
      verifySum: verifyRows.reduce((acc, r) => acc + r.commissionAmountInr, 0),
      pendingSum,
      settledSum
    };
  }, [ledgerRows]);

  const openSettleModal = (row: FinanceLedgerRow) => {
    setSettleModalRow(row);
    setModalUtr(row.utr || '');
    setModalDate(new Date().toISOString().slice(0, 10));
    setModalNotes('');
  };

  const executeApproveAndMarkPaid = async (row: FinanceLedgerRow, utrValue: string, settledIso: string, notes?: string) => {
    setSettlingId(row.bookingId);
    try {
      const apiRes = await zuggiOpsClient
        .settleAdminCommission(row.bookingId, utrValue, row.loadId || undefined)
        .catch(() => ({ success: false }));

      // Ensure both booking and load records stay completely synchronized
      if (row.bookingId && row.bookingId !== row.loadId) {
        await zuggiOpsClient
          .patchAdminEntity('zuggi_bookings', row.bookingId, {
            partnerCommissionSettled: true,
            commissionStatus: 'PAID',
            driverCommissionStatus: 'paid',
            commissionUtr: utrValue,
            driverCommissionUtr: utrValue,
            commissionPaidAt: settledIso,
            commissionSettledAt: settledIso,
            commissionRejectionReason: '',
            driverCommissionRejectionNote: '',
            ...(notes ? { commissionSettlementNote: notes } : {})
          })
          .catch(() => null);
      }

      if (row.loadId) {
        await zuggiOpsClient
          .patchAdminEntity('zuggi_loads', row.loadId, {
            partnerCommissionSettled: true,
            commissionStatus: 'PAID',
            commissionUtr: utrValue,
            commissionPaidAt: settledIso,
            commissionRejectionReason: ''
          })
          .catch(() => null);
      }

      // Clear partner hold if no other pending commissions remain for that partner
      const remainingPending = ledgerRows.filter(
        (r) =>
          r.partnerId === row.partnerId &&
          r.bookingId !== row.bookingId &&
          r.status !== 'settled'
      );
      if (row.partnerId) {
        const nextPendingAmt = remainingPending.reduce((acc, r) => acc + r.commissionAmountInr, 0);
        await zuggiOpsClient
          .patchAdminEntity('zuggi_users', row.partnerId, {
            hasUnpaidCommission: nextPendingAmt > 0,
            pendingCommissionAmount: nextPendingAmt,
            ...(nextPendingAmt === 0 ? { accountStatus: 'verified' } : {})
          })
          .catch(() => null);
      }

      await logisticsStore.forceLiveRefresh();
      await onRefresh();
      setSettleModalRow(null);
      setReceiptPreviewRow(null);
      showToast(
        apiRes.success
          ? `Approved & marked PAID for ${row.trackingCode} (UTR: ${utrValue}). Partner hold cleared & GST Receipt unlocked.`
          : `Commission recorded as PAID for ${row.trackingCode} (UTR: ${utrValue}).`,
        'success'
      );
    } finally {
      setSettlingId(null);
    }
  };

  const handleConfirmMarkSettled = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !settleModalRow || settlingId) return;
    const utr = modalUtr.trim().toUpperCase();
    if (!utr || utr.length < 4) {
      showToast('Enter a valid UTR / UPI reference number (at least 4 characters).', 'error');
      return;
    }
    const settledIso = modalDate
      ? new Date(`${modalDate}T12:00:00+05:30`).toISOString()
      : new Date().toISOString();
    await executeApproveAndMarkPaid(settleModalRow, utr, settledIso, modalNotes.trim() || undefined);
  };

  const handleConfirmRejectProof = async (row: FinanceLedgerRow, reasonText: string) => {
    const cleanedReason = reasonText.trim();
    if (!canEdit || cleanedReason.length < 3) {
      showToast('Enter a clear rejection reason (at least 3 characters).', 'error');
      return;
    }
    setRejectingId(row.bookingId);
    try {
      const apiRes = await zuggiOpsClient
        .rejectAdminCommission(row.bookingId, cleanedReason, row.loadId || undefined)
        .catch(() => ({ success: false, message: '' }));

      if (!apiRes.success) {
        if (row.bookingId && row.bookingId !== row.loadId) {
          await zuggiOpsClient
            .patchAdminEntity('zuggi_bookings', row.bookingId, {
              commissionStatus: 'PENDING',
              partnerCommissionSettled: false,
              driverCommissionStatus: 'due',
              commissionRejectionReason: cleanedReason,
              driverCommissionRejectionNote: cleanedReason
            })
            .catch(() => null);
        }
        if (row.loadId) {
          await zuggiOpsClient
            .patchAdminEntity('zuggi_loads', row.loadId, {
              commissionStatus: 'PENDING',
              partnerCommissionSettled: false,
              commissionRejectionReason: cleanedReason
            })
            .catch(() => null);
        }
      }

      await logisticsStore.forceLiveRefresh();
      await onRefresh();
      setRejectModalRow(null);
      setRejectReason('');
      setReceiptPreviewRow(null);
      showToast(`Commission proof rejected for ${row.trackingCode}. Partner can re-submit proof.`, 'info');
    } finally {
      setRejectingId(null);
    }
  };

  const handleSaveFinanceSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || savingSettings) return;
    const pct = Number(commissionPercent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 35) {
      showToast('Enter a valid commission percentage between 0 and 35.', 'error');
      return;
    }
    setSavingSettings(true);
    try {
      const res = await zuggiOpsClient.updateAppSettings({
        platform_commission: { percent: pct },
        upi_settlement: {
          upi_id: upiId.trim() || ZUGGI_OFFICIAL_UPI_ID,
          merchant_name: ZUGGI_UPI_PAYEE_NAME,
          support_phone: appSettings?.upi_settlement?.support_phone || '+91 96789 44132'
        }
      });
      if (res.success) {
        showToast('Commission rate & Zuggi UPI settlement ID updated.', 'success');
        await onRefresh();
      } else {
        showToast(res.message || 'Failed to update settings.', 'error');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary & Settings Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <span className="text-[11px] font-medium text-amber-700 block">Awaiting Verification</span>
            <span className="text-lg font-bold font-mono tabular-nums text-amber-700">
              ₹{Math.round(totals.verifySum).toLocaleString('en-IN')}{' '}
              <span className="text-xs font-sans font-semibold text-amber-600">({totals.verifyCount})</span>
            </span>
          </div>
          <div className="h-8 w-px bg-slate-200 hidden sm:block" />
          <div>
            <span className="text-[11px] font-medium text-slate-500 block">Total Unsettled</span>
            <span className="text-lg font-bold font-mono tabular-nums text-rose-700">
              ₹{Math.round(totals.pendingSum).toLocaleString('en-IN')}
            </span>
          </div>
          <div className="h-8 w-px bg-slate-200 hidden sm:block" />
          <div>
            <span className="text-[11px] font-medium text-slate-500 block">Paid Commission</span>
            <span className="text-lg font-bold font-mono tabular-nums text-emerald-700">
              ₹{Math.round(totals.settledSum).toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        <form onSubmit={handleSaveFinanceSettings} className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-slate-600 font-medium">
            <span>Fee %</span>
            <input
              type="number"
              step="0.5"
              min="0"
              max="35"
              disabled={!canEdit}
              value={commissionPercent}
              onChange={(e) => setCommissionPercent(e.target.value)}
              className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 font-mono tabular-nums text-slate-900 disabled:bg-slate-100"
            />
          </label>
          <label className="flex items-center gap-1.5 text-slate-600 font-medium">
            <span>UPI</span>
            <input
              type="text"
              disabled={!canEdit}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-52 px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900 disabled:bg-slate-100"
            />
          </label>
          {canEdit && (
            <button
              type="submit"
              disabled={savingSettings}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingSettings ? 'Saving...' : 'Save Rate'}
            </button>
          )}
        </form>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'verify', 'pending', 'settled'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition cursor-pointer inline-flex items-center gap-1.5 ${
                  filter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>
                  {tab === 'all'
                    ? 'All Trips'
                    : tab === 'verify'
                    ? 'Verify Payment'
                    : tab === 'pending'
                    ? 'Pending Recovery'
                    : 'Paid'}
                </span>
                {tab === 'verify' && totals.verifyCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-extrabold leading-none">
                    {totals.verifyCount}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tracking ID, partner, route, UTR..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#E83E83]"
            />
          </div>
        </div>

        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span className="font-semibold text-slate-800">
            {ZUGGI_BUSINESS_INFO.tradeName} · GSTIN: <span className="font-mono">{ZUGGI_BUSINESS_INFO.gstin}</span> · Udyam:{' '}
            <span className="font-mono">{ZUGGI_BUSINESS_INFO.udyamNumber}</span>
          </span>
          <span className="text-slate-500">All GST Commission Receipts &amp; Bilty auto-branded with official Zuggi registration</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Tracking / Trip ID</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Partner</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Total Trip Freight (₹)</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Zuggi Commission (₹)</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Payment Proof &amp; Status</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Verification &amp; Receipts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No commission ledger records match the current filter.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => {
                  const reminderUrl = buildCommissionReminderWhatsAppUrl({
                    partnerPhone: row.partnerPhone,
                    partnerName: row.partnerName,
                    bookingId: row.trackingCode || row.bookingId,
                    route: row.route,
                    freightAmountInr: row.freightAmountInr,
                    commissionAmountInr: row.commissionAmountInr,
                    upiId: effectiveUpi
                  });
                  const isVerifyPending = row.status === 'verifying_utr';
                  return (
                    <tr
                      key={row.bookingId}
                      className={
                        isVerifyPending
                          ? 'bg-amber-50/75 hover:bg-amber-50 transition'
                          : 'hover:bg-slate-50/80 transition'
                      }
                    >
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">{row.trackingCode}</div>
                        <div className="text-[11px] text-slate-500">
                          {row.route}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{row.partnerName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{row.partnerPhone || '—'}</div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        ₹{Math.round(row.freightAmountInr).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        ₹{Math.round(row.commissionAmountInr).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {row.status === 'settled' ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold uppercase">
                              <CheckCircle2 className="w-3 h-3" />
                              PAID
                            </span>
                            {row.utr && (
                              <div className="text-[10px] font-mono text-slate-600">UTR: {row.utr}</div>
                            )}
                            {row.settledAt && (
                              <div className="text-[10px] text-slate-400">
                                {formatIstDateTime(row.settledAt)}
                              </div>
                            )}
                          </div>
                        ) : isVerifyPending ? (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-extrabold uppercase shadow-2xs">
                              <AlertTriangle className="w-3 h-3" />
                              Verify Payment
                            </span>
                            {row.utr && (
                              <div className="text-[10px] font-mono font-bold text-amber-950">UTR: {row.utr}</div>
                            )}
                            {row.receiptUrl && (
                              <button
                                type="button"
                                onClick={() => setReceiptPreviewRow(row)}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F97316] hover:underline cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Preview Receipt</span>
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-extrabold uppercase">
                              PENDING
                            </span>
                            {row.rejectionReason && (
                              <div className="text-[10px] text-rose-700 max-w-[180px] truncate" title={row.rejectionReason}>
                                Rejected: {row.rejectionReason}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex flex-wrap items-center gap-1.5 justify-end">
                          {row.receiptUrl && (
                            <button
                              type="button"
                              onClick={() => setReceiptPreviewRow(row)}
                              className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              title="Inspect Uploaded UPI Screenshot"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Receipt</span>
                            </button>
                          )}

                          {row.status === 'settled' ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setGstReceiptData({
                                    bookingId: row.bookingId,
                                    loadId: row.loadId,
                                    trackingCode: row.trackingCode,
                                    route: row.route,
                                    tripDate: row.tripDate,
                                    paidAt: row.settledAt,
                                    partnerName: row.partnerName,
                                    partnerPhone: row.partnerPhone,
                                    partnerCode: row.partnerCode,
                                    totalFreightInr: row.freightAmountInr,
                                    commissionAmountInr: row.commissionAmountInr,
                                    commissionUtr: row.utr
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                title="Download Zuggi GST Commission Receipt"
                              >
                                <FileText className="w-3.5 h-3.5" />
                                <span>GST Commission Receipt</span>
                              </button>
                              {onViewInvoice && (
                                <button
                                  type="button"
                                  onClick={() => onViewInvoice(row.bookingId)}
                                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  title="Download GST Invoice / Bilty"
                                >
                                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Bilty</span>
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              {isVerifyPending && canEdit && (
                                <button
                                  type="button"
                                  disabled={rejectingId === row.bookingId}
                                  onClick={() => {
                                    setRejectModalRow(row);
                                    setRejectReason('');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  Reject Proof
                                </button>
                              )}
                              {!isVerifyPending && (
                                <a
                                  href={reminderUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-[11px] font-bold inline-flex items-center gap-1"
                                  title="Send WhatsApp Commission Reminder"
                                >
                                  <WhatsAppIcon className="w-3.5 h-3.5" />
                                  <span>Remind</span>
                                </a>
                              )}
                              <button
                                type="button"
                                disabled={!canEdit || settlingId === row.bookingId}
                                onClick={() => openSettleModal(row)}
                                className={`px-2.5 py-1.5 rounded-lg disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer ${
                                  isVerifyPending
                                    ? 'bg-emerald-600 hover:bg-emerald-700 shadow-xs'
                                    : 'bg-slate-900 hover:bg-black'
                                }`}
                              >
                                {isVerifyPending ? 'Approve & Mark Paid' : 'Mark Paid'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <AdminTablePagination
          totalItems={filteredRows.length}
          currentPage={safeFinancePage}
          pageSize={financePageSize}
          onPageChange={setFinancePage}
          onPageSizeChange={setFinancePageSize}
          itemLabel="records"
        />
      </div>

      {/* Approve & Mark Paid Modal */}
      {settleModalRow && (
        <div
          className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !settlingId && setSettleModalRow(null)}
        >
          <form
            onSubmit={handleConfirmMarkSettled}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-5 py-4 bg-[#111318] text-white flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono text-slate-400">
                  {settleModalRow.trackingCode} · {settleModalRow.bookingId}
                </div>
                <h3 className="text-sm font-bold text-white mt-0.5">
                  Approve &amp; Mark Commission Paid
                </h3>
              </div>
              <button
                type="button"
                disabled={Boolean(settlingId)}
                onClick={() => setSettleModalRow(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900">{settleModalRow.partnerName}</div>
                  <div className="text-[11px] text-slate-500">{settleModalRow.route}</div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] uppercase font-bold text-slate-500">Zuggi Commission</div>
                  <div className="text-sm font-black font-mono text-emerald-700">
                    ₹{Math.round(settleModalRow.commissionAmountInr).toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              {settleModalRow.receiptUrl && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={settleModalRow.receiptUrl}
                      alt="UPI payment receipt thumbnail"
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-lg object-cover border border-amber-300 bg-white shrink-0"
                    />
                    <span className="text-[11px] font-semibold text-amber-950 truncate">
                      Partner UPI screenshot attached
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReceiptPreviewRow(settleModalRow)}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                  >
                    Zoom Receipt
                  </button>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Verified UPI UTR / Reference Number <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={modalUtr}
                  onChange={(e) => setModalUtr(e.target.value.toUpperCase())}
                  placeholder="e.g. 423198745120"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono uppercase text-slate-900 focus:outline-none focus:border-[#E83E83]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Collection Date <span className="text-rose-600">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={modalDate}
                  onChange={(e) => setModalDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900 focus:outline-none focus:border-[#E83E83]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Reconciliation Note (Optional)
                </label>
                <input
                  type="text"
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                  placeholder="e.g. Verified on Zuggi UPI bank statement"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:border-[#E83E83]"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(settlingId)}
                onClick={() => setSettleModalRow(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(settlingId)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {settlingId ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>Approve &amp; Mark Paid</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Payment Proof Modal */}
      {rejectModalRow && (
        <div
          className="fixed inset-0 z-[135] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !rejectingId && setRejectModalRow(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleConfirmRejectProof(rejectModalRow, rejectReason);
            }}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-5 py-4 bg-rose-950 text-white flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono text-rose-200">
                  {rejectModalRow.trackingCode} · UTR {rejectModalRow.utr || 'N/A'}
                </div>
                <h3 className="text-sm font-bold text-white mt-0.5">
                  Reject Commission Payment Proof
                </h3>
              </div>
              <button
                type="button"
                disabled={Boolean(rejectingId)}
                onClick={() => setRejectModalRow(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-slate-600">
                This will reset the trip commission status back to <strong>PENDING</strong> and display your reason to <strong>{rejectModalRow.partnerName}</strong> so they can re-submit valid UPI proof.
              </p>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Mandatory Rejection Reason <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="e.g. UTR not found in bank statement, wrong amount transferred, blurry screenshot..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(rejectingId)}
                onClick={() => setRejectModalRow(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={Boolean(rejectingId) || rejectReason.trim().length < 3}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {rejectingId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
                <span>Reject Proof</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fullscreen Payment Receipt Lightbox (with optional 1-click Approve / Reject) */}
      <DocumentLightboxModal
        isOpen={Boolean(receiptPreviewRow)}
        title={
          receiptPreviewRow
            ? `Commission Payment Proof · ${receiptPreviewRow.trackingCode}`
            : 'Commission Payment Proof'
        }
        subtitle={
          receiptPreviewRow
            ? `${receiptPreviewRow.partnerName} · ₹${Math.round(receiptPreviewRow.commissionAmountInr).toLocaleString('en-IN')} · UTR: ${receiptPreviewRow.utr || 'N/A'}`
            : undefined
        }
        documents={
          receiptPreviewRow
            ? [
                {
                  key: 'commission_receipt',
                  label: 'UPI Payment Screenshot',
                  url: receiptPreviewRow.receiptUrl,
                  numberValue: receiptPreviewRow.utr ? `UTR ${receiptPreviewRow.utr}` : undefined
                }
              ]
            : []
        }
        initialDocKey="commission_receipt"
        onClose={() => setReceiptPreviewRow(null)}
        onApprove={
          receiptPreviewRow && receiptPreviewRow.status !== 'settled' && canEdit
            ? () =>
                executeApproveAndMarkPaid(
                  receiptPreviewRow,
                  receiptPreviewRow.utr || 'VERIFIED_ADMIN',
                  new Date().toISOString()
                )
            : undefined
        }
        onReject={
          receiptPreviewRow && receiptPreviewRow.status !== 'settled' && canEdit
            ? (reason) => handleConfirmRejectProof(receiptPreviewRow, reason)
            : undefined
        }
        busy={Boolean(settlingId || rejectingId)}
      />

      {/* Printable Zuggi GST Commission Receipt Modal */}
      <CommissionReceiptModal
        receipt={gstReceiptData}
        onClose={() => setGstReceiptData(null)}
      />
    </div>
  );
};

// ============================================================================
// MODULE 5 — ZUGGI INFLUENCER (Referrals & Field Agents)
// ============================================================================

interface AdminInfluencerModuleProps {
  creators: ZuggiCreator[];
  earnings: ZuggiCreatorEarning[];
  loads: LoadItem[];
  bookings: Booking[];
  appSettings: ZuggiAppSettings | null;
  canEdit: boolean;
  onRefresh: () => Promise<void> | void;
}

export const AdminInfluencerModule: React.FC<AdminInfluencerModuleProps> = ({
  creators,
  earnings,
  loads,
  bookings,
  appSettings,
  canEdit,
  onRefresh
}) => {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [creating, setCreating] = useState(false);
  const [togglingProgram, setTogglingProgram] = useState(false);
  const [utrMap, setUtrMap] = useState<Record<string, string>>({});
  const [payingId, setPayingId] = useState<string | null>(null);

  const programActive = Boolean(appSettings?.referral_program?.active ?? true);

  const creatorStats = useMemo(() => {
    const map = new Map<
      string,
      { referredCustomers: number; totalEarned: number; pendingPayout: number; paidPayout: number }
    >();
    for (const c of creators) {
      const code = String(c.referralCode || '').toUpperCase();
      const refCustIds = new Set<string>();
      for (const l of loads) {
        if (String(l.referralCode || '').toUpperCase() === code) {
          refCustIds.add(l.customerId || l.customerPhone);
        }
      }
      for (const b of bookings) {
        if (String(b.referralCode || '').toUpperCase() === code) {
          refCustIds.add(b.customerId);
        }
      }
      const cEarnings = earnings.filter(
        (e) => e.creatorId === c.id || String(e.referralCode || '').toUpperCase() === code
      );
      const totalEarned = cEarnings.reduce((acc, e) => acc + Number(e.commissionAmount || 0), 0);
      const paidPayout = cEarnings
        .filter((e) => e.payoutStatus === 'PAID')
        .reduce((acc, e) => acc + Number(e.commissionAmount || 0), 0);
      map.set(c.id, {
        referredCustomers: refCustIds.size,
        totalEarned,
        pendingPayout: Math.max(0, totalEarned - paidPayout),
        paidPayout
      });
    }
    return map;
  }, [creators, loads, bookings, earnings]);

  const handleToggleProgram = async () => {
    if (!canEdit || togglingProgram) return;
    setTogglingProgram(true);
    try {
      const res = await zuggiOpsClient.updateAppSettings({
        referral_program: {
          active: !programActive,
          commission_rate: appSettings?.referral_program?.commission_rate ?? 0.01,
          payout_cycle_days: appSettings?.referral_program?.payout_cycle_days ?? 15
        }
      });
      if (res.success) {
        showToast(`Referral program ${!programActive ? 'enabled' : 'paused'}.`, 'success');
        await onRefresh();
      }
    } finally {
      setTogglingProgram(false);
    }
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || creating) return;
    if (!fullName.trim() || !phone.trim() || !referralCode.trim()) {
      showToast('Name, Phone, and Referral Code are required.', 'error');
      return;
    }
    setCreating(true);
    try {
      const res = await zuggiOpsClient.createCreator({
        fullName: fullName.trim(),
        phone: phone.trim(),
        referralCode: referralCode.trim().toUpperCase(),
        upiId: upiId.trim() || undefined
      });
      if (res.success) {
        setFullName('');
        setPhone('');
        setReferralCode('');
        setUpiId('');
        showToast('Field agent / influencer added.', 'success');
        await onRefresh();
      } else {
        showToast(res.message || 'Failed to add agent.', 'error');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleToggleCreatorStatus = async (c: ZuggiCreator) => {
    if (!canEdit) return;
    const nextStatus = c.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    const res = await zuggiOpsClient.updateCreator(c.id, { status: nextStatus });
    if (res.success) {
      showToast(`${c.fullName} set to ${nextStatus}.`, 'success');
      await onRefresh();
    }
  };

  const handlePayEarning = async (earningId: string) => {
    if (!canEdit || payingId) return;
    const utr = (utrMap[earningId] || '').trim();
    if (!utr) {
      showToast('Enter payout UTR reference first.', 'error');
      return;
    }
    setPayingId(earningId);
    try {
      const res = await zuggiOpsClient.markCreatorEarningPaid(earningId, utr);
      if (res.success) {
        showToast('Influencer payout marked PAID.', 'success');
        await onRefresh();
      } else {
        showToast(res.message || 'Failed to mark payout paid.', 'error');
      }
    } finally {
      setPayingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Program Switch & Quick Add Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Field Agents &amp; Influencer Referral Program</h3>
            <p className="text-xs text-slate-500">
              Commission rate: {((appSettings?.referral_program?.commission_rate ?? 0.01) * 100).toFixed(1)}% · Payout cycle:{' '}
              {appSettings?.referral_program?.payout_cycle_days ?? 15} days
            </p>
          </div>
          <button
            type="button"
            disabled={!canEdit || togglingProgram}
            onClick={() => void handleToggleProgram()}
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
              programActive
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-slate-100 border-slate-300 text-slate-700'
            }`}
          >
            {programActive ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
            <span>Program {programActive ? 'Active' : 'Paused'}</span>
          </button>
        </div>

        {canEdit && (
          <form onSubmit={handleCreateAgent} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs pt-2 border-t border-slate-100">
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Agent / Influencer Name"
              className="px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
            />
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit Mobile"
              className="px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
            />
            <input
              type="text"
              required
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
              placeholder="Referral Code (e.g. ASSAM10)"
              className="px-3 py-2 rounded-lg border border-slate-300 font-mono uppercase text-slate-900"
            />
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="UPI ID (Optional)"
              className="px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
            />
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Add Agent</span>
            </button>
          </form>
        )}
      </div>

      {/* Field Agents & Referral Codes Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-900">
          Registered Field Agents &amp; Influencers ({creators.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Agent / Influencer</th>
                <th className="py-2.5 px-4">Referral Code</th>
                <th className="py-2.5 px-4">UPI ID</th>
                <th className="py-2.5 px-4 text-right">Referred Shippers/Partners</th>
                <th className="py-2.5 px-4 text-right">Commission Earned</th>
                <th className="py-2.5 px-4 text-right">Pending Payout</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {creators.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No field agents or influencers registered yet.
                  </td>
                </tr>
              ) : (
                creators.map((c) => {
                  const st = creatorStats.get(c.id) || {
                    referredCustomers: 0,
                    totalEarned: 0,
                    pendingPayout: 0,
                    paidPayout: 0
                  };
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{c.fullName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{c.phone}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono font-bold text-[#E83E83] whitespace-nowrap">
                        {c.referralCode}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {c.upiId || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {st.referredCustomers}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        ₹{Math.round(st.totalEarned).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-amber-700">
                        ₹{Math.round(st.pendingPayout).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            c.status === 'ACTIVE' ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => void handleToggleCreatorStatus(c)}
                          className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                        >
                          {c.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payout Earnings Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-900">
          Referral Commission Payout Queue ({earnings.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Referral Code</th>
                <th className="py-2.5 px-4">Booking / Route</th>
                <th className="py-2.5 px-4 text-right">Load Freight</th>
                <th className="py-2.5 px-4 text-right">Commission</th>
                <th className="py-2.5 px-4">Payout Status</th>
                <th className="py-2.5 px-4 text-right">Disburse</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {earnings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No referral commission payouts generated yet.
                  </td>
                </tr>
              ) : (
                earnings.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{e.referralCode}</td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono text-slate-800">{e.bookingId}</span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="text-slate-600">
                        {e.pickupCity} → {e.deliveryCity}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      ₹{Math.round(e.loadAmount).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                      ₹{Math.round(e.commissionAmount).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4 font-bold">
                      {e.payoutStatus === 'PAID' ? (
                        <span className="text-emerald-700">PAID · {e.payoutUtr}</span>
                      ) : (
                        <span className="text-amber-700">ELIGIBLE</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {e.payoutStatus === 'PAID' ? (
                        <span className="text-slate-400">Paid</span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={utrMap[e.id] || ''}
                            onChange={(ev) => setUtrMap((p) => ({ ...p, [e.id]: ev.target.value }))}
                            placeholder="Payout UTR"
                            className="w-28 px-2 py-1 rounded-md border border-slate-300 font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            disabled={!canEdit || payingId === e.id}
                            onClick={() => void handlePayEarning(e.id)}
                            className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-black text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Mark Paid
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// MODULE 6 — ZUGGI SUPPORTS (Synced with zuggi_support_tickets)
// ============================================================================

interface AdminSupportsModuleProps {
  tickets: SupportTicket[];
  staffUsers: User[];
  currentUser: User;
  canEdit: boolean;
  initialStatusFilter?: 'all' | 'open' | 'resolved';
  onRefresh: () => Promise<void> | void;
}

export const AdminSupportsModule: React.FC<AdminSupportsModuleProps> = ({
  tickets,
  staffUsers,
  currentUser,
  canEdit,
  initialStatusFilter = 'all',
  onRefresh
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>(initialStatusFilter);
  const [search, setSearch] = useState('');
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [replyText, setReplyText] = useState('');
  const [resolveTarget, setResolveTarget] = useState<SupportTicket | null>(null);
  const [resolveNoteDraft, setResolveNoteDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter === 'open' && (t.status === 'resolved' || t.status === 'closed')) return false;
      if (statusFilter === 'resolved' && t.status !== 'resolved' && t.status !== 'closed') return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.userName.toLowerCase().includes(q) ||
        t.userPhone.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        String(t.relatedLoadId || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, search]);

  const handleAssignStaff = async (ticket: SupportTicket, staffName: string) => {
    if (!canEdit) return;
    setBusyId(ticket.id);
    try {
      logisticsStore.updateTicketStatus(
        ticket.id,
        ticket.status === 'open' ? 'in_progress' : ticket.status,
        `Assigned to ${staffName}`,
        staffName
      );
      await zuggiOpsClient
        .patchAdminEntity('zuggi_support_tickets', ticket.id, {
          assignedAdminName: staffName,
          status: ticket.status === 'open' ? 'in_progress' : ticket.status,
          updatedAt: new Date().toISOString()
        })
        .catch(() => null);
      await onRefresh();
      showToast(`Ticket ${ticket.ticketNumber} assigned to ${staffName}.`, 'success');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveTicket = async (ticket: SupportTicket, note?: string) => {
    if (!canEdit) return;
    setBusyId(ticket.id);
    try {
      const resolveNote = note?.trim() || `Resolved by ${currentUser.name}`;
      logisticsStore.updateTicketStatus(
        ticket.id,
        'resolved',
        resolveNote,
        ticket.assignedAdminName || currentUser.name
      );
      await zuggiOpsClient
        .patchAdminEntity('zuggi_support_tickets', ticket.id, {
          status: 'resolved',
          resolutionNote: resolveNote,
          resolvedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          assignedAdminName: ticket.assignedAdminName || currentUser.name
        })
        .catch(() => null);
      await onRefresh();
      showToast(`Ticket ${ticket.ticketNumber} marked Resolved.`, 'success');
      setResolveTarget(null);
      setResolveNoteDraft('');
      if (activeTicket?.id === ticket.id) setActiveTicket(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !activeTicket || !replyText.trim()) return;
    const msg = replyText.trim();
    const updated = logisticsStore.addTicketMessage(activeTicket.id, {
      senderId: currentUser.id,
      senderName: `${currentUser.name} (${currentUser.designation || 'Admin'})`,
      senderRole: 'admin',
      message: msg
    });
    if (updated) {
      await zuggiOpsClient
        .patchAdminEntity('zuggi_support_tickets', activeTicket.id, {
          messages: updated.messages,
          updatedAt: updated.updatedAt
        })
        .catch(() => null);
      setActiveTicket(updated);
    }
    setReplyText('');
    showToast('Reply sent to ticket.', 'success');
    await onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'open', 'resolved'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition cursor-pointer ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? `All (${tickets.length})` : tab === 'open' ? 'Open & Active' : 'Resolved'}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticket ID, user, load ID, issue..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#E83E83]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Ticket ID</th>
                <th className="py-2.5 px-4 whitespace-nowrap">User / Role</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Linked Load</th>
                <th className="py-2.5 px-4">Issue</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Assigned Staff</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Resolve</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No support tickets found in zuggi_support_tickets for this filter.
                  </td>
                </tr>
              ) : (
                filteredTickets.map((t) => {
                  const isClosed = t.status === 'resolved' || t.status === 'closed';
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setActiveTicket(t)}
                          className="font-mono font-bold text-[#E83E83] hover:underline cursor-pointer"
                        >
                          {t.ticketNumber}
                        </button>
                        <div className="text-[10px] text-slate-500">{formatIstDateTime(t.createdAt)}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{t.userName}</div>
                        <div className="text-[11px] text-slate-500 capitalize">
                          {t.userRole} · {t.userPhone}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-800 whitespace-nowrap">
                        {t.relatedLoadId || t.relatedBookingId || '—'}
                      </td>
                      <td className="py-2.5 px-4 max-w-xs">
                        <div className="font-semibold text-slate-900 truncate">{t.subject}</div>
                        <div className="text-[11px] text-slate-500 truncate">{t.description}</div>
                        {t.resolutionNote && (
                          <div className="text-[10px] text-emerald-700 font-medium truncate mt-0.5">
                            Resolution: {t.resolutionNote}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`font-bold capitalize ${
                            isClosed
                              ? 'text-emerald-700'
                              : t.status === 'in_progress'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {t.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <select
                          disabled={!canEdit || busyId === t.id}
                          value={t.assignedAdminName || ''}
                          onChange={(e) => void handleAssignStaff(t, e.target.value)}
                          className="px-2 py-1 rounded-md border border-slate-300 bg-white text-[11px] text-slate-900 disabled:bg-slate-100"
                        >
                          <option value="">Unassigned</option>
                          {staffUsers.map((s) => (
                            <option key={s.id} value={s.name || s.email}>
                              {s.name || s.email}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveTicket(t)}
                            className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                          >
                            Open
                          </button>
                          {!isClosed && (
                            <button
                              type="button"
                              disabled={!canEdit || busyId === t.id}
                              onClick={() => {
                                setResolveTarget(t);
                                setResolveNoteDraft('');
                              }}
                              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Resolve
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Resolution Note Modal */}
      {resolveTarget && (
        <div
          className="fixed inset-0 z-[130] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => !busyId && setResolveTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-xs"
          >
            <div className="px-5 py-4 bg-[#111318] text-white flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono text-slate-400">
                  {resolveTarget.ticketNumber} · {resolveTarget.userName}
                </div>
                <h3 className="text-sm font-bold text-white mt-0.5">Resolve Support Ticket</h3>
              </div>
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-bold text-slate-900">{resolveTarget.subject}</div>
                <p className="text-[11px] text-slate-600 mt-1">{resolveTarget.description}</p>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Admin Resolution Note
                </label>
                <textarea
                  rows={3}
                  value={resolveNoteDraft}
                  onChange={(e) => setResolveNoteDraft(e.target.value)}
                  placeholder="Enter resolution summary (e.g. Coordinated with driver, updated ETA, issue resolved with shipper)..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#E83E83]"
                />
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === resolveTarget.id}
                onClick={() => void handleResolveTicket(resolveTarget, resolveNoteDraft)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {busyId === resolveTarget.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>Confirm Resolve</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Ticket Detail & Reply Modal/Drawer */}
      {activeTicket && (
        <div className="fixed inset-0 z-[110] bg-slate-950/60 flex justify-end">
          <div className="bg-white w-full max-w-xl h-full flex flex-col border-l border-slate-200 shadow-2xl">
            <div className="px-6 py-4 bg-[#111318] text-white flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono text-slate-400">
                  {activeTicket.ticketNumber} · {activeTicket.userRole} · {activeTicket.relatedLoadId || 'General'}
                </div>
                <h3 className="text-sm font-bold text-white mt-0.5">{activeTicket.subject}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveTicket(null)}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-semibold text-slate-900">
                  {activeTicket.userName} ({activeTicket.userPhone})
                </div>
                <p className="text-slate-700 mt-1 leading-relaxed">{activeTicket.description}</p>
              </div>
              {activeTicket.resolutionNote && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    Admin Resolution Note
                  </div>
                  <p className="mt-0.5 font-medium">{activeTicket.resolutionNote}</p>
                </div>
              )}
              <div className="space-y-2">
                {(activeTicket.messages || []).map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-xl border ${
                      m.senderRole === 'admin'
                        ? 'bg-[#FFF0F6]/50 border-[#E83E83]/25 ml-6'
                        : 'bg-white border-slate-200 mr-6'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span className="font-bold text-slate-800">{m.senderName}</span>
                      <span>{formatIstDateTime(m.timestamp)}</span>
                    </div>
                    <p className="text-slate-800 mt-1">{m.message}</p>
                  </div>
                ))}
              </div>
            </div>
            {canEdit && (
              <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2.5">
                <form onSubmit={handleSendReply} className="flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Type operational reply or resolution note..."
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Reply</span>
                  </button>
                </form>
                {activeTicket.status !== 'resolved' && activeTicket.status !== 'closed' && (
                  <button
                    type="button"
                    onClick={() => void handleResolveTicket(activeTicket, replyText)}
                    className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Mark Ticket Resolved
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// MODULE 7 — ZUGGI REPORTS (Date-Range CSV Exports)
// ============================================================================

interface AdminReportsModuleProps {
  loads: LoadItem[];
  bookings: Booking[];
  partners: User[];
  customers: User[];
  vehicles: CommercialVehicle[];
  canEdit?: boolean;
}

export const AdminReportsModule: React.FC<AdminReportsModuleProps> = ({
  loads,
  bookings,
  partners,
  customers,
  vehicles,
  canEdit = true
}) => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const applyPreset = (days: number | 'all') => {
    if (days === 'all') {
      setFromDate('');
      setToDate('');
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setFromDate(start.toISOString().slice(0, 10));
    setToDate(end.toISOString().slice(0, 10));
  };

  const inRange = (iso?: string) => {
    if (!fromDate && !toDate) return true;
    const ts = new Date(iso || 0).getTime();
    if (!Number.isFinite(ts)) return false;
    if (fromDate && ts < new Date(`${fromDate}T00:00:00`).getTime()) return false;
    if (toDate && ts > new Date(`${toDate}T23:59:59`).getTime()) return false;
    return true;
  };

  const filteredLoads = useMemo(() => loads.filter((l) => inRange(l.createdAt)), [loads, fromDate, toDate]);
  const filteredBookings = useMemo(() => bookings.filter((b) => inRange(b.createdAt)), [bookings, fromDate, toDate]);
  const filteredPartners = useMemo(() => partners.filter((p) => inRange(p.createdAt)), [partners, fromDate, toDate]);

  const dateTag = fromDate || toDate ? `${fromDate || 'start'}_to_${toDate || 'now'}` : 'all_time';

  const exportAllLoads = () => {
    const headers = [
      'Load ID',
      'Posted Date & Time',
      'Status',
      'Shipper Name',
      'Shipper Phone',
      'Pickup City',
      'Pickup Address',
      'Pickup Lat',
      'Pickup Lng',
      'Drop City',
      'Drop Address',
      'Drop Lat',
      'Drop Lng',
      'Material',
      'Weight (Tons)',
      'Vehicle Category',
      'Planned Distance (km)',
      'Freight (INR)',
      'Assigned Partner',
      'Assigned Vehicle'
    ];
    const rows = filteredLoads.map((l) => {
      const b = bookings.find((bk) => bk.loadId === l.id);
      const partner = partners.find((p) => p.id === (b?.driverId || l.assignedPartnerId));
      const veh = vehicles.find((v) => v.id === (b?.vehicleId || l.assignedVehicleId));
      return [
        l.id,
        formatIstDateTime(l.createdAt),
        b?.status || l.status,
        l.customerName,
        l.customerPhone,
        l.pickup?.city || '',
        l.pickup?.address || '',
        l.pickupLat ?? l.pickup?.lat ?? '',
        l.pickupLng ?? l.pickup?.lng ?? '',
        l.delivery?.city || '',
        l.delivery?.address || '',
        l.dropLat ?? l.delivery?.lat ?? '',
        l.dropLng ?? l.delivery?.lng ?? '',
        l.goodsDescription,
        ((l.weightKg || 0) / 1000).toFixed(2),
        l.requiredVehicleCategory,
        l.estimatedDistanceKm,
        b?.totalAgreedAmountInr || l.targetBudgetInr || 0,
        partner?.name || l.assignedPartnerName || '',
        veh?.registrationNumber || l.assignedVehicleReg || ''
      ];
    });
    downloadCsvFile(`zuggi_all_loads_${dateTag}.csv`, headers, rows);
    showToast(`Exported ${rows.length} loads to CSV.`, 'success');
  };

  const exportPartnerKyc = () => {
    const headers = [
      'Partner ID',
      'Partner Name',
      'Mobile No',
      'Role',
      'City',
      'Vehicle No',
      'Vehicle Category',
      'DL Number',
      'PAN',
      'Aadhaar',
      'Bank Account',
      'IFSC',
      'UPI ID',
      'Pending Commission (INR)',
      'Trip Count',
      'Status'
    ];
    const rows = filteredPartners.map((p) => {
      const veh = vehicles.find((v) => v.ownerId === p.id || v.assignedDriverId === p.id);
      const tripCount = bookings.filter((b) => b.driverId === p.id || b.transporterId === p.id).length;
      return [
        resolveDisplayPartnerId(p),
        p.name,
        p.phone,
        p.role,
        p.city,
        veh?.registrationNumber || veh?.vehicleNumber || p.rcNumber || '',
        veh?.vehicleTypeLabel || veh?.category || '',
        p.dlNumber || '',
        p.pan || '',
        p.aadhaarNumber || '',
        p.bankDetails?.accountNumber || '',
        p.bankDetails?.ifscCode || '',
        p.bankDetails?.upiId || '',
        p.pendingCommissionAmount || 0,
        tripCount,
        p.accountStatus || p.kycStatus || 'PENDING'
      ];
    });
    downloadCsvFile(`zuggi_partner_kyc_fleet_${dateTag}.csv`, headers, rows);
    showToast(`Exported ${rows.length} partner records to CSV.`, 'success');
  };

  const exportCommissionLedger = () => {
    const headers = [
      'Booking ID',
      'Load ID',
      'Date',
      'Route',
      'Partner Name',
      'Partner Phone',
      'Freight Amount (INR)',
      'Zuggi Commission (INR)',
      'Settlement Status',
      'UTR / UPI Ref'
    ];
    const rows = filteredBookings.map((b) => {
      const p = partners.find((u) => u.id === b.driverId || u.id === b.transporterId);
      const comm = Number(b.partnerCommissionAmount ?? b.platformCommissionInr ?? 0);
      const settled = Boolean(b.partnerCommissionSettled) || b.driverCommissionStatus === 'paid';
      return [
        b.id,
        b.loadId,
        formatIstDateTime(b.completedAt || b.createdAt),
        `${b.pickup?.city || ''} -> ${b.delivery?.city || ''}`,
        p?.name || b.driverId,
        p?.phone || '',
        b.totalAgreedAmountInr,
        comm,
        settled ? 'Settled' : 'Pending',
        b.commissionUtr || b.driverCommissionUtr || ''
      ];
    });
    downloadCsvFile(`zuggi_commission_ledger_${dateTag}.csv`, headers, rows);
    showToast(`Exported ${rows.length} commission rows to CSV.`, 'success');
  };

  const exportCustomerSummary = () => {
    const headers = [
      'Customer ID',
      'Customer Name',
      'Phone',
      'Email',
      'Company Name',
      'GSTIN',
      'PAN',
      'Open Loads',
      'Closed Loads',
      'Total Loads (In Range)'
    ];
    const rows = customers.map((c) => {
      const cPhone10 = String(c.phone || '').replace(/\D/g, '').slice(-10);
      const cLoads = filteredLoads.filter(
        (l) =>
          l.customerId === c.id ||
          (cPhone10 && String(l.customerPhone || '').replace(/\D/g, '').slice(-10) === cPhone10)
      );
      const closed = cLoads.filter((l) => l.status === 'delivered' || l.status === 'completed' || l.status === 'cancelled').length;
      const open = cLoads.length - closed;
      return [
        c.id,
        c.name,
        c.phone,
        c.email && !c.email.trim().toLowerCase().endsWith('@zuggi.in') ? c.email : '',
        c.businessName || '',
        c.gstin || '',
        c.pan || '',
        open,
        closed,
        cLoads.length
      ];
    });
    downloadCsvFile(`zuggi_customer_trip_summary_${dateTag}.csv`, headers, rows);
    showToast(`Exported ${rows.length} customer summaries to CSV.`, 'success');
  };

  const reportCards = [
    {
      title: 'All Loads Report',
      description: 'Complete dispatch sheet with pickup/drop coordinates, planned distance, freight rates, and assigned partners.',
      count: `${filteredLoads.length} loads`,
      onDownload: exportAllLoads
    },
    {
      title: 'Partner KYC & Fleet Master',
      description: 'Partner mobile numbers, vehicle registration, RC/DL/PAN/Aadhaar numbers, bank details, and pending commissions.',
      count: `${filteredPartners.length} partners`,
      onDownload: exportPartnerKyc
    },
    {
      title: 'Commission Collection Ledger',
      description: 'Trip-wise freight, Zuggi commission dues, settlement status, and verified UTR / UPI reference numbers.',
      count: `${filteredBookings.length} bookings`,
      onDownload: exportCommissionLedger
    },
    {
      title: 'Customer Trip Summary',
      description: 'Shipper directory with GSTIN, PAN, open load counts, closed load counts, and period activity.',
      count: `${customers.length} customers`,
      onDownload: exportCustomerSummary
    }
  ];

  return (
    <div className="space-y-4">
      {/* Date Range Picker Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 font-semibold text-slate-700">
            <span>From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900"
            />
          </label>
          <label className="flex items-center gap-2 font-semibold text-slate-700">
            <span>To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900"
            />
          </label>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => applyPreset(0)}
            className="px-2.5 py-1 rounded-md hover:bg-white font-semibold text-slate-700 cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => applyPreset(7)}
            className="px-2.5 py-1 rounded-md hover:bg-white font-semibold text-slate-700 cursor-pointer"
          >
            Last 7 Days
          </button>
          <button
            type="button"
            onClick={() => applyPreset(30)}
            className="px-2.5 py-1 rounded-md hover:bg-white font-semibold text-slate-700 cursor-pointer"
          >
            Last 30 Days
          </button>
          <button
            type="button"
            onClick={() => applyPreset('all')}
            className="px-2.5 py-1 rounded-md hover:bg-white font-semibold text-slate-700 cursor-pointer"
          >
            All Time
          </button>
        </div>
      </div>

      {/* 4 CSV Export Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {reportCards.map((card) => (
          <div
            key={card.title}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#E83E83]" />
                  <span>{card.title}</span>
                </h4>
                <span className="text-xs font-mono tabular-nums text-slate-500">{card.count}</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{card.description}</p>
            </div>
            <div>
              <button
                type="button"
                disabled={!canEdit}
                onClick={card.onDownload}
                title={canEdit ? 'Export CSV file' : 'Your role has View-only access to Reports'}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-black disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{canEdit ? 'Download CSV' : 'Export Restricted (View Only)'}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// MODULE 8 — STAFF & ROLES (Designation-Based RBAC Manager)
// ============================================================================

interface AdminStaffRolesModuleProps {
  users: User[];
  staffDirectory?: User[];
  currentUser: User;
  canEdit: boolean;
  onRefresh: () => Promise<void> | void;
}

function buildStaffLoginInviteText(params: {
  name: string;
  phone10: string;
  designation: string;
  pin?: string;
}): string {
  const lines = [
    `*ZUGGI ADMIN STAFF LOGIN INVITE*`,
    ``,
    `Hello ${params.name || 'Team Member'},`,
    `Your Zuggi Admin Control Tower access is ready.`,
    ``,
    `*Admin Login URL:* https://zuggi.in/admin`,
    `*Role / Designation:* ${params.designation || 'Operations Staff'}`,
    `*Registered Mobile:* +91 ${params.phone10}`,
    params.pin
      ? `*Staff Login PIN:* ${params.pin}`
      : `*Login Method:* Use your assigned Staff PIN (or SMS OTP)`,
    ``,
    `Open https://zuggi.in/admin -> select "Staff Member Login" and enter your mobile number + PIN.`
  ];
  return lines.join('\n');
}

export const AdminStaffRolesModule: React.FC<AdminStaffRolesModuleProps> = ({
  users,
  staffDirectory = [],
  currentUser,
  canEdit: rawCanEdit,
  onRefresh
}) => {
  const isMasterSuperAdmin = isPrimarySuperAdminOwner(currentUser);
  const canEdit = Boolean(rawCanEdit && isMasterSuperAdmin);
  // Merge server staffDirectory (authoritative designation/permissions/isBlocked/hasPasscode) with store admin users
  const adminStaff = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of users) {
      const r = String(u.role || '').toLowerCase();
      if (r === 'admin' || r === 'super_admin') {
        map.set(u.id, u);
      }
    }
    for (const s of staffDirectory) {
      const r = String(s.role || '').toLowerCase();
      if (r === 'admin' || r === 'super_admin') {
        const prev = map.get(s.id);
        map.set(s.id, { ...(prev || {}), ...s, role: 'admin' });
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      const aOwner = isPrimarySuperAdminOwner(a) ? 0 : 1;
      const bOwner = isPrimarySuperAdminOwner(b) ? 0 : 1;
      if (aOwner !== bOwner) return aOwner - bOwner;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [users, staffDirectory]);

  // Unified All Users Directory (zuggi_users) state for Super Admin User Management table
  const [activityNowMs, setActivityNowMs] = useState<number>(() => Date.now());
  const [allUsersSearch, setAllUsersSearch] = useState('');
  const [allUsersRoleFilter, setAllUsersRoleFilter] = useState<
    'all' | 'online' | 'admin' | 'partner' | 'shipper' | 'creator'
  >('all');
  const [allUsersPage, setAllUsersPage] = useState(1);
  const [allUsersPageSize, setAllUsersPageSize] = useState(10);

  useEffect(() => {
    const timer = window.setInterval(() => setActivityNowMs(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const allMergedUsers = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of users) {
      if (u?.id) map.set(u.id, u);
    }
    for (const s of staffDirectory) {
      if (!s?.id) continue;
      const prev = map.get(s.id);
      map.set(s.id, { ...(prev || {}), ...s });
    }
    return Array.from(map.values()).sort((a, b) => {
      const aAct = resolveUserActivityTimestamps(a);
      const bAct = resolveUserActivityTimestamps(b);
      const aMs = aAct.lastSeenAt ? Date.parse(aAct.lastSeenAt) : aAct.lastLoginAt ? Date.parse(aAct.lastLoginAt) : 0;
      const bMs = bAct.lastSeenAt ? Date.parse(bAct.lastSeenAt) : bAct.lastLoginAt ? Date.parse(bAct.lastLoginAt) : 0;
      if (bMs !== aMs) return bMs - aMs;
      return (a.name || a.phone || '').localeCompare(b.name || b.phone || '');
    });
  }, [users, staffDirectory]);

  const onlineUsersCount = useMemo(
    () =>
      allMergedUsers.filter((u) => {
        const { lastSeenAt } = resolveUserActivityTimestamps(u);
        return getLastSeenDisplay(lastSeenAt, activityNowMs).isOnline;
      }).length,
    [allMergedUsers, activityNowMs]
  );

  const filteredAllUsers = useMemo(() => {
    const q = allUsersSearch.trim().toLowerCase();
    return allMergedUsers.filter((u) => {
      const roleLower = String(u.role || '').toLowerCase();
      if (allUsersRoleFilter === 'online') {
        const { lastSeenAt } = resolveUserActivityTimestamps(u);
        if (!getLastSeenDisplay(lastSeenAt, activityNowMs).isOnline) return false;
      } else if (allUsersRoleFilter === 'admin') {
        if (roleLower !== 'admin' && roleLower !== 'super_admin') return false;
      } else if (allUsersRoleFilter === 'partner') {
        if (!['driver', 'vehicle_owner', 'transporter', 'fleet_partner', 'fleet_owner'].includes(roleLower)) {
          return false;
        }
      } else if (allUsersRoleFilter === 'shipper') {
        if (roleLower !== 'shipper' && roleLower !== 'customer') return false;
      } else if (allUsersRoleFilter === 'creator') {
        if (roleLower !== 'creator') return false;
      }

      if (!q) return true;
      const haystack = `${u.name || ''} ${u.phone || ''} ${u.email || ''} ${u.city || ''} ${u.role || ''} ${u.designation || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [allMergedUsers, allUsersSearch, allUsersRoleFilter, activityNowMs]);

  useEffect(() => {
    setAllUsersPage(1);
  }, [allUsersSearch, allUsersRoleFilter, allUsersPageSize]);

  const safeAllUsersPage = Math.min(
    allUsersPage,
    Math.max(1, Math.ceil(filteredAllUsers.length / allUsersPageSize))
  );
  const paginatedAllUsers = useMemo(() => {
    const start = (safeAllUsersPage - 1) * allUsersPageSize;
    return filteredAllUsers.slice(start, start + allUsersPageSize);
  }, [filteredAllUsers, safeAllUsersPage, allUsersPageSize]);

  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Staff editor fields
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [designation, setDesignation] = useState<string>('Operations & Dispatch');
  const [staffPin, setStaffPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [permissions, setPermissions] = useState<AdminPermissionsMap>({
    ...ADMIN_ROLE_PRESETS['Operations & Dispatch'].permissions
  });
  const [saving, setSaving] = useState(false);

  // Row-level busy state & confirmation modal for permanent Remove Admin Access
  const [togglingStaffId, setTogglingStaffId] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<User | null>(null);
  const [revoking, setRevoking] = useState(false);

  // Last created / PIN-reset staff invite banner for 1-click Copy & WhatsApp share
  const [lastInvite, setLastInvite] = useState<{
    name: string;
    phone10: string;
    designation: string;
    pin?: string;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const selectedStaffUser = useMemo(
    () => (selectedStaffId ? adminStaff.find((u) => u.id === selectedStaffId) || null : null),
    [selectedStaffId, adminStaff]
  );

  const openEditorForStaff = (u: User) => {
    setShowCreateForm(false);
    setSelectedStaffId(u.id);
    setStaffName(u.name || '');
    setStaffPhone(normalizeIndianPhone10(u.phone) || u.phone || '');
    setStaffEmail(u.email || '');
    setDesignation(u.designation || (isSuperAdminUser(u) ? 'Super Admin' : 'Operations & Dispatch'));
    setStaffPin('');
    setShowPin(false);
    setPermissions(resolveEffectivePermissions(u));
  };

  const openCreateNew = () => {
    setSelectedStaffId(null);
    setShowCreateForm(true);
    setStaffName('');
    setStaffPhone('');
    setStaffEmail('');
    setDesignation('Operations & Dispatch');
    setStaffPin('');
    setShowPin(true);
    setPermissions({ ...ADMIN_ROLE_PRESETS['Operations & Dispatch'].permissions });
  };

  const generateRandomPin = () => {
    const pin = String(Math.floor(100000 + Math.random() * 900000));
    setStaffPin(pin);
    setShowPin(true);
  };

  const applyPreset = (presetName: AdminRolePresetName) => {
    setDesignation(presetName);
    const cloned = {} as AdminPermissionsMap;
    for (const item of ADMIN_NAV_ITEMS) {
      cloned[item.key] = { ...ADMIN_ROLE_PRESETS[presetName].permissions[item.key] };
    }
    setPermissions(cloned);
  };

  const togglePerm = (moduleKey: AdminModuleKey, field: 'view' | 'edit') => {
    if (!canEdit) return;
    setPermissions((prev) => {
      const current = prev[moduleKey] || { view: false, edit: false };
      if (field === 'edit') {
        const nextEdit = !current.edit;
        return {
          ...prev,
          [moduleKey]: { view: nextEdit ? true : current.view, edit: nextEdit }
        };
      }
      const nextView = !current.view;
      return {
        ...prev,
        [moduleKey]: { view: nextView, edit: nextView ? current.edit : false }
      };
    });
  };

  const handleCopyStaffInvite = async (payload: {
    name: string;
    phone10: string;
    designation: string;
    pin?: string;
  }) => {
    if (!payload.phone10 || payload.phone10.length !== 10) {
      showToast('Enter a valid 10-digit mobile number before copying the invite.', 'error');
      return;
    }
    const text = buildStaffLoginInviteText(payload);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedInvite(true);
      showToast('Staff login invite copied to clipboard. Paste directly in WhatsApp!', 'success');
      window.setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      showToast('Could not access clipboard automatically. Please copy details manually.', 'error');
    }
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    const phone10 = normalizeIndianPhone10(staffPhone);
    const cleanPin = staffPin.replace(/\D/g, '');

    if (!staffName.trim() || phone10.length !== 10) {
      showToast('Enter Staff Full Name and a valid 10-digit mobile number.', 'error');
      return;
    }
    if (!designation.trim()) {
      showToast('Enter or select a Designation for this staff member.', 'error');
      return;
    }
    if (showCreateForm && !/^\d{4,6}$/.test(cleanPin)) {
      showToast('A 4 to 6-digit numeric Login PIN is required for new staff members.', 'error');
      return;
    }
    if (!showCreateForm && cleanPin.length > 0 && !/^\d{4,6}$/.test(cleanPin)) {
      showToast('Reset PIN must be 4 to 6 numeric digits (or leave blank to keep existing PIN).', 'error');
      return;
    }

    setSaving(true);
    try {
      if (selectedStaffId && !showCreateForm) {
        const res = await zuggiOpsClient.updateAdminStaff(selectedStaffId, {
          name: staffName.trim(),
          phone: phone10,
          email: staffEmail.trim() || undefined,
          designation: designation.trim(),
          pin: cleanPin || undefined,
          permissions
        });
        if (!res.success) {
          showToast(res.message || 'Failed to update staff account.', 'error');
          return;
        }
        if (cleanPin) {
          setLastInvite({
            name: staffName.trim(),
            phone10,
            designation: designation.trim(),
            pin: cleanPin
          });
          setStaffPin('');
        }
        showToast(
          cleanPin
            ? `Updated permissions & reset PIN for ${staffName.trim()}.`
            : `Updated permissions for ${staffName.trim()}.`,
          'success'
        );
      } else {
        const res = await zuggiOpsClient.createAdminStaff({
          name: staffName.trim(),
          phone: phone10,
          email: staffEmail.trim() || undefined,
          designation: designation.trim(),
          pin: cleanPin,
          permissions
        });
        if (!res.success || !res.staff) {
          showToast(res.message || 'Failed to create new staff account.', 'error');
          return;
        }
        setLastInvite({
          name: staffName.trim(),
          phone10,
          designation: designation.trim(),
          pin: cleanPin
        });
        setSelectedStaffId(res.staff.id);
        setShowCreateForm(false);
        setStaffPin('');
        showToast(`Created staff account for ${staffName.trim()} (${designation.trim()}).`, 'success');
      }
      await logisticsStore.forceLiveRefresh();
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSuspend = async (staff: User) => {
    if (!canEdit || isPrimarySuperAdminOwner(staff)) return;
    setTogglingStaffId(staff.id);
    try {
      const nextBlocked = !Boolean(staff.isBlocked);
      const res = await zuggiOpsClient.updateAdminStaff(staff.id, {
        isBlocked: nextBlocked,
        blockedReason: nextBlocked ? 'Suspended by Super Admin via Staff & Roles' : ''
      });
      if (!res.success) {
        showToast(res.message || 'Failed to update staff status.', 'error');
        return;
      }
      showToast(
        nextBlocked
          ? `${staff.name || staff.phone} suspended — active admin sessions revoked.`
          : `${staff.name || staff.phone} reactivated.`,
        'success'
      );
      await logisticsStore.forceLiveRefresh();
      await onRefresh();
    } finally {
      setTogglingStaffId(null);
    }
  };

  const handleConfirmRevokeAdmin = async () => {
    if (!revokeTarget || revoking) return;
    setRevoking(true);
    try {
      const res = await zuggiOpsClient.revokeAdminStaff(revokeTarget.id);
      if (!res.success) {
        showToast(res.message || 'Could not revoke admin access.', 'error');
        return;
      }
      if (selectedStaffId === revokeTarget.id) {
        setSelectedStaffId(null);
      }
      showToast(
        `Removed admin access for ${revokeTarget.name || revokeTarget.phone}. Account demoted to shipper.`,
        'success'
      );
      setRevokeTarget(null);
      await logisticsStore.forceLiveRefresh();
      await onRefresh();
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-4">
      {!isMasterSuperAdmin && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-2.5 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Restricted Super Admin Module</div>
            <p className="mt-0.5 text-amber-800">
              Staff &amp; Roles management is strictly restricted to Platform Owner &amp; Super Admin{' '}
              <strong>{SUPER_ADMIN_NAME}</strong> ({SUPER_ADMIN_PHONE} · {SUPER_ADMIN_EMAIL}).
            </p>
          </div>
        </div>
      )}

      {/* Staff Login Invite Ready Banner (shown after creating staff or resetting PIN) */}
      {lastInvite && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Staff Login Credentials Ready · {lastInvite.name} ({lastInvite.designation})</span>
            </div>
            <p className="text-[11px] text-emerald-800 font-mono">
              URL: https://zuggi.in/admin · Mobile: +91 {lastInvite.phone10}
              {lastInvite.pin ? ` · PIN: ${lastInvite.pin}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyStaffInvite(lastInvite)}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedInvite ? 'Copied!' : 'Copy Staff Login Invite'}</span>
            </button>
            <a
              href={`https://wa.me/91${lastInvite.phone10}?text=${encodeURIComponent(
                buildStaffLoginInviteText(lastInvite)
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <WhatsAppIcon className="w-3.5 h-3.5" />
              <span>Send on WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => setLastInvite(null)}
              className="p-1.5 rounded-lg text-emerald-800 hover:bg-emerald-100 cursor-pointer"
              aria-label="Dismiss invite banner"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Admin Staff Directory Table */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                Admin Staff Directory ({adminStaff.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Manage staff logins, temporary suspensions, and admin revocation
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={openCreateNew}
                className="px-3 py-1.5 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Staff</span>
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-100">
            {adminStaff.map((u) => {
              const eff = resolveEffectivePermissions(u);
              const viewCount = ADMIN_NAV_ITEMS.filter((i) => eff[i.key]?.view).length;
              const editCount = ADMIN_NAV_ITEMS.filter((i) => eff[i.key]?.edit).length;
              const active = selectedStaffId === u.id && !showCreateForm;
              const isOwner = isPrimarySuperAdminOwner(u);
              const isSuspended = Boolean(u.isBlocked);
              const rowBusy = togglingStaffId === u.id;

              return (
                <div
                  key={u.id}
                  className={`px-4 py-3 transition ${
                    active ? 'bg-[#FFF0F6]/60' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                        <span className="truncate">{u.name || u.email || u.id}</span>
                        {u.id === currentUser.id && (
                          <span className="text-[10px] font-semibold text-[#E83E83]">(You)</span>
                        )}
                        {isOwner ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-900 text-white">
                            Primary Owner
                          </span>
                        ) : isSuspended ? (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            Suspended
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                        {u.designation || (isOwner ? 'Super Admin' : 'Admin Staff')} ·{' '}
                        <span className="font-mono">{u.phone || u.email}</span>
                      </div>
                      {(() => {
                        const act = resolveUserActivityTimestamps(u);
                        return (
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
                            <span className="inline-flex items-center gap-1">
                              <span className="font-semibold text-slate-600">Last Login:</span>
                              <LastLoginCell timestamp={act.lastLoginAt} className="text-[10px]" />
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <span className="font-semibold text-slate-600">Last Seen:</span>
                              <LastSeenBadge timestamp={act.lastSeenAt} nowMs={activityNowMs} className="text-[10px]" />
                            </span>
                          </div>
                        );
                      })()}
                    </div>

                    <div className="text-right shrink-0 text-[10px] font-mono tabular-nums text-slate-500">
                      <div>{viewCount}/8 View · {editCount}/8 Edit</div>
                      <div className={u.hasPasscode || isOwner ? 'text-emerald-700' : 'text-amber-700'}>
                        {isOwner ? 'Master Key' : u.hasPasscode ? 'Staff PIN Set' : 'PIN Not Set'}
                      </div>
                    </div>
                  </div>

                  {/* Per-Row Staff Management Actions */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditorForStaff(u)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:border-[#E83E83] hover:text-[#E83E83] text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>{isOwner ? 'View Access' : 'Edit Permissions / Reset PIN'}</span>
                    </button>

                    {!isOwner && canEdit && (
                      <>
                        <button
                          type="button"
                          disabled={rowBusy}
                          onClick={() => void handleToggleSuspend(u)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                            isSuspended
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          }`}
                        >
                          {rowBusy ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : isSuspended ? (
                            <UserCheck className="w-3 h-3" />
                          ) : (
                            <Ban className="w-3 h-3" />
                          )}
                          <span>{isSuspended ? 'Activate' : 'Suspend'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={rowBusy}
                          onClick={() => setRevokeTarget(u)}
                          className="px-2.5 py-1 rounded-md border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Remove Admin Access</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Role Preset, Staff PIN & Granular Permission Matrix */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          {!selectedStaffId && !showCreateForm ? (
            <div className="py-12 text-center space-y-2">
              <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-xs font-semibold text-slate-700">
                Select a staff member on the left or click &quot;Add Staff&quot; to configure individual credentials and module permissions.
              </p>
              <p className="text-[11px] text-slate-500">
                Staff log in at <span className="font-mono font-semibold text-slate-700">zuggi.in/admin</span> using their 10-digit mobile number + Staff PIN (or DiOTP SMS OTP).
              </p>
            </div>
          ) : (
            <form onSubmit={handleSaveStaff} className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">
                    {showCreateForm
                      ? 'Add New Admin Staff Member'
                      : `Edit Permissions / Reset PIN · ${staffName}`}
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    PIN is hashed securely on the server and stored in <span className="font-mono">zuggi_users</span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyStaffInvite({
                        name: staffName.trim() || 'Admin Staff',
                        phone10: normalizeIndianPhone10(staffPhone),
                        designation: designation.trim() || 'Operations Staff',
                        pin: staffPin.replace(/\D/g, '') || undefined
                      })
                    }
                    className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Staff Login Invite</span>
                  </button>
                  {canEdit && (!selectedStaffUser || !isPrimarySuperAdminOwner(selectedStaffUser)) && (
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>{showCreateForm ? 'Create Staff' : 'Save Changes'}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Staff Full Name <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canEdit || Boolean(selectedStaffUser && isPrimarySuperAdminOwner(selectedStaffUser))}
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="e.g. Ankur Das"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Registered 10-Digit Mobile <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    maxLength={14}
                    disabled={!canEdit || Boolean(selectedStaffUser && isPrimarySuperAdminOwner(selectedStaffUser))}
                    value={staffPhone}
                    onChange={(e) => setStaffPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Designation <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!canEdit || Boolean(selectedStaffUser && isPrimarySuperAdminOwner(selectedStaffUser))}
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Operations & Dispatch"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {showCreateForm ? (
                      <>
                        4–6 Digit Login PIN <span className="text-rose-600">*</span>
                      </>
                    ) : (
                      'Reset 4–6 Digit Login PIN (optional)'
                    )}
                  </label>
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <input
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        maxLength={6}
                        required={showCreateForm}
                        disabled={!canEdit || Boolean(selectedStaffUser && isPrimarySuperAdminOwner(selectedStaffUser))}
                        value={staffPin}
                        onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder={showCreateForm ? 'Enter 4–6 digit PIN' : 'Leave blank to keep current'}
                        className="w-full pl-3 pr-9 py-2 rounded-lg border border-slate-300 font-mono tracking-widest text-slate-900 disabled:bg-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                      >
                        {showPin ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    {canEdit && (!selectedStaffUser || !isPrimarySuperAdminOwner(selectedStaffUser)) && (
                      <button
                        type="button"
                        onClick={generateRandomPin}
                        className="px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 whitespace-nowrap cursor-pointer"
                      >
                        Auto PIN
                      </button>
                    )}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Work Email (optional)
                  </label>
                  <input
                    type="email"
                    disabled={!canEdit || Boolean(selectedStaffUser && isPrimarySuperAdminOwner(selectedStaffUser))}
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="ops@zuggi.in"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 disabled:bg-slate-100"
                  />
                </div>
              </div>

              {/* Quick Role Presets */}
              <div className="space-y-1.5">
                <span className="block text-[11px] font-semibold text-slate-600">Quick Role Presets</span>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(ADMIN_ROLE_PRESETS) as AdminRolePresetName[]).map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={!canEdit || Boolean(selectedStaffUser && isPrimarySuperAdminOwner(selectedStaffUser))}
                      onClick={() => applyPreset(preset)}
                      className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                        designation === preset
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Granular Per-Module View & Edit Toggles */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                      <th className="py-2 px-3">Admin Module</th>
                      <th className="py-2 px-3 text-center">View Access</th>
                      <th className="py-2 px-3 text-center">Edit / Export Access</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ADMIN_NAV_ITEMS.map((mod) => {
                      const p = permissions[mod.key] || { view: false, edit: false };
                      const locked = !canEdit || Boolean(selectedStaffUser && isPrimarySuperAdminOwner(selectedStaffUser));
                      return (
                        <tr key={mod.key} className="hover:bg-slate-50">
                          <td className="py-2 px-3">
                            <div className="font-semibold text-slate-900">{mod.label}</div>
                            <div className="text-[10px] text-slate-500">{mod.subtitle}</div>
                          </td>
                          <td className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              disabled={locked}
                              checked={p.view}
                              onChange={() => togglePerm(mod.key, 'view')}
                              className="w-4 h-4 accent-[#E83E83] cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              disabled={locked}
                              checked={p.edit}
                              onChange={() => togglePerm(mod.key, 'edit')}
                              className="w-4 h-4 accent-[#E83E83] cursor-pointer"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Super Admin All Users Management Table (zuggi_users with Last Login & Last Seen) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              All Registered Users Directory ({allMergedUsers.length})
            </h3>
            <p className="text-[11px] text-slate-500">
              Live activity across all accounts in <span className="font-mono">zuggi_users</span> ·{' '}
              <span className="font-semibold text-emerald-700">{onlineUsersCount} Online now</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={allUsersSearch}
                onChange={(e) => setAllUsersSearch(e.target.value)}
                placeholder="Search user name, mobile, email..."
                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#E83E83]"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'online', label: `Online (${onlineUsersCount})` },
                  { id: 'admin', label: 'Admin' },
                  { id: 'partner', label: 'Partners' },
                  { id: 'shipper', label: 'Shippers' },
                  { id: 'creator', label: 'Creators' }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAllUsersRoleFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    allUsersRoleFilter === tab.id
                      ? 'bg-[#E83E83] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                <th className="py-2.5 px-3 whitespace-nowrap">User</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Mobile</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Role</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Last Login</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {paginatedAllUsers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No users match the current search or filter.
                  </td>
                </tr>
              ) : (
                paginatedAllUsers.map((u) => {
                  const isOwner = isPrimarySuperAdminOwner(u);
                  const isSuspended = Boolean(u.isBlocked);
                  const roleLabel = isOwner
                    ? 'Super Admin'
                    : u.designation
                    ? u.designation
                    : String(u.role || 'shipper').replace(/_/g, ' ');
                  const act = resolveUserActivityTimestamps(u);
                  const rawEmail = String(u.email || '').trim();
                  const displayEmail =
                    rawEmail && !rawEmail.toLowerCase().endsWith('@zuggi.in') ? rawEmail : '';

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-3 align-top">
                        <div className="font-semibold text-slate-900 whitespace-nowrap flex items-center gap-1.5">
                          <span>{u.name || 'Unnamed User'}</span>
                          {u.id === currentUser.id && (
                            <span className="text-[10px] font-semibold text-[#E83E83]">(You)</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                          {[u.city, displayEmail].filter(Boolean).join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 align-top font-mono text-slate-700 whitespace-nowrap">
                        {u.phone || '—'}
                      </td>
                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold capitalize border ${
                            isOwner
                              ? 'bg-slate-900 text-white border-slate-900'
                              : String(u.role || '').toLowerCase() === 'admin'
                              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {roleLabel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        {isSuspended ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                            Blocked
                          </span>
                        ) : u.isVerified ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                            Pending
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <LastLoginCell timestamp={act.lastLoginAt} />
                      </td>
                      <td className="py-2.5 px-3 align-top whitespace-nowrap">
                        <LastSeenBadge timestamp={act.lastSeenAt} nowMs={activityNowMs} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <AdminTablePagination
          totalItems={filteredAllUsers.length}
          currentPage={safeAllUsersPage}
          pageSize={allUsersPageSize}
          onPageChange={setAllUsersPage}
          onPageSizeChange={setAllUsersPageSize}
          itemLabel="users"
        />
      </div>

      {/* Confirmation Dialog for Permanently Removing Admin Access */}
      {revokeTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="revoke-admin-title"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h4 id="revoke-admin-title" className="text-sm font-bold text-slate-900">
                  Remove Admin Access Permanently?
                </h4>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  You are about to permanently revoke admin privileges for{' '}
                  <strong className="text-slate-900">{revokeTarget.name || revokeTarget.phone}</strong> (
                  {revokeTarget.designation || 'Admin Staff'}).
                </p>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 space-y-1">
              <div>• Updates <span className="font-mono font-semibold">zuggi_users</span>: <span className="font-mono">role = &apos;shipper&apos;</span>, <span className="font-mono">designation = null</span>, <span className="font-mono">permissions = {'{}'}</span>.</div>
              <div>• Immediately signs out any active Admin sessions for this employee.</div>
              <div>• Removes them from the Admin Staff Directory immediately.</div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={revoking}
                onClick={() => setRevokeTarget(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={revoking}
                onClick={() => void handleConfirmRevokeAdmin()}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {revoking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>Confirm Remove Access</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

