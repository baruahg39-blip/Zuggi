import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  IndianRupee,
  Loader2,
  RefreshCw,
  Save,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  X
} from 'lucide-react';
import {
  commissionClient,
  type AdminCommissionOverviewResponse,
  type CommissionInvoice,
  type CommissionSettings
} from '../../services/commissionClient';
import { CommissionInvoicePdfModal } from './CommissionInvoicePdfModal';
import { showToast } from '../shared/Toast';

type AdminCommissionSubTab = 'invoices' | 'manual_payments' | 'restrictions' | 'settings' | 'audit';

export const AdminCommissionPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<AdminCommissionSubTab>('invoices');
  const [overview, setOverview] = useState<AdminCommissionOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [bookingFilter, setBookingFilter] = useState('');
  const [transporterFilter, setTransporterFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // PDF Preview
  const [pdfInvoice, setPdfInvoice] = useState<CommissionInvoice | null>(null);

  // Modals (Cancel / Resolve Dispute / Restore Access / Reject Manual Payment)
  const [cancelTarget, setCancelTarget] = useState<CommissionInvoice | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const [disputeTarget, setDisputeTarget] = useState<CommissionInvoice | null>(null);
  const [disputeResolution, setDisputeResolution] = useState<'uphold_payable' | 'cancel_invoice'>('uphold_payable');
  const [disputeNote, setDisputeNote] = useState('');

  const [restoreTargetId, setRestoreTargetId] = useState<string | null>(null);
  const [restoreReason, setRestoreReason] = useState('');
  const [restoreHours, setRestoreHours] = useState(48);

  const [rejectPaymentId, setRejectPaymentId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [busyAction, setBusyAction] = useState(false);

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<Partial<CommissionSettings>>({});
  const [categoryRatesText, setCategoryRatesText] = useState('');
  const [transporterOverridesText, setTransporterOverridesText] = useState('');

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await commissionClient.getAdminOverview({
        status: statusFilter,
        bookingId: bookingFilter.trim() || undefined,
        transporterId: transporterFilter.trim() || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined
      });
      setOverview(res);
      setSettingsForm(res.settings);
      setCategoryRatesText(JSON.stringify(res.settings.category_rates_json || {}, null, 2));
      setTransporterOverridesText(JSON.stringify(res.settings.transporter_overrides_json || {}, null, 2));
    } catch (err: any) {
      setError(err?.message || 'Failed to load commission management data.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, bookingFilter, transporterFilter, fromDate, toDate]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const handleExportCsv = async () => {
    try {
      await commissionClient.downloadAdminCsv({
        status: statusFilter,
        bookingId: bookingFilter.trim() || undefined,
        transporterId: transporterFilter.trim() || undefined,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined
      });
      showToast('Commission CSV report downloaded.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'CSV export failed.', 'error');
    }
  };

  const handleApproveManualPayment = async (paymentId: string) => {
    setBusyAction(true);
    try {
      await commissionClient.verifyManualPayment(paymentId, { approve: true });
      showToast('Manual payment verified! Invoice & transporter load access updated.', 'success');
      await fetchOverview();
    } catch (err: any) {
      showToast(err?.message || 'Failed to approve manual payment.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRejectManualPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectPaymentId) return;
    setBusyAction(true);
    try {
      await commissionClient.verifyManualPayment(rejectPaymentId, {
        approve: false,
        reason: rejectReason.trim()
      });
      showToast('Manual payment rejected with audit reason.', 'info');
      setRejectPaymentId(null);
      setRejectReason('');
      await fetchOverview();
    } catch (err: any) {
      showToast(err?.message || 'Failed to reject manual payment.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setBusyAction(true);
    try {
      await commissionClient.cancelInvoice(cancelTarget.id, cancelReason.trim());
      showToast(`Invoice ${cancelTarget.invoice_number} cancelled.`, 'success');
      setCancelTarget(null);
      setCancelReason('');
      await fetchOverview();
    } catch (err: any) {
      showToast(err?.message || 'Failed to cancel invoice.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleResolveDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!disputeTarget) return;
    setBusyAction(true);
    try {
      await commissionClient.resolveDispute(disputeTarget.id, {
        resolution: disputeResolution,
        note: disputeNote.trim()
      });
      showToast(`Dispute resolved for ${disputeTarget.invoice_number}.`, 'success');
      setDisputeTarget(null);
      setDisputeNote('');
      await fetchOverview();
    } catch (err: any) {
      showToast(err?.message || 'Failed to resolve dispute.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestoreAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoreTargetId) return;
    setBusyAction(true);
    try {
      await commissionClient.restoreTransporterAccess(restoreTargetId, {
        reason: restoreReason.trim(),
        durationHours: restoreHours
      });
      showToast('Transporter load access temporarily restored with audit log.', 'success');
      setRestoreTargetId(null);
      setRestoreReason('');
      await fetchOverview();
    } catch (err: any) {
      showToast(err?.message || 'Failed to restore access.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      let categoryRates: Record<string, number> = {};
      let transporterOverrides: Record<string, number> = {};
      try {
        categoryRates = categoryRatesText.trim() ? JSON.parse(categoryRatesText) : {};
      } catch {
        throw new Error('Category Rates must be valid JSON (e.g. {"14ft_truck": 4.5}).');
      }
      try {
        transporterOverrides = transporterOverridesText.trim() ? JSON.parse(transporterOverridesText) : {};
      } catch {
        throw new Error('Transporter Overrides must be valid JSON (e.g. {"user-id": 3.5}).');
      }

      await commissionClient.updateAdminSettings({
        ...settingsForm,
        category_rates_json: categoryRates,
        transporter_overrides_json: transporterOverrides
      });
      showToast('Commission settings saved (future bookings only; existing frozen rates unaffected).', 'success');
      await fetchOverview();
    } catch (err: any) {
      showToast(err?.message || 'Failed to save commission settings.', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  if (loading && !overview) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 flex flex-col items-center justify-center gap-2 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
        <p className="text-sm">Loading Transporter Commission Management...</p>
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 rounded-2xl p-6 text-center space-y-3">
        <AlertTriangle className="w-7 h-7 text-rose-500 mx-auto" />
        <p className="text-sm font-semibold text-slate-800 dark:text-white">{error}</p>
        <button
          type="button"
          onClick={fetchOverview}
          className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold"
        >
          Retry
        </button>
      </div>
    );
  }

  const totals = overview!.totals;
  const invoices = overview!.invoices || [];
  const payments = overview!.payments || [];
  const pendingManualPayments = payments.filter((p) => p.status === 'pending_verification');
  const restrictions = overview!.restrictions || [];
  const auditLogs = overview!.auditLogs || [];

  return (
    <div className="space-y-5">
      {/* Header & Top Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <IndianRupee className="w-5 h-5 text-indigo-600" />
            Transporter Commission Management
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Direct-freight marketplace commission invoicing, payment verification, load-access control &amp; audit trail.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={fetchOverview}
            disabled={loading}
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Admin KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5">
          <p className="text-[11px] font-semibold text-slate-500">Generated</p>
          <p className="text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
            ₹{totals.totalCommissionGeneratedInr.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">Collected</p>
          <p className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300 mt-0.5">
            ₹{totals.totalCommissionCollectedInr.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-900/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">Outstanding</p>
          <p className="text-lg font-extrabold text-amber-700 dark:text-amber-300 mt-0.5">
            ₹{totals.totalOutstandingCommissionInr.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-400">Overdue Invoices</p>
          <p className="text-lg font-extrabold text-rose-700 dark:text-rose-300 mt-0.5">
            {totals.overdueInvoicesCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-purple-200 dark:border-purple-900/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-semibold text-purple-700 dark:text-purple-400">Under Dispute</p>
          <p className="text-lg font-extrabold text-purple-700 dark:text-purple-300 mt-0.5">
            {totals.underDisputeCount}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-900/60 rounded-2xl p-3.5">
          <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">Manual UTR Pending</p>
          <p className="text-lg font-extrabold text-indigo-700 dark:text-indigo-300 mt-0.5">
            {totals.pendingManualPaymentsCount}
          </p>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'invoices' as const, label: `Invoices (${invoices.length})`, icon: FileText },
          {
            id: 'manual_payments' as const,
            label: `Manual Verification (${pendingManualPayments.length})`,
            icon: CheckCircle2
          },
          { id: 'restrictions' as const, label: `Load Access & Evasion (${restrictions.length})`, icon: ShieldAlert },
          { id: 'settings' as const, label: 'Rates, Grace & GST Settings', icon: Settings2 },
          { id: 'audit' as const, label: `Audit Logs (${auditLogs.length})`, icon: History }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition ${
              subTab === t.id
                ? 'bg-indigo-600 text-white border-indigo-600'
                : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: INVOICES */}
      {subTab === 'invoices' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden space-y-4 p-4">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            >
              <option value="ALL">All Statuses</option>
              <option value="Payment Pending">Payment Pending</option>
              <option value="Overdue">Overdue</option>
              <option value="Paid">Paid</option>
              <option value="Under Dispute">Under Dispute</option>
              <option value="Generated">Generated</option>
              <option value="Pending Verification">Pending Verification</option>
              <option value="Cancelled">Cancelled</option>
            </select>
            <input
              type="text"
              placeholder="Filter Booking or Invoice #"
              value={bookingFilter}
              onChange={(e) => setBookingFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            <input
              type="text"
              placeholder="Filter Transporter ID"
              value={transporterFilter}
              onChange={(e) => setTransporterFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 text-[11px] uppercase">
                <tr>
                  <th className="text-left px-3 py-2.5">Invoice / Booking</th>
                  <th className="text-left px-3 py-2.5">Transporter</th>
                  <th className="text-right px-3 py-2.5">Freight</th>
                  <th className="text-right px-3 py-2.5">Payable / Bal</th>
                  <th className="text-left px-3 py-2.5">Status</th>
                  <th className="text-right px-3 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {invoices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No commission invoices match the current filter.
                    </td>
                  </tr>
                ) : (
                  invoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="px-3 py-3">
                        <p className="font-mono font-bold text-slate-900 dark:text-white">
                          {inv.invoice_number}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">{inv.booking_id}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {inv.transporter_name || 'Transporter'}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono">{inv.transporter_id}</p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono">
                        ₹{inv.freight_amount_inr.toLocaleString('en-IN')}
                        <span className="block text-[10px] text-slate-500">
                          @{inv.commission_rate_pct}%
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right">
                        <p className="font-bold text-slate-900 dark:text-white">
                          ₹{inv.total_payable_inr.toLocaleString('en-IN')}
                        </p>
                        <p className="text-[11px] text-indigo-600 dark:text-indigo-400">
                          Bal: ₹{inv.remaining_balance_inr.toLocaleString('en-IN')}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <span className="px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 font-semibold">
                          {inv.status}
                        </span>
                        {inv.dispute_reason && (
                          <p className="text-[10px] text-purple-600 mt-1 max-w-[180px] truncate">
                            {inv.dispute_reason}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                          <button
                            type="button"
                            onClick={() => setPdfInvoice(inv)}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </button>
                          {inv.status === 'Under Dispute' && (
                            <button
                              type="button"
                              onClick={() => {
                                setDisputeTarget(inv);
                                setDisputeResolution('uphold_payable');
                                setDisputeNote('');
                              }}
                              className="px-2 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-semibold"
                            >
                              Resolve Dispute
                            </button>
                          )}
                          {!['Paid', 'Cancelled'].includes(inv.status) && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelTarget(inv);
                                setCancelReason('');
                              }}
                              className="px-2 py-1 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold flex items-center gap-1"
                            >
                              <Ban className="w-3 h-3" />
                              Cancel
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: MANUAL PAYMENT VERIFICATION */}
      {subTab === 'manual_payments' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Manual Bank Transfer / NEFT / IMPS / UPI Verification Queue
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Verify UTR against bank statements before approving. Approved payments atomically credit the
              invoice and restore transporter load access.
            </p>
          </div>
          {payments.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">No commission payments submitted yet.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {payments.map((p) => (
                <div
                  key={p.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">
                      ₹{p.amount_inr.toLocaleString('en-IN')} • {p.invoice_number} (Booking {p.booking_id})
                    </p>
                    <p className="text-slate-500 mt-0.5">
                      Transporter: <span className="font-mono">{p.transporter_id}</span> • Method:{' '}
                      <strong>{p.payment_method.replace(/_/g, ' ').toUpperCase()}</strong> • Ref/UTR:{' '}
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                        {p.manual_reference_utr || p.gateway_payment_id || p.gateway_order_id}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Submitted: {new Date(p.created_at).toLocaleString('en-IN')} • Status: <strong>{p.status}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {p.status === 'pending_verification' ? (
                      <>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleApproveManualPayment(p.id)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                        >
                          Approve &amp; Mark Paid
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            setRejectPaymentId(p.id);
                            setRejectReason('');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 hover:bg-rose-50 font-bold"
                        >
                          Reject
                        </button>
                      </>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-semibold">
                        {p.status}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: LOAD ACCESS & DUPLICATE EVASION MONITOR */}
      {subTab === 'restrictions' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Transporter Load-Access Status &amp; Duplicate-Account Evasion Monitor
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Restrictions apply ONLY to new load discovery, bidding, and acceptance. Manual restore requires
              a mandatory audit reason.
            </p>
          </div>
          {restrictions.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">No transporter commission accounts recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {restrictions.map((r) => (
                <div
                  key={r.transporter_id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-slate-900 dark:text-white">
                        {r.transporter_id}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold ${
                          r.is_restricted
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        }`}
                      >
                        {r.is_restricted ? <ShieldAlert className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
                        {r.is_restricted ? 'Restricted (New Loads)' : 'Active'}
                      </span>
                      {r.duplicate_evasion_flag && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold">
                          Duplicate-Account Identity Overlap Flag
                        </span>
                      )}
                      {r.manual_override_active && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold">
                          Admin Override Active
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">
                      Overdue Invoices: <strong>{r.overdue_invoice_count}</strong> • Overdue Amount:{' '}
                      <strong>₹{r.overdue_amount_inr.toLocaleString('en-IN')}</strong>
                    </p>
                    {r.restriction_reason && <p className="text-rose-600 text-[11px]">{r.restriction_reason}</p>}
                    {r.duplicate_evasion_details && (
                      <p className="text-amber-700 text-[11px]">{r.duplicate_evasion_details}</p>
                    )}
                    {r.manual_override_reason && (
                      <p className="text-indigo-600 text-[11px]">
                        Override note: {r.manual_override_reason} (until{' '}
                        {r.manual_override_expires_at
                          ? new Date(r.manual_override_expires_at).toLocaleString('en-IN')
                          : 'N/A'}
                        )
                      </p>
                    )}
                  </div>
                  {r.is_restricted && (
                    <button
                      type="button"
                      onClick={() => {
                        setRestoreTargetId(r.transporter_id);
                        setRestoreReason('');
                        setRestoreHours(48);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 shrink-0"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      Manually Restore Access
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: COMMISSION, GRACE PERIOD & GST SETTINGS */}
      {subTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5 text-xs"
        >
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Commission Rate, Grace Period &amp; Tax Configuration
            </h3>
            <p className="text-slate-500 mt-0.5">
              Changes apply strictly to future bookings. Existing bookings always retain their frozen rate.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block font-semibold mb-1">Default Commission Rate (%)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={50}
                value={settingsForm.default_commission_rate_pct ?? 5}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, default_commission_rate_pct: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Payment Grace Period (Hours)</label>
              <input
                type="number"
                min={1}
                max={720}
                value={settingsForm.grace_period_hours ?? 24}
                onChange={(e) =>
                  setSettingsForm({ ...settingsForm, grace_period_hours: Number(e.target.value) })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settingsForm.allow_partial_payments)}
                  onChange={(e) =>
                    setSettingsForm({ ...settingsForm, allow_partial_payments: e.target.checked })
                  }
                  className="h-4 w-4 rounded"
                />
                <span className="font-semibold">Allow Partial Commission Payments</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold mb-1">
                Vehicle Category Rate Overrides (JSON map)
              </label>
              <textarea
                rows={3}
                value={categoryRatesText}
                onChange={(e) => setCategoryRatesText(e.target.value)}
                placeholder='{"Mini Truck": 5, "32ft Container": 4}'
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">
                Per-Transporter Rate Overrides (JSON map)
              </label>
              <textarea
                rows={3}
                value={transporterOverridesText}
                onChange={(e) => setTransporterOverridesText(e.target.value)}
                placeholder='{"transporter-user-id": 3.5}'
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
              />
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-4">
            <h4 className="font-bold text-slate-900 dark:text-white">
              Verified Business Details, GST &amp; Commission Settlement Account
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(settingsForm.gst_enabled)}
                  onChange={(e) => setSettingsForm({ ...settingsForm, gst_enabled: e.target.checked })}
                  className="h-4 w-4 rounded"
                />
                <span className="font-semibold">Enable GST on Commission Invoices (requires 15-char GSTIN)</span>
              </label>
              <div>
                <label className="block font-semibold mb-1">GST Rate (%)</label>
                <input
                  type="number"
                  min={0}
                  max={28}
                  step="0.5"
                  value={settingsForm.gst_rate_pct ?? 18}
                  onChange={(e) => setSettingsForm({ ...settingsForm, gst_rate_pct: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">SAC Code</label>
                <input
                  type="text"
                  value={settingsForm.sac_code || '998599'}
                  onChange={(e) => setSettingsForm({ ...settingsForm, sac_code: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold mb-1">Legal Business Name</label>
                <input
                  type="text"
                  value={settingsForm.business_legal_name || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, business_legal_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Registered Business Address</label>
                <input
                  type="text"
                  value={settingsForm.business_address || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, business_address: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Verified GSTIN (15 characters — leave blank if unregistered)</label>
                <input
                  type="text"
                  maxLength={15}
                  value={settingsForm.business_gstin || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, business_gstin: e.target.value })}
                  placeholder="Enter verified 15-char GSTIN"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Business PAN (10 characters)</label>
                <input
                  type="text"
                  maxLength={10}
                  value={settingsForm.business_pan || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, business_pan: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Settlement Bank Name</label>
                <input
                  type="text"
                  value={settingsForm.settlement_bank_name || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, settlement_bank_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Settlement Bank Account Number</label>
                <input
                  type="text"
                  value={settingsForm.settlement_bank_account || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, settlement_bank_account: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Settlement Bank IFSC</label>
                <input
                  type="text"
                  value={settingsForm.settlement_bank_ifsc || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, settlement_bank_ifsc: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Commission Collection UPI ID</label>
                <input
                  type="text"
                  value={settingsForm.settlement_upi_id || ''}
                  onChange={(e) => setSettingsForm({ ...settingsForm, settlement_upi_id: e.target.value })}
                  placeholder="e.g. zuggi@icici"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busyAction}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold flex items-center gap-2"
            >
              {busyAction ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Commission Settings
            </button>
          </div>
        </form>
      )}

      {/* TAB 5: AUDIT LOGS */}
      {subTab === 'audit' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Immutable Commission Audit Log
            </h3>
          </div>
          {auditLogs.length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">No audit entries recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[500px] overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="px-5 py-3 text-xs flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">{log.summary}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Action: <span className="font-mono">{log.action}</span> • Actor:{' '}
                      <span className="font-mono">{log.actor_id}</span> ({log.actor_role})
                    </p>
                  </div>
                  <span className="text-[11px] text-slate-400 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal: Cancel Invoice */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleCancelInvoice}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-rose-700">Cancel Commission Invoice</h3>
              <button type="button" onClick={() => setCancelTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p>
                Cancel <span className="font-mono font-bold">{cancelTarget.invoice_number}</span>? This will
                post a ledger reversal and log your mandatory reason.
              </p>
              <textarea
                rows={3}
                required
                minLength={5}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Mandatory admin cancellation reason..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setCancelTarget(null)} className="px-3 py-1.5 text-xs">
                Close
              </button>
              <button
                type="submit"
                disabled={busyAction || cancelReason.trim().length < 5}
                className="px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold disabled:opacity-50"
              >
                Confirm Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Resolve Dispute */}
      {disputeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleResolveDispute}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">Resolve Dispute — {disputeTarget.invoice_number}</h3>
              <button type="button" onClick={() => setDisputeTarget(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              {disputeTarget.dispute_reason && (
                <p className="p-2.5 rounded-lg bg-purple-50 dark:bg-purple-950/40 text-purple-800 dark:text-purple-200">
                  <strong>Dispute Reason:</strong> {disputeTarget.dispute_reason}
                </p>
              )}
              <select
                value={disputeResolution}
                onChange={(e) => setDisputeResolution(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              >
                <option value="uphold_payable">Uphold Invoice Payable (Grants fresh grace period)</option>
                <option value="cancel_invoice">Cancel Invoice &amp; Reverse Charge</option>
              </select>
              <textarea
                rows={3}
                required
                minLength={5}
                value={disputeNote}
                onChange={(e) => setDisputeNote(e.target.value)}
                placeholder="Resolution audit note (min 5 chars)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setDisputeTarget(null)} className="px-3 py-1.5 text-xs">
                Close
              </button>
              <button
                type="submit"
                disabled={busyAction || disputeNote.trim().length < 5}
                className="px-4 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-bold disabled:opacity-50"
              >
                Apply Resolution
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Restore Transporter Access */}
      {restoreTargetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleRestoreAccess}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold">Manually Restore Load Access</h3>
              <button type="button" onClick={() => setRestoreTargetId(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p>
                Grant temporary new-load access override for <span className="font-mono font-bold">{restoreTargetId}</span>.
              </p>
              <div>
                <label className="block font-semibold mb-1">Override Duration (Hours)</label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={restoreHours}
                  onChange={(e) => setRestoreHours(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
              </div>
              <textarea
                rows={3}
                required
                minLength={5}
                value={restoreReason}
                onChange={(e) => setRestoreReason(e.target.value)}
                placeholder="Mandatory audit reason for temporary restore..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setRestoreTargetId(null)} className="px-3 py-1.5 text-xs">
                Close
              </button>
              <button
                type="submit"
                disabled={busyAction || restoreReason.trim().length < 5}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold disabled:opacity-50"
              >
                Restore Access
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Reject Manual Payment */}
      {rejectPaymentId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <form
            onSubmit={handleRejectManualPayment}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-bold text-rose-700">Reject Manual Transfer UTR</h3>
              <button type="button" onClick={() => setRejectPaymentId(null)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <textarea
                rows={3}
                required
                minLength={5}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason for rejecting manual payment reference (e.g. UTR not found in bank credit statement)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button type="button" onClick={() => setRejectPaymentId(null)} className="px-3 py-1.5 text-xs">
                Close
              </button>
              <button
                type="submit"
                disabled={busyAction || rejectReason.trim().length < 5}
                className="px-4 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}

      <CommissionInvoicePdfModal invoice={pdfInvoice} onClose={() => setPdfInvoice(null)} />
    </div>
  );
};
