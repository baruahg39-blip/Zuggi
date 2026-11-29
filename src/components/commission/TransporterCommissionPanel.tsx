import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  FileText,
  IndianRupee,
  Loader2,
  MessageSquareWarning,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  X
} from 'lucide-react';
import {
  commissionClient,
  syncCommissionNotificationsToStore,
  type CommissionInvoice,
  type CommissionPaymentMethod,
  type TransporterCommissionDashboardResponse
} from '../../services/commissionClient';
import { CommissionInvoicePdfModal } from './CommissionInvoicePdfModal';
import { showToast } from '../shared/Toast';

interface TransporterCommissionPanelProps {
  transporterId?: string;
}

const STATUS_BADGE: Record<string, string> = {
  'Pending Verification': 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  Generated: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  'Payment Pending': 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  Overdue: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  'Under Dispute': 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800',
  Cancelled: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
};

export const TransporterCommissionPanel: React.FC<TransporterCommissionPanelProps> = ({
  transporterId
}) => {
  const [data, setData] = useState<TransporterCommissionDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfInvoice, setPdfInvoice] = useState<CommissionInvoice | null>(null);

  // Pay modal state
  const [payInvoice, setPayInvoice] = useState<CommissionInvoice | null>(null);
  const [payMethod, setPayMethod] = useState<CommissionPaymentMethod>('bank_transfer_neft_imps');
  const [payAmount, setPayAmount] = useState('');
  const [manualUtr, setManualUtr] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [verifyingPaymentId, setVerifyingPaymentId] = useState<string | null>(null);

  // Dispute modal state
  const [disputeInvoice, setDisputeInvoice] = useState<CommissionInvoice | null>(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await commissionClient.getTransporterDashboard(transporterId);
      setData(res);
      syncCommissionNotificationsToStore(res.notifications);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Zuggi Commission & Payments right now.');
    } finally {
      setLoading(false);
    }
  }, [transporterId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const openPayModal = (inv: CommissionInvoice) => {
    setPayInvoice(inv);
    setPayAmount(String(inv.remaining_balance_inr));
    setManualUtr('');
    setPayNotes('');
    setPayMethod(
      data?.summary.paymentDestination.gatewayConfigured ? 'payment_gateway' : 'bank_transfer_neft_imps'
    );
  };

  const handleInitiatePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInvoice) return;
    setPaySubmitting(true);
    try {
      const amountVal = Number(payAmount) || payInvoice.remaining_balance_inr;
      const res = await commissionClient.initiatePayment(payInvoice.id, {
        paymentMethod: payMethod,
        amountInr: amountVal,
        manualReferenceUtr:
          payMethod === 'bank_transfer_neft_imps' || (payMethod === 'upi' && manualUtr.trim())
            ? manualUtr.trim()
            : undefined,
        notes: payNotes.trim() || undefined
      });
      showToast(res.message || 'Commission payment recorded.', 'success');
      setPayInvoice(null);
      await loadDashboard();
    } catch (err: any) {
      showToast(err?.message || 'Could not initiate commission payment.', 'error');
    } finally {
      setPaySubmitting(false);
    }
  };

  const handleVerifyGatewayPayment = async (paymentId: string) => {
    setVerifyingPaymentId(paymentId);
    try {
      const res = await commissionClient.verifyGatewayPayment(paymentId);
      if (res.verified) {
        showToast('Gateway payment verified and applied to invoice.', 'success');
        await loadDashboard();
      } else {
        showToast(res.message || 'Gateway has not confirmed this payment as PAID yet.', 'info');
      }
    } catch (err: any) {
      showToast(err?.message || 'Payment not confirmed as paid by gateway yet.', 'error');
    } finally {
      setVerifyingPaymentId(null);
    }
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeInvoice) return;
    setDisputeSubmitting(true);
    try {
      await commissionClient.openDispute(disputeInvoice.id, disputeReason.trim());
      showToast('Commission dispute logged. Invoice is held pending admin review.', 'success');
      setDisputeInvoice(null);
      setDisputeReason('');
      await loadDashboard();
    } catch (err: any) {
      showToast(err?.message || 'Failed to submit dispute.', 'error');
    } finally {
      setDisputeSubmitting(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 flex flex-col items-center justify-center gap-2 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
        <p className="text-sm">Loading Zuggi Commission &amp; Payments...</p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-2xl p-6 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{error}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
        >
          Retry
        </button>
      </div>
    );
  }

  const summary = data!.summary;
  const invoices = data!.invoices || [];
  const payments = data!.payments || [];
  const ledger = data!.ledger || [];

  return (
    <div className="space-y-5">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <IndianRupee className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            Zuggi Commission &amp; Payments
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Direct Freight Model • Current applicable rate: <strong>{summary.applicableCommissionRatePct}%</strong> •
            Payment grace window: <strong>{summary.gracePeriodHours}h</strong> after POD &amp; delivery confirmation.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${
              summary.loadAccessStatus === 'Active'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800'
                : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
            }`}
          >
            {summary.loadAccessStatus === 'Active' ? (
              <ShieldCheck className="w-4 h-4" />
            ) : (
              <ShieldAlert className="w-4 h-4" />
            )}
            New Load Access: {summary.loadAccessStatus}
          </span>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            title="Refresh commission ledger"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Restriction Alert Banner (only shown if restricted) */}
      {summary.restriction?.is_restricted && (
        <div className="rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-4 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="text-xs text-rose-900 dark:text-rose-100 space-y-1">
            <p className="font-bold text-sm">
              New Load Discovery, Bidding &amp; Acceptance Temporarily Paused
            </p>
            <p>{summary.restriction.restriction_reason}</p>
            <p className="text-rose-700 dark:text-rose-300">
              <strong>Always available:</strong> Your active bookings, POD uploads, existing trip details,
              commission payments, invoice history, disputes, and support remain completely unrestricted.
              New load access restores automatically once overdue commission payment is verified.
            </p>
          </div>
        </div>
      )}

      {/* KPI Metrics Grid (All required summary figures) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Completed Bookings
          </p>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
            {summary.totalCompletedBookings}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Pending invoices: <strong>{summary.pendingInvoicesCount}</strong>
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Commission Generated
          </p>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
            ₹{summary.totalCommissionGeneratedInr.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-0.5 font-medium">
            Paid: ₹{summary.totalCommissionPaidInr.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">
            Outstanding Balance
          </p>
          <p className="text-2xl font-extrabold text-amber-800 dark:text-amber-200 mt-1">
            ₹{summary.outstandingCommissionInr.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.nextPaymentDueDate
              ? `Next due: ${new Date(summary.nextPaymentDueDate).toLocaleString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit'
                })}`
              : 'No pending due date'}
          </p>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-700 dark:text-rose-400">
            Overdue Commission
          </p>
          <p className="text-2xl font-extrabold text-rose-700 dark:text-rose-300 mt-1">
            ₹{summary.overdueCommissionInr.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {summary.overdueCommissionInr > 0
              ? 'Pay now to restore new loads'
              : 'All accounts in good standing'}
          </p>
        </div>
      </div>

      {/* Commission Invoices Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-indigo-600" />
              Commission Invoices ({invoices.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Generated automatically only after POD verification and customer delivery confirmation.
            </p>
          </div>
        </div>

        {invoices.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No commission invoices generated yet. Invoices appear here once a booked trip has both verified
            POD and customer delivery confirmation.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 uppercase text-[11px]">
                <tr>
                  <th className="text-left px-4 py-3">Invoice / Booking</th>
                  <th className="text-right px-4 py-3">Direct Freight</th>
                  <th className="text-right px-4 py-3">Commission</th>
                  <th className="text-right px-4 py-3">Balance Due</th>
                  <th className="text-left px-4 py-3">Due Date</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-right px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {invoices.map((inv) => {
                  const canPay =
                    inv.remaining_balance_inr > 0.01 &&
                    ['Generated', 'Payment Pending', 'Overdue'].includes(inv.status);
                  const canDispute = !['Paid', 'Cancelled', 'Under Dispute'].includes(inv.status);
                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <p className="font-bold font-mono text-slate-900 dark:text-white">
                          {inv.invoice_number}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Booking: <span className="font-mono">{inv.booking_id}</span>
                        </p>
                        {inv.route_summary && (
                          <p className="text-[11px] text-slate-500 truncate max-w-[200px]">
                            {inv.route_summary}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                        ₹{inv.freight_amount_inr.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <p className="font-semibold text-slate-900 dark:text-white">
                          ₹{inv.total_payable_inr.toLocaleString('en-IN')}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {inv.commission_rate_pct}%{inv.gst_applicable ? ` + ${inv.gst_rate_pct}% GST` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-indigo-700 dark:text-indigo-300">
                        ₹{inv.remaining_balance_inr.toLocaleString('en-IN')}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {new Date(inv.due_date).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                            STATUS_BADGE[inv.status] || STATUS_BADGE.Generated
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                          <button
                            type="button"
                            onClick={() => setPdfInvoice(inv)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold flex items-center gap-1"
                            title="Download PDF Invoice"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                          {canPay && (
                            <button
                              type="button"
                              onClick={() => openPayModal(inv)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold"
                            >
                              Pay Commission
                            </button>
                          )}
                          {canDispute && (
                            <button
                              type="button"
                              onClick={() => {
                                setDisputeInvoice(inv);
                                setDisputeReason('');
                              }}
                              className="px-2 py-1 rounded-lg border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold"
                              title="Raise dispute on this commission invoice"
                            >
                              Dispute
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Payment History & Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Commission Payment History ({payments.length})
            </h3>
          </div>
          {payments.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">No commission payments recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {payments.map((p) => (
                <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white">
                      ₹{p.amount_inr.toLocaleString('en-IN')} • {p.invoice_number}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {p.payment_method.replace(/_/g, ' ').toUpperCase()} • Ref:{' '}
                      <span className="font-mono">
                        {p.manual_reference_utr || p.gateway_payment_id || p.gateway_order_id || p.id.slice(0, 8)}
                      </span>
                    </p>
                    {p.failure_or_rejection_reason && (
                      <p className="text-[11px] text-rose-600 mt-0.5">{p.failure_or_rejection_reason}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                        p.status === 'verified'
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : p.status === 'pending_verification' || p.status === 'initiated'
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                      }`}
                    >
                      {p.status.replace(/_/g, ' ')}
                    </span>
                    {p.status === 'initiated' && p.gateway_order_id && (
                      <button
                        type="button"
                        disabled={verifyingPaymentId === p.id}
                        onClick={() => handleVerifyGatewayPayment(p.id)}
                        className="px-2 py-1 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-[11px] font-semibold hover:bg-slate-800 disabled:opacity-50"
                      >
                        {verifyingPaymentId === p.id ? 'Checking...' : 'Verify Status'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Commission Ledger ({ledger.length})
            </h3>
          </div>
          {ledger.length === 0 ? (
            <p className="p-6 text-xs text-slate-500 text-center">No ledger entries yet.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {ledger.map((entry) => (
                <div key={entry.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                      {entry.description}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {new Date(entry.created_at).toLocaleString('en-IN')}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    {entry.debit_inr > 0 ? (
                      <p className="font-bold text-rose-600">+₹{entry.debit_inr.toLocaleString('en-IN')}</p>
                    ) : (
                      <p className="font-bold text-emerald-600">-₹{entry.credit_inr.toLocaleString('en-IN')}</p>
                    )}
                    <p className="text-[10px] text-slate-500">
                      Bal: ₹{entry.running_outstanding_inr.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Pay Commission Modal */}
      {payInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleInitiatePayment}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pay Zuggi Commission
                </h3>
                <p className="text-xs text-slate-500 font-mono">{payInvoice.invoice_number}</p>
              </div>
              <button
                type="button"
                onClick={() => setPayInvoice(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-3 flex items-center justify-between">
                <span className="text-indigo-800 dark:text-indigo-200 font-semibold">
                  Remaining Balance Due
                </span>
                <span className="text-base font-extrabold text-indigo-900 dark:text-indigo-100">
                  ₹{payInvoice.remaining_balance_inr.toLocaleString('en-IN')}
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Select Payment Method
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'payment_gateway' as const, label: 'Gateway', icon: CreditCard },
                    { id: 'upi' as const, label: 'UPI', icon: Smartphone },
                    { id: 'bank_transfer_neft_imps' as const, label: 'NEFT / IMPS', icon: Building2 }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPayMethod(opt.id)}
                      className={`p-2.5 rounded-xl border text-center flex flex-col items-center gap-1 transition ${
                        payMethod === opt.id
                          ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-200 font-bold'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <opt.icon className="w-4 h-4" />
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {summary.allowPartialPayments && (
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                    Amount to Pay (INR)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={payInvoice.remaining_balance_inr}
                    step="0.01"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                    required
                  />
                </div>
              )}

              {(payMethod === 'bank_transfer_neft_imps' || payMethod === 'upi') && (
                <div className="space-y-3">
                  {(summary.paymentDestination.bankName || summary.paymentDestination.upiId) && (
                    <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 space-y-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                      <p className="font-bold text-slate-800 dark:text-white">Zuggi Settlement Account</p>
                      {summary.paymentDestination.bankName && (
                        <p>Bank: {summary.paymentDestination.bankName}</p>
                      )}
                      {summary.paymentDestination.accountNumber && (
                        <p>A/C: {summary.paymentDestination.accountNumber}</p>
                      )}
                      {summary.paymentDestination.ifsc && <p>IFSC: {summary.paymentDestination.ifsc}</p>}
                      {summary.paymentDestination.upiId && <p>UPI ID: {summary.paymentDestination.upiId}</p>}
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                      {payMethod === 'bank_transfer_neft_imps'
                        ? 'Bank UTR / NEFT / IMPS Reference Number *'
                        : 'UPI Transaction Reference / UTR (Optional for Gateway UPI, required for Manual UPI)'}
                    </label>
                    <input
                      type="text"
                      value={manualUtr}
                      onChange={(e) => setManualUtr(e.target.value)}
                      required={payMethod === 'bank_transfer_neft_imps'}
                      placeholder="e.g. UTR24112890817263"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="Account holder name or remarks"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-start gap-2 text-[11px] text-slate-500 bg-slate-50 dark:bg-slate-800/40 rounded-xl p-2.5">
                <Clock className="w-4 h-4 shrink-0 text-indigo-500 mt-0.5" />
                <span>
                  Manual bank/UPI UTR submissions stay <strong>Pending Verification</strong> until verified by
                  Zuggi Admin. Gateway payments update automatically upon verified gateway confirmation.
                </span>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPayInvoice(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={paySubmitting}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white flex items-center gap-1.5"
              >
                {paySubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {payMethod === 'bank_transfer_neft_imps' || (payMethod === 'upi' && manualUtr.trim())
                    ? 'Submit Reference for Verification'
                    : 'Initialize Gateway Payment'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dispute Modal */}
      {disputeInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleSubmitDispute}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <MessageSquareWarning className="w-4 h-4 text-amber-600" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Dispute Commission Invoice
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDisputeInvoice(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-slate-600 dark:text-slate-300">
                Invoice <span className="font-mono font-bold">{disputeInvoice.invoice_number}</span> (Booking{' '}
                <span className="font-mono">{disputeInvoice.booking_id}</span>) will be placed{' '}
                <strong>Under Dispute</strong> while Zuggi Admin reviews your explanation.
              </p>
              <textarea
                rows={4}
                required
                minLength={10}
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                placeholder="Explain the issue (e.g. booking cancelled, customer did not pay direct freight, POD discrepancy)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
              />
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisputeInvoice(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={disputeSubmitting || disputeReason.trim().length < 10}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white flex items-center gap-1.5"
              >
                {disputeSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Submit Dispute</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Invoice PDF Modal */}
      <CommissionInvoicePdfModal invoice={pdfInvoice} onClose={() => setPdfInvoice(null)} />
    </div>
  );
};
