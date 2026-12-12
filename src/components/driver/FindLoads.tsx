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
  RefreshCw
} from 'lucide-react';
import { CommercialVehicle, LoadItem, Quotation, User, VehicleCategoryType } from '../../types';
import { logisticsStore } from '../../services/store';
import { PartnerOnboardingModal } from '../partner/PartnerOnboardingModal';
import { CommissionLockBanner } from './CommissionLockBanner';
import { showToast } from '../shared/Toast';
import {
  applyClientSeo,
  buildClientFreightDirectoryJsonLd,
  loadItemToPublicFreight
} from '../../utils/seo';
import { formatIstDateTime } from '../../utils/dateTime';
import { dedupeById } from '../../utils/idempotency';
import { isLoadOrBookingCancelled } from '../../utils/loadCancellation';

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

  const hasCommissionLock = Boolean(liveUser.hasUnpaidCommission);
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
      {/* Immediate Post-Accept "Go to Pickup & Navigate" Action Sheet */}
      {acceptedTripPrompt && (
        <div className="p-5 rounded-2xl bg-[#0B1120] text-white border-2 border-[#10B981] shadow-xl space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#10B981]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Load Accepted &amp; Assigned!</span>
              </div>
              <h2 className="text-lg sm:text-xl font-extrabold text-white">
                {acceptedTripPrompt.load.pickup.city} → {acceptedTripPrompt.load.delivery.city}
              </h2>
              <p className="text-xs text-slate-300">
                Pickup: {acceptedTripPrompt.load.pickup.address}, {acceptedTripPrompt.load.pickup.city}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAcceptedTripPrompt(null)}
              className="text-slate-400 hover:text-white text-sm font-bold px-2 py-1 cursor-pointer"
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
              className="w-full h-14 px-4 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-base flex items-center justify-center gap-2 shadow-lg shadow-orange-500/25 transition"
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
              className="w-full h-14 px-4 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Truck className="w-5 h-5 shrink-0" />
              <span>Open Active Trip Console</span>
            </button>
          </div>
        </div>
      )}

      {/* Top Header: Live Load Board Title + Refresh + Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-lg sm:text-xl font-extrabold text-[#0B1120] tracking-tight">
            Live Load Board
          </h1>
          <button
            type="button"
            onClick={handleManualRefreshLoads}
            disabled={refreshingLoads}
            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-[#F97316] text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#F97316] ${refreshingLoads ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('available')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'available'
                ? 'bg-[#0B1120] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0B1120]'
            }`}
          >
            <Package className="w-3.5 h-3.5" />
            <span>Open Loads ({openLoads.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('my_bids')}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg transition cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'my_bids'
                ? 'bg-[#0B1120] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#0B1120]'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>My Bids ({myBids.length})</span>
          </button>
        </div>
      </div>

      {feedbackMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-950/90 text-emerald-200 border border-emerald-800 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      {/* Strict Compliance & Verification Status Banner */}
      {!partnerEligibility.isEligible && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50 border-2 border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-sm">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-black text-[#171318] text-sm">Load Bidding Locked — Pending Admin Approval</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-950 font-black uppercase text-[10px]">
                  {partnerEligibility.status.replace('_', ' ')}
                </span>
              </div>
              <p className="text-amber-950/90 text-[11px] mt-1 leading-relaxed">
                {partnerEligibility.reason}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefreshApproval}
              disabled={isCheckingStatus}
              className="px-3 py-2 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`} />
              <span>Check Status</span>
            </button>
            <button
              type="button"
              onClick={() => setIsOnboardingModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-[#E83E83] hover:bg-[#D62D72] text-white font-extrabold text-xs cursor-pointer"
            >
              Upload KYC Docs
            </button>
          </div>
        </div>
      )}

      {/* HARD COMMISSION LOCK: Completely blocks viewing/bidding on new loads when has_unpaid_commission = true */}
      {hasCommissionLock ? (
        <CommissionLockBanner
          currentUser={liveUser}
          onUnlocked={() => setLiveUser(logisticsStore.getUserById(currentUser.id) || liveUser)}
        />
      ) : hasUnassignedFleetBlock ? (
        <div className="p-6 rounded-3xl bg-amber-50 border-2 border-amber-300 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#171318]">
                Assign a Verified Driver to Your Truck to View &amp; Bid on Loads
              </h3>
              <p className="text-xs text-amber-950/90 mt-1 leading-relaxed">
                Unassigned fleet trucks remain marked Unavailable and cannot view or bid on freight loads. Open Fleet Management and link a verified driver using Driver Phone Lookup.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2.5 rounded-xl bg-[#171318] hover:bg-black text-white text-xs font-bold cursor-pointer"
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
          <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs font-bold text-[#0B1120]">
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
                  className="text-xs font-bold text-[#F97316] hover:underline cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <label className="text-slate-500 font-semibold block mb-1 text-[11px]">Origin City</label>
                <select
                  value={selectedOrigin}
                  onChange={(e) => setSelectedOrigin(e.target.value)}
                  className="w-full h-11 bg-[#F8FAFC] border border-slate-300 rounded-xl px-2.5 text-[#0B1120] font-medium focus:outline-none focus:border-[#F97316]"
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
                <label className="text-slate-500 font-semibold block mb-1 text-[11px]">Destination City</label>
                <select
                  value={selectedDestination}
                  onChange={(e) => setSelectedDestination(e.target.value)}
                  className="w-full h-11 bg-[#F8FAFC] border border-slate-300 rounded-xl px-2.5 text-[#0B1120] font-medium focus:outline-none focus:border-[#F97316]"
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
                <label className="text-slate-500 font-semibold block mb-1 text-[11px]">Vehicle Type</label>
                <select
                  value={selectedVehicleType}
                  onChange={(e) => setSelectedVehicleType(e.target.value)}
                  className="w-full h-11 bg-[#F8FAFC] border border-slate-300 rounded-xl px-2.5 text-[#0B1120] font-medium focus:outline-none focus:border-[#F97316]"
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
                <label className="text-slate-500 font-semibold block mb-1 text-[11px]">Return Load</label>
                <select
                  value={returnLoadCity}
                  onChange={(e) => setReturnLoadCity(e.target.value)}
                  className="w-full h-11 bg-[#F8FAFC] border border-slate-300 rounded-xl px-2.5 text-[#0B1120] font-medium focus:outline-none focus:border-[#F97316]"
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
          <div className="space-y-3">
            {openLoads.length === 0 ? (
              <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center space-y-2.5">
                <Package className="w-9 h-9 text-slate-400 mx-auto" />
                <p className="text-sm font-bold text-[#0B1120]">No matching open loads right now.</p>
                <p className="text-xs text-slate-500">New Northeast loads auto-refresh every 20 seconds.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrigin('all');
                    setSelectedDestination('all');
                    setSelectedVehicleType('all');
                    setReturnLoadCity('all');
                  }}
                  className="text-xs font-bold text-[#F97316] hover:underline cursor-pointer"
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
                  className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 hover:border-[#F97316]/60 transition shadow-xs space-y-4 text-[#0B1120]"
                >
                  {/* Route Header & Freight Payout */}
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3.5 border-b border-slate-100">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-extrabold text-lg sm:text-xl text-[#0B1120] tracking-tight leading-snug">
                          {load.pickup.city} <span className="text-[#F97316]">→</span> {load.delivery.city}
                        </h3>
                        <span className="text-xs font-mono tabular-nums font-semibold text-slate-500">
                          · {load.estimatedDistanceKm} km
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 font-medium">
                        <span className="font-semibold text-[#0B1120]">
                          {formattedTruck} · {weightTons} Tons
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{load.goodsDescription || load.goodsCategory}</span>
                        {load.specialRequirements.coveredTruck && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-700 font-semibold">Tarpaulin Required</span>
                          </>
                        )}
                      </div>

                      <div className="text-[11px] font-mono text-slate-400">
                        Posted {formatIstDateTime(load.createdAt)}
                      </div>
                    </div>

                    <div className="sm:text-right shrink-0 pt-1 sm:pt-0">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 block">
                        Freight Payout
                      </span>
                      <span className="text-xl sm:text-2xl font-extrabold text-emerald-700 font-mono tabular-nums">
                        {load.targetBudgetInr ? `₹${load.targetBudgetInr.toLocaleString('en-IN')}` : 'Open Bidding'}
                      </span>
                    </div>
                  </div>

                  {/* Submitted Quote & Pending Status Strip */}
                  {existingBid && (
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-slate-700 font-semibold">Your Submitted Quote:</span>
                        <span className="font-mono tabular-nums font-extrabold text-emerald-700 text-sm">
                          ₹{existingBid.quoteAmountInr.toLocaleString('en-IN')}
                        </span>
                        {existingBid.counterOfferAmountInr && (
                          <span className="text-xs text-amber-700 font-mono font-semibold">
                            (Counter: ₹{existingBid.counterOfferAmountInr.toLocaleString('en-IN')})
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700">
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
                        className="flex-1 sm:flex-none min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-sm flex items-center justify-center gap-2 cursor-not-allowed"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
                        <span>Quotation Submitted</span>
                      </button>
                      {existingBid.status === 'submitted' && (
                        <button
                          type="button"
                          onClick={() => handleOpenRevise(existingBid)}
                          className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1120] font-bold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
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
                        className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] text-white font-bold text-base transition flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 cursor-pointer disabled:opacity-60"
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
                        className="w-full min-h-[50px] px-4 py-3 rounded-xl bg-[#0B1120] hover:bg-slate-800 active:scale-[0.99] text-white font-bold text-base transition flex items-center justify-center gap-2 cursor-pointer"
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
        <div className="space-y-3">
          {myBids.length === 0 ? (
            <div className="p-8 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-2">
              <Send className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-xs font-semibold text-slate-300">You haven't submitted any quotations yet.</p>
              <button
                onClick={() => setActiveTab('available')}
                className="text-xs text-amber-400 hover:underline"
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
                  className={`p-4 rounded-2xl border transition shadow-md space-y-3 ${
                    isAwarded
                      ? 'bg-emerald-950/20 border-emerald-500/50 ring-1 ring-emerald-500/30'
                      : 'bg-slate-900 border-slate-800'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-800">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">
                          {matchedLoad ? `${matchedLoad.pickup.city} → ${matchedLoad.delivery.city}` : `Load #${bid.loadId.slice(-6)}`}
                        </span>
                        <span className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                          isAwarded
                            ? 'bg-emerald-500 text-slate-950'
                            : bid.status === 'rejected'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            : bid.status === 'withdrawn'
                            ? 'bg-slate-800 text-slate-400'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        }`}>
                          {isAwarded ? '🏆 Awarded & Booked' : bid.status}
                        </span>

                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Vehicle: {bid.vehicleRegNumber} ({bid.vehicleCategory}) • Quoted: <span className="font-mono text-slate-300">{formatIstDateTime(bid.createdAt)}</span>
                      </p>
                    </div>

                    <div className="text-left sm:text-right">
                      <span className="text-[10px] text-slate-400 block">Your Quote Amount</span>
                      <span className="text-base font-black text-amber-400 font-mono">
                        ₹{bid.quoteAmountInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  {/* Actions Bar */}
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span className="text-[11px] text-slate-400 truncate max-w-xs">
                      {bid.notes || 'Standard highway transit commitment.'}
                    </span>

                    <div className="flex items-center gap-2 shrink-0">
                      {bid.status === 'submitted' && (
                        <>
                          <button
                            onClick={() => handleOpenRevise(bid)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                            <span>Revise Quote</span>
                          </button>

                          {confirmWithdrawQuoteId === bid.id ? (
                            <div className="flex items-center gap-1 bg-rose-950/90 border border-rose-700 px-2 py-1 rounded-lg">
                              <span className="text-[10px] text-rose-200 font-semibold">Withdraw?</span>
                              <button
                                onClick={() => handleWithdrawBid(bid.id)}
                                className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Yes
                              </button>
                              <button
                                onClick={() => setConfirmWithdrawQuoteId(null)}
                                className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] cursor-pointer"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => setConfirmWithdrawQuoteId(bid.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60 text-xs font-semibold flex items-center gap-1 cursor-pointer"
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
                              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-xs flex items-center gap-1.5 shadow-sm"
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
                            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer active:scale-95"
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

      {/* MODAL: SUBMIT FREIGHT BID */}
      {activeBidLoad && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/85 backdrop-blur-sm overflow-y-auto">
          <form
            onSubmit={handleSubmitBid}
            className="bg-slate-900 border border-slate-700 rounded-2xl p-5 max-w-md w-full shadow-2xl space-y-4 my-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white">Submit Freight Quotation</h3>
                <p className="text-[11px] text-slate-400">
                  {activeBidLoad.pickup.city} → {activeBidLoad.delivery.city} ({activeBidLoad.estimatedDistanceKm} km)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveBidLoad(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1">Select Dispatched Vehicle</label>
              <select
                value={bidVehicleId}
                onChange={(e) => setBidVehicleId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
              >
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registrationNumber} - {v.modelName} ({v.capacityKg} kg capacity)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1">
                Your Quoted Total Freight Amount (₹)
              </label>
              <input
                type="number"
                min={100}
                value={bidAmount}
                onChange={(e) => setBidAmount(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base font-bold text-amber-400 font-mono focus:outline-none focus:border-amber-500"
                required
              />
              <div className="text-[11px] text-slate-400 mt-1 flex justify-between">
                <span>Shipper Target: ₹{activeBidLoad.targetBudgetInr?.toLocaleString('en-IN') || 'Open'}</span>
                <span>Net to Driver: ~₹{Math.round(bidAmount * 0.95).toLocaleString('en-IN')} (5% platform fee)</span>
              </div>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1">Pickup Readiness Commitment</label>
              <input
                type="text"
                value={bidPickupTime}
                onChange={(e) => setBidPickupTime(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                required
              />
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1">Transporter Notes for Shipper</label>
              <textarea
                rows={2}
                value={bidNotes}
                onChange={(e) => setBidNotes(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setActiveBidLoad(null)}
                disabled={isSubmittingBid}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmittingBid}
                className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-amber-500/50 disabled:cursor-not-allowed text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/20 flex items-center gap-2 cursor-pointer"
              >
                {isSubmittingBid ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                    <span>Submitting Quotation...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Submit Quotation</span>
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL: REVISE FREIGHT BID */}
      {reviseQuoteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/85 backdrop-blur-sm overflow-y-auto">
          <form
            onSubmit={handleSaveRevision}
            className="bg-slate-900 border border-slate-700 rounded-2xl p-5 max-w-md w-full shadow-2xl space-y-4 my-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-white">Revise Submitted Quotation</h3>
                <p className="text-[11px] text-slate-400">
                  Update your price before the shipper awards the contract
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReviseQuoteTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1">
                New Total Freight Amount (₹)
              </label>
              <input
                type="number"
                min={100}
                value={revisedAmount}
                onChange={(e) => setRevisedAmount(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-base font-bold text-amber-400 font-mono focus:outline-none focus:border-amber-500"
                required
              />
              <span className="text-[11px] text-slate-400 mt-1 block">
                Net to Driver: ~₹{Math.round(revisedAmount * 0.95).toLocaleString('en-IN')}
              </span>
            </div>

            <div>
              <label className="text-xs text-slate-400 block mb-1">Updated Notes for Shipper</label>
              <textarea
                rows={2}
                value={revisedNotes}
                onChange={(e) => setRevisedNotes(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setReviseQuoteTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-750 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shadow-lg shadow-amber-500/20 cursor-pointer"
              >
                Save Revised Quotation
              </button>
            </div>
          </form>
        </div>
      )}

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
