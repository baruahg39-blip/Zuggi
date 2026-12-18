import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  IndianRupee,
  QrCode,
  RefreshCw,
  Receipt
} from 'lucide-react';
import type { Booking, LoadItem, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { computePartnerCommissionSummary, type PartnerCommissionItem } from '../../utils/partnerCommission';
import { PayCommissionModal, type CommissionPayItem } from './PayCommissionModal';
import { showToast } from '../shared/Toast';

interface PendingCommissionCardProps {
  currentUser: User;
  bookings?: Booking[];
  loads?: LoadItem[];
  showWhenSettled?: boolean;
  maxRows?: number;
  title?: string;
}

export const PendingCommissionCard: React.FC<PendingCommissionCardProps> = ({
  currentUser,
  bookings,
  loads,
  showWhenSettled = false,
  maxRows = 5,
  title = 'Pending Commission'
}) => {
  const [payModalItems, setPayModalItems] = useState<CommissionPayItem[]>([]);
  const [payModalOpen, setPayModalOpen] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const summary = useMemo(() => {
    const resolvedBookings = bookings ?? logisticsStore.getBookings();
    const resolvedLoads = loads ?? logisticsStore.getLoads();
    return computePartnerCommissionSummary(currentUser, resolvedBookings, resolvedLoads);
  }, [currentUser, bookings, loads]);

  const hasPending = summary.pendingAmountInr > 0 || summary.pendingItems.length > 0;
  const hasVerifying = summary.verifyingItems.length > 0;
  const isLocked = Boolean(currentUser.hasUnpaidCommission);
  const displayAmount = hasPending ? summary.pendingAmountInr : summary.verifyingAmountInr;
  const displayRows: PartnerCommissionItem[] = useMemo(() => {
    if (summary.pendingItems.length > 0) {
      return [...summary.pendingItems, ...summary.verifyingItems].slice(0, maxRows);
    }
    return summary.verifyingItems.slice(0, maxRows);
  }, [summary.pendingItems, summary.verifyingItems, maxRows]);

  if (!hasPending && !hasVerifying && !isLocked && !showWhenSettled) {
    return null;
  }

  const openPaySheet = () => {
    const sourceItems =
      summary.pendingItems.length > 0 ? summary.pendingItems : summary.verifyingItems;
    setPayModalItems(
      sourceItems.map((it) => ({
        bookingId: it.bookingId,
        loadId: it.loadId,
        trackingCode: it.trackingCode,
        route: it.route,
        totalFreightInr: it.totalFreightInr,
        commissionAmountInr: it.commissionAmountInr,
        existingUtr: it.utr,
        existingReceiptUrl: it.receiptUrl,
        rejectionReason: it.rejectionReason
      }))
    );
    setPayModalOpen(true);
  };

  const handleCheckStatus = async () => {
    setRefreshing(true);
    try {
      await logisticsStore.forceLiveRefresh();
      showToast('Commission status refreshed.', 'info');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <>
      <section
        aria-label="Pending Commission Summary"
        className={`bg-white rounded-2xl border shadow-[0_2px_12px_rgba(15,23,42,0.05)] p-5 space-y-4 ${
          hasPending || isLocked
            ? 'border-amber-200'
            : hasVerifying
            ? 'border-amber-100'
            : 'border-slate-100'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#64748B]">
                {title}
              </span>
              {hasPending || isLocked ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 text-[11px] font-bold">
                  <AlertCircle className="w-3 h-3" />
                  <span>{isLocked ? 'Unpaid · Load Access Locked' : 'Unpaid'}</span>
                </span>
              ) : hasVerifying ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[11px] font-bold">
                  <Clock className="w-3 h-3" />
                  <span>Verifying UTR</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>All Settled</span>
                </span>
              )}
            </div>

            <div className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tabular-nums flex items-center gap-0.5">
              <IndianRupee className="w-5 h-5 sm:w-6 sm:h-6 text-[#F97316]" />
              <span>{displayAmount.toLocaleString('en-IN')}</span>
            </div>

            <p className="text-xs text-[#64748B]">
              {hasPending
                ? `${summary.pendingItems.length || 1} completed trip${
                    summary.pendingItems.length === 1 ? '' : 's'
                  } awaiting Zuggi commission settlement.`
                : hasVerifying
                ? `UTR submitted for ${summary.verifyingItems.length} trip(s) — awaiting Zuggi Admin confirmation.`
                : 'No pending platform commission due across completed trips.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
            {(hasPending || isLocked || hasVerifying) && (
              <button
                type="button"
                onClick={openPaySheet}
                className="w-full sm:w-auto h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shadow-orange-500/20"
              >
                <QrCode className="w-4 h-4 shrink-0" />
                <span>{hasPending || isLocked ? 'Pay Commission' : 'Update UTR / Pay Info'}</span>
              </button>
            )}

            {hasVerifying && (
              <button
                type="button"
                onClick={handleCheckStatus}
                disabled={refreshing}
                className="h-12 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            )}
          </div>
        </div>

        {/* Completed Trips Included */}
        {displayRows.length > 0 && (
          <div className="rounded-xl bg-slate-50 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-[#F97316]" />
                <span>Completed Trip Breakdown</span>
              </span>
              <span className="tabular-nums">
                {summary.pendingItems.length + summary.verifyingItems.length} Trip(s)
              </span>
            </div>

            <div className="space-y-1.5">
              {displayRows.map((row) => (
                <div
                  key={row.key}
                  className="bg-white rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-bold text-[#F97316] tabular-nums">
                        {row.trackingCode}
                      </span>
                      <span className="font-semibold text-[#0F172A] truncate">
                        {row.route}
                      </span>
                      {row.status === 'VERIFICATION_PENDING' && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 text-[10px] font-bold">
                          UTR {row.utr || 'Submitted'}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="font-mono font-extrabold text-[#0F172A] tabular-nums shrink-0">
                    ₹{row.commissionAmountInr.toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <PayCommissionModal
        isOpen={payModalOpen}
        items={payModalItems}
        fallbackAmountInr={displayAmount}
        onClose={() => {
          setPayModalOpen(false);
          setPayModalItems([]);
        }}
      />
    </>
  );
};
