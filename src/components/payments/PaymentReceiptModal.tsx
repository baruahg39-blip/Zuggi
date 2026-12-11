import React from 'react';
import {
  X,
  Printer,
  ShieldCheck,
  CheckCircle2,
  Truck
} from 'lucide-react';
import { Booking } from '../../types';
import { ZUGGI_BUSINESS_INFO } from '../../constants/businessRegistration';

interface PaymentReceiptModalProps {
  booking: Booking;
  onClose: () => void;
}

export const PaymentReceiptModal: React.FC<PaymentReceiptModalProps> = ({
  booking,
  onClose
}) => {
  const totalAgreedFare = Number(booking.totalAgreedAmountInr) || 0;
  const isCompleted =
    booking.status === 'completed' ||
    booking.status === 'delivered' ||
    booking.paymentStatus === 'completed';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      <div className="relative w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Zuggi Freight Settlement Summary</h3>
              <p className="text-[11px] text-slate-400 font-mono">Booking #{booking.id}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[36px] px-3 rounded-lg bg-slate-800 text-slate-200 hover:bg-slate-700 transition cursor-pointer text-xs font-semibold flex items-center gap-1.5"
              title="Print Receipt"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt"
              className="w-9 h-9 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Receipt Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs text-slate-300 bg-slate-900 print:bg-white print:text-black">
          <div className="flex justify-between items-start pb-4 border-b border-slate-800">
            <div>
              <div className="text-base font-black tracking-tight text-white flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-amber-400" />
                <span>{ZUGGI_BUSINESS_INFO.tradeName.toUpperCase()}</span>
              </div>
              <p className="text-[11px] text-slate-400">{ZUGGI_BUSINESS_INFO.headquarters}</p>
              <p className="text-[10px] text-slate-400 font-mono">
                GSTIN: {ZUGGI_BUSINESS_INFO.gstin} · Udyam: {ZUGGI_BUSINESS_INFO.udyamNumber} · SAC: 996511
              </p>
            </div>
            <div className="text-right space-y-0.5">
              <span
                className={`text-[11px] font-bold uppercase ${
                  isCompleted ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {isCompleted ? 'DELIVERED & SETTLED' : 'DIRECT / TO-PAY'}
              </span>
              <p className="text-[10px] text-slate-400">
                Date: {new Date(booking.createdAt).toLocaleDateString('en-IN')}
              </p>
            </div>
          </div>

          {/* Route & Goods Info */}
          <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px]">
            <div>
              <span className="text-[10px] text-slate-500 block">Pickup</span>
              <span className="font-bold text-slate-200">
                {booking.pickup.city}, {booking.pickup.state}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">Delivery</span>
              <span className="font-bold text-slate-200">
                {booking.delivery.city}, {booking.delivery.state}
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">Goods</span>
              <span className="text-slate-300">
                {booking.goodsDescription} ({booking.weightKg} kg)
              </span>
            </div>
            <div>
              <span className="text-[10px] text-slate-500 block">Payment Mode</span>
              <span className="text-emerald-300 font-semibold">Direct Settlement / To-Pay on Delivery</span>
            </div>
          </div>

          {/* Freight Summary */}
          <div className="border border-slate-800 rounded-xl overflow-hidden divide-y divide-slate-800 text-[11px]">
            <div className="p-4 bg-slate-950 flex items-center justify-between font-bold">
              <div>
                <span className="text-white block text-xs">Total Agreed Freight</span>
                <span className="text-[10px] text-slate-400 font-normal">
                  Settled directly between shipper and assigned fleet partner upon delivery &amp; e-POD
                </span>
              </div>
              <span className="text-lg font-extrabold text-emerald-400 font-mono tabular-nums">
                ₹{totalAgreedFare.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="p-3 bg-slate-950/60 flex items-center gap-2 text-emerald-300 text-[11px]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Zero split-advance deductions. Transparent direct freight settlement.</span>
            </div>
          </div>

          {/* Footer */}
          <div className="pt-3 border-t border-slate-800 text-[10px] text-slate-500 text-center space-y-1">
            <p>Reverse Charge Mechanism (RCM) applicable under GST for Road Transport of Goods.</p>
            <p>Computer-generated freight summary issued by {ZUGGI_BUSINESS_INFO.registeredEntityLine}.</p>
          </div>
        </div>
      </div>
    </div>
  );
};
