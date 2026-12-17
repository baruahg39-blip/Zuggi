import React, { useState, useEffect, useMemo } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  IndianRupee,
  MapPin,
  Navigation,
  Printer,
  Search,
  ShieldCheck,
  Star,
  Truck,
  ExternalLink,
  Copy,
  Check,
  ChevronRight,
  Eye,
  X,
  Building2,
  Calendar,
  Layers,
  Award,
  PhoneCall,
  QrCode
} from 'lucide-react';
import { Booking, Settlement, TripFeedback, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { formatVehicleNumberDisplay } from '../../utils/vehicleNumber';
import { exportTripHistoryToCsv } from '../../utils/csvExport';
import { formatIstDateTime } from '../../utils/dateTime';
import { PayCommissionModal, type CommissionPayItem } from './PayCommissionModal';
import { CommissionReceiptModal, type CommissionReceiptData } from '../shared/CommissionReceiptModal';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import { BottomSheet } from '../shared/BottomSheet';

interface DriverTripHistoryProps {
  currentUser: User;
  onBack: () => void;
  onViewInvoice?: (bookingId: string) => void;
  onOpenSupport?: (loadId?: string) => void;
}

export const DriverTripHistory: React.FC<DriverTripHistoryProps> = ({
  currentUser,
  onBack,
  onViewInvoice,
  onOpenSupport
}) => {
  const [allBookings, setAllBookings] = useState<Booking[]>([]);
  const [settlements, setSettlements] = useState<Settlement[]>([]);
  const [feedbacks, setFeedbacks] = useState<TripFeedback[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [timeframeFilter, setTimeframeFilter] = useState<'all' | 'month' | '30days' | '90days'>('all');
  const [corridorFilter, setCorridorFilter] = useState<string>('all');
  const [payoutFilter, setPayoutFilter] = useState<'all' | 'settled' | 'stage1_only' | 'held'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'fare_high' | 'fare_low'>('newest');

  // Detailed Modal State
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [previewPodUrl, setPreviewPodUrl] = useState<string | null>(null);
  const [payCommissionItem, setPayCommissionItem] = useState<CommissionPayItem | null>(null);
  const [commissionReceipt, setCommissionReceipt] = useState<CommissionReceiptData | null>(null);

  useEffect(() => {
    const update = () => {
      setAllBookings(logisticsStore.getBookings());
      setSettlements(logisticsStore.getSettlements());
      setFeedbacks(logisticsStore.getFeedbacks());
    };
    update();
    const unsub = logisticsStore.subscribe(update);
    return unsub;
  }, []);

  // Filter completed and delivered trips for the logged-in driver/transporter
  const completedTrips = useMemo(() => {
    return allBookings.filter((b) => {
      const isFinished = b.status === 'completed' || b.status === 'delivered';
      if (!isFinished) return false;
      return b.driverId === currentUser.id || b.transporterId === currentUser.id;
    });
  }, [allBookings, currentUser]);

  // Aggregate metrics
  const totalCompletedCount = completedTrips.length;
  const totalGrossEarnings = completedTrips.reduce((sum, b) => sum + b.totalAgreedAmountInr, 0);
  const totalPlatformFees = completedTrips.reduce((sum, b) => sum + b.platformCommissionInr, 0);
  const totalNetDisbursed = completedTrips.reduce((sum, b) => sum + b.netDriverPayableInr, 0);
  const averageFarePerTrip = totalCompletedCount > 0 ? Math.round(totalNetDisbursed / totalCompletedCount) : 0;

  // Filter & Search Logic
  const filteredTrips = useMemo(() => {
    let result = [...completedTrips];

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (b) =>
          b.id.toLowerCase().includes(q) ||
          b.goodsDescription.toLowerCase().includes(q) ||
          b.pickup.city.toLowerCase().includes(q) ||
          b.delivery.city.toLowerCase().includes(q) ||
          b.pickup.contactName.toLowerCase().includes(q) ||
          b.delivery.contactName.toLowerCase().includes(q) ||
          (b.eWayBillNumber && b.eWayBillNumber.toLowerCase().includes(q))
      );
    }

    // Corridor Filter
    if (corridorFilter !== 'all') {
      result = result.filter((b) => `${b.pickup.city} → ${b.delivery.city}` === corridorFilter);
    }

    // Payout status filter
    if (payoutFilter === 'settled') {
      result = result.filter((b) => b.payoutStage1Status === 'settled' && b.payoutStage2Status === 'settled');
    } else if (payoutFilter === 'stage1_only') {
      result = result.filter((b) => b.payoutStage1Status === 'settled' && b.payoutStage2Status !== 'settled');
    } else if (payoutFilter === 'held') {
      result = result.filter((b) => b.payoutStage2Status === 'disputed_on_hold');
    }

    // Timeframe filter
    if (timeframeFilter !== 'all') {
      const now = Date.now();
      result = result.filter((b) => {
        const tripDate = new Date(b.completedAt || b.createdAt).getTime();
        const diffDays = (now - tripDate) / (1000 * 60 * 60 * 24);
        if (timeframeFilter === 'month') return diffDays <= 31;
        if (timeframeFilter === '30days') return diffDays <= 30;
        if (timeframeFilter === '90days') return diffDays <= 90;
        return true;
      });
    }

    // Sorting
    result.sort((a, b) => {
      const dateA = new Date(a.completedAt || a.createdAt).getTime();
      const dateB = new Date(b.completedAt || b.createdAt).getTime();

      if (sortBy === 'newest') return dateB - dateA;
      if (sortBy === 'oldest') return dateA - dateB;
      if (sortBy === 'fare_high') return b.netDriverPayableInr - a.netDriverPayableInr;
      if (sortBy === 'fare_low') return a.netDriverPayableInr - b.netDriverPayableInr;
      return 0;
    });

    return result;
  }, [completedTrips, searchQuery, corridorFilter, payoutFilter, timeframeFilter, sortBy]);

  // Unique corridors for filter dropdown
  const uniqueCorridors = useMemo(() => {
    const set = new Set<string>();
    completedTrips.forEach((b) => {
      set.add(`${b.pickup.city} → ${b.delivery.city}`);
    });
    return Array.from(set);
  }, [completedTrips]);

  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleExportCsv = () => {
    exportTripHistoryToCsv(filteredTrips, settlements);
  };

  const getFeedbackForBooking = (bookingId: string) => {
    return feedbacks.find((f) => f.bookingId === bookingId);
  };

  const getSettlementsForBooking = (bookingId: string) => {
    return settlements.filter((s) => s.bookingId === bookingId);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-20">
      {/* Top Header & Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <button
            onClick={onBack}
            className="min-h-[44px] shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#0F172A] hover:bg-slate-50 transition cursor-pointer active:scale-[0.98]"
          >
            <ArrowLeft className="w-4 h-4 text-[#64748B]" />
            <span className="hidden sm:inline">Back to Dashboard</span>
            <span className="sm:hidden">Back</span>
          </button>

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-orange-50 flex items-center justify-center text-[#F97316] shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight flex flex-wrap items-center gap-2">
                <span>Trip History &amp; Delivery Archives</span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-mono tabular-nums font-bold">
                  {totalCompletedCount} Completed
                </span>
              </h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Audit record of verified consignments, Proof of Delivery (POD) documents, and Zuggi platform commission ledger.
              </p>
            </div>
          </div>
        </div>

        {/* Global Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={handleExportCsv}
            disabled={filteredTrips.length === 0}
            className="min-h-[44px] flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold shadow-sm transition-all disabled:opacity-50 cursor-pointer"
            title="Export all completed trips, fare breakdowns, and UTR codes into CSV"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={() => window.print()}
            className="min-h-[44px] flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-[#0F172A] text-xs font-bold transition cursor-pointer active:scale-[0.98]"
          >
            <Printer className="w-4 h-4 text-[#64748B]" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Aggregate Earnings & Delivery Performance Metrics Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
          <span className="text-[#64748B] text-xs block font-semibold">Net Disbursed Earnings</span>
          <div className="text-xl sm:text-2xl font-black text-emerald-700 font-mono tabular-nums flex items-center">
            <span>₹{totalNetDisbursed.toLocaleString('en-IN')}</span>
          </div>
          <span className="text-[11px] text-[#64748B] block">
            95% fleet share credited via bank UTR
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
          <span className="text-[#64748B] text-xs block font-semibold">Total Agreed Fares (Gross)</span>
          <div className="text-xl sm:text-2xl font-black text-[#0F172A] font-mono tabular-nums">
            ₹{totalGrossEarnings.toLocaleString('en-IN')}
          </div>
          <span className="text-[11px] text-[#F97316] block font-semibold tabular-nums">
            ₹{totalPlatformFees.toLocaleString('en-IN')} (5% Platform Fee)
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
          <span className="text-[#64748B] text-xs block font-semibold">Average Payout / Trip</span>
          <div className="text-xl sm:text-2xl font-black text-[#0F172A] font-mono tabular-nums">
            ₹{averageFarePerTrip.toLocaleString('en-IN')}
          </div>
          <span className="text-[11px] text-[#64748B] block">Across all completed routes</span>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
          <span className="text-[#64748B] text-xs block font-semibold">POD Verification Rate</span>
          <div className="text-xl sm:text-2xl font-black text-[#0F172A] font-mono tabular-nums flex items-center gap-1.5">
            <ShieldCheck className="w-5 h-5 text-emerald-600" />
            <span>100%</span>
          </div>
          <span className="text-[11px] text-emerald-700 block font-semibold">Zero open delivery disputes</span>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="p-4 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by Trip ID, goods description, city, consignor, or e-Way bill..."
              className="w-full h-12 pl-10 pr-10 bg-slate-50 border border-slate-200 rounded-xl text-xs text-[#0F172A] placeholder-slate-400 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-[#64748B] hover:text-[#0F172A] hover:bg-slate-200/60 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Quick Timeframe Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 text-xs">
            <span className="text-[#64748B] text-[11px] font-semibold whitespace-nowrap hidden sm:inline mr-1">
              Period:
            </span>
            {(
              [
                { id: 'all', label: 'All Time' },
                { id: 'month', label: 'This Month' },
                { id: '30days', label: 'Past 30 Days' },
                { id: '90days', label: 'Past 90 Days' }
              ] as const
            ).map((tf) => (
              <button
                key={tf.id}
                onClick={() => setTimeframeFilter(tf.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                  timeframeFilter === tf.id
                    ? 'bg-[#F97316] text-white shadow-xs'
                    : 'bg-slate-100 text-[#64748B] hover:text-[#0F172A] hover:bg-slate-200/70'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Dropdowns Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs text-[#0F172A]">
          <div className="flex flex-wrap items-center gap-3">
            {/* Corridor Filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-[#64748B] text-[11px] font-semibold">Corridor:</span>
              <select
                value={corridorFilter}
                onChange={(e) => setCorridorFilter(e.target.value)}
                className="h-11 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs font-medium text-[#0F172A] focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none cursor-pointer transition"
              >
                <option value="all">All Corridors ({uniqueCorridors.length})</option>
                {uniqueCorridors.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            {/* Payout Filter */}
            <div className="flex items-center gap-1.5">
              <span className="text-[#64748B] text-[11px] font-semibold">Payout:</span>
              <select
                value={payoutFilter}
                onChange={(e) => setPayoutFilter(e.target.value as any)}
                className="h-11 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs font-medium text-[#0F172A] focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none cursor-pointer transition"
              >
                <option value="all">All Commission States</option>
                <option value="settled">Commission Paid</option>
                <option value="stage1_only">Pending Settlement</option>
                <option value="held">Dispute On Hold</option>
              </select>
            </div>
          </div>

          {/* Sort By Dropdown */}
          <div className="flex items-center gap-1.5">
            <span className="text-[#64748B] text-[11px] font-semibold">Sort By:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="h-11 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs font-medium text-[#0F172A] focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none cursor-pointer transition"
            >
              <option value="newest">Most Recent Delivery First</option>
              <option value="oldest">Oldest Delivery First</option>
              <option value="fare_high">Highest Earnings First</option>
              <option value="fare_low">Lowest Earnings First</option>
            </select>
          </div>
        </div>
      </div>

      {/* Completed Deliveries List */}
      {filteredTrips.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-3">
          <Truck className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-extrabold tracking-tight text-[#0F172A]">No Completed Deliveries Found</h3>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">
            {searchQuery || corridorFilter !== 'all' || timeframeFilter !== 'all'
              ? 'No trips matched your search filters. Try clearing the filter options above.'
              : 'You do not have any completed deliveries yet. When you complete an active trip and verify the consignee OTP, it will appear here.'}
          </p>
          {(searchQuery || corridorFilter !== 'all' || timeframeFilter !== 'all' || payoutFilter !== 'all') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setCorridorFilter('all');
                setTimeframeFilter('all');
                setPayoutFilter('all');
              }}
              className="min-h-[44px] px-5 py-2 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold transition cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B] px-1">
            <span>
              Showing <strong className="text-[#0F172A] font-mono tabular-nums">{filteredTrips.length}</strong> of{' '}
              <strong className="text-[#0F172A] font-mono tabular-nums">{totalCompletedCount}</strong> deliveries
            </span>
            <span className="text-[11px]">All records authenticated with e-Way Bill &amp; OTP</span>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {filteredTrips.map((booking) => {
              const fb = getFeedbackForBooking(booking.id);
              const tripSettlements = getSettlementsForBooking(booking.id);
              const completedDateFormatted = formatIstDateTime(booking.completedAt || booking.createdAt);

              return (
                <div
                  key={booking.id}
                  className="rounded-2xl bg-white border border-slate-100 p-5 shadow-[0_2px_12px_rgba(15,23,42,0.05)] hover:border-slate-200 transition space-y-4"
                >
                  {/* Card Top Header: ID, Date, Status */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <div className="flex items-center gap-1.5 font-mono tabular-nums text-xs font-bold text-[#F97316] bg-orange-50 px-2.5 py-1 rounded-full">
                        <span>{booking.id}</span>
                        <button
                          onClick={() => handleCopyId(booking.id)}
                          className="hover:text-[#0F172A] transition cursor-pointer"
                          title="Copy Trip ID"
                        >
                          {copiedId === booking.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex items-center gap-1 text-[#64748B] text-xs tabular-nums">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Completed: {completedDateFormatted}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Delivered &amp; Settled</span>
                      </span>

                      <span className="px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 text-[11px] font-semibold">
                        Direct Settlement{tripSettlements.length > 0 ? ` (${tripSettlements.length})` : ''}
                      </span>
                    </div>
                  </div>

                  {/* Route Corridor & Cargo Information */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                    {/* Origin -> Destination Corridor */}
                    <div className="space-y-2 md:col-span-1 md:border-r md:border-slate-100 pr-0 md:pr-4">
                      <span className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider block">
                        Freight Corridor
                      </span>

                      <div className="space-y-1.5">
                        <div className="flex items-start gap-2">
                          <MapPin className="w-3.5 h-3.5 text-[#F97316] mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-[#0F172A] text-xs">{booking.pickup.city}</div>
                            <div className="text-[11px] text-[#64748B] line-clamp-1">{booking.pickup.address}</div>
                          </div>
                        </div>

                        <div className="pl-1.5 border-l-2 border-dashed border-slate-200 ml-1.5 h-3"></div>

                        <div className="flex items-start gap-2">
                          <MapPin className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-[#0F172A] text-xs">{booking.delivery.city}</div>
                            <div className="text-[11px] text-[#64748B] line-clamp-1">{booking.delivery.address}</div>
                          </div>
                        </div>
                      </div>

                      {booking.eWayBillNumber && (
                        <div className="pt-1 text-[11px] text-[#64748B] flex items-center gap-1 font-mono tabular-nums">
                          <span>e-Way:</span>
                          <span className="text-[#0F172A] font-semibold">{booking.eWayBillNumber}</span>
                        </div>
                      )}
                    </div>

                    {/* Cargo & Vehicle Details */}
                    <div className="space-y-2 md:col-span-1 md:border-r md:border-slate-100 pr-0 md:pr-4">
                      <span className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider block">
                        Cargo &amp; Vehicle
                      </span>

                      <div className="font-semibold text-[#0F172A] line-clamp-2 leading-relaxed">
                        {booking.goodsDescription}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
                        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-[#0F172A] font-mono tabular-nums font-semibold">
                          {booking.weightKg} kg ({(booking.weightKg / 1000).toFixed(1)} MT)
                        </span>

                        <span className="px-2.5 py-1 rounded-full bg-orange-50 text-[#F97316] font-mono tabular-nums font-bold flex items-center gap-1">
                          <Truck className="w-3 h-3" />
                          <span>
                            {formatVehicleNumberDisplay(
                              logisticsStore.getVehicleById(booking.vehicleId)?.registrationNumber || booking.vehicleId,
                              'AS01MC7822'
                            )}
                          </span>
                        </span>
                      </div>

                      {/* Consignee Delivery Confirmation OTP */}
                      <div className="text-[11px] text-[#64748B] flex items-center gap-1.5 pt-0.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Consignee Confirmed OTP:</span>
                        <span className="font-mono tabular-nums text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full">
                          {booking.deliveryOtp}
                        </span>
                      </div>
                    </div>

                    {/* Freight & Platform Commission Summary Box */}
                    <div className="space-y-2 md:col-span-1 bg-slate-50 p-4 rounded-2xl flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#64748B] font-semibold">Total Trip Freight</span>
                          <span className="text-base font-black text-[#0F172A] font-mono tabular-nums">
                            ₹{(booking.totalAgreedAmountInr ?? 0).toLocaleString('en-IN')}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-2 border-t border-slate-200/70">
                          <span className="text-[#64748B] font-semibold">Zuggi Platform Commission</span>
                          <span className="text-sm font-black text-[#F97316] font-mono tabular-nums">
                            ₹{(booking.partnerCommissionAmount ?? booking.platformCommissionInr ?? Math.round((booking.totalAgreedAmountInr || 0) * 0.05)).toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between text-[11px]">
                        <span className="text-[#64748B] font-medium">Commission Status</span>
                        <span
                          className={`font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full text-[10px] ${
                            booking.commissionStatus === 'PAID' ||
                            booking.partnerCommissionSettled ||
                            booking.driverCommissionStatus === 'paid'
                              ? 'bg-emerald-50 text-emerald-700'
                              : booking.commissionStatus === 'VERIFICATION_PENDING' ||
                                  booking.driverCommissionStatus === 'verifying_utr' ||
                                  Boolean(booking.commissionUtr)
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {booking.commissionStatus === 'PAID' ||
                          booking.partnerCommissionSettled ||
                          booking.driverCommissionStatus === 'paid'
                            ? 'PAID'
                            : booking.commissionStatus === 'VERIFICATION_PENDING' ||
                                booking.driverCommissionStatus === 'verifying_utr' ||
                                Boolean(booking.commissionUtr)
                              ? 'VERIFICATION PENDING'
                              : 'PENDING'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Customer Review / Compliments (If Available) */}
                  {fb && (
                    <div className="bg-slate-50 p-3.5 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex text-amber-500">
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${s <= Math.round(fb.overallRating) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`}
                            />
                          ))}
                        </div>
                        <span className="font-bold text-[#0F172A]">{fb.customerName}</span>
                        {fb.customerCompany && (
                          <span className="text-[#64748B] text-[11px] hidden sm:inline">
                            • {fb.customerCompany}
                          </span>
                        )}
                        <span className="italic text-[#64748B] text-[11px]">
                          &quot;{fb.reviewComments}&quot;
                        </span>
                      </div>

                      {fb.tipAmountInr ? (
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold whitespace-nowrap tabular-nums">
                          +₹{fb.tipAmountInr} Tip Added
                        </span>
                      ) : null}
                    </div>
                  )}

                  {/* Action Buttons Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                    <div className="flex flex-wrap items-center gap-2">
                      {(() => {
                        const tripLoad = logisticsStore.getLoadById(booking.loadId);
                        const tripCode =
                          tripLoad?.trackingCode ||
                          `ZUG-LD-${String(booking.id).replace(/\D/g, '').slice(-4) || String(booking.id).slice(-4).toUpperCase()}`;
                        const commAmt = Number(
                          booking.commissionAmountInr ??
                            booking.partnerCommissionAmount ??
                            booking.platformCommissionInr ??
                            Math.round((Number(booking.totalAgreedAmountInr) || 0) * 0.05)
                        );
                        const isPaid =
                          booking.commissionStatus === 'PAID' ||
                          booking.partnerCommissionSettled ||
                          booking.driverCommissionStatus === 'paid';
                        const isVerifying =
                          !isPaid &&
                          (booking.commissionStatus === 'VERIFICATION_PENDING' ||
                            booking.driverCommissionStatus === 'verifying_utr');

                        if (isPaid) {
                          return (
                            <button
                              type="button"
                              onClick={() =>
                                setCommissionReceipt({
                                  bookingId: booking.id,
                                  loadId: booking.loadId,
                                  trackingCode: tripCode,
                                  route: `${booking.pickup.city} → ${booking.delivery.city}`,
                                  tripDate: booking.completedAt || booking.createdAt,
                                  paidAt: booking.commissionPaidAt || booking.commissionSettledAt,
                                  partnerName: currentUser.name || 'Zuggi Partner',
                                  partnerPhone: currentUser.phone,
                                  partnerCode: resolveDisplayPartnerId(currentUser),
                                  totalFreightInr: Number(booking.totalAgreedAmountInr || 0),
                                  commissionAmountInr: commAmt,
                                  commissionUtr: booking.commissionUtr || booking.driverCommissionUtr
                                })
                              }
                              className="min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold transition cursor-pointer active:scale-[0.98]"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Download GST Receipt</span>
                            </button>
                          );
                        }
                        if (isVerifying) {
                          return (
                            <span className="min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-amber-50 text-amber-800 text-xs font-bold">
                              <Clock className="w-3.5 h-3.5" />
                              <span>Commission Verifying</span>
                            </span>
                          );
                        }
                        return (
                          <button
                            type="button"
                            onClick={() =>
                              setPayCommissionItem({
                                bookingId: booking.id,
                                loadId: booking.loadId,
                                trackingCode: tripCode,
                                route: `${booking.pickup.city} → ${booking.delivery.city}`,
                                totalFreightInr: Number(booking.totalAgreedAmountInr || 0),
                                commissionAmountInr: commAmt,
                                existingUtr: booking.commissionUtr || booking.driverCommissionUtr,
                                existingReceiptUrl: booking.commissionReceiptUrl,
                                rejectionReason: booking.commissionRejectionReason || booking.driverCommissionRejectionNote
                              })
                            }
                            className="min-h-[44px] flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold transition cursor-pointer shadow-xs tabular-nums"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>Pay Commission (₹{Math.round(commAmt).toLocaleString('en-IN')})</span>
                          </button>
                        );
                      })()}

                      {booking.podDocumentUrl && (
                        <button
                          onClick={() => setPreviewPodUrl(booking.podDocumentUrl || null)}
                          className="min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-sky-600" />
                          <span>View POD Document</span>
                        </button>
                      )}

                      {onViewInvoice && (
                        <button
                          onClick={() => onViewInvoice(booking.id)}
                          className="min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#F97316]" />
                          <span>GST Tax Invoice</span>
                        </button>
                      )}
                    </div>

                    <button
                      onClick={() => setSelectedBooking(booking)}
                      className="min-h-[44px] flex items-center gap-1 px-4 py-2 rounded-xl bg-orange-50 hover:bg-[#F97316] text-[#F97316] hover:text-white font-bold text-xs transition cursor-pointer active:scale-[0.98]"
                    >
                      <span>View Detailed Delivery Report</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* DETAILED TRIP REPORT & EARNINGS BREAKDOWN MODAL */}
      <BottomSheet
        isOpen={!!selectedBooking}
        onClose={() => setSelectedBooking(null)}
        title="Goods Consignment & Driver Settlement Voucher"
        subtitle={selectedBooking ? `Official Freight Voucher • ${selectedBooking.id}` : undefined}
        badge={
          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase">
            Official Voucher
          </span>
        }
        icon={<FileText className="w-5 h-5" />}
        maxWidthClass="sm:max-w-3xl"
        footer={
          selectedBooking ? (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 w-full">
              <button
                onClick={() => setSelectedBooking(null)}
                className="sm:w-auto h-12 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold cursor-pointer transition"
              >
                Close Voucher
              </button>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                {onViewInvoice && (
                  <button
                    onClick={() => {
                      onViewInvoice(selectedBooking.id);
                      setSelectedBooking(null);
                    }}
                    className="h-12 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold transition cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#F97316]" />
                    <span>View GST Tax Invoice</span>
                  </button>
                )}

                <button
                  onClick={() => window.print()}
                  className="h-13 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Consignment Voucher</span>
                </button>
              </div>
            </div>
          ) : null
        }
      >
        {selectedBooking && (
          <div className="space-y-5">
            {/* Consignor & Consignee Columns */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-2xl bg-slate-50 space-y-1.5">
                <span className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider block">
                  Consignor / Shipper (Pickup)
                </span>
                <div className="font-bold text-[#0F172A] text-sm">{selectedBooking.pickup.contactName}</div>
                <div className="text-[#0F172A]">{selectedBooking.pickup.address}</div>
                <div className="text-[#64748B]">
                  {selectedBooking.pickup.city}, {selectedBooking.pickup.state} - {selectedBooking.pickup.pincode}
                </div>
                <div className="text-[#F97316] font-mono tabular-nums font-semibold pt-1">
                  Contact: {selectedBooking.pickup.contactPhone}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-50 space-y-1.5">
                <span className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider block">
                  Consignee (Delivery)
                </span>
                <div className="font-bold text-[#0F172A] text-sm">{selectedBooking.delivery.contactName}</div>
                <div className="text-[#0F172A]">{selectedBooking.delivery.address}</div>
                <div className="text-[#64748B]">
                  {selectedBooking.delivery.city}, {selectedBooking.delivery.state} - {selectedBooking.delivery.pincode}
                </div>
                <div className="text-emerald-700 font-mono tabular-nums font-semibold pt-1">
                  Contact: {selectedBooking.delivery.contactPhone}
                </div>
              </div>
            </div>

            {/* Cargo & Vehicle Specifications */}
            <div className="p-4 rounded-2xl bg-slate-50 space-y-3 text-xs">
              <span className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider block">
                Cargo &amp; Fleet Specifications
              </span>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <span className="text-[#64748B] text-[11px] block">Goods Description</span>
                  <span className="text-[#0F172A] font-semibold">{selectedBooking.goodsDescription}</span>
                </div>
                <div>
                  <span className="text-[#64748B] text-[11px] block">Consignment Weight</span>
                  <span className="text-[#0F172A] font-mono tabular-nums font-semibold">
                    {selectedBooking.weightKg} kg ({(selectedBooking.weightKg / 1000).toFixed(2)} Tonnes)
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] text-[11px] block">Vehicle Registration</span>
                  <span className="text-[#F97316] font-mono tabular-nums font-bold">
                    {formatVehicleNumberDisplay(
                      logisticsStore.getVehicleById(selectedBooking.vehicleId)?.registrationNumber ||
                        selectedBooking.vehicleId,
                      'AS01MC7822'
                    )}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B] text-[11px] block">e-Way Bill Number</span>
                  <span className="text-[#0F172A] font-mono tabular-nums">
                    {selectedBooking.eWayBillNumber || 'EXEMPT (Local Intra-State)'}
                  </span>
                </div>
              </div>
            </div>

            {/* Complete Itemized Financial Voucher */}
            <div className="p-5 rounded-2xl bg-slate-50 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
                <span className="text-xs font-extrabold text-[#0F172A] uppercase tracking-wider flex items-center gap-1.5">
                  <IndianRupee className="w-4 h-4 text-[#F97316]" />
                  <span>Trip Freight &amp; Platform Commission Statement</span>
                </span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-bold">
                  Direct Settlement / To-Pay
                </span>
              </div>

              <div className="space-y-2.5 text-xs divide-y divide-slate-200/70">
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[#64748B] font-medium">Total Trip Freight</span>
                  <span className="font-mono text-[#0F172A] font-black text-base tabular-nums">
                    ₹{(selectedBooking.totalAgreedAmountInr ?? 0).toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2.5">
                  <span className="text-[#64748B] font-medium">Zuggi Platform Commission</span>
                  <span className="font-mono text-[#F97316] font-black text-base tabular-nums">
                    ₹{(selectedBooking.partnerCommissionAmount ?? selectedBooking.platformCommissionInr ?? Math.round((selectedBooking.totalAgreedAmountInr || 0) * 0.05)).toLocaleString('en-IN')}
                  </span>
                </div>

                {selectedBooking.commissionUtr && (
                  <div className="flex items-center justify-between pt-2.5">
                    <span className="text-[#64748B] font-medium">Commission UPI UTR</span>
                    <span className="font-mono text-emerald-700 font-bold">
                      {selectedBooking.commissionUtr}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Proof of Delivery (POD) Section */}
            {selectedBooking.podDocumentUrl && (
              <div className="p-4 rounded-2xl bg-slate-50 space-y-3">
                <span className="text-[#64748B] text-[10px] font-bold uppercase tracking-wider block">
                  Proof of Delivery (POD) Archive
                </span>

                <div className="flex items-center gap-4">
                  <img
                    src={selectedBooking.podUrl || selectedBooking.podDocumentUrl || selectedBooking.podPhotoUrl}
                    alt="Proof of Delivery"
                    referrerPolicy="no-referrer"
                    className="w-24 h-24 object-cover rounded-xl border border-slate-200 cursor-pointer hover:opacity-90"
                    onClick={() => setPreviewPodUrl(selectedBooking.podUrl || selectedBooking.podDocumentUrl || selectedBooking.podPhotoUrl || null)}
                  />
                  <div className="space-y-1 text-xs">
                    <div className="font-bold text-[#0F172A] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Consignee Signed POD Verified</span>
                    </div>
                    <p className="text-[#64748B] text-[11px]">
                      Digital confirmation code: <span className="font-mono font-bold text-emerald-700">{selectedBooking.deliveryOtp}</span>
                    </p>
                    <button
                      onClick={() => setPreviewPodUrl(selectedBooking.podDocumentUrl || null)}
                      className="text-[#F97316] hover:underline text-xs font-bold cursor-pointer min-h-[36px] inline-flex items-center"
                    >
                      Enlarge / Inspect Document →
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Full-Screen POD Document Image Viewer */}
      <BottomSheet
        isOpen={!!previewPodUrl}
        onClose={() => setPreviewPodUrl(null)}
        title="Verified Proof of Delivery (POD) Slip"
        icon={<ShieldCheck className="w-5 h-5" />}
        maxWidthClass="sm:max-w-2xl"
        zIndexClass="z-[60]"
        footer={
          <button
            onClick={() => setPreviewPodUrl(null)}
            className="w-full h-12 rounded-2xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold cursor-pointer transition"
          >
            Done
          </button>
        }
      >
        {previewPodUrl && (
          <div className="rounded-2xl overflow-hidden max-h-[65vh] flex items-center justify-center bg-slate-50 p-2">
            <img
              src={previewPodUrl}
              alt="POD Document Full"
              referrerPolicy="no-referrer"
              className="max-h-[62vh] object-contain w-auto rounded-xl"
            />
          </div>
        )}
      </BottomSheet>
      <PayCommissionModal
        isOpen={Boolean(payCommissionItem)}
        items={payCommissionItem ? [payCommissionItem] : []}
        onClose={() => setPayCommissionItem(null)}
      />

      <CommissionReceiptModal
        receipt={commissionReceipt}
        onClose={() => setCommissionReceipt(null)}
      />
    </div>
  );
};
