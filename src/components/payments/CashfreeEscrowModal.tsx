import React, { useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  X,
  Banknote,
  AlertCircle,
  ArrowRight,
  Info
} from 'lucide-react';
import { Booking, User } from '../../types';
import { logisticsStore } from '../../services/store';

interface CashfreeEscrowModalProps {
  booking: Booking;
  stage: 'advance_90' | 'balance_10';
  currentUser: User;
  onClose: () => void;
  onPaymentSuccess: (message: string) => void;
}

export const CashfreeEscrowModal: React.FC<CashfreeEscrowModalProps> = ({
  booking,
  stage,
  onClose,
  onPaymentSuccess
}) => {
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const totalAgreedFare = Number(booking.totalAgreedAmountInr) || 0;

  const handleConfirmDirectSettlement = () => {
    setIsProcessing(true);
    setErrorMessage(null);
    try {
      const res = logisticsStore.submitCustomerPayment(booking.id, stage, {
        method: 'pay_driver_direct'
      });
      if (!res.success) throw new Error(res.message);
      onPaymentSuccess(res.message || 'Direct Settlement / To-Pay on Delivery confirmed.');
      onClose();
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not confirm settlement mode. Please try again.');
      setIsProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="relative w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white leading-tight">
                Direct Freight Settlement
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Direct Settlement / To-Pay on Delivery
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment modal"
            className="w-10 h-10 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Payable Amount Summary */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                Total Agreed Freight
              </span>
              <span className="text-[11px] text-slate-500 block mt-0.5">
                Booking #{booking.id} · Direct Settlement / To-Pay on Delivery
              </span>
            </div>
            <div className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono tabular-nums">
              ₹{totalAgreedFare.toLocaleString('en-IN')}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/30 space-y-2 text-xs text-emerald-100">
            <div className="flex items-center gap-2 font-bold text-emerald-300">
              <Banknote className="w-4 h-4 shrink-0" />
              <span>Pay Directly to Assigned Fleet Partner on Delivery</span>
            </div>
            <p className="text-emerald-100/80 leading-relaxed">
              Settle ₹{totalAgreedFare.toLocaleString('en-IN')} directly with the fleet partner via UPI, Bank Transfer, or Cash upon safe delivery and e-POD confirmation.
            </p>
            <div className="pt-1 flex items-center gap-1.5 text-[11px] text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>No online advance split or gateway charges required.</span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-1.5 text-xs">
            <div className="flex items-center justify-between text-slate-300 font-semibold">
              <span className="flex items-center gap-1.5">
                <Info className="w-3.5 h-3.5 text-slate-400" />
                <span>Payment Mode</span>
              </span>
              <span className="text-emerald-400 font-semibold">Direct Settlement / To-Pay on Delivery</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            onClick={handleConfirmDirectSettlement}
            disabled={isProcessing}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-40"
          >
            {isProcessing ? (
              <span>Confirming...</span>
            ) : (
              <>
                <span>Confirm Direct Settlement (₹{totalAgreedFare.toLocaleString('en-IN')})</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
