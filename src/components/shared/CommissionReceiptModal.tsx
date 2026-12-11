import React from 'react';
import { CheckCircle2, FileText, Printer, ShieldCheck, X } from 'lucide-react';
import { ZUGGI_BUSINESS_INFO } from '../../constants/businessRegistration';
import { formatIstDateTime } from '../../utils/dateTime';

export interface CommissionReceiptData {
  bookingId?: string;
  loadId?: string;
  trackingCode: string;
  route: string;
  tripDate: string;
  paidAt?: string;
  partnerName: string;
  partnerPhone?: string;
  partnerCode?: string;
  totalFreightInr: number;
  commissionAmountInr: number;
  commissionUtr?: string;
}

interface CommissionReceiptModalProps {
  receipt: CommissionReceiptData | null;
  onClose: () => void;
}

export const CommissionReceiptModal: React.FC<CommissionReceiptModalProps> = ({
  receipt,
  onClose
}) => {
  if (!receipt) return null;

  const grossComm = Math.max(0, Math.round(Number(receipt.commissionAmountInr) || 0));
  const taxableValue = +(grossComm / 1.18).toFixed(2);
  const totalGst = +(grossComm - taxableValue).toFixed(2);
  const cgst = +(totalGst / 2).toFixed(2);
  const sgst = +(totalGst - cgst).toFixed(2);
  const receiptNo = `ZUG-CR-${(receipt.trackingCode || receipt.bookingId || '0000')
    .replace(/[^A-Z0-9]/gi, '')
    .slice(-6)
    .toUpperCase()}`;

  return (
    <div
      className="fixed inset-0 z-[9998] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white text-[#0B1120] rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-auto border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Action Bar */}
        <div className="no-print px-5 py-3.5 bg-[#0B1120] text-white flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#F97316]" />
            <span className="text-sm font-bold">Zuggi GST Commission Receipt</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Close commission receipt"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable GST Receipt Body */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
            <div>
              <div className="text-xl font-extrabold tracking-tight text-[#0B1120]">
                {ZUGGI_BUSINESS_INFO.tradeName.toUpperCase()}
              </div>
              <p className="text-xs text-slate-600 mt-1 space-y-0.5">
                <span className="block">{ZUGGI_BUSINESS_INFO.officeAddress}</span>
                <span className="block font-mono font-semibold text-[#0B1120]">
                  GSTIN: {ZUGGI_BUSINESS_INFO.gstin} · Udyam: {ZUGGI_BUSINESS_INFO.udyamNumber}
                </span>
                <span className="block">
                  Support: {ZUGGI_BUSINESS_INFO.phone} · {ZUGGI_BUSINESS_INFO.email}
                </span>
              </p>
            </div>
            <div className="sm:text-right space-y-1">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold uppercase">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>PAID · TAX RECEIPT</span>
              </span>
              <div className="font-mono tabular-nums text-sm font-extrabold text-[#0B1120]">
                Receipt #{receiptNo}
              </div>
              <div className="text-xs text-slate-500 font-mono">
                Verified: {formatIstDateTime(receipt.paidAt || receipt.tripDate)}
              </div>
            </div>
          </div>

          {/* Partner & Trip Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                Billed To (Fleet / Driver Partner)
              </span>
              <div className="text-sm font-extrabold text-[#0B1120]">{receipt.partnerName || 'Zuggi Partner'}</div>
              {receipt.partnerCode && (
                <div className="font-mono text-slate-700">
                  Partner ID: <strong>{receipt.partnerCode}</strong>
                </div>
              )}
              {receipt.partnerPhone && (
                <div className="font-mono text-slate-600">Mobile: {receipt.partnerPhone}</div>
              )}
              <div className="text-slate-500">Place of Supply: Assam (18)</div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <span className="text-[10px] font-bold uppercase text-slate-500 block">
                Consignment &amp; Settlement Reference
              </span>
              <div className="font-mono text-sm font-extrabold text-[#F97316]">{receipt.trackingCode}</div>
              <div className="text-sm font-bold text-[#0B1120]">{receipt.route}</div>
              <div className="font-mono text-slate-700">
                Total Trip Freight: <strong>₹{Math.round(receipt.totalFreightInr).toLocaleString('en-IN')}</strong>
              </div>
              <div className="font-mono text-emerald-700">
                Verified UTR: <strong>{receipt.commissionUtr || 'ADMIN_VERIFIED'}</strong>
              </div>
            </div>
          </div>

          {/* Tax & Commission Table */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-3 px-4">Service Description (SAC 996799)</th>
                  <th className="py-3 px-4 text-right">Amount (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-3 px-4 font-semibold text-[#0B1120]">
                    Zuggi Platform Facilitation &amp; Dispatch Commission (Taxable Value)
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0B1120]">
                    ₹{taxableValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 text-slate-600">CGST @ 9%</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                    ₹{cgst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
                <tr>
                  <td className="py-2.5 px-4 text-slate-600">SGST @ 9%</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700">
                    ₹{sgst.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
                <tr className="bg-emerald-50/80">
                  <td className="py-3.5 px-4 font-extrabold text-emerald-950">
                    Total Platform Commission Paid (Incl. 18% GST)
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-base font-extrabold text-emerald-800">
                    ₹{grossComm.toLocaleString('en-IN')}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Electronically verified by {ZUGGI_BUSINESS_INFO.tradeName} Finance Desk</span>
            </span>
            <span className="font-mono">{ZUGGI_BUSINESS_INFO.registeredEntityLine}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
