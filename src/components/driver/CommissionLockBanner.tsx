import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  IndianRupee,
  Lock,
  QrCode,
  Receipt,
  RefreshCw,
  Send
} from 'lucide-react';
import { Booking, LoadItem, User, ZuggiAppSettings } from '../../types';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import {
  computePartnerCommissionSummary,
  resolveConfiguredMerchantUpi
} from '../../utils/partnerCommission';
import { showToast } from '../shared/Toast';
import { PayCommissionModal } from './PayCommissionModal';

interface CommissionLockBannerProps {
  currentUser: User;
  onUnlocked?: () => void;
}

export const CommissionLockBanner: React.FC<CommissionLockBannerProps> = ({
  currentUser,
  onUnlocked
}) => {
  const [settings, setSettings] = useState<ZuggiAppSettings | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loads, setLoads] = useState<LoadItem[]>([]);
  const [selectedBookingId, setSelectedBookingId] = useState<string>('');
  const [utrInput, setUtrInput] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [checking, setChecking] = useState<boolean>(false);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [showPayModal, setShowPayModal] = useState<boolean>(false);

  useEffect(() => {
    zuggiOpsClient.getAppSettings().then(setSettings).catch(() => {});
  }, []);

  useEffect(() => {
    const syncBookings = () => {
      const allBookings = logisticsStore.getBookings();
      const allLoads = logisticsStore.getLoads();
      setBookings(allBookings);
      setLoads(allLoads);

      const mine = allBookings.filter(
        (b) =>
          (b.driverId === currentUser.id || b.transporterId === currentUser.id) &&
          (b.podVerified === true || b.status === 'completed' || b.status === 'delivered') &&
          b.partnerCommissionSettled !== true
      );
      if (mine.length > 0 && !selectedBookingId) {
        setSelectedBookingId(mine[0].id);
        if (mine[0].commissionUtr) {
          setUtrInput(mine[0].commissionUtr);
        }
      }
    };
    syncBookings();
    return logisticsStore.subscribe(syncBookings);
  }, [currentUser.id, selectedBookingId]);

  const summary = useMemo(
    () => computePartnerCommissionSummary(currentUser, bookings, loads),
    [currentUser, bookings, loads]
  );

  const unsettledBookings = useMemo(
    () =>
      bookings.filter(
        (b) =>
          (b.driverId === currentUser.id || b.transporterId === currentUser.id) &&
          (b.podVerified === true || b.status === 'completed' || b.status === 'delivered') &&
          b.partnerCommissionSettled !== true
      ),
    [bookings, currentUser.id]
  );

  const activeBooking = useMemo(
    () => unsettledBookings.find((b) => b.id === selectedBookingId) || unsettledBookings[0],
    [unsettledBookings, selectedBookingId]
  );

  const pendingAmount = useMemo(() => {
    if (summary.pendingAmountInr > 0) return summary.pendingAmountInr;
    if (summary.verifyingAmountInr > 0) return summary.verifyingAmountInr;
    const userAmount = Number(currentUser.pendingCommissionAmount) || 0;
    if (userAmount > 0) return userAmount;
    return unsettledBookings.reduce(
      (acc, b) => acc + (Number(b.partnerCommissionAmount ?? b.platformCommissionInr) || 0),
      0
    );
  }, [summary, currentUser.pendingCommissionAmount, unsettledBookings]);

  const businessPayment = logisticsStore.getBusinessPaymentSettings();
  const { upiId, payeeName, hasConfiguredUpi } = useMemo(
    () => resolveConfiguredMerchantUpi(settings, businessPayment),
    [settings, businessPayment]
  );
  const commissionPercent = settings?.platform_commission?.percent ?? 5;

  const upiDeepLink = useMemo(() => {
    if (!hasConfiguredUpi) return '';
    const params = new URLSearchParams({
      pa: upiId,
      pn: payeeName,
      am: String(Math.max(1, Math.round(pendingAmount))),
      cu: 'INR',
      tn: activeBooking ? `Zuggi Commission ${activeBooking.id}` : 'Zuggi Platform Commission'
    });
    return `upi://pay?${params.toString()}`;
  }, [hasConfiguredUpi, upiId, payeeName, pendingAmount, activeBooking]);

  const payModalItems = useMemo(() => {
    if (summary.actionableItems.length > 0) {
      return summary.actionableItems.map((it) => ({
        bookingId: it.bookingId,
        loadId: it.loadId,
        trackingCode: it.trackingCode,
        route: it.route,
        totalFreightInr: it.totalFreightInr,
        commissionAmountInr: it.commissionAmountInr,
        existingUtr: it.utr,
        existingReceiptUrl: it.receiptUrl,
        rejectionReason: it.rejectionReason
      }));
    }
    return unsettledBookings.map((b) => {
      const load = logisticsStore.getLoadById(b.loadId);
      return {
        bookingId: b.id,
        loadId: b.loadId,
        trackingCode: load?.trackingCode || `ZUG-LD-${b.id.slice(-4).toUpperCase()}`,
        route: `${b.pickup.city} → ${b.delivery.city}`,
        totalFreightInr: Number(b.totalAgreedAmountInr || 0),
        commissionAmountInr: Number(
          b.commissionAmountInr ??
            b.partnerCommissionAmount ??
            b.platformCommissionInr ??
            Math.round((Number(b.totalAgreedAmountInr) || 0) * 0.05)
        ),
        existingUtr: b.commissionUtr || b.driverCommissionUtr,
        existingReceiptUrl: b.commissionReceiptUrl,
        rejectionReason: b.commissionRejectionReason || b.driverCommissionRejectionNote
      };
    });
  }, [summary.actionableItems, unsettledBookings]);

  const handleCopyUpi = () => {
    if (!hasConfiguredUpi) return;
    navigator.clipboard?.writeText(upiId).catch(() => {});
    showToast(`Copied UPI ID: ${upiId}`, 'success');
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = utrInput.trim().toUpperCase();
    if (cleaned.length < 6) {
      showToast('Enter a valid UPI UTR / Reference Number (minimum 6 characters).', 'error');
      return;
    }
    const targetId = activeBooking?.id;
    if (!targetId) {
      showToast('No unsettled POD booking selected.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await zuggiOpsClient.submitCommissionUtr(targetId, cleaned);
      if (res.success) {
        const msg =
          res.message ||
          'UPI UTR submitted for Admin verification. Load access unlocks immediately once verified.';
        setSubmittedMessage(msg);
        showToast(msg, 'success');
        await logisticsStore.forceLiveRefresh();
      } else {
        showToast(res.message || 'Could not submit UTR.', 'error');
      }
    } catch {
      showToast('Network error submitting UTR. Please retry.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatus = async () => {
    setChecking(true);
    try {
      await logisticsStore.forceLiveRefresh();
      const updatedUser = logisticsStore.getUserById(currentUser.id);
      if (updatedUser && !updatedUser.hasUnpaidCommission) {
        showToast('Commission verified & settled! Load board is now unlocked.', 'success');
        onUnlocked?.();
      } else {
        showToast('Still awaiting Zuggi Admin verification of your UPI UTR.', 'info');
      }
    } finally {
      setChecking(false);
    }
  };

  const isVerifyingOnly = summary.pendingItems.length === 0 && summary.verifyingItems.length > 0;

  return (
    <div className="bg-white rounded-2xl border border-rose-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] p-5 sm:p-6 space-y-5">
      {/* Clean Light Lock Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight">
                Load Access Locked — Pending Commission
              </h2>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  isVerifyingOnly
                    ? 'bg-amber-50 text-amber-800'
                    : 'bg-rose-50 text-rose-700'
                }`}
              >
                {isVerifyingOnly ? 'UTR Submitted · Verifying' : 'Unpaid · Commission Lock'}
              </span>
            </div>
            <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
              Settle your {commissionPercent}% Zuggi platform commission via UPI and submit the UTR reference to unlock new loads and bidding.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCheckStatus}
          disabled={checking}
          className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#F97316] ${checking ? 'animate-spin' : ''}`} />
          <span>{checking ? 'Checking...' : 'Check Status'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Amount Due + Trip List + Pay Commission CTA */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-4 rounded-2xl bg-slate-50 space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
              Total Pending Commission
            </span>
            <div className="text-3xl font-extrabold text-[#0F172A] tabular-nums flex items-center gap-0.5">
              <IndianRupee className="w-6 h-6 text-[#F97316]" />
              <span>{pendingAmount.toLocaleString('en-IN')}</span>
            </div>
            <p className="text-xs text-[#64748B]">
              New loads stay paused until Zuggi Admin verifies your UPI payment reference.
            </p>
          </div>

          {summary.actionableItems.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-slate-50 space-y-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] inline-flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-[#F97316]" />
                <span>Completed Trip(s) Included</span>
              </span>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {summary.actionableItems.map((it) => (
                  <div
                    key={it.key}
                    className="bg-white rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate text-[#0F172A] font-semibold">
                      <span className="font-mono font-bold text-[#F97316] mr-1.5">
                        {it.trackingCode}
                      </span>
                      {it.route}
                    </span>
                    <span className="font-mono font-bold text-[#0F172A] tabular-nums shrink-0">
                      ₹{it.commissionAmountInr.toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="p-4 rounded-2xl bg-slate-50 space-y-3">
            {hasConfiguredUpi && (
              <div className="bg-white p-3 rounded-xl flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                    Zuggi Merchant UPI ID
                  </span>
                  <span className="text-xs font-mono font-extrabold text-[#0F172A] break-all">
                    {upiId}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="min-h-[36px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5 text-[#64748B]" />
                  <span>Copy</span>
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowPayModal(true)}
              className="w-full h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shadow-orange-500/20"
            >
              <QrCode className="w-4 h-4 shrink-0" />
              <span>Pay Commission</span>
            </button>

            {upiDeepLink && (
              <a
                href={upiDeepLink}
                className="w-full h-11 px-4 rounded-2xl bg-white border border-slate-200 hover:bg-slate-100 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
              >
                <span>Open UPI App Directly</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#F97316]" />
              </a>
            )}
          </div>
        </div>

        {/* Right: Quick Inline UTR Verification Form */}
        <form onSubmit={handleSubmitUtr} className="lg:col-span-7 bg-slate-50 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold text-[#0F172A]">
              I have paid — Submit UTR / Payment Reference
            </h3>
            <p className="text-xs text-[#64748B]">
              After paying via GPay, PhonePe, Paytm, or BHIM UPI, enter your 12-digit UTR / Reference Number below.
            </p>
          </div>

          {unsettledBookings.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#0F172A] block">
                Select Unsettled Trip
              </label>
              <select
                value={selectedBookingId}
                onChange={(e) => {
                  setSelectedBookingId(e.target.value);
                  const found = unsettledBookings.find((b) => b.id === e.target.value);
                  if (found?.commissionUtr) setUtrInput(found.commissionUtr);
                }}
                className="w-full h-12 px-3.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#F97316]"
              >
                {unsettledBookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    #{b.id.slice(-8)} · {b.pickup.city} → {b.delivery.city} · ₹
                    {(Number(b.partnerCommissionAmount ?? b.platformCommissionInr) || 0).toLocaleString('en-IN')}
                    {b.commissionUtr ? ` (UTR: ${b.commissionUtr})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#0F172A] block">
              UPI UTR / Payment Reference *
            </label>
            <input
              type="text"
              required
              minLength={6}
              maxLength={40}
              value={utrInput}
              onChange={(e) => setUtrInput(e.target.value.toUpperCase())}
              placeholder="e.g. 432910847261"
              className="w-full h-12 px-4 rounded-xl bg-white border border-slate-200 focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 text-sm font-mono font-bold tracking-wider text-[#0F172A] uppercase outline-none transition"
            />
          </div>

          {(submittedMessage || activeBooking?.commissionUtr) && (
            <div className="p-3 rounded-xl bg-emerald-50 text-emerald-800 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                {submittedMessage ||
                  `UTR ${activeBooking?.commissionUtr} is already submitted and queued for Zuggi Admin verification.`}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-[#64748B]">
              Support: <strong className="text-[#0F172A]">{settings?.upi_settlement?.support_phone || '+91 96789 44132'}</strong>
            </span>
            <button
              type="submit"
              disabled={submitting || !activeBooking}
              className="h-12 px-5 rounded-2xl bg-[#0F172A] hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer"
            >
              <Send className="w-4 h-4 text-[#F97316]" />
              <span>{submitting ? 'Submitting UTR...' : 'Submit UTR for Verification'}</span>
            </button>
          </div>
        </form>
      </div>

      <PayCommissionModal
        isOpen={showPayModal}
        items={payModalItems}
        fallbackAmountInr={pendingAmount}
        onClose={() => setShowPayModal(false)}
        onSubmitted={() => {
          setSubmittedMessage('UTR / payment reference submitted for Zuggi Admin verification.');
        }}
      />
    </div>
  );
};
