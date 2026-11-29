import React from 'react';
import { Printer, X, CheckCircle2, AlertTriangle, Clock } from 'lucide-react';
import type { CommissionInvoice } from '../../services/commissionClient';

interface CommissionInvoicePdfModalProps {
  invoice: CommissionInvoice | null;
  onClose: () => void;
}

export const CommissionInvoicePdfModal: React.FC<CommissionInvoicePdfModalProps> = ({
  invoice,
  onClose
}) => {
  if (!invoice) return null;

  const biz = invoice.business_snapshot || {};
  const invoiceDate = new Date(invoice.invoice_date).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
  const dueDate = new Date(invoice.due_date).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 print:p-0 print:bg-white print:static">
      <div className="bg-white text-slate-900 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto print:max-h-none print:shadow-none print:rounded-none">
        {/* Action Bar (hidden when printing) */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-200 bg-slate-50 print:hidden sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold text-slate-800">Commission Invoice</span>
            <span className="text-xs font-mono text-slate-500">{invoice.invoice_number}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70"
              aria-label="Close invoice"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Content */}
        <div className="p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                {invoice.gst_applicable ? 'Tax Invoice — Platform Commission' : 'Commercial Commission Invoice'}
              </p>
              <h1 className="text-2xl font-extrabold text-slate-900 mt-1">
                {biz.business_legal_name || 'Zuggi Freight Marketplace'}
              </h1>
              {biz.business_address && (
                <p className="text-xs text-slate-600 mt-1 max-w-md">{biz.business_address}</p>
              )}
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
                {biz.business_gstin ? (
                  <span>
                    <strong>GSTIN:</strong> {biz.business_gstin}
                  </span>
                ) : (
                  <span className="text-amber-700 font-medium">
                    GSTIN: Not Configured (Non-GST Commercial Invoice)
                  </span>
                )}
                {biz.business_pan && (
                  <span>
                    <strong>PAN:</strong> {biz.business_pan}
                  </span>
                )}
                <span>
                  <strong>SAC:</strong> {invoice.sac_code || '998599'}
                </span>
              </div>
            </div>

            <div className="sm:text-right space-y-1 text-xs">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-bold border border-slate-200 bg-slate-50">
                {invoice.status === 'Paid' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : invoice.status === 'Overdue' ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                ) : (
                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                )}
                <span>Status: {invoice.status}</span>
              </div>
              <p>
                <strong>Invoice No:</strong> <span className="font-mono">{invoice.invoice_number}</span>
              </p>
              <p>
                <strong>Booking ID:</strong> <span className="font-mono">{invoice.booking_id}</span>
              </p>
              <p>
                <strong>Invoice Date:</strong> {invoiceDate}
              </p>
              <p>
                <strong>Payment Due:</strong> {dueDate}
              </p>
            </div>
          </div>

          {/* Parties & Trip Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Billed To (Transporter / Fleet Partner)
              </p>
              <p className="text-sm font-bold text-slate-900">
                {invoice.transporter_name || 'Transporter'}
              </p>
              <p className="text-slate-600">Account ID: {invoice.transporter_id}</p>
              {invoice.transporter_phone && (
                <p className="text-slate-600">Phone: {invoice.transporter_phone}</p>
              )}
              {invoice.transporter_gstin && (
                <p className="text-slate-600">Transporter GSTIN: {invoice.transporter_gstin}</p>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Underlying Completed Freight Trip
              </p>
              <p className="font-semibold text-slate-800">
                {invoice.route_summary || `Freight Booking ${invoice.booking_id}`}
              </p>
              {invoice.customer_name && (
                <p className="text-slate-600">Shipper / Customer: {invoice.customer_name}</p>
              )}
              <p className="text-slate-600">
                Agreed Direct Freight: <strong>₹{invoice.freight_amount_inr.toLocaleString('en-IN')}</strong>
              </p>
              {invoice.pod_reference && (
                <p className="text-slate-600">
                  Verified POD Ref: <span className="font-mono">{invoice.pod_reference}</span>
                </p>
              )}
            </div>
          </div>

          {/* Line Item Breakdown */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700 font-bold">
                <tr>
                  <th className="text-left px-4 py-3">Description</th>
                  <th className="text-right px-4 py-3">Direct Freight Ref</th>
                  <th className="text-right px-4 py-3">Rate</th>
                  <th className="text-right px-4 py-3">Amount (INR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">
                      Zuggi Freight Marketplace Lead &amp; Facilitation Commission
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Booking {invoice.booking_id} • SAC {invoice.sac_code || '998599'} • Rate frozen on load acceptance
                    </p>
                  </td>
                  <td className="px-4 py-3 text-right font-mono">
                    ₹{invoice.freight_amount_inr.toLocaleString('en-IN')}
                  </td>
                  <td className="px-4 py-3 text-right">{invoice.commission_rate_pct}%</td>
                  <td className="px-4 py-3 text-right font-semibold">
                    ₹{invoice.commission_amount_inr.toLocaleString('en-IN')}
                  </td>
                </tr>

                {invoice.gst_applicable && invoice.gst_amount_inr > 0 && (
                  <>
                    <tr>
                      <td colSpan={3} className="px-4 py-2 text-right text-slate-600">
                        CGST ({invoice.gst_rate_pct / 2}%)
                      </td>
                      <td className="px-4 py-2 text-right">
                        ₹{invoice.cgst_inr.toLocaleString('en-IN')}
                      </td>
                    </tr>
                    <tr>
                      <td colSpan={3} className="px-4 py-2 text-right text-slate-600">
                        SGST ({invoice.gst_rate_pct / 2}%)
                      </td>
                      <td className="px-4 py-2 text-right">
                        ₹{invoice.sgst_inr.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
              <tfoot className="bg-slate-50 border-t border-slate-200">
                <tr>
                  <td colSpan={3} className="px-4 py-2.5 text-right font-bold text-slate-800">
                    Total Commission Payable
                  </td>
                  <td className="px-4 py-2.5 text-right font-extrabold text-sm text-slate-900">
                    ₹{invoice.total_payable_inr.toLocaleString('en-IN')}
                  </td>
                </tr>
                <tr>
                  <td colSpan={3} className="px-4 py-2 text-right text-emerald-700 font-semibold">
                    Verified Paid Amount
                  </td>
                  <td className="px-4 py-2 text-right text-emerald-700 font-semibold">
                    ₹{invoice.paid_amount_inr.toLocaleString('en-IN')}
                  </td>
                </tr>
                <tr>
                  <td colSpan={3} className="px-4 py-2.5 text-right font-bold text-slate-900">
                    Remaining Balance Due
                  </td>
                  <td className="px-4 py-2.5 text-right font-extrabold text-sm text-indigo-700">
                    ₹{invoice.remaining_balance_inr.toLocaleString('en-IN')}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Payment Settlement Details & Notices */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="rounded-xl border border-slate-200 p-4 space-y-1">
              <p className="font-bold text-slate-800">Payment Reference &amp; Settlement</p>
              {invoice.latest_payment_reference ? (
                <p className="text-slate-700">
                  Latest Payment Ref: <span className="font-mono font-semibold">{invoice.latest_payment_reference}</span>
                </p>
              ) : (
                <p className="text-slate-500">No verified payment recorded yet.</p>
              )}
              {invoice.paid_at && (
                <p className="text-emerald-700">
                  Paid On: {new Date(invoice.paid_at).toLocaleString('en-IN')}
                </p>
              )}
              {(biz.settlement_bank_name || biz.settlement_upi_id) && (
                <div className="pt-2 mt-2 border-t border-slate-100 space-y-0.5 text-slate-600">
                  {biz.settlement_bank_name && <p>Bank: {biz.settlement_bank_name}</p>}
                  {biz.settlement_bank_account && <p>A/C: {biz.settlement_bank_account}</p>}
                  {biz.settlement_bank_ifsc && <p>IFSC: {biz.settlement_bank_ifsc}</p>}
                  {biz.settlement_upi_id && <p>UPI ID: {biz.settlement_upi_id}</p>}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-slate-200 p-4 space-y-1.5 text-slate-600">
              <p className="font-bold text-slate-800">Marketplace Billing Notice</p>
              <p>
                Under Zuggi&apos;s commission model, freight charges are paid directly by the customer to the
                transporter/driver. This invoice covers only Zuggi&apos;s agreed platform commission.
              </p>
              {biz.tax_note && <p className="text-[11px] text-amber-800">{biz.tax_note}</p>}
              {invoice.cancellation_reason && (
                <p className="text-rose-700 font-semibold">
                  Cancelled: {invoice.cancellation_reason}
                </p>
              )}
              {invoice.dispute_reason && (
                <p className="text-amber-700 font-semibold">
                  Dispute Note: {invoice.dispute_reason}
                </p>
              )}
            </div>
          </div>

          <p className="text-[11px] text-center text-slate-400 pt-2 border-t border-slate-100">
            System-generated Zuggi Commission Invoice • Generated automatically upon POD verification &amp; delivery confirmation.
          </p>
        </div>
      </div>
    </div>
  );
};
