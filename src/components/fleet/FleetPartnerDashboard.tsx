import React, { useState, useEffect, useMemo } from 'react';
import { 
  Truck, 
  Users, 
  Plus, 
  Search, 
  FileText, 
  IndianRupee, 
  CheckCircle2, 
  Clock, 
  MapPin, 
  ShieldCheck, 
  AlertCircle, 
  ChevronRight, 
  ArrowUpRight, 
  Filter, 
  Phone, 
  Calendar,
  Building2,
  Navigation,
  Download,
  Check,
  X,
  Radio,
  Send,
  Eye,
  Zap,
  Lock,
  RefreshCw
} from 'lucide-react';
import { User, CommercialVehicle, Booking, LoadItem, VehicleCategoryType } from '../../types';
import { logisticsStore } from '../../services/store';
import { TripAssignModal } from './TripAssignModal';
import { ShipperLiveTrackingScreen } from '../tracking/ShipperLiveTrackingScreen';
import { PartnerOnboardingModal } from '../partner/PartnerOnboardingModal';
import { showToast as emitAppToast } from '../shared/Toast';
import { exportAdminMasterReportCsv } from '../../utils/csvExport';
import { PartnerPerformanceSection } from '../trust/PartnerPerformanceSection';
import { PartnerCommissionWallet } from '../driver/PartnerCommissionWallet';
import { CommissionTermsModal } from '../commission/CommissionTermsModal';
import { commissionClient, type CommissionAccessStatus } from '../../services/commissionClient';
import { PartnerVerificationDocumentsPanel } from '../kyc/PartnerVerificationDocumentsPanel';
import { kycClient, type KycEligibilityResult } from '../../services/kycClient';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import {
  findPartnerActiveTripBooking,
  isBookingAssignedToPartner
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

interface FleetPartnerDashboardProps {
  currentUser: User;
  onOpenSupport?: (loadId?: string) => void;
  onViewBookingDetails?: (bookingId: string) => void;
}

export const FleetPartnerDashboard: React.FC<FleetPartnerDashboardProps> = ({
  currentUser,
  onOpenSupport,
  onViewBookingDetails
}) => {
  const [activeTab, setActiveTab] = useState<
    'fleet' | 'add_vehicle' | 'drivers' | 'loads' | 'bookings' | 'earnings' | 'performance' | 'commissions' | 'verification_docs'
  >('fleet');
  const [commissionAccess, setCommissionAccess] = useState<CommissionAccessStatus | null>(null);
  const [kycEligibility, setKycEligibility] = useState<KycEligibilityResult | null>(null);
  const [pendingCommissionLoad, setPendingCommissionLoad] = useState<LoadItem | null>(null);

  const [vehicles, setVehicles] = useState<CommercialVehicle[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loads, setLoads] = useState<LoadItem[]>([]);
  const [drivers, setDrivers] = useState<User[]>([]);
  const [showAddDriverModal, setShowAddDriverModal] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // New vehicle form state
  const [newRegNo, setNewRegNo] = useState('');
  const [newModel, setNewModel] = useState('');
  const [newCategory, setNewCategory] = useState<VehicleCategoryType>('tata_ace');
  const [newCapacity, setNewCapacity] = useState('2.5');
  const [newDriverId, setNewDriverId] = useState('');

  // New driver form state
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');

  // Load bidding state
  const [selectedLoadForBid, setSelectedLoadForBid] = useState<LoadItem | null>(null);
  const [bidAmount, setBidAmount] = useState<number>(0);
  const [selectedVehicleForBid, setSelectedVehicleForBid] = useState<string>('');

  // Trip Assignment & Live Tracking modal state
  const [selectedLoadForAssign, setSelectedLoadForAssign] = useState<LoadItem | null>(null);
  const [showLiveTrackingModal, setShowLiveTrackingModal] = useState<boolean>(false);
  const [liveTrackingTripId, setLiveTrackingTripId] = useState<string>('trip_demo_01');

  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [partnerEligibility, setPartnerEligibility] = useState(() =>
    logisticsStore.checkPartnerBookingEligibility(currentUser.id)
  );

  const vehicleCategories = logisticsStore.getVehicleCategories();

  useEffect(() => {
    const update = () => {
      const freshUser = logisticsStore.getUserById(currentUser.id) || logisticsStore.getCurrentUser() || currentUser;
      setPartnerEligibility(logisticsStore.checkPartnerBookingEligibility(currentUser.id));
      const ownedVehicles = logisticsStore.getVehicles().filter(
        (v) =>
          v.ownerId === currentUser.id ||
          v.assignedDriverId === currentUser.id ||
          (currentUser.businessName && v.transporterName === currentUser.businessName)
      );
      setVehicles(ownedVehicles);
      const allLoads = logisticsStore.getLoads();
      const loadById = new Map(allLoads.map((l) => [l.id, l]));
      setBookings(
        logisticsStore
          .getBookings()
          .filter((b) => isBookingAssignedToPartner(b, loadById.get(b.loadId), freshUser))
      );
      setLoads(allLoads);
      const allUsers = logisticsStore.getUsers();
      setDrivers(allUsers.filter((u) => u.role === 'driver' && !u.isBlocked));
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
  }, [currentUser.id, currentUser.businessName]);

  const showToast = (msg: string, type: 'success' | 'error' | 'info' = 'success') => {
    emitAppToast(msg, type);
    if (type === 'success') {
      setSuccessMsg(msg);
      setTimeout(() => setSuccessMsg(null), 3500);
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModel.trim()) return;

    const regCheck = validateVehicleNumber(newRegNo, { required: true });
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

    const capacityTons = parseFloat(newCapacity) || 2.5;
    const assignedDrv = drivers.find(d => d.id === newDriverId);

    const newVeh: CommercialVehicle = {
      id: `veh_${Date.now()}`,
      ownerId: currentUser.id,
      transporterName: currentUser.businessName || currentUser.name,
      registrationNumber: regCheck.normalized,
      vehicleNumber: regCheck.normalized,
      category: newCategory,
      bodyType: 'closed_container',
      capacityKg: Math.round(capacityTons * 1000),
      modelName: newModel.trim(),
      fuelType: 'diesel',
      permitType: 'national',
      currentLocation: {
        address: 'Guwahati Logistics Park, Assam',
        city: 'Guwahati',
        lat: 26.1445,
        lng: 91.7362
      },
      isOnline: false,
      isAvailable: false,
      verificationStatus: 'pending',
      documents: [],
      assignedDriverId: newDriverId || undefined,
      driverName: assignedDrv?.name,
      driverPhone: assignedDrv?.phone,
      driverRating: 5.0,
      completedTrips: 0,
      photoUrl: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?w=600'
    };

    const syncRes = await logisticsStore.saveVehicleAndSync(newVeh, { silent: true });
    if (!syncRes.ok) {
      showToast(syncRes.message || 'Could not register vehicle.', 'error');
      return;
    }
    setNewRegNo('');
    setNewModel('');
    showToast(`Vehicle ${formatVehicleNumberDisplay(newVeh.registrationNumber)} submitted for Admin RC verification!`, 'info');
    setActiveTab('fleet');
  };

  const handleAddDriver = (e: React.FormEvent) => {
    e.preventDefault();
    if (!driverName.trim() || !driverPhone.trim()) return;

    const newDrv: User = {
      id: `driver_${Date.now()}`,
      role: 'driver',
      name: driverName.trim(),
      email: `${driverPhone.trim()}@zuggi.in`,
      phone: driverPhone.trim(),
      state: 'Assam',
      city: 'Guwahati',
      isVerified: false,
      createdAt: new Date().toISOString()
    };

    logisticsStore.saveUser(newDrv);
    setDriverName('');
    setDriverPhone('');
    setShowAddDriverModal(false);
    showToast(`Driver ${newDrv.name} added! Pending Admin KYC verification.`, 'info');
  };

  const handleRefreshApproval = async () => {
    setIsCheckingStatus(true);
    try {
      const status = await logisticsStore.refreshPartnerVerificationStatus(currentUser);
      setPartnerEligibility(logisticsStore.checkPartnerBookingEligibility(currentUser.id));
      if (status.isVerified) {
        showToast('Fleet account verified & approved! Load bidding is now unlocked.', 'success');
      } else {
        showToast('Still pending Admin verification & approval.', 'info');
      }
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handlePlaceBid = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoadForBid || bidAmount <= 0) return;

    const activeTrip = findPartnerActiveTripBooking(bookings, loads, currentUser);
    if (activeTrip) {
      showToast('Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.', 'error');
      setSelectedLoadForBid(null);
      return;
    }

    if (!partnerEligibility.isEligible) {
      showToast(`Pending Admin approval: ${partnerEligibility.reason}`, 'error');
      setSelectedLoadForBid(null);
      setIsOnboardingOpen(true);
      return;
    }

    if (kycBlockedForNewLoads) {
      showToast(kycBlockReason, 'error');
      setSelectedLoadForBid(null);
      setActiveTab('verification_docs');
      return;
    }

    if (commissionAccess?.isRestricted) {
      showToast('New load bidding paused due to overdue Zuggi commission. Please clear dues in Zuggi Commission & Payments.', 'error');
      setSelectedLoadForBid(null);
      setActiveTab('commissions');
      return;
    }

    const chosenVeh = vehicles.find((v) => v.id === selectedVehicleForBid) || vehicles[0];
    if (!chosenVeh) {
      showToast('Please register a commercial vehicle and wait for Admin RC verification first.', 'error');
      return;
    }

    try {
      logisticsStore.submitQuotation({
        loadId: selectedLoadForBid.id,
        transporterId: currentUser.id,
        transporterName: currentUser.businessName || currentUser.name || 'Fleet Operator',
        transporterPhone: currentUser.phone || '9876543210',
        vehicleId: chosenVeh.id,
        vehicleRegNumber: chosenVeh.registrationNumber,
        vehicleCategory: chosenVeh.category || selectedLoadForBid.requiredVehicleCategory,
        driverName: chosenVeh.driverName || currentUser.name,
        driverRating: chosenVeh.driverRating || 5.0,
        driverCompletedTrips: chosenVeh.completedTrips || 0,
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

      showToast(`Quotation of ₹${bidAmount.toLocaleString('en-IN')} submitted for ${selectedLoadForBid.goodsDescription}!`, 'success');
      setSelectedLoadForBid(null);
    } catch (err: any) {
      showToast(err?.message || 'Unable to submit fleet quotation.', 'error');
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
    'Complete Fleet KYC and ensure at least one fleet vehicle has verified, non-expired documents before accepting new loads.';

  const executeInstantAcceptLoad = (load: LoadItem) => {
    const chosenVeh = vehicles.find((v) => v.isAvailable && !v.isBlocked && v.verificationStatus === 'verified') || vehicles[0];
    const res = logisticsStore.instantAcceptLoad(load.id, currentUser, chosenVeh?.id);
    if (!res.success || !res.bookingId) {
      showToast(res.message || 'Unable to accept load.', 'error');
      return;
    }
    const freightAmt = Number(load.targetBudgetInr || 22000);
    void commissionClient
      .acceptCommissionTerms({
        bookingId: res.bookingId,
        loadId: load.id,
        freightAmountInr: freightAmt,
        vehicleCategory: chosenVeh?.category || load.requiredVehicleCategory,
        transporterId: currentUser.id,
        transporterName: currentUser.businessName || currentUser.name,
        driverId: chosenVeh?.assignedDriverId || currentUser.id,
        customerId: load.customerId,
        customerName: load.customerName,
        termsAccepted: true
      })
      .catch(() => {});
    showToast(res.message, 'success');
    if (onViewBookingDetails) {
      onViewBookingDetails(res.bookingId);
    }
  };

  const handleInstantAcceptLoad = (load: LoadItem) => {
    const activeTrip = findPartnerActiveTripBooking(bookings, loads, currentUser);
    if (activeTrip) {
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

  const loadById = useMemo(() => new Map(loads.map((l) => [l.id, l])), [loads]);

  // Fleet stats
  const totalFleetCount = vehicles.length;
  const activeFleetCount = vehicles.filter(v => v.isOnline && !v.isBlocked).length;
  const activeBookingsCount = bookings.filter((b) => {
    if (isLoadOrBookingCancelled(loadById.get(b.loadId), b)) return false;
    const st = String(b.status || '').toLowerCase();
    return st !== 'completed' && st !== 'delivered' && st !== 'cancelled';
  }).length;
  const totalFleetRevenue = bookings
    .filter((b) => !isLoadOrBookingCancelled(loadById.get(b.loadId), b) && (b.status === 'completed' || b.status === 'delivered'))
    .reduce((sum, b) => sum + (b.netDriverPayableInr || b.totalAgreedAmountInr || 0), 0);
  const inEscrowTotal = bookings
    .filter((b) => {
      if (isLoadOrBookingCancelled(loadById.get(b.loadId), b)) return false;
      const st = String(b.status || '').toLowerCase();
      return st !== 'completed' && st !== 'delivered' && st !== 'cancelled';
    })
    .reduce((sum, b) => sum + (b.netDriverPayableInr || b.totalAgreedAmountInr || 0), 0);

  return (
    <div className="space-y-6 pb-20">
      <PartnerOnboardingModal
        currentUser={currentUser}
        isOpen={isOnboardingOpen}
        onClose={() => setIsOnboardingOpen(false)}
        onSuccess={() => setPartnerEligibility(logisticsStore.checkPartnerBookingEligibility(currentUser.id))}
      />

      {!partnerEligibility.isEligible && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-3xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-[#171318]">
                  Fleet Account Pending Backend Verification &amp; Admin Approval
                </h2>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-amber-200 text-amber-950 font-black uppercase">
                  {partnerEligibility.status.replace('_', ' ')}
                </span>
              </div>
              <p className="text-xs text-amber-950/90 leading-relaxed">{partnerEligibility.reason}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefreshApproval}
              disabled={isCheckingStatus}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin' : ''}`} />
              <span>Check Status</span>
            </button>
            <button
              type="button"
              onClick={() => setIsOnboardingOpen(true)}
              className="px-4 py-2 rounded-xl bg-[#E83E83] hover:bg-[#D62D72] text-white text-xs font-extrabold cursor-pointer"
            >
              Upload KYC Docs
            </button>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {successMsg && (
        <div className="fixed top-18 right-4 z-50 bg-[#16A36A] text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2 border border-emerald-400">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span className="text-sm font-semibold">{successMsg}</span>
        </div>
      )}

      {/* Fleet Partner Header Card */}
      <div className="bg-[#171318] text-white rounded-3xl p-6 sm:p-8 shadow-xl border border-gray-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-300">
              <span className="inline-flex items-center gap-1.5 text-[#E83E83] font-bold">
                <Building2 className="w-3.5 h-3.5" />
                <span>Fleet Partner Control Center</span>
              </span>
              <span className="text-gray-600" aria-hidden="true">·</span>
              <span className="font-mono font-bold text-white tabular-nums">
                Partner ID: {resolveDisplayPartnerId(currentUser)}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {currentUser.businessName || currentUser.name || 'Assam Regional Fleet'}
            </h1>
            <p className="text-sm text-gray-300 max-w-xl">
              Manage your commercial trucks, assign professional drivers, place bids on Northeast freight corridors, and monitor real-time company earnings.
            </p>
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3 border border-white/10 text-center">
              <span className="text-xs text-gray-300 block font-medium">Total Trucks</span>
              <span className="text-2xl font-black text-white">{totalFleetCount}</span>
            </div>
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3 border border-white/10 text-center">
              <span className="text-xs text-gray-300 block font-medium">Active Trips</span>
              <span className="text-2xl font-black text-[#E83E83]">{activeBookingsCount}</span>
            </div>
            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-3 border border-white/10 text-center col-span-2 sm:col-span-1">
              <span className="text-xs text-gray-300 block font-medium">Completed Revenue</span>
              <span className="text-xl font-black text-[#16A36A]">₹{(totalFleetRevenue).toLocaleString('en-IN')}</span>
            </div>
          </div>
        </div>

        {/* 6 Tab Navigation Pills */}
        <div className="mt-8 pt-6 border-t border-gray-800 flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
          <button
            onClick={() => setActiveTab('fleet')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
              activeTab === 'fleet'
                ? 'bg-[#E83E83] text-white shadow-md shadow-[#E83E83]/30'
                : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>My Fleet ({vehicles.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('add_vehicle')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
              activeTab === 'add_vehicle'
                ? 'bg-[#E83E83] text-white shadow-md shadow-[#E83E83]/30'
                : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Plus className="w-4 h-4" />
            <span>Add Vehicle</span>
          </button>

          <button
            onClick={() => setActiveTab('drivers')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
              activeTab === 'drivers'
                ? 'bg-[#E83E83] text-white shadow-md shadow-[#E83E83]/30'
                : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Manage Drivers ({drivers.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('loads')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
              activeTab === 'loads'
                ? 'bg-[#E83E83] text-white shadow-md shadow-[#E83E83]/30'
                : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Search className="w-4 h-4" />
            <span>Available Loads ({loads.filter(l => !isLoadOrBookingCancelled(l, null) && (l.status === 'posted' || l.status === 'bidding')).length})</span>
          </button>

          <button
            onClick={() => setActiveTab('bookings')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
              activeTab === 'bookings'
                ? 'bg-[#E83E83] text-white shadow-md shadow-[#E83E83]/30'
                : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Active Bookings ({bookings.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('earnings')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
              activeTab === 'earnings'
                ? 'bg-[#E83E83] text-white shadow-md shadow-[#E83E83]/30'
                : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <IndianRupee className="w-4 h-4" />
            <span>Fleet Earnings</span>
          </button>

          <button
            onClick={() => setActiveTab('performance')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
              activeTab === 'performance'
                ? 'bg-[#E83E83] text-white shadow-md shadow-[#E83E83]/30'
                : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Trust &amp; Performance</span>
          </button>

          <button
            onClick={() => setActiveTab('commissions')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
              activeTab === 'commissions'
                ? 'bg-[#E83E83] text-white shadow-md shadow-[#E83E83]/30'
                : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Commission &amp; Wallet</span>
          </button>

          <button
            onClick={() => setActiveTab('verification_docs')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer flex items-center gap-2 ${
              activeTab === 'verification_docs'
                ? 'bg-[#E83E83] text-white shadow-md shadow-[#E83E83]/30'
                : 'bg-white/5 text-gray-300 hover:bg-white/10 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Verification &amp; Documents</span>
          </button>
        </div>
      </div>

      {/* TAB: TRUST & PERFORMANCE */}
      {activeTab === 'performance' && <PartnerPerformanceSection user={currentUser} />}

      {/* TAB: COMMISSION & WALLET */}
      {activeTab === 'commissions' && <PartnerCommissionWallet currentUser={currentUser} />}

      {/* TAB: VERIFICATION & DOCUMENTS */}
      {activeTab === 'verification_docs' && (
        <PartnerVerificationDocumentsPanel currentUser={currentUser} defaultPartnerType="fleet_partner" />
      )}

      {/* TAB 1: MY FLEET */}
      {activeTab === 'fleet' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-[#171318]">Commercial Fleet Inventory</h2>
            <button
              onClick={() => setActiveTab('add_vehicle')}
              className="px-4 py-2 bg-[#E83E83] text-white text-xs font-bold rounded-xl shadow-md hover:bg-[#d62e73] transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Register New Truck</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {vehicles.map((v) => {
              const assignedDrv = drivers.find(d => d.id === v.assignedDriverId);
              return (
                <div 
                  key={v.id} 
                  className="bg-white rounded-3xl p-5 border border-gray-200 shadow-sm hover:shadow-md transition space-y-4"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <span className="font-mono text-base font-extrabold text-[#171318] block">
                        {v.registrationNumber}
                      </span>
                      <span className="text-xs text-[#77717A] font-medium">{v.modelName}</span>
                    </div>
                    <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold uppercase ${
                      v.isOnline 
                        ? 'bg-emerald-50 text-[#16A36A] border border-emerald-200' 
                        : 'bg-gray-100 text-[#77717A]'
                    }`}>
                      {v.isOnline ? 'Available' : 'Off Duty'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs py-2 border-y border-gray-100">
                    <div>
                      <span className="text-[#77717A] block">Capacity</span>
                      <span className="font-bold text-[#171318]">{(v.capacityKg ? (v.capacityKg / 1000).toFixed(1) : '3.5')} MT</span>
                    </div>
                    <div>
                      <span className="text-[#77717A] block">Completed Trips</span>
                      <span className="font-bold text-[#171318]">{v.completedTrips || 0}</span>
                    </div>
                  </div>

                  <div className="text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#77717A] shrink-0">Assigned Driver:</span>
                      <select
                        value={v.assignedDriverId || ''}
                        onChange={(e) => {
                          const selectedDrv = drivers.find((d) => d.id === e.target.value);
                          logisticsStore.saveVehicle({
                            ...v,
                            assignedDriverId: selectedDrv?.id || undefined,
                            driverName: selectedDrv?.name || undefined,
                            driverPhone: selectedDrv?.phone || undefined
                          });
                          showToast(
                            selectedDrv
                              ? `Assigned ${selectedDrv.name} to ${v.registrationNumber}`
                              : `Unassigned driver from ${v.registrationNumber}`,
                            'success'
                          );
                        }}
                        className="text-xs font-semibold text-[#171318] bg-gray-50 border border-gray-200 rounded-lg px-2 py-1 max-w-[165px] focus:outline-none focus:border-[#E83E83]"
                      >
                        <option value="">
                          {v.driverName ? `${v.driverName} (Current)` : '-- Unassigned --'}
                        </option>
                        {drivers.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.phone})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#77717A]">Current Location:</span>
                      <span className="font-medium text-[#171318] truncate max-w-[150px]">
                        {v.currentLocation?.city || 'Guwahati, Assam'}
                      </span>
                    </div>
                  </div>

                  <div className="pt-2 flex items-center gap-2">
                    <button
                      onClick={() => {
                        logisticsStore.toggleVehicleOnline(v.id, !v.isOnline);
                        showToast(`Status updated for ${v.registrationNumber}`);
                      }}
                      className="flex-1 py-2 rounded-xl text-xs font-bold border border-gray-300 hover:bg-gray-50 text-[#171318] transition cursor-pointer"
                    >
                      {v.isOnline ? 'Mark Offline' : 'Mark Online'}
                    </button>
                    <button
                      onClick={() => {
                        setSelectedVehicleForBid(v.id);
                        setActiveTab('loads');
                      }}
                      className="px-3 py-2 bg-[#FFF0F6] text-[#E83E83] rounded-xl text-xs font-bold hover:bg-[#ffe2ee] transition cursor-pointer"
                    >
                      Find Load
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: ADD VEHICLE */}
      {activeTab === 'add_vehicle' && (
        <div className="max-w-2xl mx-auto bg-white rounded-3xl p-6 sm:p-8 border border-gray-200 shadow-sm space-y-6">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-[#171318]">Add Commercial Vehicle to Fleet</h2>
            <p className="text-xs text-[#77717A]">
              Register trucks, trailers, or mini-trucks. Vehicles are automatically linked to your fleet operator account.
            </p>
          </div>

          <form onSubmit={handleAddVehicle} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#171318]">Vehicle Registration Number *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. AS01DH3748"
                  maxLength={12}
                  value={newRegNo}
                  onChange={(e) => setNewRegNo(normalizeVehicleNumber(e.target.value))}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono uppercase focus:outline-none focus:ring-2 ${
                    newRegNo && !validateVehicleNumber(newRegNo).valid
                      ? 'border-rose-500 focus:ring-rose-500'
                      : 'border-gray-300 focus:ring-[#E83E83]'
                  }`}
                />
                {newRegNo && !validateVehicleNumber(newRegNo).valid && (
                  <p className="text-[11px] font-medium text-rose-600">
                    {validateVehicleNumber(newRegNo).error}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#171318]">Make & Model *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Tata 407 Gold / Eicher Pro"
                  value={newModel}
                  onChange={(e) => setNewModel(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#E83E83]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#171318]">Category</label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as VehicleCategoryType)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#E83E83]"
                >
                  {vehicleCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.capacityTonnes}T)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#171318]">Payload Capacity (Metric Tons)</label>
                <input
                  type="number"
                  step="0.1"
                  required
                  placeholder="e.g. 4.5"
                  value={newCapacity}
                  onChange={(e) => setNewCapacity(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#E83E83]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[#171318]">Assign Driver (Optional)</label>
              <select
                value={newDriverId}
                onChange={(e) => setNewDriverId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#E83E83]"
              >
                <option value="">-- Assign Later --</option>
                {drivers.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.phone})
                  </option>
                ))}
              </select>
            </div>

            <div className="pt-4 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('fleet')}
                className="px-5 py-2.5 rounded-xl border border-gray-300 text-sm font-semibold text-[#171318] hover:bg-gray-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 bg-[#E83E83] text-white text-sm font-bold rounded-xl shadow-md hover:bg-[#d62e73] transition cursor-pointer"
              >
                Save Vehicle to Fleet
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 3: MANAGE DRIVERS */}
      {activeTab === 'drivers' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-[#171318]">Fleet Drivers</h2>
              <p className="text-xs text-[#77717A]">Assign drivers to trucks, verify licenses, and monitor safety</p>
            </div>
            <button
              onClick={() => setShowAddDriverModal(true)}
              className="px-4 py-2 bg-[#E83E83] text-white text-xs font-bold rounded-xl shadow-md hover:bg-[#d62e73] transition flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Driver</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {drivers.map((drv) => {
              const assignedVeh = vehicles.find(v => v.assignedDriverId === drv.id);
              return (
                <div 
                  key={drv.id}
                  className="bg-white rounded-3xl p-5 border border-gray-200 shadow-sm space-y-3"
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-[#FFF0F6] text-[#E83E83] font-black text-sm flex items-center justify-center">
                        {drv.name.charAt(0)}
                      </div>
                      <div>
                        <span className="font-bold text-sm text-[#171318] block">{drv.name}</span>
                        <span className="text-xs text-[#77717A] flex items-center gap-1">
                          <Phone className="w-3 h-3" />
                          <span>{drv.phone}</span>
                        </span>
                      </div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-[#16A36A] font-bold border border-emerald-200">
                      Verified
                    </span>
                  </div>

                  <div className="text-xs space-y-1 bg-gray-50 rounded-2xl p-3">
                    <div className="flex justify-between">
                      <span className="text-[#77717A]">Assigned Truck:</span>
                      <span className="font-bold text-[#171318]">
                        {assignedVeh ? assignedVeh.registrationNumber : 'None'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <a
                      href={`tel:${drv.phone}`}
                      className="flex-1 py-2 rounded-xl text-xs font-bold bg-[#171318] text-white text-center hover:bg-black transition"
                    >
                      Call Driver
                    </a>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Add Driver Modal */}
          {showAddDriverModal && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-base text-[#171318]">Register Fleet Driver</h3>
                  <button 
                    onClick={() => setShowAddDriverModal(false)}
                    className="p-1 rounded-lg text-gray-400 hover:text-black cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleAddDriver} className="space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#171318]">Driver Full Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Ramesh Kalita"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#E83E83]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#171318]">Mobile Number *</label>
                    <input
                      type="tel"
                      required
                      placeholder="10-digit mobile number"
                      value={driverPhone}
                      onChange={(e) => setDriverPhone(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#E83E83]"
                    />
                  </div>

                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddDriverModal(false)}
                      className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-semibold text-[#171318]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-[#E83E83] text-white text-xs font-bold rounded-xl shadow-md hover:bg-[#d62e73]"
                    >
                      Add Driver
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AVAILABLE LOADS */}
      {activeTab === 'loads' && (
        <div className="space-y-4">
          {kycBlockedForNewLoads && (
            <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-amber-950 space-y-0.5">
                <p className="font-bold text-sm">Fleet / Vehicle Document Verification Required for New Loads</p>
                <p>{kycBlockReason}</p>
                <p className="text-[11px] text-amber-800">
                  Existing active bookings, POD uploads, payments, and support remain fully accessible.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('verification_docs')}
                className="px-4 py-2 rounded-xl bg-[#171318] hover:bg-black text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Open Verification &amp; Documents
              </button>
            </div>
          )}
          {commissionAccess?.isRestricted && (
            <div className="bg-rose-50 border border-rose-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-rose-900 space-y-0.5">
                <p className="font-bold text-sm">New Load Access Paused — Overdue Zuggi Commission</p>
                <p>{commissionAccess.restrictionReason}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('commissions')}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Pay Commission Now
              </button>
            </div>
          )}
          {(() => {
            const activeTrip = findPartnerActiveTripBooking(bookings, loads, currentUser);
            if (activeTrip) {
              return (
                <div className="bg-white rounded-2xl p-5 sm:p-6 border border-orange-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-orange-50 text-[#F97316] text-[11px] font-bold uppercase">
                        Active Trip Lock
                      </span>
                      <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight">
                        Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.
                      </h2>
                      <p className="text-xs text-[#64748B]">
                        Active Trip: <strong className="text-[#0F172A]">{activeTrip.pickup?.city} → {activeTrip.delivery?.city}</strong>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (onViewBookingDetails) {
                        onViewBookingDetails(activeTrip.id);
                      } else {
                        setActiveTab('bookings');
                      }
                    }}
                    className="h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all cursor-pointer"
                  >
                    <Truck className="w-4 h-4" />
                    <span>Open Active Trip</span>
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              );
            }
            return (
              <>
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-xl font-bold text-[#0F172A]">Available Northeast Loads</h2>
              <p className="text-xs text-[#64748B]">Submit competitive quotations directly from your commercial fleet</p>
            </div>
          </div>

          <div className="space-y-3">
            {loads.filter(l => !isLoadOrBookingCancelled(l, null) && (l.status === 'posted' || l.status === 'bidding')).map((load) => (
              <div 
                key={load.id}
                className="bg-white rounded-3xl p-5 border border-gray-200 shadow-sm hover:shadow-md transition space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-base text-[#171318] block">{load.goodsDescription}</span>
                    <span className="text-xs text-[#77717A]">Weight: {(load.weightKg ? (load.weightKg / 1000).toFixed(1) : '3.5')} MT • Vehicle: {load.requiredVehicleCategory}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-[#77717A] block">Target Freight Budget</span>
                    <span className="text-lg font-black text-[#16A36A]">₹{(load.targetBudgetInr || 22000).toLocaleString('en-IN')}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-gray-50 rounded-2xl p-3 text-xs">
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-[#E83E83] shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[#77717A] block">Pickup Location</span>
                      <span className="font-semibold text-[#171318]">{load.pickup?.city || 'Guwahati'}</span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-[#16A36A] shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[#77717A] block">Delivery Location</span>
                      <span className="font-semibold text-[#171318]">{load.delivery?.city || 'Dibrugarh'}</span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-[#77717A]">
                    Posted by: <span className="font-semibold text-[#171318]">{load.customerName || 'Verified Shipper'}</span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleInstantAcceptLoad(load)}
                      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow-md transition cursor-pointer flex items-center gap-1.5"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>Instant Accept & Dispatch</span>
                    </button>
                    <button
                      onClick={() => {
                        setSelectedLoadForBid(load);
                        setBidAmount(load.targetBudgetInr || 20000);
                        setSelectedVehicleForBid(vehicles[0]?.id || '');
                      }}
                      className="px-5 py-2.5 bg-[#E83E83] text-white text-xs font-bold rounded-xl shadow-md hover:bg-[#d62e73] transition cursor-pointer flex items-center gap-1.5"
                    >
                      <span>Submit Fleet Bid</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
              </>
            );
          })()}

          {/* Bid Modal */}
          {selectedLoadForBid && (
            <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-gray-200 shadow-2xl space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-base text-[#171318]">Submit Quotation</h3>
                  <button 
                    onClick={() => setSelectedLoadForBid(null)}
                    className="p-1 rounded-lg text-gray-400 hover:text-black cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="bg-gray-50 rounded-2xl p-3 text-xs space-y-1">
                  <p className="font-bold text-[#171318]">{selectedLoadForBid.goodsDescription}</p>
                  <p className="text-[#77717A]">
                    {selectedLoadForBid.pickup?.city} → {selectedLoadForBid.delivery?.city}
                  </p>
                </div>

                <form onSubmit={handlePlaceBid} className="space-y-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#171318]">Select Fleet Vehicle</label>
                    <select
                      value={selectedVehicleForBid}
                      onChange={(e) => setSelectedVehicleForBid(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#E83E83]"
                    >
                      {vehicles.map(v => (
                        <option key={v.id} value={v.id}>
                          {v.registrationNumber} ({v.modelName} - {(v.capacityKg ? (v.capacityKg / 1000).toFixed(1) : '3.5')} MT)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#171318]">Your Freight Quote (₹ INR) *</label>
                    <input
                      type="number"
                      required
                      min="1000"
                      value={bidAmount}
                      onChange={(e) => setBidAmount(parseInt(e.target.value) || 0)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-base font-bold text-[#171318] focus:outline-none focus:ring-2 focus:ring-[#E83E83]"
                    />
                    <p className="text-[11px] text-[#77717A]">Direct freight settlement on delivery · Platform commission via Zuggi UPI</p>
                  </div>

                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedLoadForBid(null)}
                      className="px-4 py-2 rounded-xl border border-gray-300 text-xs font-semibold text-[#171318]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-[#E83E83] text-white text-xs font-bold rounded-xl shadow-md hover:bg-[#d62e73]"
                    >
                      Confirm Bid
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: ACTIVE BOOKINGS */}
      {activeTab === 'bookings' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-bold text-[#171318]">Active Fleet Bookings</h2>
          </div>

          <div className="space-y-3">
            {bookings.length === 0 ? (
              <div className="bg-white rounded-3xl p-8 text-center text-[#77717A] text-sm border border-gray-200">
                No active bookings currently. Bid on available loads to receive consignments.
              </div>
            ) : (
              bookings.map((booking) => {
                const cancelMeta = extractCancellationMetadata(loadById.get(booking.loadId), booking);
                return (
                <div 
                  key={booking.id}
                  className={`rounded-3xl p-5 border shadow-sm space-y-4 ${
                    cancelMeta.isCancelled
                      ? 'bg-slate-50 border-rose-200'
                      : 'bg-white border-gray-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-xs text-[#E83E83] font-bold block">
                        Booking #{booking.id}
                      </span>
                      <span className="font-bold text-base text-[#171318]">
                        {booking.pickup?.city || 'Guwahati'} → {booking.delivery?.city || 'Dibrugarh'}
                      </span>
                    </div>
                    <span className={`text-xs px-3 py-1 rounded-full font-bold uppercase self-start sm:self-auto ${
                      cancelMeta.isCancelled
                        ? 'bg-rose-100 text-rose-800 border border-rose-300'
                        : booking.status === 'completed'
                        ? 'bg-emerald-50 text-[#16A36A]'
                        : 'bg-amber-50 text-[#E9A23B]'
                    }`}>
                      {cancelMeta.isCancelled ? 'Cancelled' : booking.status.replace('_', ' ')}
                    </span>
                  </div>

                  {cancelMeta.isCancelled ? (
                    <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 space-y-1">
                      <div className="font-bold">Shipment Cancelled · Read-Only Log</div>
                      <div>Reason: {cancelMeta.cancellationReason}</div>
                      <div className="text-[11px] text-rose-600">
                        Trip execution, GPS tracking, and customer contact are disabled.
                      </div>
                    </div>
                  ) : (
                  <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-gray-50 rounded-2xl p-3 text-xs">
                    <div>
                      <span className="text-[#77717A] block">Truck Assigned</span>
                      <span className="font-bold text-[#171318] font-mono">
                        {logisticsStore.getVehicleById(booking.vehicleId)?.registrationNumber || booking.vehicleId || 'Pending'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#77717A] block">Driver</span>
                      <span className="font-bold text-[#171318]">
                        {logisticsStore.getVehicleById(booking.vehicleId)?.driverName ||
                          logisticsStore.getUserById(booking.driverId)?.name ||
                          'Fleet Driver'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#77717A] block">Driver Payable</span>
                      <span className="font-bold text-[#16A36A]">₹{(booking.netDriverPayableInr || 0).toLocaleString('en-IN')}</span>
                    </div>
                    <div>
                      <span className="text-[#77717A] block">Payment Status</span>
                      <span className="font-bold text-[#171318] capitalize">{booking.paymentStatus || 'Secured'}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100">
                    <span className="text-xs text-[#77717A]">
                      Cargo: <strong>{booking.goodsDescription}</strong> ({((booking.weightKg || 0) / 1000).toFixed(1)}T)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          const l = loads.find(item => item.id === booking.loadId) || {
                            id: booking.loadId,
                            customerId: booking.customerId,
                            customerName: 'Verified Shipper',
                            customerPhone: '+919864012345',
                            pickup: booking.pickup,
                            delivery: booking.delivery,
                            goodsCategory: 'general_freight' as any,
                            goodsDescription: booking.goodsDescription,
                            weightKg: booking.weightKg,
                            packageCount: 1,
                            declaredValueInr: booking.totalAgreedAmountInr,
                            requiredVehicleCategory: 'tata_407',
                            requiredBodyType: 'closed_container',
                            loadType: 'full_load',
                            specialRequirements: { fragile: false, coveredTruck: true, refrigerationNeeded: false, loadingHelpersNeeded: 1, unloadingHelpersNeeded: 1, eWayBillAvailable: true },
                            pricingMode: 'instant_fixed',
                            estimatedDistanceKm: 420,
                            estimatedDurationHours: 10,
                            status: booking.status,
                            createdAt: new Date().toISOString(),
                            pickupDateTime: new Date().toISOString(),
                            expectedDeliveryDateTime: new Date(Date.now() + 86400000).toISOString(),
                            matchedVehicleCount: 1,
                            deliveryOtp: booking.deliveryOtp,
                            assignedBookingId: booking.id
                          };
                          setSelectedLoadForAssign(l);
                        }}
                        className="px-3.5 py-1.5 bg-[#E83E83] hover:bg-[#d62e73] text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Assign Vehicle & Driver</span>
                      </button>

                      <button
                        onClick={() => {
                          setLiveTrackingTripId(booking.id || 'trip_demo_01');
                          setShowLiveTrackingModal(true);
                        }}
                        className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm transition flex items-center gap-1.5 cursor-pointer"
                      >
                        <Radio className="w-3.5 h-3.5" />
                        <span>Live GPS Tracker</span>
                      </button>

                      {onViewBookingDetails && (
                        <button
                          onClick={() => onViewBookingDetails(booking.id)}
                          className="px-3.5 py-1.5 bg-[#171318] text-white text-xs font-semibold rounded-xl hover:bg-black transition cursor-pointer"
                        >
                          Trip Details
                        </button>
                      )}
                    </div>
                  </div>
                  </>
                  )}
                </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 6: FLEET EARNINGS */}
      {activeTab === 'earnings' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-3xl p-6 border border-gray-200 shadow-sm space-y-2">
              <span className="text-xs font-bold text-[#77717A] uppercase tracking-wider block">Total Disbursed</span>
              <span className="text-3xl font-black text-[#16A36A]">₹{(totalFleetRevenue).toLocaleString('en-IN')}</span>
              <p className="text-xs text-[#77717A]">Direct settlements into registered bank account</p>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-gray-200 shadow-sm space-y-2">
              <span className="text-xs font-bold text-[#77717A] uppercase tracking-wider block">Active Transit Freight</span>
              <span className="text-3xl font-black text-[#E83E83]">₹{inEscrowTotal.toLocaleString('en-IN')}</span>
              <p className="text-xs text-[#77717A]">Direct settlement on delivery confirmation</p>
            </div>

            <div className="bg-white rounded-3xl p-6 border border-gray-200 shadow-sm space-y-2">
              <span className="text-xs font-bold text-[#77717A] uppercase tracking-wider block">Active Fleet</span>
              <span className="text-3xl font-black text-[#171318]">{activeFleetCount} / {totalFleetCount}</span>
              <p className="text-xs text-[#77717A]">Trucks online generating revenue</p>
            </div>
          </div>

          <div className="bg-white rounded-3xl p-6 border border-gray-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-[#171318]">Vehicle-Wise Earnings Breakdown</h3>
              <button
                onClick={() => {
                  exportAdminMasterReportCsv(bookings, loads);
                  showToast('Fleet bookings CSV report downloaded.', 'success');
                }}
                className="px-3.5 py-1.5 bg-[#FFF0F6] text-[#E83E83] rounded-xl text-xs font-bold flex items-center gap-1.5 hover:bg-[#ffe2ee] transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Report</span>
              </button>
            </div>

            <div className="divide-y divide-gray-100">
              {vehicles.map((v) => {
                const vehicleBookings = bookings.filter((b) => b.vehicleId === v.id && (b.status === 'completed' || b.status === 'delivered'));
                const tripCount = Math.max(vehicleBookings.length, v.completedTrips || 0);
                const actualRevenue = vehicleBookings.reduce((sum, b) => sum + (b.netDriverPayableInr || b.totalAgreedAmountInr || 0), 0);
                const avgFare = vehicleBookings.length > 0 ? Math.round(actualRevenue / vehicleBookings.length) : 0;
                return (
                  <div key={v.id} className="py-3 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono font-bold text-sm text-[#171318] block">{v.registrationNumber}</span>
                      <span className="text-[#77717A]">{v.modelName} • {tripCount} trips completed</span>
                    </div>
                    <div className="text-right">
                      <span className="font-black text-sm text-[#16A36A] block">
                        ₹{actualRevenue.toLocaleString('en-IN')}
                      </span>
                      <span className="text-[10px] text-[#77717A]">
                        {vehicleBookings.length > 0 ? `Avg ₹${avgFare.toLocaleString('en-IN')} / trip` : `${tripCount} historical trips`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TRIP ASSIGNMENT MODAL */}
      {selectedLoadForAssign && (
        <TripAssignModal
          load={selectedLoadForAssign}
          currentUser={currentUser}
          isOpen={true}
          onClose={() => setSelectedLoadForAssign(null)}
          onAssigned={(tripRes) => {
            showToast(`Vehicle ${tripRes.vehicle.vehicle_number} and driver ${tripRes.driver.name} assigned!`);
          }}
        />
      )}

      {/* LIVE SHIPPER TRACKING SCREEN MODAL (PREVIEW FOR FLEET OWNER) */}
      {showLiveTrackingModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/70 backdrop-blur-sm animate-fade-in">
          <div className="relative w-full max-w-4xl bg-white rounded-3xl shadow-2xl border border-gray-200 overflow-hidden flex flex-col max-h-[92vh] p-4 sm:p-6">
            <div className="flex items-center justify-between pb-3 border-b border-gray-100 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></span>
                <h3 className="font-black text-sm text-[#171318]">Live Shipper Tracking View Preview</h3>
              </div>
              <button
                onClick={() => setShowLiveTrackingModal(false)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-black cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1">
              <ShipperLiveTrackingScreen tripId={liveTrackingTripId} />
            </div>
          </div>
        </div>
      )}

      <CommissionTermsModal
        open={Boolean(pendingCommissionLoad)}
        onClose={() => setPendingCommissionLoad(null)}
        onOpenCommissionsTab={() => setActiveTab('commissions')}
        freightAmountInr={pendingCommissionLoad ? Number(pendingCommissionLoad.targetBudgetInr || 22000) : 0}
        vehicleCategory={pendingCommissionLoad?.requiredVehicleCategory}
        routeLabel={
          pendingCommissionLoad
            ? `${pendingCommissionLoad.pickup?.city || 'Pickup'} → ${pendingCommissionLoad.delivery?.city || 'Delivery'}`
            : undefined
        }
        onConfirmAccept={() => {
          const target = pendingCommissionLoad;
          setPendingCommissionLoad(null);
          if (target) executeInstantAcceptLoad(target);
        }}
      />
    </div>
  );
};
