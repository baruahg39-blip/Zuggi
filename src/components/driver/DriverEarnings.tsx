import React, { useState, useEffect } from 'react';
import { 
  IndianRupee, 
  ArrowLeft, 
  Download, 
  CheckCircle2, 
  Clock, 
  Building2, 
  ShieldCheck, 
  FileText,
  ExternalLink,
  FileSpreadsheet,
  History,
  Smartphone,
  Copy,
  Check,
  AlertCircle,
  Printer,
  QrCode
} from 'lucide-react';
import { Booking, BusinessPaymentSettings, Settlement, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { exportDriverEarningsToCsv } from '../../utils/csvExport';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import { formatIstDateTime } from '../../utils/dateTime';
import { ZUGGI_BUSINESS_INFO, ZUGGI_OFFICIAL_UPI_ID } from '../../constants/businessRegistration';
import { PayCommissionModal, type CommissionPayItem } from './PayCommissionModal';
import { CommissionReceiptModal, type CommissionReceiptData } from '../shared/CommissionReceiptModal';
import { BottomSheet } from '../shared/BottomSheet';

interface DriverEarningsProps {
  currentUser: User;
  onBack: () => void;
  onNavigateToHistory?: () => void;
}

export const DriverEarnings: React.FC<DriverEarningsProps> = ({
  currentUser,
  onBack,
  onNavigateToHistory
}) => {
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [driverBookings, setDriverBookings] = useState<Booking[]>([]);
  const [businessPayment, setBusinessPayment] = useState<BusinessPaymentSettings>(() =>
    logisticsStore.getBusinessPaymentSettings()
  );
  const [commissionUtrs, setCommissionUtrs] = useState<Record<string, string>>({});
  const [commissionFeedback, setCommissionFeedback] = useState<{ text: string; isError?: boolean } | null>(null);
  const [copiedUpi, setCopiedUpi] = useState<boolean>(false);
  const [liveUser, setLiveUser] = useState<User>(currentUser);
  const [editingBank, setEditingBank] = useState<boolean>(false);
  const [bankForm, setBankForm] = useState({
    accountHolderName: currentUser.bankDetails?.accountHolderName || currentUser.name || '',
    bankName: currentUser.bankDetails?.bankName || '',
    accountNumber: currentUser.bankDetails?.accountNumber || '',
    ifscCode: currentUser.bankDetails?.ifscCode || '',
    upiId: currentUser.bankDetails?.upiId || '',
    pan: currentUser.pan || ''
  });
  const [bankSavedMsg, setBankSavedMsg] = useState<string | null>(null);
  const [invoiceModalBooking, setInvoiceModalBooking] = useState<Booking | null>(null);
  const [payCommissionItems, setPayCommissionItems] = useState<CommissionPayItem[]>([]);
  const [commissionReceipt, setCommissionReceipt] = useState<CommissionReceiptData | null>(null);
  const partnerCode = resolveDisplayPartnerId(liveUser);

  const handleSaveBankDetails = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = logisticsStore.updateUserBankDetails(currentUser.id, bankForm, bankForm.pan);
    if (updated) {
      setLiveUser(updated);
      setEditingBank(false);
      setBankSavedMsg('Bank & UPI payout details saved and synced!');
      setTimeout(() => setBankSavedMsg(null), 4000);
    }
  };

  useEffect(() => {
    const update = () => {
      const freshUser = logisticsStore.getUserById(currentUser.id) || logisticsStore.getCurrentUser() || currentUser;
      setLiveUser(freshUser);
      const myBookings = logisticsStore
        .getBookings()
        .filter((b) => b.driverId === currentUser.id || b.transporterId === currentUser.id);
      const myBookingIds = new Set(myBookings.map((b) => b.id));
      const allSettlements = logisticsStore.getSettlements();
      const mySettlements = allSettlements.filter(
        (s) => s.driverId === currentUser.id || myBookingIds.has(s.bookingId)
      );
      setDriverBookings(myBookings);
      setSettlements(mySettlements);
      setBusinessPayment(logisticsStore.getBusinessPaymentSettings());
    };
    update();
    const unsub = logisticsStore.subscribe(update);
    return unsub;
  }, [currentUser.id]);

  const totalDisbursed = settlements.reduce((acc, s) => acc + s.netDisbursed, 0);
  const totalGross = settlements.reduce((acc, s) => acc + s.grossFreight, 0);
  const totalCommission = settlements.reduce((acc, s) => acc + s.commission, 0);
  const totalNetFleetEarnings = Math.round(totalGross * 0.95);

  const cashCommissionBookings = driverBookings.filter((b) => {
    const isCompleted = b.status === 'completed' || b.status === 'delivered' || b.podVerified === true;
    const isPaid =
      b.commissionStatus === 'PAID' || b.partnerCommissionSettled === true || b.driverCommissionStatus === 'paid';
    return isCompleted && !isPaid;
  });
  const totalCashCommissionDue = cashCommissionBookings.reduce(
    (sum, b) =>
      sum +
      Number(
        b.commissionAmountInr ??
          b.partnerCommissionAmount ??
          b.platformCommissionInr ??
          b.driverCommissionDueInr ??
          Math.round((Number(b.totalAgreedAmountInr) || 0) * 0.05)
      ),
    0
  );

  const handleSubmitCommissionUtr = (bookingId: string) => {
    const utr = (commissionUtrs[bookingId] || '').trim();
    const res = logisticsStore.submitDriverCommissionPayment(bookingId, currentUser.id, utr);
    setCommissionFeedback({ text: res.message, isError: !res.success });
    if (res.success) {
      setCommissionUtrs((prev) => ({ ...prev, [bookingId]: '' }));
    }
    setTimeout(() => setCommissionFeedback(null), 5000);
  };

  const handleCopyZuggiUpi = () => {
    if (!businessPayment.upiId) return;
    navigator.clipboard?.writeText(businessPayment.upiId).catch(() => {});
    setCopiedUpi(true);
    setTimeout(() => setCopiedUpi(false), 1800);
  };

  const handleExportCsv = () => {
    const bookings = logisticsStore.getBookings();
    exportDriverEarningsToCsv(settlements, bookings);
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <IndianRupee className="w-5 h-5 text-[#F97316]" />
            <h1 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight">
              Earnings, Commission &amp; Invoices
            </h1>
          </div>
          <p className="text-xs text-[#64748B] mt-0.5">
            Partner ID <span className="font-mono font-bold text-[#0F172A] tabular-nums">{partnerCode}</span> · Trip payouts, commission ledger &amp; printable invoices
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[44px] flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
            title="Export settlements, Section 194C TDS deductions, and UTR codes into CSV format"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 active:scale-[0.98] text-[#0F172A] text-xs font-bold border border-slate-200 transition-all cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#F97316]" />
            <span>Print Statement</span>
          </button>
        </div>
      </div>

      {/* PRIMARY PARTNER FINANCIAL SUMMARY CARDS */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1.5">
          <span className="text-xs font-semibold text-[#64748B] block">Total Income Earned on Zuggi</span>
          <span className="text-2xl sm:text-3xl font-extrabold text-[#0F172A] tabular-nums block">
            ₹{totalNetFleetEarnings.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-[#64748B] block tabular-nums">
            Gross Freight: ₹{totalGross.toLocaleString('en-IN')} · {driverBookings.length} trip(s)
          </span>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1.5">
          <span className="text-xs font-semibold text-[#64748B] block">Net Payout Received</span>
          <span className="text-2xl sm:text-3xl font-extrabold text-emerald-700 tabular-nums block">
            ₹{totalDisbursed.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-[#64748B] block">
            Direct Bank / UPI &amp; Settled Payouts
          </span>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-amber-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-2">
          <div>
            <span className="text-xs font-semibold text-amber-800 block">Pending Commission Due</span>
            <span className="text-2xl sm:text-3xl font-extrabold text-[#F97316] tabular-nums block">
              ₹{totalCashCommissionDue.toLocaleString('en-IN')}
            </span>
          </div>
          {totalCashCommissionDue > 0 ? (
            <button
              type="button"
              onClick={() => {
                setPayCommissionItems(
                  cashCommissionBookings.map((b) => {
                    const tripLoad = logisticsStore.getLoadById(b.loadId);
                    const gross = Number(b.totalAgreedAmountInr || 0);
                    const comm = Number(
                      b.commissionAmountInr ??
                        b.partnerCommissionAmount ??
                        b.platformCommissionInr ??
                        b.driverCommissionDueInr ??
                        Math.round(gross * 0.05)
                    );
                    return {
                      bookingId: b.id,
                      loadId: b.loadId,
                      trackingCode: tripLoad?.trackingCode || `ZUG-LD-${b.id.slice(-4).toUpperCase()}`,
                      route: `${b.pickup.city} → ${b.delivery.city}`,
                      totalFreightInr: gross,
                      commissionAmountInr: comm
                    };
                  })
                );
              }}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer tabular-nums"
            >
              <QrCode className="w-3.5 h-3.5" />
              <span>Pay Commission via UPI (₹{totalCashCommissionDue.toLocaleString('en-IN')})</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-[11px] font-bold text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>All platform commissions settled</span>
            </span>
          )}
        </div>
      </div>

      {/* TRIP-WISE LEDGER WITH VIEW / DOWNLOAD COMMERCIAL FREIGHT & COMMISSION INVOICE */}
      <section className="rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[#0F172A] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#F97316]" />
              <span>Trip-Wise Freight &amp; Commission Ledger</span>
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Gross freight, Zuggi platform commission (5%), net earning, and printable commercial invoice per trip.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums font-bold text-[#64748B] px-2.5 py-1 rounded-full bg-slate-100">
            {driverBookings.length} Trip(s)
          </span>
        </div>

        {driverBookings.length === 0 ? (
          <div className="p-8 text-center space-y-1.5">
            <FileText className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-bold text-[#0F172A]">No trip invoices yet</p>
            <p className="text-xs text-[#64748B] max-w-sm mx-auto">
              Once you accept and complete loads on Zuggi, each trip&apos;s freight breakdown and printable commercial invoice will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {driverBookings.map((b) => {
              const tripLoad = logisticsStore.getLoadById(b.loadId);
              const tripCode = tripLoad?.trackingCode || `ZUG-LD-${b.id.replace(/\D/g, '').slice(-4) || b.id.slice(-4).toUpperCase()}`;
              const gross = Number(b.totalAgreedAmountInr) || 0;
              const comm =
                Number(b.partnerCommissionAmount ?? b.platformCommissionInr ?? b.driverCommissionDueInr) ||
                Math.round(gross * 0.05);
              const netEarn = Number(b.netDriverPayableInr) || Math.max(0, gross - comm);
              const commPct = gross > 0 ? Math.round((comm / gross) * 100) : 5;

              return (
                <div
                  key={b.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono tabular-nums text-xs font-extrabold text-[#F97316]">
                        {tripCode}
                      </span>
                      <span className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                        {b.pickup.city} → {b.delivery.city}
                      </span>
                      <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-slate-100 text-[#64748B]">
                        {b.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B] font-mono tabular-nums">
                      <span>Gross: <strong className="text-[#0F172A]">₹{gross.toLocaleString('en-IN')}</strong></span>
                      <span>Commission ({commPct}%): <strong className="text-amber-700">-₹{comm.toLocaleString('en-IN')}</strong></span>
                      <span>Net Earning: <strong className="text-emerald-700">₹{netEarn.toLocaleString('en-IN')}</strong></span>
                    </div>
                    <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                      {formatIstDateTime(b.completedAt || b.createdAt)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(() => {
                      const isDone = b.status === 'completed' || b.status === 'delivered' || b.podVerified === true;
                      const isPaid =
                        b.commissionStatus === 'PAID' ||
                        b.partnerCommissionSettled === true ||
                        b.driverCommissionStatus === 'paid';
                      const isVerifying =
                        !isPaid &&
                        (b.commissionStatus === 'VERIFICATION_PENDING' || b.driverCommissionStatus === 'verifying_utr');
                      if (isPaid) {
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setCommissionReceipt({
                                bookingId: b.id,
                                loadId: b.loadId,
                                trackingCode: tripCode,
                                route: `${b.pickup.city} → ${b.delivery.city}`,
                                tripDate: b.completedAt || b.createdAt,
                                paidAt: b.commissionPaidAt || b.commissionSettledAt,
                                partnerName: liveUser.name || 'Zuggi Partner',
                                partnerPhone: liveUser.phone,
                                partnerCode,
                                totalFreightInr: gross,
                                commissionAmountInr: comm,
                                commissionUtr: b.commissionUtr || b.driverCommissionUtr
                              })
                            }
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap active:scale-[0.98]"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>GST Receipt</span>
                          </button>
                        );
                      }
                      if (isDone && !isVerifying) {
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setPayCommissionItems([
                                {
                                  bookingId: b.id,
                                  loadId: b.loadId,
                                  trackingCode: tripCode,
                                  route: `${b.pickup.city} → ${b.delivery.city}`,
                                  totalFreightInr: gross,
                                  commissionAmountInr: comm,
                                  existingUtr: b.commissionUtr || b.driverCommissionUtr,
                                  existingReceiptUrl: b.commissionReceiptUrl,
                                  rejectionReason: b.commissionRejectionReason || b.driverCommissionRejectionNote
                                }
                              ])
                            }
                            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap active:scale-[0.98]"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>Pay Commission</span>
                          </button>
                        );
                      }
                      if (isVerifying) {
                        return (
                          <span className="min-h-[36px] inline-flex items-center px-3 py-1.5 rounded-full bg-amber-50 text-amber-800 text-xs font-bold whitespace-nowrap">
                            Verifying Proof
                          </span>
                        );
                      }
                      return null;
                    })()}
                    <button
                      type="button"
                      onClick={() => setInvoiceModalBooking(b)}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap active:scale-[0.98]"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#F97316]" />
                      <span>View / Download Invoice</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Financial Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
          <span className="text-[#64748B] text-xs font-semibold block">Total Trip Freight</span>
          <span className="text-2xl font-extrabold tracking-tight text-emerald-700 font-mono tabular-nums">
            ₹{totalGross.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-[#64748B] block">Direct shipper freight across completed trips</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
          <span className="text-[#64748B] text-xs font-semibold block">Zuggi Platform Commission</span>
          <span className="text-2xl font-extrabold tracking-tight text-[#F97316] font-mono tabular-nums">
            ₹{totalCommission.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-[#64748B] block">Platform facilitation commission total</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
          <span className="text-[#64748B] text-xs font-semibold block">Pending Commission Due</span>
          <span className={`text-2xl font-extrabold tracking-tight font-mono tabular-nums ${totalCashCommissionDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
            ₹{totalCashCommissionDue.toLocaleString('en-IN')}
          </span>
          <span className="text-[11px] text-[#64748B] block tabular-nums">
            {totalCashCommissionDue > 0
              ? `${cashCommissionBookings.length} trip(s) pending UPI settlement`
              : 'All Zuggi platform commission settled'}
          </span>
        </div>
      </div>

      {/* ZUGGI 5% CASH-TRIP COMMISSION SETTLEMENT PANEL */}
      {cashCommissionBookings.length > 0 && (
        <div
          id="partner-commission-settle-panel"
          className="p-5 rounded-2xl bg-white border border-amber-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-extrabold tracking-tight text-[#0F172A] flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-[#F97316]" />
                <span>Zuggi 5% Commission Due (Cash / Direct Trips)</span>
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Since the customer paid you directly in cash/UPI, remit Zuggi&apos;s 5% fee via UPI/Bank below or ask Admin to adjust it from your next online trip payout.
              </p>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold text-[#64748B] uppercase block">Total Due</span>
              <span className="text-xl font-black text-[#F97316] font-mono tabular-nums">
                ₹{totalCashCommissionDue.toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {commissionFeedback && (
            <div
              className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                commissionFeedback.isError
                  ? 'bg-rose-50 text-rose-700'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {commissionFeedback.isError ? (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              )}
              <span>{commissionFeedback.text}</span>
            </div>
          )}

          {(businessPayment.upiId || ZUGGI_OFFICIAL_UPI_ID) && (
            <div className="p-3.5 rounded-xl bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <span className="text-[10px] font-bold text-[#64748B] uppercase block">Pay Commission to Zuggi</span>
                <span className="font-mono font-bold text-emerald-700">
                  {businessPayment.upiId && businessPayment.upiId !== 'zuggi.logistics@hdfcbank'
                    ? businessPayment.upiId
                    : ZUGGI_OFFICIAL_UPI_ID}
                </span>
                {businessPayment.accountNumber && businessPayment.ifscCode && (
                  <span className="block text-[11px] text-[#64748B] font-mono tabular-nums mt-0.5">
                    Bank: {businessPayment.bankName || 'Account'} · A/C {businessPayment.accountNumber} · IFSC {businessPayment.ifscCode}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleCopyZuggiUpi}
                className="min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[#0F172A] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition active:scale-[0.98]"
              >
                {copiedUpi ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-[#64748B]" />}
                <span>{copiedUpi ? 'Copied UPI' : 'Copy UPI ID'}</span>
              </button>
            </div>
          )}

          <div className="space-y-3">
            {cashCommissionBookings.map((b) => {
              const dueAmt = Number(b.driverCommissionDueInr) || 0;
              const isVerifying = b.driverCommissionStatus === 'verifying_utr';
              const payLink = businessPayment.upiId
                ? `upi://pay?pa=${encodeURIComponent(businessPayment.upiId)}&pn=${encodeURIComponent(
                    businessPayment.businessName || 'Zuggi Freight Logistics'
                  )}&am=${dueAmt}&cu=INR&tn=${encodeURIComponent(`Zuggi 5% Commission ${b.id}`)}`
                : '';

              return (
                <div key={b.id} className="p-4 rounded-xl bg-slate-50 space-y-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="font-mono tabular-nums font-bold text-[#0F172A]">#{b.id}</span>
                      <span className="text-[#0F172A] font-semibold ml-2">
                        {b.pickup.city} → {b.delivery.city}
                      </span>
                      <span className="block text-[11px] text-[#64748B] tabular-nums mt-0.5">
                        Agreed Fare: ₹{(Number(b.totalAgreedAmountInr) || 0).toLocaleString('en-IN')} · 5% Fee Due: ₹{dueAmt.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono tabular-nums text-base font-black text-[#F97316]">
                        ₹{dueAmt.toLocaleString('en-IN')}
                      </span>
                      {payLink && !isVerifying && (
                        <a
                          href={payLink}
                          className="min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition active:scale-[0.98]"
                        >
                          <Smartphone className="w-3.5 h-3.5" />
                          <span>Pay via UPI</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {b.driverCommissionRejectionNote && !isVerifying && (
                    <div className="p-2.5 rounded-xl bg-rose-50 text-[11px] text-rose-700">
                      <strong>Previous UTR rejected:</strong> {b.driverCommissionRejectionNote}
                    </div>
                  )}

                  {isVerifying ? (
                    <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs flex items-center gap-2">
                      <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        UTR <strong className="font-mono text-[#0F172A]">{b.driverCommissionUtr}</strong> submitted — waiting for Zuggi Admin bank verification.
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={commissionUtrs[b.id] || ''}
                        onChange={(e) =>
                          setCommissionUtrs((prev) => ({
                            ...prev,
                            [b.id]: e.target.value.toUpperCase()
                          }))
                        }
                        placeholder="Enter 12-digit UPI / Bank UTR after paying Zuggi"
                        className="flex-1 min-w-[200px] h-12 px-4 rounded-xl bg-white border border-slate-200 focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] placeholder-slate-400 font-mono uppercase transition"
                      />
                      <button
                        type="button"
                        onClick={() => handleSubmitCommissionUtr(b.id)}
                        className="min-h-[48px] px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold cursor-pointer transition"
                      >
                        Submit Commission UTR
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Real Driver Bank / UPI Payout Account */}
      <div className="p-5 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-orange-50 flex items-center justify-center text-[#F97316] font-bold shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-extrabold tracking-tight text-[#0F172A]">
                  Your Bank &amp; UPI Payout Account
                </span>
                {liveUser.bankDetails?.upiId || liveUser.bankDetails?.accountNumber ? (
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                    Payout Details Saved
                  </span>
                ) : (
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold">
                    Action Needed — Add Bank / UPI
                  </span>
                )}
              </div>
              {liveUser.bankDetails?.upiId || liveUser.bankDetails?.accountNumber ? (
                <p className="text-xs text-[#64748B] mt-0.5 break-words">
                  Account Holder: <span className="text-[#0F172A] font-semibold">{liveUser.bankDetails.accountHolderName || liveUser.name}</span>
                  {liveUser.bankDetails.bankName ? <> • Bank: <span className="text-[#0F172A]">{liveUser.bankDetails.bankName}</span></> : null}
                  {liveUser.bankDetails.ifscCode ? <> • IFSC: <span className="font-mono text-[#0F172A]">{liveUser.bankDetails.ifscCode}</span></> : null}
                  {liveUser.bankDetails.accountNumber ? <> • A/C: <span className="font-mono tabular-nums text-[#0F172A]">••••{liveUser.bankDetails.accountNumber.slice(-4)}</span></> : null}
                  {liveUser.bankDetails.upiId ? <> • UPI: <span className="font-mono text-[#F97316] font-semibold">{liveUser.bankDetails.upiId}</span></> : null}
                </p>
              ) : (
                <p className="text-xs text-[#64748B] mt-0.5">
                  Add your real UPI ID or Bank Account &amp; IFSC so Zuggi can credit your trip earnings directly.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setEditingBank((v) => !v)}
            className="min-h-[44px] px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold transition cursor-pointer shrink-0"
          >
            {editingBank ? 'Cancel' : liveUser.bankDetails?.upiId || liveUser.bankDetails?.accountNumber ? 'Edit Bank / UPI' : '+ Add Bank / UPI'}
          </button>
        </div>

        {bankSavedMsg && (
          <div className="p-3 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{bankSavedMsg}</span>
          </div>
        )}

        {editingBank && (
          <form onSubmit={handleSaveBankDetails} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-4 border-t border-slate-100">
            <div>
              <label className="text-xs font-semibold text-[#64748B] block mb-1.5">Account Holder Name</label>
              <input
                type="text"
                value={bankForm.accountHolderName}
                onChange={(e) => setBankForm({ ...bankForm, accountHolderName: e.target.value })}
                placeholder="Full name as per bank"
                className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] transition"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#64748B] block mb-1.5">UPI ID (GPay / PhonePe / Paytm)</label>
              <input
                type="text"
                value={bankForm.upiId}
                onChange={(e) => setBankForm({ ...bankForm, upiId: e.target.value })}
                placeholder="e.g. yourname@okaxis"
                className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-mono transition"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#64748B] block mb-1.5">Bank Name</label>
              <input
                type="text"
                value={bankForm.bankName}
                onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                placeholder="e.g. State Bank of India"
                className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] transition"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#64748B] block mb-1.5">Account Number</label>
              <input
                type="text"
                value={bankForm.accountNumber}
                onChange={(e) => setBankForm({ ...bankForm, accountNumber: e.target.value })}
                placeholder="Bank account number"
                className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-mono tabular-nums transition"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#64748B] block mb-1.5">IFSC Code</label>
              <input
                type="text"
                value={bankForm.ifscCode}
                onChange={(e) => setBankForm({ ...bankForm, ifscCode: e.target.value.toUpperCase() })}
                placeholder="e.g. SBIN0000078"
                className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-mono uppercase transition"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-[#64748B] block mb-1.5">PAN Number (for 1% TDS)</label>
              <input
                type="text"
                value={bankForm.pan}
                onChange={(e) => setBankForm({ ...bankForm, pan: e.target.value.toUpperCase() })}
                placeholder="e.g. ABCDE1234F"
                className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-mono uppercase transition"
              />
            </div>
            <div className="sm:col-span-2 lg:col-span-3 flex justify-end pt-1">
              <button
                type="submit"
                className="h-12 px-6 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold cursor-pointer transition-all"
              >
                Save Payout Account Details
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Settlement Records Table */}
      <div className="rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold tracking-tight text-[#0F172A] uppercase">
            Settlement &amp; Payout History
          </h3>
          <div className="flex items-center gap-3">
            {settlements.length > 0 && (
              <button
                onClick={handleExportCsv}
                className="min-h-[44px] px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex items-center gap-1.5 text-xs font-bold transition cursor-pointer"
                title="Export all settlement payout records into CSV"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
            <span className="text-xs text-[#64748B] font-mono tabular-nums px-2.5 py-1 rounded-full bg-slate-100 font-semibold">
              {settlements.length} Payouts
            </span>
          </div>
        </div>

        {settlements.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Clock className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm text-[#0F172A] font-bold">No settlements or payouts yet</p>
            <p className="text-xs text-[#64748B] max-w-sm mx-auto">
              Trips completed with consignee 4-digit delivery OTP are automatically settled here with 1% TDS Section 194C calculation.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-[#0F172A]">
              <thead className="bg-slate-50 border-b border-slate-100 text-[11px] uppercase text-[#64748B]">
                <tr>
                  <th className="p-3.5 font-bold">Reference ID</th>
                  <th className="p-3.5 font-bold">Date &amp; Time</th>
                  <th className="p-3.5 font-bold">Gross Freight</th>
                  <th className="p-3.5 font-bold">Fee (5%)</th>
                  <th className="p-3.5 font-bold">TDS (1%)</th>
                  <th className="p-3.5 font-bold">Net Disbursed</th>
                  <th className="p-3.5 font-bold">Bank UTR Ref</th>
                  <th className="p-3.5 font-bold text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {settlements.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70 transition">
                    <td className="p-3.5 font-mono tabular-nums text-[#F97316] font-bold">{s.settlementRef}</td>
                    <td className="p-3.5 text-[#64748B] tabular-nums">
                      {s.settledAt ? new Date(s.settledAt).toLocaleDateString('en-IN', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}
                    </td>
                    <td className="p-3.5 font-mono tabular-nums font-semibold">₹{(s.grossFreight ?? 0).toLocaleString('en-IN')}</td>
                    <td className="p-3.5 font-mono tabular-nums text-[#64748B]">-₹{(s.commission ?? 0).toLocaleString('en-IN')}</td>
                    <td className="p-3.5 font-mono tabular-nums text-[#64748B]">-₹{(s.tdsDeduction ?? 0).toLocaleString('en-IN')}</td>
                    <td className="p-3.5 font-mono tabular-nums font-extrabold text-emerald-700">
                      ₹{(s.netDisbursed ?? 0).toLocaleString('en-IN')}
                    </td>
                    <td className="p-3.5 font-mono tabular-nums text-[11px] text-[#64748B]">{s.utrNumber || 'CMS_PENDING'}</td>
                    <td className="p-3.5 text-right">
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold uppercase">
                        {s.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* PRINTABLE / PDF-READY COMMERCIAL FREIGHT & COMMISSION INVOICE MODAL */}
      {invoiceModalBooking && (() => {
        const invLoad = logisticsStore.getLoadById(invoiceModalBooking.loadId);
        const invVehicle = logisticsStore.getVehicleById(invoiceModalBooking.vehicleId);
        const invTripCode =
          invLoad?.trackingCode ||
          `ZUG-LD-${invoiceModalBooking.id.replace(/\D/g, '').slice(-4) || invoiceModalBooking.id.slice(-4).toUpperCase()}`;
        const invGross = Number(invoiceModalBooking.totalAgreedAmountInr) || 0;
        const invComm =
          Number(
            invoiceModalBooking.partnerCommissionAmount ??
              invoiceModalBooking.platformCommissionInr ??
              invoiceModalBooking.driverCommissionDueInr
          ) || Math.round(invGross * 0.05);
        const invCommPct = invGross > 0 ? Math.round((invComm / invGross) * 100) : 5;
        const invNet = Number(invoiceModalBooking.netDriverPayableInr) || Math.max(0, invGross - invComm);
        const invNumber = `ZUG-INV-${invTripCode.replace(/[^A-Z0-9]/g, '').slice(-6)}`;

        return (
          <BottomSheet
            isOpen={true}
            onClose={() => setInvoiceModalBooking(null)}
            title="Commercial Freight & Commission Invoice"
            subtitle={`Invoice #${invNumber} • ${invTripCode}`}
            icon={<FileText className="w-5 h-5" />}
            maxWidthClass="sm:max-w-2xl"
            footer={
              <div className="no-print flex flex-col sm:flex-row gap-2.5 w-full">
                <button
                  type="button"
                  onClick={() => setInvoiceModalBooking(null)}
                  className="sm:w-1/3 h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-sm font-bold transition cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="sm:w-2/3 h-13 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print / Save PDF</span>
                </button>
              </div>
            }
          >
            {/* Printable Invoice Body */}
            <div className="space-y-6 text-[#0F172A]">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100">
                <div>
                  <div className="text-xl font-extrabold tracking-tight text-[#0F172A]">
                    {ZUGGI_BUSINESS_INFO.tradeName.toUpperCase()}
                  </div>
                  <p className="text-xs text-[#64748B] mt-1 space-y-0.5">
                    <span className="block">{ZUGGI_BUSINESS_INFO.officeAddress}</span>
                    <span className="block font-mono font-semibold text-[#0F172A]">
                      GSTIN: {ZUGGI_BUSINESS_INFO.gstin} · Udyam: {ZUGGI_BUSINESS_INFO.udyamNumber}
                    </span>
                    <span className="block">
                      Helpline: {ZUGGI_BUSINESS_INFO.phone} · {ZUGGI_BUSINESS_INFO.email}
                    </span>
                  </p>
                </div>
                <div className="sm:text-right space-y-1">
                  <span className="inline-block px-2.5 py-1 rounded-full bg-orange-50 text-[#F97316] text-[11px] font-bold uppercase">
                    Freight &amp; Commission Advice
                  </span>
                  <div className="font-mono tabular-nums text-sm font-extrabold text-[#0F172A]">
                    Invoice #{invNumber}
                  </div>
                  <div className="text-xs text-[#64748B] font-mono tabular-nums">
                    Date: {formatIstDateTime(invoiceModalBooking.completedAt || invoiceModalBooking.createdAt)}
                  </div>
                </div>
              </div>

              {/* Partner & Trip Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-2xl bg-slate-50 space-y-1">
                  <span className="text-[10px] font-bold uppercase text-[#64748B] block">Fleet / Driver Partner</span>
                  <div className="text-sm font-extrabold text-[#0F172A]">{liveUser.name || 'Zuggi Partner'}</div>
                  <div className="font-mono tabular-nums text-[#0F172A]">Partner ID: <strong>{partnerCode}</strong></div>
                  <div className="font-mono tabular-nums text-[#64748B]">Mobile: {liveUser.phone}</div>
                  <div className="font-mono text-[#0F172A]">
                    Truck No: <strong>{invVehicle?.registrationNumber || liveUser.rcNumber || 'Registered Truck'}</strong>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 space-y-1">
                  <span className="text-[10px] font-bold uppercase text-[#64748B] block">Trip &amp; Route Details</span>
                  <div className="font-mono tabular-nums text-sm font-extrabold text-[#F97316]">{invTripCode}</div>
                  <div className="text-sm font-bold text-[#0F172A]">
                    {invoiceModalBooking.pickup.city} → {invoiceModalBooking.delivery.city}
                  </div>
                  <div className="text-[#64748B]">
                    Cargo: {invoiceModalBooking.goodsDescription || 'Commercial Freight'} ({invoiceModalBooking.weightKg} kg)
                  </div>
                  <div className="text-[#64748B]">
                    Shipper: {invoiceModalBooking.pickup.contactName || 'Verified Shipper'}
                  </div>
                </div>
              </div>

              {/* Financial Breakdown Table */}
              <div className="rounded-2xl border border-slate-100 overflow-hidden">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-100 text-[11px] uppercase text-[#64748B]">
                    <tr>
                      <th className="py-3 px-4 font-bold">Description</th>
                      <th className="py-3 px-4 font-bold text-right">Amount (INR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-3 px-4 font-semibold text-[#0F172A]">
                        Gross Commercial Freight ({invoiceModalBooking.pickup.city} to {invoiceModalBooking.delivery.city})
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-[#0F172A]">
                        ₹{invGross.toLocaleString('en-IN')}
                      </td>
                    </tr>
                    <tr>
                      <td className="py-3 px-4 text-[#64748B]">
                        Zuggi Platform Dispatch Commission ({invCommPct}%)
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-rose-700">
                        -₹{invComm.toLocaleString('en-IN')}
                      </td>
                    </tr>
                    <tr className="bg-emerald-50/70">
                      <td className="py-3.5 px-4 font-extrabold text-[#0F172A]">
                        Net Partner Freight Earning
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-base font-extrabold text-emerald-700">
                        ₹{invNet.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="text-[11px] text-[#64748B] flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <span>Computer-generated Partner Settlement Advice by {ZUGGI_BUSINESS_INFO.registeredEntityLine}.</span>
                <span className="font-mono font-bold text-[#0F172A]">Status: {invoiceModalBooking.status.replace(/_/g, ' ').toUpperCase()}</span>
              </div>
            </div>
          </BottomSheet>
        );
      })()}
      <PayCommissionModal
        isOpen={payCommissionItems.length > 0}
        items={payCommissionItems}
        onClose={() => setPayCommissionItems([])}
      />

      <CommissionReceiptModal
        receipt={commissionReceipt}
        onClose={() => setCommissionReceipt(null)}
      />
    </div>
  );
};
