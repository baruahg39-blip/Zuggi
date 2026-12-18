import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Search, 
  MapPin, 
  Truck, 
  ArrowLeft, 
  IndianRupee, 
  Clock, 
  ShieldCheck, 
  Package, 
  Filter, 
  CheckCircle2, 
  Send, 
  RotateCcw,
  SlidersHorizontal,
  Edit3,
  XCircle,
  Navigation,
  AlertTriangle,
  Loader2,
  Zap,
  Lock,
  RefreshCw,
  ArrowRight,
  Camera,
  KeyRound
} from 'lucide-react';
import { Booking, CommercialVehicle, LoadItem, Quotation, User, VehicleCategoryType } from '../../types';
import { logisticsStore } from '../../services/store';
import { PartnerOnboardingModal } from '../partner/PartnerOnboardingModal';
import { CommissionLockBanner } from './CommissionLockBanner';
import { PendingCommissionCard } from './PendingCommissionCard';
import { showToast } from '../shared/Toast';
import { BottomSheet } from '../shared/BottomSheet';
import {
  applyClientSeo,
  buildClientFreightDirectoryJsonLd,
  loadItemToPublicFreight
} from '../../utils/seo';
import { formatIstDateTime } from '../../utils/dateTime';
import { dedupeById } from '../../utils/idempotency';
import { isLoadOrBookingCancelled } from '../../utils/loadCancellation';
import {
  hasUploadedPodAndVerifiedPin,
  resolvePartnerActiveTrip
} from '../../utils/partnerAssignment';

interface FindLoadsProps {
  currentUser: User;
  onBack: () => void;
  onViewTrip: (bookingId: string) => void;
}

