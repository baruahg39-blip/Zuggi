import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  IndianRupee,
  Megaphone,
  MessageCircle,
  Plus,
  Radar,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  Truck,
  Users
} from 'lucide-react';
import {
  Booking,
  CommercialVehicle,
  LoadItem,
  Quotation,
  User,
  ZuggiAppSettings,
  ZuggiCreator,
  ZuggiCreatorEarning
} from '../../types';
import { logisticsStore } from '../../services/store';
import {
  zuggiOpsClient,
  type AdminCommissionRow,
  type LiveAdminTripRow
} from '../../services/zuggiOpsClient';
import { AdminFleetRadarMap } from '../maps/AdminFleetRadarMap';
import { DocumentLightboxModal, type LightboxDocItem } from './DocumentLightboxModal';
import { AdminEntityEditModal, type EditableEntityTable } from './AdminEntityEditModal';
import { AdminDetailDrawer, type AdminDetailTarget } from './AdminDetailDrawer';
import { AdminWhatsAppLoadModal } from './AdminWhatsAppLoadModal';
import { buildTransporterWhatsAppShareUrl } from '../../utils/whatsappLoadHelper';
import { formatIstDateTime } from '../../utils/dateTime';
import { showToast } from '../shared/Toast';

interface AdminDashboardProps {
  currentUser: User;
  onViewInvoice: (bookingId: string) => void;
}

type OpsAdminTab = 'live_trips' | 'kyc_approvals' | 'commissions' | 'full_edit' | 'influencers';
type EntitySubTab = 'all_users' | 'shippers' | 'drivers' | 'transporters' | 'vehicles' | 'loads' | 'bookings' | 'bids';

function isShipperLikeRole(role?: string | null): boolean {
  const r = String(role || '').trim().toLowerCase();
  return r === 'customer' || r === 'shipper';
}

function getNormalizedKycUpper(u: any): 'PENDING' | 'APPROVED' | 'REJECTED' {
  const nested = u?.data && typeof u.data === 'object' ? u.data : {};
  const raw = String(u?.kycStatus ?? u?.kyc_status ?? nested.kycStatus ?? nested.kyc_status ?? '')
    .trim()
    .toUpperCase();
  if (raw === 'APPROVED' || raw === 'VERIFIED') return 'APPROVED';
  if (raw === 'REJECTED') return 'REJECTED';
  if (raw === 'PENDING') return 'PENDING';
  return u?.isVerified || nested.isVerified ? 'APPROVED' : 'PENDING';
}

/**
 * Normalizes any `zuggi_users` row by reading fields from BOTH top-level SQL columns
 * and nested `row.data` JSONB (supporting both camelCase and snake_case keys).
 */
