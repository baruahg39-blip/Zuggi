import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  FileSpreadsheet,
  IndianRupee,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  MapPin,
  Megaphone,
  Menu,
  Plus,
  Radar,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
  Users,
  X
} from 'lucide-react';
import {
  AdminModuleKey,
  Booking,
  CommercialVehicle,
  KycDocVerificationState,
  LoadItem,
  SupportTicket,
  User,
  ZuggiAppSettings,
  ZuggiCreator,
  ZuggiCreatorEarning
} from '../../types';
import { logisticsStore } from '../../services/store';
import { authService } from '../../services/authService';
import {
  zuggiOpsClient,
  type AdminCommissionRow,
  type LiveAdminTripRow
} from '../../services/zuggiOpsClient';
import {
  ADMIN_NAV_ITEMS,
  isSuperAdminUser,
  normalizeSuperAdminIdentity,
  resolveEffectivePermissions
} from '../../utils/adminRbac';
import {
  buildShipperTrackingWhatsAppUrl,
  buildTransporterWhatsAppShareUrl,
  resolveLoadTrackingCode
} from '../../utils/whatsappLoadHelper';
import { formatIstDateTime } from '../../utils/dateTime';
import { copyPinSafely, resolveLoadHandoverPins } from '../../utils/handoverPins';
import { dedupeById } from '../../utils/idempotency';
import { extractPartnerKycFields, resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import {
  normalizeLoad,
  normalizePartner,
  type NormalizedLoadRecord,
  type NormalizedPartnerRecord
} from '../../utils/adminNormalizer';
import { isLoadOrBookingCancelled } from '../../utils/loadCancellation';
import { ZUGGI_BUSINESS_INFO } from '../../constants/businessRegistration';
import { AdminFleetRadarMap } from '../maps/AdminFleetRadarMap';
import { AdminWhatsAppLoadModal } from './AdminWhatsAppLoadModal';
import {
  AdminLoadControlDrawer,
  ControlTowerLoadStatus,
  mapLoadStatusToControlStatus
} from './AdminLoadControlDrawer';
import { AdminPartnerKycDrawer } from './AdminPartnerKycDrawer';
import { AdminCustomerPodDrawer } from './AdminCustomerPodDrawer';
import {
  AdminFinanceModule,
  AdminInfluencerModule,
  AdminReportsModule,
  AdminStaffRolesModule,
  AdminSupportsModule
} from './AdminControlTowerModules';
import { WhatsAppIcon } from '../shared/FloatingWhatsAppButton';
import { showToast } from '../shared/Toast';
import { AdminTablePagination } from './AdminTablePagination';
import { resolveUserActivityTimestamps } from '../../utils/activityTime';
import { LastLoginCell, LastSeenBadge } from './UserActivityCells';

interface AdminDashboardProps {
  currentUser: User;
  onViewInvoice: (bookingId: string) => void;
}

const NAV_ICON_MAP: Record<AdminModuleKey, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  customers: Users,
  partners: Truck,
  finance: IndianRupee,
  influencer: Megaphone,
  supports: LifeBuoy,
  reports: FileSpreadsheet,
  staff_roles: ShieldCheck
};

function isShipperLikeRole(role?: string | null): boolean {
  const r = String(role || '').trim().toLowerCase();
  return r === 'customer' || r === 'shipper';
}

function isPartnerLikeRole(role?: string | null): boolean {
  const r = String(role || '').trim().toLowerCase();
  return (
    r === 'driver' ||
    r === 'transporter' ||
    r === 'fleet_owner' ||
    r === 'vehicle_owner' ||
    r === 'fleet_partner'
  );
}

function getNormalizedKycUpper(u: any): 'PENDING' | 'VERIFIED' | 'APPROVED' | 'REJECTED' {
  const nested = u?.data && typeof u.data === 'object' ? u.data : {};
  const raw = String(u?.kycStatus ?? u?.kyc_status ?? nested.kycStatus ?? nested.kyc_status ?? '')
    .trim()
    .toUpperCase();
  if (raw === 'VERIFIED' || raw === 'APPROVED') return 'VERIFIED';
  if (raw === 'REJECTED') return 'REJECTED';
  if (raw === 'PENDING') return 'PENDING';
  return u?.isVerified || nested.isVerified ? 'VERIFIED' : 'PENDING';
}

function normalizeAdminUserRow(raw: any): User {
  const nested = raw?.data && typeof raw.data === 'object' ? raw.data : {};
  const id = String(raw?.id || nested.id || '').trim();
  const rawRole = String(raw?.role || nested.role || 'shipper').trim().toLowerCase() || 'shipper';
  const kycUpper = getNormalizedKycUpper(raw);
  const createdIso = String(
    raw?.createdAt ||
      raw?.created_at ||
      nested.createdAt ||
      nested.created_at ||
      raw?.updated_at ||
      new Date().toISOString()
  );
  const rawName =
    typeof nested.name === 'string' && nested.name.trim().length > 0
      ? nested.name
      : typeof raw?.name === 'string'
      ? raw.name
      : '';
  const kycFields = extractPartnerKycFields(raw);
  const activity = resolveUserActivityTimestamps(raw);
  return {
    ...nested,
    ...raw,
    id,
    name: rawName,
    phone: String(raw?.phone || nested.phone || ''),
    email: String(raw?.email || nested.email || ''),
    role: rawRole as User['role'],
    designation: raw?.designation ?? nested.designation,
    permissions: raw?.permissions ?? nested.permissions,
    selfieUrl: kycFields.selfieUrl || undefined,
    dlUrl: kycFields.dlUrl || undefined,
    panUrl: kycFields.panUrl || undefined,
    aadhaarUrl: kycFields.aadhaarUrl || undefined,
    partnerCode: raw?.partnerCode ?? nested.partnerCode,
    onboardingCompleted: raw?.onboardingCompleted ?? nested.onboardingCompleted,
    onboardingStep: raw?.onboardingStep ?? nested.onboardingStep,
    preferredRoutes: raw?.preferredRoutes ?? nested.preferredRoutes,
    pan: kycFields.pan || undefined,
    dlNumber: kycFields.dlNumber || undefined,
    dlExpiry: kycFields.dlExpiry || undefined,
    aadhaarNumber: kycFields.aadhaarNumber || undefined,
    rcNumber: kycFields.rcNumber || undefined,
    kycDocStatuses: raw?.kycDocStatuses ?? nested.kycDocStatuses,
    kycDocNotes: raw?.kycDocNotes ?? nested.kycDocNotes,
    accountStatus: raw?.accountStatus ?? nested.accountStatus,
    devicePermissions: raw?.devicePermissions ?? nested.devicePermissions,
    agreementAccepted: Boolean(raw?.agreementAccepted ?? nested.agreementAccepted ?? false),
    agreementVersion: raw?.agreementVersion ?? nested.agreementVersion,
    agreementAcceptedAt: raw?.agreementAcceptedAt ?? nested.agreementAcceptedAt,
    kycStatus: kycUpper,
    kyc_status: kycUpper.toLowerCase(),
    kycRejectionReason:
      raw?.kycRejectionReason ??
      raw?.kyc_rejection_reason ??
      nested.kycRejectionReason ??
      nested.kyc_rejection_reason,
    hasUnpaidCommission: Boolean(
      raw?.hasUnpaidCommission ??
        raw?.has_unpaid_commission ??
        nested.hasUnpaidCommission ??
        nested.has_unpaid_commission ??
        false
    ),
    pendingCommissionAmount: Number(
      raw?.pendingCommissionAmount ??
        raw?.pending_commission_amount ??
        nested.pendingCommissionAmount ??
        nested.pending_commission_amount ??
        0
    ),
    isBlocked: Boolean(raw?.isBlocked ?? raw?.is_blocked ?? nested.isBlocked ?? nested.is_blocked ?? false),
    isVerified: Boolean(
      raw?.isVerified ?? nested.isVerified ?? (kycUpper === 'VERIFIED' || kycUpper === 'APPROVED')
    ),
    city: String(raw?.city || nested.city || 'Guwahati'),
    state: String(raw?.state || nested.state || 'Assam'),
    lastLoginAt: activity.lastLoginAt,
    last_login_at: activity.lastLoginAt,
    lastSeenAt: activity.lastSeenAt,
    last_seen_at: activity.lastSeenAt,
    createdAt: createdIso,
    created_at: createdIso
  };
}

