import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Copy,
  Check,
  Flag,
  RotateCcw,
  PhoneOff
} from 'lucide-react';
import {
  trustClient,
  BOOKING_PROTECTION_PROMISE,
  COMPLAINT_CATEGORIES,
  formatBookingReference,
  type OtpStatusSummary,
  type OtpType,
  type ComplaintCategory,
  type ProtectionIncidentItem
} from '../../services/trustClient';
import { formatVehicleNumberDisplay } from '../../utils/vehicleNumber';

interface TripOtpPanelProps {
  mode: 'customer' | 'driver';
  bookingId: string;
  bookingReference?: string;
  customerId?: string;
  driverId?: string;
  ownerId?: string;
  vehicleId?: string;
  status: string;
  customerPhone?: string;
  customerName?: string;
  totalAmount?: number;
  paymentStatus?: string;
  onOtpVerified?: (otpType: OtpType) => void;
  onRepeatBooking?: () => void;
  onDriverCancelled?: () => void;
}

export const TripOtpPanel: React.FC<TripOtpPanelProps> = ({
  mode,
  bookingId,
  bookingReference,
  customerId,
  driverId,
  ownerId,
  vehicleId,
  status,
  customerPhone,
  customerName,
  totalAmount,
  paymentStatus,
  onOtpVerified,
  onRepeatBooking,
  onDriverCancelled
}) => {
  const [resolvedRef, setResolvedRef] = useState(formatBookingReference(bookingId, bookingReference));
  const [tripStartOtp, setTripStartOtp] = useState<OtpStatusSummary | null>(null);
  const [deliveryOtp, setDeliveryOtp] = useState<OtpStatusSummary | null>(null);
  const [incidents, setIncidents] = useState<ProtectionIncidentItem[]>([]);

  // Customer freshly generated OTP (held only in memory during session)
  const [freshCodes, setFreshCodes] = useState<Partial<Record<OtpType, { code: string; note: string; mode: string }>>>({});
  const [copiedType, setCopiedType] = useState<OtpType | null>(null);
  const [generatingType, setGeneratingType] = useState<OtpType | null>(null);

  // Driver OTP input
  const [startInput, setStartInput] = useState('');
  const [deliveryInput, setDeliveryInput] = useState('');
  const [verifyingType, setVerifyingType] = useState<OtpType | null>(null);

  // Complaint modal (customer)
  const [showComplaint, setShowComplaint] = useState(false);
  const [complaintCat, setComplaintCat] = useState<ComplaintCategory>('Driver did not arrive');
  const [complaintDesc, setComplaintDesc] = useState('');
  const [submittingComplaint, setSubmittingComplaint] = useState(false);

  // Driver cancel assistance modal (driver)
  const [showCancelBox, setShowCancelBox] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [submittingCancel, setSubmittingCancel] = useState(false);

  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const loadProtection = async () => {
    try {
      const res = await trustClient.getBookingProtection(bookingId);
      if (res.success && res.protection) {
        setResolvedRef(res.protection.bookingReference);
        setTripStartOtp(res.protection.tripStartOtp);
        setDeliveryOtp(res.protection.deliveryConfirmOtp);
        setIncidents(res.protection.incidents || []);
      }
    } catch {
      // Non-blocking fallback when unauthenticated in local preview
    }
  };

  useEffect(() => {
    if (bookingId) {
      loadProtection();
    }
  }, [bookingId, status]);

  const handleGenerateOtp = async (otpType: OtpType) => {
    setGeneratingType(otpType);
    setFeedback(null);
    try {
      const res = await trustClient.generateTripOtp({
        bookingId,
        otpType,
        customerId,
        driverId,
        ownerId,
        status,
        customerPhone
      });
      setFreshCodes((prev) => ({
        ...prev,
        [otpType]: {
          code: res.otpCode,
          note: res.smsNote,
          mode: res.deliveryMode
        }
      }));
      if (otpType === 'trip_start') setTripStartOtp(res.otp);
      else setDeliveryOtp(res.otp);
      setFeedback({
        kind: 'success',
        text: `${otpType === 'trip_start' ? 'Trip Start' : 'Delivery Confirmation'} OTP generated (${res.smsDispatched ? 'SMS sent' : 'in-app authenticated delivery'}).`
      });
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Unable to generate OTP.' });
    } finally {
      setGeneratingType(null);
    }
  };

  const handleVerifyOtp = async (otpType: OtpType) => {
    const code = (otpType === 'trip_start' ? startInput : deliveryInput).replace(/\D/g, '');
    if (code.length !== 6) {
      setFeedback({ kind: 'error', text: 'Enter the 6-digit OTP shared by the customer.' });
      return;
    }
    setVerifyingType(otpType);
    setFeedback(null);
    try {
      const res = await trustClient.verifyTripOtp({ bookingId, otpType, otpCode: code });
      if (otpType === 'trip_start') {
        setTripStartOtp(res.otp);
        setStartInput('');
      } else {
        setDeliveryOtp(res.otp);
        setDeliveryInput('');
      }
      setFeedback({
        kind: 'success',
        text: `${otpType === 'trip_start' ? 'Trip Start' : 'Delivery Confirmation'} OTP verified and logged.`
      });
      onOtpVerified?.(otpType);

      // On delivery verification, safely evaluate loyalty & referral eligibility in background
      if (otpType === 'delivery_confirm' && customerId) {
        trustClient
          .evaluateLoyaltyTrip({
            bookingId,
            customerId,
            status: 'completed',
            totalAmount,
            paymentStatus
          })
          .catch(() => {});
        trustClient
          .evaluateReferral({
            bookingId,
            referredUserId: customerId,
            status: 'completed',
            totalAmount,
            paymentStatus
          })
          .catch(() => {});
      }
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'OTP verification failed.' });
      await loadProtection();
    } finally {
      setVerifyingType(null);
    }
  };

  const handleCopy = (otpType: OtpType, code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedType(otpType);
    setTimeout(() => setCopiedType(null), 1800);
  };

  const handleSubmitComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingComplaint(true);
    setFeedback(null);
    try {
      const res = await trustClient.createComplaint({
        bookingId,
        category: complaintCat,
        description: complaintDesc,
        customerName,
        partnerId: ownerId || driverId
      });
      setShowComplaint(false);
      setComplaintDesc('');
      setFeedback({
        kind: 'success',
        text: `Complaint ${res.complaint.complaint_code} recorded for admin review.`
      });
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Failed to submit complaint.' });
    } finally {
      setSubmittingComplaint(false);
    }
  };

  const handleDriverCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingCancel(true);
    setFeedback(null);
    try {
      const res = await trustClient.recordDriverCancellation(bookingId, {
        reason: cancelReason,
        customerId,
        driverId,
        vehicleId,
        status
      });
      setShowCancelBox(false);
      setCancelReason('');
      setIncidents((prev) => [res.incident, ...prev]);
      setFeedback({
        kind: 'success',
        text: 'Driver cancellation recorded. Customer has been notified and dispatch assistance is now open.'
      });
      onDriverCancelled?.();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Unable to record driver cancellation.' });
    } finally {
      setSubmittingCancel(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl border border-[#E6DCE4] shadow-sm p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFE7ED]">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-pink-50 border border-pink-100 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5 text-[#E83E83]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-extrabold text-[#171318]">Zuggi Protected Booking</h3>
              <span className="px-2.5 py-0.5 rounded-full bg-[#171318] text-white text-[11px] font-mono font-bold tracking-wide">
                {resolvedRef}
              </span>
            </div>
            <p className="text-[11px] text-[#665C66] mt-0.5">{BOOKING_PROTECTION_PROMISE}</p>
          </div>
        </div>
        {mode === 'customer' && (
          <div className="flex flex-wrap items-center gap-2">
            {onRepeatBooking && (
              <button
                type="button"
                onClick={onRepeatBooking}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-pink-50 hover:bg-pink-100 text-[#E83E83] text-xs font-bold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Repeat Booking
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowComplaint((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F8F6F8] hover:bg-[#EFE7ED] text-[#171318] border border-[#E6DCE4] text-xs font-bold transition-colors"
            >
              <Flag className="w-3.5 h-3.5 text-[#E83E83]" />
              Report Issue
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`px-3.5 py-2.5 rounded-2xl text-xs font-semibold flex items-center gap-2 ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border border-rose-200 text-rose-800'
          }`}
        >
          {feedback.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Driver Cancellation Assistance Alerts */}
      {incidents.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            Booking Protection — Driver Cancellation Assistance Active
          </div>
          {incidents.slice(0, 2).map((inc) => (
            <div key={inc.id} className="text-xs text-amber-900/90 space-y-0.5">
              <p>
                <span className="font-bold">Status:</span> {inc.status.replace(/_/g, ' ')} — Reason: {inc.cancellation_reason}
              </p>
              {inc.replacement_vehicle_number && (
                <p className="font-semibold text-emerald-800">
                  Replacement Logged: <span className="font-mono">{formatVehicleNumberDisplay(inc.replacement_vehicle_number)}</span> ({inc.replacement_driver_name}
                  {inc.replacement_driver_phone ? ` • ${inc.replacement_driver_phone}` : ''})
                </p>
              )}
              {inc.status === 'fallback_policy_applied' && (
                <p className="text-amber-800">
                  Existing Zuggi cancellation/refund policy applied by dispatch team.
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Two-Stage Backend-Verified OTPs */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {/* Stage 1: Trip Start OTP */}
        <div className="rounded-2xl border border-[#E6DCE4] bg-[#FCF9FB] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#171318]">
              <KeyRound className="w-4 h-4 text-[#E83E83]" />
              1. Trip Start OTP
            </span>
            {tripStartOtp?.status === 'verified' ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                Verified
              </span>
            ) : tripStartOtp?.status === 'active' ? (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                Active
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                {tripStartOtp?.status || 'Not Issued'}
              </span>
            )}
          </div>

          {mode === 'customer' ? (
            <div className="space-y-2">
              <p className="text-[11px] text-[#665C66]">
                Share this single-use code with your assigned driver at pickup to verify trip start.
              </p>
              {freshCodes.trip_start && tripStartOtp?.status !== 'verified' && (
                <div className="flex items-center justify-between bg-white border border-pink-200 rounded-xl px-3 py-2">
                  <div>
                    <div className="text-lg font-mono font-black tracking-[0.25em] text-[#171318]">
                      {freshCodes.trip_start.code}
                    </div>
                    <div className="text-[10px] text-[#665C66]">{freshCodes.trip_start.note}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('trip_start', freshCodes.trip_start!.code)}
                    className="p-2 rounded-lg hover:bg-pink-50 text-[#E83E83]"
                    title="Copy Trip Start OTP"
                  >
                    {copiedType === 'trip_start' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              )}
              {tripStartOtp?.status === 'verified' ? (
                <p className="text-[11px] font-semibold text-emerald-700">
                  Trip start verified at {tripStartOtp.verifiedAt ? new Date(tripStartOtp.verifiedAt).toLocaleString() : 'recorded'}.
                </p>
              ) : (
                <button
                  type="button"
                  disabled={generatingType === 'trip_start'}
                  onClick={() => handleGenerateOtp('trip_start')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#171318] hover:bg-[#2b242d] text-white text-xs font-bold disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${generatingType === 'trip_start' ? 'animate-spin' : ''}`} />
                  {tripStartOtp ? 'Regenerate Start OTP' : 'Generate Trip Start OTP'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {tripStartOtp?.status === 'verified' ? (
                <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Trip Start OTP verified. Safe to proceed with transit.
                </p>
              ) : (
                <>
                  <p className="text-[11px] text-[#665C66]">
                    Enter the 6-digit Trip Start OTP provided by the customer at pickup.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={startInput}
                      onChange={(e) => setStartInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit OTP"
                      className="flex-1 px-3 py-2 rounded-xl border border-[#D8CBD5] bg-white text-sm font-mono tracking-widest text-[#171318]"
                    />
                    <button
                      type="button"
                      disabled={verifyingType === 'trip_start'}
                      onClick={() => handleVerifyOtp('trip_start')}
                      className="px-3.5 py-2 rounded-xl bg-[#E83E83] hover:bg-[#d12d71] text-white text-xs font-bold disabled:opacity-50"
                    >
                      {verifyingType === 'trip_start' ? 'Verifying...' : 'Verify Start'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* Stage 2: Delivery Confirmation OTP */}
        <div className="rounded-2xl border border-[#E6DCE4] bg-[#FCF9FB] p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#171318]">
              <KeyRound className="w-4 h-4 text-emerald-600" />
              2. Delivery Confirmation OTP
            </span>
            {deliveryOtp?.status === 'verified' ? (
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                Verified
              </span>
            ) : deliveryOtp?.status === 'active' ? (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                Active
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                {deliveryOtp?.status || 'Not Issued'}
              </span>
            )}
          </div>

          {mode === 'customer' ? (
            <div className="space-y-2">
              <p className="text-[11px] text-[#665C66]">
                Share this single-use code ONLY after inspecting goods at delivery to confirm completion.
              </p>
              {freshCodes.delivery_confirm && deliveryOtp?.status !== 'verified' && (
                <div className="flex items-center justify-between bg-white border border-emerald-200 rounded-xl px-3 py-2">
                  <div>
                    <div className="text-lg font-mono font-black tracking-[0.25em] text-[#171318]">
                      {freshCodes.delivery_confirm.code}
                    </div>
                    <div className="text-[10px] text-[#665C66]">{freshCodes.delivery_confirm.note}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('delivery_confirm', freshCodes.delivery_confirm!.code)}
                    className="p-2 rounded-lg hover:bg-emerald-50 text-emerald-700"
                    title="Copy Delivery OTP"
                  >
                    {copiedType === 'delivery_confirm' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              )}
              {deliveryOtp?.status === 'verified' ? (
                <p className="text-[11px] font-semibold text-emerald-700">
                  Delivery confirmed at {deliveryOtp.verifiedAt ? new Date(deliveryOtp.verifiedAt).toLocaleString() : 'recorded'}.
                </p>
              ) : (
                <button
                  type="button"
                  disabled={generatingType === 'delivery_confirm'}
                  onClick={() => handleGenerateOtp('delivery_confirm')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${generatingType === 'delivery_confirm' ? 'animate-spin' : ''}`} />
                  {deliveryOtp ? 'Regenerate Delivery OTP' : 'Generate Delivery OTP'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {deliveryOtp?.status === 'verified' ? (
                <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Delivery Confirmation OTP verified.
                </p>
              ) : (
                <>
                  <p className="text-[11px] text-[#665C66]">
                    Enter the 6-digit Delivery OTP from the customer/consignee upon unloading.
                  </p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={deliveryInput}
                      onChange={(e) => setDeliveryInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="6-digit OTP"
                      className="flex-1 px-3 py-2 rounded-xl border border-[#D8CBD5] bg-white text-sm font-mono tracking-widest text-[#171318]"
                    />
                    <button
                      type="button"
                      disabled={verifyingType === 'delivery_confirm'}
                      onClick={() => handleVerifyOtp('delivery_confirm')}
                      className="px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50"
                    >
                      {verifyingType === 'delivery_confirm' ? 'Verifying...' : 'Verify Delivery'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Customer Complaint Form */}
      {mode === 'customer' && showComplaint && (
        <form onSubmit={handleSubmitComplaint} className="rounded-2xl border border-[#E6DCE4] bg-[#F8F6F8] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-extrabold text-[#171318]">
              Report Booking Issue ({resolvedRef})
            </h4>
            <button
              type="button"
              onClick={() => setShowComplaint(false)}
              className="text-xs font-bold text-[#665C66] hover:text-[#171318]"
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#665C66] mb-1">Issue Category</label>
              <select
                value={complaintCat}
                onChange={(e) => setComplaintCat(e.target.value as ComplaintCategory)}
                className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5] bg-white text-xs font-semibold text-[#171318]"
              >
                {COMPLAINT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div className="text-[11px] text-[#665C66] flex items-end">
              Complaints are logged for Zuggi support review. Refunds are never auto-issued and follow existing verification rules.
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#665C66] mb-1">Issue Description</label>
            <textarea
              rows={3}
              required
              minLength={10}
              value={complaintDesc}
              onChange={(e) => setComplaintDesc(e.target.value)}
              placeholder="Describe what happened with pickup, driver, vehicle, payment, or delivery..."
              className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5] bg-white text-xs text-[#171318]"
            />
          </div>
          <button
            type="submit"
            disabled={submittingComplaint}
            className="px-4 py-2 rounded-xl bg-[#E83E83] hover:bg-[#d12d71] text-white text-xs font-bold disabled:opacity-50"
          >
            {submittingComplaint ? 'Submitting...' : 'Submit Complaint'}
          </button>
        </form>
      )}

      {/* Driver Cancellation Assistance Trigger */}
      {mode === 'driver' && !['delivered', 'completed', 'cancelled'].includes(String(status || '').toLowerCase()) && (
        <div className="pt-2 border-t border-[#EFE7ED]">
          {!showCancelBox ? (
            <button
              type="button"
              onClick={() => setShowCancelBox(true)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 hover:text-rose-800"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              Unable to complete trip? Report Driver Cancellation for Dispatch Assistance
            </button>
          ) : (
            <form onSubmit={handleDriverCancel} className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-2.5">
              <div className="text-xs font-extrabold text-rose-900">
                Record Driver Cancellation ({resolvedRef})
              </div>
              <p className="text-[11px] text-rose-800">
                This notifies the customer immediately and alerts Zuggi dispatch to arrange a replacement vehicle or apply existing cancellation policies.
              </p>
              <input
                type="text"
                required
                minLength={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason (e.g., vehicle breakdown, route restriction)..."
                className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-white text-xs text-[#171318]"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={submittingCancel}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold disabled:opacity-50"
                >
                  {submittingCancel ? 'Recording...' : 'Confirm & Alert Dispatch'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCancelBox(false)}
                  className="px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-xs font-bold text-rose-800"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