export const FindLoads: React.FC<FindLoadsProps> = ({
  currentUser,
  onBack,
  onViewTrip
}) => {
  const [activeTab, setActiveTab] = useState<'available' | 'my_bids'>('available');
  const [loads, setLoads] = useState<LoadItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [vehicles, setVehicles] = useState<CommercialVehicle[]>([]);
  const [allQuotations, setAllQuotations] = useState<Quotation[]>([]);

  // Filter States
  const [selectedOrigin, setSelectedOrigin] = useState<string>('all');
  const [selectedDestination, setSelectedDestination] = useState<string>('all');
  const [selectedVehicleType, setSelectedVehicleType] = useState<string>('all');
  const [returnLoadCity, setReturnLoadCity] = useState<string>('all');

  // Bid submission modal state
  const [activeBidLoad, setActiveBidLoad] = useState<LoadItem | null>(null);
  const [bidVehicleId, setBidVehicleId] = useState<string>('');
  const [bidAmount, setBidAmount] = useState<number>(0);
  const [bidPickupTime, setBidPickupTime] = useState<string>('Ready for pickup within 45 mins');
  const [bidNotes, setBidNotes] = useState<string>('Experienced highway driver, GPS tracking enabled, clean waterproof tarpaulin.');
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [isSubmittingBid, setIsSubmittingBid] = useState<boolean>(false);
  const isSubmittingBidRef = useRef<boolean>(false);

  // Revise / Withdraw Bid State
  const [reviseQuoteTarget, setReviseQuoteTarget] = useState<Quotation | null>(null);
  const [revisedAmount, setRevisedAmount] = useState<number>(0);
  const [revisedNotes, setRevisedNotes] = useState<string>('');
  const [confirmWithdrawQuoteId, setConfirmWithdrawQuoteId] = useState<string | null>(null);
  const [acceptingLoadId, setAcceptingLoadId] = useState<string | null>(null);
  const isAcceptingLoadRef = useRef<boolean>(false);
  const [refreshingLoads, setRefreshingLoads] = useState<boolean>(false);
  const [acceptedTripPrompt, setAcceptedTripPrompt] = useState<{
    bookingId: string;
    load: LoadItem;
  } | null>(null);

  // Partner Onboarding Modal & Live Verification Eligibility
  const [isOnboardingModalOpen, setIsOnboardingModalOpen] = useState<boolean>(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState<boolean>(false);
  const [partnerEligibility, setPartnerEligibility] = useState(() =>
    logisticsStore.checkPartnerBookingEligibility(currentUser.id)
  );

  const [liveUser, setLiveUser] = useState<User>(currentUser);

  useEffect(() => {
    const update = () => {
      const freshUser = logisticsStore.getUserById(currentUser.id) || currentUser;
      setLiveUser(freshUser);
      setPartnerEligibility(logisticsStore.checkPartnerBookingEligibility(currentUser.id));
      setLoads(dedupeById(logisticsStore.getLoads()));
      setBookings(dedupeById(logisticsStore.getBookings()));
      const allVehs = logisticsStore.getVehicles().filter((v) => !v.isBlocked);
      const myVehs = allVehs.filter((v) => v.ownerId === currentUser.id || v.assignedDriverId === currentUser.id);
      const driverVehicles = myVehs;
      setVehicles(driverVehicles);
      setAllQuotations(logisticsStore.getQuotations());
      const eligibleAssigned = driverVehicles.filter((v) => Boolean(v.assignedDriverId) && v.isAvailable !== false);
      if (eligibleAssigned.length > 0 && !bidVehicleId) {
        setBidVehicleId(eligibleAssigned[0].id);
      } else if (driverVehicles.length > 0 && !bidVehicleId) {
        setBidVehicleId(driverVehicles[0].id);
      }
    };
    update();
    logisticsStore.refreshPartnerVerificationStatus(currentUser).then(() => update());
    const unsub = logisticsStore.subscribe(update);
    const runLivePoll = () => {
      if (document.visibilityState === 'visible') {
        void logisticsStore.forceLiveRefresh().then(() => update()).catch(() => {});
      }
    };
    const livePoll = window.setInterval(runLivePoll, 12_000);
    const onFocus = () => runLivePoll();
    const onVisibility = () => runLivePoll();
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsub();
      window.clearInterval(livePoll);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [bidVehicleId, currentUser.id, currentUser.isTestAccount, currentUser.phone]);

  const handleManualRefreshLoads = async () => {
    if (refreshingLoads) return;
    setRefreshingLoads(true);
    try {
      await logisticsStore.forceLiveRefresh();
      setLoads(dedupeById(logisticsStore.getLoads()));
      setBookings(dedupeById(logisticsStore.getBookings()));
      showToast('Load Board refreshed with latest open shipments.', 'success');
    } finally {
      setRefreshingLoads(false);
    }
  };

  const buildPickupGoogleMapsUrl = (load: LoadItem) => {
    if (
      typeof load.pickup.lat === 'number' &&
      typeof load.pickup.lng === 'number' &&
      !Number.isNaN(load.pickup.lat) &&
      !Number.isNaN(load.pickup.lng)
    ) {
      return `https://www.google.com/maps/dir/?api=1&destination=${load.pickup.lat},${load.pickup.lng}&travelmode=driving`;
    }
    const q = encodeURIComponent([load.pickup.address, load.pickup.city].filter(Boolean).join(', '));
    return `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`;
  };

  const buildTripPointMapsUrl = (point?: { lat?: number; lng?: number; address?: string; city?: string }) => {
    if (
      point &&
      typeof point.lat === 'number' &&
      typeof point.lng === 'number' &&
      !Number.isNaN(point.lat) &&
      !Number.isNaN(point.lng)
    ) {
      return `https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}&travelmode=driving`;
    }
    const q = encodeURIComponent([point?.address, point?.city].filter(Boolean).join(', '));
    return `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`;
  };

  const hasCommissionLock = Boolean(liveUser.hasUnpaidCommission);
  const activeTrip = useMemo(
    () => resolvePartnerActiveTrip(bookings, loads, liveUser),
    [bookings, loads, liveUser]
  );
  const hasActiveTripLock = Boolean(activeTrip);
  const activeTripBooking = activeTrip?.booking;
  const activeTripLoad = activeTrip?.load;
  const activeTripBookingId = activeTrip?.bookingId || activeTripBooking?.id || null;
  const activeTripStatus = String(
    activeTripLoad?.reassignedAt
      ? activeTripLoad.status || activeTripBooking?.status || 'in_transit'
      : activeTripBooking?.status || activeTripLoad?.status || 'assigned'
  )
    .trim()
    .toLowerCase();
  const activeTripHasPodPhoto = Boolean(
    activeTripBooking?.podDocumentUrl ||
      activeTripBooking?.podPhotoUrl ||
      activeTripBooking?.podUrl ||
      activeTripLoad?.podDocumentUrl ||
      activeTripLoad?.podPhotoUrl ||
      activeTripLoad?.podUrl
  );
  const activeTripPinVerified = hasUploadedPodAndVerifiedPin(activeTripBooking, activeTripLoad);
  const activeTripIsDropStage =
    activeTripStatus === 'in_transit' ||
    activeTripStatus === 'at_destination' ||
    activeTripStatus === 'delivered' ||
    activeTripStatus === 'pod_pending' ||
    activeTripStatus === 'awaiting_pod' ||
    activeTripStatus === 'awaiting_drop_verification';

  useEffect(() => {
    if (hasActiveTripLock && activeBidLoad) {
      setActiveBidLoad(null);
    }
  }, [hasActiveTripLock, activeBidLoad]);

  const eligibleAssignedVehicles = useMemo(
    () => vehicles.filter((v) => Boolean(v.assignedDriverId) && v.isAvailable !== false),
    [vehicles]
  );
  const hasUnassignedFleetBlock =
    (liveUser.role === 'transporter' || liveUser.role === 'fleet_partner' || liveUser.role === 'vehicle_owner') &&
    eligibleAssignedVehicles.length === 0;

  // Open loads filter (strictly exclude cancelled or non-open loads)
  const openLoads = useMemo(() => {
    return loads.filter((l) => {
      if (l.isBlocked || isLoadOrBookingCancelled(l, null)) return false;
      const st = String(l.status || '').toLowerCase();
      if (st !== 'posted' && st !== 'bidding') return false;

      if (selectedOrigin !== 'all' && l.pickup.city.toLowerCase() !== selectedOrigin.toLowerCase()) {
        return false;
      }
      if (selectedDestination !== 'all' && l.delivery.city.toLowerCase() !== selectedDestination.toLowerCase()) {
        return false;
      }
      if (selectedVehicleType !== 'all' && l.requiredVehicleCategory !== selectedVehicleType) {
        return false;
      }
      if (returnLoadCity !== 'all' && l.delivery.city.toLowerCase() !== returnLoadCity.toLowerCase()) {
        return false;
      }
      return true;
    });
  }, [loads, selectedOrigin, selectedDestination, selectedVehicleType, returnLoadCity]);

  // Inject live freight directory ItemList JSON-LD & meta tags when browsing available loads
  useEffect(() => {
    const publicItems = openLoads.map(loadItemToPublicFreight);
    applyClientSeo({
      title: 'Live Freight Listings & Truck Loads | Zuggi Partner',
      description: `Browse ${publicItems.length} active commercial truck loads across Assam, Northeast India & Pan-India. Submit direct transporter quotes to verified shippers with transparent payouts.`,
      canonicalPath: '/freight',
      jsonLd: buildClientFreightDirectoryJsonLd(publicItems)
    });
  }, [openLoads]);

  // Driver's own submitted bids
  const myBids = useMemo(() => {
    return allQuotations.filter((q) => q.transporterId === currentUser.id);
  }, [allQuotations, currentUser.id]);

  const handleOpenBidModal = (load: LoadItem) => {
    if (hasActiveTripLock) {
      showToast('Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.', 'error');
      return;
    }
    if (hasCommissionLock) {
      showToast('Account locked due to unpaid Zuggi commission. Settle via UPI UTR to unlock bidding.', 'error');
      return;
    }
    if (hasUnassignedFleetBlock) {
      showToast('Assign a verified driver to at least one truck in Fleet Management before bidding.', 'error');
      return;
    }
    if (!partnerEligibility.isEligible) {
      setIsOnboardingModalOpen(true);
      setFeedbackMessage(`Bidding is restricted: ${partnerEligibility.reason}`);
      return;
    }

    // Prevent duplicate bid: check if driver already submitted quotation for this load
    const existing = myBids.find((b) => b.loadId === load.id && b.status !== 'withdrawn');
    if (existing) {
      const msg = `You have already submitted a quotation of ₹${existing.quoteAmountInr.toLocaleString('en-IN')} for this load.`;
      setFeedbackMessage(msg);
      showToast(msg, 'info');
      return;
    }

    setActiveBidLoad(load);
    setBidAmount(load.targetBudgetInr || Math.round(load.estimatedDistanceKm * 32));
  };

  const handleSubmitBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBidLoad || bidAmount <= 0 || isSubmittingBidRef.current || isSubmittingBid) return;

    if (hasActiveTripLock) {
      showToast('Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.', 'error');
      setActiveBidLoad(null);
      return;
    }

    if (hasCommissionLock) {
      showToast('Account locked due to unpaid Zuggi commission.', 'error');
      return;
    }

    if (!partnerEligibility.isEligible) {
      setIsOnboardingModalOpen(true);
      setFeedbackMessage(`Bidding is restricted: ${partnerEligibility.reason}`);
      return;
    }

    const chosenVehicle =
      eligibleAssignedVehicles.find((v) => v.id === bidVehicleId) ||
      eligibleAssignedVehicles[0] ||
      vehicles.find((v) => v.id === bidVehicleId);
    if (!chosenVehicle || !chosenVehicle.assignedDriverId || chosenVehicle.isAvailable === false) {
      setFeedbackMessage('Assign a verified driver to an available truck in Manage Fleet before placing quotations.');
      showToast('Truck must have a verified assigned driver to bid on loads.', 'error');
      return;
    }

    isSubmittingBidRef.current = true;
    setIsSubmittingBid(true);

    try {
      const baseFreight = Math.round(bidAmount * 0.88);
      const tollEstimate = activeBidLoad.estimatedDistanceKm > 80 ? 250 : 0;
      const gstAmount = Math.round(baseFreight * 0.05);

      logisticsStore.submitQuotation({
        loadId: activeBidLoad.id,
        transporterId: currentUser.id,
        transporterName: currentUser.businessName || currentUser.name,
        transporterPhone: currentUser.phone,
        vehicleId: chosenVehicle.id,
        vehicleRegNumber: chosenVehicle.registrationNumber,
        vehicleCategory: chosenVehicle.category,
        driverName: chosenVehicle.driverName || currentUser.name,
        driverRating: chosenVehicle.driverRating || 5.0,
        driverCompletedTrips: chosenVehicle.completedTrips || 0,
        quoteAmountInr: bidAmount,
        chargeBreakdown: {
          baseFreight,
          loadingUnloadingCharges: 400,
          tollEstimate,
          gstAmount,
          platformFee: Math.round(bidAmount * 0.05)
        },
        estimatedPickupTime: bidPickupTime,
        notes: bidNotes
      });

      const successMsg = `Quotation of ₹${bidAmount.toLocaleString('en-IN')} submitted to shipper.`;
      setFeedbackMessage(successMsg);
      showToast(successMsg, 'success');
      setActiveBidLoad(null);
    } catch (err: any) {
      const errMsg = err?.message || 'Failed to submit quotation';
      setFeedbackMessage(errMsg);
      showToast(errMsg, 'error');
    } finally {
      isSubmittingBidRef.current = false;
      setIsSubmittingBid(false);
    }
  };

  const handleOpenRevise = (quote: Quotation) => {
    setReviseQuoteTarget(quote);
    setRevisedAmount(quote.quoteAmountInr);
    setRevisedNotes(quote.notes || '');
  };

  const handleSaveRevision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviseQuoteTarget || revisedAmount <= 0) return;

    const res = logisticsStore.reviseQuotation(reviseQuoteTarget.id, revisedAmount, revisedNotes);
    if (res.success) {
      setFeedbackMessage(`Bid updated to ₹${revisedAmount.toLocaleString('en-IN')}. Shipper notified.`);
      setReviseQuoteTarget(null);
    } else {
      setFeedbackMessage(res.message);
    }
    setTimeout(() => setFeedbackMessage(null), 4000);
  };

  const handleWithdrawBid = (quoteId: string) => {
    const res = logisticsStore.rejectQuotationByDriver(quoteId);
    setConfirmWithdrawQuoteId(null);
    setFeedbackMessage(res.message);
    showToast(res.message, 'info');
    setTimeout(() => setFeedbackMessage(null), 4000);
  };

  const handleRefreshApproval = async () => {
    setIsCheckingStatus(true);
    try {
      const status = await logisticsStore.refreshPartnerVerificationStatus(currentUser);
      setPartnerEligibility(logisticsStore.checkPartnerBookingEligibility(currentUser.id));
      if (status.isVerified) {
        showToast('Account verified & approved! You can now bid and accept loads.', 'success');
      } else {
        showToast('Still waiting for Admin verification & approval.', 'info');
      }
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handleInstantAcceptLoad = (load: LoadItem) => {
    if (isAcceptingLoadRef.current || acceptingLoadId) return;
    if (hasActiveTripLock) {
      showToast('Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.', 'error');
      return;
    }
    if (hasCommissionLock) {
      showToast('Settle pending Zuggi commission via UPI UTR before accepting new loads.', 'error');
      return;
    }
    if (hasUnassignedFleetBlock) {
      showToast('Assign a verified driver to at least one truck before accepting loads.', 'error');
      return;
    }
    if (!partnerEligibility.isEligible) {
      setIsOnboardingModalOpen(true);
      setFeedbackMessage(`Load acceptance locked: ${partnerEligibility.reason}`);
      showToast(`Pending Admin approval: ${partnerEligibility.reason}`, 'error');
      return;
    }
    isAcceptingLoadRef.current = true;
    setAcceptingLoadId(load.id);
    try {
      const res = logisticsStore.instantAcceptLoad(
        load.id,
        liveUser,
        bidVehicleId || eligibleAssignedVehicles[0]?.id || vehicles[0]?.id
      );
      if (!res.success || !res.bookingId) {
        showToast(res.message || 'Could not accept ride.', 'error');
        setFeedbackMessage(res.message);
        return;
      }
      showToast(res.message, 'success');
      setAcceptedTripPrompt({
        bookingId: res.bookingId,
        load
      });
    } finally {
      isAcceptingLoadRef.current = false;
      setAcceptingLoadId(null);
    }
  };

  return (
    <div className="space-y-4 max-w-5xl mx-auto pb-24">
      {/* Immediate Post-Accept "Go to Pickup & Navigate" Action Card */}
      {acceptedTripPrompt && (
        <div className="p-5 rounded-2xl bg-white text-[#0F172A] border border-emerald-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Load Accepted &amp; Assigned</span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight pt-1">
                {acceptedTripPrompt.load.pickup.city} <span className="text-[#F97316]">→</span> {acceptedTripPrompt.load.delivery.city}
              </h2>
              <p className="text-xs text-[#64748B]">
                Pickup: {acceptedTripPrompt.load.pickup.address}, {acceptedTripPrompt.load.pickup.city}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAcceptedTripPrompt(null)}
              className="min-h-[44px] min-w-[44px] rounded-xl text-slate-400 hover:text-[#0F172A] hover:bg-slate-100 flex items-center justify-center font-bold cursor-pointer transition"
              aria-label="Close"
            >
              ✕
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <a
              href={buildPickupGoogleMapsUrl(acceptedTripPrompt.load)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onViewTrip(acceptedTripPrompt.bookingId)}
              className="w-full h-14 px-4 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <Navigation className="w-5 h-5 shrink-0" />
              <span>Go to Pickup &amp; Navigate</span>
            </a>

            <button
              type="button"
              onClick={() => {
                const targetId = acceptedTripPrompt.bookingId;
                setAcceptedTripPrompt(null);
                onViewTrip(targetId);
              }}
              className="w-full h-14 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all cursor-pointer"
            >
              <Truck className="w-5 h-5 shrink-0" />
              <span>Open Active Trip Console</span>
            </button>
          </div>
        </div>
      )}

      {/* Top Header: Live Load Board Title + Refresh + Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight">
            Live Load Board
          </h1>
          <button
            type="button"
            onClick={handleManualRefreshLoads}
            disabled={refreshingLoads}
            className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-white border border-slate-200 hover:border-[#F97316] text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all shadow-[0_2px_8px_rgba(15,23,42,0.04)]"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#F97316] ${refreshingLoads ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Tab Switcher (hidden while Active Trip Lock or Commission Lock is active) */}
        {!hasActiveTripLock && !hasCommissionLock && (
          <div className="flex items-center bg-white p-1.5 rounded-2xl border border-slate-100 text-xs font-bold shadow-[0_2px_12px_rgba(15,23,42,0.05)]">
            <button
              type="button"
              onClick={() => setActiveTab('available')}
              className={`min-h-[44px] px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 tabular-nums ${
                activeTab === 'available'
                  ? 'bg-[#F97316] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Open Loads ({openLoads.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('my_bids')}
              className={`min-h-[44px] px-4 py-2 rounded-xl transition-all cursor-pointer flex items-center gap-1.5 tabular-nums ${
                activeTab === 'my_bids'
                  ? 'bg-[#F97316] text-white shadow-sm'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>My Bids ({myBids.length})</span>
            </button>
          </div>
        )}
      </div>

      {feedbackMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Strict Compliance & Verification Status Banner */}
      {!partnerEligibility.isEligible && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-amber-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold text-[#0F172A] text-sm tracking-tight">Load Bidding Locked — Pending Admin Approval</span>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 font-bold uppercase text-[10px]">
                  {partnerEligibility.status.replace('_', ' ')}
                </span>
              </div>
              <p className="text-[#64748B] text-xs mt-1 leading-relaxed">
                {partnerEligibility.reason}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefreshApproval}
              disabled={isCheckingStatus}
              className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] font-bold text-xs flex items-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`} />
              <span>Check Status</span>
            </button>
            <button
              type="button"
              onClick={() => setIsOnboardingModalOpen(true)}
              className="min-h-[44px] px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-xs cursor-pointer active:scale-[0.98] transition-all"
            >
              Upload KYC Docs
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE TRIP LOCK BANNER + CARD: Hides New/Available Loads until POD photo + 4-digit Drop PIN are completed */}
      {hasActiveTripLock && (activeTripBooking || activeTripLoad) && (
        <section
          aria-label="Active Trip Lock"
          className="p-5 sm:p-6 rounded-2xl bg-white border border-orange-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-5"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
              <Lock className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-[#F97316] text-[11px] font-extrabold uppercase tracking-wide">
                  Active Trip Lock
                </span>
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-slate-100 text-[#0F172A] text-[11px] font-bold uppercase">
                  {activeTripStatus.replace(/_/g, ' ')}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight leading-snug">
                Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.
              </h2>
              <p className="text-xs text-[#64748B] leading-relaxed">
                New load listings and load acceptance stay locked while you have an ongoing trip. Upload the signed Proof of Delivery photo and verify the receiver&apos;s 4-digit Drop PIN to mark this trip delivered and unlock new loads.
              </p>
            </div>
          </div>

          <div className="p-4 sm:p-5 rounded-xl bg-slate-50 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/70">
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                  {activeTripBookingId ? `Trip #${activeTripBookingId.slice(-8).toUpperCase()}` : 'Assigned Load'}
                </span>
                <h3 className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight">
                  {(activeTripBooking?.pickup || activeTripLoad?.pickup)?.city}{' '}
                  <span className="text-[#F97316]">→</span>{' '}
                  {(activeTripBooking?.delivery || activeTripLoad?.delivery)?.city}
                </h3>
              </div>
              <div className="sm:text-right shrink-0">
                <span className="text-[11px] font-semibold text-[#64748B] block">Agreed Freight</span>
                <span className="text-lg font-extrabold text-emerald-700 tabular-nums">
                  ₹{Number(
                    activeTripBooking?.netDriverPayableInr ||
                      activeTripBooking?.totalAgreedAmountInr ||
                      activeTripLoad?.targetBudgetInr ||
                      0
                  ).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="text-xs text-[#64748B] flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold text-[#0F172A]">
                {(activeTripBooking?.goodsDescription || activeTripLoad?.goodsDescription || 'Commercial Freight')}
              </span>
              {(activeTripBooking?.weightKg || activeTripLoad?.weightKg) && (
                <span className="tabular-nums">
                  · {(((activeTripBooking?.weightKg || activeTripLoad?.weightKg) || 0) / 1000).toFixed(1)} Tons
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1 text-xs">
              <div className={`px-3.5 py-2.5 rounded-xl flex items-center gap-2 font-semibold ${
                activeTripHasPodPhoto
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-white text-[#0F172A] border border-slate-200/80'
              }`}>
                {activeTripHasPodPhoto ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <Camera className="w-4 h-4 text-[#F97316] shrink-0" />
                )}
                <span>{activeTripHasPodPhoto ? '1. POD Photo Uploaded' : '1. Upload Signed POD Photo'}</span>
              </div>

              <div className={`px-3.5 py-2.5 rounded-xl flex items-center gap-2 font-semibold ${
                activeTripPinVerified
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-white text-[#0F172A] border border-slate-200/80'
              }`}>
                {activeTripPinVerified ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <KeyRound className="w-4 h-4 text-[#F97316] shrink-0" />
                )}
                <span>{activeTripPinVerified ? '2. 4-Digit Drop PIN Verified' : '2. Enter 4-Digit Drop PIN'}</span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {activeTripBookingId ? (
              <button
                type="button"
                onClick={() => onViewTrip(activeTripBookingId)}
                className="w-full h-14 px-4 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <Truck className="w-5 h-5 shrink-0" />
                <span>Open Active Trip</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleManualRefreshLoads}
                disabled={refreshingLoads}
                className="w-full h-14 px-4 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
              >
                <RefreshCw className={`w-5 h-5 shrink-0 ${refreshingLoads ? 'animate-spin' : ''}`} />
                <span>Sync Active Trip</span>
              </button>
            )}

            <a
              href={buildTripPointMapsUrl(
                activeTripIsDropStage
                  ? activeTripBooking?.delivery || activeTripLoad?.delivery
                  : activeTripBooking?.pickup || activeTripLoad?.pickup
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-14 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all"
            >
              <Navigation className="w-5 h-5 text-[#F97316] shrink-0" />
              <span>{activeTripIsDropStage ? 'Navigate to Drop Location' : 'Navigate to Pickup'}</span>
            </a>
          </div>
        </section>
      )}

      {/* PENDING COMMISSION SUMMARY CARD (Shown when not already covered by hard Commission Lock) */}
      {!hasCommissionLock && (
        <PendingCommissionCard
          currentUser={liveUser}
          bookings={bookings}
          loads={loads}
        />
      )}

      {/* HARD COMMISSION LOCK: Completely blocks viewing/bidding on new loads when has_unpaid_commission = true */}
      {hasCommissionLock ? (
        <CommissionLockBanner
          currentUser={liveUser}
          onUnlocked={() => setLiveUser(logisticsStore.getUserById(currentUser.id) || liveUser)}
        />
      ) : hasActiveTripLock ? null : hasUnassignedFleetBlock ? (
        <div className="p-5 sm:p-6 rounded-2xl bg-white border border-amber-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-[#0F172A] tracking-tight">
                Assign a Verified Driver to Your Truck to View &amp; Bid on Loads
              </h3>
              <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                Unassigned fleet trucks remain marked Unavailable and cannot view or bid on freight loads. Open Fleet Management and link a verified driver using Driver Phone Lookup.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="min-h-[44px] px-5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold cursor-pointer active:scale-[0.98] transition-all"
          >
            Back to Desk &amp; Manage Fleet
          </button>
        </div>
      ) : (
      <>
      {/* TAB 1: AVAILABLE LOADS */}
      {activeTab === 'available' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0F172A]">
              <span className="inline-flex items-center gap-1.5">
                <SlidersHorizontal className="w-4 h-4 text-[#F97316]" />
                <span>Filter by Hub &amp; Vehicle</span>
              </span>
              {(selectedOrigin !== 'all' ||
                selectedDestination !== 'all' ||
                selectedVehicleType !== 'all' ||
                returnLoadCity !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrigin('all');
                    setSelectedDestination('all');
                    setSelectedVehicleType('all');
                    setReturnLoadCity('all');
                  }}
                  className="min-h-[36px] px-2 text-xs font-bold text-[#F97316] hover:text-[#EA580C] cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="text-[#64748B] font-semibold block mb-1 text-[11px]">Origin City</label>
                <select
                  value={selectedOrigin}
                  onChange={(e) => setSelectedOrigin(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-[#0F172A] font-medium focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none"
                >
                  <option value="all">All Origins</option>
                  <option value="Guwahati">Guwahati</option>
                  <option value="Dibrugarh">Dibrugarh</option>
                  <option value="Jorhat">Jorhat</option>
                  <option value="Tezpur">Tezpur</option>
                  <option value="Silchar">Silchar</option>
                  <option value="Agartala">Agartala</option>
                  <option value="Shillong">Shillong</option>
                  <option value="Dimapur">Dimapur</option>
                  <option value="Kolkata">Kolkata</option>
                </select>
              </div>

              <div>
                <label className="text-[#64748B] font-semibold block mb-1 text-[11px]">Destination City</label>
                <select
                  value={selectedDestination}
                  onChange={(e) => setSelectedDestination(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-[#0F172A] font-medium focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none"
                >
                  <option value="all">All Destinations</option>
                  <option value="Guwahati">Guwahati</option>
                  <option value="Dibrugarh">Dibrugarh</option>
                  <option value="Jorhat">Jorhat</option>
                  <option value="Tezpur">Tezpur</option>
                  <option value="Silchar">Silchar</option>
                  <option value="Agartala">Agartala</option>
                  <option value="Shillong">Shillong</option>
                  <option value="Dimapur">Dimapur</option>
                  <option value="Kolkata">Kolkata</option>
                </select>
              </div>

              <div>
                <label className="text-[#64748B] font-semibold block mb-1 text-[11px]">Vehicle Type</label>
                <select
                  value={selectedVehicleType}
                  onChange={(e) => setSelectedVehicleType(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-[#0F172A] font-medium focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none"
                >
                  <option value="all">All Vehicles</option>
                  <option value="tata_ace">Tata Ace (0.85T)</option>
                  <option value="bolero_pickup">Bolero Pickup (1.3T)</option>
                  <option value="eicher_14ft">Eicher 14ft (4T)</option>
                  <option value="eicher_17ft">Eicher 17ft (6.5T)</option>
                  <option value="truck_20ft">20ft Heavy (10T)</option>
                  <option value="container_32ft">32ft Container (15T)</option>
                </select>
              </div>

              <div>
                <label className="text-[#64748B] font-semibold block mb-1 text-[11px]">Return Load</label>
                <select
                  value={returnLoadCity}
                  onChange={(e) => setReturnLoadCity(e.target.value)}
                  className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-[#0F172A] font-medium focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none"
                >
                  <option value="all">Any Return</option>
                  <option value="Guwahati">Return to Guwahati</option>
                  <option value="Dibrugarh">Return to Dibrugarh</option>
                  <option value="Silchar">Return to Silchar</option>
                  <option value="Kolkata">Return to Kolkata</option>
                </select>
              </div>
            </div>
          </div>

          {/* Loads Cards */}
          <div className="space-y-3.5">
            {openLoads.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-2.5">
                <Package className="w-9 h-9 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-[#0F172A]">No matching open loads right now.</p>
                <p className="text-xs text-[#64748B]">New Northeast loads auto-refresh every 20 seconds.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrigin('all');
                    setSelectedDestination('all');
                    setSelectedVehicleType('all');
                    setReturnLoadCity('all');
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-orange-50 text-xs font-bold text-[#F97316] hover:bg-orange-100 cursor-pointer transition"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              openLoads.map((load) => {
                const existingBid = myBids.find((b) => b.loadId === load.id && b.status !== 'withdrawn');
                const weightTons = (load.weightKg / 1000).toFixed(1);
                const formattedTruck = load.requiredVehicleCategory.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

                return (
                <article
                  key={load.id}
                  className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] hover:border-orange-200 transition space-y-4 text-[#0F172A]"
                >
                  {/* Route Header & Freight Payout */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-extrabold text-lg sm:text-xl text-[#0F172A] tracking-tight leading-snug">
                          {load.pickup.city} <span className="text-[#F97316]">→</span> {load.delivery.city}
                        </h3>
                        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[#64748B] text-xs tabular-nums font-semibold">
                          {load.estimatedDistanceKm} km
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#64748B] font-medium">
                        <span className="font-semibold text-[#0F172A]">
                          {formattedTruck} · <span className="tabular-nums">{weightTons}</span> Tons
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{load.goodsDescription || load.goodsCategory}</span>
                        {load.specialRequirements.coveredTruck && (
                          <span className="px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-700 font-semibold text-[11px]">
                            Tarpaulin Required
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] tabular-nums text-slate-400">
                        Posted {formatIstDateTime(load.createdAt)}
                      </div>
                    </div>

                    <div className="sm:text-right shrink-0 pt-1 sm:pt-0">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#64748B] block">
                        Freight Payout
                      </span>
                      <span className="text-xl sm:text-2xl font-extrabold text-emerald-700 tabular-nums">
                        {load.targetBudgetInr ? `₹${load.targetBudgetInr.toLocaleString('en-IN')}` : 'Open Bidding'}
                      </span>
                    </div>
                  </div>

                  {/* Submitted Quote & Pending Status Strip */}
                  {existingBid && (
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-slate-50 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[#64748B] font-semibold">Your Submitted Quote:</span>
                        <span className="tabular-nums font-extrabold text-emerald-700 text-sm">
                          ₹{existingBid.quoteAmountInr.toLocaleString('en-IN')}
                        </span>
                        {existingBid.counterOfferAmountInr && (
                          <span className="text-xs text-amber-800 tabular-nums font-semibold">
                            (Counter: ₹{existingBid.counterOfferAmountInr.toLocaleString('en-IN')})
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-bold">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Pending Shipper Review</span>
                      </span>
                    </div>
                  )}

                  {/* Primary Thumb-Friendly Driver Actions */}
                  {existingBid ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled
                        className="flex-1 sm:flex-none min-h-[48px] px-4 py-2.5 rounded-2xl bg-emerald-50 text-emerald-700 font-bold text-sm flex items-center justify-center gap-2 cursor-not-allowed"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span>Quotation Submitted</span>
                      </button>
                      {existingBid.status === 'submitted' && (
                        <button
                          type="button"
                          onClick={() => handleOpenRevise(existingBid)}
                          className="min-h-[48px] px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-all cursor-pointer"
                          title="Update quotation amount"
                        >
                          <Edit3 className="w-4 h-4 text-[#F97316]" />
                          <span>Revise Quote</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleInstantAcceptLoad(load)}
                        disabled={acceptingLoadId === load.id}
                        className="w-full h-13 px-4 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold text-sm sm:text-base transition-all flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60 tabular-nums"
                      >
                        <Zap className="w-4 h-4" />
                        <span>
                          {acceptingLoadId === load.id
                            ? 'Assigning Load...'
                            : load.targetBudgetInr
                            ? `Accept Load · ₹${load.targetBudgetInr.toLocaleString('en-IN')}`
                            : 'Accept Load'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenBidModal(load)}
                        className="w-full h-13 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] font-bold text-sm sm:text-base transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Send className="w-4 h-4 text-[#F97316]" />
                        <span>Place Bid</span>
                      </button>
                    </div>
                  )}
                </article>
              );
            })
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MY SUBMITTED BIDS */}
      {activeTab === 'my_bids' && (
        <div className="space-y-3.5">
          {myBids.length === 0 ? (
            <div className="p-8 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-2.5">
              <Send className="w-9 h-9 text-slate-400 mx-auto" />
              <p className="text-sm font-bold text-[#0F172A]">You haven't submitted any quotations yet.</p>
              <button
                type="button"
                onClick={() => setActiveTab('available')}
                className="min-h-[44px] px-4 rounded-xl bg-orange-50 text-xs font-bold text-[#F97316] hover:bg-orange-100 cursor-pointer transition"
              >
                Browse available loads
              </button>
            </div>
          ) : (
            myBids.map((bid) => {
              const matchedLoad = loads.find((l) => l.id === bid.loadId);
              const isAwarded = bid.status === 'accepted';

              return (
                <div
                  key={bid.id}
                  className={`p-4 sm:p-5 rounded-2xl bg-white border shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3.5 transition ${
                    isAwarded
                      ? 'border-emerald-200 ring-1 ring-emerald-500/20'
                      : 'border-slate-100'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-base text-[#0F172A] tracking-tight">
                          {matchedLoad ? (
                            <>
                              {matchedLoad.pickup.city} <span className="text-[#F97316]">→</span> {matchedLoad.delivery.city}
                            </>
                          ) : (
                            `Load #${bid.loadId.slice(-6)}`
                          )}
                        </span>
                        <span className={`text-[11px] px-3 py-0.5 rounded-full font-bold uppercase ${
                          isAwarded
                            ? 'bg-emerald-50 text-emerald-700'
                            : bid.status === 'rejected'
                            ? 'bg-rose-50 text-rose-700'
                            : bid.status === 'withdrawn'
                            ? 'bg-slate-100 text-slate-600'
                            : 'bg-amber-50 text-amber-800'
                        }`}>
                          {isAwarded ? 'Awarded & Booked' : bid.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B] mt-1">
                        Vehicle: <span className="font-semibold text-[#0F172A] tabular-nums">{bid.vehicleRegNumber}</span> ({bid.vehicleCategory}) · Quoted:{' '}
                        <span className="tabular-nums">{formatIstDateTime(bid.createdAt)}</span>
                      </p>
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <span className="text-[11px] font-semibold text-[#64748B] block">Your Quote Amount</span>
                      <span className="text-lg font-extrabold text-[#F97316] tabular-nums">
                        ₹{bid.quoteAmountInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs pt-0.5">
                    <span className="text-xs text-[#64748B] truncate">
                      {bid.notes || 'Standard highway transit commitment.'}
                    </span>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {bid.status === 'submitted' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenRevise(bid)}
                            className="min-h-[44px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#F97316]" />
                            <span>Revise Quote</span>
                          </button>

                          {confirmWithdrawQuoteId === bid.id ? (
                            <div className="flex items-center gap-1.5 bg-rose-50 px-2.5 py-1.5 rounded-xl">
                              <span className="text-[11px] text-rose-700 font-bold">Withdraw?</span>
                              <button
                                type="button"
                                onClick={() => handleWithdrawBid(bid.id)}
                                className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer"
                              >
                                Yes
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmWithdrawQuoteId(null)}
                                className="min-h-[36px] px-3 rounded-lg bg-white text-[#0F172A] text-xs font-semibold cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmWithdrawQuoteId(bid.id)}
                              className="min-h-[44px] px-3.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Withdraw</span>
                            </button>
                          )}
                        </>
                      )}

                      {isAwarded && (
                        <div className="flex flex-wrap items-center gap-2">
                          {matchedLoad && (
                            <a
                              href={buildPickupGoogleMapsUrl(matchedLoad)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => {
                                if (matchedLoad.assignedBookingId) {
                                  onViewTrip(matchedLoad.assignedBookingId);
                                }
                              }}
                              className="min-h-[44px] px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-[0.98] transition-all"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              <span>Go to Pickup &amp; Navigate</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (matchedLoad?.assignedBookingId) {
                                onViewTrip(matchedLoad.assignedBookingId);
                              } else {
                                onViewTrip('booking_01');
                              }
                            }}
                            className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-[0.98] transition-all"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Open Active Trip</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
      </>
      )}

      {/* BOTTOM SHEET: SUBMIT FREIGHT BID */}
      <BottomSheet
        isOpen={Boolean(activeBidLoad)}
        onClose={() => setActiveBidLoad(null)}
        asForm
        onSubmit={handleSubmitBid}
        preventBackdropClose={isSubmittingBid}
        icon={<Send className="w-5 h-5" />}
        title="Submit Freight Quotation"
        subtitle={
          activeBidLoad
            ? `${activeBidLoad.pickup.city} → ${activeBidLoad.delivery.city} (${activeBidLoad.estimatedDistanceKm} km)`
            : undefined
        }
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveBidLoad(null)}
              disabled={isSubmittingBid}
              className="min-h-[48px] px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-sm font-bold cursor-pointer disabled:opacity-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmittingBid}
              className="flex-1 min-h-[48px] px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              {isSubmittingBid ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting...</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Submit Quotation</span>
                </>
              )}
            </button>
          </div>
        }
      >
        {activeBidLoad && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">
                Select Dispatched Vehicle
              </label>
              <select
                value={bidVehicleId}
                onChange={(e) => setBidVehicleId(e.target.value)}
                className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-[#0F172A] font-medium focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registrationNumber} - {v.modelName} ({v.capacityKg} kg)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">
                Your Quoted Total Freight Amount (₹)
              </label>
              <input
                type="number"
                min={100}
                value={bidAmount}
                onChange={(e) => setBidAmount(Number(e.target.value))}
                className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-lg font-extrabold text-[#0F172A] tabular-nums focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none"
                required
              />
              <div className="text-[11px] text-[#64748B] mt-1.5 flex flex-wrap justify-between gap-2 tabular-nums">
                <span>Shipper Target: ₹{activeBidLoad.targetBudgetInr?.toLocaleString('en-IN') || 'Open'}</span>
                <span className="font-semibold text-emerald-700">
                  Net to You: ~₹{Math.round(bidAmount * 0.95).toLocaleString('en-IN')} (5% fee)
                </span>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">
                Pickup Readiness Commitment
              </label>
              <input
                type="text"
                value={bidPickupTime}
                onChange={(e) => setBidPickupTime(e.target.value)}
                className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-[#0F172A] focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none"
                required
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">
                Transporter Notes for Shipper
              </label>
              <textarea
                rows={2}
                value={bidNotes}
                onChange={(e) => setBidNotes(e.target.value)}
                className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-[#0F172A] focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none"
              />
            </div>
          </div>
        )}
      </BottomSheet>

      {/* BOTTOM SHEET: REVISE FREIGHT BID */}
      <BottomSheet
        isOpen={Boolean(reviseQuoteTarget)}
        onClose={() => setReviseQuoteTarget(null)}
        asForm
        onSubmit={handleSaveRevision}
        icon={<Edit3 className="w-5 h-5" />}
        title="Revise Submitted Quotation"
        subtitle="Update your price before the shipper awards the contract"
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setReviseQuoteTarget(null)}
              className="min-h-[48px] px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-sm font-bold cursor-pointer transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[48px] px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold cursor-pointer transition-all"
            >
              Save Revised Quotation
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs font-bold text-[#0F172A] block mb-1.5">
              New Total Freight Amount (₹)
            </label>
            <input
              type="number"
              min={100}
              value={revisedAmount}
              onChange={(e) => setRevisedAmount(Number(e.target.value))}
              className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-lg font-extrabold text-[#0F172A] tabular-nums focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none"
              required
            />
            <span className="text-xs text-emerald-700 font-semibold mt-1.5 block tabular-nums">
              Net to Partner: ~₹{Math.round(revisedAmount * 0.95).toLocaleString('en-IN')}
            </span>
          </div>

          <div>
            <label className="text-xs font-bold text-[#0F172A] block mb-1.5">
              Updated Notes for Shipper
            </label>
            <textarea
              rows={2}
              value={revisedNotes}
              onChange={(e) => setRevisedNotes(e.target.value)}
              className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-[#0F172A] focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none"
            />
          </div>
        </div>
      </BottomSheet>

      {/* Partner Onboarding & KYC Modal */}
      {isOnboardingModalOpen && (
        <PartnerOnboardingModal
          currentUser={currentUser}
          isOpen={true}
          onClose={() => setIsOnboardingModalOpen(false)}
          onSuccess={() => {
            setIsOnboardingModalOpen(false);
            setFeedbackMessage('Application submitted! Compliance desk will review your documents shortly.');
          }}
        />
      )}
    </div>
  );
};