function resolveDocStatus(
  user: User,
  vehicle: CommercialVehicle | undefined,
  key: 'rc' | 'dl' | 'pan' | 'aadhaar'
): KycDocVerificationState {
  const saved = user.kycDocStatuses?.[key];
  if (saved) return saved;
  if (key === 'rc' && vehicle) {
    if (vehicle.verificationStatus === 'verified') return 'verified';
    if (vehicle.verificationStatus === 'rejected') return 'rejected';
    return 'pending';
  }
  if (user.kycStatus === 'VERIFIED' || user.kycStatus === 'APPROVED' || user.isVerified) return 'verified';
  if (user.kycStatus === 'REJECTED') return 'rejected';
  return 'pending';
}

function resolvePartnerStatusLabel(user: User, pendingCommission: number): {
  key: 'verified' | 'pending' | 'commission_hold' | 'rejected' | 'blocked';
  label: string;
  className: string;
} {
  if (user.accountStatus === 'blocked' || user.isBlocked) {
    return {
      key: 'blocked',
      label: 'Blocked',
      className: 'bg-rose-50 text-rose-700 border-rose-200'
    };
  }
  if (user.accountStatus === 'commission_hold' || user.hasUnpaidCommission || pendingCommission > 0) {
    return {
      key: 'commission_hold',
      label: 'Commission Hold',
      className: 'bg-amber-50 text-amber-800 border-amber-200'
    };
  }
  if (user.accountStatus === 'rejected' || user.kycStatus === 'REJECTED') {
    return {
      key: 'rejected',
      label: 'Rejected',
      className: 'bg-rose-50 text-rose-700 border-rose-200'
    };
  }
  if (
    user.accountStatus === 'verified' ||
    user.kycStatus === 'VERIFIED' ||
    user.kycStatus === 'APPROVED' ||
    user.isVerified
  ) {
    return {
      key: 'verified',
      label: 'Verified',
      className: 'bg-emerald-50 text-emerald-700 border-emerald-200'
    };
  }
  return {
    key: 'pending',
    label: 'Pending KYC',
    className: 'bg-amber-50 text-amber-800 border-amber-200'
  };
}

function KycMiniBadge({ status }: { status: KycDocVerificationState }) {
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
        Verified
      </span>
    );
  }
  if (status === 'rejected') {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
      Pending
    </span>
  );
}

function LoadStatusBadge({ status }: { status: ControlTowerLoadStatus }) {
  switch (status) {
    case 'open':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
          Open
        </span>
      );
    case 'assigned':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
          Assigned
        </span>
      );
    case 'picked_up':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
          Picked Up
        </span>
      );
    case 'in_transit':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-fuchsia-50 text-[#C21E61] border border-fuchsia-200 whitespace-nowrap">
          In Transit
        </span>
      );
    case 'delivered':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
          Delivered
        </span>
      );
    case 'cancelled':
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-600 border border-slate-200 whitespace-nowrap">
          Cancelled
        </span>
      );
  }
}

