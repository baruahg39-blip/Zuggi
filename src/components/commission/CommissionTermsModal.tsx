import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  IndianRupee,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  X
} from 'lucide-react';
import { commissionClient, type CommissionPreview } from '../../services/commissionClient';

interface CommissionTermsModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmAccept: (preview: CommissionPreview) => void;
  onOpenCommissionsTab?: () => void;
  freightAmountInr: number;
  vehicleCategory?: string;
  routeLabel?: string;
  actionLabel?: string;
  submitting?: boolean;
}

export const CommissionTermsModal: React.FC<CommissionTermsModalProps> = ({
  open,
  onClose,
  onConfirmAccept,
  onOpenCommissionsTab,
  freightAmountInr,
  vehicleCategory,
  routeLabel,
  actionLabel = 'Accept Terms & Confirm Load',
  submitting = false
}) => {
  const [preview, setPreview] = useState<CommissionPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    if (!open) {
      setAccepted(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);

    commissionClient
      .getPreview({ freightAmount: freightAmountInr, vehicleCategory })
      .then((res) => {
        if (!cancelled) setPreview(res.preview);
      })
      .catch((err) => {
        if (!cancelled) {
          // Graceful local calculation fallback if session hasn't synced yet; backend still enforces acceptance
          const rate = 5;
          const comm = Math.round(((freightAmountInr * rate) / 100) * 100) / 100;
          setPreview({
            freightAmountInr,
            commissionRatePct: rate,
            commissionAmountInr: comm,
            gstApplicable: false,
            gstRatePct: 0,
            cgstInr: 0,
            sgstInr: 0,
            igstInr: 0,
            gstAmountInr: 0,
            totalPayableInr: comm,
            transporterNetProceedsInr: Math.max(0, freightAmountInr - comm),
            gracePeriodHours: 24,
            paymentModelNotice:
              'Customer pays freight directly to you. Zuggi separately invoices you for the agreed commission after POD verification and delivery confirmation.',
            obligationNotice:
              'Commission is due within 24 hours of invoice generation. Unpaid overdue commission pauses new load discovery, bidding, and acceptance without affecting active trips.',
            loadAccessRestricted: false,
            restrictionReason: null
          });
          setError(err?.message || null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, freightAmountInr, vehicleCategory]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Zuggi Commission Terms
              </h3>
              {routeLabel && (
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[290px]">
                  {routeLabel}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close commission terms modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
              <span className="text-sm">Calculating commission terms...</span>
            </div>
          ) : preview ? (
            <>
              {preview.loadAccessRestricted ? (
                <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div className="text-sm text-rose-900 dark:text-rose-200">
                      <p className="font-bold">New Load Access Temporarily Paused</p>
                      <p className="mt-1 text-xs leading-relaxed">
                        {preview.restrictionReason ||
                          'You have overdue Zuggi commission invoices past the payment grace period. Please settle overdue commission to accept new loads.'}
                      </p>
                      <p className="mt-2 text-xs text-rose-700 dark:text-rose-300">
                        Your existing active bookings, POD uploads, payment history, and support remain fully accessible.
                      </p>
                    </div>
                  </div>
                  {onOpenCommissionsTab && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenCommissionsTab();
                      }}
                      className="w-full py-2 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition"
                    >
                      Go to Zuggi Commission &amp; Payments to Clear Dues
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* Financial Summary Grid */}
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 bg-slate-50/70 dark:bg-slate-800/50">
                      <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400 font-semibold">
                        Agreed Freight
                      </p>
                      <p className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5 flex items-center">
                        <IndianRupee className="w-4 h-4 mr-0.5" />
                        {preview.freightAmountInr.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium mt-0.5">
                        Paid directly by customer
                      </p>
                    </div>

                    <div className="rounded-xl border border-indigo-200 dark:border-indigo-800/70 p-3 bg-indigo-50/60 dark:bg-indigo-950/30">
                      <p className="text-[11px] uppercase tracking-wide text-indigo-700 dark:text-indigo-300 font-semibold">
                        Zuggi Commission ({preview.commissionRatePct}%)
                      </p>
                      <p className="text-lg font-extrabold text-indigo-900 dark:text-indigo-100 mt-0.5 flex items-center">
                        <IndianRupee className="w-4 h-4 mr-0.5" />
                        {preview.totalPayableInr.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[11px] text-indigo-700/90 dark:text-indigo-300 mt-0.5">
                        {preview.gstApplicable
                          ? `Incl. ${preview.gstRatePct}% GST (₹${preview.gstAmountInr.toLocaleString('en-IN')})`
                          : 'Rate frozen at booking acceptance'}
                      </p>
                    </div>
                  </div>

                  {/* Direct Freight vs Separate Commission Notice */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3.5 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                    <div className="flex items-start gap-2">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <p>
                        <strong>Direct Freight Collection:</strong> {preview.paymentModelNotice}
                      </p>
                    </div>
                    <div className="flex items-start gap-2">
                      <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <p>
                        <strong>Payment Deadline ({preview.gracePeriodHours} Hours):</strong>{' '}
                        {preview.obligationNotice}
                      </p>
                    </div>
                    <div className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                      <p>
                        <strong>Net Freight Proceeds After Commission:</strong> ₹
                        {preview.transporterNetProceedsInr.toLocaleString('en-IN')} (estimated). Invoice is
                        generated <strong>only after</strong> POD verification &amp; customer delivery confirmation.
                      </p>
                    </div>
                  </div>

                  {error && (
                    <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Preview synced locally ({error})</span>
                    </div>
                  )}

                  {/* Explicit Acceptance Checkbox */}
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/40 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={accepted}
                      onChange={(e) => setAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                      I acknowledge that the customer pays freight directly to me/my driver, and I agree to pay
                      Zuggi&apos;s frozen <strong>{preview.commissionRatePct}% commission</strong> (₹
                      {preview.totalPayableInr.toLocaleString('en-IN')}) within{' '}
                      <strong>{preview.gracePeriodHours} hours</strong> after POD verification and delivery
                      confirmation.
                    </span>
                  </label>
                </>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition"
          >
            Cancel
          </button>
          {preview && !preview.loadAccessRestricted && (
            <button
              type="button"
              disabled={!accepted || submitting || loading}
              onClick={() => onConfirmAccept(preview)}
              className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white flex items-center gap-1.5 transition"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{actionLabel}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