function normalizeAdminUserRow(raw: any): User {
  const nested = raw?.data && typeof raw.data === 'object' ? raw.data : {};
  const id = String(raw?.id || nested.id || '').trim();
  const rawRole = String(raw?.role || nested.role || 'shipper').trim().toLowerCase() || 'shipper';
  const kycUpper = getNormalizedKycUpper(raw);
  const createdIso = String(
    raw?.createdAt || raw?.created_at || nested.createdAt || nested.created_at || raw?.updated_at || new Date().toISOString()
  );
  const rawName =
    typeof nested.name === 'string' && nested.name.trim().length > 0
      ? nested.name
      : typeof raw?.name === 'string'
      ? raw.name
      : '';
  return {
    ...nested,
    ...raw,
    id,
    name: rawName,
    phone: String(raw?.phone || nested.phone || ''),
    email: String(raw?.email || nested.email || ''),
    role: rawRole as User['role'],
    selfieUrl: raw?.selfieUrl || raw?.selfie_url || nested.selfieUrl || nested.selfie_url || undefined,
    dlUrl: raw?.dlUrl || raw?.dl_url || nested.dlUrl || nested.dl_url || undefined,
    panUrl: raw?.panUrl || raw?.pan_url || nested.panUrl || nested.pan_url || undefined,
    aadhaarUrl: raw?.aadhaarUrl || raw?.aadhaar_url || nested.aadhaarUrl || nested.aadhaar_url || undefined,
    kycStatus: kycUpper,
    kyc_status: kycUpper.toLowerCase(),
    kycRejectionReason: raw?.kycRejectionReason ?? raw?.kyc_rejection_reason ?? nested.kycRejectionReason ?? nested.kyc_rejection_reason,
    hasUnpaidCommission: Boolean(
      raw?.hasUnpaidCommission ?? raw?.has_unpaid_commission ?? nested.hasUnpaidCommission ?? nested.has_unpaid_commission ?? false
    ),
    pendingCommissionAmount: Number(
      raw?.pendingCommissionAmount ?? raw?.pending_commission_amount ?? nested.pendingCommissionAmount ?? nested.pending_commission_amount ?? 0
    ),
    isBlocked: Boolean(raw?.isBlocked ?? raw?.is_blocked ?? nested.isBlocked ?? nested.is_blocked ?? false),
    isVerified: Boolean(raw?.isVerified ?? nested.isVerified ?? kycUpper === 'APPROVED'),
    city: String(raw?.city || nested.city || 'Guwahati'),
    state: String(raw?.state || nested.state || 'Assam'),
    createdAt: createdIso,
    created_at: createdIso
  };
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  onViewInvoice
}) => {
  const [activeTab, setActiveTab] = useState<OpsAdminTab>('live_trips');
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Store-synced collections (strictly zuggi_* tables)
  const [users, setUsers] = useState<User[]>([]);
  const [vehicles, setVehicles] = useState<CommercialVehicle[]>([]);
  const [loads, setLoads] = useState<LoadItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);

  // One-Click Detail Drawer target (Load / Driver / Customer)
  const [detailTarget, setDetailTarget] = useState<AdminDetailTarget | null>(null);
  const [showWhatsAppLoadModal, setShowWhatsAppLoadModal] = useState<boolean>(false);

  // Operations API state
  const [liveTrips, setLiveTrips] = useState<LiveAdminTripRow[]>([]);
  const [commissions, setCommissions] = useState<AdminCommissionRow[]>([]);
  const [creators, setCreators] = useState<ZuggiCreator[]>([]);
  const [creatorEarnings, setCreatorEarnings] = useState<ZuggiCreatorEarning[]>([]);
  const [appSettings, setAppSettings] = useState<ZuggiAppSettings | null>(null);

  // Tab 1: Geofence Override Modal
  const [overrideTarget, setOverrideTarget] = useState<LiveAdminTripRow | null>(null);
  const [overrideReason, setOverrideReason] = useState<string>('');
  const [overrideStatus, setOverrideStatus] = useState<string>('');
  const [savingOverride, setSavingOverride] = useState<boolean>(false);

  // Tab 2: KYC Queue & Document Lightbox
  const [kycView, setKycView] = useState<'drivers' | 'vehicles'>('drivers');
  const [kycFilter, setKycFilter] = useState<'PENDING' | 'ALL'>('PENDING');
  const [lightboxState, setLightboxState] = useState<{
    kind: 'driver' | 'vehicle';
    id: string;
    title: string;
    subtitle: string;
    selfieUrl?: string | null;
    documents: LightboxDocItem[];
  } | null>(null);
  const [reviewingKyc, setReviewingKyc] = useState<boolean>(false);

  // Tab 3: Commission Settlement & Settings
  const [settlingBookingId, setSettlingBookingId] = useState<string | null>(null);
  const [commissionPercentInput, setCommissionPercentInput] = useState<string>('5');
  const [upiIdInput, setUpiIdInput] = useState<string>('zuggi.logistics@hdfcbank');
  const [savingSettings, setSavingSettings] = useState<boolean>(false);

  // Tab 4: Full Entity Edit Access
  const [entityTab, setEntityTab] = useState<EntitySubTab>('all_users');
  const [entitySearch, setEntitySearch] = useState<string>('');
  const [editTarget, setEditTarget] = useState<{
    table: EditableEntityTable;
    record: Record<string, any>;
  } | null>(null);

  // Tab 5: Influencer Manager
  const [newCreatorName, setNewCreatorName] = useState<string>('');
  const [newCreatorPhone, setNewCreatorPhone] = useState<string>('');
  const [newCreatorCode, setNewCreatorCode] = useState<string>('');
  const [newCreatorUpi, setNewCreatorUpi] = useState<string>('');
  const [creatingCreator, setCreatingCreator] = useState<boolean>(false);
  const [payoutUtrMap, setPayoutUtrMap] = useState<Record<string, string>>({});
  const [payingEarningId, setPayingEarningId] = useState<string | null>(null);
  const [togglingProgram, setTogglingProgram] = useState<boolean>(false);

  const syncFromStore = useCallback(() => {
    setUsers(logisticsStore.getUsers().map(normalizeAdminUserRow).filter((u) => Boolean(u.id)));
    setVehicles(logisticsStore.getVehicles());
    setLoads(logisticsStore.getLoads());
    setBookings(logisticsStore.getBookings());
    setQuotations(logisticsStore.getQuotations());
  }, []);

  const fetchOpsData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [tripsRes, commRes, creatorsRes, settingsRes] = await Promise.all([
        zuggiOpsClient.getAdminLiveTrips().catch(() => ({ success: false, trips: [] })),
        zuggiOpsClient.getAdminPendingCommissions().catch(() => ({ success: false, settlements: [] })),
        zuggiOpsClient.getAdminCreators().catch(() => ({
          success: false,
          creators: [],
          earnings: [],
          settings: null as any
        })),
        zuggiOpsClient.getAppSettings().catch(() => null)
      ]);

      if (tripsRes.success) setLiveTrips(tripsRes.trips || []);
      if (commRes.success) setCommissions(commRes.settlements || []);
      if (creatorsRes.success) {
        setCreators(creatorsRes.creators || []);
        setCreatorEarnings(creatorsRes.earnings || []);
      }
      const effectiveSettings = creatorsRes.settings || settingsRes;
      if (effectiveSettings) {
        setAppSettings(effectiveSettings);
        setCommissionPercentInput(String(effectiveSettings.platform_commission?.percent ?? 5));
        setUpiIdInput(effectiveSettings.upi_settlement?.upi_id || 'zuggi.logistics@hdfcbank');
      }
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    syncFromStore();
    const unsub = logisticsStore.subscribe(syncFromStore);
    void logisticsStore.forceLiveRefresh();
    void fetchOpsData();
    return unsub;
  }, [syncFromStore, fetchOpsData]);

  const handleRefreshAll = async () => {
    await logisticsStore.forceLiveRefresh();
    await fetchOpsData();
    showToast('Operations console synced with Supabase.', 'success');
  };

  // --- Tab 1: Geofence Override ---
  const handleConfirmGeofenceOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget || overrideReason.trim().length < 3) {
      showToast('Enter a clear operational reason for geofence override.', 'error');
      return;
    }
    setSavingOverride(true);
    try {
      const res = await zuggiOpsClient.overrideTripGeofence(
        overrideTarget.bookingId || overrideTarget.id,
        overrideReason.trim(),
        overrideStatus || undefined
      );
      if (res.success) {
        showToast(res.message || 'Geofence override applied.', 'success');
        setOverrideTarget(null);
        setOverrideReason('');
        setOverrideStatus('');
        await logisticsStore.forceLiveRefresh();
        await fetchOpsData();
      } else {
        showToast(res.message || 'Could not apply geofence override.', 'error');
      }
    } finally {
      setSavingOverride(false);
    }
  };

  // --- Tab 2: KYC Queue ---
  const driverKycRows = useMemo(() => {
    return users.filter((u) => {
      if (isShipperLikeRole(u.role) || u.role === 'admin' || u.role === 'creator') return false;
      const status = getNormalizedKycUpper(u);
      if (kycFilter === 'PENDING') return status === 'PENDING';
      return true;
    });
  }, [users, kycFilter]);

  const vehicleKycRows = useMemo(() => {
    return vehicles.filter((v) => {
      if (kycFilter === 'PENDING') return v.verificationStatus !== 'verified';
      return true;
    });
  }, [vehicles, kycFilter]);

  const openDriverLightbox = (u: User) => {
    const app = logisticsStore.getPartnerApplicationByUserId(u.id);
    const docUrlByCat = (cat: string) =>
      app?.documents?.find((d) => d.category === cat)?.fileUrl || '';
    setLightboxState({
      kind: 'driver',
      id: u.id,
      title: `Driver KYC Inspection — ${u.name}`,
      subtitle: `${u.phone} · ${u.role.toUpperCase()} · Current Status: ${u.kycStatus || (u.isVerified ? 'APPROVED' : 'PENDING')}`,
      selfieUrl: u.selfieUrl || app?.profilePhotoUrl || null,
      documents: [
        { key: 'dl', label: 'Driving License (DL)', url: u.dlUrl || docUrlByCat('dl') },
        { key: 'pan', label: 'PAN Card', url: u.panUrl || docUrlByCat('pan') },
        { key: 'aadhaar', label: 'Aadhaar Card', url: u.aadhaarUrl || docUrlByCat('aadhaar') }
      ]
    });
  };

  const openVehicleLightbox = (v: CommercialVehicle) => {
    const assignedDriver = v.assignedDriverId ? logisticsStore.getUserById(v.assignedDriverId) : null;
    const owner = logisticsStore.getUserById(v.ownerId);
    const docByType = (t: string) => v.documents?.find((d) => d.type === t)?.documentUrl || '';
    setLightboxState({
      kind: 'vehicle',
      id: v.id,
      title: `Truck KYC Inspection — ${v.registrationNumber}`,
      subtitle: `${v.modelName} · Owner: ${owner?.name || v.transporterName} · Driver: ${assignedDriver?.name || v.driverName || 'Unassigned'}`,
      selfieUrl: assignedDriver?.selfieUrl || owner?.selfieUrl || null,
      documents: [
        { key: 'rc', label: 'Vehicle RC', url: v.rcUrl || docByType('rc') },
        { key: 'insurance', label: 'Insurance Policy', url: v.insuranceUrl || docByType('insurance') },
        { key: 'fitness', label: 'Fitness Certificate', url: v.fitnessUrl || docByType('fitness') }
      ]
    });
  };

  const handleReviewDriver = async (userId: string, decision: 'APPROVED' | 'REJECTED', reason?: string) => {
    setReviewingKyc(true);
    try {
      const res = await zuggiOpsClient.reviewDriverKyc(userId, decision, reason);
      if (res.success) {
        showToast(`Driver KYC marked ${decision}.`, 'success');
        setLightboxState(null);
        await logisticsStore.forceLiveRefresh();
      } else {
        showToast(res.message || 'Failed to update driver KYC.', 'error');
      }
    } finally {
      setReviewingKyc(false);
    }
  };

  const handleReviewVehicle = async (vehicleId: string, decision: 'APPROVED' | 'REJECTED', reason?: string) => {
    setReviewingKyc(true);
    try {
      const res = await zuggiOpsClient.reviewVehicleKyc(vehicleId, decision, reason);
      if (res.success) {
        showToast(`Vehicle verification marked ${decision}.`, 'success');
        setLightboxState(null);
        await logisticsStore.forceLiveRefresh();
      } else {
        showToast(res.message || 'Failed to update vehicle KYC.', 'error');
      }
    } finally {
      setReviewingKyc(false);
    }
  };

  // --- Tab 3: Commission Settlements ---
  const handleSettleCommission = async (row: AdminCommissionRow) => {
    setSettlingBookingId(row.bookingId);
    try {
      const res = await zuggiOpsClient.settleAdminCommission(row.bookingId, row.commissionUtr || undefined);
      if (res.success) {
        showToast(
          res.message || `Commission settled for #${row.bookingId}. Partner unlocked & creator earning synced.`,
          'success'
        );
        await logisticsStore.forceLiveRefresh();
        await fetchOpsData();
      } else {
        showToast(res.message || 'Could not settle commission.', 'error');
      }
    } finally {
      setSettlingBookingId(null);
    }
  };

  const handleSaveGlobalSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await zuggiOpsClient.updateAppSettings({
        platform_commission: { percent: Math.max(0, Math.min(25, Number(commissionPercentInput) || 5)) },
        upi_settlement: {
          upi_id: upiIdInput.trim(),
          merchant_name: appSettings?.upi_settlement?.merchant_name || 'Zuggi Freight Logistics',
          support_phone: appSettings?.upi_settlement?.support_phone || '+91 96789 44132'
        }
      });
      if (res.success && res.settings) {
        setAppSettings(res.settings);
        showToast('Platform commission & UPI settings updated.', 'success');
      } else {
        showToast(res.message || 'Could not update settings.', 'error');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  // --- Tab 5: Influencer Manager ---
  const handleToggleReferralProgram = async () => {
    if (!appSettings || togglingProgram) return;
    setTogglingProgram(true);
    const nextActive = !appSettings.referral_program.active;
    try {
      const res = await zuggiOpsClient.updateAppSettings({
        referral_program: {
          ...appSettings.referral_program,
          active: nextActive
        }
      });
      if (res.success && res.settings) {
        setAppSettings(res.settings);
        showToast(
          nextActive
            ? 'Influencer Program ENABLED — Referral Code input is now visible on Shipper Post Load.'
            : 'Influencer Program CLOSED — Referral Code input is now hidden on Shipper Post Load.',
          'success'
        );
      } else {
        showToast(res.message || 'Failed to toggle influencer program.', 'error');
      }
    } finally {
      setTogglingProgram(false);
    }
  };

  const handleCreateCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCreatorName.trim() || !newCreatorPhone.trim() || !newCreatorCode.trim()) {
      showToast('Full Name, 10-digit Phone, and Referral Code are required.', 'error');
      return;
    }
    setCreatingCreator(true);
    try {
      const res = await zuggiOpsClient.createCreator({
        fullName: newCreatorName.trim(),
        phone: newCreatorPhone.replace(/\D/g, '').slice(-10),
        referralCode: newCreatorCode.trim().toUpperCase(),
        upiId: newCreatorUpi.trim() || undefined
      });
      if (res.success) {
        showToast(`Creator ${newCreatorCode.trim().toUpperCase()} created!`, 'success');
        setNewCreatorName('');
        setNewCreatorPhone('');
        setNewCreatorCode('');
        setNewCreatorUpi('');
        await fetchOpsData();
      } else {
        showToast(res.message || 'Failed to create creator.', 'error');
      }
    } finally {
      setCreatingCreator(false);
    }
  };

  const handleToggleCreatorStatus = async (creator: ZuggiCreator) => {
    const nextStatus = creator.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const res = await zuggiOpsClient.updateCreator(creator.id, { status: nextStatus });
    if (res.success) {
      showToast(`${creator.referralCode} marked ${nextStatus}.`, 'success');
      await fetchOpsData();
    }
  };

  const handlePayCreatorEarning = async (earningId: string) => {
    const utr = (payoutUtrMap[earningId] || '').trim().toUpperCase();
    if (utr.length < 6) {
      showToast('Enter a valid Payout UTR (minimum 6 characters).', 'error');
      return;
    }
    setPayingEarningId(earningId);
    try {
      const res = await zuggiOpsClient.markCreatorEarningPaid(earningId, utr);
      if (res.success) {
        showToast(`Creator payout marked PAID (UTR ${utr}).`, 'success');
        await fetchOpsData();
      } else {
        showToast(res.message || 'Failed to mark payout paid.', 'error');
      }
    } finally {
      setPayingEarningId(null);
    }
  };

  // --- Tab 4: Filtered Entity Rows ---
  const filteredEntityRows = useMemo(() => {
    const q = entitySearch.trim().toLowerCase();
    const matches = (obj: any) => !q || JSON.stringify(obj).toLowerCase().includes(q);
    if (entityTab === 'all_users') return users.filter(matches);
    if (entityTab === 'shippers') return users.filter((u) => isShipperLikeRole(u.role) && matches(u));
    if (entityTab === 'drivers') return users.filter((u) => u.role === 'driver' && matches(u));
    if (entityTab === 'transporters')
      return users.filter(
        (u) => (u.role === 'transporter' || u.role === 'fleet_partner' || u.role === 'vehicle_owner') && matches(u)
      );
    if (entityTab === 'vehicles') return vehicles.filter(matches);
    if (entityTab === 'loads') return loads.filter(matches);
    if (entityTab === 'bids') return quotations.filter(matches);
    return bookings.filter(matches);
  }, [entityTab, entitySearch, users, vehicles, loads, bookings, quotations]);

  const entityTableName: EditableEntityTable =
    entityTab === 'vehicles'
      ? 'zuggi_vehicles'
      : entityTab === 'loads'
      ? 'zuggi_loads'
      : entityTab === 'bookings'
      ? 'zuggi_bookings'
      : entityTab === 'bids'
      ? 'zuggi_bids'
      : 'zuggi_users';

  const pendingKycCount =
    users.filter(
      (u) => !isShipperLikeRole(u.role) && u.role !== 'admin' && u.role !== 'creator' && getNormalizedKycUpper(u) === 'PENDING'
    ).length +
    vehicles.filter((v) => v.verificationStatus !== 'verified').length;

  const eligibleCreatorPayoutCount = creatorEarnings.filter((e) => e.payoutStatus === 'ELIGIBLE').length;

  return (
    <div className="space-y-6 pb-20 max-w-7xl mx-auto">
      {/* Compact Operations Header */}
      <div className="bg-[#171318] text-white rounded-2xl p-5 border border-gray-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#FF85B7] block">
            Zuggi Operations Control · {currentUser.email}
          </span>
          <h1 className="text-xl font-black tracking-tight mt-0.5">
            Admin Operations Desk
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="text-right">
            <span className="text-[10px] uppercase text-gray-400 block">Live Trips</span>
            <span className="font-mono font-black text-base tabular-nums text-white">{liveTrips.length}</span>
          </div>
          <div className="h-7 w-px bg-gray-800" />
          <div className="text-right">
            <span className="text-[10px] uppercase text-gray-400 block">Pending KYC</span>
            <span className="font-mono font-black text-base tabular-nums text-amber-400">{pendingKycCount}</span>
          </div>
          <div className="h-7 w-px bg-gray-800" />
          <div className="text-right">
            <span className="text-[10px] uppercase text-gray-400 block">Unsettled Comm.</span>
            <span className="font-mono font-black text-base tabular-nums text-[#FF85B7]">{commissions.length}</span>
          </div>
          <button
            type="button"
            onClick={() => setShowWhatsAppLoadModal(true)}
            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white flex items-center gap-1.5 cursor-pointer shadow-sm transition"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Post Load (WhatsApp)</span>
          </button>
          <button
            type="button"
            onClick={() => void handleRefreshAll()}
            disabled={refreshing}
            className="min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>
        </div>
      </div>

      {/* 5 Clean Operational Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {[
          { id: 'live_trips' as const, label: '1. Live Trips & Geofence', icon: Radar, count: liveTrips.length },
          { id: 'kyc_approvals' as const, label: '2. KYC & Fleet Approvals', icon: ShieldCheck, count: pendingKycCount },
          { id: 'commissions' as const, label: '3. Commission Settlements', icon: IndianRupee, count: commissions.length },
          { id: 'full_edit' as const, label: '4. Full Edit Access', icon: Edit3, count: null },
          { id: 'influencers' as const, label: '5. Influencer Program', icon: Megaphone, count: eligibleCreatorPayoutCount }
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[42px] px-4 rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center gap-2 cursor-pointer border ${
                active
                  ? 'bg-[#171318] text-white border-[#171318]'
                  : 'bg-white text-[#171318] border-[#E6DCE4] hover:border-[#171318]/40'
              }`}
            >
              <Icon className={`w-4 h-4 ${active ? 'text-[#FF85B7]' : 'text-[#6B6470]'}`} />
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span className={`font-mono tabular-nums text-[11px] ${active ? 'text-[#FF85B7]' : 'text-[#6B6470]'}`}>
                  ({tab.count})
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: LIVE TRIPS & GEOFENCE MONITOR */}
      {activeTab === 'live_trips' && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-[#E6DCE4] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E6DCE4] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-[#171318]">Live Corridor GPS Radar</h2>
                <p className="text-xs text-[#6B6470]">Active trucks streaming 20-second GPS pings to zuggi_trips &amp; zuggi_location_pings</p>
              </div>
              <span className="text-xs font-mono font-bold text-[#6B6470] tabular-nums">
                {liveTrips.length} Active Trip(s)
              </span>
            </div>
            <div className="p-4">
              <AdminFleetRadarMap
                vehicles={vehicles}
                loads={loads}
                bookings={bookings}
                liveTrips={liveTrips}
                isActive={activeTab === 'live_trips'}
                onUnblockVehicle={(vehicleId) => {
                  const target = vehicles.find((v) => v.id === vehicleId);
                  if (target) {
                    setEditTarget({ table: 'zuggi_vehicles', record: target });
                  }
                }}
                onRequestBlockVehicle={(vehicle) => {
                  setEditTarget({ table: 'zuggi_vehicles', record: vehicle });
                }}
                onRequestBlockLoad={(load) => {
                  setEditTarget({ table: 'zuggi_loads', record: load });
                }}
                onOpenLiveTrack={(booking) => {
                  setDetailTarget({ kind: 'load', id: booking.loadId || booking.id });
                }}
                onInspectLoad={(load) => {
                  setDetailTarget({ kind: 'load', id: load.id });
                }}
                onInspectDriver={(driverId) => {
                  setDetailTarget({ kind: 'driver', id: driverId });
                }}
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-[#E6DCE4] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E6DCE4]">
              <h2 className="text-sm font-extrabold text-[#171318]">Active Trips, Receiver Delivery OTP &amp; Geofence Override</h2>
            </div>
            {liveTrips.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6B6470]">
                No active in-transit trips found in zuggi_trips right now.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8F6F8] text-[#6B6470] border-b border-[#E6DCE4] uppercase text-[10px]">
                    <tr>
                      <th className="px-4 py-3">Trip / Route &amp; Time</th>
                      <th className="px-4 py-3">Driver &amp; Truck</th>
                      <th className="px-4 py-3">Receiver &amp; Delivery OTP</th>
                      <th className="px-4 py-3">GPS / Geofence</th>
                      <th className="px-4 py-3 text-right">Ops Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6DCE4]">
                    {liveTrips.map((trip) => {
                      const matchedBooking = bookings.find((b) => b.id === trip.bookingId);
                      const driverIdForDrawer = trip.driverId || matchedBooking?.driverId || matchedBooking?.transporterId || users.find((u) => u.phone === trip.driverPhone)?.id;
                      const shipperIdForDrawer = matchedBooking?.customerId;
                      const shipperUser = shipperIdForDrawer ? users.find((u) => u.id === shipperIdForDrawer) : undefined;
                      return (
                      <tr key={trip.id} className="hover:bg-[#F8F6F8]/60">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setDetailTarget({ kind: 'load', id: trip.loadId || trip.bookingId })}
                            className="font-mono font-bold text-[#E83E83] hover:underline block cursor-pointer text-left"
                            title="Open One-Click Load & Trip Details"
                          >
                            #{trip.bookingId.slice(-8)}
                          </button>
                          <span className="font-bold text-[#171318]">{trip.pickupCity} → {trip.deliveryCity}</span>
                          <span className="block text-[11px] text-[#6B6470] uppercase font-mono">
                            {trip.status}
                            {trip.updatedAt ? ` · ${formatIstDateTime(trip.updatedAt)}` : matchedBooking?.createdAt ? ` · ${formatIstDateTime(matchedBooking.createdAt)}` : ''}
                          </span>
                          {shipperUser && (
                            <button
                              type="button"
                              onClick={() => setDetailTarget({ kind: 'customer', id: shipperUser.id })}
                              className="text-[11px] font-semibold text-indigo-700 hover:underline mt-0.5 block cursor-pointer text-left"
                            >
                              Shipper: {shipperUser.businessName || shipperUser.name}
                            </button>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              if (driverIdForDrawer) {
                                setDetailTarget({ kind: 'driver', id: driverIdForDrawer });
                              }
                            }}
                            className="flex items-center gap-2.5 text-left group cursor-pointer"
                            title="Open One-Click Driver Details"
                          >
                            {trip.driverSelfieUrl ? (
                              <img
                                src={trip.driverSelfieUrl}
                                alt={trip.driverName}
                                className="w-9 h-9 rounded-lg object-cover border border-[#E6DCE4] shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg bg-[#171318] text-white font-bold flex items-center justify-center text-[10px] shrink-0">
                                {trip.driverName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <span className="font-bold text-[#171318] group-hover:text-[#E83E83] group-hover:underline block">{trip.driverName}</span>
                              <span className="font-mono text-[11px] text-[#6B6470]">{trip.driverPhone} · {trip.vehicleReg}</span>
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-[#171318] block">{trip.receiverName || 'Receiver'}</span>
                          <span className="font-mono text-[11px] text-[#6B6470] block">{trip.receiverPhone || '—'}</span>
                          <span className="font-mono font-black text-xs text-[#171318]">
                            OTP: {trip.deliveryPodPin || matchedBooking?.deliveryOtp || '—'} {trip.podVerified ? '· POD Verified' : '· Pending POD'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px]">
                          {trip.latestLat && trip.latestLng ? (
                            <span className="text-[#171318] block tabular-nums">
                              {trip.latestLat.toFixed(4)}, {trip.latestLng.toFixed(4)}
                            </span>
                          ) : (
                            <span className="text-[#6B6470] block">No GPS fix yet</span>
                          )}
                          {trip.geofenceOverridden ? (
                            <span className="text-amber-700 font-sans font-bold">
                              Overridden: {trip.geofenceOverrideReason}
                            </span>
                          ) : (
                            <span className="text-emerald-700 font-sans">400m Geofence Active</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDetailTarget({ kind: 'load', id: trip.loadId || trip.bookingId })}
                              className="px-2.5 py-1.5 rounded-lg bg-[#F8F6F8] hover:bg-gray-200 border border-[#E6DCE4] text-[#171318] text-xs font-bold cursor-pointer"
                            >
                              Inspect
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOverrideTarget(trip);
                                setOverrideReason(trip.geofenceOverrideReason || '');
                                setOverrideStatus('');
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#171318] hover:bg-black text-white text-xs font-bold cursor-pointer"
                            >
                              Override
                            </button>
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
        </div>
      )}

      {/* TAB 2: KYC & FLEET APPROVALS */}
      {activeTab === 'kyc_approvals' && (
        <div className="bg-white rounded-2xl border border-[#E6DCE4] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6DCE4] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setKycView('drivers')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  kycView === 'drivers' ? 'bg-[#171318] text-white' : 'bg-[#F8F6F8] text-[#171318]'
                }`}
              >
                Drivers &amp; Partners ({driverKycRows.length})
              </button>
              <button
                type="button"
                onClick={() => setKycView('vehicles')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  kycView === 'vehicles' ? 'bg-[#171318] text-white' : 'bg-[#F8F6F8] text-[#171318]'
                }`}
              >
                Trucks / Fleet ({vehicleKycRows.length})
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setKycFilter('PENDING')}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  kycFilter === 'PENDING' ? 'bg-[#E83E83] text-white' : 'bg-[#F8F6F8] text-[#6B6470]'
                }`}
              >
                Pending Queue
              </button>
              <button
                type="button"
                onClick={() => setKycFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                  kycFilter === 'ALL' ? 'bg-[#E83E83] text-white' : 'bg-[#F8F6F8] text-[#6B6470]'
                }`}
              >
                All Records
              </button>
            </div>
          </div>

          {kycView === 'drivers' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F6F8] text-[#6B6470] border-b border-[#E6DCE4] uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Driver / Partner</th>
                    <th className="px-4 py-3">Role &amp; City</th>
                    <th className="px-4 py-3">Documents Uploaded</th>
                    <th className="px-4 py-3">KYC Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DCE4]">
                  {driverKycRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[#6B6470]">
                        No driver or partner KYC applications in this view.
                      </td>
                    </tr>
                  ) : (
                    driverKycRows.map((u) => {
                      const status = u.kycStatus || (u.isVerified ? 'APPROVED' : 'PENDING');
                      return (
                        <tr key={u.id} className="hover:bg-[#F8F6F8]/60">
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => setDetailTarget({ kind: 'driver', id: u.id })}
                              className="flex items-center gap-2.5 text-left group cursor-pointer"
                              title="Open One-Click Driver Details"
                            >
                              {u.selfieUrl ? (
                                <img
                                  src={u.selfieUrl}
                                  alt={u.name}
                                  className="w-10 h-10 rounded-xl object-cover border border-[#E6DCE4] shrink-0"
                                />
                              ) : (
                                <div className="w-10 h-10 rounded-xl bg-[#171318] text-white font-bold flex items-center justify-center text-xs shrink-0">
                                  {u.name.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <span className="font-bold text-[#171318] group-hover:text-[#E83E83] group-hover:underline block">{u.name}</span>
                                <span className="font-mono text-[11px] text-[#6B6470] block">{u.phone}</span>
                                {u.createdAt && (
                                  <span className="text-[10px] text-[#6B6470]">
                                    Joined: {formatIstDateTime(u.createdAt)}
                                  </span>
                                )}
                              </div>
                            </button>
                          </td>
                          <td className="px-4 py-3">
                            <span className="font-semibold uppercase text-[#171318] block">{u.role.replace('_', ' ')}</span>
                            <span className="text-[#6B6470]">{u.city || 'Assam'}</span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-[#6B6470]">
                            Selfie: {u.selfieUrl ? 'Yes' : 'No'} · DL: {u.dlUrl ? 'Yes' : 'No'} · PAN: {u.panUrl ? 'Yes' : 'No'} · Aadhaar: {u.aadhaarUrl ? 'Yes' : 'No'}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`font-bold uppercase text-[11px] ${
                                status === 'APPROVED'
                                  ? 'text-emerald-700'
                                  : status === 'REJECTED'
                                  ? 'text-rose-600'
                                  : 'text-amber-700'
                              }`}
                            >
                              {status}
                            </span>
                            {u.kycRejectionReason && (
                              <span className="block text-[10px] text-rose-600">{u.kycRejectionReason}</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setDetailTarget({ kind: 'driver', id: u.id })}
                                className="px-2.5 py-1.5 rounded-lg bg-[#FFF0F6] hover:bg-[#ffe2ee] border border-[#E83E83]/30 text-[#E83E83] font-bold cursor-pointer"
                              >
                                Profile
                              </button>
                              <button
                                type="button"
                                onClick={() => openDriverLightbox(u)}
                                className="px-3 py-1.5 rounded-lg bg-[#F8F6F8] hover:bg-gray-200 border border-[#E6DCE4] text-[#171318] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Inspect Docs</span>
                              </button>
                              {status !== 'APPROVED' && (
                                <button
                                  type="button"
                                  disabled={reviewingKyc}
                                  onClick={() => void handleReviewDriver(u.id, 'APPROVED')}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                                >
                                  Approve
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F6F8] text-[#6B6470] border-b border-[#E6DCE4] uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Truck Registration</th>
                    <th className="px-4 py-3">Owner &amp; Assigned Driver</th>
                    <th className="px-4 py-3">Docs</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DCE4]">
                  {vehicleKycRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[#6B6470]">
                        No trucks waiting in this queue.
                      </td>
                    </tr>
                  ) : (
                    vehicleKycRows.map((v) => (
                      <tr key={v.id} className="hover:bg-[#F8F6F8]/60">
                        <td className="px-4 py-3">
                          <span className="font-mono font-black text-[#171318] block">{v.registrationNumber}</span>
                          <span className="text-[#6B6470]">{v.modelName} · {v.capacityTons ?? (v.capacityKg / 1000).toFixed(1)}T</span>
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              const targetDriverId = v.assignedDriverId || v.ownerId;
                              if (targetDriverId) setDetailTarget({ kind: 'driver', id: targetDriverId });
                            }}
                            className="text-left group cursor-pointer"
                          >
                            <span className="font-semibold text-[#171318] group-hover:text-[#E83E83] group-hover:underline block">{v.transporterName}</span>
                            <span className="text-[11px] text-[#6B6470]">
                              Driver: {v.driverName || 'Unassigned'} {v.driverPhone ? `(${v.driverPhone})` : ''}
                            </span>
                          </button>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#6B6470]">
                          RC: {v.rcUrl || v.documents.some((d) => d.type === 'rc') ? 'Yes' : 'No'} · Ins: {v.insuranceUrl || v.documents.some((d) => d.type === 'insurance') ? 'Yes' : 'No'} · Fit: {v.fitnessUrl || v.documents.some((d) => d.type === 'fitness') ? 'Yes' : 'No'}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`font-bold uppercase text-[11px] ${
                              v.verificationStatus === 'verified'
                                ? 'text-emerald-700'
                                : v.verificationStatus === 'rejected'
                                ? 'text-rose-600'
                                : 'text-amber-700'
                            }`}
                          >
                            {v.verificationStatus}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openVehicleLightbox(v)}
                              className="px-3 py-1.5 rounded-lg bg-[#F8F6F8] hover:bg-gray-200 border border-[#E6DCE4] text-[#171318] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Inspect RC</span>
                            </button>
                            {v.verificationStatus !== 'verified' && (
                              <button
                                type="button"
                                disabled={reviewingKyc}
                                onClick={() => void handleReviewVehicle(v.id, 'APPROVED')}
                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer"
                              >
                                Approve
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
          )}
        </div>
      )}

      {/* TAB 3: COMMISSION SETTLEMENTS */}
      {activeTab === 'commissions' && (
        <div className="space-y-5">
          {/* Global Commission % & UPI ID Config */}
          <form
            onSubmit={handleSaveGlobalSettings}
            className="bg-white rounded-2xl border border-[#E6DCE4] p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-end text-xs"
          >
            <div className="md:col-span-3">
              <label className="font-bold text-[#171318] block mb-1">
                Platform Commission (%)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="25"
                value={commissionPercentInput}
                onChange={(e) => setCommissionPercentInput(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] font-mono font-bold text-[#171318]"
              />
            </div>
            <div className="md:col-span-6">
              <label className="font-bold text-[#171318] block mb-1">
                Zuggi Commission Collection UPI ID
              </label>
              <input
                type="text"
                value={upiIdInput}
                onChange={(e) => setUpiIdInput(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] font-mono font-bold text-[#171318]"
              />
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={savingSettings}
                className="w-full min-h-[40px] px-4 rounded-xl bg-[#171318] hover:bg-black text-white font-bold cursor-pointer"
              >
                {savingSettings ? 'Saving...' : 'Update Settings'}
              </button>
            </div>
          </form>

          {/* Pending POD-Verified Commission Queue */}
          <div className="bg-white rounded-2xl border border-[#E6DCE4] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E6DCE4]">
              <h2 className="text-sm font-extrabold text-[#171318]">
                Pending Partner Commission Settlements (POD Verified)
              </h2>
              <p className="text-xs text-[#6B6470]">
                Clicking Verify &amp; Settle unlocks the partner’s Hard Load Lock and triggers any 1% Influencer Commission earning.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F6F8] text-[#6B6470] border-b border-[#E6DCE4] uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Booking / Route</th>
                    <th className="px-4 py-3">Partner</th>
                    <th className="px-4 py-3 text-right">Freight (₹)</th>
                    <th className="px-4 py-3 text-right">Commission Due</th>
                    <th className="px-4 py-3">Submitted UPI UTR</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DCE4]">
                  {commissions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-[#6B6470]">
                        All POD-verified bookings have settled their Zuggi platform commission.
                      </td>
                    </tr>
                  ) : (
                    commissions.map((row) => {
                      const matchedBooking = bookings.find((b) => b.id === row.bookingId);
                      const partnerId = matchedBooking?.driverId || matchedBooking?.transporterId || users.find((u) => u.phone === row.partnerPhone)?.id;
                      return (
                      <tr key={row.bookingId} className="hover:bg-[#F8F6F8]/60">
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => setDetailTarget({ kind: 'load', id: matchedBooking?.loadId || row.bookingId })}
                            className="font-mono font-bold text-[#E83E83] hover:underline block cursor-pointer text-left"
                          >
                            #{row.bookingId.slice(-8)}
                          </button>
                          <span className="font-semibold text-[#171318]">{row.route}</span>
                          {row.completedAt && (
                            <span className="block text-[10px] text-[#6B6470]">
                              Completed: {formatIstDateTime(row.completedAt)}
                            </span>
                          )}
                          {row.referralCode && (
                            <span className="block text-[10px] font-mono text-indigo-700">
                              Referral: {row.referralCode} (1% auto-credit on settle)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            type="button"
                            onClick={() => {
                              if (partnerId) setDetailTarget({ kind: 'driver', id: partnerId });
                            }}
                            className="text-left group cursor-pointer"
                          >
                            <span className="font-bold text-[#171318] group-hover:text-[#E83E83] group-hover:underline block">{row.partnerName}</span>
                            <span className="font-mono text-[11px] text-[#6B6470]">{row.partnerPhone}</span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-[#171318]">
                          ₹{row.totalAgreedAmountInr.toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums font-black text-[#E83E83]">
                          ₹{row.commissionAmountInr.toLocaleString('en-IN')}
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-[#171318]">
                          {row.commissionUtr || <span className="text-amber-600 font-sans font-semibold">Awaiting UTR</span>}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={settlingBookingId === row.bookingId}
                            onClick={() => void handleSettleCommission(row)}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
                          >
                            {settlingBookingId === row.bookingId ? 'Settling...' : 'Verify & Settle'}
                          </button>
                        </td>
                      </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: FULL EDIT ACCESS (ALL ENTITIES) */}
      {activeTab === 'full_edit' && (
        <div className="bg-white rounded-2xl border border-[#E6DCE4] overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E6DCE4] flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all_users', label: `All Users (${users.length})` },
                  { id: 'shippers', label: `Customers / Shippers (${users.filter((u) => isShipperLikeRole(u.role)).length})` },
                  { id: 'drivers', label: `Drivers (${users.filter((u) => u.role === 'driver').length})` },
                  {
                    id: 'transporters',
                    label: `Transporters (${users.filter((u) => u.role === 'transporter' || u.role === 'fleet_partner' || u.role === 'vehicle_owner').length})`
                  },
                  { id: 'vehicles', label: `Vehicles (${vehicles.length})` },
                  { id: 'loads', label: `Loads (${loads.length})` },
                  { id: 'bookings', label: `Bookings (${bookings.length})` },
                  { id: 'bids', label: `Bids (${quotations.length})` }
                ] as const
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setEntityTab(sub.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    entityTab === sub.id
                      ? 'bg-[#171318] text-white'
                      : 'bg-[#F8F6F8] text-[#171318] hover:bg-gray-200'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              {entityTab === 'loads' && (
                <button
                  type="button"
                  onClick={() => setShowWhatsAppLoadModal(true)}
                  className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer shadow-xs transition shrink-0"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Post Load (WhatsApp / Customer)</span>
                </button>
              )}
              <div className="relative flex-1 sm:flex-none sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#6B6470] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={entitySearch}
                  onChange={(e) => setEntitySearch(e.target.value)}
                  placeholder="Search ID, name, phone, truck..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-xs text-[#171318] focus:outline-none focus:border-[#E83E83]"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8F6F8] text-[#6B6470] border-b border-[#E6DCE4] uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Record ID &amp; Timestamp</th>
                  <th className="px-4 py-3">Primary Details (Click to Inspect)</th>
                  <th className="px-4 py-3">Status / Flags</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6DCE4]">
                {filteredEntityRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-[#6B6470]">
                      No matching records found.
                    </td>
                  </tr>
                ) : (
                  filteredEntityRows.map((row: any) => {
                    const openRowDetail = () => {
                      if (entityTableName === 'zuggi_users') {
                        setDetailTarget({ kind: isShipperLikeRole(row.role) ? 'customer' : 'driver', id: row.id });
                      } else if (entityTableName === 'zuggi_loads' || entityTableName === 'zuggi_bookings') {
                        setDetailTarget({ kind: 'load', id: row.id });
                      } else if (entityTableName === 'zuggi_vehicles') {
                        const targetDriver = row.assignedDriverId || row.ownerId;
                        if (targetDriver) setDetailTarget({ kind: 'driver', id: targetDriver });
                      } else if (entityTableName === 'zuggi_bids') {
                        setDetailTarget({ kind: 'load', id: row.loadId });
                      }
                    };
                    const rowCreatedAt = row.createdAt || row.created_at || row.completedAt;
                    return (
                    <tr key={row.id} className="hover:bg-[#F8F6F8]/60">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={openRowDetail}
                          className="font-mono text-[11px] font-bold text-[#E83E83] hover:underline block cursor-pointer text-left"
                          title="Open One-Click Detail Drawer"
                        >
                          {row.id}
                        </button>
                        {rowCreatedAt && (
                          <span className="text-[10px] text-[#6B6470] block mt-0.5">
                            {formatIstDateTime(rowCreatedAt)}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {entityTableName === 'zuggi_users' && (
                          <button
                            type="button"
                            onClick={openRowDetail}
                            className="text-left group cursor-pointer flex items-center gap-2.5"
                          >
                            {row.selfieUrl && (
                              <img
                                src={row.selfieUrl}
                                alt={row.name || 'User'}
                                className="w-8 h-8 rounded-lg object-cover border border-[#E6DCE4] shrink-0"
                              />
                            )}
                            <div>
                              <span className="font-bold text-[#171318] group-hover:text-[#E83E83] group-hover:underline block">
                                {row.name?.trim() ? row.name : 'OTP Verified User'}
                                {row.businessName ? ` (${row.businessName})` : ''}
                                <span className="ml-1.5 text-[10px] font-mono uppercase text-[#6B6470]">
                                  [{row.role || 'user'}]
                                </span>
                              </span>
                              <span className="font-mono text-[11px] text-[#6B6470]">
                                {row.phone || '—'} · {row.email || '—'} · {row.city || '—'}
                              </span>
                            </div>
                          </button>
                        )}
                        {entityTableName === 'zuggi_vehicles' && (
                          <>
                            <span className="font-mono font-bold text-[#171318] block">{row.registrationNumber}</span>
                            <button
                              type="button"
                              onClick={openRowDetail}
                              className="text-[11px] text-[#6B6470] hover:text-[#E83E83] hover:underline cursor-pointer text-left"
                            >
                              {row.modelName} · Driver: {row.driverName || 'Unassigned'}
                            </button>
                          </>
                        )}
                        {entityTableName === 'zuggi_loads' && (
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setDetailTarget({ kind: 'load', id: row.id })}
                                className="font-bold text-[#171318] hover:text-[#E83E83] hover:underline cursor-pointer text-left"
                              >
                                {row.pickup?.city} → {row.delivery?.city} · {row.goodsDescription}
                              </button>
                              {row.postedByAdmin && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                                  Admin / WhatsApp
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-[#6B6470] font-mono block">
                              Receiver: {row.receiverName || row.delivery?.contactName || '—'} ({row.receiverPhone || row.delivery?.contactPhone || '—'}) · OTP: {row.deliveryOtp || row.deliveryPodPin || '—'}
                            </span>
                            {row.customerId && (
                              <button
                                type="button"
                                onClick={() => setDetailTarget({ kind: 'customer', id: row.customerId })}
                                className="text-[11px] text-indigo-700 font-semibold hover:underline cursor-pointer"
                              >
                                Shipper: {row.customerName || row.customerId}
                              </button>
                            )}
                          </div>
                        )}
                        {entityTableName === 'zuggi_bookings' && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setDetailTarget({ kind: 'load', id: row.id })}
                              className="font-bold text-[#171318] hover:text-[#E83E83] hover:underline block cursor-pointer text-left"
                            >
                              {row.pickup?.city} → {row.delivery?.city} · ₹{(Number(row.totalAgreedAmountInr) || 0).toLocaleString('en-IN')}
                            </button>
                            <span className="text-[11px] text-[#6B6470] font-mono block">
                              UTR: {row.commissionUtr || '—'} · OTP: {row.deliveryOtp || row.deliveryPodPin || '—'}
                            </span>
                            <div className="flex flex-wrap items-center gap-3 mt-0.5 text-[11px]">
                              {row.customerId && (
                                <button
                                  type="button"
                                  onClick={() => setDetailTarget({ kind: 'customer', id: row.customerId })}
                                  className="text-indigo-700 font-semibold hover:underline cursor-pointer"
                                >
                                  Shipper: {users.find((u) => u.id === row.customerId)?.name || row.customerId.slice(-6)}
                                </button>
                              )}
                              {(row.driverId || row.transporterId) && (
                                <button
                                  type="button"
                                  onClick={() => setDetailTarget({ kind: 'driver', id: row.driverId || row.transporterId })}
                                  className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                                >
                                  Driver: {users.find((u) => u.id === (row.driverId || row.transporterId))?.name || 'View Driver'}
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                        {entityTableName === 'zuggi_bids' && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setDetailTarget({ kind: 'load', id: row.loadId })}
                              className="font-bold text-[#171318] hover:text-[#E83E83] hover:underline block cursor-pointer text-left"
                            >
                              Load #{String(row.loadId || '').slice(-8)} · Quote: ₹{(Number(row.quoteAmountInr) || 0).toLocaleString('en-IN')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (row.transporterId) setDetailTarget({ kind: 'driver', id: row.transporterId });
                              }}
                              className="text-[11px] text-emerald-700 font-semibold hover:underline cursor-pointer block text-left"
                            >
                              Bidder: {row.driverName || row.transporterName} ({row.vehicleRegNumber})
                            </button>
                            {row.notes && (
                              <span className="text-[10px] text-[#6B6470] italic block truncate max-w-md">
                                &ldquo;{row.notes}&rdquo;
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[11px]">
                        {entityTableName === 'zuggi_users' && (
                          <span className="font-mono">
                            KYC: <strong>{getNormalizedKycUpper(row)}</strong>
                            {row.hasUnpaidCommission ? ` · LOCKED (₹${row.pendingCommissionAmount || 0})` : ''}
                            {row.isBlocked ? ' · BLOCKED' : ''}
                          </span>
                        )}
                        {entityTableName === 'zuggi_vehicles' && (
                          <span className="font-mono">
                            {row.verificationStatus} · {row.isAvailable ? 'Available' : 'Unavailable'}
                          </span>
                        )}
                        {entityTableName === 'zuggi_loads' && (
                          <span className="font-mono uppercase">{row.status}</span>
                        )}
                        {entityTableName === 'zuggi_bookings' && (
                          <span className="font-mono">
                            {row.status} · POD: {row.podVerified ? 'Yes' : 'No'} · Comm: {row.partnerCommissionSettled ? 'Settled' : 'Unsettled'}
                          </span>
                        )}
                        {entityTableName === 'zuggi_bids' && (
                          <span className="font-mono uppercase font-bold">{row.status || 'submitted'}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-2">
                          {entityTableName === 'zuggi_loads' &&
                            (row.status === 'posted' || row.status === 'bidding') && (
                              <a
                                href={buildTransporterWhatsAppShareUrl(row as LoadItem)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1 transition"
                                title="Share sanitized load summary to Transporter WhatsApp groups (customer phone hidden)"
                              >
                                <MessageCircle className="w-3.5 h-3.5" />
                                <span>Share on WhatsApp</span>
                              </a>
                            )}
                          <button
                            type="button"
                            onClick={openRowDetail}
                            className="px-2.5 py-1.5 rounded-lg bg-[#FFF0F6] hover:bg-[#ffe2ee] border border-[#E83E83]/30 text-[#E83E83] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          {entityTableName === 'zuggi_bookings' && (
                            <button
                              type="button"
                              onClick={() => onViewInvoice(row.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#F8F6F8] hover:bg-gray-200 border border-[#E6DCE4] text-[#171318] font-bold cursor-pointer"
                            >
                              Invoice
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditTarget({ table: entityTableName, record: row })}
                            className="px-3 py-1.5 rounded-lg bg-[#171318] hover:bg-black text-white font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: INFLUENCER PROGRAM MANAGER */}
      {activeTab === 'influencers' && (
        <div className="space-y-5">
          {/* Master Enable / Close Switch */}
          <div className="bg-white rounded-2xl border border-[#E6DCE4] p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#E83E83] block">
                Master Program Control (zuggi_app_settings)
              </span>
              <h2 className="text-base font-black text-[#171318]">
                Influencer &amp; Creator Referral Program ({Math.round((appSettings?.referral_program?.commission_rate ?? 0.01) * 100)}% · {appSettings?.referral_program?.payout_cycle_days ?? 15}-Day Payout Cycle)
              </h2>
              <p className="text-xs text-[#6B6470] mt-0.5">
                When closed, the optional Referral / Promo Code box is immediately hidden from the Shipper Post Load screen.
              </p>
            </div>
            <button
              type="button"
              disabled={togglingProgram}
              onClick={() => void handleToggleReferralProgram()}
              className={`min-h-[44px] px-4 rounded-xl font-extrabold text-xs flex items-center gap-2 transition cursor-pointer ${
                appSettings?.referral_program?.active
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-gray-200 hover:bg-gray-300 text-[#171318]'
              }`}
            >
              {appSettings?.referral_program?.active ? (
                <>
                  <ToggleRight className="w-5 h-5" />
                  <span>Program ENABLED (Click to Close)</span>
                </>
              ) : (
                <>
                  <ToggleLeft className="w-5 h-5" />
                  <span>Program CLOSED (Click to Enable)</span>
                </>
              )}
            </button>
          </div>

          {/* Create Creator Form */}
          <form
            onSubmit={handleCreateCreator}
            className="bg-white rounded-2xl border border-[#E6DCE4] p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-extrabold text-[#171318] flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#E83E83]" />
              <span>Add Creator / Influencer Partner</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                required
                placeholder="Full Name *"
                value={newCreatorName}
                onChange={(e) => setNewCreatorName(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4]"
              />
              <input
                type="tel"
                required
                maxLength={10}
                placeholder="10-Digit Mobile *"
                value={newCreatorPhone}
                onChange={(e) => setNewCreatorPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                className="px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] font-mono"
              />
              <input
                type="text"
                required
                placeholder="Referral Code (e.g. ASSAM10) *"
                value={newCreatorCode}
                onChange={(e) => setNewCreatorCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                className="px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] font-mono uppercase"
              />
              <input
                type="text"
                placeholder="UPI ID (Optional)"
                value={newCreatorUpi}
                onChange={(e) => setNewCreatorUpi(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] font-mono"
              />
              <button
                type="submit"
                disabled={creatingCreator}
                className="px-4 py-2 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] text-white font-extrabold cursor-pointer"
              >
                {creatingCreator ? 'Creating...' : 'Create Creator'}
              </button>
            </div>
          </form>

          {/* Creators Table */}
          <div className="bg-white rounded-2xl border border-[#E6DCE4] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E6DCE4]">
              <h3 className="text-sm font-extrabold text-[#171318]">Registered Creators ({creators.length})</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F6F8] text-[#6B6470] border-b border-[#E6DCE4] uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Creator</th>
                    <th className="px-4 py-3">Referral Code</th>
                    <th className="px-4 py-3">UPI ID</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Toggle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DCE4]">
                  {creators.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-[#6B6470]">
                        No creators onboarded yet.
                      </td>
                    </tr>
                  ) : (
                    creators.map((c) => (
                      <tr key={c.id}>
                        <td className="px-4 py-3">
                          <span className="font-bold text-[#171318] block">{c.fullName}</span>
                          <span className="font-mono text-[11px] text-[#6B6470]">{c.phone}</span>
                        </td>
                        <td className="px-4 py-3 font-mono font-black text-[#E83E83]">{c.referralCode}</td>
                        <td className="px-4 py-3 font-mono text-[11px] text-[#6B6470]">{c.upiId || 'Not set'}</td>
                        <td className="px-4 py-3 font-bold uppercase text-[11px]">
                          <span className={c.status === 'ACTIVE' ? 'text-emerald-700' : 'text-rose-600'}>
                            {c.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void handleToggleCreatorStatus(c)}
                            className="px-3 py-1.5 rounded-lg bg-[#F8F6F8] hover:bg-gray-200 border border-[#E6DCE4] text-[#171318] font-bold cursor-pointer"
                          >
                            {c.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* 15-Day Cycle Creator Earnings Payout Queue */}
          <div className="bg-white rounded-2xl border border-[#E6DCE4] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E6DCE4]">
              <h3 className="text-sm font-extrabold text-[#171318]">
                Creator 1% Earnings &amp; 15-Day Cycle Payouts ({creatorEarnings.length})
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8F6F8] text-[#6B6470] border-b border-[#E6DCE4] uppercase text-[10px]">
                  <tr>
                    <th className="px-4 py-3">Route &amp; Code</th>
                    <th className="px-4 py-3">Settled Date</th>
                    <th className="px-4 py-3">Eligible Date (15d)</th>
                    <th className="px-4 py-3 text-right">1% Earned</th>
                    <th className="px-4 py-3">Status / Payout UTR</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6DCE4]">
                  {creatorEarnings.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-[#6B6470]">
                        No settled referral earnings recorded yet.
                      </td>
                    </tr>
                  ) : (
                    creatorEarnings.map((e) => {
                      const isDueNow =
                        e.payoutStatus === 'ELIGIBLE' &&
                        new Date(e.payoutEligibleDate).getTime() <= Date.now();
                      return (
                        <tr key={e.id} className={isDueNow ? 'bg-amber-50/60' : ''}>
                          <td className="px-4 py-3">
                            <span className="font-bold text-[#171318] block">
                              {e.pickupCity} → {e.deliveryCity}
                            </span>
                            <span className="font-mono text-[11px] text-[#E83E83]">{e.referralCode}</span>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px]">{e.settledDate}</td>
                          <td className="px-4 py-3 font-mono text-[11px]">
                            <span className={isDueNow ? 'font-black text-amber-800' : ''}>
                              {e.payoutEligibleDate} {isDueNow ? '(DUE)' : ''}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums font-black text-emerald-700">
                            ₹{e.commissionAmount.toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3">
                            {e.payoutStatus === 'PAID' ? (
                              <span className="font-mono text-emerald-700 font-bold">
                                PAID · UTR {e.payoutUtr}
                              </span>
                            ) : (
                              <input
                                type="text"
                                placeholder="Enter Payout UTR"
                                value={payoutUtrMap[e.id] || ''}
                                onChange={(ev) =>
                                  setPayoutUtrMap((prev) => ({
                                    ...prev,
                                    [e.id]: ev.target.value.toUpperCase()
                                  }))
                                }
                                className="w-40 px-2.5 py-1.5 rounded-lg bg-white border border-[#E6DCE4] font-mono text-xs uppercase"
                              />
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {e.payoutStatus === 'PAID' ? (
                              <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Settled
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={payingEarningId === e.id}
                                onClick={() => void handlePayCreatorEarning(e.id)}
                                className="px-3 py-1.5 rounded-lg bg-[#171318] hover:bg-black text-white font-bold cursor-pointer"
                              >
                                {payingEarningId === e.id ? 'Saving...' : 'Mark PAID'}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Geofence Override Modal */}
      {overrideTarget && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmGeofenceOverride}
            className="bg-white rounded-2xl border border-[#E6DCE4] p-6 max-w-md w-full space-y-4 shadow-2xl text-xs"
          >
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#E83E83] block">
                Emergency Geofence Override
              </span>
              <h3 className="text-base font-black text-[#171318]">
                Unlock 400m Geofence for #{overrideTarget.bookingId.slice(-8)}
              </h3>
              <p className="text-[#6B6470] mt-0.5">
                {overrideTarget.pickupCity} → {overrideTarget.deliveryCity} · Driver: {overrideTarget.driverName}
              </p>
            </div>

            <div>
              <label className="font-bold text-[#171318] block mb-1">
                Mandatory Audit Reason *
              </label>
              <textarea
                rows={3}
                required
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. GPS dead zone inside industrial warehouse, arrival verified by receiver on call."
                className="w-full p-3 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318]"
              />
            </div>

            <div>
              <label className="font-bold text-[#171318] block mb-1">
                Optional Emergency Status Update
              </label>
              <select
                value={overrideStatus}
                onChange={(e) => setOverrideStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318]"
              >
                <option value="">Keep current status ({overrideTarget.status})</option>
                <option value="at_pickup">Force: at_pickup</option>
                <option value="in_transit">Force: in_transit</option>
                <option value="at_destination">Force: at_destination</option>
                <option value="delivered">Force: delivered</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setOverrideTarget(null)}
                className="px-4 py-2 rounded-xl bg-gray-100 text-[#171318] font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingOverride}
                className="px-4 py-2 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] text-white font-extrabold cursor-pointer"
              >
                {savingOverride ? 'Applying...' : 'Apply Geofence Override'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Document Lightbox Modal */}
      {lightboxState && (
        <DocumentLightboxModal
          isOpen={true}
          title={lightboxState.title}
          subtitle={lightboxState.subtitle}
          selfieUrl={lightboxState.selfieUrl}
          documents={lightboxState.documents}
          busy={reviewingKyc}
          onClose={() => setLightboxState(null)}
          onApprove={() =>
            lightboxState.kind === 'driver'
              ? handleReviewDriver(lightboxState.id, 'APPROVED')
              : handleReviewVehicle(lightboxState.id, 'APPROVED')
          }
          onReject={(reason) =>
            lightboxState.kind === 'driver'
              ? handleReviewDriver(lightboxState.id, 'REJECTED', reason)
              : handleReviewVehicle(lightboxState.id, 'REJECTED', reason)
          }
        />
      )}

      {/* Full Entity Edit Drawer */}
      {editTarget && (
        <AdminEntityEditModal
          table={editTarget.table}
          record={editTarget.record}
          onClose={() => setEditTarget(null)}
          onSaved={() => {
            syncFromStore();
            void fetchOpsData();
          }}
        />
      )}

      {/* One-Click Detail Drawer (Load / Driver / Customer) */}
      {detailTarget && (
        <AdminDetailDrawer
          target={detailTarget}
          users={users}
          vehicles={vehicles}
          loads={loads}
          bookings={bookings}
          quotations={quotations}
          reviewingKyc={reviewingKyc}
          onClose={() => setDetailTarget(null)}
          onNavigateTarget={(next) => setDetailTarget(next)}
          onOpenEdit={(table, record) => setEditTarget({ table, record })}
          onReviewDriverKyc={handleReviewDriver}
          onViewInvoice={onViewInvoice}
        />
      )}

      {/* Admin Post Load from WhatsApp (On Behalf of Customer) Modal */}
      <AdminWhatsAppLoadModal
        isOpen={showWhatsAppLoadModal}
        existingUsers={users}
        onClose={() => setShowWhatsAppLoadModal(false)}
        onLoadCreated={() => {
          setActiveTab('full_edit');
          setEntityTab('loads');
          syncFromStore();
          void fetchOpsData();
        }}
      />
    </div>
  );
};