function isUnassignedOver30Mins(createdAt: string, controlStatus: ControlTowerLoadStatus): boolean {
  if (controlStatus !== 'open') return false;
  const ts = new Date(createdAt).getTime();
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts > 30 * 60 * 1000;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  currentUser,
  onViewInvoice
}) => {
  const [activeModule, setActiveModule] = useState<AdminModuleKey>('dashboard');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Store-synced entities (strictly zuggi_* tables)
  const [users, setUsers] = useState<User[]>([]);
  const [vehicles, setVehicles] = useState<CommercialVehicle[]>([]);
  const [loads, setLoads] = useState<LoadItem[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);

  // Operations API state
  const [liveTrips, setLiveTrips] = useState<LiveAdminTripRow[]>([]);
  const [commissions, setCommissions] = useState<AdminCommissionRow[]>([]);
  const [creators, setCreators] = useState<ZuggiCreator[]>([]);
  const [creatorEarnings, setCreatorEarnings] = useState<ZuggiCreatorEarning[]>([]);
  const [appSettings, setAppSettings] = useState<ZuggiAppSettings | null>(null);
  const [staffDirectory, setStaffDirectory] = useState<User[]>([]);

  // Module 1 (Zuggi Dashboard) filters, pagination & controls
  const [loadSearch, setLoadSearch] = useState('');
  const [loadStatusFilter, setLoadStatusFilter] = useState<'all' | ControlTowerLoadStatus>('all');
  const [showRadarMap, setShowRadarMap] = useState(false);
  const [loadsPage, setLoadsPage] = useState(1);
  const [loadsPageSize, setLoadsPageSize] = useState(10);

  // Module 2 (Zuggi Partners) filters & pagination
  const [partnerSearch, setPartnerSearch] = useState('');
  const [partnerStatusFilter, setPartnerStatusFilter] = useState<
    'all' | 'pending' | 'verified' | 'commission_hold' | 'blocked_rejected'
  >('all');
  const [partnersPage, setPartnersPage] = useState(1);
  const [partnersPageSize, setPartnersPageSize] = useState(10);

  // Module 3 (Zuggi Customers) filters & pagination
  const [customerSearch, setCustomerSearch] = useState('');
  const [customersPage, setCustomersPage] = useState(1);
  const [customersPageSize, setCustomersPageSize] = useState(10);

  // Cross-module click-to-filter keys for Finance & Supports
  const [financeInitialFilter, setFinanceInitialFilter] = useState<'all' | 'pending' | 'settled'>('all');
  const [financeFilterNonce, setFinanceFilterNonce] = useState(0);
  const [supportInitialFilter, setSupportInitialFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [supportFilterNonce, setSupportFilterNonce] = useState(0);

  // Drawers & Modals
  const [showWhatsAppLoadModal, setShowWhatsAppLoadModal] = useState(false);
  const [whatsAppModalCustomer, setWhatsAppModalCustomer] = useState<{ name: string; phone: string } | null>(
    null
  );
  const [editingLoadId, setEditingLoadId] = useState<string | null>(null);
  const [editingPartnerId, setEditingPartnerId] = useState<string | null>(null);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
  const [copiedAdminPinKey, setCopiedAdminPinKey] = useState<string | null>(null);
  const [activityNowMs, setActivityNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setActivityNowMs(Date.now()), 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleCopyAdminPin = async (key: string, pin: string, label: string) => {
    const ok = await copyPinSafely(pin);
    if (ok) {
      setCopiedAdminPinKey(key);
      showToast(`${label} (${pin}) copied!`, 'success');
      window.setTimeout(() => {
        setCopiedAdminPinKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } else {
      showToast(`Unable to copy ${label}.`, 'error');
    }
  };

  const syncFromStore = useCallback(() => {
    setUsers(
      dedupeById(logisticsStore.getUsers().map(normalizeAdminUserRow).filter((u) => Boolean(u.id)))
    );
    setVehicles(dedupeById(logisticsStore.getVehicles()));
    setLoads(dedupeById(logisticsStore.getLoads()));
    setBookings(dedupeById(logisticsStore.getBookings()));
    setTickets(dedupeById(logisticsStore.getTickets('admin')));
  }, []);

  const fetchOpsData = useCallback(async () => {
    setRefreshing(true);
    try {
      const [tripsRes, commRes, creatorsRes, settingsRes, staffRes] = await Promise.all([
        zuggiOpsClient.getAdminLiveTrips().catch(() => ({ success: false, trips: [] })),
        zuggiOpsClient.getAdminPendingCommissions().catch(() => ({ success: false, settlements: [] })),
        zuggiOpsClient.getAdminCreators().catch(() => ({
          success: false,
          creators: [],
          earnings: [],
          settings: null as any
        })),
        zuggiOpsClient.getAppSettings().catch(() => null),
        zuggiOpsClient.getAdminStaff().catch(() => ({
          success: false,
          staff: [] as User[],
          message: undefined as string | undefined
        }))
      ]);

      if (tripsRes.success) setLiveTrips(tripsRes.trips || []);
      if (commRes.success) setCommissions(commRes.settlements || []);
      if (creatorsRes.success) {
        setCreators(creatorsRes.creators || []);
        setCreatorEarnings(creatorsRes.earnings || []);
      }
      if (staffRes.success) {
        setStaffDirectory(staffRes.staff || []);
      } else if (
        staffRes.message &&
        (staffRes.message.toLowerCase().includes('suspended') ||
          staffRes.message.toLowerCase().includes('revoked'))
      ) {
        showToast(staffRes.message, 'error');
        void authService.logout();
      }
      const effectiveSettings = creatorsRes.settings || settingsRes;
      if (effectiveSettings) {
        setAppSettings(effectiveSettings);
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

  const handleRefreshAll = useCallback(async () => {
    await logisticsStore.forceLiveRefresh();
    await fetchOpsData();
    syncFromStore();
  }, [fetchOpsData, syncFromStore]);

  // Re-hydrate current staff permissions from authoritative server staff directory (then store)
  const liveCurrentUser = useMemo(() => {
    const fromStaffApi = staffDirectory.find((u) => u.id === currentUser.id);
    if (fromStaffApi) return normalizeSuperAdminIdentity({ ...currentUser, ...fromStaffApi });
    const found = users.find((u) => u.id === currentUser.id);
    if (found) {
      return normalizeSuperAdminIdentity({
        ...found,
        designation: found.designation || currentUser.designation,
        permissions: found.permissions || currentUser.permissions
      });
    }
    return normalizeSuperAdminIdentity(currentUser);
  }, [staffDirectory, users, currentUser]);

  const effectivePermissions = useMemo(
    () => resolveEffectivePermissions(liveCurrentUser),
    [liveCurrentUser]
  );

  const visibleNavItems = useMemo(
    () => ADMIN_NAV_ITEMS.filter((item) => effectivePermissions[item.key]?.view),
    [effectivePermissions]
  );

  useEffect(() => {
    if (visibleNavItems.length === 0) return;
    if (!effectivePermissions[activeModule]?.view) {
      setActiveModule(visibleNavItems[0].key);
    }
  }, [visibleNavItems, effectivePermissions, activeModule]);

  const canView = useCallback(
    (moduleKey: AdminModuleKey) => Boolean(effectivePermissions[moduleKey]?.view),
    [effectivePermissions]
  );
  const canEdit = useCallback(
    (moduleKey: AdminModuleKey) => Boolean(effectivePermissions[moduleKey]?.edit),
    [effectivePermissions]
  );

  // Derived entity indices
  const partners = useMemo(
    () => users.filter((u) => isPartnerLikeRole(u.role)),
    [users]
  );

  const customers = useMemo(
    () => users.filter((u) => isShipperLikeRole(u.role)),
    [users]
  );

  const adminStaffUsers = useMemo(
    () => users.filter((u) => u.role === 'admin' || String(u.role || '').toLowerCase() === 'super_admin'),
    [users]
  );

  const userById = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of users) map.set(u.id, u);
    return map;
  }, [users]);

  const bookingByLoadId = useMemo(() => {
    const map = new Map<string, Booking>();
    for (const b of bookings) {
      const existing = map.get(b.loadId);
      if (!existing || (existing.status === 'cancelled' && b.status !== 'cancelled')) {
        map.set(b.loadId, b);
      }
    }
    return map;
  }, [bookings]);

  const vehicleByOwnerId = useMemo(() => {
    const map = new Map<string, CommercialVehicle>();
    for (const v of vehicles) {
      if (!map.has(v.ownerId)) {
        map.set(v.ownerId, v);
      }
    }
    return map;
  }, [vehicles]);

  const vehicleById = useMemo(() => {
    const map = new Map<string, CommercialVehicle>();
    for (const v of vehicles) map.set(v.id, v);
    return map;
  }, [vehicles]);

  const effectiveCommissionPercent = Number(appSettings?.platform_commission?.percent ?? 5) || 5;

  const normalizedLoads = useMemo<NormalizedLoadRecord[]>(
    () => loads.map((l) => normalizeLoad(l, bookingByLoadId.get(l.id) || null, users, vehicles)),
    [loads, bookingByLoadId, users, vehicles]
  );

  const normalizedPartners = useMemo<NormalizedPartnerRecord[]>(
    () => partners.map((p) => normalizePartner(p, vehicles)),
    [partners, vehicles]
  );

  // Per-partner live commission due + trip count (excluding cancelled trips)
  const partnerMetricsMap = useMemo(() => {
    const map = new Map<string, { pendingCommission: number; tripCount: number }>();
    const ensure = (id: string) => {
      if (!map.has(id)) map.set(id, { pendingCommission: 0, tripCount: 0 });
      return map.get(id)!;
    };

    const loadById = new Map<string, LoadItem>();
    for (const l of loads) loadById.set(l.id, l);

    for (const b of bookings) {
      if (isLoadOrBookingCancelled(loadById.get(b.loadId), b)) continue;
      const partnerId = b.driverId || b.transporterId;
      if (!partnerId) continue;
      const entry = ensure(partnerId);
      entry.tripCount += 1;
      const settled =
        Boolean(b.partnerCommissionSettled) ||
        b.driverCommissionStatus === 'paid' ||
        b.paymentStatus === 'completed';
      if (!settled) {
        const comm =
          Number(b.partnerCommissionAmount ?? b.platformCommissionInr ?? b.driverCommissionDueInr ?? 0) ||
          Math.round((Number(b.totalAgreedAmountInr || 0) * effectiveCommissionPercent) / 100);
        entry.pendingCommission += comm;
      }
    }

    for (const p of normalizedPartners) {
      const entry = ensure(p.id);
      if (Number(p.pendingCommissionAmount || 0) > entry.pendingCommission) {
        entry.pendingCommission = Number(p.pendingCommissionAmount || 0);
      }
    }

    return map;
  }, [bookings, loads, normalizedPartners, effectiveCommissionPercent]);

  // Top 5 Live Operations KPI Metrics (strictly using normalized loads & partners)
  const kpiMetrics = useMemo(() => {
    let unassignedCount = 0;
    let overdueUnassignedCount = 0;
    let activeInTransitCount = 0;

    for (const nl of normalizedLoads) {
      if (nl.controlStatus === 'open') {
        unassignedCount += 1;
        if (isUnassignedOver30Mins(nl.createdAt, nl.controlStatus)) {
          overdueUnassignedCount += 1;
        }
      } else if (nl.controlStatus === 'in_transit' || nl.controlStatus === 'picked_up') {
        activeInTransitCount += 1;
      }
    }

    let pendingPartnerKycCount = 0;
    for (const np of normalizedPartners) {
      const anyDocPending =
        np.docStatuses.rc === 'pending' ||
        np.docStatuses.dl === 'pending' ||
        np.docStatuses.pan === 'pending' ||
        np.docStatuses.aadhaar === 'pending';
      if (np.kycStatus === 'PENDING' || (!np.isVerified && np.kycStatus !== 'REJECTED') || anyDocPending) {
        pendingPartnerKycCount += 1;
      }
    }

    const loadById = new Map<string, LoadItem>();
    for (const l of loads) loadById.set(l.id, l);

    let pendingCommissionTotal = 0;
    const seenBookingIds = new Set<string>();
    for (const b of bookings) {
      if (isLoadOrBookingCancelled(loadById.get(b.loadId), b)) continue;
      seenBookingIds.add(b.id);
      const settled =
        Boolean(b.partnerCommissionSettled) ||
        b.driverCommissionStatus === 'paid' ||
        b.paymentStatus === 'completed';
      if (!settled) {
        const comm =
          Number(b.partnerCommissionAmount ?? b.platformCommissionInr ?? b.driverCommissionDueInr ?? 0) ||
          Math.round((Number(b.totalAgreedAmountInr || 0) * effectiveCommissionPercent) / 100);
        pendingCommissionTotal += comm;
      }
    }
    for (const row of commissions) {
      const bid = row.bookingId;
      if (!bid || seenBookingIds.has(bid)) continue;
      pendingCommissionTotal += Number(row.commissionAmountInr || 0);
    }

    const openSupportCount = tickets.filter(
      (t) => t.status !== 'resolved' && t.status !== 'closed'
    ).length;

    return {
      unassignedCount,
      overdueUnassignedCount,
      activeInTransitCount,
      pendingPartnerKycCount,
      pendingCommissionTotal,
      openSupportCount
    };
  }, [normalizedLoads, normalizedPartners, loads, bookings, commissions, effectiveCommissionPercent, tickets]);

  // Newest open load for top "Share on WhatsApp" button
  const newestOpenLoad = useMemo(() => {
    return normalizedLoads.find((nl) => nl.controlStatus === 'open')?.raw || loads[0] || null;
  }, [normalizedLoads, loads]);

  // Filtered Module 1 rows (Zuggi Dashboard)
  const filteredLoads = useMemo(() => {
    const q = loadSearch.trim().toLowerCase();
    return normalizedLoads.filter((nl) => {
      if (loadStatusFilter !== 'all' && nl.controlStatus !== loadStatusFilter) return false;
      if (!q) return true;
      return (
        nl.id.toLowerCase().includes(q) ||
        nl.trackingCode.toLowerCase().includes(q) ||
        nl.shipperName.toLowerCase().includes(q) ||
        nl.shipperMobile.toLowerCase().includes(q) ||
        nl.pickupCity.toLowerCase().includes(q) ||
        nl.dropCity.toLowerCase().includes(q) ||
        nl.pickupAddress.toLowerCase().includes(q) ||
        nl.dropAddress.toLowerCase().includes(q) ||
        nl.goodsDescription.toLowerCase().includes(q) ||
        nl.partnerName.toLowerCase().includes(q) ||
        nl.partnerMobile.toLowerCase().includes(q) ||
        nl.vehicleNumber.toLowerCase().includes(q)
      );
    });
  }, [normalizedLoads, loadSearch, loadStatusFilter]);

  // Filtered Module 2 rows (Zuggi Partners)
  const filteredPartners = useMemo(() => {
    const q = partnerSearch.trim().toLowerCase();
    return normalizedPartners.filter((np) => {
      const metrics = partnerMetricsMap.get(np.id) || { pendingCommission: 0, tripCount: 0 };
      const statusInfo = resolvePartnerStatusLabel(np.raw, metrics.pendingCommission);

      if (partnerStatusFilter === 'pending') {
        const anyDocPending =
          np.docStatuses.rc === 'pending' ||
          np.docStatuses.dl === 'pending' ||
          np.docStatuses.pan === 'pending' ||
          np.docStatuses.aadhaar === 'pending';
        if (statusInfo.key !== 'pending' && !anyDocPending) return false;
      } else if (partnerStatusFilter === 'verified' && statusInfo.key !== 'verified') {
        return false;
      } else if (partnerStatusFilter === 'commission_hold' && statusInfo.key !== 'commission_hold') {
        return false;
      } else if (
        partnerStatusFilter === 'blocked_rejected' &&
        statusInfo.key !== 'blocked' &&
        statusInfo.key !== 'rejected'
      ) {
        return false;
      }

      if (!q) return true;
      return (
        np.partnerCode.toLowerCase().includes(q) ||
        np.id.toLowerCase().includes(q) ||
        np.name.toLowerCase().includes(q) ||
        np.mobile.toLowerCase().includes(q) ||
        np.vehicleNumber.toLowerCase().includes(q) ||
        np.vehicleCategory.toLowerCase().includes(q) ||
        np.dlNumber.toLowerCase().includes(q) ||
        np.panNumber.toLowerCase().includes(q) ||
        np.aadhaarNumber.toLowerCase().includes(q) ||
        np.bankAccount.toLowerCase().includes(q) ||
        np.ifsc.toLowerCase().includes(q) ||
        np.bankName.toLowerCase().includes(q) ||
        np.upiId.toLowerCase().includes(q)
      );
    });
  }, [normalizedPartners, partnerMetricsMap, partnerSearch, partnerStatusFilter]);

  // Filtered Module 3 rows (Zuggi Customers) with Total Loads, Active Loads & Total Freight Value
  const customerRows = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers
      .map((c) => {
        const phone10 = String(c.phone || '').replace(/\D/g, '').slice(-10);
        const cLoads = normalizedLoads.filter((nl) => {
          if (nl.shipperId === c.id) return true;
          const lPhone = String(nl.shipperMobile || '').replace(/\D/g, '').slice(-10);
          return Boolean(phone10 && lPhone === phone10);
        });
        let activeCount = 0;
        let closedCount = 0;
        let totalFreightInr = 0;
        for (const nl of cLoads) {
          if (!nl.isCancelled) {
            totalFreightInr += Number(nl.freightAmountInr || 0);
          }
          if (nl.controlStatus === 'delivered' || nl.controlStatus === 'cancelled') {
            closedCount += 1;
          } else {
            activeCount += 1;
          }
        }
        return {
          customer: c,
          totalLoads: cLoads.length,
          activeCount,
          closedCount,
          totalFreightInr
        };
      })
      .filter(({ customer: c }) => {
        if (!q) return true;
        const searchableEmail =
          c.email && !c.email.trim().toLowerCase().endsWith('@zuggi.in') ? c.email.toLowerCase() : '';
        return (
          (c.name || '').toLowerCase().includes(q) ||
          (c.phone || '').toLowerCase().includes(q) ||
          searchableEmail.includes(q) ||
          (c.gstin || '').toLowerCase().includes(q) ||
          (c.pan || '').toLowerCase().includes(q) ||
          (c.businessName || '').toLowerCase().includes(q)
        );
      });
  }, [customers, normalizedLoads, customerSearch]);

  // Reset pagination to page 1 whenever filters, search queries, or page sizes change
  useEffect(() => {
    setLoadsPage(1);
  }, [loadSearch, loadStatusFilter, loadsPageSize]);

  useEffect(() => {
    setPartnersPage(1);
  }, [partnerSearch, partnerStatusFilter, partnersPageSize]);

  useEffect(() => {
    setCustomersPage(1);
  }, [customerSearch, customersPageSize]);

  // Paginated slices for Loads, Partners, and Customers
  const safeLoadsPage = Math.min(
    loadsPage,
    Math.max(1, Math.ceil(filteredLoads.length / Math.max(1, loadsPageSize)))
  );
  const paginatedLoads = useMemo(() => {
    const start = (safeLoadsPage - 1) * loadsPageSize;
    return filteredLoads.slice(start, start + loadsPageSize);
  }, [filteredLoads, safeLoadsPage, loadsPageSize]);

  const safePartnersPage = Math.min(
    partnersPage,
    Math.max(1, Math.ceil(filteredPartners.length / Math.max(1, partnersPageSize)))
  );
  const paginatedPartners = useMemo(() => {
    const start = (safePartnersPage - 1) * partnersPageSize;
    return filteredPartners.slice(start, start + partnersPageSize);
  }, [filteredPartners, safePartnersPage, partnersPageSize]);

  const safeCustomersPage = Math.min(
    customersPage,
    Math.max(1, Math.ceil(customerRows.length / Math.max(1, customersPageSize)))
  );
  const paginatedCustomers = useMemo(() => {
    const start = (safeCustomersPage - 1) * customersPageSize;
    return customerRows.slice(start, start + customersPageSize);
  }, [customerRows, safeCustomersPage, customersPageSize]);

  // Active drawer objects (live-synced so updates reflect immediately)
  const editingLoad = useMemo(
    () => (editingLoadId ? loads.find((l) => l.id === editingLoadId) || null : null),
    [editingLoadId, loads]
  );
  const editingLoadBooking = useMemo(
    () => (editingLoad ? bookingByLoadId.get(editingLoad.id) || null : null),
    [editingLoad, bookingByLoadId]
  );
  const editingPartner = useMemo(
    () => (editingPartnerId ? partners.find((p) => p.id === editingPartnerId) || null : null),
    [editingPartnerId, partners]
  );
  const editingPartnerVehicle = useMemo(
    () => (editingPartner ? vehicleByOwnerId.get(editingPartner.id) || null : null),
    [editingPartner, vehicleByOwnerId]
  );
  const editingCustomer = useMemo(
    () => (editingCustomerId ? customers.find((c) => c.id === editingCustomerId) || null : null),
    [editingCustomerId, customers]
  );

  // Click-to-filter KPI handlers
  const handleKpiClick = (target: 'unassigned' | 'in_transit' | 'kyc' | 'commission' | 'tickets') => {
    if (target === 'unassigned') {
      if (!canView('dashboard')) {
        showToast('Your role does not have access to Zuggi Dashboard.', 'info');
        return;
      }
      setActiveModule('dashboard');
      setLoadStatusFilter('open');
      return;
    }
    if (target === 'in_transit') {
      if (!canView('dashboard')) {
        showToast('Your role does not have access to Zuggi Dashboard.', 'info');
        return;
      }
      setActiveModule('dashboard');
      setLoadStatusFilter('in_transit');
      return;
    }
    if (target === 'kyc') {
      if (!canView('partners')) {
        showToast('Your role does not have access to Zuggi Partners.', 'info');
        return;
      }
      setActiveModule('partners');
      setPartnerStatusFilter('pending');
      return;
    }
    if (target === 'commission') {
      if (!canView('finance')) {
        showToast('Your role does not have access to Zuggi Finance.', 'info');
        return;
      }
      setFinanceInitialFilter('pending');
      setFinanceFilterNonce((n) => n + 1);
      setActiveModule('finance');
      return;
    }
    if (target === 'tickets') {
      if (!canView('supports')) {
        showToast('Your role does not have access to Zuggi Supports.', 'info');
        return;
      }
      setSupportInitialFilter('open');
      setSupportFilterNonce((n) => n + 1);
      setActiveModule('supports');
    }
  };

  const activeNavMeta = ADMIN_NAV_ITEMS.find((i) => i.key === activeModule) || ADMIN_NAV_ITEMS[0];
  const staffDesignation = isSuperAdminUser(liveCurrentUser)
    ? 'Super Admin'
    : liveCurrentUser.designation || 'Operations Staff';

  const renderSidebarNav = () => (
    <div className="flex flex-col h-full bg-[#111318] text-slate-200 select-none">
      {/* Sidebar Header */}
      <div className="px-4 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#060309] border border-white/15 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
              <img
                src="/zuggi-logo.png"
                alt="Zuggi Admin Logo"
                className="w-full h-full object-contain p-0.5"
              />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-white tracking-tight truncate">Zuggi Admin</div>
              <div className="text-[11px] text-slate-400 truncate">Freight Control Tower</div>
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Items */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5" aria-label="Zuggi Admin modules">
        {visibleNavItems.map((item) => {
          const Icon = NAV_ICON_MAP[item.key];
          const isActive = activeModule === item.key;
          const moduleWritable = canEdit(item.key);
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setActiveModule(item.key);
                setMobileSidebarOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-left transition-colors ${
                isActive
                  ? 'bg-[#E83E83] text-white font-semibold'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[13px] truncate whitespace-nowrap">{item.label}</span>
              </span>
              {!moduleWritable && (
                <span
                  className={`text-[9px] uppercase tracking-wider px-1.5 py-0.5 rounded shrink-0 ${
                    isActive
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  View
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Staff Identity Footer */}
      <div className="px-4 py-3 border-t border-slate-800 bg-[#0C0E12]">
        <div className="text-xs font-semibold text-white truncate">
          {liveCurrentUser.name || 'Zuggi Admin'}
        </div>
        <div className="text-[11px] text-slate-400 truncate">{staffDesignation}</div>
        {liveCurrentUser.phone && (
          <div className="text-[10px] text-slate-300 font-mono truncate mt-0.5">
            {liveCurrentUser.phone}
          </div>
        )}
        {liveCurrentUser.email && (
          <div className="text-[10px] text-slate-500 font-mono truncate mt-0.5">
            {liveCurrentUser.email}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-4rem)] w-full bg-[#F8FAFC] text-slate-900 flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 border-r border-slate-800 sticky top-16 h-[calc(100vh-4rem)]">
        {renderSidebarNav()}
      </aside>

      {/* Mobile Left Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[260px] h-full shadow-2xl">{renderSidebarNav()}</div>
          <button
            type="button"
            aria-label="Close sidebar backdrop"
            onClick={() => setMobileSidebarOpen(false)}
            className="flex-1 bg-slate-900/60"
          />
        </div>
      )}

      {/* Main Operations Canvas */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Module Header Bar */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
                  {activeNavMeta.label}
                </h1>
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-700 whitespace-nowrap">
                  Logged in as: {liveCurrentUser.name || 'Zuggi Admin'} ({staffDesignation})
                </span>
              </div>
              <p className="text-xs text-slate-500 truncate">{activeNavMeta.subtitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canView('dashboard') && (
              <button
                type="button"
                disabled={!canEdit('dashboard')}
                onClick={() => {
                  setWhatsAppModalCustomer(null);
                  setShowWhatsAppLoadModal(true);
                }}
                title={
                  canEdit('dashboard')
                    ? 'Post a load received on WhatsApp on behalf of a customer'
                    : 'View-only role cannot post loads'
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#E83E83] hover:bg-[#d12f72] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Post Load (WhatsApp / Customer)
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void handleRefreshAll().then(() => showToast('Control Tower synced.', 'success'));
              }}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Sync
            </button>
          </div>
        </header>

        {/* Top Live Operations KPI Bar (Click-to-Filter) */}
        <section
          aria-label="Live Operations KPIs"
          className="px-4 sm:px-6 pt-4 pb-2 grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3"
        >
          <button
            type="button"
            onClick={() => handleKpiClick('unassigned')}
            className={`text-left bg-white border rounded-lg p-3.5 transition-colors hover:border-slate-300 ${
              activeModule === 'dashboard' && loadStatusFilter === 'open'
                ? 'border-[#E83E83] ring-1 ring-[#E83E83]/20'
                : 'border-slate-200'
            }`}
          >
            <div className="text-[11px] font-medium text-slate-500 truncate">Unassigned Loads</div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {kpiMetrics.unassignedCount}
              </span>
              {kpiMetrics.overdueUnassignedCount > 0 ? (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.5 rounded whitespace-nowrap">
                  <AlertTriangle className="w-3 h-3" />
                  &gt;30m: {kpiMetrics.overdueUnassignedCount}
                </span>
              ) : (
                <span className="text-[11px] text-emerald-700 font-medium whitespace-nowrap">
                  All fresh
                </span>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleKpiClick('in_transit')}
            className={`text-left bg-white border rounded-lg p-3.5 transition-colors hover:border-slate-300 ${
              activeModule === 'dashboard' && loadStatusFilter === 'in_transit'
                ? 'border-[#E83E83] ring-1 ring-[#E83E83]/20'
                : 'border-slate-200'
            }`}
          >
            <div className="text-[11px] font-medium text-slate-500 truncate">Active In-Transit</div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {kpiMetrics.activeInTransitCount}
              </span>
              <span className="text-[11px] text-slate-500 whitespace-nowrap">Live fleet</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleKpiClick('kyc')}
            className={`text-left bg-white border rounded-lg p-3.5 transition-colors hover:border-slate-300 ${
              activeModule === 'partners' && partnerStatusFilter === 'pending'
                ? 'border-[#E83E83] ring-1 ring-[#E83E83]/20'
                : 'border-slate-200'
            }`}
          >
            <div className="text-[11px] font-medium text-slate-500 truncate">Pending Partner KYC</div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {kpiMetrics.pendingPartnerKycCount}
              </span>
              <span
                className={`text-[11px] font-medium whitespace-nowrap ${
                  kpiMetrics.pendingPartnerKycCount > 0 ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {kpiMetrics.pendingPartnerKycCount > 0 ? 'Needs review' : 'Cleared'}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleKpiClick('commission')}
            className={`text-left bg-white border rounded-lg p-3.5 transition-colors hover:border-slate-300 ${
              activeModule === 'finance'
                ? 'border-[#E83E83] ring-1 ring-[#E83E83]/20'
                : 'border-slate-200'
            }`}
          >
            <div className="text-[11px] font-medium text-slate-500 truncate">
              Pending Zuggi Commission (₹)
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                ₹{Math.round(kpiMetrics.pendingCommissionTotal).toLocaleString('en-IN')}
              </span>
              <span className="text-[11px] text-slate-500 whitespace-nowrap">To collect</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleKpiClick('tickets')}
            className={`text-left bg-white border rounded-lg p-3.5 transition-colors hover:border-slate-300 col-span-2 md:col-span-1 ${
              activeModule === 'supports'
                ? 'border-[#E83E83] ring-1 ring-[#E83E83]/20'
                : 'border-slate-200'
            }`}
          >
            <div className="text-[11px] font-medium text-slate-500 truncate">Open Support Tickets</div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {kpiMetrics.openSupportCount}
              </span>
              <span
                className={`text-[11px] font-medium whitespace-nowrap ${
                  kpiMetrics.openSupportCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {kpiMetrics.openSupportCount > 0 ? 'Action needed' : 'All resolved'}
              </span>
            </div>
          </button>
        </section>

        {/* Active Module Workspace */}
        <div className="flex-1 px-4 sm:px-6 py-4 space-y-4">
          {/* ================================================================ */}
          {/* MODULE 1 — ZUGGI DASHBOARD (Live Loads & Dispatch Control)       */}
          {/* ================================================================ */}
          {activeModule === 'dashboard' && canView('dashboard') && (
            <div className="space-y-4">
              {/* Action & Filter Toolbar */}
              <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="relative flex-1 min-w-[220px] max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={loadSearch}
                      onChange={(e) => setLoadSearch(e.target.value)}
                      placeholder="Search Load ID, Shipper, City, Material, Partner..."
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {newestOpenLoad && (
                      <a
                        href={buildTransporterWhatsAppShareUrl(newestOpenLoad)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-semibold whitespace-nowrap transition-colors"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5" />
                        Share on WhatsApp
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowRadarMap((prev) => !prev)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        showRadarMap
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <Radar className="w-3.5 h-3.5" />
                      {showRadarMap ? 'Hide Fleet Radar' : 'All Fleet Radar'}
                    </button>
                  </div>
                </div>

                {/* Status Filter Bar */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                  {(
                    [
                      { key: 'all', label: 'All Loads' },
                      { key: 'open', label: 'Open (Unassigned)' },
                      { key: 'assigned', label: 'Assigned' },
                      { key: 'picked_up', label: 'Picked Up' },
                      { key: 'in_transit', label: 'In Transit' },
                      { key: 'delivered', label: 'Delivered' },
                      { key: 'cancelled', label: 'Cancelled' }
                    ] as Array<{ key: 'all' | ControlTowerLoadStatus; label: string }>
                  ).map((tab) => {
                    const active = loadStatusFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setLoadStatusFilter(tab.key)}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                          active
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                  <span className="ml-auto text-xs text-slate-500 font-mono tabular-nums">
                    {filteredLoads.length} / {loads.length} loads
                  </span>
                </div>
              </div>

              {/* Optional Collapsible Fleet Radar Map */}
              {showRadarMap && (
                <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                  <AdminFleetRadarMap
                    vehicles={vehicles}
                    loads={loads}
                    bookings={bookings}
                    liveTrips={liveTrips}
                    isActive={showRadarMap}
                    onUnblockVehicle={(vid) => {
                      const veh = vehicles.find((v) => v.id === vid);
                      if (veh) setEditingPartnerId(veh.ownerId);
                    }}
                    onRequestBlockVehicle={(veh) => setEditingPartnerId(veh.ownerId)}
                    onRequestBlockLoad={(load) => setEditingLoadId(load.id)}
                    onOpenLiveTrack={(booking) => setEditingLoadId(booking.loadId)}
                    onInspectLoad={(load) => setEditingLoadId(load.id)}
                    onInspectDriver={(driverId) => setEditingPartnerId(driverId)}
                  />
                </div>
              )}

              {/* Live Dispatch Spreadsheet-Grade Table */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1040px] table-fixed text-left border-collapse">
                    <colgroup>
                      <col className="w-[13%]" />
                      <col className="w-[12%]" />
                      <col className="w-[17%]" />
                      <col className="w-[13%]" />
                      <col className="w-[13%]" />
                      <col className="w-[10%]" />
                      <col className="w-[8%]" />
                      <col className="w-[14%]" />
                    </colgroup>
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        <th className="py-3 px-3 whitespace-nowrap">Tracking ID &amp; Date</th>
                        <th className="py-3 px-3 whitespace-nowrap">Shipper</th>
                        <th className="py-3 px-3 whitespace-nowrap">Route &amp; Distance</th>
                        <th className="py-3 px-3 whitespace-nowrap">Vehicle &amp; Freight (₹)</th>
                        <th className="py-3 px-3 whitespace-nowrap">Assigned Partner</th>
                        <th className="py-3 px-3 whitespace-nowrap">Handover PINs</th>
                        <th className="py-3 px-3 whitespace-nowrap">Status</th>
                        <th className="py-3 px-3 whitespace-nowrap text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {paginatedLoads.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-10 text-center text-slate-500">
                            No loads match the current search or status filter.
                          </td>
                        </tr>
                      ) : (
                        paginatedLoads.map((nl) => {
                          const load = nl.raw;
                          const overdue = isUnassignedOver30Mins(nl.createdAt, nl.controlStatus);
                          const pickupPinKey = `p:${nl.id}`;
                          const deliveryPinKey = `d:${nl.id}`;
                          const singleLoadMapHref = `/admin/map/${encodeURIComponent(nl.id)}`;

                          return (
                            <tr
                              key={nl.id}
                              className={`hover:bg-slate-50/80 transition-colors ${
                                overdue ? 'bg-rose-50/40' : nl.isCancelled ? 'bg-slate-50/60' : ''
                              }`}
                            >
                              {/* Tracking ID & Date */}
                              <td className="py-3 px-3 align-top">
                                <div className="flex items-center gap-1 flex-wrap">
                                  <span
                                    className="font-mono font-bold text-[#0B1120] bg-orange-50 border border-orange-200 px-1.5 py-0.5 rounded text-[11px] truncate max-w-full"
                                    title={nl.trackingCode}
                                  >
                                    {nl.trackingCode}
                                  </span>
                                  {load.postedByAdmin && (
                                    <span className="text-[10px] font-semibold px-1 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                                      WA
                                    </span>
                                  )}
                                </div>
                                <div className="font-mono text-[11px] text-slate-500 tabular-nums mt-1 truncate">
                                  {formatIstDateTime(nl.createdAt)}
                                </div>
                                {overdue && (
                                  <div className="text-[10px] font-bold text-rose-700 mt-0.5">
                                    Alert: Open &gt; 30m
                                  </div>
                                )}
                              </td>

                              {/* Shipper Name & Mobile */}
                              <td className="py-3 px-3 align-top">
                                <div
                                  className="font-semibold text-slate-900 truncate"
                                  title={nl.shipperName}
                                >
                                  {nl.shipperName}
                                </div>
                                <div className="text-[11px] font-mono text-slate-600 truncate mt-0.5">
                                  {nl.shipperMobile || '—'}
                                </div>
                              </td>

                              {/* Pickup -> Drop Route & Distance */}
                              <td className="py-3 px-3 align-top">
                                <div
                                  className="font-semibold text-slate-900 truncate"
                                  title={`${nl.pickupCity} → ${nl.dropCity}`}
                                >
                                  {nl.pickupCity} → {nl.dropCity}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5 truncate">
                                  {nl.distanceKm > 0
                                    ? `${Math.round(nl.distanceKm).toLocaleString('en-IN')} km`
                                    : '—'}{' '}
                                  · ETA {nl.etaText}
                                </div>
                                <div
                                  className="text-[10px] text-slate-500 truncate mt-0.5"
                                  title={nl.goodsDescription}
                                >
                                  {nl.goodsDescription}
                                </div>
                              </td>

                              {/* Vehicle & Freight (₹) — Left-aligned directly adjacent to Route & Distance */}
                              <td className="py-3 px-3 align-top">
                                <div className="font-mono font-bold text-slate-900 tabular-nums">
                                  {nl.freightAmountInr > 0
                                    ? `₹${Math.round(nl.freightAmountInr).toLocaleString('en-IN')}`
                                    : '—'}
                                </div>
                                <div
                                  className="text-[11px] text-slate-600 mt-0.5 truncate"
                                  title={`${nl.vehicleType || nl.requiredVehicleCategory}${nl.weightTons > 0 ? ` · ${nl.weightTons}T` : ''}`}
                                >
                                  {nl.vehicleType || nl.requiredVehicleCategory}
                                  {nl.weightTons > 0 ? ` · ${nl.weightTons}T` : ''}
                                </div>
                              </td>

                              {/* Assigned Partner & Truck */}
                              <td className="py-3 px-3 align-top">
                                {nl.isAssigned ? (
                                  <div>
                                    <div
                                      className="font-semibold text-slate-900 truncate"
                                      title={nl.partnerName || 'Assigned Partner'}
                                    >
                                      {nl.partnerName || 'Assigned Partner'}
                                    </div>
                                    {nl.partnerMobile && (
                                      <div className="text-[11px] font-mono text-slate-600 truncate">
                                        {nl.partnerMobile}
                                      </div>
                                    )}
                                    {nl.vehicleNumber && (
                                      <div className="text-[11px] font-mono font-semibold text-slate-700 truncate">
                                        {nl.vehicleNumber}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">Unassigned</span>
                                )}
                              </td>

                              {/* Handover PINs (Pickup / Delivery) */}
                              <td className="py-3 px-3 align-top">
                                {nl.isCancelled ? (
                                  <span className="text-[11px] font-medium text-rose-700">
                                    PINs Disabled
                                  </span>
                                ) : (
                                  <div className="flex flex-col gap-1 max-w-[96px]">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyAdminPin(pickupPinKey, nl.pickupOtp, 'Pickup PIN')
                                      }
                                      title={`Click to copy 4-digit Pickup PIN (${nl.pickupOtp})`}
                                      className="inline-flex items-center justify-between gap-1 px-1.5 py-0.5 rounded border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-900 font-mono text-[11px] font-bold transition-colors cursor-pointer"
                                    >
                                      <span className="inline-flex items-center gap-0.5">
                                        <KeyRound className="w-2.5 h-2.5 text-sky-600 shrink-0" />
                                        <span>P:{nl.pickupOtp}</span>
                                      </span>
                                      {copiedAdminPinKey === pickupPinKey ? (
                                        <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                                      ) : (
                                        <Copy className="w-2.5 h-2.5 text-sky-500 shrink-0" />
                                      )}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyAdminPin(
                                          deliveryPinKey,
                                          nl.deliveryOtp,
                                          'Delivery PIN'
                                        )
                                      }
                                      title={`Click to copy 4-digit Delivery PIN (${nl.deliveryOtp})`}
                                      className="inline-flex items-center justify-between gap-1 px-1.5 py-0.5 rounded border border-orange-200 bg-orange-50 hover:bg-orange-100 text-orange-900 font-mono text-[11px] font-bold transition-colors cursor-pointer"
                                    >
                                      <span className="inline-flex items-center gap-0.5">
                                        <KeyRound className="w-2.5 h-2.5 text-orange-600 shrink-0" />
                                        <span>D:{nl.deliveryOtp}</span>
                                      </span>
                                      {copiedAdminPinKey === deliveryPinKey ? (
                                        <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                                      ) : (
                                        <Copy className="w-2.5 h-2.5 text-orange-500 shrink-0" />
                                      )}
                                    </button>
                                  </div>
                                )}
                              </td>

                              {/* Live Status Badge */}
                              <td className="py-3 px-3 align-top">
                                <LoadStatusBadge status={nl.controlStatus} />
                                {nl.podUrl && (
                                  <div className="text-[10px] font-semibold text-emerald-700 mt-1 truncate">
                                    e-POD Attached
                                  </div>
                                )}
                              </td>

                              {/* 1-Click Row Actions: Live Map (New Tab), Manage, WhatsApp Track */}
                              <td className="py-3 px-3 align-top text-right">
                                <div className="inline-flex flex-wrap items-center justify-end gap-1">
                                  <a
                                    href={singleLoadMapHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`Open full-screen live map for ${nl.trackingCode} in a new tab`}
                                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-slate-900 hover:bg-[#E83E83] text-white text-[11px] font-semibold transition-colors whitespace-nowrap"
                                  >
                                    <MapPin className="w-3 h-3 shrink-0" />
                                    <span>Live Map</span>
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => setEditingLoadId(nl.id)}
                                    className="inline-flex items-center gap-1 px-2 py-1.5 rounded-md border border-slate-300 bg-white hover:border-[#E83E83] hover:text-[#E83E83] text-slate-800 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <Edit3 className="w-3 h-3 shrink-0" />
                                    <span>{canEdit('dashboard') ? 'Manage' : 'Inspect'}</span>
                                  </button>
                                  <a
                                    href={buildShipperTrackingWhatsAppUrl(load)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title={`Send ${nl.trackingCode} live tracking link to shipper on WhatsApp`}
                                    aria-label={`Send ${nl.trackingCode} live tracking link on WhatsApp`}
                                    className="inline-flex items-center justify-center p-1.5 rounded-md border border-emerald-300 bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
                                  >
                                    <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                                  </a>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <AdminTablePagination
                  totalItems={filteredLoads.length}
                  currentPage={safeLoadsPage}
                  pageSize={loadsPageSize}
                  onPageChange={setLoadsPage}
                  onPageSizeChange={setLoadsPageSize}
                  itemLabel="loads"
                />
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* MODULE 2 — ZUGGI PARTNERS (Fleet, KYC & Commission)              */}
          {/* ================================================================ */}
          {activeModule === 'partners' && canView('partners') && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-lg p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="relative flex-1 min-w-[220px] max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={partnerSearch}
                      onChange={(e) => setPartnerSearch(e.target.value)}
                      placeholder="Search Partner ID, Name, Mobile, Vehicle No, DL, PAN, Aadhaar..."
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <span className="text-xs text-slate-500 font-mono tabular-nums">
                    {filteredPartners.length} / {partners.length} partners
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                  {(
                    [
                      { key: 'all', label: 'All Partners' },
                      { key: 'pending', label: 'Pending KYC' },
                      { key: 'verified', label: 'Verified' },
                      { key: 'commission_hold', label: 'Commission Hold' },
                      { key: 'blocked_rejected', label: 'Blocked / Rejected' }
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setPartnerStatusFilter(tab.key)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                        partnerStatusFilter === tab.key
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        <th className="py-2.5 px-3 whitespace-nowrap">Partner ID</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Partner Name</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Mobile No</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Vehicle No</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Vehicle Details</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Partner DL</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Partner PAN</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Partner Account</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Partner Aadhaar</th>
                        <th className="py-2.5 px-3 whitespace-nowrap text-right">
                          Pending for Zuggi Commission (₹)
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap text-right">Trip Count</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Last Login</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Last Seen</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                        <th className="py-2.5 px-3 whitespace-nowrap text-right">Edit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {paginatedPartners.length === 0 ? (
                        <tr>
                          <td colSpan={15} className="py-10 text-center text-slate-500">
                            No partners match the current filter.
                          </td>
                        </tr>
                      ) : (
                        paginatedPartners.map((np) => {
                          const partner = np.raw;
                          const metrics = partnerMetricsMap.get(np.id) || {
                            pendingCommission: 0,
                            tripCount: 0
                          };
                          const statusInfo = resolvePartnerStatusLabel(
                            partner,
                            metrics.pendingCommission
                          );

                          return (
                            <tr key={np.id} className="hover:bg-slate-50/80 transition-colors">
                              <td className="py-2.5 px-3 align-top font-mono font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                                {np.partnerCode}
                                <div className="text-[10px] font-normal text-slate-500 mt-0.5">
                                  {np.uploadedDocCount}/6 docs
                                </div>
                              </td>
                              <td className="py-2.5 px-3 align-top">
                                <div className="font-semibold text-slate-900 whitespace-nowrap">
                                  {np.name}
                                </div>
                                <div className="text-[11px] text-slate-500 capitalize">
                                  {np.role.replace('_', ' ')} · {np.city}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 align-top font-mono text-slate-700 whitespace-nowrap">
                                {np.mobile || '—'}
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                <div className="font-mono font-semibold text-slate-900">
                                  {np.vehicleNumber || '—'}
                                </div>
                                <div className="mt-1 flex items-center gap-1">
                                  <span className="text-[10px] text-slate-500">RC:</span>
                                  <KycMiniBadge status={np.docStatuses.rc} />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                {np.vehicle || np.vehicleCategory ? (
                                  <div>
                                    <div className="text-slate-800 font-medium">
                                      {np.vehicleCategory || 'Commercial Truck'}
                                    </div>
                                    <div className="text-[11px] text-slate-500">
                                      {np.vehicleCapacityTons > 0 ? `${np.vehicleCapacityTons}T · ` : ''}
                                      {np.vehicleBodyType}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-slate-400">No vehicle linked</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                <div className="font-mono text-[11px] text-slate-700">
                                  {np.dlNumber || (np.dlDoc ? 'Uploaded' : '—')}
                                </div>
                                {np.dlExpiry && (
                                  <div className="text-[10px] font-mono text-slate-500">
                                    Exp: {np.dlExpiry}
                                  </div>
                                )}
                                <div className="mt-1">
                                  <KycMiniBadge status={np.docStatuses.dl} />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                <div className="font-mono text-[11px] text-slate-700">
                                  {np.panNumber || (np.panDoc ? 'Uploaded' : '—')}
                                </div>
                                <div className="mt-1">
                                  <KycMiniBadge status={np.docStatuses.pan} />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                {np.bankAccount || np.upiId ? (
                                  <div className="space-y-0.5">
                                    {np.bankName && (
                                      <div className="text-[11px] font-semibold text-slate-900">
                                        {np.bankName}
                                      </div>
                                    )}
                                    <div className="font-mono text-[11px] text-slate-800 tabular-nums">
                                      {np.bankAccount || np.upiId}
                                    </div>
                                    {np.ifsc && (
                                      <div className="text-[10px] font-mono text-slate-500">
                                        IFSC: {np.ifsc}
                                      </div>
                                    )}
                                    {np.bankAccount && np.upiId && (
                                      <div className="text-[10px] font-mono text-slate-500">
                                        UPI: {np.upiId}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-slate-400">Not added</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                <div className="font-mono text-[11px] text-slate-700">
                                  {np.aadhaarNumber || (np.aadhaarDoc ? 'Uploaded' : '—')}
                                </div>
                                <div className="mt-1">
                                  <KycMiniBadge status={np.docStatuses.aadhaar} />
                                </div>
                              </td>
                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap font-mono tabular-nums">
                                <span
                                  className={
                                    metrics.pendingCommission > 0
                                      ? 'font-bold text-rose-700'
                                      : 'text-slate-600'
                                  }
                                >
                                  ₹{Math.round(metrics.pendingCommission).toLocaleString('en-IN')}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap font-mono font-semibold text-slate-800 tabular-nums">
                                {metrics.tripCount}
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                <LastLoginCell timestamp={np.lastLoginAt || partner.lastLoginAt || partner.last_login_at} />
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                <LastSeenBadge
                                  timestamp={np.lastSeenAt || partner.lastSeenAt || partner.last_seen_at}
                                  nowMs={activityNowMs}
                                />
                              </td>
                              <td className="py-2.5 px-3 align-top whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${statusInfo.className}`}
                                >
                                  {statusInfo.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setEditingPartnerId(np.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:border-[#E83E83] hover:text-[#E83E83] text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  {canEdit('partners') ? 'Inspect KYC' : 'View'}
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
                <AdminTablePagination
                  totalItems={filteredPartners.length}
                  currentPage={safePartnersPage}
                  pageSize={partnersPageSize}
                  onPageChange={setPartnersPage}
                  onPageSizeChange={setPartnersPageSize}
                  itemLabel="partners"
                />
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* MODULE 3 — ZUGGI CUSTOMERS (Shippers & POD Vault)                */}
          {/* ================================================================ */}
          {activeModule === 'customers' && canView('customers') && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="relative flex-1 min-w-[220px] max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search Customer Name, Phone, Email, GSTIN, PAN..."
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#E83E83]"
                  />
                </div>
                <span className="text-xs text-slate-500 font-mono tabular-nums">
                  {customerRows.length} / {customers.length} customers
                </span>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                        <th className="py-2.5 px-3 whitespace-nowrap">Shipper / Company</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Mobile</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Tax IDs (GSTIN / PAN)</th>
                        <th className="py-2.5 px-3 whitespace-nowrap text-right">Total Loads</th>
                        <th className="py-2.5 px-3 whitespace-nowrap text-right">Active Loads</th>
                        <th className="py-2.5 px-3 whitespace-nowrap text-right">Total Freight Value (₹)</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Last Login</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Last Seen</th>
                        <th className="py-2.5 px-3 whitespace-nowrap text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {paginatedCustomers.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-10 text-center text-slate-500">
                            No shippers match your search.
                          </td>
                        </tr>
                      ) : (
                        paginatedCustomers.map(({ customer, totalLoads, activeCount, totalFreightInr }) => (
                          <tr key={customer.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="py-2.5 px-3 align-top">
                              <div className="font-semibold text-slate-900 whitespace-nowrap">
                                {customer.name || 'Unnamed Shipper'}
                              </div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[240px]">
                                {(() => {
                                  const rawEmail = String(customer.email || '').trim();
                                  const displayEmail =
                                    rawEmail && !rawEmail.toLowerCase().endsWith('@zuggi.in') ? rawEmail : '';
                                  const parts = [customer.businessName, displayEmail].filter(Boolean);
                                  return parts.length > 0 ? parts.join(' · ') : 'No email provided';
                                })()}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 align-top font-mono text-slate-800 whitespace-nowrap">
                              {customer.phone || '—'}
                            </td>
                            <td className="py-2.5 px-3 align-top font-mono text-[11px] text-slate-600 whitespace-nowrap">
                              <div>GST: {customer.gstin || '—'}</div>
                              {customer.pan && <div className="text-[10px] text-slate-500">PAN: {customer.pan}</div>}
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono font-semibold text-slate-900 tabular-nums">
                              {totalLoads}
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono tabular-nums">
                              <span
                                className={
                                  activeCount > 0 ? 'font-bold text-[#E83E83]' : 'text-slate-500'
                                }
                              >
                                {activeCount}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 align-top text-right font-mono font-bold text-slate-900 tabular-nums whitespace-nowrap">
                              ₹{Math.round(totalFreightInr).toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 px-3 align-top whitespace-nowrap">
                              <LastLoginCell timestamp={customer.lastLoginAt || customer.last_login_at} />
                            </td>
                            <td className="py-2.5 px-3 align-top whitespace-nowrap">
                              <LastSeenBadge
                                timestamp={customer.lastSeenAt || customer.last_seen_at}
                                nowMs={activityNowMs}
                              />
                            </td>
                            <td className="py-2.5 px-3 align-top text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {canEdit('dashboard') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setWhatsAppModalCustomer({
                                        name: customer.name || '',
                                        phone: customer.phone || ''
                                      });
                                      setShowWhatsAppLoadModal(true);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#E83E83] hover:bg-[#d12f72] text-white text-[11px] font-bold transition-colors cursor-pointer"
                                    title={`Post a new load pre-filled for ${customer.name || customer.phone}`}
                                  >
                                    <Plus className="w-3 h-3" />
                                    <span>Post Load</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setEditingCustomerId(customer.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 bg-white hover:border-[#E83E83] hover:text-[#E83E83] text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  {canEdit('customers') ? 'Manage' : 'View'}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <AdminTablePagination
                  totalItems={customerRows.length}
                  currentPage={safeCustomersPage}
                  pageSize={customersPageSize}
                  onPageChange={setCustomersPage}
                  onPageSizeChange={setCustomersPageSize}
                  itemLabel="customers"
                />
              </div>
            </div>
          )}

          {/* ================================================================ */}
          {/* MODULE 4 — ZUGGI FINANCE (Commission Ledger & Settlements)       */}
          {/* ================================================================ */}
          {activeModule === 'finance' && canView('finance') && (
            <AdminFinanceModule
              key={`finance-${financeFilterNonce}`}
              bookings={bookings}
              loads={loads}
              users={users}
              commissions={commissions}
              appSettings={appSettings}
              canEdit={canEdit('finance')}
              initialFilter={financeInitialFilter}
              onRefresh={handleRefreshAll}
              onViewInvoice={onViewInvoice}
            />
          )}

          {/* ================================================================ */}
          {/* MODULE 5 — ZUGGI INFLUENCER (Referrals & Field Agents)           */}
          {/* ================================================================ */}
          {activeModule === 'influencer' && canView('influencer') && (
            <AdminInfluencerModule
              creators={creators}
              earnings={creatorEarnings}
              loads={loads}
              bookings={bookings}
              appSettings={appSettings}
              canEdit={canEdit('influencer')}
              onRefresh={handleRefreshAll}
            />
          )}

          {/* ================================================================ */}
          {/* MODULE 6 — ZUGGI SUPPORTS (Issue Resolution)                     */}
          {/* ================================================================ */}
          {activeModule === 'supports' && canView('supports') && (
            <AdminSupportsModule
              key={`supports-${supportFilterNonce}`}
              tickets={tickets}
              staffUsers={adminStaffUsers}
              currentUser={liveCurrentUser}
              canEdit={canEdit('supports')}
              initialStatusFilter={supportInitialFilter}
              onRefresh={handleRefreshAll}
            />
          )}

          {/* ================================================================ */}
          {/* MODULE 7 — ZUGGI REPORTS (CSV Exports & Analytics)               */}
          {/* ================================================================ */}
          {activeModule === 'reports' && canView('reports') && (
            <AdminReportsModule
              loads={loads}
              bookings={bookings}
              partners={partners}
              customers={customers}
              vehicles={vehicles}
              canEdit={canEdit('reports')}
            />
          )}

          {/* ================================================================ */}
          {/* MODULE 8 — STAFF & ROLES (Super Admin Access Manager)            */}
          {/* ================================================================ */}
          {activeModule === 'staff_roles' && canView('staff_roles') && (
            <AdminStaffRolesModule
              users={users}
              staffDirectory={staffDirectory}
              currentUser={liveCurrentUser}
              canEdit={canEdit('staff_roles')}
              onRefresh={handleRefreshAll}
            />
          )}
          {/* Official Registered Commercial Entity Footer */}
          <footer className="pt-4 border-t border-slate-200 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
            <span>{ZUGGI_BUSINESS_INFO.registeredEntityLine}</span>
            <span className="font-mono">Control Tower Operations Console</span>
          </footer>
        </div>
      </div>

      {/* ==================================================================== */}
      {/* SLIDE-OVER DRAWERS & WHATSAPP LOAD MODAL                             */}
      {/* ==================================================================== */}
      <AdminWhatsAppLoadModal
        isOpen={showWhatsAppLoadModal}
        existingUsers={users}
        initialCustomer={whatsAppModalCustomer}
        onClose={() => {
          setShowWhatsAppLoadModal(false);
          setWhatsAppModalCustomer(null);
        }}
        onLoadCreated={() => {
          void handleRefreshAll();
        }}
      />

      <AdminLoadControlDrawer
        load={editingLoad}
        booking={editingLoadBooking}
        partners={partners}
        vehicles={vehicles}
        canEdit={canEdit('dashboard')}
        onClose={() => setEditingLoadId(null)}
        onSaved={() => {
          void handleRefreshAll();
        }}
      />

      <AdminPartnerKycDrawer
        partner={editingPartner}
        vehicle={editingPartnerVehicle}
        canEdit={canEdit('partners')}
        onClose={() => setEditingPartnerId(null)}
        onSaved={() => {
          void handleRefreshAll();
        }}
      />

      <AdminCustomerPodDrawer
        customer={editingCustomer}
        loads={loads}
        bookings={bookings}
        canEdit={canEdit('customers')}
        onClose={() => setEditingCustomerId(null)}
        onSaved={() => {
          void handleRefreshAll();
        }}
        onPostLoadForCustomer={(cust) => {
          setEditingCustomerId(null);
          setWhatsAppModalCustomer(cust);
          setShowWhatsAppLoadModal(true);
        }}
        onViewInvoice={onViewInvoice}
      />
    </div>
  );
};
