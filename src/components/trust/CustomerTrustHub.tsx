import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Gift,
  Users,
  Flag,
  Copy,
  Check,
  RotateCcw,
  AlertCircle,
  CheckCircle2
} from 'lucide-react';
import {
  trustClient,
  BOOKING_PROTECTION_PROMISE,
  COMPLAINT_CATEGORIES,
  formatBookingReference,
  type LoyaltySummaryResponse,
  type ReferralSummaryResponse,
  type BookingComplaintItem,
  type ComplaintCategory
} from '../../services/trustClient';
import type { Booking, User } from '../../types';

interface CustomerTrustHubProps {
  user: User;
  bookings: Booking[];
  onRebookBooking?: (booking: Booking) => void;
}

export const CustomerTrustHub: React.FC<CustomerTrustHubProps> = ({
  user,
  bookings,
  onRebookBooking
}) => {
  const [loyalty, setLoyalty] = useState<LoyaltySummaryResponse | null>(null);
  const [referrals, setReferrals] = useState<ReferralSummaryResponse | null>(null);
  const [complaints, setComplaints] = useState<BookingComplaintItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);

  // Apply referral code
  const [applyCode, setApplyCode] = useState('');
  const [applyMsg, setApplyMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // File complaint form
  const [selectedBookingId, setSelectedBookingId] = useState(bookings[0]?.id || '');
  const [category, setCategory] = useState<ComplaintCategory>('Driver did not arrive');
  const [description, setDescription] = useState('');
  const [complaintMsg, setComplaintMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [loyRes, refRes, cmpRes] = await Promise.allSettled([
        trustClient.getLoyaltySummary(),
        trustClient.getMyReferrals(),
        trustClient.getComplaints()
      ]);
      if (loyRes.status === 'fulfilled') setLoyalty(loyRes.value);
      if (refRes.status === 'fulfilled') setReferrals(refRes.value);
      if (cmpRes.status === 'fulfilled') setComplaints(cmpRes.value.complaints || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, [user.id]);

  useEffect(() => {
    if (!selectedBookingId && bookings.length > 0) {
      setSelectedBookingId(bookings[0].id);
    }
  }, [bookings, selectedBookingId]);

  const handleCopyCode = () => {
    if (!referrals?.referralCode) return;
    navigator.clipboard?.writeText(referrals.referralCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleApplyReferral = async (e: React.FormEvent) => {
    e.preventDefault();
    setApplyMsg(null);
    try {
      const res = await trustClient.applyReferralCode({
        referralCode: applyCode.trim().toUpperCase(),
        phone: user.phone
      });
      setApplyCode('');
      setApplyMsg({ kind: 'success', text: res.message });
      await loadAll();
    } catch (err: any) {
      setApplyMsg({ kind: 'error', text: err?.message || 'Could not apply referral code.' });
    }
  };

  const handleCreateComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBookingId) {
      setComplaintMsg({ kind: 'error', text: 'Select a booking first.' });
      return;
    }
    setSubmitting(true);
    setComplaintMsg(null);
    try {
      const matched = bookings.find((b) => b.id === selectedBookingId);
      const res = await trustClient.createComplaint({
        bookingId: selectedBookingId,
        category,
        description,
        customerName: user.name,
        partnerId: matched?.transporterId || matched?.driverId
      });
      setDescription('');
      setComplaintMsg({
        kind: 'success',
        text: `Complaint ${res.complaint.complaint_code} created. ${res.note}`
      });
      await loadAll();
    } catch (err: any) {
      setComplaintMsg({ kind: 'error', text: err?.message || 'Unable to submit complaint.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Module 8: Zuggi Booking Protection Promise Banner */}
      <div className="rounded-3xl bg-[#171318] text-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#E83E83]/20 border border-[#E83E83]/40 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6 text-[#E83E83]" />
          </div>
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#F48FB1]">
              Zuggi Booking Protection Promise
            </div>
            <h2 className="text-base sm:text-lg font-extrabold mt-0.5 leading-snug">
              {BOOKING_PROTECTION_PROMISE}
            </h2>
            <p className="text-xs text-white/75 mt-1">
              Every confirmed booking receives a unique Zuggi Reference ID, OTP-verified trip milestones, recorded transaction history, and dispatch assistance if an assigned driver cancels.
            </p>
          </div>
        </div>
        {onRebookBooking && bookings.length > 0 && (
          <button
            type="button"
            onClick={() => onRebookBooking(bookings[0])}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-[#E83E83] hover:bg-[#d12d71] text-white text-xs font-extrabold shrink-0 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Repeat Last Booking
          </button>
        )}
      </div>

      {loading && (
        <div className="text-xs font-semibold text-[#665C66] px-2">
          Loading loyalty credits, referral stats, and booking protection records...
        </div>
      )}

      {/* Module 5 & 6 Grid: Loyalty Credits & Referral Program */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Customer Loyalty Card */}
        <div className="bg-white rounded-3xl border border-[#E6DCE4] shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-pink-50 flex items-center justify-center">
                <Gift className="w-5 h-5 text-[#E83E83]" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[#171318]">Repeat Booking Loyalty Credits</h3>
                <p className="text-[11px] text-[#665C66]">
                  Non-withdrawable platform credits earned on verified completed bookings
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                loyalty?.loyaltyEnabled
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {loyalty?.loyaltyEnabled ? 'Program Active' : 'Paused by Admin'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-[#F8F6F8] p-3 border border-[#EFE7ED]">
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Available Credit</div>
              <div className="text-lg font-black text-[#171318] mt-0.5">
                ₹{Number(loyalty?.account?.available_credits_inr || 0).toLocaleString('en-IN')}
              </div>
            </div>
            <div className="rounded-2xl bg-[#F8F6F8] p-3 border border-[#EFE7ED]">
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Verified Trips</div>
              <div className="text-lg font-black text-[#171318] mt-0.5">
                {loyalty?.account?.verified_completed_trips || 0}
              </div>
            </div>
            <div className="rounded-2xl bg-[#F8F6F8] p-3 border border-[#EFE7ED]">
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Redeemed</div>
              <div className="text-lg font-black text-[#171318] mt-0.5">
                ₹{Number(loyalty?.account?.lifetime_redeemed_inr || 0).toLocaleString('en-IN')}
              </div>
            </div>
          </div>

          {/* Milestones */}
          <div className="space-y-2">
            <div className="text-[11px] font-extrabold text-[#171318]">Configured Milestones</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(loyalty?.milestones || []).map((m) => (
                <div
                  key={m.code}
                  className={`rounded-2xl p-3 border text-xs ${
                    m.achieved
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-white border-[#E6DCE4] text-[#171318]'
                  }`}
                >
                  <div className="font-extrabold">{m.tripsRequired} Trips</div>
                  <div className="text-[#E83E83] font-black text-sm mt-0.5">₹{m.creditInr} Credit</div>
                  <div className="text-[10px] text-[#665C66] mt-0.5 truncate">{m.label}</div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[#665C66]">
              {loyalty?.nonWithdrawableNotice ||
                'Credits are non-withdrawable, apply only after verified completed trips (excluding cancelled/refunded bookings), and never modify existing settlement rules.'}
            </p>
          </div>

          {/* Credit Ledger */}
          {loyalty && loyalty.transactions.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[#EFE7ED]">
              <div className="text-[11px] font-extrabold text-[#171318]">Credit & Redemption History</div>
              <div className="max-h-40 overflow-y-auto space-y-1.5">
                {loyalty.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-[#FCF9FB] border border-[#EFE7ED]"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-semibold text-[#171318] truncate">{tx.description}</div>
                      <div className="text-[10px] text-[#665C66]">
                        {new Date(tx.created_at).toLocaleDateString()} • {tx.tx_type.replace(/_/g, ' ')}
                      </div>
                    </div>
                    <span
                      className={`font-black shrink-0 ${
                        tx.amount_inr >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {tx.amount_inr >= 0 ? `+₹${tx.amount_inr}` : `-₹${Math.abs(tx.amount_inr)}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Customer Referral Card */}
        <div className="bg-white rounded-3xl border border-[#E6DCE4] shadow-sm p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-pink-50 flex items-center justify-center">
                <Users className="w-5 h-5 text-[#E83E83]" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[#171318]">Refer & Earn Booking Credits</h3>
                <p className="text-[11px] text-[#665C66]">
                  Invite other businesses & shippers to book securely on Zuggi
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                referrals?.programEnabled
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {referrals?.programEnabled ? 'Program Active' : 'Paused by Admin'}
            </span>
          </div>

          <div className="rounded-2xl bg-[#FCF9FB] border border-pink-100 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold uppercase text-[#665C66]">Your Unique Referral Code</div>
              <div className="text-lg font-mono font-black tracking-wider text-[#171318] mt-0.5">
                {referrals?.referralCode || 'Sign in to view'}
              </div>
            </div>
            {referrals?.referralCode && (
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#171318] hover:bg-[#2b242d] text-white text-xs font-bold"
              >
                {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </button>
            )}
          </div>

          <p className="text-[11px] text-[#665C66]">{referrals?.eligibilityNotice}</p>

          <div className="grid grid-cols-3 gap-2.5">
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
              Have a Referral Code? Apply It Here
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={applyCode}
                onChange={(e) => setApplyCode(e.target.value.toUpperCase())}
                placeholder="Enter code (e.g., ZUGC-XXXXXX)"
                className="flex-1 px-3 py-2 rounded-xl border border-[#D8CBD5] bg-white text-xs font-mono uppercase text-[#171318]"
              />
              <button
                type="submit"
                disabled={!applyCode.trim()}
                className="px-4 py-2 rounded-xl bg-[#E83E83] hover:bg-[#d12d71] text-white text-xs font-bold disabled:opacity-50"
              >
                Apply
              </button>
            </div>
            {applyMsg && (
              <div
                className={`text-xs font-semibold flex items-center gap-1.5 ${
                  applyMsg.kind === 'success' ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {applyMsg.kind === 'success' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
                {applyMsg.text}
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Module 7: Booking Complaints & Issue Resolution */}
      <div className="bg-white rounded-3xl border border-[#E6DCE4] shadow-sm p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-pink-50 flex items-center justify-center">
            <Flag className="w-5 h-5 text-[#E83E83]" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#171318]">Booking Complaints & Support Tracking</h3>
            <p className="text-[11px] text-[#665C66]">
              Report any trip issue against your Zuggi booking reference. All complaints are reviewed by Zuggi support.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateComplaint} className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[#FCF9FB] p-4 rounded-2xl border border-[#EFE7ED]">
          <div>
            <label className="block text-[11px] font-bold text-[#665C66] mb-1">Select Booking</label>
            <select
              value={selectedBookingId}
              onChange={(e) => setSelectedBookingId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5] bg-white text-xs font-semibold text-[#171318]"
            >
              {bookings.length === 0 && <option value="">No bookings available yet</option>}
              {bookings.map((b) => (
                <option key={b.id} value={b.id}>
                  {formatBookingReference(b.id)} — {b.pickup?.city || 'Pickup'} → {b.delivery?.city || 'Drop'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#665C66] mb-1">Complaint Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ComplaintCategory)}
              className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5] bg-white text-xs font-semibold text-[#171318]"
            >
              {COMPLAINT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={submitting || !selectedBookingId}
              className="w-full px-4 py-2 rounded-xl bg-[#171318] hover:bg-[#2b242d] text-white text-xs font-bold disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Booking Complaint'}
            </button>
          </div>
          <div className="md:col-span-3">
            <textarea
              rows={2}
              required
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Provide details (at least 10 characters) so our support team can investigate..."
              className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5] bg-white text-xs text-[#171318]"
            />
          </div>
          {complaintMsg && (
            <div
              className={`md:col-span-3 text-xs font-semibold ${
                complaintMsg.kind === 'success' ? 'text-emerald-700' : 'text-rose-700'
              }`}
            >
              {complaintMsg.text}
            </div>
          )}
        </form>

        {/* Complaint History */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold text-[#171318]">Your Recorded Complaints ({complaints.length})</div>
          {complaints.length === 0 ? (
            <div className="text-xs text-[#665C66] py-3">No complaints filed.</div>
          ) : (
            <div className="space-y-2">
              {complaints.map((c) => (
                <div key={c.id} className="rounded-2xl border border-[#E6DCE4] p-3.5 text-xs space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#171318]">{c.complaint_code}</span>
                      <span className="px-2 py-0.5 rounded-full bg-[#F8F6F8] border border-[#E6DCE4] font-semibold">
                        {c.booking_reference || formatBookingReference(c.booking_id)}
                      </span>
                      <span className="font-bold text-[#E83E83]">{c.category}</span>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                        c.status === 'Resolved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : c.status === 'Rejected'
                            ? 'bg-rose-100 text-rose-800'
                            : c.status === 'Under Review'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <p className="text-[#4B434B]">{c.description}</p>
                  {c.resolution_details && (
                    <p className="text-emerald-800 font-semibold pt-1">
                      Resolution: {c.resolution_details}
                    </p>
                  )}
                  <div className="text-[10px] text-[#665C66]">
                    Logged {new Date(c.created_at).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
