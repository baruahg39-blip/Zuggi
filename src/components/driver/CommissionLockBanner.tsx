import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  IndianRupee,
  Lock,
  QrCode,
  RefreshCw,
  Send
} from 'lucide-react';
import { Booking, User, ZuggiAppSettings } from '../../types';
import { ZUGGI_OFFICIAL_UPI_ID, ZUGGI_UPI_PAYEE_NAME } from '../../constants/businessRegistration';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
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
  const [unsettledBookings, setUnsettledBookings] = useState<Booking[]>([]);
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
      const all = logisticsStore.getBookings();
      const mine = all.filter(
        (b) =>
          (b.driverId === currentUser.id || b.transporterId === currentUser.id) &&
          (b.podVerified === true || b.status === 'completed' || b.status === 'delivered') &&
          b.partnerCommissionSettled !== true
      );
      setUnsettledBookings(mine);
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

  const activeBooking = useMemo(
    () => unsettledBookings.find((b) => b.id === selectedBookingId) || unsettledBookings[0],
    [unsettledBookings, selectedBookingId]
  );

  const pendingAmount = useMemo(() => {
    const userAmount = Number(currentUser.pendingCommissionAmount) || 0;
    if (userAmount > 0) return userAmount;
    const sum = unsettledBookings.reduce(
      (acc, b) => acc + (Number(b.partnerCommissionAmount ?? b.platformCommissionInr) || 0),
      0
    );
    return sum;
  }, [currentUser.pendingCommissionAmount, unsettledBookings]);

  const configuredUpi = settings?.upi_settlement?.upi_id?.trim();
  const upiId = configuredUpi && configuredUpi !== 'zuggi.logistics@hdfcbank' ? configuredUpi : ZUGGI_OFFICIAL_UPI_ID;
  const merchantName = ZUGGI_UPI_PAYEE_NAME;
  const commissionPercent = settings?.platform_commission?.percent ?? 5;

  const upiDeepLink = useMemo(() => {
    const params = new URLSearchParams({
      pa: upiId,
      pn: merchantName,
      am: String(Math.max(1, Math.round(pendingAmount))),
      cu: 'INR',
      tn: activeBooking ? `Zuggi Commission ${activeBooking.id}` : 'Zuggi Platform Commission'
    });
    return `upi://pay?${params.toString()}`;
  }, [upiId, merchantName, pendingAmount, activeBooking]);

  const handleCopyUpi = () => {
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

  return (
    <div className="bg-white rounded-3xl border-2 border-rose-300 shadow-lg overflow-hidden">
      {/* High-contrast lock header */}
      <div className="bg-[#171318] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-black tracking-tight">
                Load Access Locked — Pending Platform Commission
              </h2>
              <span className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
                • Hard Lock Active
              </span>
            </div>
            <p className="text-xs text-gray-300 mt-0.5">
              Settle your {commissionPercent}% Zuggi platform commission via UPI and submit the UTR reference to unlock new loads and bidding.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCheckStatus}
          disabled={checking}
          className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          <span>{checking ? 'Checking...' : 'Check Settlement Status'}</span>
        </button>
      </div>

      <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Amount Due + UPI QR / Payment Instructions */}
        <div className="lg:col-span-5 space-y-4">
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 space-y-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700 block">
              Pending Commission Due
            </span>
            <div className="text-3xl font-black text-[#171318] font-mono tabular-nums flex items-center gap-1">
              <IndianRupee className="w-6 h-6 text-rose-600" />
              <span>{pendingAmount.toLocaleString('en-IN')}</span>
            </div>
            <p className="text-xs text-rose-900/80">
              Viewing and bidding on new loads remain blocked until Admin verifies your UPI UTR payment.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#F8F6F8] border border-[#E6DCE4] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#171318] flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-[#E83E83]" />
                <span>Pay Zuggi via UPI</span>
              </span>
              <span className="text-[11px] font-semibold text-[#6B6470]">{merchantName}</span>
            </div>

            {/* Clean crisp UPI visual card + direct mobile UPI app intent */}
            <div className="flex items-center gap-4 bg-white p-3.5 rounded-xl border border-[#E6DCE4]">
              <div className="w-20 h-20 rounded-xl bg-[#171318] text-white flex flex-col items-center justify-center shrink-0 p-2">
                <QrCode className="w-11 h-11 text-white" />
                <span className="text-[9px] font-mono font-bold tracking-wider uppercase text-[#FF85B7] mt-0.5">
                  UPI PAY
                </span>
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6B6470] block">
                  Official Zuggi UPI ID
                </span>
                <p className="text-sm font-mono font-black text-[#171318] break-all">{upiId}</p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowPayModal(true)}
                    className="min-h-[34px] px-3 rounded-lg bg-[#F97316] hover:bg-[#EA580C] text-white text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Pay via UPI QR &amp; Upload Receipt</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#171318] hover:bg-black text-white text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy UPI ID</span>
                  </button>
                  <a
                    href={upiDeepLink}
                    className="min-h-[34px] px-2.5 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] text-white text-[11px] font-bold flex items-center gap-1 transition"
                  >
                    <span>Open UPI App</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Submit UPI UTR Form */}
        <form onSubmit={handleSubmitUtr} className="lg:col-span-7 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold text-[#171318]">
              Submit UPI UTR Reference Number for Verification
            </h3>
            <p className="text-xs text-[#6B6470]">
              After paying via GPay, PhonePe, Paytm, or BHIM UPI, enter the 12-digit UTR / Transaction Reference Number below.
            </p>
          </div>

          {unsettledBookings.length > 0 && (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#171318] block">
                Select Unsettled Trip Booking
              </label>
              <select
                value={selectedBookingId}
                onChange={(e) => {
                  setSelectedBookingId(e.target.value);
                  const found = unsettledBookings.find((b) => b.id === e.target.value);
                  if (found?.commissionUtr) setUtrInput(found.commissionUtr);
                }}
                className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-xs font-semibold text-[#171318] focus:outline-none focus:border-[#E83E83]"
              >
                {unsettledBookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    #{b.id.slice(-8)} · {b.pickup.city} → {b.delivery.city} · Commission ₹
                    {(Number(b.partnerCommissionAmount ?? b.platformCommissionInr) || 0).toLocaleString('en-IN')}
                    {b.commissionUtr ? ` (UTR: ${b.commissionUtr})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#171318] block">
              UPI UTR / Reference Number *
            </label>
            <input
              type="text"
              required
              minLength={6}
              maxLength={40}
              value={utrInput}
              onChange={(e) => setUtrInput(e.target.value.toUpperCase())}
              placeholder="e.g. 432910847261"
              className="w-full min-h-[46px] px-3.5 rounded-xl bg-white border border-[#D8CED6] text-sm font-mono font-bold tracking-wider text-[#171318] uppercase focus:outline-none focus:border-[#E83E83]"
            />
          </div>

          {(submittedMessage || activeBooking?.commissionUtr) && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                {submittedMessage ||
                  `UTR ${activeBooking?.commissionUtr} is already submitted and queued for Zuggi Admin verification.`}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-[#6B6470]">
              Support: <strong className="text-[#171318]">{settings?.upi_settlement?.support_phone || '+91 96789 44132'}</strong>
            </span>
            <button
              type="submit"
              disabled={submitting || !activeBooking}
              className="min-h-[44px] px-5 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-2 transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>{submitting ? 'Submitting UTR...' : 'Submit UTR for Admin Verification'}</span>
            </button>
          </div>
        </form>
      </div>

      <PayCommissionModal
        isOpen={showPayModal}
        items={unsettledBookings.map((b) => {
          const load = logisticsStore.getLoadById(b.loadId);
          return {
            bookingId: b.id,
            loadId: b.loadId,
            trackingCode: load?.trackingCode || `ZUG-LD-${b.id.slice(-4).toUpperCase()}`,
            route: `${b.pickup.city} → ${b.delivery.city}`,
            totalFreightInr: Number(b.totalAgreedAmountInr || 0),
            commissionAmountInr: Number(b.commissionAmountInr ?? b.partnerCommissionAmount ?? b.platformCommissionInr ?? Math.round((Number(b.totalAgreedAmountInr) || 0) * 0.05)),
            existingUtr: b.commissionUtr || b.driverCommissionUtr,
            existingReceiptUrl: b.commissionReceiptUrl,
            rejectionReason: b.commissionRejectionReason || b.driverCommissionRejectionNote
          };
        })}
        onClose={() => setShowPayModal(false)}
        onSubmitted={() => {
          setSubmittedMessage('Payment proof & screenshot submitted for Zuggi Admin verification.');
        }}
      />
    </div>
  );
};
