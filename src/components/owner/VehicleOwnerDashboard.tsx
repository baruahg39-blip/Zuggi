import React, { useState, useEffect, useMemo } from 'react';
import {
  Truck,
  Search,
  IndianRupee,
  Layers,
  Send,
  CheckCircle2,
  Clock,
  ShieldCheck,
  UserCheck,
  Plus,
  ArrowRight,
  Phone,
  Calendar,
  AlertCircle,
  FileText,
  Building2,
  Navigation,
  Download,
  Trash2,
  MapPin,
  ChevronRight,
  Zap,
  Lock,
  RefreshCw
} from 'lucide-react';
import { Booking, CommercialVehicle, LoadItem, Quotation, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { showToast } from '../shared/Toast';
import { PartnerOnboardingModal } from '../partner/PartnerOnboardingModal';
import { PartnerPerformanceSection } from '../trust/PartnerPerformanceSection';
import { PartnerCommissionWallet } from '../driver/PartnerCommissionWallet';
import { CommissionTermsModal } from '../commission/CommissionTermsModal';
import { commissionClient, type CommissionAccessStatus } from '../../services/commissionClient';
import { PartnerVerificationDocumentsPanel } from '../kyc/PartnerVerificationDocumentsPanel';
import { kycClient, type KycEligibilityResult } from '../../services/kycClient';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import {
  isBookingAssignedToPartner,
  isTripActiveOrAwaitingCompletion
} from '../../utils/partnerAssignment';
import {
  extractCancellationMetadata,
  isLoadOrBookingCancelled
} from '../../utils/loadCancellation';
import {
  formatVehicleNumberDisplay,
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../../utils/vehicleNumber';
import { BottomSheet } from '../shared/BottomSheet';

interface VehicleOwnerDashboardProps {
  currentUser: User;
  onNavigateToTrip?: (bookingId: string) => void;
  onOpenSupport?: (loadId?: string) => void;
  onViewInvoice?: (bookingId: string) => void;
}

export const VehicleOwnerDashboard: React.FC<VehicleOwnerDashboardProps> = ({
  currentUser,
  onNavigateToTrip,
  onOpenSupport,
  onViewInvoice
}) => {
  const [activeTab, setActiveTab] = useState<'find_loads' | 'vehicles' | 'bids' | 'bookings' | 'earnings' | 'drivers' | 'performance' | 'commissions' | 'verification_docs'>('find_loads');
  const [commissionAccess, setCommissionAccess] = useState<CommissionAccessStatus | null>(null);
  const [kycEligibility, setKycEligibility] = useState<KycEligibilityResult | null>(null);
  const [pendingCommissionLoad, setPendingCommissionLoad] = useState<LoadItem | null>(null);
  const [vehicles, setVehicles] = useState<CommercialVehicle[]>([]);
  const [loads, setLoads] = useState<LoadItem[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);

  // Bidding modal
  const [selectedLoad, setSelectedLoad] = useState<LoadItem | null>(null);
  const [bidAmount, setBidAmount] = useState<number>(0);
  const [bidVehicleId, setBidVehicleId] = useState<string>('');
  const [bidSuccessMessage, setBidSuccessMessage] = useState<string | null>(null);

  // Add vehicle modal
  const [showAddVehicleModal, setShowAddVehicleModal] = useState(false);
  const [newRegNumber, setNewRegNumber] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newCapacity, setNewCapacity] = useState('4500');
  const [newPermit, setNewPermit] = useState<'state' | 'national' | 'all_northeast'>('all_northeast');

  // Search in find loads
  const [originFilter, setOriginFilter] = useState('all');
  const [destFilter, setDestFilter] = useState('all');

  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [partnerEligibility, setPartnerEligibility] = useState(() =>
    logisticsStore.checkPartnerBookingEligibility(currentUser.id)
  );
  const [liveUser, setLiveUser] = useState<User>(currentUser);
  const [editingBank, setEditingBank] = useState(false);
  const [bankForm, setBankForm] = useState({
    accountHolderName: currentUser.bankDetails?.accountHolderName || currentUser.name || '',
    bankName: currentUser.bankDetails?.bankName || '',
    accountNumber: currentUser.bankDetails?.accountNumber || '',
    ifscCode: currentUser.bankDetails?.ifscCode || '',
    upiId: currentUser.bankDetails?.upiId || '',
    pan: currentUser.pan || ''
  });

  const handleSaveBankDetails = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = logisticsStore.updateUserBankDetails(currentUser.id, bankForm, bankForm.pan);
    if (updated) {
      setLiveUser(updated);
      setEditingBank(false);
      setBidSuccessMessage('Bank & UPI payout details saved and synced!');
      setTimeout(() => setBidSuccessMessage(null), 4000);
    }
  };

  useEffect(() => {
    const update = () => {
      const freshUser = logisticsStore.getUserById(currentUser.id) || logisticsStore.getCurrentUser() || currentUser;
      setLiveUser(freshUser);
      setPartnerEligibility(logisticsStore.checkPartnerBookingEligibility(currentUser.id));
      setVehicles(
        logisticsStore.getVehicles().filter(
          (v) =>
            v.ownerId === currentUser.id ||
            v.assignedDriverId === currentUser.id ||
            (currentUser.businessName && v.transporterName === currentUser.businessName) ||
            v.transporterName === currentUser.name
        )
      );
      const allLoads = logisticsStore.getLoads();
      const loadById = new Map(allLoads.map((l) => [l.id, l]));
      setLoads(allLoads);
      setQuotations(logisticsStore.getQuotations().filter((q) => q.transporterId === currentUser.id));
      setBookings(
        logisticsStore
          .getBookings()
          .filter((b) => isBookingAssignedToPartner(b, loadById.get(b.loadId), freshUser))
      );
    };
    update();
    logisticsStore.refreshPartnerVerificationStatus(currentUser).then(() => update());
    const unsub = logisticsStore.subscribe(update);
    const poll = window.setInterval(() => {
      void logisticsStore.forceLiveRefresh();
    }, 12_000);
    const handleFocus = () => {
      if (document.visibilityState === 'hidden') return;
      void logisticsStore.forceLiveRefresh();
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      unsub();
      window.clearInterval(poll);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [currentUser.id, currentUser.businessName, currentUser.name]);

  const originCities = useMemo(() => {
    return Array.from(
      new Set(
        loads
          .filter((l) => l.status === 'posted' || l.status === 'bidding')
          .map((l) => l.pickup?.city)
          .filter(Boolean)
      )
    ).sort();
  }, [loads]);

  const destCities = useMemo(() => {
    return Array.from(
      new Set(
        loads
          .filter((l) => l.status === 'posted' || l.status === 'bidding')
          .map((l) => l.delivery?.city)
          .filter(Boolean)
      )
    ).sort();
  }, [loads]);

  // Open loads (strictly exclude cancelled loads)
  const availableLoads = useMemo(() => {
    return loads.filter((l) => {
      if (l.isBlocked || isLoadOrBookingCancelled(l, null)) return false;
      const st = String(l.status || '').toLowerCase();
      if (st !== 'posted' && st !== 'bidding') return false;
      if (originFilter !== 'all' && l.pickup.city.toLowerCase() !== originFilter.toLowerCase()) return false;
      if (destFilter !== 'all' && l.delivery.city.toLowerCase() !== destFilter.toLowerCase()) return false;
      return true;
    });
  }, [loads, originFilter, destFilter]);

  const loadById = useMemo(() => new Map(loads.map((l) => [l.id, l])), [loads]);

  // Financial summary
  const completedBookings = bookings.filter(
    (b) => !isLoadOrBookingCancelled(loadById.get(b.loadId), b) && (b.status === 'completed' || b.status === 'delivered')
  );
  const totalEarnings = completedBookings.reduce((sum, b) => sum + (b.netDriverPayableInr || 0), 0);
  const activeTrips = bookings.filter((b) =>
    isTripActiveOrAwaitingCompletion(b, loadById.get(b.loadId))
  );

  const handleRefreshApproval = async () => {
    setIsCheckingStatus(true);
    try {
      const status = await logisticsStore.refreshPartnerVerificationStatus(currentUser);
      setPartnerEligibility(logisticsStore.checkPartnerBookingEligibility(currentUser.id));
      if (status.isVerified) {
        showToast('Account verified & approved! You can now bid on and accept loads.', 'success');
      } else {
        showToast('Still pending Admin verification & approval.', 'info');
      }
    } finally {
      setIsCheckingStatus(false);
    }
  };

  // Submit quotation
  const handlePlaceBid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoad || bidAmount <= 0) return;

    if (activeTrips.length > 0) {
      showToast('Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.', 'error');
      setSelectedLoad(null);
      return;
    }

    if (!partnerEligibility.isEligible) {
      showToast(`Pending Admin approval: ${partnerEligibility.reason}`, 'error');
      setSelectedLoad(null);
      setIsOnboardingOpen(true);
      return;
    }

    if (kycBlockedForNewLoads) {
      showToast(kycBlockReason, 'error');
      setSelectedLoad(null);
      setActiveTab('verification_docs');
      return;
    }

    if (commissionAccess?.isRestricted) {
      showToast('New load bidding paused due to overdue Zuggi commission. Please clear dues in Zuggi Commission & Payments.', 'error');
      setSelectedLoad(null);
      setActiveTab('commissions');
      return;
    }

    const chosenVehicle = vehicles.find((v) => v.id === bidVehicleId) || vehicles[0];
    if (!chosenVehicle) {
      showToast('Please register a commercial vehicle and wait for Admin RC verification first.', 'error');
      return;
    }

    try {
      logisticsStore.submitQuotation({
        loadId: selectedLoad.id,
        transporterId: currentUser.id,
        transporterName: currentUser.businessName || currentUser.name,
        transporterPhone: currentUser.phone,
        vehicleId: chosenVehicle.id,
        vehicleRegNumber: chosenVehicle.registrationNumber,
        vehicleCategory: chosenVehicle.category || selectedLoad.requiredVehicleCategory,
        driverName: chosenVehicle.driverName || currentUser.name,
        driverRating: chosenVehicle.driverRating || 5.0,
        driverCompletedTrips: chosenVehicle.completedTrips || 0,
        quoteAmountInr: bidAmount,
        chargeBreakdown: {
          baseFreight: Math.round(bidAmount * 0.90),
          fuelSurcharge: 0,
          tollEstimate: 250,
          loadingUnloadingCharges: 0,
          gstAmount: Math.round(bidAmount * 0.05),
          platformFee: Math.round(bidAmount * 0.05)
        },
        estimatedPickupTime: 'Ready for loading within 45 mins',
        notes: 'Commercial vehicle verified & available'
      });

      setBidSuccessMessage(`Bid of ₹${bidAmount.toLocaleString('en-IN')} submitted successfully!`);
      showToast(`Bid of ₹${bidAmount.toLocaleString('en-IN')} submitted successfully!`, 'success');
      setSelectedLoad(null);
      setTimeout(() => setBidSuccessMessage(null), 3000);
    } catch (err: any) {
      showToast(err.message || 'Could not submit bid', 'error');
    }
  };

  useEffect(() => {
    let active = true;
    commissionClient
      .getAccessStatus()
      .then((res) => {
        if (active && res.success) setCommissionAccess(res.access);
      })
      .catch(() => {});
    kycClient
      .getEligibility()
      .then((res) => {
        if (active && res.success) setKycEligibility(res.eligibility);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentUser.id, activeTab]);

  const kycBlockedForNewLoads = Boolean(
    kycEligibility &&
      ((kycEligibility.hasKycProfile && !kycEligibility.partnerEligibleForNewLoads) ||
        kycEligibility.expiredDocumentsCount > 0 ||
        (kycEligibility.totalRegisteredVehiclesCount > 0 && kycEligibility.eligibleVehiclesCount === 0))
  );
  const kycBlockReason =
    kycEligibility?.blockingReasons?.[0] ||
    'Complete Partner KYC and ensure at least one vehicle has verified, non-expired documents before accepting new loads.';

  const executeInstantAccept = (load: LoadItem) => {
    const chosenVehicle = vehicles.find((v) => v.isAvailable && !v.isBlocked && v.verificationStatus === 'verified') || vehicles[0];
    const res = logisticsStore.instantAcceptLoad(load.id, currentUser, chosenVehicle?.id);
    if (!res.success || !res.bookingId) {
      showToast(res.message || 'Could not accept ride.', 'error');
      return;
    }
    const freightAmt = Number(load.targetBudgetInr || Math.round((load.estimatedDistanceKm || 100) * 34));
    void commissionClient
      .acceptCommissionTerms({
        bookingId: res.bookingId,
        loadId: load.id,
        freightAmountInr: freightAmt,
        vehicleCategory: chosenVehicle?.category || load.requiredVehicleCategory,
        transporterId: currentUser.id,
        transporterName: currentUser.businessName || currentUser.name,
        driverId: chosenVehicle?.assignedDriverId || currentUser.id,
        customerId: load.customerId,
        customerName: load.customerName,
        termsAccepted: true
      })
      .catch(() => {});
    showToast(res.message, 'success');
    if (onNavigateToTrip) {
      onNavigateToTrip(res.bookingId);
    }
  };

  const handleInstantAccept = (load: LoadItem) => {
    if (activeTrips.length > 0) {
      showToast('Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.', 'error');
      return;
    }
    if (!partnerEligibility.isEligible) {
      showToast(`Load access locked: ${partnerEligibility.reason}`, 'error');
      setIsOnboardingOpen(true);
      return;
    }
    if (kycBlockedForNewLoads) {
      showToast(kycBlockReason, 'error');
      setActiveTab('verification_docs');
      return;
    }
    if (commissionAccess?.isRestricted) {
      showToast('New load acceptance paused due to overdue Zuggi commission. Please clear dues in Zuggi Commission & Payments.', 'error');
      setActiveTab('commissions');
      return;
    }
    setPendingCommissionLoad(load);
  };

  // Add new vehicle
  const handleCreateVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    const regCheck = validateVehicleNumber(newRegNumber, { required: true });
    if (!regCheck.valid) {
      showToast(regCheck.error || 'Enter a valid vehicle registration number (e.g., AS01DH3748).', 'error');
      return;
    }

    const dupCheck = await logisticsStore.checkVehicleDuplicateInSupabase(regCheck.normalized);
    if (dupCheck.duplicate) {
      showToast(
        dupCheck.message || `Vehicle ${regCheck.normalized} is already registered on Zuggi.`,
        'error'
      );
      return;
    }

    const newVeh: CommercialVehicle = {
      id: `veh_${Date.now()}`,
      ownerId: currentUser.id,
      transporterName: currentUser.businessName || currentUser.name,
      registrationNumber: regCheck.normalized,
      vehicleNumber: regCheck.normalized,
      category: 'truck_20ft',
      bodyType: 'closed_container',
      capacityKg: parseInt(newCapacity, 10) || 5000,
      modelName: newModel.trim() || 'Tata Commercial Truck',
      fuelType: 'diesel',
      permitType: newPermit,
      currentLocation: {
        lat: 26.1445,
        lng: 91.7362,
        address: `${currentUser.city || 'Guwahati'} Transport Yard`,
        city: currentUser.city || 'Guwahati'
      },
      isOnline: false,
      isAvailable: false,
      verificationStatus: 'pending',
      documents: [],
      assignedDriverId: currentUser.id,
      driverName: currentUser.name,
      driverPhone: currentUser.phone,
      driverRating: 5.0,
      completedTrips: 0,
      photoUrl: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=600&q=80'
    };

    const syncRes = await logisticsStore.saveVehicleAndSync(newVeh, { silent: true });
    if (!syncRes.ok) {
      showToast(syncRes.message || 'Could not register vehicle.', 'error');
      return;
    }
    showToast(`Vehicle ${formatVehicleNumberDisplay(newVeh.registrationNumber)} submitted for Admin RC verification!`, 'info');
    setShowAddVehicleModal(false);
    setNewRegNumber('');
    setNewModel('');
  };

  return (
    <div className="space-y-6 pb-24 md:pb-20">
      <PartnerOnboardingModal
        currentUser={currentUser}
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        onSuccess={() => setPartnerEligibility(logisticsStore.checkPartnerBookingEligibility(currentUser.id))}
      />

      {!partnerEligibility.isEligible && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#F97316] text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-extrabold tracking-tight text-[#0F172A]">
                  Account Pending Backend Verification
                </h2>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold uppercase">
                  {partnerEligibility.status.replace('_', ' ')}
                </span>
              </div>
              <p className="text-xs text-[#64748B] leading-relaxed">{partnerEligibility.reason}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefreshApproval}
              disabled={isCheckingStatus}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#0F172A] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition active:scale-[0.98]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`} />
              <span>Check Status</span>
            </button>
            <button
              type="button"
              onClick={() => setIsOnboardingOpen(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold cursor-pointer transition active:scale-[0.98]"
            >
              Upload KYC Docs
            </button>
          </div>
        </div>
      )}

      {/* Minimal Top Fleet Header */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#64748B]">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-50 text-[#F97316] font-bold">
              <Truck className="w-3.5 h-3.5" />
              <span>Fleet Owner</span>
            </span>
            <span className="font-mono font-bold text-[#0F172A] tabular-nums">
              {resolveDisplayPartnerId(liveUser)}
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                partnerEligibility.isEligible
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'bg-amber-50 text-amber-800'
              }`}
            >
              {partnerEligibility.isEligible ? 'KYC Verified' : 'KYC Pending'}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-[#0F172A] tracking-tight truncate">
            Welcome, {currentUser.name}
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B]">
            Manage your trucks, quote on open freight, assign drivers and track payouts.
          </p>
        </div>

        {/* Quick Numbers Bar */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="bg-slate-50 rounded-2xl p-3 sm:p-4 text-center min-w-[90px]">
            <span className="text-[11px] font-semibold text-[#64748B] block">My Trucks</span>
            <span className="text-lg sm:text-2xl font-black text-[#0F172A] font-mono tabular-nums">{vehicles.length}</span>
          </div>
          <div className="bg-slate-50 rounded-2xl p-3 sm:p-4 text-center min-w-[90px]">
            <span className="text-[11px] font-semibold text-[#64748B] block">Active Trips</span>
            <span className="text-lg sm:text-2xl font-black text-[#F97316] font-mono tabular-nums">{activeTrips.length}</span>
          </div>
          <div className="bg-slate-50 rounded-2xl p-3 sm:p-4 text-center min-w-[100px]">
            <span className="text-[11px] font-semibold text-[#64748B] block">Net Income</span>
            <span className="text-lg sm:text-2xl font-black text-emerald-700 font-mono tabular-nums">₹{totalEarnings.toLocaleString('en-IN')}</span>
          </div>
        </div>
      </div>

      {bidSuccessMessage && (
        <div className="p-4 rounded-2xl bg-emerald-50 text-emerald-700 font-bold text-sm flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" />
          <span>{bidSuccessMessage}</span>
        </div>
      )}

      {/* Desktop Tab Bar */}
      <div className="hidden md:flex flex-wrap items-center gap-2 text-xs font-bold">
        {[
          { id: 'find_loads', label: `Find Loads (${availableLoads.length})`, icon: Search },
          { id: 'vehicles', label: `My Vehicles (${vehicles.length})`, icon: Truck },
          { id: 'bids', label: `My Bids (${quotations.length})`, icon: Send },
          { id: 'bookings', label: `Bookings (${bookings.length})`, icon: Clock },
          { id: 'earnings', label: 'Earnings & Bank', icon: IndianRupee },
          { id: 'drivers', label: 'Drivers', icon: UserCheck },
          { id: 'performance', label: 'Trust', icon: ShieldCheck },
          { id: 'commissions', label: 'Wallet', icon: FileText },
          { id: 'verification_docs', label: 'KYC & Docs', icon: ShieldCheck }
        ].map((tab) => {
          const Icon = tab.icon;
          const isSel = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-full transition whitespace-nowrap cursor-pointer ${
                isSel
                  ? 'bg-[#F97316] text-white shadow-xs'
                  : 'bg-white text-[#0F172A] hover:bg-slate-50 border border-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mobile Secondary Quick Pills (for extra fleet sections beyond the 5-tab bottom bar) */}
      <div className="flex md:hidden items-center gap-2 overflow-x-auto pb-1 no-scrollbar text-xs font-bold">
        {[
          { id: 'bids', label: `Bids (${quotations.length})`, icon: Send },
          { id: 'drivers', label: 'Drivers', icon: UserCheck },
          { id: 'commissions', label: 'Commission', icon: FileText },
          { id: 'performance', label: 'Trust', icon: ShieldCheck }
        ].map((tab) => {
          const Icon = tab.icon;
          const isSel = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              className={`min-h-[44px] flex items-center gap-1.5 px-3.5 py-2 rounded-full transition whitespace-nowrap cursor-pointer ${
                isSel
                  ? 'bg-[#0F172A] text-white'
                  : 'bg-white text-[#64748B] border border-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Mobile App Bottom Navigation Bar */}
      <nav
        aria-label="Fleet Owner Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-100 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {[
            { id: 'find_loads', label: 'Loads', icon: Search },
            { id: 'vehicles', label: 'Fleet', icon: Truck },
            { id: 'bookings', label: 'Trips', icon: Clock },
            { id: 'earnings', label: 'Payouts', icon: IndianRupee },
            { id: 'verification_docs', label: 'Docs', icon: ShieldCheck }
          ].map((item) => {
            const Icon = item.icon;
            const isSel = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id as any)}
                className={`flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                  isSel ? 'text-[#F97316]' : 'text-[#64748B]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px] font-bold leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* TAB 1: FIND LOADS */}
      {activeTab === 'find_loads' && (
        <div className="space-y-5">
          {kycBlockedForNewLoads && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-amber-900 space-y-0.5">
                <p className="font-bold text-sm text-[#0F172A]">Partner / Vehicle Document Verification Required for New Loads</p>
                <p>{kycBlockReason}</p>
                <p className="text-[11px] text-amber-800">
                  Existing active bookings, POD uploads, payments, and support remain fully accessible.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('verification_docs')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Open Verification &amp; Documents
              </button>
            </div>
          )}
          {commissionAccess?.isRestricted && (
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-rose-800 space-y-0.5">
                <p className="font-bold text-sm text-rose-900">New Load Access Paused — Overdue Zuggi Commission</p>
                <p>{commissionAccess.restrictionReason}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('commissions')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Pay Commission Now
              </button>
            </div>
          )}
          {activeTrips.length > 0 ? (
            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-orange-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-2xl bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-orange-50 text-[#F97316] text-[11px] font-bold uppercase">
                    Active Trip Lock
                  </span>
                  <h3 className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight">
                    Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.
                  </h3>
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Route: <strong className="text-[#0F172A]">{activeTrips[0].pickup.city} → {activeTrips[0].delivery.city}</strong> · Status:{' '}
                    <span className="uppercase font-semibold">{activeTrips[0].status.replace(/_/g, ' ')}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (onNavigateToTrip) {
                    onNavigateToTrip(activeTrips[0].id);
                  } else {
                    setActiveTab('bookings');
                  }
                }}
                className="w-full sm:w-auto h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Truck className="w-4 h-4" />
                <span>Open Active Trip</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-[#64748B]">
              <MapPin className="w-4 h-4 text-[#F97316]" />
              <span className="font-bold text-[#0F172A]">Corridor Filter</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <select
                value={originFilter}
                onChange={(e) => setOriginFilter(e.target.value)}
                className="h-12 bg-slate-50 border border-slate-200 rounded-xl px-4 text-[#0F172A] font-medium focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition"
              >
                <option value="all">Any Pickup City</option>
                {originCities.map((city) => (
                  <option key={city} value={city}>{city}</option>
                ))}
              </select>
              <select
                value={destFilter}
                onChange={(e) => setDestFilter(e.target.value)}
                className="h-12 bg-slate-50 border border-slate-200 rounded-xl px-4 text-[#0F172A] font-medium focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition"
              >
                <option value="all">Any Delivery City</option>
                {destCities.map((city) => (
                  <option key={city} value={city}>{city}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {availableLoads.map((load) => (
              <div
                key={load.id}
                className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] hover:border-slate-200 transition space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-block px-3 py-1 rounded-full bg-orange-50 text-[#F97316] text-xs font-bold">
                      {load.goodsDescription.slice(0, 32)}
                    </span>
                    <span className="text-lg font-black text-[#0F172A] font-mono tabular-nums">
                      ₹{(load.targetBudgetInr || 24000).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {/* Route */}
                  <div className="flex flex-wrap items-center gap-2.5 text-sm font-extrabold text-[#0F172A]">
                    <div className="flex items-center gap-1.5">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-600"></div>
                      <span>{load.pickup.city}</span>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#64748B]" />
                    <div className="flex items-center gap-1.5">
                      <div className="w-2.5 h-2.5 rounded-full bg-[#F97316]"></div>
                      <span>{load.delivery.city}</span>
                    </div>
                    <span className="text-xs text-[#64748B] font-normal font-mono tabular-nums">({load.estimatedDistanceKm} km)</span>
                  </div>

                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Cargo: <strong className="text-[#0F172A]">{load.goodsDescription}</strong> • Weight: <strong className="text-[#0F172A] tabular-nums">{(load.weightKg / 1000).toFixed(1)} MT</strong>
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                  <span className="text-xs text-[#64748B]">
                    Shipper: <strong className="text-[#0F172A]">{load.customerCompany || load.customerName}</strong>
                  </span>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      onClick={() => handleInstantAccept(load)}
                      className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Accept &amp; Ride</span>
                    </button>
                    <button
                      onClick={() => {
                        setSelectedLoad(load);
                        setBidAmount(load.targetBudgetInr || 24000);
                        if (vehicles.length > 0) setBidVehicleId(vehicles[0].id);
                      }}
                      className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold transition-all cursor-pointer"
                    >
                      Quote Fare
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: MY VEHICLES */}
      {activeTab === 'vehicles' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">My Commercial Trucks &amp; Pickups</h2>
            <button
              onClick={() => setShowAddVehicleModal(true)}
              className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Vehicle</span>
            </button>
          </div>

          {vehicles.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-orange-50 text-[#F97316] flex items-center justify-center mx-auto">
                <Truck className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-[#0F172A]">No Commercial Vehicles Registered Yet</p>
              <p className="text-xs text-[#64748B]">Add your truck registration &amp; capacity to accept instant loads and receive payouts.</p>
              <button
                onClick={() => setShowAddVehicleModal(true)}
                className="min-h-[44px] px-5 py-2.5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold cursor-pointer transition"
              >
                + Register First Truck
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {vehicles.map((v) => (
                <div
                  key={v.id}
                  className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-12 h-12 rounded-2xl bg-orange-50 flex items-center justify-center text-[#F97316] font-bold shrink-0">
                        <Truck className="w-6 h-6" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-base font-extrabold text-[#0F172A] font-mono tabular-nums truncate">{v.registrationNumber}</h3>
                        <p className="text-xs text-[#64748B] truncate tabular-nums">{v.modelName} • {(v.capacityKg / 1000).toFixed(1)} Tonne</p>
                      </div>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold shrink-0">
                      Active
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-2xl">
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Permit</span>
                      <strong className="text-[#0F172A] capitalize">{v.permitType.replace('_', ' ')}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Assigned Driver</span>
                      <strong className="text-[#0F172A]">{(v as any).driverName || 'Self / Assigned'}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Parivahan RC</span>
                      <strong className="text-emerald-700">Verified Smart Card</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block text-[11px]">Insurance</span>
                      <strong className="text-emerald-700">Valid Comprehensive</strong>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MY BIDS */}
      {activeTab === 'bids' && (
        <div className="space-y-4">
          <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">Submitted Freight Quotations</h2>
          {quotations.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-2">
              <Send className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-[#0F172A]">No Active Quotations</p>
              <p className="text-xs text-[#64748B]">You haven&apos;t submitted any bids yet. Tap &quot;Loads&quot; to quote on open shipments.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {quotations.map((q) => (
                <div key={q.id} className="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono tabular-nums text-xs text-[#64748B]">Quote #{q.id.slice(-6)}</span>
                    <span className={`text-xs px-2.5 py-0.5 rounded-full font-bold uppercase ${
                      q.status === 'accepted' ? 'bg-emerald-50 text-emerald-700' : 'bg-orange-50 text-[#F97316]'
                    }`}>
                      {q.status}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[#64748B]">Vehicle: <strong className="text-[#0F172A] font-mono tabular-nums">{q.vehicleRegNumber}</strong></span>
                    <span className="text-lg font-black text-[#0F172A] font-mono tabular-nums">₹{q.quoteAmountInr.toLocaleString('en-IN')}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MY BOOKINGS */}
      {activeTab === 'bookings' && (
        <div className="space-y-4">
          <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">Bookings &amp; Assigned Shipments</h2>
          {bookings.length === 0 ? (
            <div className="bg-white rounded-2xl p-8 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-2">
              <Clock className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-[#0F172A]">No Bookings Yet</p>
              <p className="text-xs text-[#64748B]">When a shipper accepts your quote, your active trip voucher appears here.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {bookings.map((b) => {
                const cancelMeta = extractCancellationMetadata(loadById.get(b.loadId), b);
                return (
                  <div
                    key={b.id}
                    className={`rounded-2xl p-5 sm:p-6 border shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4 ${
                      cancelMeta.isCancelled
                        ? 'bg-slate-50 border-rose-200'
                        : 'bg-white border-slate-100'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono tabular-nums text-xs text-[#64748B]">{b.id}</span>
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-bold uppercase ${
                          cancelMeta.isCancelled
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {cancelMeta.isCancelled ? 'Cancelled' : b.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-sm font-extrabold text-[#0F172A] flex items-center gap-2">
                      <span>{b.pickup.city}</span>
                      <ArrowRight className="w-4 h-4 text-[#64748B]" />
                      <span>{b.delivery.city}</span>
                    </div>
                    {cancelMeta.isCancelled ? (
                      <div className="pt-2 border-t border-rose-100 text-xs text-rose-700 space-y-1">
                        <div className="font-semibold">Reason: {cancelMeta.cancellationReason}</div>
                        <div className="text-[11px] text-rose-600">
                          Read-only log · Trip execution &amp; customer contact disabled
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs gap-2">
                        <span className="text-[#64748B]">
                          Net Payable:{' '}
                          <strong className="text-emerald-700 font-mono tabular-nums text-sm">
                            ₹{b.netDriverPayableInr.toLocaleString('en-IN')}
                          </strong>
                        </span>
                        {onNavigateToTrip && (
                          <button
                            onClick={() => onNavigateToTrip(b.id)}
                            className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold cursor-pointer transition-all"
                          >
                            Track Trip
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: EARNINGS & BANK */}
      {activeTab === 'earnings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
              <span className="text-xs text-[#64748B] font-semibold block">Total Net Disbursed</span>
              <span className="text-2xl font-black text-emerald-700 font-mono tabular-nums block">
                ₹{totalEarnings.toLocaleString('en-IN')}
              </span>
              <span className="text-[11px] text-[#64748B]">Credited via Bank UTR</span>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
              <span className="text-xs text-[#64748B] font-semibold block">Platform Fee (5%)</span>
              <span className="text-2xl font-black text-[#F97316] font-mono tabular-nums block">
                ₹{Math.round(totalEarnings * 0.05).toLocaleString('en-IN')}
              </span>
              <span className="text-[11px] text-[#64748B]">5% Transparent Marketplace Fee</span>
            </div>
            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-1">
              <span className="text-xs text-[#64748B] font-semibold block">Payout Model</span>
              <span className="text-base font-extrabold text-[#0F172A] block">Direct Settlement</span>
              <span className="text-[11px] text-emerald-700 font-semibold">Full Trip Freight • Zuggi UPI Commission</span>
            </div>
          </div>

          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-extrabold tracking-tight text-[#0F172A]">Beneficiary Bank &amp; UPI Payout Account</h3>
                {liveUser.bankDetails?.upiId || liveUser.bankDetails?.accountNumber ? (
                  <p className="text-xs text-[#64748B] mt-1 break-words">
                    Holder: <span className="font-semibold text-[#0F172A]">{liveUser.bankDetails.accountHolderName || liveUser.name}</span>
                    {liveUser.bankDetails.bankName ? <> • Bank: <span className="font-semibold text-[#0F172A]">{liveUser.bankDetails.bankName}</span></> : null}
                    {liveUser.bankDetails.ifscCode ? <> • IFSC: <span className="font-mono text-[#0F172A]">{liveUser.bankDetails.ifscCode}</span></> : null}
                    {liveUser.bankDetails.accountNumber ? <> • A/C: <span className="font-mono tabular-nums text-[#0F172A]">••••{liveUser.bankDetails.accountNumber.slice(-4)}</span></> : null}
                    {liveUser.bankDetails.upiId ? <> • UPI: <span className="font-mono font-bold text-[#F97316]">{liveUser.bankDetails.upiId}</span></> : null}
                  </p>
                ) : (
                  <p className="text-xs text-amber-700 mt-1">
                    No payout account added yet. Add your real Bank Account or UPI ID to receive direct trip settlements.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setEditingBank((v) => !v)}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold transition-all cursor-pointer"
              >
                {editingBank ? 'Cancel' : liveUser.bankDetails?.upiId || liveUser.bankDetails?.accountNumber ? 'Edit Bank / UPI' : '+ Add Bank / UPI'}
              </button>
            </div>

            {!editingBank && (
              <div className="flex items-center gap-2">
                {liveUser.bankDetails?.upiId || liveUser.bankDetails?.accountNumber ? (
                  <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                    ✓ Payout Account Saved
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-bold">
                    Action Needed — Add Payout Bank / UPI
                  </span>
                )}
              </div>
            )}

            {editingBank && (
              <form onSubmit={handleSaveBankDetails} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 pt-3 border-t border-slate-100">
                <input
                  type="text"
                  value={bankForm.accountHolderName}
                  onChange={(e) => setBankForm({ ...bankForm, accountHolderName: e.target.value })}
                  placeholder="Account Holder Name"
                  className="h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] transition"
                />
                <input
                  type="text"
                  value={bankForm.upiId}
                  onChange={(e) => setBankForm({ ...bankForm, upiId: e.target.value })}
                  placeholder="UPI ID (e.g. owner@okaxis)"
                  className="h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-mono transition"
                />
                <input
                  type="text"
                  value={bankForm.bankName}
                  onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })}
                  placeholder="Bank Name (e.g. SBI / HDFC)"
                  className="h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] transition"
                />
                <input
                  type="text"
                  value={bankForm.accountNumber}
                  onChange={(e) => setBankForm({ ...bankForm, accountNumber: e.target.value })}
                  placeholder="Bank Account Number"
                  className="h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-mono tabular-nums transition"
                />
                <input
                  type="text"
                  value={bankForm.ifscCode}
                  onChange={(e) => setBankForm({ ...bankForm, ifscCode: e.target.value.toUpperCase() })}
                  placeholder="IFSC Code (e.g. SBIN0000078)"
                  className="h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-mono uppercase transition"
                />
                <input
                  type="text"
                  value={bankForm.pan}
                  onChange={(e) => setBankForm({ ...bankForm, pan: e.target.value.toUpperCase() })}
                  placeholder="PAN Number (for TDS)"
                  className="h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-mono uppercase transition"
                />
                <div className="sm:col-span-2 lg:col-span-3 flex justify-end">
                  <button
                    type="submit"
                    className="h-12 px-6 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold cursor-pointer transition-all"
                  >
                    Save Bank &amp; UPI Details
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 7: PARTNER PERFORMANCE, VERIFIED BADGE & REFERRALS */}
      {activeTab === 'performance' && <PartnerPerformanceSection user={currentUser} />}

      {/* TAB 8: ZUGGI COMMISSION & PAYMENTS */}
      {activeTab === 'commissions' && <PartnerCommissionWallet currentUser={currentUser} />}

      {/* TAB 9: VERIFICATION & DOCUMENTS */}
      {activeTab === 'verification_docs' && (
        <PartnerVerificationDocumentsPanel currentUser={currentUser} defaultPartnerType="vehicle_owner" />
      )}

      {/* TAB 6: DRIVER MANAGEMENT */}
      {activeTab === 'drivers' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A]">Assigned Drivers</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {vehicles.length === 0 ? (
              <div className="col-span-full bg-white rounded-2xl p-8 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center text-xs text-[#64748B]">
                Register a vehicle to link drivers cleanly.
              </div>
            ) : (
              vehicles.map((v) => (
                <div key={v.id} className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-orange-50 text-[#F97316] flex items-center justify-center font-bold shrink-0">
                      <UserCheck className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-base font-bold text-[#0F172A] truncate">{v.driverName || currentUser.name}</h4>
                      <p className="text-xs text-[#64748B] font-mono tabular-nums">{v.driverPhone || currentUser.phone} • Rating ★ {v.driverRating || 4.9}</p>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs gap-2">
                    <span className="text-[#64748B]">Assigned Truck: <strong className="text-[#0F172A] font-mono tabular-nums">{v.registrationNumber}</strong></span>
                    <a
                      href={`tel:${(v.driverPhone || currentUser.phone || '').replace(/\s+/g, '')}`}
                      className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-50 text-[#F97316] font-bold hover:bg-orange-100 transition"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Call Driver</span>
                    </a>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* BID SUBMISSION MODAL */}
      <BottomSheet
        isOpen={!!selectedLoad}
        onClose={() => setSelectedLoad(null)}
        title="Quote Your Freight Fare"
        subtitle={selectedLoad ? `${selectedLoad.pickup.city} to ${selectedLoad.delivery.city}` : undefined}
        icon={<IndianRupee className="w-5 h-5" />}
        maxWidthClass="sm:max-w-lg"
        asForm={true}
        onSubmit={handlePlaceBid}
        footer={
          <div className="flex items-center gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setSelectedLoad(null)}
              className="w-1/3 h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold cursor-pointer transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="w-2/3 h-13 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold shadow-sm cursor-pointer transition-all"
            >
              Submit Quote
            </button>
          </div>
        }
      >
        {selectedLoad && (
          <div className="space-y-4">
            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">Your Total Agreed Quote (₹ INR) *</label>
              <input
                type="number"
                value={bidAmount}
                onChange={(e) => setBidAmount(Number(e.target.value))}
                className="w-full h-14 bg-slate-50 border border-slate-200 rounded-xl px-4 text-xl font-bold text-[#0F172A] font-mono tabular-nums focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition"
              />
              <span className="text-xs text-[#64748B] mt-1.5 block tabular-nums">
                Shipper&apos;s Expected Budget: ₹{(selectedLoad.targetBudgetInr || 24000).toLocaleString('en-IN')}
              </span>
            </div>

            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">Select Truck for this Load</label>
              <select
                value={bidVehicleId}
                onChange={(e) => setBidVehicleId(e.target.value)}
                className="w-full h-12 bg-slate-50 border border-slate-200 rounded-xl px-4 text-xs text-[#0F172A] font-medium focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition"
              >
                {(vehicles.length > 0 ? vehicles : [{ id: 'veh_def', registrationNumber: 'AS03CC8822 (Eicher 14ft)' }]).map((v) => (
                  <option key={v.id} value={v.id}>
                    {vehicles.length > 0 ? formatVehicleNumberDisplay(v.registrationNumber) : v.registrationNumber}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </BottomSheet>

      {/* ADD VEHICLE MODAL */}
      <BottomSheet
        isOpen={showAddVehicleModal}
        onClose={() => setShowAddVehicleModal(false)}
        title="Register Commercial Vehicle"
        icon={<Truck className="w-5 h-5" />}
        maxWidthClass="sm:max-w-lg"
        asForm={true}
        onSubmit={handleCreateVehicle}
        footer={
          <div className="flex items-center gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setShowAddVehicleModal(false)}
              className="w-1/3 h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold cursor-pointer transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="w-2/3 h-13 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold shadow-sm cursor-pointer transition-all"
            >
              Save Vehicle
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className="font-bold text-[#0F172A] block mb-1.5">Registration Number (e.g. AS01DH3748) *</label>
            <input
              type="text"
              required
              maxLength={12}
              value={newRegNumber}
              onChange={(e) => setNewRegNumber(normalizeVehicleNumber(e.target.value))}
              placeholder="AS01DH3748"
              className={`w-full h-12 bg-slate-50 border rounded-xl px-4 text-sm font-bold text-[#0F172A] font-mono tabular-nums uppercase outline-none focus:bg-white transition ${
                newRegNumber && !validateVehicleNumber(newRegNumber).valid
                  ? 'border-rose-500 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                  : 'border-slate-200 focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10'
              }`}
            />
            {newRegNumber && !validateVehicleNumber(newRegNumber).valid && (
              <p className="mt-1 text-[11px] font-medium text-rose-600">
                {validateVehicleNumber(newRegNumber).error}
              </p>
            )}
          </div>

          <div>
            <label className="font-bold text-[#0F172A] block mb-1.5">Model &amp; Make</label>
            <input
              type="text"
              value={newModel}
              onChange={(e) => setNewModel(e.target.value)}
              placeholder="e.g. Tata Ultra T.19 or Bolero Maxi Truck"
              className="w-full h-12 bg-slate-50 border border-slate-200 rounded-xl px-4 text-xs text-[#0F172A] focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition"
            />
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label className="font-bold text-[#0F172A] block mb-1.5">Payload Capacity (Kg)</label>
              <input
                type="number"
                value={newCapacity}
                onChange={(e) => setNewCapacity(e.target.value)}
                className="w-full h-12 bg-slate-50 border border-slate-200 rounded-xl px-4 text-xs text-[#0F172A] font-mono tabular-nums focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition"
              />
            </div>
            <div>
              <label className="font-bold text-[#0F172A] block mb-1.5">Permit Type</label>
              <select
                value={newPermit}
                onChange={(e) => setNewPermit(e.target.value as any)}
                className="w-full h-12 bg-slate-50 border border-slate-200 rounded-xl px-4 text-xs text-[#0F172A] focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition"
              >
                <option value="state">Intra-State</option>
                <option value="all_northeast">All North-East</option>
                <option value="national">National Permit</option>
              </select>
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Commission Terms Acceptance Modal (Shown before accepting load) */}
      <CommissionTermsModal
        open={Boolean(pendingCommissionLoad)}
        onClose={() => setPendingCommissionLoad(null)}
        onOpenCommissionsTab={() => setActiveTab('commissions')}
        freightAmountInr={
          pendingCommissionLoad
            ? Number(
                pendingCommissionLoad.targetBudgetInr ||
                  Math.round((pendingCommissionLoad.estimatedDistanceKm || 100) * 34)
              )
            : 0
        }
        vehicleCategory={pendingCommissionLoad?.requiredVehicleCategory}
        routeLabel={
          pendingCommissionLoad
            ? `${pendingCommissionLoad.pickup?.city || 'Pickup'} → ${pendingCommissionLoad.delivery?.city || 'Delivery'}`
            : undefined
        }
        onConfirmAccept={() => {
          const target = pendingCommissionLoad;
          setPendingCommissionLoad(null);
          if (target) executeInstantAccept(target);
        }}
      />
    </div>
  );
};
