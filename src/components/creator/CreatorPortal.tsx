import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Copy,
  IndianRupee,
  Loader2,
  LogOut,
  MessageCircle,
  Phone,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Wallet,
  AlertTriangle
} from 'lucide-react';
import { zuggiOpsClient, CreatorDashboardResponse } from '../../services/zuggiOpsClient';
import { showToast } from '../shared/Toast';

interface CreatorPortalProps {
  onBackHome: () => void;
}

export const CreatorPortal: React.FC<CreatorPortalProps> = ({ onBackHome }) => {
  const [checkingSession, setCheckingSession] = useState(true);
  const [dashboard, setDashboard] = useState<CreatorDashboardResponse | null>(null);

  // OTP Login state
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpRequestId, setOtpRequestId] = useState('');
  const [resendCountdown, setResendCountdown] = useState(0);
  const [previewOtp, setPreviewOtp] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  // Dashboard interactive state
  const [refreshing, setRefreshing] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Payout settings form
  const [upiId, setUpiId] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [savingPayout, setSavingPayout] = useState(false);

  const hydratePayoutForm = (data: CreatorDashboardResponse) => {
    const c = data.creator;
    if (!c) return;
    setUpiId(c.upiId || '');
    setAccountHolderName(c.bankDetails?.accountHolderName || '');
    setBankName(c.bankDetails?.bankName || '');
    setAccountNumber(c.bankDetails?.accountNumber || '');
    setIfscCode(c.bankDetails?.ifscCode || '');
  };

  const loadDashboard = async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const res = await zuggiOpsClient.getCreatorDashboard();
      if (res.success && res.creator) {
        setDashboard(res);
        hydratePayoutForm(res);
      } else {
        zuggiOpsClient.setCreatorToken(null);
        setDashboard(null);
      }
    } catch {
      setDashboard(null);
    } finally {
      setCheckingSession(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const existing = zuggiOpsClient.getCreatorToken();
    if (existing) {
      void loadDashboard(true);
    } else {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = setInterval(() => {
      setResendCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCountdown]);

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setAuthError('');
    const digits = phoneInput.replace(/\D/g, '').slice(-10);
    if (digits.length !== 10) {
      setAuthError('Enter your registered 10-digit Creator mobile number.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await zuggiOpsClient.sendCreatorOtp(digits);
      if (!res.ok && !res.success) {
        if (Number(res.retry_after) > 0) {
          setResendCountdown(Math.min(120, Math.ceil(Number(res.retry_after))));
        }
        setAuthError(res.message || 'Could not send OTP. Confirm your creator account is active.');
        return;
      }
      setOtpRequestId(String(res.request_id || ''));
      setOtpSent(true);
      setResendCountdown(30);
      setPreviewOtp(res.previewOtp || null);
      showToast('OTP sent to your registered mobile number.', 'success');
    } catch {
      setAuthError('Network error while sending OTP.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    const digits = phoneInput.replace(/\D/g, '').slice(-10);
    const cleanOtp = otpInput.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length < 4) {
      setAuthError('Enter the 6-digit OTP sent to your phone.');
      return;
    }
    if (!otpRequestId) {
      setAuthError('OTP session expired. Please resend OTP.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await zuggiOpsClient.verifyCreatorOtp(digits, otpRequestId, cleanOtp);
      if (!res.ok && !res.success) {
        setAuthError(res.message || 'Invalid or expired OTP.');
        return;
      }
      showToast(`Welcome back, ${res.creator?.fullName || 'Creator'}!`, 'success');
      setOtpInput('');
      setOtpRequestId('');
      setPreviewOtp(null);
      await loadDashboard(true);
    } catch {
      setAuthError('Network error verifying OTP.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = () => {
    zuggiOpsClient.setCreatorToken(null);
    setDashboard(null);
    setOtpSent(false);
    setOtpRequestId('');
    setResendCountdown(0);
    setOtpInput('');
    setPreviewOtp(null);
    showToast('Signed out of Creator Portal.', 'info');
  };

  const handleCopyCode = async () => {
    const code = dashboard?.creator?.referralCode;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      showToast(`Referral code ${code} copied!`, 'success');
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      showToast(`Code: ${code}`, 'info');
    }
  };

  const buildWhatsAppShareUrl = (code: string) => {
    const text = `Book verified commercial trucks across India directly from fleet owners on Zuggi with no middleman markup! Use my Referral Code *${code}* while posting your load at https://zuggi.in`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  };

  const handleSavePayoutSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPayout(true);
    try {
      const res = await zuggiOpsClient.updateCreatorPayoutSettings({
        upiId: upiId.trim(),
        bankDetails: {
          accountHolderName: accountHolderName.trim(),
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          ifscCode: ifscCode.trim().toUpperCase()
        }
      });
      if (!res.success) {
        showToast(res.message || 'Failed to update payout settings.', 'error');
        return;
      }
      showToast('Payout settings saved for upcoming 15-day settlements.', 'success');
      await loadDashboard(true);
    } catch {
      showToast('Network error saving payout settings.', 'error');
    } finally {
      setSavingPayout(false);
    }
  };

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#F8F6F8] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-3xl px-8 py-7 flex items-center gap-3 shadow-sm">
          <Loader2 className="w-5 h-5 text-[#E83E83] animate-spin" />
          <span className="text-sm font-bold text-[#171318]">Loading Zuggi Creator Portal...</span>
        </div>
      </div>
    );
  }

  // --- AUTH GATE (Dedicated Mobile OTP Login) ---
  if (!dashboard?.creator) {
    return (
      <div className="min-h-screen bg-[#F8F6F8] text-[#171318] flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-xs font-bold text-[#77717A] hover:text-[#171318] transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Zuggi</span>
          </button>
          <div className="flex items-center gap-2">
            <span className="text-base font-black tracking-tight text-[#171318]">
              Zuggi <span className="text-[#E83E83]">Creators</span>
            </span>
          </div>
          <div className="w-20" />
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
            <div className="space-y-2 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#FFF0F6] border border-[#E83E83]/25 text-[#E83E83] mx-auto flex items-center justify-center">
                <Award className="w-6 h-6" />
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#171318]">
                Influencer & Creator Portal
              </h1>
              <p className="text-xs sm:text-sm text-[#77717A] leading-relaxed">
                Track confirmed 1% freight referral earnings and 15-day payout cycles with your registered creator mobile number.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {authError}
              </div>
            )}

            {!otpSent ? (
              <form onSubmit={handleSendOtp} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#171318] mb-1.5">
                    Registered Creator Mobile Number
                  </label>
                  <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 focus-within:border-[#E83E83] focus-within:bg-white transition overflow-hidden">
                    <span className="px-3.5 py-3 text-xs font-mono font-bold text-[#77717A] border-r border-slate-200">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="10-digit mobile number"
                      className="flex-1 px-3.5 py-3 text-sm font-mono font-bold bg-transparent outline-none text-[#171318]"
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-3 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {authLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Phone className="w-4 h-4" />
                  )}
                  <span>Send Login OTP</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
                  <span className="text-[#77717A]">
                    OTP sent to <strong className="font-mono text-[#171318]">+91 {phoneInput}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpSent(false);
                      setOtpRequestId('');
                      setOtpInput('');
                      setPreviewOtp(null);
                    }}
                    className="font-bold text-[#E83E83] hover:underline cursor-pointer"
                  >
                    Change
                  </button>
                </div>

                {previewOtp && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                    Verification code (local dev):{' '}
                    <span className="font-mono font-black tracking-widest">{previewOtp}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-[#171318] mb-1.5">
                    Enter 6-Digit OTP
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••••"
                    className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 focus:border-[#E83E83] focus:bg-white text-center text-lg font-mono font-black tracking-[0.35em] outline-none text-[#171318]"
                    required
                  />
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-3 rounded-xl bg-[#171318] hover:bg-black disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {authLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>Verify & Open Dashboard</span>
                </button>

                <div className="flex items-center justify-center pt-1">
                  <button
                    type="button"
                    disabled={authLoading || resendCountdown > 0}
                    onClick={() => void handleSendOtp()}
                    className="text-xs font-bold text-[#E83E83] hover:underline disabled:text-[#77717A] disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                  >
                    {resendCountdown > 0
                      ? `Resend OTP in ${resendCountdown}s`
                      : 'Resend OTP'}
                  </button>
                </div>
              </form>
            )}

            <p className="text-[11px] text-center text-[#77717A]">
              Only active creators onboarded by Zuggi Operations can sign in here.
            </p>
          </div>
        </main>
      </div>
    );
  }

  // --- AUTHENTICATED CREATOR DASHBOARD ---
  const { creator, summary, earnings = [], programActive = true, commissionRate = 0.01, payoutCycleDays = 15 } = dashboard;
  const pctLabel = `${Math.round(commissionRate * 10000) / 100}%`;

  return (
    <div className="min-h-screen bg-[#F8F6F8] text-[#171318] flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-[#171318] transition cursor-pointer"
              title="Back to Zuggi Home"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-black tracking-tight text-[#171318] truncate">
                Zuggi <span className="text-[#E83E83]">Creator Portal</span>
              </div>
              <div className="text-[11px] font-medium text-[#77717A] truncate">
                {creator.fullName} · <span className="font-mono">{creator.phone}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDashboard(false)}
              disabled={refreshing}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-[#171318] inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#171318] inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {/* Program Paused Notice */}
        {!programActive && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-amber-900">
              <p className="font-bold">Referral Program Currently Paused by Admin</p>
              <p className="text-amber-800 mt-0.5">
                New referral sign-ups are temporarily disabled on shipper bookings. All your previously confirmed earnings and scheduled {payoutCycleDays}-day payouts remain intact below.
              </p>
            </div>
          </div>
        )}

        {/* Referral Code Header Card */}
        <section className="bg-[#171318] text-white rounded-3xl p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F48FB1]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Active Creator Partner · {pctLabel} Commission · {payoutCycleDays}-Day Payout Cycle</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">
              Share your unique Zuggi Referral Code
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-xl">
              You earn <strong className="text-white">{pctLabel}</strong> on every completed & settled freight booking posted with your code. Payouts unlock {payoutCycleDays} days after commission settlement.
            </p>
          </div>

          <div className="bg-white/10 border border-white/15 rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <div className="px-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                Your Referral Code
              </div>
              <div className="text-2xl font-mono font-black tracking-widest text-white mt-0.5">
                {creator.referralCode}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyCode}
                className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-white text-[#171318] hover:bg-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {copiedCode ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
              </button>
              <a
                href={buildWhatsAppShareUrl(creator.referralCode)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5a] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Share on WhatsApp</span>
              </a>
            </div>
          </div>
        </section>

        {/* 3 Summary KPI Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#77717A] uppercase tracking-wider">
                Today&apos;s Confirmed Earnings
              </span>
              <div className="w-9 h-9 rounded-xl bg-[#FFF0F6] text-[#E83E83] flex items-center justify-center">
                <IndianRupee className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-mono font-black tabular-nums text-[#171318]">
              ₹{(summary?.todayConfirmedEarnings || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </div>
            <p className="text-[11px] text-[#77717A]">
              From freight bookings settled today
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#77717A] uppercase tracking-wider">
                Next {payoutCycleDays}-Day Cycle Payout Due
              </span>
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Calendar className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-mono font-black tabular-nums text-[#171318]">
              ₹{(summary?.nextPayoutDue || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </div>
            <p className="text-[11px] text-[#77717A]">
              {summary?.nextEligibleDate
                ? `Next payout eligible date: ${summary.nextEligibleDate}`
                : 'No pending eligible payouts right now'}
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[#77717A] uppercase tracking-wider">
                Total Paid to Date
              </span>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <div className="text-2xl sm:text-3xl font-mono font-black tabular-nums text-emerald-700">
              ₹{(summary?.totalPaidToDate || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
            </div>
            <p className="text-[11px] text-[#77717A]">
              Settled via UPI / NEFT with UTR receipt
            </p>
          </div>
        </section>

        {/* Daily Earnings Table (Settled Bookings Only — Shipper PII Masked) */}
        <section className="bg-white border border-slate-200 rounded-3xl overflow-hidden">
          <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-[#171318]">
                Daily Confirmed Referral Earnings
              </h2>
              <p className="text-xs text-[#77717A]">
                Displays settled bookings only (shipper contact details are privacy-masked).
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-[#77717A]">
              {earnings.length} {earnings.length === 1 ? 'record' : 'records'}
            </span>
          </div>

          {earnings.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-bold text-[#171318]">No settled referral bookings yet</p>
              <p className="text-xs text-[#77717A] max-w-md mx-auto">
                Share your referral code <span className="font-mono font-bold text-[#171318]">{creator.referralCode}</span> with shippers. Earnings appear automatically as soon as the trip is delivered and platform commission is settled.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-[#77717A]">
                    <th className="py-3 px-4">Settled Date</th>
                    <th className="py-3 px-4">Freight Route</th>
                    <th className="py-3 px-4 text-right">Load Amount</th>
                    <th className="py-3 px-4 text-right">{pctLabel} Earned</th>
                    <th className="py-3 px-4">Eligible Payout Date</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Payout UTR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {earnings.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4 font-mono text-[#171318] whitespace-nowrap">
                        {row.settledDate}
                      </td>
                      <td className="py-3.5 px-4 font-bold text-[#171318] whitespace-nowrap">
                        {row.pickupCity} → {row.deliveryCity}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#77717A] whitespace-nowrap">
                        ₹{row.loadAmount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-black tabular-nums text-emerald-700 whitespace-nowrap">
                        +₹{row.commissionAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[#171318] whitespace-nowrap">
                        {row.payoutEligibleDate}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                            row.payoutStatus === 'PAID'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {row.payoutStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[#77717A] whitespace-nowrap">
                        {row.payoutUtr || 'Scheduled'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Payout Settings Form */}
        <section className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6">
          <div className="flex items-center gap-2.5 mb-5">
            <div className="w-9 h-9 rounded-xl bg-[#FFF0F6] text-[#E83E83] flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-black text-[#171318]">Payout Settings (UPI & Bank)</h2>
              <p className="text-xs text-[#77717A]">
                Zuggi settles creator commissions directly to your UPI ID or Bank Account every {payoutCycleDays} days.
              </p>
            </div>
          </div>

          <form onSubmit={handleSavePayoutSettings} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-[#171318] mb-1.5">
                  Primary UPI ID (Fastest Payout)
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="yourname@okaxis / yourname@ybl"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:border-[#E83E83] focus:bg-white text-sm font-mono outline-none text-[#171318]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#171318] mb-1.5">
                  Account Holder Name
                </label>
                <input
                  type="text"
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  placeholder="Full name as on bank passbook"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:border-[#E83E83] focus:bg-white text-sm outline-none text-[#171318]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#171318] mb-1.5">
                  Bank Name
                </label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-[#77717A] absolute left-3.5 top-3" />
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="HDFC Bank / SBI / ICICI"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:border-[#E83E83] focus:bg-white text-sm outline-none text-[#171318]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#171318] mb-1.5">
                  Bank Account Number
                </label>
                <input
                  type="text"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value.replace(/\s/g, ''))}
                  placeholder="Enter account number"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:border-[#E83E83] focus:bg-white text-sm font-mono outline-none text-[#171318]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#171318] mb-1.5">
                  IFSC Code
                </label>
                <input
                  type="text"
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11))}
                  placeholder="HDFC0001234"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:border-[#E83E83] focus:bg-white text-sm font-mono uppercase outline-none text-[#171318]"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPayout}
                className="px-5 py-2.5 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer"
              >
                {savingPayout ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Payout Details</span>
              </button>
            </div>
          </form>
        </section>
      </main>
    </div>
  );
};
