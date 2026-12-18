import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  IndianRupee,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wallet
} from 'lucide-react';
import { Booking, LoadItem, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { formatIstDateTime } from '../../utils/dateTime';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import { PayCommissionModal, type CommissionPayItem } from './PayCommissionModal';
import { CommissionReceiptModal, type CommissionReceiptData } from '../shared/CommissionReceiptModal';
import { DocumentLightboxModal } from '../admin/DocumentLightboxModal';

interface PartnerCommissionWalletProps {
  currentUser: User;
}

interface PartnerCommissionRow {
  key: string;
  bookingId?: string;
  loadId?: string;
  trackingCode: string;
  route: string;
  tripDate: string;
  totalFreightInr: number;
  commissionAmountInr: number;
  status: 'PENDING' | 'VERIFICATION_PENDING' | 'PAID';
  utr: string;
  receiptUrl: string;
  paidAt?: string;
  rejectionReason?: string;
}

function resolveTripCommissionStatus(
  booking?: Booking | null,
  load?: LoadItem | null
): 'PENDING' | 'VERIFICATION_PENDING' | 'PAID' {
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

export const PartnerCommissionWallet: React.FC<PartnerCommissionWalletProps> = ({ currentUser }) => {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loads, setLoads] = useState<LoadItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [payModalItems, setPayModalItems] = useState<CommissionPayItem[]>([]);
  const [receiptModalData, setReceiptModalData] = useState<CommissionReceiptData | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; title: string } | null>(null);
  const partnerCode = resolveDisplayPartnerId(currentUser);

  useEffect(() => {
    const sync = () => {
      setBookings(logisticsStore.getBookings());
      setLoads(logisticsStore.getLoads());
    };
    sync();
    return logisticsStore.subscribe(sync);
  }, [currentUser.id]);

  const rows = useMemo<PartnerCommissionRow[]>(() => {
    const uid = String(currentUser.id);
    const loadMap = new Map<string, LoadItem>(loads.map((l) => [String(l.id), l]));
    const seenLoadIds = new Set<string>();
    const list: PartnerCommissionRow[] = [];

    for (const b of bookings) {
      const isMine = String(b.driverId || '') === uid || String(b.transporterId || '') === uid;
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
      const totalFreight = Number(b.totalAgreedAmountInr || load?.agreedAmountInr || load?.estimatedPriceInr || 0);
      const commAmt = Number(
        b.commissionAmountInr ??
          b.partnerCommissionAmount ??
          b.platformCommissionInr ??
          b.driverCommissionDueInr ??
          load?.commissionAmountInr ??
          Math.round(totalFreight * 0.05)
      );
      const trackingCode =
        load?.trackingCode || `ZUG-LD-${String(b.id).replace(/\D/g, '').slice(-4) || String(b.id).slice(-4).toUpperCase()}`;

      list.push({
        key: `b_${b.id}`,
        bookingId: b.id,
        loadId: b.loadId || load?.id,
        trackingCode,
        route: `${load?.pickup?.city || b.pickup?.city || 'Origin'} → ${load?.delivery?.city || b.delivery?.city || 'Destination'}`,
        tripDate: b.completedAt || load?.completedAt || b.createdAt,
        totalFreightInr: totalFreight,
        commissionAmountInr: commAmt,
        status: commStatus,
        utr: b.commissionUtr || b.driverCommissionUtr || load?.commissionUtr || '',
        receiptUrl: b.commissionReceiptUrl || load?.commissionReceiptUrl || '',
        paidAt: b.commissionPaidAt || b.commissionSettledAt || b.driverCommissionPaidAt || load?.commissionPaidAt,
        rejectionReason: b.commissionRejectionReason || b.driverCommissionRejectionNote || load?.commissionRejectionReason
      });
    }

    for (const load of loads) {
      if (seenLoadIds.has(String(load.id))) continue;
      const anyLoad = load as any;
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
      const commAmt = Number(load.commissionAmountInr || Math.round(totalFreight * 0.05));
      list.push({
        key: `l_${load.id}`,
        loadId: load.id,
        trackingCode: load.trackingCode || `ZUG-LD-${String(load.id).slice(-4).toUpperCase()}`,
        route: `${load.pickup?.city || 'Origin'} → ${load.delivery?.city || 'Destination'}`,
        tripDate: load.completedAt || load.createdAt,
        totalFreightInr: totalFreight,
        commissionAmountInr: commAmt,
        status: commStatus,
        utr: load.commissionUtr || '',
        receiptUrl: load.commissionReceiptUrl || '',
        paidAt: load.commissionPaidAt,
        rejectionReason: load.commissionRejectionReason
      });
    }

    return list.sort((a, b) => new Date(b.tripDate).getTime() - new Date(a.tripDate).getTime());
  }, [bookings, loads, currentUser.id]);

  const kpis = useMemo(() => {
    const pendingRows = rows.filter((r) => r.status === 'PENDING');
    const verifyingRows = rows.filter((r) => r.status === 'VERIFICATION_PENDING');
    const paidRows = rows.filter((r) => r.status === 'PAID');
    return {
      pendingAmount: pendingRows.reduce((s, r) => s + r.commissionAmountInr, 0),
      pendingRows,
      verifyingAmount: verifyingRows.reduce((s, r) => s + r.commissionAmountInr, 0),
      verifyingCount: verifyingRows.length,
      paidAmount: paidRows.reduce((s, r) => s + r.commissionAmountInr, 0),
      paidCount: paidRows.length
    };
  }, [rows]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await logisticsStore.forceLiveRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const openPaySingle = (row: PartnerCommissionRow) => {
    setPayModalItems([
      {
        bookingId: row.bookingId,
        loadId: row.loadId,
        trackingCode: row.trackingCode,
        route: row.route,
        totalFreightInr: row.totalFreightInr,
        commissionAmountInr: row.commissionAmountInr,
        existingUtr: row.utr,
        existingReceiptUrl: row.receiptUrl,
        rejectionReason: row.rejectionReason
      }
    ]);
  };

  const openPayAllPending = () => {
    if (kpis.pendingRows.length === 0) return;
    setPayModalItems(
      kpis.pendingRows.map((row) => ({
        bookingId: row.bookingId,
        loadId: row.loadId,
        trackingCode: row.trackingCode,
        route: row.route,
        totalFreightInr: row.totalFreightInr,
        commissionAmountInr: row.commissionAmountInr
      }))
    );
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-20">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1120] tracking-tight flex items-center gap-2">
            <Wallet className="w-5 h-5 text-[#F97316]" />
            <span>Commission &amp; Wallet</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Partner ID <span className="font-mono font-bold text-[#0B1120]">{partnerCode}</span> · Settle Zuggi platform commission via UPI &amp; download verified GST receipts
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefresh}
          disabled={refreshing}
          className="min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#0B1120] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Syncing...' : 'Refresh Status'}</span>
        </button>
      </div>

      {/* Compliance Banner when Pending > 0 */}
      {kpis.pendingAmount > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-amber-950">
                Settle pending platform commission to keep uninterrupted Load Board access
              </h3>
              <p className="text-xs text-amber-900/80 mt-0.5">
                You have {kpis.pendingRows.length} delivered trip(s) with ₹{kpis.pendingAmount.toLocaleString('en-IN')} pending Zuggi commission. Pay via UPI QR or 1-tap UPI app and upload your receipt.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={openPayAllPending}
            className="h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer transition-all shadow-sm shadow-orange-500/20 shrink-0"
          >
            <QrCode className="w-4 h-4" />
            <span>Pay Commission (₹{kpis.pendingAmount.toLocaleString('en-IN')})</span>
          </button>
        </div>
      )}

      {/* 3 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-rose-200 shadow-xs space-y-1">
          <span className="text-xs font-bold text-rose-700 uppercase tracking-wider block">
            Total Pending Zuggi Commission
          </span>
          <div className="text-2xl sm:text-3xl font-black text-[#0B1120] font-mono tabular-nums flex items-center gap-0.5">
            <IndianRupee className="w-5 h-5 text-rose-600" />
            <span>{kpis.pendingAmount.toLocaleString('en-IN')}</span>
          </div>
          <span className="text-[11px] text-slate-500 block">
            {kpis.pendingRows.length} trip(s) awaiting UPI payment
          </span>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-amber-200 shadow-xs space-y-1">
          <span className="text-xs font-bold text-amber-700 uppercase tracking-wider block">
            Under Verification
          </span>
          <div className="text-2xl sm:text-3xl font-black text-amber-700 font-mono tabular-nums flex items-center gap-0.5">
            <IndianRupee className="w-5 h-5 text-amber-600" />
            <span>{kpis.verifyingAmount.toLocaleString('en-IN')}</span>
          </div>
          <span className="text-[11px] text-slate-500 block">
            {kpis.verifyingCount} receipt(s) queued for Admin check
          </span>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
          <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider block">
            Total Paid Commission
          </span>
          <div className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tabular-nums flex items-center gap-0.5">
            <IndianRupee className="w-5 h-5 text-emerald-600" />
            <span>{kpis.paidAmount.toLocaleString('en-IN')}</span>
          </div>
          <span className="text-[11px] text-[#64748B] block">
            {kpis.paidCount} verified GST receipt(s) ready
          </span>
        </div>
      </div>

      {/* Trip-by-Trip Commission Ledger */}
      <section className="rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-[#0B1120]">
              Completed Trip Commission Ledger
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Total Trip Freight vs. Zuggi Platform Commission per delivered consignment.
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-slate-500">{rows.length} Trip(s)</span>
        </div>

        {rows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto" />
            <p className="text-sm font-extrabold text-[#0B1120]">No pending commissions</p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              Completed trips with e-POD will appear here with instant 1-click UPI commission settlement and downloadable GST receipts.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {rows.map((row) => (
              <div
                key={row.key}
                className={`p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition ${
                  row.status === 'VERIFICATION_PENDING'
                    ? 'bg-amber-50/40'
                    : row.status === 'PENDING'
                    ? 'hover:bg-slate-50/80'
                    : 'hover:bg-emerald-50/20'
                }`}
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono tabular-nums text-xs font-extrabold text-[#F97316]">
                      {row.trackingCode}
                    </span>
                    <span className="text-sm font-extrabold text-[#0B1120]">{row.route}</span>
                    {row.status === 'PAID' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-extrabold uppercase">
                        <CheckCircle2 className="w-3 h-3" />
                        PAID
                      </span>
                    ) : row.status === 'VERIFICATION_PENDING' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-extrabold uppercase">
                        <Clock className="w-3 h-3" />
                        VERIFICATION PENDING
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10px] font-extrabold uppercase">
                        PENDING
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 font-mono tabular-nums">
                    <span>
                      Total Trip Freight: <strong className="text-[#0B1120]">₹{Math.round(row.totalFreightInr).toLocaleString('en-IN')}</strong>
                    </span>
                    <span>
                      Zuggi Platform Commission: <strong className="text-[#F97316]">₹{Math.round(row.commissionAmountInr).toLocaleString('en-IN')}</strong>
                    </span>
                    <span className="text-slate-400">{formatIstDateTime(row.tripDate)}</span>
                  </div>

                  {row.utr && (
                    <div className="text-[11px] font-mono text-slate-600 flex flex-wrap items-center gap-2">
                      <span>
                        UTR: <strong className="text-[#0B1120]">{row.utr}</strong>
                      </span>
                      {row.receiptUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxUrl({
                              url: row.receiptUrl,
                              title: `Payment Receipt · ${row.trackingCode} (UTR ${row.utr})`
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-sans font-bold text-[#F97316] hover:underline cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View Receipt</span>
                        </button>
                      )}
                    </div>
                  )}

                  {row.status === 'PENDING' && row.rejectionReason && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-800 font-semibold">
                      Admin Rejected Previous Proof: {row.rejectionReason}
                    </div>
                  )}
                </div>

                {/* Action Button */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {row.status === 'PENDING' && (
                    <button
                      type="button"
                      onClick={() => openPaySingle(row)}
                      className="h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-all shadow-sm shadow-orange-500/20"
                    >
                      <QrCode className="w-4 h-4" />
                      <span>Pay Commission (₹{Math.round(row.commissionAmountInr).toLocaleString('en-IN')})</span>
                    </button>
                  )}

                  {row.status === 'VERIFICATION_PENDING' && (
                    <div className="px-3.5 py-2 rounded-xl bg-amber-100/80 border border-amber-300 text-amber-900 text-xs font-bold inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Verifying with Admin</span>
                    </div>
                  )}

                  {row.status === 'PAID' && (
                    <button
                      type="button"
                      onClick={() =>
                        setReceiptModalData({
                          bookingId: row.bookingId,
                          loadId: row.loadId,
                          trackingCode: row.trackingCode,
                          route: row.route,
                          tripDate: row.tripDate,
                          paidAt: row.paidAt,
                          partnerName: currentUser.name || 'Zuggi Partner',
                          partnerPhone: currentUser.phone,
                          partnerCode,
                          totalFreightInr: row.totalFreightInr,
                          commissionAmountInr: row.commissionAmountInr,
                          commissionUtr: row.utr
                        })
                      }
                      className="min-h-[42px] px-4 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#F97316]" />
                      <span>Download GST Receipt</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modals */}
      <PayCommissionModal
        isOpen={payModalItems.length > 0}
        items={payModalItems}
        onClose={() => setPayModalItems([])}
      />

      <CommissionReceiptModal
        receipt={receiptModalData}
        onClose={() => setReceiptModalData(null)}
      />

      <DocumentLightboxModal
        isOpen={Boolean(lightboxUrl)}
        title={lightboxUrl?.title || 'Commission Receipt'}
        documents={
          lightboxUrl
            ? [{ key: 'receipt', label: 'UPI Payment Screenshot', url: lightboxUrl.url }]
            : []
        }
        initialDocKey="receipt"
        onClose={() => setLightboxUrl(null)}
      />
    </div>
  );
};
