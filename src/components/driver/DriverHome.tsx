import React, { useState, useEffect } from 'react';
import { 
  Truck, 
  Power, 
  MapPin, 
  Phone, 
  Navigation, 
  CheckCircle2, 
  AlertCircle, 
  LifeBuoy, 
  IndianRupee, 
  History, 
  Clock, 
  Package, 
  ShieldCheck, 
  ChevronRight, 
  ArrowRight,
  ExternalLink,
  MessageSquare,
  Radio,
  Zap,
  Lock,
  RefreshCw
} from 'lucide-react';
import { Booking, CommercialVehicle, LoadItem, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { showToast } from '../shared/Toast';
import { PartnerOnboardingModal } from '../partner/PartnerOnboardingModal';
import { CommissionLockBanner } from './CommissionLockBanner';
import { PendingCommissionCard } from './PendingCommissionCard';
import { NortheastHighwayAlerts } from './NortheastHighwayAlerts';
import { PartnerPerformanceSection } from '../trust/PartnerPerformanceSection';
import { PartnerCommissionWallet } from './PartnerCommissionWallet';
import { CommissionTermsModal } from '../commission/CommissionTermsModal';
import { commissionClient, type CommissionAccessStatus } from '../../services/commissionClient';
import { PartnerVerificationDocumentsPanel } from '../kyc/PartnerVerificationDocumentsPanel';
import { kycClient, type KycEligibilityResult } from '../../services/kycClient';
import {
  DevicePermissionsSnapshot,
  areCoreDriverPermissionsGranted,
  getDevicePermissionsSnapshot
} from '../../utils/devicePermissions';
import { formatIstDateTime } from '../../utils/dateTime';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import {
  findPartnerActiveTripBooking,
  isBookingAssignedToPartner,
  isLoadAssignedToPartner
} from '../../utils/partnerAssignment';
import { isLoadOrBookingCancelled } from '../../utils/loadCancellation';

interface DriverHomeProps {
  currentUser: User;
  onNavigateToFindLoads: () => void;
  onNavigateToTrip: (bookingId: string) => void;
  onNavigateToFleet: () => void;
  onNavigateToEarnings: () => void;
  onNavigateToTripHistory: () => void;
  onOpenSupport?: (loadId?: string) => void;
  onOpenPermissions?: () => void;
}

export const DriverHome: React.FC<DriverHomeProps> = ({
  currentUser,
  onNavigateToFindLoads,
  onNavigateToTrip,
  onNavigateToFleet,
  onNavigateToEarnings,
  onNavigateToTripHistory,
  onOpenSupport,
  onOpenPermissions
}) => {
  const [liveUser, setLiveUser] = useState<User>(currentUser);
  const [vehicles, setVehicles] = useState<CommercialVehicle[]>([]);
  const [activeBooking, setActiveBooking] = useState<Booking | undefined>(undefined);
  const [driverBookings, setDriverBookings] = useState<Booking[]>([]);
  const [openLoads, setOpenLoads] = useState<LoadItem[]>([]);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [partnerEligibility, setPartnerEligibility] = useState(() => 
    logisticsStore.checkPartnerBookingEligibility(currentUser.id)
  );
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [permSnap, setPermSnap] = useState<DevicePermissionsSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    const loadPerms = () => {
      getDevicePermissionsSnapshot().then((snap) => {
        if (active) setPermSnap(snap);
      });
    };
    loadPerms();
    const onFocus = () => loadPerms();
    const onPermUpdated = () => loadPerms();
    window.addEventListener('focus', onFocus);
    window.addEventListener('zuggi-permissions-updated', onPermUpdated);
    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('zuggi-permissions-updated', onPermUpdated);
    };
  }, []);

  // Active section for the driver tabs
  const [activeDriverTab, setActiveDriverTab] = useState<'trips' | 'pickup' | 'navigation' | 'status' | 'support' | 'highway_alerts' | 'performance' | 'commissions' | 'verification_docs'>('trips');
  const [commissionAccess, setCommissionAccess] = useState<CommissionAccessStatus | null>(null);
  const [kycEligibility, setKycEligibility] = useState<KycEligibilityResult | null>(null);
  const [pendingCommissionLoad, setPendingCommissionLoad] = useState<LoadItem | null>(null);

  useEffect(() => {
    const update = () => {
      setLiveUser(logisticsStore.getUserById(currentUser.id) || currentUser);
      setPartnerEligibility(logisticsStore.checkPartnerBookingEligibility(currentUser.id));
      const allVehicles = logisticsStore.getVehicles().filter((v) => !v.isBlocked);
      const myVehicles = allVehicles.filter(
        (v) => v.ownerId === currentUser.id || v.assignedDriverId === currentUser.id
      );
      setVehicles(myVehicles);

      const allLoads = logisticsStore.getLoads();
      const loadById = new Map(allLoads.map((l) => [l.id, l]));
      const allBookings = logisticsStore.getBookings();
      const myBookings = allBookings.filter((b) => {
        if (currentUser.isTestAccount && b.isTestBooking) return true;
        return isBookingAssignedToPartner(b, loadById.get(b.loadId), currentUser);
      });
      setDriverBookings(myBookings);

      const active = findPartnerActiveTripBooking(allBookings, allLoads, currentUser);
      setActiveBooking(active);

      const availableLoads = allLoads.filter((l) => {
        if (l.isBlocked) return false;
        if (isLoadOrBookingCancelled(l, null)) return false;
        const st = String(l.status || '').toLowerCase();
        if (st !== 'posted' && st !== 'bidding') return false;
        // Hide loads explicitly assigned to a different partner
        const assignedToOther =
          Boolean(l.partnerId || l.assignedPartnerId || l.driverId) &&
          !isLoadAssignedToPartner(l, currentUser);
        return !assignedToOther;
      });
      setOpenLoads(availableLoads);
    };
    update();
    // Sync authoritative backend Admin approval status & latest assigned trips on dashboard open
    logisticsStore.refreshPartnerVerificationStatus(currentUser).then(() => update());
    const unsub = logisticsStore.subscribe(update);
    const runLiveRefresh = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void logisticsStore.forceLiveRefresh().then(() => update()).catch(() => {});
    };
    const intervalId = window.setInterval(runLiveRefresh, 12_000);
    const onFocus = () => runLiveRefresh();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runLiveRefresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsub();
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [currentUser.id, currentUser.phone, currentUser.isTestAccount]);

  const primaryVehicle = vehicles[0];
  const isOnline = primaryVehicle?.isOnline ?? false;

  const showNotification = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(null), 3500);
  };

  const handleRefreshApprovalStatus = async () => {
    setIsCheckingStatus(true);
    try {
      const status = await logisticsStore.refreshPartnerVerificationStatus(currentUser);
      setPartnerEligibility(logisticsStore.checkPartnerBookingEligibility(currentUser.id));
      if (status.isVerified) {
        showToast('Account approved! You can now go online, bid, and accept loads.', 'success');
      } else if (status.isBlocked) {
        showToast('Account is currently suspended by Admin.', 'error');
      } else {
        showToast('Still pending backend Admin verification. Please check back soon.', 'info');
      }
    } finally {
      setIsCheckingStatus(false);
    }
  };

  const handleToggleOnline = () => {
    if (!partnerEligibility.isEligible) {
      showToast('Pending Admin verification: you cannot go online until approved.', 'error');
      setIsOnboardingOpen(true);
      return;
    }
    if (!isOnline && permSnap && permSnap.location !== 'granted' && permSnap.location !== 'unsupported') {
      showToast('Please allow GPS Location access before going online for trips.', 'info');
      onOpenPermissions?.();
      return;
    }
    if (primaryVehicle) {
      if (primaryVehicle.isBlocked) {
        showToast(`Vehicle blocked: ${primaryVehicle.blockedReason || 'Contact Admin'}`, 'error');
        return;
      }
      if (primaryVehicle.verificationStatus !== 'verified') {
        showToast(`Truck ${primaryVehicle.registrationNumber} is pending Admin RC verification.`, 'error');
        return;
      }
      logisticsStore.toggleVehicleOnline(primaryVehicle.id, !isOnline);
      showNotification(isOnline ? 'You are now Offline' : 'You are now Online and ready for loads!');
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
  }, [currentUser.id, activeDriverTab]);

  const kycBlockedForNewLoads = Boolean(
    kycEligibility &&
      ((kycEligibility.hasKycProfile && !kycEligibility.partnerEligibleForNewLoads) ||
        kycEligibility.expiredDocumentsCount > 0 ||
        (kycEligibility.totalRegisteredVehiclesCount > 0 && kycEligibility.eligibleVehiclesCount === 0))
  );
  const kycBlockReason =
    kycEligibility?.blockingReasons?.[0] ||
    'Complete Driver KYC and ensure your licence and vehicle documents are verified and non-expired before accepting new loads.';

  const executeInstantAccept = (load: LoadItem) => {
    const res = logisticsStore.instantAcceptLoad(load.id, currentUser, primaryVehicle?.id);
    if (!res.success || !res.bookingId) {
      showToast(res.message || 'Could not start ride.', 'error');
      return;
    }
    const freightAmt = Number(load.targetBudgetInr || Math.round((load.estimatedDistanceKm || 100) * 34));
    void commissionClient
      .acceptCommissionTerms({
        bookingId: res.bookingId,
        loadId: load.id,
        freightAmountInr: freightAmt,
        vehicleCategory: primaryVehicle?.category || load.requiredVehicleCategory,
        transporterId: currentUser.id,
        transporterName: currentUser.businessName || currentUser.name,
        driverId: currentUser.id,
        customerId: load.customerId,
        customerName: load.customerName,
        termsAccepted: true
      })
      .catch(() => {});
    showToast(res.message, 'success');
    onNavigateToTrip(res.bookingId);
  };

  const handleInstantAccept = (loadId: string) => {
    if (liveUser.hasUnpaidCommission) {
      showToast('Account locked: settle pending Zuggi platform commission via UPI UTR to accept loads.', 'error');
      return;
    }
    if (!partnerEligibility.isEligible) {
      showToast(`Load access locked: ${partnerEligibility.reason}`, 'error');
      setIsOnboardingOpen(true);
      return;
    }
    if (activeBooking) {
      showToast('Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.', 'error');
      return;
    }
    if (kycBlockedForNewLoads) {
      showToast(kycBlockReason, 'error');
      setActiveDriverTab('verification_docs');
      return;
    }
    if (commissionAccess?.isRestricted) {
      showToast('New load acceptance paused due to overdue Zuggi commission. Please clear dues in Zuggi Commission & Payments.', 'error');
      setActiveDriverTab('commissions');
      return;
    }
    const targetLoad = openLoads.find((l) => l.id === loadId);
    if (targetLoad) {
      setPendingCommissionLoad(targetLoad);
      return;
    }
    const res = logisticsStore.instantAcceptLoad(loadId, currentUser, primaryVehicle?.id);
    if (!res.success || !res.bookingId) {
      showToast(res.message || 'Could not start ride.', 'error');
      return;
    }
    showToast(res.message, 'success');
    onNavigateToTrip(res.bookingId);
  };

  const handleUpdateTripStatus = (newStatus: 'assigned' | 'at_pickup' | 'in_transit' | 'at_destination' | 'completed') => {
    if (!activeBooking) return;
    if (newStatus === 'completed') {
      onNavigateToTrip(activeBooking.id);
      return;
    }
    logisticsStore.updateBookingMilestone(activeBooking.id, newStatus as any);
    showNotification(`Status updated to: ${newStatus.replace('_', ' ').toUpperCase()}`);
  };

  const primaryMobileTabs = [
    { id: 'trips' as const, label: 'Trips', icon: Truck },
    { id: 'pickup' as const, label: 'Pickup', icon: Package },
    { id: 'navigation' as const, label: 'Route', icon: Navigation },
    { id: 'commissions' as const, label: 'Wallet', icon: IndianRupee },
    { id: 'verification_docs' as const, label: 'Docs', icon: ShieldCheck }
  ];

  const allSectionTabs = [
    { id: 'trips' as const, label: 'My Trips', icon: Truck },
    { id: 'pickup' as const, label: 'Pickup', icon: Package },
    { id: 'navigation' as const, label: 'Route GPS', icon: Navigation },
    { id: 'status' as const, label: 'Trip Status', icon: CheckCircle2 },
    { id: 'support' as const, label: 'Support', icon: LifeBuoy },
    { id: 'highway_alerts' as const, label: 'Highway Alerts', icon: Radio },
    { id: 'performance' as const, label: 'Trust & Score', icon: ShieldCheck },
    { id: 'commissions' as const, label: 'Wallet', icon: IndianRupee },
    { id: 'verification_docs' as const, label: 'KYC & Docs', icon: ShieldCheck }
  ];

  return (
    <div className="space-y-4 sm:space-y-5 pb-24 md:pb-20 max-w-5xl mx-auto">
      {/* Toast Alert */}
      {feedbackMsg && (
        <div className="fixed top-18 right-4 z-50 bg-emerald-600 text-white px-5 py-3 rounded-2xl shadow-xl flex items-center gap-2">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span className="text-sm font-bold">{feedbackMsg}</span>
        </div>
      )}

      {/* REQUIRED DEVICE PERMISSIONS PROMPT BAR */}
      {permSnap && !areCoreDriverPermissionsGranted(permSnap) && (
        <div className="bg-white rounded-2xl p-4 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#0F172A] tracking-tight">
                App Permissions Needed (GPS Location, Camera &amp; Alerts)
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                Allow Location for live trip tracking, Camera for e-POD &amp; Bilty photos, and Contacts for emergency support.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenPermissions?.()}
            className="min-h-[44px] px-4 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm shadow-orange-500/20"
          >
            Grant Access
          </button>
        </div>
      )}

      {/* DRIVER STATUS HERO CARD - Unified Light Design */}
      <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            {(() => {
              const selfie = liveUser.selfieUrl || logisticsStore.getPartnerApplicationByUserId(liveUser.id)?.profilePhotoUrl;
              return selfie ? (
                <img
                  src={selfie}
                  alt={liveUser.name}
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-2xl object-cover ring-2 ring-orange-100 shrink-0"
                />
              ) : null;
            })()}
            <button
              onClick={handleToggleOnline}
              disabled={!primaryVehicle}
              className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all active:scale-[0.98] cursor-pointer shrink-0 shadow-sm ${
                !primaryVehicle
                  ? 'bg-slate-100 text-slate-400'
                  : isOnline
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-500/20'
                  : 'bg-[#F97316] hover:bg-[#EA580C] text-white shadow-orange-500/20'
              }`}
              title="Toggle Online/Offline"
            >
              <Power className="w-7 h-7" />
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-lg font-extrabold text-[#0F172A] tracking-tight">
                  {!partnerEligibility.isEligible
                    ? 'Verification Pending'
                    : isOnline
                    ? 'Ready for Loads'
                    : 'Offline / On Break'}
                </span>
                <span
                  className={`text-[11px] px-2.5 py-0.5 rounded-full font-bold uppercase ${
                    !partnerEligibility.isEligible
                      ? 'bg-amber-50 text-amber-800'
                      : isOnline
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  {!partnerEligibility.isEligible ? 'Pending Admin' : isOnline ? 'Online' : 'Paused'}
                </span>
              </div>
              <p className="text-xs text-[#64748B] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  Partner ID:{' '}
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                    {resolveDisplayPartnerId(liveUser)}
                  </span>
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <span>
                  Truck:{' '}
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                    {primaryVehicle?.registrationNumber || 'No Vehicle Linked'}
                  </span>
                  {primaryVehicle?.modelName ? ` (${primaryVehicle.modelName})` : ''}
                </span>
              </p>
            </div>
          </div>

          {/* Quick Driver Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {onOpenPermissions && (
              <button
                type="button"
                onClick={onOpenPermissions}
                className="min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-50 hover:bg-slate-100 active:scale-[0.98] text-[#0F172A] text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                title="Manage Location, Camera, Alerts & Contacts permissions"
              >
                <ShieldCheck className="w-4 h-4 text-[#F97316]" />
                <span>Permissions</span>
              </button>
            )}

            <button
              onClick={onNavigateToTripHistory}
              className="flex-1 sm:flex-none min-h-[44px] px-3.5 py-2 rounded-2xl bg-slate-50 hover:bg-slate-100 active:scale-[0.98] text-[#0F172A] text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <History className="w-4 h-4 text-emerald-600" />
              <span>History</span>
            </button>

            <button
              onClick={onNavigateToEarnings}
              className="flex-1 sm:flex-none min-h-[44px] px-4 py-2 rounded-2xl bg-orange-50 hover:bg-orange-100 active:scale-[0.98] text-[#F97316] text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <IndianRupee className="w-4 h-4" />
              <span>Earnings</span>
            </button>
          </div>
        </div>

        {/* Desktop Section Navigation Pills */}
        <div className="hidden md:flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
          {allSectionTabs.map((tab) => {
            const active = activeDriverTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveDriverTab(tab.id)}
                className={`min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-bold transition-all active:scale-[0.98] whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#F97316] text-white shadow-sm shadow-orange-500/20'
                    : 'bg-slate-50 text-[#64748B] hover:bg-slate-100 hover:text-[#0F172A]'
                }`}
              >
                <tab.icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Mobile Secondary Quick-Pills (for non-bottom-nav sections) */}
        <div className="md:hidden grid grid-cols-4 gap-1.5 pt-3 border-t border-slate-100">
          {[
            { id: 'status' as const, label: 'Status', icon: CheckCircle2 },
            { id: 'highway_alerts' as const, label: 'Alerts', icon: Radio },
            { id: 'performance' as const, label: 'Trust', icon: ShieldCheck },
            { id: 'support' as const, label: 'Support', icon: LifeBuoy }
          ].map((pill) => {
            const active = activeDriverTab === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setActiveDriverTab(pill.id)}
                className={`min-h-[44px] px-2 py-1.5 rounded-xl text-[11px] font-bold transition-all active:scale-[0.98] cursor-pointer flex items-center justify-center gap-1 ${
                  active
                    ? 'bg-orange-50 text-[#F97316] ring-1 ring-[#F97316]'
                    : 'bg-slate-50 text-[#64748B]'
                }`}
              >
                <pill.icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{pill.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* HARD COMMISSION LOCK BANNER (Unpaid Platform Commission) */}
      {liveUser.hasUnpaidCommission ? (
        <CommissionLockBanner
          currentUser={liveUser}
          onUnlocked={() => setLiveUser(logisticsStore.getUserById(currentUser.id) || liveUser)}
        />
      ) : (
        <PendingCommissionCard currentUser={liveUser} />
      )}

      {/* BACKEND ADMIN VERIFICATION LOCK BANNER */}
      {!partnerEligibility.isEligible && (
        <div className="bg-amber-50 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-[#0F172A] tracking-tight">
                  Account Pending Backend Verification &amp; Admin Approval
                </h2>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-white text-amber-800 font-bold uppercase">
                  {partnerEligibility.status.replace('_', ' ')}
                </span>
              </div>
              <p className="text-xs text-amber-950/90 leading-relaxed">
                {partnerEligibility.reason}
              </p>
              <p className="text-[11px] text-amber-900/80 font-semibold">
                Going online, bidding on freight, and accepting loads stay locked until Zuggi Admin verifies your Driving License, Vehicle RC, and KYC documents.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setIsOnboardingOpen(true)}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-sm shadow-orange-500/20"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Upload / Complete KYC Documents</span>
            </button>
            <button
              type="button"
              onClick={handleRefreshApprovalStatus}
              disabled={isCheckingStatus}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white hover:bg-amber-100/70 active:scale-[0.98] text-[#0F172A] text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCheckingStatus ? 'animate-spin text-[#F97316]' : ''}`} />
              <span>{isCheckingStatus ? 'Checking...' : 'Check Approval Status'}</span>
            </button>
          </div>
        </div>
      )}

      {/* SECTION 1: MY ASSIGNED TRIPS */}
      {activeDriverTab === 'trips' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight">My Assigned Trips</h2>
              <p className="text-xs text-[#64748B]">Active and upcoming freight trips assigned to your truck</p>
            </div>
            {!activeBooking && !liveUser.hasUnpaidCommission && !commissionAccess?.isRestricted && (
              <button
                onClick={onNavigateToFindLoads}
                className="min-h-[44px] px-4 py-2 bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold rounded-2xl shadow-sm shadow-orange-500/20 transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <span>Find Loads</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>

          {activeBooking && (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-orange-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-extrabold text-[#0F172A] tracking-tight">
                    Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.
                  </p>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    New load listings and acceptance stay paused until this trip is completed.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigateToTrip(activeBooking.id)}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold whitespace-nowrap cursor-pointer transition-all"
              >
                Open Active Trip
              </button>
            </div>
          )}

          {activeBooking ? (
            <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono tabular-nums text-[11px] font-bold text-[#F97316] bg-orange-50 px-2.5 py-1 rounded-full">
                      TRIP #{activeBooking.id}
                    </span>
                    <span className="text-[11px] px-2.5 py-1 rounded-full font-bold uppercase bg-amber-50 text-amber-800">
                      {activeBooking.status.replace('_', ' ')}
                    </span>
                  </div>
                  <h3 className="text-lg font-extrabold text-[#0F172A] tracking-tight mt-2">
                    {activeBooking.pickup?.city || 'Dibrugarh'} → {activeBooking.delivery?.city || 'Guwahati'}
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-[#64748B] block mt-0.5">
                    Assigned: {formatIstDateTime(activeBooking.createdAt)}
                  </span>
                </div>

                <div className="text-left sm:text-right">
                  <span className="text-xs text-[#64748B] block font-medium">Your Freight Payout</span>
                  <span className="text-2xl font-extrabold text-emerald-600 tabular-nums tracking-tight">
                    ₹{(activeBooking.netDriverPayableInr || 24225).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[11px] text-[#64748B] block">5% platform fee deducted</span>
                </div>
              </div>

              {/* Cargo info */}
              <div className="bg-slate-50 rounded-xl p-4 text-xs flex items-start justify-between gap-3">
                <div>
                  <span className="text-[#64748B] block">Goods Description</span>
                  <span className="font-bold text-[#0F172A] text-sm mt-0.5 block">{activeBooking.goodsDescription}</span>
                </div>
                <span className="bg-white text-[#F97316] font-bold px-2.5 py-1 rounded-full tabular-nums shrink-0 shadow-[0_1px_3px_rgba(15,23,42,0.06)]">
                  {(activeBooking.weightKg ? (activeBooking.weightKg / 1000).toFixed(1) : '3.5')} MT
                </span>
              </div>

              {/* Action buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <button
                  onClick={() => setActiveDriverTab('pickup')}
                  className="min-h-[48px] px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <MapPin className="w-4 h-4 text-[#F97316]" />
                  <span>Pickup Details</span>
                </button>

                <button
                  onClick={() => setActiveDriverTab('navigation')}
                  className="min-h-[48px] px-4 rounded-2xl bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Navigation className="w-4 h-4 text-[#F97316]" />
                  <span>Start Navigation</span>
                </button>

                <button
                  onClick={() => onNavigateToTrip(activeBooking.id)}
                  className="min-h-[48px] px-4 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 cursor-pointer"
                >
                  <span>Open Full Trip Mode</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-7 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-orange-50 text-[#F97316] flex items-center justify-center mx-auto">
                <Truck className="w-7 h-7" />
              </div>
              <h3 className="font-extrabold text-base text-[#0F172A] tracking-tight">No Active Trip Right Now</h3>
              <p className="text-xs text-[#64748B] max-w-md mx-auto leading-relaxed">
                You are currently idle. Check available loads from tea gardens, FMCG, and agricultural merchants in Assam.
              </p>
              <button
                onClick={onNavigateToFindLoads}
                className="h-12 px-6 bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold rounded-2xl shadow-md shadow-orange-500/20 transition-all cursor-pointer"
              >
                Browse Available Loads
              </button>
            </div>
          )}

          {/* INSTANT RIDE RADAR ON DRIVER HOME */}
          {kycBlockedForNewLoads && (
            <div className="bg-amber-50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-amber-950 space-y-0.5">
                <p className="font-bold text-sm">Driver KYC / Document Verification Required for New Loads</p>
                <p>{kycBlockReason}</p>
                <p className="text-[11px] text-amber-800">
                  Existing active trips, POD uploads, payments, and support remain fully accessible.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveDriverTab('verification_docs')}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold whitespace-nowrap cursor-pointer transition-all"
              >
                Open Verification &amp; Docs
              </button>
            </div>
          )}
          {commissionAccess?.isRestricted && (
            <div className="bg-rose-50 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-rose-900 space-y-0.5">
                <p className="font-bold text-sm">New Load Access Paused — Overdue Zuggi Commission</p>
                <p>{commissionAccess.restrictionReason}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveDriverTab('commissions')}
                className="min-h-[44px] px-4 py-2 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-xs font-bold whitespace-nowrap cursor-pointer transition-all"
              >
                Pay Commission Now
              </button>
            </div>
          )}
          {!liveUser.hasUnpaidCommission && !activeBooking && openLoads.length > 0 && (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 block">
                    Live Dispatch Radar
                  </span>
                  <h3 className="text-base font-extrabold text-[#0F172A] tracking-tight tabular-nums">
                    Ready-to-Accept Loads ({openLoads.length})
                  </h3>
                </div>
                <button
                  onClick={onNavigateToFindLoads}
                  className="min-h-[44px] px-2 text-xs font-bold text-[#F97316] hover:underline cursor-pointer"
                >
                  View All →
                </button>
              </div>

              <div className="space-y-3">
                {openLoads.slice(0, 3).map((load) => (
                  <div
                    key={load.id}
                    className="p-4 rounded-xl bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-sm text-[#0F172A] tracking-tight">
                          {load.pickup.city} → {load.delivery.city}
                        </span>
                        <span className="text-[11px] font-mono tabular-nums px-2.5 py-0.5 rounded-full bg-white text-[#64748B] font-bold">
                          {load.estimatedDistanceKm} km
                        </span>
                      </div>
                      <p className="text-xs text-[#64748B] tabular-nums">
                        {load.goodsDescription} • {(load.weightKg / 1000).toFixed(1)} MT • {load.requiredVehicleCategory.replace('_', ' ')}
                      </p>
                      <span className="text-[11px] font-mono tabular-nums text-[#64748B] block">
                        Posted: {formatIstDateTime(load.createdAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <div className="text-left sm:text-right">
                        <span className="text-[11px] text-[#64748B] block">Est. Fare</span>
                        <span className="text-base font-extrabold text-emerald-600 font-mono tabular-nums">
                          ₹{(load.targetBudgetInr || Math.round(load.estimatedDistanceKm * 34)).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <button
                        onClick={() => handleInstantAccept(load.id)}
                        className="min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold rounded-2xl shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <Zap className="w-4 h-4" />
                        <span>Accept Load</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* REAL-TIME HIGHWAY TRAFFIC & ROAD CLOSURE ALERTS */}
          <div className="pt-1">
            <NortheastHighwayAlerts
              activeBooking={activeBooking}
              onOpenSupport={onOpenSupport}
            />
          </div>
        </div>
      )}

      {/* SECTION 2: PICKUP DETAILS */}
      {activeDriverTab === 'pickup' && (() => {
        const pLat = activeBooking?.pickupLat ?? activeBooking?.pickup?.lat;
        const pLng = activeBooking?.pickupLng ?? activeBooking?.pickup?.lng;
        const hasPickupCoords =
          typeof pLat === 'number' && typeof pLng === 'number' && Number.isFinite(pLat) && Number.isFinite(pLng);
        const pickupMapsUrl = hasPickupCoords
          ? `https://www.google.com/maps/dir/?api=1&destination=${pLat},${pLng}&travelmode=driving`
          : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
              activeBooking?.pickup?.address || activeBooking?.pickup?.city || 'Guwahati'
            )}&travelmode=driving`;

        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight">
                Consignment Pickup Details
              </h2>
              <button
                onClick={() => setActiveDriverTab('trips')}
                className="min-h-[44px] px-3 rounded-xl text-xs text-[#F97316] font-bold hover:bg-orange-50 cursor-pointer transition"
              >
                ← Back to Trips
              </button>
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-5">
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider block">
                  Pickup Hub, Exact Gate Address &amp; GPS Pin
                </span>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-orange-50/70 p-4 rounded-xl">
                  <div className="flex items-start gap-3">
                    <MapPin className="w-5 h-5 text-[#F97316] shrink-0 mt-0.5" />
                    <div>
                      <h3 className="font-extrabold text-base text-[#0F172A] tracking-tight">
                        {activeBooking?.pickup?.city
                          ? `${activeBooking.pickup.city} Pickup Point`
                          : 'Dibrugarh Tea Logistics Terminal'}
                      </h3>
                      <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                        {activeBooking?.pickup?.address ||
                          'Plot 14-B, Industrial Estate, Jalan Tea Road, Dibrugarh, Assam - 786001'}
                      </p>
                      {hasPickupCoords && (
                        <span className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-0.5 rounded-full bg-white font-mono tabular-nums text-[11px] font-bold text-[#0F172A]">
                          <span>GPS Pin: {pLat.toFixed(5)}, {pLng.toFixed(5)}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <a
                    href={pickupMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[48px] px-4 py-3 bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold rounded-2xl inline-flex items-center justify-center gap-2 shadow-sm transition-all shrink-0"
                  >
                    <Navigation className="w-4 h-4 text-emerald-400" />
                    <span>Navigate to Pickup</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="bg-slate-50 rounded-xl p-4 space-y-2.5">
                  <span className="text-xs font-bold text-[#64748B] block">Sender Contact</span>
                  <span className="font-bold text-sm text-[#0F172A] block">
                    {activeBooking?.pickup?.contactName || 'Shipper Consignor'}
                  </span>
                  <a
                    href={`tel:${(activeBooking?.pickup?.contactPhone || '9678944132').replace(/\s+/g, '')}`}
                    className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-xl hover:bg-emerald-700 active:scale-[0.98] transition-all tabular-nums"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Call Sender: {activeBooking?.pickup?.contactPhone || 'On File'}</span>
                  </a>
                </div>

                <div className="bg-slate-50 rounded-xl p-4 space-y-2">
                  <span className="text-xs font-bold text-[#64748B] block">Cargo &amp; Consignment Instructions</span>
                  <p className="text-xs text-[#0F172A] leading-relaxed">
                    {activeBooking?.goodsDescription ||
                      'Verify seal, loading weight and tarpaulin cover before departure.'}
                    {activeBooking?.eWayBillNumber ? (
                      <>
                        {' '}
                        • e-Way Bill:{' '}
                        <span className="font-mono font-bold text-[#F97316] tabular-nums">{activeBooking.eWayBillNumber}</span>
                      </>
                    ) : null}
                  </p>
                </div>
              </div>

              <div className="pt-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <button
                  onClick={() => handleUpdateTripStatus('at_pickup')}
                  className="flex-1 h-12 px-4 bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold rounded-2xl transition-all cursor-pointer"
                >
                  Mark &quot;Arrived at Pickup&quot;
                </button>
                <button
                  onClick={() => handleUpdateTripStatus('in_transit')}
                  className="flex-1 h-12 px-4 bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold rounded-2xl shadow-md shadow-orange-500/20 transition-all cursor-pointer"
                >
                  Confirm Loaded &amp; Start Trip
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* SECTION 3: NAVIGATION */}
      {activeDriverTab === 'navigation' && (() => {
        const pLat = activeBooking?.pickupLat ?? activeBooking?.pickup?.lat;
        const pLng = activeBooking?.pickupLng ?? activeBooking?.pickup?.lng;
        const dLat = activeBooking?.dropLat ?? activeBooking?.delivery?.lat;
        const dLng = activeBooking?.dropLng ?? activeBooking?.delivery?.lng;
        const hasPickupCoords =
          typeof pLat === 'number' && typeof pLng === 'number' && Number.isFinite(pLat) && Number.isFinite(pLng);
        const hasDropCoords =
          typeof dLat === 'number' && typeof dLng === 'number' && Number.isFinite(dLat) && Number.isFinite(dLng);

        const pickupNavUrl = hasPickupCoords
          ? `https://www.google.com/maps/dir/?api=1&destination=${pLat},${pLng}&travelmode=driving`
          : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
              activeBooking?.pickup?.address || activeBooking?.pickup?.city || 'Guwahati'
            )}&travelmode=driving`;

        const dropNavUrl = hasDropCoords
          ? `https://www.google.com/maps/dir/?api=1&destination=${dLat},${dLng}&travelmode=driving`
          : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
              activeBooking?.delivery?.address || activeBooking?.delivery?.city || 'Guwahati'
            )}&travelmode=driving`;

        return (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight">
                  Route Navigation &amp; GPS
                </h2>
                <p className="text-xs text-[#64748B]">
                  1-click Google Maps turn-by-turn navigation to exact Pickup &amp; Drop pins
                </p>
              </div>
              <button
                onClick={() => setActiveDriverTab('trips')}
                className="min-h-[44px] px-3 rounded-xl text-xs text-[#F97316] font-bold hover:bg-orange-50 cursor-pointer shrink-0 transition"
              >
                ← Back to Trips
              </button>
            </div>

            <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4">
              {/* Pickup Gate Navigation Card */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50 p-4 rounded-xl">
                <div>
                  <span className="text-[11px] font-bold text-emerald-700 uppercase block">1. Pickup Location Pin</span>
                  <h3 className="font-extrabold text-base text-[#0F172A] tracking-tight">
                    {activeBooking?.pickup?.address || `${activeBooking?.pickup?.city || 'Origin'} Pickup Point`}
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                    {activeBooking?.pickup?.city || 'Origin'} • {activeBooking?.pickup?.state || 'Assam'}
                    {hasPickupCoords ? (
                      <span className="font-mono font-bold text-emerald-800 ml-2">
                        ({pLat.toFixed(5)}, {pLng.toFixed(5)})
                      </span>
                    ) : null}
                  </p>
                </div>

                <a
                  href={pickupNavUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-5 py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold rounded-2xl flex items-center justify-center gap-2 shadow-sm cursor-pointer shrink-0 transition-all"
                >
                  <Navigation className="w-4 h-4 text-white" />
                  <span>Navigate to Pickup</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              {/* Drop Destination Navigation Card */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-orange-50/70 p-4 rounded-xl">
                <div>
                  <span className="text-[11px] font-bold text-[#F97316] uppercase block">2. Drop Destination Pin</span>
                  <h3 className="font-extrabold text-base text-[#0F172A] tracking-tight">
                    {activeBooking?.delivery?.address || `${activeBooking?.delivery?.city || 'Guwahati'} Unloading Depot`}
                  </h3>
                  <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                    {activeBooking?.pickup?.city || 'Origin'} → {activeBooking?.delivery?.city || 'Destination'} •{' '}
                    {activeBooking?.delivery?.state || 'Assam'}
                    {hasDropCoords ? (
                      <span className="font-mono font-bold text-[#0F172A] ml-2">
                        ({dLat.toFixed(5)}, {dLng.toFixed(5)})
                      </span>
                    ) : null}
                  </p>
                </div>

                <a
                  href={dropNavUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-5 py-3 bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold rounded-2xl flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 cursor-pointer shrink-0 transition-all"
                >
                  <Navigation className="w-4 h-4 text-white" />
                  <span>Navigate to Drop</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center pt-1">
                <div className="bg-slate-50 p-4 rounded-xl">
                  <span className="text-xs text-[#64748B] block">Speed Limit</span>
                  <span className="font-extrabold text-lg text-[#0F172A] tabular-nums">60 km/h</span>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl">
                  <span className="text-xs text-[#64748B] block">Toll Plazas</span>
                  <span className="font-extrabold text-lg text-[#0F172A]">FASTag Auto</span>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl">
                  <span className="text-xs text-[#64748B] block">GPS Ping</span>
                  <span className="font-extrabold text-lg text-emerald-600">Active (Live)</span>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* SECTION 4: UPDATE PICKUP & DELIVERY STATUS */}
      {activeDriverTab === 'status' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight">
                Update Trip Progress
              </h2>
              <p className="text-xs text-[#64748B]">Tap each step when you complete it to update the shipper live</p>
            </div>
            <button
              onClick={() => setActiveDriverTab('trips')}
              className="min-h-[44px] px-3 rounded-xl text-xs text-[#F97316] font-bold hover:bg-orange-50 cursor-pointer shrink-0 transition"
            >
              ← Back to Trips
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Step 1: Arrived at Pickup */}
            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono tabular-nums text-xs font-bold text-[#F97316] bg-orange-50 px-2.5 py-0.5 rounded-full">
                  STEP 1
                </span>
                <Clock className="w-4 h-4 text-[#64748B]" />
              </div>
              <h3 className="font-extrabold text-base text-[#0F172A] tracking-tight">Arrived at Pickup Location</h3>
              <p className="text-xs text-[#64748B] leading-relaxed">
                Notify the shipper that your truck has arrived at the warehouse or loading dock.
              </p>
              <button
                onClick={() => handleUpdateTripStatus('at_pickup')}
                className="w-full h-12 bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold rounded-2xl transition-all cursor-pointer"
              >
                Confirm Arrival at Pickup
              </button>
            </div>

            {/* Step 2: Loaded & Departed */}
            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono tabular-nums text-xs font-bold text-[#F97316] bg-orange-50 px-2.5 py-0.5 rounded-full">
                  STEP 2
                </span>
                <Truck className="w-4 h-4 text-[#64748B]" />
              </div>
              <h3 className="font-extrabold text-base text-[#0F172A] tracking-tight">Goods Loaded (In Transit)</h3>
              <p className="text-xs text-[#64748B] leading-relaxed">
                Start your delivery journey. Satellite GPS tracking will be shared with the shipper.
              </p>
              <button
                onClick={() => handleUpdateTripStatus('in_transit')}
                className="w-full h-12 bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold rounded-2xl shadow-md shadow-orange-500/20 transition-all cursor-pointer"
              >
                Goods Loaded &amp; Departed
              </button>
            </div>

            {/* Step 3: Arrived at Destination */}
            <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono tabular-nums text-xs font-bold text-[#F97316] bg-orange-50 px-2.5 py-0.5 rounded-full">
                  STEP 3
                </span>
                <MapPin className="w-4 h-4 text-[#64748B]" />
              </div>
              <h3 className="font-extrabold text-base text-[#0F172A] tracking-tight">Arrived at Destination</h3>
              <p className="text-xs text-[#64748B] leading-relaxed">
                Your vehicle has reached the receiver&apos;s unloading bay or storehouse.
              </p>
              <button
                onClick={() => handleUpdateTripStatus('at_destination')}
                className="w-full h-12 bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold rounded-2xl transition-all cursor-pointer"
              >
                Arrived at Destination
              </button>
            </div>

            {/* Step 4: Delivered & Settle Escrow */}
            <div className="bg-white rounded-2xl p-5 border border-emerald-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono tabular-nums text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                  STEP 4 (FINAL)
                </span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <h3 className="font-extrabold text-base text-[#0F172A] tracking-tight">Delivery Completed (POD)</h3>
              <p className="text-xs text-[#64748B] leading-relaxed tabular-nums">
                Unloading completed and receiver signed. Collect Total Trip Freight ₹{(activeBooking?.totalAgreedAmountInr || 0).toLocaleString('en-IN')} directly and settle Zuggi commission via UPI.
              </p>
              <button
                onClick={() => handleUpdateTripStatus('completed')}
                className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold rounded-2xl shadow-sm transition-all cursor-pointer"
              >
                Confirm Delivered (e-POD)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 5: CONTACT SUPPORT */}
      {activeDriverTab === 'support' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight">
                24/7 Driver Support &amp; Emergency SOS
              </h2>
              <p className="text-xs text-[#64748B]">Direct connection to Zuggi operations team</p>
            </div>
            <button
              onClick={() => setActiveDriverTab('trips')}
              className="min-h-[44px] px-3 rounded-xl text-xs text-[#F97316] font-bold hover:bg-orange-50 cursor-pointer shrink-0 transition"
            >
              ← Back to Trips
            </button>
          </div>

          <div className="bg-white rounded-2xl p-4 sm:p-6 border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-rose-50 rounded-xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-rose-700">
                  <AlertCircle className="w-5 h-5" />
                  <span className="font-extrabold text-sm tracking-tight">Emergency Roadside Assistance</span>
                </div>
                <p className="text-xs text-rose-900/80 leading-relaxed">
                  Accident, breakdown, tyre puncture or police/toll dispute on highway.
                </p>
                <a
                  href="tel:18002008899"
                  className="w-full h-12 bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-xs font-bold rounded-2xl flex items-center justify-center gap-2 transition-all tabular-nums"
                >
                  <Phone className="w-4 h-4" />
                  <span>Call Emergency Helpline: 1800-200-8899</span>
                </a>
              </div>

              <div className="bg-slate-50 rounded-xl p-5 space-y-3">
                <div className="flex items-center gap-2 text-[#0F172A]">
                  <LifeBuoy className="w-5 h-5 text-[#F97316]" />
                  <span className="font-extrabold text-sm tracking-tight">Operations &amp; Payment Desk</span>
                </div>
                <p className="text-xs text-[#64748B] leading-relaxed">
                  Questions regarding commission receipts, POD verification, or shipper contact.
                </p>
                <button
                  onClick={() => onOpenSupport && onOpenSupport(activeBooking?.id)}
                  className="w-full h-12 bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold rounded-2xl flex items-center justify-center gap-2 transition-all cursor-pointer"
                >
                  <MessageSquare className="w-4 h-4 text-[#F97316]" />
                  <span>Open Support Ticket</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 6: HIGHWAY TRAFFIC & ROAD CLOSURE ALERTS */}
      {activeDriverTab === 'highway_alerts' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight">
                Highway Traffic &amp; Road Closures
              </h2>
              <p className="text-xs text-[#64748B]">
                Real-time road conditions, animal corridor restrictions, and toll delays across Northeast India
              </p>
            </div>
            <button
              onClick={() => setActiveDriverTab('trips')}
              className="min-h-[44px] px-3 rounded-xl text-xs text-[#F97316] font-bold hover:bg-orange-50 cursor-pointer shrink-0 transition"
            >
              ← Back to Trips
            </button>
          </div>

          <NortheastHighwayAlerts
            activeBooking={activeBooking}
            onOpenSupport={onOpenSupport}
          />
        </div>
      )}

      {/* SECTION 7: TRUST, VERIFIED BADGE & PERFORMANCE */}
      {activeDriverTab === 'performance' && (
        <PartnerPerformanceSection user={currentUser} />
      )}

      {/* SECTION 8: COMMISSION & WALLET */}
      {activeDriverTab === 'commissions' && (
        <PartnerCommissionWallet currentUser={liveUser} />
      )}

      {/* SECTION 9: VERIFICATION & DOCUMENTS */}
      {activeDriverTab === 'verification_docs' && (
        <PartnerVerificationDocumentsPanel currentUser={currentUser} defaultPartnerType="individual_driver" />
      )}

      {/* Sticky Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Driver quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-100 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        <div className="grid grid-cols-5 gap-1 px-2 py-1.5">
          {primaryMobileTabs.map((item) => {
            const active = activeDriverTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveDriverTab(item.id)}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-bold transition-all active:scale-[0.96] cursor-pointer ${
                  active ? 'bg-orange-50 text-[#F97316]' : 'text-[#64748B]'
                }`}
              >
                <item.icon className="w-5 h-5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Commission Terms Modal (Before Accepting New Load) */}
      <CommissionTermsModal
        open={Boolean(pendingCommissionLoad)}
        onClose={() => setPendingCommissionLoad(null)}
        onOpenCommissionsTab={() => setActiveDriverTab('commissions')}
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

      {/* KYC / Onboarding Modal if needed */}
      {isOnboardingOpen && (
        <PartnerOnboardingModal
          isOpen={isOnboardingOpen}
          onClose={() => setIsOnboardingOpen(false)}
          currentUser={currentUser}
        />
      )}
    </div>
  );
};
