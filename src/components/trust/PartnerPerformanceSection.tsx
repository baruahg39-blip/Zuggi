import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Award,
  TrendingUp,
  CheckCircle2,
  XCircle,
  Star,
  Users,
  Copy,
  Check,
  FileCheck2,
  AlertCircle
} from 'lucide-react';
import {
  trustClient,
  type PartnerPerformanceData,
  type ReferralSummaryResponse
} from '../../services/trustClient';
import { VerifiedPartnerBadge } from './VerifiedPartnerBadge';
import type { User } from '../../types';

interface PartnerPerformanceSectionProps {
  user: User;
}

export const PartnerPerformanceSection: React.FC<PartnerPerformanceSectionProps> = ({ user }) => {
  const [performance, setPerformance] = useState<PartnerPerformanceData | null>(null);
  const [tierCriteria, setTierCriteria] = useState<any>(null);
  const [verificationHistory, setVerificationHistory] = useState<any[]>([]);
  const [referrals, setReferrals] = useState<ReferralSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [applyCode, setApplyCode] = useState('');
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [perfRes, refRes] = await Promise.allSettled([
        trustClient.getPartnerPerformance(),
        trustClient.getMyReferrals()
      ]);
      if (perfRes.status === 'fulfilled') {
        setPerformance(perfRes.value.performance);
        setTierCriteria(perfRes.value.tierCriteria);
        setVerificationHistory(perfRes.value.verificationHistory || []);
      }
      if (refRes.status === 'fulfilled') {
        setReferrals(refRes.value);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [user.id]);

  const handleRequestVerification = async () => {
    setRequesting(true);
    setMsg(null);
    try {
      await trustClient.requestPartnerVerification({
        partnerName: user.name,
        vehicleDocsSubmitted: true,
        notes: 'Submitted vehicle documents & profile for Zuggi Verified Partner review.'
      });
      setMsg({
        kind: 'success',
        text: 'Verification request submitted. Zuggi Admin will review your vehicle documents, identity, and vehicle info.'
      });
      await loadData();
    } catch (err: any) {
      setMsg({ kind: 'error', text: err?.message || 'Unable to submit verification request.' });
    } finally {
      setRequesting(false);
    }
  };

  const handleCopyCode = () => {
    if (!referrals?.referralCode) return;
    navigator.clipboard?.writeText(referrals.referralCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await trustClient.applyReferralCode({
        referralCode: applyCode.trim().toUpperCase(),
        phone: user.phone
      });
      setApplyCode('');
      setMsg({ kind: 'success', text: res.message });
      await loadData();
    } catch (err: any) {
      setMsg({ kind: 'error', text: err?.message || 'Could not apply partner referral code.' });
    }
  };

  return (
    <div className="space-y-6">
      {msg && (
        <div
          className={`px-4 py-3 rounded-2xl text-xs font-semibold flex items-center gap-2 ${
            msg.kind === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border border-rose-200 text-rose-800'
          }`}
        >
          {msg.kind === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{msg.text}</span>
        </div>
      )}

      {/* Module 3: Zuggi Verified Partner Status & Tier Header */}
      <div className="bg-white rounded-3xl border border-[#E6DCE4] shadow-sm p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-extrabold text-[#171318]">
                Zuggi Partner Trust & Performance
              </h3>
              <VerifiedPartnerBadge
                badgeActive={Boolean(performance?.badgeActive)}
                tier={performance?.tier}
              />
            </div>
            <p className="text-xs text-[#665C66]">
              Verified Partners and higher performance tiers receive priority visibility on Zuggi without changing commission or settlement rules.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`px-3 py-1 rounded-full text-xs font-bold capitalize ${
                performance?.badgeActive
                  ? 'bg-emerald-100 text-emerald-800'
                  : performance?.verificationStatus === 'pending'
                    ? 'bg-amber-100 text-amber-800'
                    : performance?.verificationStatus === 'suspended' ||
                        performance?.verificationStatus === 'rejected'
                      ? 'bg-rose-100 text-rose-800'
                      : 'bg-slate-100 text-slate-700'
              }`}
            >
              Status: {(performance?.verificationStatus || 'unverified').replace(/_/g, ' ')}
            </span>
            {!performance?.badgeActive && performance?.verificationStatus !== 'suspended' && (
              <button
                type="button"
                disabled={requesting}
                onClick={handleRequestVerification}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#171318] hover:bg-[#2b242d] text-white text-xs font-bold disabled:opacity-50"
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                {requesting
                  ? 'Submitting...'
                  : performance?.verificationStatus === 'pending'
                    ? 'Update Review Request'
                    : 'Request Verified Badge'}
              </button>
            )}
          </div>
        </div>

        {/* Verification Checklist */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          {[
            { label: 'Vehicle Docs Submitted', ok: Boolean(performance?.verification?.vehicle_docs_submitted) },
            { label: 'Identity Verified', ok: Boolean(performance?.verification?.identity_verified) },
            { label: 'Vehicle Info Verified', ok: Boolean(performance?.verification?.vehicle_info_verified) },
            { label: 'Admin Approved', ok: Boolean(performance?.verification?.admin_approved) }
          ].map((item) => (
            <div
              key={item.label}
              className={`rounded-2xl p-3 border flex items-center gap-2 ${
                item.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-[#F8F6F8] border-[#EFE7ED] text-[#665C66]'
              }`}
            >
              {item.ok ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <XCircle className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span className="font-bold text-[11px]">{item.label}</span>
            </div>
          ))}
        </div>

        {performance?.verification?.requested_documents && (
          <div className="rounded-2xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900">
            <span className="font-bold">Admin Document Request:</span> {performance.verification.requested_documents}
          </div>
        )}

        {/* Module 4: Performance KPIs */}
        {loading ? (
          <div className="text-xs text-[#665C66]">Loading partner performance metrics...</div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <div className="rounded-2xl bg-[#FCF9FB] border border-[#EFE7ED] p-3.5">
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Accepted Bookings</div>
              <div className="text-xl font-black text-[#171318] mt-1">{performance?.acceptedBookings || 0}</div>
            </div>
            <div className="rounded-2xl bg-[#FCF9FB] border border-[#EFE7ED] p-3.5">
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Completed Trips</div>
              <div className="text-xl font-black text-emerald-700 mt-1">{performance?.completedTrips || 0}</div>
            </div>
            <div className="rounded-2xl bg-[#FCF9FB] border border-[#EFE7ED] p-3.5">
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Cancelled Trips</div>
              <div className="text-xl font-black text-rose-700 mt-1">{performance?.cancelledTrips || 0}</div>
            </div>
            <div className="rounded-2xl bg-[#FCF9FB] border border-[#EFE7ED] p-3.5">
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Completion Rate</div>
              <div className="text-xl font-black text-[#171318] mt-1">{performance?.completionRate || 0}%</div>
            </div>
            <div className="rounded-2xl bg-[#FCF9FB] border border-[#EFE7ED] p-3.5">
              <div className="text-[10px] font-bold uppercase text-[#665C66] flex items-center gap-1">
                <Star className="w-3 h-3 text-amber-500" /> Customer Rating
              </div>
              <div className="text-xl font-black text-[#171318] mt-1">
                {performance?.averageRating ? `${performance.averageRating} / 5` : 'New'}
              </div>
            </div>
          </div>
        )}

        {/* Tier Requirements Info */}
        <div className="rounded-2xl bg-[#F8F6F8] border border-[#EFE7ED] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#171318]">
              <Award className="w-4 h-4 text-[#E83E83]" />
              Current Partner Tier: {performance?.tier || 'Standard Partner'}
            </span>
            <span className="text-[11px] font-semibold text-[#665C66]">
              Earned strictly via verified trip performance
            </span>
          </div>
          {tierCriteria && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-[#4B434B]">
              <div className="bg-white rounded-xl p-2.5 border border-[#EFE7ED]">
                <span className="font-extrabold text-[#E83E83]">Trusted Partner:</span>{' '}
                {tierCriteria.trusted.minCompletedTrips}+ trips • {tierCriteria.trusted.minRating}+ rating •{' '}
                {tierCriteria.trusted.minCompletionRate}%+ completion
              </div>
              <div className="bg-white rounded-xl p-2.5 border border-[#EFE7ED]">
                <span className="font-extrabold text-amber-700">Premium Partner:</span>{' '}
                Verified Badge + {tierCriteria.premium.minCompletedTrips}+ trips • {tierCriteria.premium.minRating}+ rating •{' '}
                {tierCriteria.premium.minCompletionRate}%+ completion
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Recent Trip & Settlement History + Partner Referral Program */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Trips & Settlement History */}
        <div className="bg-white rounded-3xl border border-[#E6DCE4] shadow-sm p-5 space-y-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#E83E83]" />
            <h4 className="text-sm font-extrabold text-[#171318]">Recent Trips & Settlement Records</h4>
          </div>
          {(!performance || performance.recentTrips.length === 0) ? (
            <p className="text-xs text-[#665C66] py-3">
              Completed and active bookings linked to your partner account will appear here with payment settlement status.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto">
              {performance.recentTrips.map((t) => (
                <div
                  key={t.bookingId}
                  className="flex items-center justify-between rounded-2xl border border-[#EFE7ED] bg-[#FCF9FB] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <div className="font-mono font-bold text-[#171318]">{t.bookingReference}</div>
                    <div className="text-[11px] text-[#665C66] truncate">
                      {t.pickupLocation} → {t.dropLocation}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-black text-[#171318]">₹{t.totalAmountInr.toLocaleString('en-IN')}</div>
                    <div className="text-[10px] font-bold uppercase text-[#E83E83]">
                      {t.status} • {t.paymentStatus}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {verificationHistory.length > 0 && (
            <div className="pt-3 border-t border-[#EFE7ED] space-y-1.5">
              <div className="text-[11px] font-extrabold text-[#171318] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Verification Audit Trail
              </div>
              {verificationHistory.slice(0, 4).map((h: any) => (
                <div key={h.id} className="text-[11px] text-[#665C66] flex justify-between gap-2">
                  <span>
                    <strong className="text-[#171318]">{h.new_status}</strong> — {h.notes || h.action}
                  </span>
                  <span className="shrink-0">{new Date(h.created_at).toLocaleDateString()}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Module 6: Partner Referral Program */}
        <div className="bg-white rounded-3xl border border-[#E6DCE4] shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#E83E83]" />
              <h4 className="text-sm font-extrabold text-[#171318]">Partner Referral Programme</h4>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                referrals?.programEnabled
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {referrals?.programEnabled ? 'Active' : 'Paused by Admin'}
            </span>
          </div>

          <div className="rounded-2xl bg-[#FCF9FB] border border-pink-100 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Your Partner Referral Code</div>
              <div className="text-lg font-mono font-black text-[#171318] mt-0.5">
                {referrals?.referralCode || 'Requires Verified Badge'}
              </div>
            </div>
            {referrals?.referralCode && (
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#171318] text-white text-xs font-bold"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Copied' : 'Copy'}
              </button>
            )}
          </div>

          <p className="text-[11px] text-[#665C66]">{referrals?.eligibilityNotice}</p>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-2xl bg-[#F8F6F8] p-3 border border-[#EFE7ED]">
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Referred</div>
              <div className="text-base font-black text-[#171318]">{referrals?.stats?.totalReferred || 0}</div>
            </div>
            <div className="rounded-2xl bg-[#F8F6F8] p-3 border border-[#EFE7ED]">
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Credited</div>
              <div className="text-base font-black text-emerald-700">{referrals?.stats?.creditedCount || 0}</div>
            </div>
            <div className="rounded-2xl bg-[#F8F6F8] p-3 border border-[#EFE7ED]">
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Earned</div>
              <div className="text-base font-black text-[#171318]">
                ₹{Number(referrals?.stats?.totalCreditedInr || 0).toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          <form onSubmit={handleApplyReferral} className="pt-2 border-t border-[#EFE7ED] space-y-2">
            <label className="block text-[11px] font-extrabold text-[#171318]">
              Referred by another Verified Partner?
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={applyCode}
                onChange={(e) => setApplyCode(e.target.value.toUpperCase())}
                placeholder="Enter ZUGP-XXXXXX"
                className="flex-1 px-3 py-2 rounded-xl border border-[#D8CBD5] bg-white text-xs font-mono uppercase"
              />
              <button
                type="submit"
                disabled={!applyCode.trim()}
                className="px-4 py-2 rounded-xl bg-[#E83E83] hover:bg-[#d12d71] text-white text-xs font-bold disabled:opacity-50"
              >
                Apply
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
