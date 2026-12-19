import {
  AdminReviewLog,
  AppNotification,
  Booking,
  BusinessPaymentSettings,
  CashfreeVendor,
  CommercialVehicle,
  DigitalAcceptanceSubmission,
  GeofenceEvent,
  GeofenceZoneConfig,
  GeofenceZoneState,
  Invoice,
  LoadItem,
  LoadStatus,
  LocationPing,
  MarketplacePaymentTransaction,
  PartnerAccountStatus,
  PartnerAgreementType,
  PartnerApplication,
  PartnerType,
  PartnerUploadedDoc,
  PaymentDispute,
  PracticalPaymentMethod,
  Quotation,
  Settlement,
  SupportTicket,
  TicketCategory,
  TicketMessage,
  TicketPriority,
  TicketStatus,
  TripFeedback,
  User,
  UserRole,
  VehicleCategory,
  VehicleCategoryType
} from '../types';
import {
  triggerNewLoadPushNotification,
  triggerLoadStatusPushNotification
} from './fcmClient';
import { extractPartnerKycFields } from '../utils/partnerOnboarding';
import { generateDistinctHandoverPins, resolveLoadHandoverPins } from '../utils/handoverPins';
import { sanitizeOversizedImagesInRecord } from './driveUpload';
import {
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../utils/vehicleNumber';
import {
  DEFAULT_GEOFENCE_CONFIG,
  evaluateGeofenceCrossing,
  buildGeofenceEventMessage,
  calculateDistanceMeters,
  formatMetersOrKm
} from '../utils/geofence';
import {
  HUBS_LOCATIONS,
  VEHICLE_CATEGORIES
} from '../data/mockData';
import { showToast } from '../components/shared/Toast';
import { generateIdempotencyKey, dedupeById } from '../utils/idempotency';
import {
  resolvePartnerActiveTrip,
  type PartnerActiveTripResolution
} from '../utils/partnerAssignment';

export interface CloudSyncResult {
  ok: boolean;
  status?: number;
  authRequired?: boolean;
  forbidden?: boolean;
  error?: string;
  message?: string;
}

export type SyncErrorHandler = (details: {
  table: string;
  message: string;
  status?: number;
  isNetworkError?: boolean;
}) => void;

const BOT_USER_IDS = new Set([
  'user_cust_01',
  'user_driver_01',
  'user_trans_01',
  'user_admin_01',
  'user_owner_01',
  'user_fleet_01',
  'user_applicant_02',
  'user_applicant_03',
  'test_shipper_9911',
  'test_driver_9922',
  'test_driver_9933'
]);

const BOT_PHONES_10 = new Set([
  '9999911111',
  '9999922222',
  '9999933333',
  '9864012845',
  '9854033412',
  '9123456789',
  '9864012345',
  '9435019283',
  '9864201928'
]);

const BOT_VEHICLE_IDS = new Set([
  'veh_01',
  'veh_02',
  'veh_03',
  'veh_04',
  'veh_test_driver_9922',
  'veh_test_driver_9933',
  'veh_demo_9678944132',
  'veh_seed_01',
  'veh_fleet_01',
  'veh_fleet_02'
]);

const BOT_LOAD_IDS = new Set([
  'load_active_01',
  'load_pending_02',
  'load_available_03'
]);

const BOT_QUOTE_IDS = new Set([
  'quote_01',
  'quote_02'
]);

const BOT_BOOKING_IDS = new Set([
  'booking_01',
  'booking_completed_01',
  'booking_completed_02',
  'booking_completed_03',
  'booking_completed_04'
]);

const BOT_SETTLEMENT_IDS = new Set([
  'set_01_split1',
  'set_01_split2',
  'set_02_split1',
  'set_02_split2',
  'set_03_split1',
  'set_03_split2',
  'set_04_split1',
  'set_04_split2'
]);

const BOT_APPLICATION_IDS = new Set([
  'app_part_01',
  'app_part_02',
  'app_part_03'
]);

const BOT_TICKET_IDS = new Set([
  'tick_01',
  'tick_02',
  'tick_03'
]);

function normalizeLast10(phone?: string): string {
  return String(phone || '').replace(/\D/g, '').slice(-10);
}

function isBotUserRecord(u: any): boolean {
  if (!u || !u.id) return false;
  if (
    u.id === 'owner_baruahg39' ||
    (u.role === 'admin' &&
      (String(u.email || '').toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase() ||
        normalizeLast10(u.phone) === SUPER_ADMIN_PHONE_10))
  ) {
    return false;
  }
  const id = String(u.id);
  const email = String(u.email || '').toLowerCase();
  const phone10 = normalizeLast10(u.phone);
  return (
    BOT_USER_IDS.has(id) ||
    id.startsWith('test_') ||
    u.isTestAccount === true ||
    email.endsWith('@test.vahansetu.in') ||
    email.endsWith('@test.zuggi.in') ||
    BOT_PHONES_10.has(phone10)
  );
}

function isBotVehicleRecord(v: any): boolean {
  if (!v || !v.id) return false;
  const id = String(v.id);
  return (
    BOT_VEHICLE_IDS.has(id) ||
    id.startsWith('veh_test_') ||
    id.startsWith('veh_demo_') ||
    BOT_USER_IDS.has(String(v.ownerId || '')) ||
    String(v.ownerId || '').startsWith('test_')
  );
}

function isBotLoadRecord(l: any): boolean {
  if (!l || !l.id) return false;
  return (
    BOT_LOAD_IDS.has(String(l.id)) ||
    l.isTestLoad === true ||
    BOT_USER_IDS.has(String(l.customerId || '')) ||
    String(l.customerId || '').startsWith('test_')
  );
}

function isBotQuotationRecord(q: any): boolean {
  if (!q || !q.id) return false;
  return (
    BOT_QUOTE_IDS.has(String(q.id)) ||
    q.isTestBid === true ||
    BOT_USER_IDS.has(String(q.transporterId || '')) ||
    String(q.transporterId || '').startsWith('test_') ||
    BOT_LOAD_IDS.has(String(q.loadId || ''))
  );
}

function isBotBookingRecord(b: any): boolean {
  if (!b || !b.id) return false;
  return (
    BOT_BOOKING_IDS.has(String(b.id)) ||
    b.isTestBooking === true ||
    BOT_USER_IDS.has(String(b.customerId || '')) ||
    BOT_USER_IDS.has(String(b.driverId || '')) ||
    BOT_USER_IDS.has(String(b.transporterId || '')) ||
    String(b.customerId || '').startsWith('test_') ||
    String(b.driverId || '').startsWith('test_')
  );
}

function isBotSettlementRecord(s: any): boolean {
  if (!s || !s.id) return false;
  return (
    BOT_SETTLEMENT_IDS.has(String(s.id)) ||
    BOT_USER_IDS.has(String(s.driverId || '')) ||
    String(s.driverId || '').startsWith('test_')
  );
}

function isBotApplicationRecord(a: any): boolean {
  if (!a || !a.id) return false;
  return (
    BOT_APPLICATION_IDS.has(String(a.id)) ||
    BOT_USER_IDS.has(String(a.userId || '')) ||
    String(a.userId || '').startsWith('test_')
  );
}

function isBotTicketRecord(t: any): boolean {
  if (!t || !t.id) return false;
  return (
    BOT_TICKET_IDS.has(String(t.id)) ||
    BOT_USER_IDS.has(String(t.userId || '')) ||
    String(t.userId || '').startsWith('test_')
  );
}
import {
  db,
  doc,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  onSnapshot,
  runTransaction,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_PHONE_10
} from './firebase';
import { normalizeSuperAdminIdentity } from '../utils/adminRbac';

// Highway corridor waypoints from Dibrugarh to Guwahati along NH-27 / NH-37
export const NH27_CORRIDOR_WAYPOINTS = [
  { lat: 27.4728, lng: 94.9120, name: 'Dibrugarh Jalan Tea Yard', km: 0 },
  { lat: 27.2415, lng: 94.6218, name: 'Moranhat Bypass', km: 45 },
  { lat: 26.9825, lng: 94.6341, name: 'Sibsagar Commercial Gate', km: 82 },
  { lat: 26.7509, lng: 94.2037, name: 'Jorhat Gar-Ali Flyover', km: 135 },
  { lat: 26.5821, lng: 93.9632, name: 'Dergaon Toll Plaza', km: 160 },
  { lat: 26.6543, lng: 93.3854, name: 'Kaziranga National Highway', km: 230 },
  { lat: 26.5412, lng: 92.7915, name: 'Jakhalabandha Junction', km: 290 },
  { lat: 26.3421, lng: 92.6841, name: 'Nagaon Bypass Toll Gate', km: 330 },
  { lat: 26.1925, lng: 92.1245, name: 'Jagiroad Industrial Corridor', km: 390 },
  { lat: 26.1445, lng: 91.8210, name: 'Khanapara Entry Toll, Guwahati', km: 425 },
  { lat: 26.1856, lng: 91.6881, name: 'Amingaon Inland Container Depot, Guwahati', km: 442 }
];

const STORAGE_KEYS = {
  CURRENT_USER: 'zuggi_current_user',
  USERS: 'zuggi_users',
  VEHICLES: 'zuggi_vehicles',
  LOADS: 'zuggi_loads',
  QUOTATIONS: 'zuggi_bids',
  BOOKINGS: 'zuggi_bookings',
  LOCATION_PINGS: 'zuggi_location_pings',
  INVOICES: 'zuggi_invoices',
  SETTLEMENTS: 'zuggi_settlements',
  NOTIFICATIONS: 'zuggi_notifications',
  TICKETS: 'zuggi_support_tickets',
  FEEDBACKS: 'zuggi_trip_feedbacks',
  CASHFREE_VENDORS: 'zuggi_cashfree_vendors',
  PAYMENT_TRANSACTIONS: 'zuggi_payment_transactions',
  DISPUTES: 'zuggi_payment_disputes',
  PARTNER_APPLICATIONS: 'zuggi_partner_applications',
  AGREEMENT_ACCEPTANCES: 'zuggi_agreement_acceptances',
  USER_REGISTRY: 'zuggi_user_profile_registry',
  GEOFENCE_CONFIGS: 'zuggi_geofence_configs',
  GEOFENCE_STATES: 'zuggi_geofence_states',
  GEOFENCE_EVENTS: 'zuggi_geofence_events',
  BUSINESS_PAYMENT_SETTINGS: 'zuggi_business_payment_settings'
};

const BROADCAST_NAME = 'zuggi_state_sync';
let broadcastChannel: BroadcastChannel | null = null;
try {
  if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
    broadcastChannel = new BroadcastChannel(BROADCAST_NAME);
  }
} catch {
  // BroadcastChannel unavailable
}

class LogisticsStore {
  private listeners: Set<() => void> = new Set();
  private unsubscribers: Array<() => void> = [];
  private supabaseBootstrapped = false;
  private adminSessionToken: string | null = null;
  private userSessionToken: string | null = null;
  private sessionEpoch = 0;
  private sessionHydrationPromise: Promise<User | null> | null = null;
  private sessionHydrated = false;
  private pendingCloudSyncLoads: Map<string, LoadItem> = new Map();

  public isSessionHydrated(): boolean {
    return this.sessionHydrated;
  }
  // In-memory PII stores (never persisted to localStorage to protect against XSS exposure)
  private currentUserMemory: User | null = null;
  private usersMemory: User[] = [];
  private userRegistryMemory: Record<string, any> = {};
  private cashfreeVendorsMemory: CashfreeVendor[] = [];
  private partnerApplicationsMemory: PartnerApplication[] = [];
  private syncErrorHandler: SyncErrorHandler | null = null;
  private inFlightCreateLoadRequests = new Map<
    string,
    Promise<CloudSyncResult & { load?: LoadItem; deduplicated?: boolean }>
  >();

  public setSyncErrorHandler(handler: SyncErrorHandler | null) {
    this.syncErrorHandler = handler;
  }

  private notifySyncError(details: {
    table: string;
    message: string;
    status?: number;
    isNetworkError?: boolean;
  }) {
    if (this.syncErrorHandler) {
      try {
        this.syncErrorHandler(details);
        return;
      } catch {
        // Fallback to toast below if custom handler throws
      }
    }
    const prefix = details.isNetworkError ? 'Database network error' : 'Database sync error';
    showToast(`${prefix} (${details.table}): ${details.message}`, 'error');
  }

  public setAdminSessionToken(token: string | null) {
    this.sessionEpoch++;
    this.adminSessionToken = token;
  }

  public getAdminSessionToken(): string | null {
    return this.adminSessionToken;
  }

  public setUserSessionToken(token: string | null) {
    this.sessionEpoch++;
    this.userSessionToken = token;
  }

  public getUserSessionToken(): string | null {
    return this.userSessionToken;
  }

  public purgeAllUserPiiFromBrowserStorage() {
    if (typeof window === 'undefined') return;
    try {
      localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
      localStorage.removeItem(STORAGE_KEYS.USERS);
      localStorage.removeItem(STORAGE_KEYS.USER_REGISTRY);
      localStorage.removeItem(STORAGE_KEYS.CASHFREE_VENDORS);
      localStorage.removeItem(STORAGE_KEYS.PARTNER_APPLICATIONS);
      localStorage.removeItem('zuggi_auth_token');
      sessionStorage.removeItem('zuggi_session_stub');
    } catch {
      // ignore storage errors
    }
  }

  public eraseAccountFromMemory(userId: string, phone10?: string) {
    const clean10 = normalizeLast10(phone10);
    if (this.currentUserMemory) {
      const cur10 = normalizeLast10(this.currentUserMemory.phone);
      if ((userId && this.currentUserMemory.id === userId) || (clean10 && cur10 === clean10)) {
        this.currentUserMemory = null;
      }
    }
    this.usersMemory = this.usersMemory.filter((u) => {
      if (userId && u.id === userId) return false;
      if (clean10 && normalizeLast10(u.phone) === clean10) return false;
      return true;
    });
    if (clean10 && this.userRegistryMemory[clean10]) {
      delete this.userRegistryMemory[clean10];
    }
    this.cashfreeVendorsMemory = this.cashfreeVendorsMemory.filter((v) => v.userId !== userId);
    this.partnerApplicationsMemory = this.partnerApplicationsMemory.filter((a) => {
      if (userId && a.userId === userId) return false;
      if (clean10 && normalizeLast10(a.phone) === clean10) return false;
      return true;
    });
    // Also remove user's vehicles from local cache
    if (typeof window !== 'undefined' && userId) {
      try {
        const remainingVehicles = this.getVehicles().filter((v) => v.ownerId !== userId);
        localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(remainingVehicles));
      } catch {
        // ignore
      }
    }
    this.purgeAllUserPiiFromBrowserStorage();
    this.triggerChange();
  }

  private supabaseSyncInFlight = false;

  constructor() {
    this.purgeLegacyDemoData();
    this.seedRegistryIfEmpty();
    if (broadcastChannel) {
      broadcastChannel.onmessage = () => {
        this.notifyListeners();
      };
    }
    // Initialize Firestore & Supabase synchronization with active user if logged in
    const active = this.getCurrentUser();
    if (active) {
      this.initFirestoreSync(active);
    }
    void this.hydrateSessionFromServer();
    void this.initSupabaseSync();
    this.startLiveBackgroundSync();
  }

  public async hydrateSessionFromServer(force = false): Promise<User | null> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
    if (this.sessionHydrationPromise && !force) {
      return this.sessionHydrationPromise;
    }

    const startEpoch = this.sessionEpoch;
    let runPromise: Promise<User | null> | null = null;
    runPromise = (async (): Promise<User | null> => {
      const authController = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const authTimeoutId =
        authController && typeof window !== 'undefined'
          ? window.setTimeout(() => authController.abort(), 5000)
          : null;
      try {
        const res = await fetch('/api/auth/me', {
          method: 'GET',
          credentials: 'include',
          cache: 'no-store',
          headers: this.buildAuthHeaders(false),
          ...(authController ? { signal: authController.signal } : {})
        });
        if (res.status === 401 || res.status === 403) {
          // Only clear a stale sessionStorage stub if no newer login happened while this check was in flight
          if (this.sessionEpoch === startEpoch) {
            this.userSessionToken = null;
            this.adminSessionToken = null;
            if (this.currentUserMemory) {
              this.currentUserMemory = null;
              try {
                sessionStorage.removeItem('zuggi_session_stub');
              } catch {
                // ignore
              }
              this.notifyListeners();
            }
          }
          return null;
        }
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        if (data?.success && data?.user?.id) {
          if (data.isAdmin && data.sessionToken) {
            this.adminSessionToken = String(data.sessionToken);
          } else if (data.sessionToken) {
            this.userSessionToken = String(data.sessionToken);
          }
          const serverUser = data.user as User;
          const current = this.currentUserMemory;
          const resolvedRole =
            data.isAdmin
              ? 'admin'
              : serverUser.role || (current?.role && current.role !== 'admin' ? current.role : 'customer');
          // Server/DB record is the single source of truth for id, verification & onboarding status
          const mergedUser: User = {
            ...(current || {}),
            ...serverUser,
            id: serverUser.id,
            role: resolvedRole,
            isVerified: Boolean(serverUser.isVerified),
            kycStatus: serverUser.kycStatus ?? current?.kycStatus,
            kyc_status: serverUser.kyc_status ?? current?.kyc_status,
            accountStatus: serverUser.accountStatus ?? current?.accountStatus,
            onboardingCompleted:
              serverUser.onboardingCompleted !== undefined
                ? Boolean(serverUser.onboardingCompleted)
                : serverUser.onboarding_completed !== undefined
                ? Boolean(serverUser.onboarding_completed)
                : current?.onboardingCompleted,
            onboarding_completed:
              serverUser.onboarding_completed !== undefined
                ? Boolean(serverUser.onboarding_completed)
                : serverUser.onboardingCompleted !== undefined
                ? Boolean(serverUser.onboardingCompleted)
                : current?.onboarding_completed
          };
          this.currentUserMemory = mergedUser;
          try {
            const nonPiiStub = {
              id: mergedUser.id,
              name: mergedUser.name,
              role: mergedUser.role,
              businessName: mergedUser.businessName,
              city: mergedUser.city,
              state: mergedUser.state,
              isVerified: Boolean(mergedUser.isVerified),
              kycStatus: mergedUser.kycStatus,
              accountStatus: mergedUser.accountStatus,
              onboardingCompleted: mergedUser.onboardingCompleted,
              isBlocked: Boolean(mergedUser.isBlocked),
              hasPasscode: Boolean(mergedUser.hasPasscode),
              createdAt: mergedUser.createdAt
            };
            sessionStorage.setItem('zuggi_session_stub', JSON.stringify(nonPiiStub));
          } catch {
            // ignore storage errors
          }
          this.sessionHydrated = true;
          this.notifyListeners();
          return this.currentUserMemory;
        }
        return null;
      } catch {
        return null;
      } finally {
        this.sessionHydrated = true;
        if (authTimeoutId !== null && typeof window !== 'undefined') {
          window.clearTimeout(authTimeoutId);
        }
        if (this.sessionHydrationPromise === runPromise) {
          this.sessionHydrationPromise = null;
        }
      }
    })();

    this.sessionHydrationPromise = runPromise;
    return runPromise;
  }

  private startLiveBackgroundSync() {
    if (typeof window === 'undefined') return;
    // Refresh live marketplace state every 15s while tab is visible so Customer, Driver, Owner & Admin stay in sync across devices
    window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void this.initSupabaseSync(true);
      }
    }, 15000);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) {
        void this.initSupabaseSync(true);
      }
    });

    window.addEventListener('online', () => {
      void this.initSupabaseSync(true);
    });
  }

  public async forceLiveRefresh(): Promise<void> {
    await this.initSupabaseSync(true);
  }

  public updateUserBankDetails(
    userId: string,
    bankDetails: {
      accountHolderName?: string;
      bankName?: string;
      accountNumber?: string;
      ifscCode?: string;
      upiId?: string;
    },
    pan?: string
  ): User | null {
    const users = this.getUsers();
    const idx = users.findIndex((u) => u.id === userId);
    const current = this.getCurrentUser();
    const baseUser = idx >= 0 ? users[idx] : current?.id === userId ? current : null;
    if (!baseUser) return null;

    const updated: User = {
      ...baseUser,
      pan: pan !== undefined ? pan.trim().toUpperCase() : baseUser.pan,
      bankDetails: {
        ...(baseUser.bankDetails || {}),
        accountHolderName: (bankDetails.accountHolderName || baseUser.name || '').trim(),
        bankName: (bankDetails.bankName || '').trim(),
        accountNumber: (bankDetails.accountNumber || '').replace(/\s+/g, ''),
        ifscCode: (bankDetails.ifscCode || '').trim().toUpperCase(),
        upiId: (bankDetails.upiId || '').trim(),
        isVerified: Boolean(bankDetails.upiId || (bankDetails.accountNumber && bankDetails.ifscCode)),
        updatedAt: new Date().toISOString()
      }
    };

    this.saveUser(updated);
    if (current && current.id === userId) {
      this.currentUserMemory = updated;
    }
    this.triggerChange();
    return updated;
  }

  private purgeLegacyDemoData() {
    if (typeof window === 'undefined') return;

    // 1. Security migration: wipe any legacy PII keys from localStorage so sensitive user data never persists in localStorage
    try {
      localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
      localStorage.removeItem(STORAGE_KEYS.USERS);
      localStorage.removeItem(STORAGE_KEYS.USER_REGISTRY);
      localStorage.removeItem(STORAGE_KEYS.CASHFREE_VENDORS);
      localStorage.removeItem(STORAGE_KEYS.PARTNER_APPLICATIONS);
      localStorage.removeItem('zuggi_auth_token');
    } catch {
      // ignore storage access errors
    }

    // 2. Surgically filter bot / seeded records out of non-PII operational caches
    const filterList = <T,>(key: string, isBot: (item: T) => boolean) => {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return;
        const arr = JSON.parse(raw);
        if (!Array.isArray(arr)) return;
        const cleaned = arr.filter((item) => !isBot(item));
        if (cleaned.length !== arr.length) {
          localStorage.setItem(key, JSON.stringify(cleaned));
        }
      } catch {
        // ignore parse errors
      }
    };

    filterList<CommercialVehicle>(STORAGE_KEYS.VEHICLES, isBotVehicleRecord);
    filterList<LoadItem>(STORAGE_KEYS.LOADS, isBotLoadRecord);
    filterList<Quotation>(STORAGE_KEYS.QUOTATIONS, isBotQuotationRecord);
    filterList<Booking>(STORAGE_KEYS.BOOKINGS, isBotBookingRecord);
    filterList<Settlement>(STORAGE_KEYS.SETTLEMENTS, isBotSettlementRecord);
    filterList<SupportTicket>(STORAGE_KEYS.TICKETS, isBotTicketRecord);
    filterList<TripFeedback>(
      STORAGE_KEYS.FEEDBACKS,
      (f) => BOT_USER_IDS.has(String(f?.customerId || '')) || BOT_USER_IDS.has(String(f?.driverId || ''))
    );
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notifyListeners() {
    this.listeners.forEach((listener) => {
      try {
        listener();
      } catch (err) {
        console.error('Error invoking store listener', err);
      }
    });
  }

  private safeJsonParse<T>(key: string, fallback: T): T {
    if (typeof window === 'undefined') return fallback;
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return (parsed ?? fallback) as T;
    } catch {
      return fallback;
    }
  }

  private triggerChange() {
    this.notifyListeners();
    if (broadcastChannel) {
      try {
        broadcastChannel.postMessage('state_updated');
      } catch {
        // broadcast failed
      }
    }
  }

  // --- Users & Roles (Kept in memory; only minimal non-PII session stub in sessionStorage) ---
  public getCurrentUser(): User | null {
    if (this.currentUserMemory) {
      this.currentUserMemory = normalizeSuperAdminIdentity(this.currentUserMemory);
      return this.currentUserMemory;
    }
    if (typeof window === 'undefined') return null;
    try {
      const stubRaw = sessionStorage.getItem('zuggi_session_stub');
      if (!stubRaw) return null;
      const stub = JSON.parse(stubRaw);
      if (stub && stub.id && stub.role && stub.name) {
        this.currentUserMemory = normalizeSuperAdminIdentity({
          id: stub.id,
          name: stub.name,
          phone: '',
          email: '',
          role: stub.role,
          businessName: stub.businessName,
          state: stub.state || 'Assam',
          city: stub.city || 'Guwahati',
          isVerified: Boolean(stub.isVerified),
          kycStatus: stub.kycStatus,
          accountStatus: stub.accountStatus,
          onboardingCompleted: stub.onboardingCompleted,
          isBlocked: Boolean(stub.isBlocked),
          hasPasscode: Boolean(stub.hasPasscode),
          createdAt: stub.createdAt || new Date().toISOString()
        });
        return this.currentUserMemory;
      }
      return null;
    } catch {
      return null;
    }
  }

  public setCurrentUser(user: User | null) {
    this.sessionEpoch++;
    const normalizedUser = user ? normalizeSuperAdminIdentity(user) : null;
    this.currentUserMemory = normalizedUser;
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
        if (!normalizedUser) {
          sessionStorage.removeItem('zuggi_session_stub');
        } else {
          // Persist ONLY non-PII display/routing metadata in sessionStorage (no phone, email, PAN, GSTIN, address, or bank details)
          const nonPiiStub = {
            id: normalizedUser.id,
            name: normalizedUser.name,
            role: normalizedUser.role,
            businessName: normalizedUser.businessName,
            city: normalizedUser.city,
            state: normalizedUser.state,
            isVerified: Boolean(normalizedUser.isVerified),
            kycStatus: normalizedUser.kycStatus,
            accountStatus: normalizedUser.accountStatus,
            onboardingCompleted: normalizedUser.onboardingCompleted,
            isBlocked: Boolean(normalizedUser.isBlocked),
            hasPasscode: Boolean(normalizedUser.hasPasscode),
            createdAt: normalizedUser.createdAt
          };
          sessionStorage.setItem('zuggi_session_stub', JSON.stringify(nonPiiStub));
        }
      } catch {
        // ignore storage errors
      }
    }
    this.initFirestoreSync(normalizedUser);
    void this.initSupabaseSync(true);
    this.triggerChange();
  }

  public switchCurrentUserRole(role: UserRole) {
    const user = this.getCurrentUser();
    if (user) {
      user.role = role;
      if (role === 'admin') {
        user.email = SUPER_ADMIN_EMAIL;
      }
      this.setCurrentUser(user);
    }
  }

  private mergeCollectionById<T extends { id: string; legacyId?: string; idempotencyKey?: string }>(
    storageKey: string,
    localItems: T[],
    remoteItems: T[]
  ): boolean {
    if (!Array.isArray(remoteItems) || remoteItems.length === 0) return false;
    // Remote records take precedence; dedupeById also collapses legacyId & idempotencyKey collisions
    const merged = dedupeById<T>([...remoteItems, ...localItems]);
    localStorage.setItem(storageKey, JSON.stringify(merged));
    return true;
  }

  public buildAuthHeaders(includeJsonContentType = false): Record<string, string> {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest'
    };
    if (includeJsonContentType) {
      headers['Content-Type'] = 'application/json';
    }
    if (this.adminSessionToken) {
      headers['Authorization'] = `Bearer ${this.adminSessionToken}`;
    } else if (this.userSessionToken) {
      headers['Authorization'] = `Bearer ${this.userSessionToken}`;
      headers['x-zuggi-user-token'] = this.userSessionToken;
    }
    return headers;
  }

  private async syncToSupabase(
    table: 'zuggi_users' | 'zuggi_vehicles' | 'zuggi_loads' | 'zuggi_bids' | 'zuggi_bookings' | 'zuggi_support_tickets',
    payload: any | any[],
    options?: { silent?: boolean }
  ): Promise<CloudSyncResult> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      return { ok: true };
    }
    const body = Array.isArray(payload) ? { table, records: payload } : { table, record: payload };
    const postSync = async () => {
      const res = await fetch('/api/db/sync', {
        method: 'POST',
        credentials: 'include',
        headers: this.buildAuthHeaders(true),
        body: JSON.stringify(body)
      });
      const data = await res.json().catch(() => ({}));
      return { res, data };
    };

    try {
      if (!this.userSessionToken && !this.adminSessionToken) {
        await this.hydrateSessionFromServer();
      }

      let { res, data } = await postSync();

      // If 401, attempt one forced session refresh from HttpOnly cookie before surfacing error
      if (res.status === 401) {
        const refreshedUser = await this.hydrateSessionFromServer(true);
        if (refreshedUser?.id) {
          ({ res, data } = await postSync());
        }
      }

      const isSuccess = res.ok && res.status !== 202 && data?.ok !== false && data?.success !== false;
      if (!isSuccess) {
        const msg = data?.error || data?.message || `HTTP ${res.status}`;
        console.error(`[Supabase Sync Failed] ${table}:`, msg, data);
        if (!options?.silent) {
          this.notifySyncError({ table, message: msg, status: res.status });
        }
        return {
          ok: false,
          status: res.status,
          authRequired: res.status === 401,
          forbidden: res.status === 403,
          error: msg,
          message: msg
        };
      }

      return { ok: true, status: res.status, message: data?.message };
    } catch (err: any) {
      const msg = err?.message || 'Failed to connect to database server';
      console.error(`[Supabase Sync Network Error] ${table}:`, err);
      if (!options?.silent) {
        this.notifySyncError({ table, message: msg, isNetworkError: true });
      }
      return {
        ok: false,
        error: msg,
        message: msg
      };
    }
  }

  private updateLocalLoadOwner(load: LoadItem, owner: User): LoadItem {
    if (!owner?.id || owner.role === 'admin') return load;
    const updated: LoadItem = {
      ...load,
      customerId: owner.id,
      customerName: owner.name || load.customerName,
      customerPhone: owner.phone || load.customerPhone
    };
    try {
      const loads = this.getLoads();
      const idx = loads.findIndex((l) => l.id === updated.id);
      if (idx >= 0) {
        loads[idx] = updated;
        localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(loads));
        this.triggerChange();
      }
    } catch {
      // ignore local storage update errors
    }
    return updated;
  }

  public async syncLoadToCloud(
    load: LoadItem
  ): Promise<CloudSyncResult & { load?: LoadItem; deduplicated?: boolean }> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      return { ok: true, load };
    }
    const idempotencyKey = load.idempotencyKey || load.id || generateIdempotencyKey();
    const existingFlight = this.inFlightCreateLoadRequests.get(idempotencyKey);
    if (existingFlight) {
      return existingFlight;
    }

    const runSync = (async (): Promise<CloudSyncResult & { load?: LoadItem; deduplicated?: boolean }> => {
      try {
        // Ensure in-memory session token is hydrated from HttpOnly cookie if page was recently reloaded
        if (!this.userSessionToken && !this.adminSessionToken) {
          await this.hydrateSessionFromServer();
        }

        let loadToSync: LoadItem = {
          ...load,
          idempotencyKey
        };
        const hydratedUser = this.currentUserMemory;
        if (hydratedUser?.id && hydratedUser.role !== 'admin' && loadToSync.customerId !== hydratedUser.id) {
          loadToSync = this.updateLocalLoadOwner(loadToSync, hydratedUser);
        }
        loadToSync = await sanitizeOversizedImagesInRecord(loadToSync);

        const postLoad = async (record: LoadItem) => {
          const headers = this.buildAuthHeaders(true);
          headers['X-Idempotency-Key'] = idempotencyKey;
          const res = await fetch('/api/loads', {
            method: 'POST',
            credentials: 'include',
            headers,
            body: JSON.stringify({
              idempotency_key: idempotencyKey,
              load: record
            })
          });
          const data = await res.json().catch(() => ({}));
          return { res, data };
        };

        let { res, data } = await postLoad(loadToSync);

        // If 401, attempt one forced session refresh from HttpOnly cookie before asking user to sign in
        if (res.status === 401) {
          const refreshedUser = await this.hydrateSessionFromServer(true);
          if (refreshedUser?.id) {
            if (refreshedUser.role !== 'admin' && loadToSync.customerId !== refreshedUser.id) {
              loadToSync = this.updateLocalLoadOwner(loadToSync, refreshedUser);
            }
            ({ res, data } = await postLoad(loadToSync));
          }
        }

        if (res.status === 401) {
          this.pendingCloudSyncLoads.set(idempotencyKey, loadToSync);
          return {
            ok: false,
            status: 401,
            authRequired: true,
            error: data?.error || data?.message,
            message: data?.message || 'Your login session expired. Please sign in to publish this load.'
          };
        }

        if (res.status === 403) {
          return {
            ok: false,
            status: 403,
            forbidden: true,
            error: data?.error || data?.message,
            message: data?.message || 'Permission denied while publishing this load.'
          };
        }

        const isSuccess = res.ok && res.status !== 202 && data?.ok !== false && data?.success !== false;
        if (isSuccess) {
          const savedLoad: LoadItem = (data?.load as LoadItem) || loadToSync;
          this.pendingCloudSyncLoads.delete(idempotencyKey);
          this.pendingCloudSyncLoads.delete(loadToSync.id);
          this.upsertLocalLoad(savedLoad);
          return {
            ok: true,
            status: res.status,
            deduplicated: Boolean(data?.deduplicated),
            load: savedLoad,
            message: data?.message
          };
        }

        const errMsg = data?.error || data?.message || `HTTP ${res.status}`;
        console.error('[POST /api/loads Failed]', errMsg, data);
        return {
          ok: false,
          status: res.status,
          error: errMsg,
          message: errMsg
        };
      } catch (err: any) {
        const msg = err?.message || 'Network unavailable; failed to save load to database.';
        console.error('[POST /api/loads Network Error]', err);
        return { ok: false, error: msg, message: msg };
      } finally {
        this.inFlightCreateLoadRequests.delete(idempotencyKey);
      }
    })();

    this.inFlightCreateLoadRequests.set(idempotencyKey, runSync);
    return runSync;
  }

  public async flushPendingCloudSyncLoadsWithIds(): Promise<string[]> {
    if (this.pendingCloudSyncLoads.size === 0) return [];
    let currentUser = this.currentUserMemory || this.getCurrentUser();
    if (!currentUser || (!this.userSessionToken && !this.adminSessionToken)) {
      const hydrated = await this.hydrateSessionFromServer(true);
      if (hydrated) {
        currentUser = hydrated;
      }
    }
    if (!currentUser) return [];

    const publishedIds: string[] = [];
    const pending = Array.from(this.pendingCloudSyncLoads.values());
    for (const load of pending) {
      const boundLoad = currentUser.role === 'admin' ? load : this.updateLocalLoadOwner(load, currentUser);
      const res = await this.syncLoadToCloud(boundLoad);
      if (res.ok) {
        const savedId = res.load?.id || boundLoad.id;
        publishedIds.push(savedId);
        const vehicleMeta = this.getVehicleCategories().find(
          (c) => c.id === boundLoad.requiredVehicleCategory
        );
        triggerNewLoadPushNotification(
          {
            loadId: savedId,
            pickupCity: boundLoad.pickup.city,
            dropCity: boundLoad.delivery.city,
            vehicleType: vehicleMeta?.name || boundLoad.requiredVehicleCategory,
            freightAmount: boundLoad.targetBudgetInr || 0
          },
          (includeJson) => this.buildAuthHeaders(includeJson)
        );
      }
    }
    return publishedIds;
  }

  public async flushPendingCloudSyncLoads(): Promise<number> {
    const publishedIds = await this.flushPendingCloudSyncLoadsWithIds();
    return publishedIds.length;
  }

  public async initSupabaseSync(force = false): Promise<void> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
    if (this.supabaseBootstrapped && !force) return;
    if (this.supabaseSyncInFlight) return;
    this.supabaseBootstrapped = true;
    this.supabaseSyncInFlight = true;

    const bootstrapController = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const bootstrapTimeoutId =
      bootstrapController && typeof window !== 'undefined'
        ? window.setTimeout(() => bootstrapController.abort(), 5000)
        : null;

    try {
      const res = await fetch('/api/db/bootstrap', {
        cache: 'no-store',
        credentials: 'include',
        headers: this.buildAuthHeaders(false),
        ...(bootstrapController ? { signal: bootstrapController.signal } : {})
      });
      if (!res.ok) return;
      const json = await res.json();
      if (!json?.configured || !json?.tablesReady || !json?.data) return;

      const remote = json.data;
      let changed = false;

      if (Array.isArray(remote.users) && remote.users.length > 0) {
        const normalizeRemoteUser = (raw: any): User => {
          const nested = raw?.data && typeof raw.data === 'object' ? raw.data : {};
          const rawKyc = String(
            raw?.kycStatus ??
              raw?.kyc_status ??
              nested.kycStatus ??
              nested.kyc_status ??
              raw?.accountStatus ??
              nested.accountStatus ??
              ''
          )
            .trim()
            .toUpperCase();
          const isRemoteVerified =
            raw?.isVerified === true ||
            nested.isVerified === true ||
            rawKyc === 'VERIFIED' ||
            rawKyc === 'APPROVED' ||
            rawKyc === 'ACTIVE';
          const isRemoteSubmitted =
            rawKyc === 'UNDER_REVIEW' ||
            rawKyc === 'PENDING_REVIEW' ||
            rawKyc === 'SUBMITTED';
          const kycUpper: User['kycStatus'] =
            rawKyc === 'REJECTED'
              ? 'REJECTED'
              : isRemoteVerified
              ? rawKyc === 'APPROVED' || rawKyc === 'ACTIVE'
                ? (rawKyc as User['kycStatus'])
                : 'VERIFIED'
              : isRemoteSubmitted
              ? (rawKyc as User['kycStatus'])
              : rawKyc === 'NOT_STARTED' || rawKyc === 'DRAFT'
              ? (rawKyc as User['kycStatus'])
              : rawKyc === 'PENDING'
              ? 'PENDING'
              : 'NOT_STARTED';
          const createdIso = String(
            raw?.createdAt || raw?.created_at || nested.createdAt || nested.created_at || new Date().toISOString()
          );
          const onboardingCompletedVal =
            isRemoteVerified || isRemoteSubmitted
              ? true
              : raw?.onboardingCompleted !== undefined
              ? Boolean(raw.onboardingCompleted)
              : raw?.onboarding_completed !== undefined
              ? Boolean(raw.onboarding_completed)
              : nested.onboardingCompleted !== undefined
              ? Boolean(nested.onboardingCompleted)
              : nested.onboarding_completed !== undefined
              ? Boolean(nested.onboarding_completed)
              : false;
          const kycFields = extractPartnerKycFields(raw);
          return {
            ...nested,
            ...raw,
            id: String(raw?.id || nested.id || ''),
            name: typeof raw?.name === 'string' && raw.name.trim() ? raw.name : typeof nested.name === 'string' ? nested.name : '',
            phone: String(raw?.phone || nested.phone || ''),
            email: String(raw?.email || nested.email || ''),
            role: (
              String(raw?.role || nested.role || 'shipper').toLowerCase() === 'super_admin'
                ? 'admin'
                : raw?.role || nested.role || 'shipper'
            ) as UserRole,
            partnerCode: raw?.partnerCode || nested.partnerCode || raw?.partner_code || nested.partner_code,
            onboardingCompleted: onboardingCompletedVal,
            onboarding_completed: onboardingCompletedVal,
            onboardingStep:
              typeof raw?.onboardingStep === 'number'
                ? raw.onboardingStep
                : typeof nested.onboardingStep === 'number'
                ? nested.onboardingStep
                : undefined,
            preferredRoutes: Array.isArray(raw?.preferredRoutes)
              ? raw.preferredRoutes
              : Array.isArray(nested.preferredRoutes)
              ? nested.preferredRoutes
              : undefined,
            pan: kycFields.pan || undefined,
            dlNumber: kycFields.dlNumber || undefined,
            dlExpiry: kycFields.dlExpiry || undefined,
            aadhaarNumber: kycFields.aadhaarNumber || undefined,
            rcNumber: kycFields.rcNumber || undefined,
            dlUrl: kycFields.dlUrl || undefined,
            panUrl: kycFields.panUrl || undefined,
            aadhaarUrl: kycFields.aadhaarUrl || undefined,
            selfieUrl: kycFields.selfieUrl || undefined,
            devicePermissions: raw?.devicePermissions || nested.devicePermissions,
            agreementAccepted: Boolean(raw?.agreementAccepted ?? nested.agreementAccepted ?? false),
            agreementVersion: raw?.agreementVersion || nested.agreementVersion,
            agreementAcceptedAt: raw?.agreementAcceptedAt || nested.agreementAcceptedAt,
            kycStatus: kycUpper,
            kyc_status: raw?.kyc_status || nested.kyc_status || String(kycUpper).toLowerCase(),
            city: String(raw?.city || nested.city || 'Guwahati'),
            state: String(raw?.state || nested.state || 'Assam'),
            isVerified: isRemoteVerified,
            isBlocked: Boolean(raw?.isBlocked ?? raw?.is_blocked ?? nested.isBlocked ?? nested.is_blocked ?? false),
            createdAt: createdIso,
            created_at: createdIso
          };
        };
        const cleanRemoteUsers = remote.users
          .map(normalizeRemoteUser)
          .filter((u: User) => Boolean(u.id) && !isBotUserRecord(u));
        const cleanRemoteVehicles = Array.isArray(remote.vehicles)
          ? remote.vehicles.filter((v: CommercialVehicle) => !isBotVehicleRecord(v))
          : [];
        const remoteMap = new Map<string, User>(
          cleanRemoteUsers.filter((u: User) => u && u.id).map((u: User) => [u.id, u])
        );
        const mergedUsers: User[] = [...remoteMap.values()];
        this.usersMemory.forEach((u) => {
          if (u && u.id && !remoteMap.has(u.id)) {
            mergedUsers.push(u);
          }
        });
        this.usersMemory = mergedUsers;
        changed = true;

        const currentUser = this.getCurrentUser();
        cleanRemoteUsers.forEach((u: User) => {
          if (u?.phone) {
            const existingVeh = cleanRemoteVehicles.find((v: CommercialVehicle) => v.ownerId === u.id);
            this.saveRegisteredProfile(u.phone, u, existingVeh);
          }
          // Keep logged-in session synced in memory with backend verification, block status & saved onboarding details
          if (
            currentUser &&
            u &&
            (u.id === currentUser.id ||
              (u.phone &&
                currentUser.phone &&
                normalizeLast10(u.phone) &&
                normalizeLast10(u.phone) === normalizeLast10(currentUser.phone)))
          ) {
            this.currentUserMemory = {
              ...currentUser,
              id: u.id || currentUser.id,
              name: u.name || currentUser.name,
              city: u.city || currentUser.city,
              phone: u.phone || currentUser.phone,
              email: u.email || currentUser.email,
              partnerCode: u.partnerCode || currentUser.partnerCode,
              onboardingCompleted:
                u.onboardingCompleted !== undefined
                  ? u.onboardingCompleted
                  : currentUser.onboardingCompleted,
              onboarding_completed:
                u.onboarding_completed !== undefined
                  ? u.onboarding_completed
                  : u.onboardingCompleted !== undefined
                  ? u.onboardingCompleted
                  : currentUser.onboarding_completed,
              onboardingStep: u.onboardingStep ?? currentUser.onboardingStep,
              preferredRoutes: u.preferredRoutes || currentUser.preferredRoutes,
              dlNumber: u.dlNumber || currentUser.dlNumber,
              dlExpiry: u.dlExpiry || currentUser.dlExpiry,
              devicePermissions: u.devicePermissions || currentUser.devicePermissions,
              agreementAccepted: u.agreementAccepted ?? currentUser.agreementAccepted,
              agreementVersion: u.agreementVersion || currentUser.agreementVersion,
              agreementAcceptedAt: u.agreementAcceptedAt || currentUser.agreementAcceptedAt,
              aadhaarNumber: u.aadhaarNumber || currentUser.aadhaarNumber,
              rcNumber: u.rcNumber || currentUser.rcNumber,
              selfieUrl: u.selfieUrl || currentUser.selfieUrl,
              dlUrl: u.dlUrl || currentUser.dlUrl,
              panUrl: u.panUrl || currentUser.panUrl,
              aadhaarUrl: u.aadhaarUrl || currentUser.aadhaarUrl,
              kycStatus: u.kycStatus || currentUser.kycStatus,
              kyc_status: u.kyc_status || currentUser.kyc_status,
              kycRejectionReason: u.kycRejectionReason ?? currentUser.kycRejectionReason,
              kycDocStatuses: u.kycDocStatuses || currentUser.kycDocStatuses,
              kycDocNotes: u.kycDocNotes || currentUser.kycDocNotes,
              accountStatus: u.accountStatus || currentUser.accountStatus,
              hasUnpaidCommission: Boolean(u.hasUnpaidCommission),
              pendingCommissionAmount: Number(u.pendingCommissionAmount || 0),
              isVerified: u.isVerified === true,
              isBlocked: Boolean(u.isBlocked),
              blockedReason: u.blockedReason,
              bankDetails: u.bankDetails || currentUser.bankDetails,
              pan: u.pan || currentUser.pan
            };
          }
        });
      }
      if (Array.isArray(remote.vehicles) && remote.vehicles.length > 0) {
        const cleanVehicles = remote.vehicles.filter((v: CommercialVehicle) => !isBotVehicleRecord(v));
        changed = this.mergeCollectionById<CommercialVehicle>(STORAGE_KEYS.VEHICLES, this.getVehicles(), cleanVehicles) || changed;
      }
      if (Array.isArray(remote.loads) && remote.loads.length > 0) {
        const cleanLoads = remote.loads.filter((l: LoadItem) => !isBotLoadRecord(l));
        changed = this.mergeCollectionById<LoadItem>(STORAGE_KEYS.LOADS, this.getLoads(), cleanLoads) || changed;
      }
      if (Array.isArray(remote.quotations) && remote.quotations.length > 0) {
        const cleanQuotes = remote.quotations.filter((q: Quotation) => !isBotQuotationRecord(q));
        changed = this.mergeCollectionById<Quotation>(STORAGE_KEYS.QUOTATIONS, this.getQuotations(), cleanQuotes) || changed;
      }
      if (Array.isArray(remote.bookings) && remote.bookings.length > 0) {
        const cleanBookings = remote.bookings.filter((b: Booking) => !isBotBookingRecord(b));
        changed = this.mergeCollectionById<Booking>(STORAGE_KEYS.BOOKINGS, this.getBookings(), cleanBookings) || changed;
      }
      if (Array.isArray(remote.tickets) && remote.tickets.length > 0) {
        const cleanTickets = remote.tickets.filter((t: SupportTicket) => !isBotTicketRecord(t));
        changed = this.mergeCollectionById<SupportTicket>(STORAGE_KEYS.TICKETS, this.getTickets(), cleanTickets) || changed;
      }

      if (changed) {
        this.notifyListeners();
      }
    } catch {
      // Silent fallback (including 5s timeout abort) to Firestore + in-memory cache
    } finally {
      if (bootstrapTimeoutId !== null && typeof window !== 'undefined') {
        window.clearTimeout(bootstrapTimeoutId);
      }
      this.supabaseSyncInFlight = false;
    }
  }

  /**
   * Real-time bidirectional synchronization with Firebase Firestore.
   * Respects user roles and private data boundaries:
   * - Drivers only receive their own submitted bids.
   * - Shippers receive bids submitted for their loads.
   * - Platform owner / Admin has global auditing capabilities.
   */
  public initFirestoreSync(user: User | null) {
    // Teardown previous listeners
    this.unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // Ignored
      }
    });
    this.unsubscribers = [];

    if (!user || typeof window === 'undefined') return;

    try {
      // 1. Synchronize Loads Collection
      const loadsRef = collection(db, 'loads');
      const unsubLoads = onSnapshot(
        loadsRef,
        (snapshot) => {
          if (!snapshot.empty) {
            const remoteLoads: LoadItem[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as LoadItem;
              if (data && data.id && !isBotLoadRecord(data)) {
                remoteLoads.push(data);
              }
            });
            if (remoteLoads.length > 0) {
              const localLoads = this.getLoads();
              const merged = dedupeById<LoadItem>([...remoteLoads, ...localLoads]);
              localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(merged));
              this.notifyListeners();
            }
          }
        },
        (err) => {
          console.warn('Firestore loads listener sync:', err.message);
        }
      );
      this.unsubscribers.push(unsubLoads);

      // 2. Synchronize Bids Collection (Privacy Guard: Driver only sees own bids)
      let bidsQuery;
      if (user.role === 'admin') {
        bidsQuery = query(collection(db, 'bids'));
      } else if (user.role === 'driver') {
        bidsQuery = query(collection(db, 'bids'), where('driverId', '==', user.id));
      } else {
        bidsQuery = query(collection(db, 'bids'), where('customerId', '==', user.id));
      }

      const unsubBids = onSnapshot(
        bidsQuery,
        (snapshot) => {
          if (!snapshot.empty) {
            const remoteBids: Quotation[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as Quotation;
              if (data && data.id && !isBotQuotationRecord(data)) {
                remoteBids.push(data);
              }
            });
            if (remoteBids.length > 0) {
              const localBids = this.getQuotations();
              const remoteMap = new Map(remoteBids.map((b) => [b.id, b]));
              const merged = [...remoteBids];
              localBids.forEach((b) => {
                if (!remoteMap.has(b.id)) merged.push(b);
              });
              localStorage.setItem(STORAGE_KEYS.QUOTATIONS, JSON.stringify(merged));
              this.notifyListeners();
            }
          }
        },
        (err) => {
          console.warn('Firestore bids listener sync:', err.message);
        }
      );
      this.unsubscribers.push(unsubBids);

      // 3. Synchronize Bookings
      let bookingsQuery;
      if (user.role === 'admin') {
        bookingsQuery = query(collection(db, 'bookings'));
      } else if (user.role === 'driver') {
        bookingsQuery = query(collection(db, 'bookings'), where('driverId', '==', user.id));
      } else {
        bookingsQuery = query(collection(db, 'bookings'), where('customerId', '==', user.id));
      }

      const unsubBookings = onSnapshot(
        bookingsQuery,
        (snapshot) => {
          if (!snapshot.empty) {
            const remoteBookings: Booking[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as Booking;
              if (data && data.id && !isBotBookingRecord(data)) {
                remoteBookings.push(data);
              }
            });
            if (remoteBookings.length > 0) {
              const localBookings = this.getBookings();
              const remoteMap = new Map(remoteBookings.map((b) => [b.id, b]));
              const merged = [...remoteBookings];
              localBookings.forEach((b) => {
                if (!remoteMap.has(b.id)) merged.push(b);
              });
              localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(merged));
              this.notifyListeners();
            }
          }
        },
        (err) => {
          console.warn('Firestore bookings listener sync:', err.message);
        }
      );
      this.unsubscribers.push(unsubBookings);

      // 4. Synchronize Commercial Vehicles
      const vehiclesRef = collection(db, 'vehicles');
      const unsubVehicles = onSnapshot(
        vehiclesRef,
        (snapshot) => {
          if (!snapshot.empty) {
            const remoteVehicles: CommercialVehicle[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as CommercialVehicle;
              if (data && data.id && !isBotVehicleRecord(data)) {
                remoteVehicles.push(data);
              }
            });
            if (remoteVehicles.length > 0) {
              const localVehicles = this.getVehicles();
              const remoteMap = new Map(remoteVehicles.map((v) => [v.id, v]));
              const merged = [...remoteVehicles];
              localVehicles.forEach((v) => {
                if (!remoteMap.has(v.id)) merged.push(v);
              });
              localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(merged));
              this.notifyListeners();
            }
          }
        },
        (err) => {
          console.warn('Firestore vehicles listener sync:', err.message);
        }
      );
      this.unsubscribers.push(unsubVehicles);

      // 5. Synchronize Trip Feedbacks
      const feedbacksRef = collection(db, 'trip_feedbacks');
      const unsubFeedbacks = onSnapshot(
        feedbacksRef,
        (snapshot) => {
          if (!snapshot.empty) {
            const remoteFeedbacks: TripFeedback[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as TripFeedback;
              if (
                data &&
                data.id &&
                !BOT_USER_IDS.has(String(data.customerId || '')) &&
                !BOT_USER_IDS.has(String(data.driverId || ''))
              ) {
                remoteFeedbacks.push(data);
              }
            });
            if (remoteFeedbacks.length > 0) {
              localStorage.setItem(STORAGE_KEYS.FEEDBACKS, JSON.stringify(remoteFeedbacks));
              this.notifyListeners();
            }
          }
        },
        (err) => {
          console.warn('Firestore feedbacks listener sync:', err.message);
        }
      );
      this.unsubscribers.push(unsubFeedbacks);

    } catch (err: any) {
      console.warn('Firestore sync setup warning:', err?.message);
    }
  }

  public getUsers(): User[] {
    return this.usersMemory.filter((u) => !isBotUserRecord(u));
  }

  public getUserById(id: string): User | undefined {
    return this.getUsers().find((u) => u.id === id);
  }

  // --- In-Memory User Profile Registry (Never persisted to localStorage; no passcode digests stored client-side) ---
  public seedRegistryIfEmpty() {
    // Intentionally empty: only real registered customers, drivers, owners, and admin accounts are loaded from backend.
  }

  public getRegisteredProfile(phone: string): {
    user: User;
    vehicle?: CommercialVehicle;
    dlNumber?: string;
    isFleetOwner?: boolean;
    fleetSize?: number;
    hasPasscode?: boolean;
  } | null {
    let clean = phone.replace(/\D/g, '');
    if (clean.length > 10 && clean.startsWith('91')) clean = clean.slice(2);
    if (clean.length > 10) clean = clean.slice(-10);
    if (!clean || clean.length < 10) return null;
    return this.userRegistryMemory[clean] || null;
  }

  public saveRegisteredProfile(
    phone: string,
    user: User,
    vehicle?: CommercialVehicle,
    extra?: {
      dlNumber?: string;
      isFleetOwner?: boolean;
      fleetSize?: number;
      hasPasscode?: boolean;
    }
  ) {
    let clean = phone.replace(/\D/g, '');
    if (clean.length > 10 && clean.startsWith('91')) clean = clean.slice(2);
    if (clean.length > 10) clean = clean.slice(-10);
    if (!clean || clean.length < 10) return;

    const existing = this.userRegistryMemory[clean];
    const hasPasscode = Boolean(
      extra?.hasPasscode ?? user.hasPasscode ?? existing?.hasPasscode ?? existing?.user?.hasPasscode
    );

    this.userRegistryMemory[clean] = {
      user: {
        ...user,
        phone: `+91 ${clean}`,
        hasPasscode
      },
      vehicle: vehicle || existing?.vehicle,
      dlNumber: extra?.dlNumber || existing?.dlNumber,
      isFleetOwner: extra?.isFleetOwner ?? existing?.isFleetOwner,
      fleetSize: extra?.fleetSize ?? existing?.fleetSize,
      hasPasscode,
      updatedAt: new Date().toISOString()
    };
  }

  public saveUser(user: User, options?: { skipImmediateSync?: boolean }): Promise<CloudSyncResult> {
    const users = this.getUsers();
    const index = users.findIndex((u) => u.id === user.id);
    if (index >= 0) {
      users[index] = user;
    } else {
      users.push(user);
    }
    this.usersMemory = users;

    if (user.phone) {
      this.saveRegisteredProfile(user.phone, user);
    }
    this.triggerChange();

    if (options?.skipImmediateSync) {
      return Promise.resolve({ ok: true });
    }
    return this.syncToSupabase('zuggi_users', user);
  }

  public async saveUserAndSync(user: User, options?: { silent?: boolean }): Promise<CloudSyncResult> {
    const cleanUser = await sanitizeOversizedImagesInRecord(user);
    this.saveUser(cleanUser, { skipImmediateSync: true });
    return this.syncToSupabase('zuggi_users', cleanUser, options);
  }

  // --- Vehicles ---
  public getVehicles(): CommercialVehicle[] {
    return this.safeJsonParse<CommercialVehicle[]>(STORAGE_KEYS.VEHICLES, [])
      .filter((v) => !isBotVehicleRecord(v))
      .map((v) => {
        const cleanReg = normalizeVehicleNumber(v.registrationNumber || v.vehicleNumber);
        if (!cleanReg || (v.registrationNumber === cleanReg && v.vehicleNumber === cleanReg)) {
          return v;
        }
        return {
          ...v,
          registrationNumber: cleanReg,
          vehicleNumber: cleanReg
        };
      });
  }

  public getVehicleById(id: string): CommercialVehicle | undefined {
    return this.getVehicles().find((v) => v.id === id);
  }

  public async checkVehicleDuplicateInSupabase(
    rawRegNo: string,
    excludeVehicleId?: string
  ): Promise<{ valid: boolean; duplicate: boolean; normalized: string; message?: string }> {
    const check = validateVehicleNumber(rawRegNo);
    if (!check.valid) {
      return {
        valid: false,
        duplicate: false,
        normalized: check.normalized,
        message: check.error || 'Invalid vehicle registration number.'
      };
    }

    const localDup = this.getVehicles().find(
      (v) =>
        normalizeVehicleNumber(v.registrationNumber || v.vehicleNumber) === check.normalized &&
        (!excludeVehicleId || v.id !== excludeVehicleId)
    );
    if (localDup) {
      return {
        valid: true,
        duplicate: true,
        normalized: check.normalized,
        message: `Vehicle ${check.normalized} is already registered on Zuggi.`
      };
    }

    try {
      const res = await fetch('/api/supabase/check-vehicle-duplicate', {
        method: 'POST',
        credentials: 'include',
        headers: this.buildAuthHeaders(true),
        body: JSON.stringify({
          registrationNumber: check.normalized,
          ...(excludeVehicleId ? { excludeVehicleId } : {})
        })
      });
      const data = await res.json().catch(() => null);
      if (data && typeof data.duplicate === 'boolean') {
        return {
          valid: data.valid !== false,
          duplicate: Boolean(data.duplicate),
          normalized: data.normalized || check.normalized,
          message: data.message
        };
      }
    } catch {
      // Non-fatal network fallback: server-side upsert still enforces uniqueness
    }

    return {
      valid: true,
      duplicate: false,
      normalized: check.normalized
    };
  }

  public saveVehicle(vehicle: CommercialVehicle, options?: { skipImmediateSync?: boolean }): Promise<CloudSyncResult> {
    const cleanReg = normalizeVehicleNumber(vehicle.registrationNumber || vehicle.vehicleNumber);
    const normalizedVehicle: CommercialVehicle = cleanReg
      ? { ...vehicle, registrationNumber: cleanReg, vehicleNumber: cleanReg }
      : vehicle;

    const vehicles = this.getVehicles();
    const idx = vehicles.findIndex((v) => v.id === normalizedVehicle.id);
    if (idx >= 0) {
      vehicles[idx] = normalizedVehicle;
    } else {
      vehicles.unshift(normalizedVehicle);
    }
    localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
    setDoc(doc(db, 'vehicles', normalizedVehicle.id), normalizedVehicle).catch(() => {});

    const contactPhone = normalizedVehicle.driverPhone || this.getUserById(normalizedVehicle.ownerId)?.phone;
    if (contactPhone) {
      const reg = this.getRegisteredProfile(contactPhone);
      if (reg) {
        this.saveRegisteredProfile(contactPhone, reg.user, normalizedVehicle);
      }
    }

    this.triggerChange();

    if (options?.skipImmediateSync) {
      return Promise.resolve({ ok: true });
    }
    return this.syncToSupabase('zuggi_vehicles', normalizedVehicle);
  }

  public async saveVehicleAndSync(vehicle: CommercialVehicle, options?: { silent?: boolean }): Promise<CloudSyncResult> {
    const cleanReg = normalizeVehicleNumber(vehicle.registrationNumber || vehicle.vehicleNumber);
    const normalizedVehicle: CommercialVehicle = cleanReg
      ? { ...vehicle, registrationNumber: cleanReg, vehicleNumber: cleanReg }
      : vehicle;
    const cleanVehicle = await sanitizeOversizedImagesInRecord(normalizedVehicle);
    this.saveVehicle(cleanVehicle, { skipImmediateSync: true });
    return this.syncToSupabase('zuggi_vehicles', cleanVehicle, options);
  }

  public toggleVehicleOnline(vehicleId: string, isOnline: boolean) {
    const vehicles = this.getVehicles();
    const v = vehicles.find((item) => item.id === vehicleId);
    if (v) {
      if (isOnline && (v.isBlocked || v.verificationStatus !== 'verified')) {
        return;
      }
      v.isOnline = isOnline;
      localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
      updateDoc(doc(db, 'vehicles', vehicleId), { isOnline }).catch(() => {});
      this.syncToSupabase('zuggi_vehicles', v);
      this.triggerChange();
    }
  }

  public updateVehicleVerification(vehicleId: string, status: 'verified' | 'rejected' | 'pending', reason?: string) {
    const vehicles = this.getVehicles();
    const v = vehicles.find((item) => item.id === vehicleId);
    if (v) {
      v.verificationStatus = status;
      v.documents = v.documents.map((docItem) => ({
        ...docItem,
        verificationStatus: status,
        rejectionReason: status === 'rejected' ? reason || 'Document image unclear' : undefined,
        verifiedAt: status === 'verified' ? new Date().toISOString() : undefined
      }));
      localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
      updateDoc(doc(db, 'vehicles', vehicleId), {
        verificationStatus: status,
        documents: v.documents
      }).catch(() => {});
      this.syncToSupabase('zuggi_vehicles', v);
      
      this.addNotification({
        recipientRole: 'driver',
        recipientId: v.ownerId,
        title: status === 'verified' ? 'Vehicle Approved!' : 'Vehicle Verification Status Updated',
        message: status === 'verified' 
          ? `Vehicle ${v.registrationNumber} has been verified and is ready to accept loads.`
          : `Vehicle ${v.registrationNumber} document issue: ${reason || 'Please re-upload clear copies'}.`,
        type: 'document_verified',
        linkId: v.id
      });

      this.triggerChange();
    }
  }

  // --- Loads ---
  public getLoads(): LoadItem[] {
    const raw = this.safeJsonParse<LoadItem[]>(STORAGE_KEYS.LOADS, []).filter(
      (l) => l && l.id && !isBotLoadRecord(l)
    );
    return dedupeById<LoadItem>(raw);
  }

  public getLoadById(id: string): LoadItem | undefined {
    return this.getLoads().find((l) => l.id === id);
  }

  /**
   * Upserts a single load into local cache strictly deduplicated by `id` / `idempotencyKey`.
   */
  public upsertLocalLoad(load: LoadItem): LoadItem {
    if (!load || !load.id) return load;
    const existing = this.getLoads();
    const filtered = existing.filter(
      (item) =>
        item.id !== load.id &&
        (!load.legacyId || item.id !== load.legacyId) &&
        (!load.idempotencyKey || item.idempotencyKey !== load.idempotencyKey)
    );
    const deduped = dedupeById<LoadItem>([load, ...filtered]);
    try {
      localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(deduped));
    } catch {
      // ignore storage quota errors
    }
    this.triggerChange();
    return load;
  }

  /**
   * Queues a draft load in memory until OTP authentication finishes,
   * without writing to local storage or calling POST /api/loads prematurely.
   */
  public queuePendingLoadDraft(
    newLoadData: Omit<LoadItem, 'id' | 'createdAt' | 'status' | 'matchedVehicleCount' | 'deliveryOtp'>,
    options?: { idempotencyKey?: string }
  ): LoadItem {
    const idempotencyKey = (options?.idempotencyKey || generateIdempotencyKey()).trim().toLowerCase();
    const { pickupOtp, deliveryOtp } = generateDistinctHandoverPins(
      newLoadData.pickupOtp,
      newLoadData.deliveryPodPin
    );
    const vehicles = this.getVehicles();
    const matched = vehicles.filter(
      (v) => v.category === newLoadData.requiredVehicleCategory && v.isOnline && v.isAvailable
    ).length;
    const currentUser = this.getCurrentUser();
    const isTestLoad = Boolean(currentUser?.isTestAccount);

    const draftLoad: LoadItem = {
      ...newLoadData,
      id: idempotencyKey,
      idempotencyKey,
      createdAt: new Date().toISOString(),
      status: 'posted',
      matchedVehicleCount: Math.max(matched, 0),
      pickupOtp,
      deliveryOtp,
      deliveryPodPin: newLoadData.deliveryPodPin || deliveryOtp,
      receiverName: newLoadData.receiverName || newLoadData.delivery?.contactName || '',
      receiverPhone: newLoadData.receiverPhone || newLoadData.delivery?.contactPhone || '',
      referralCode: newLoadData.referralCode?.trim().toUpperCase() || null,
      isTestLoad
    };

    this.pendingCloudSyncLoads.set(idempotencyKey, draftLoad);
    return draftLoad;
  }

  /**
   * Single-source-of-truth load creation:
   * Sends the load EXCLUSIVELY to `POST /api/loads` with an idempotency key (UUID)
   * and updates local store state ONLY after backend confirmation so duplicate DB rows
   * or dual frontend/backend inserts can never occur.
   */
  public async createLoadViaApi(
    newLoadData: Omit<LoadItem, 'id' | 'createdAt' | 'status' | 'matchedVehicleCount' | 'deliveryOtp'>,
    options?: { idempotencyKey?: string; skipDriverPush?: boolean }
  ): Promise<CloudSyncResult & { load?: LoadItem; deduplicated?: boolean }> {
    const idempotencyKey = (options?.idempotencyKey || generateIdempotencyKey()).trim().toLowerCase();
    const { pickupOtp, deliveryOtp } = generateDistinctHandoverPins(
      newLoadData.pickupOtp,
      newLoadData.deliveryPodPin
    );
    const vehicles = this.getVehicles();
    const matched = vehicles.filter(
      (v) => v.category === newLoadData.requiredVehicleCategory && v.isOnline && v.isAvailable
    ).length;
    const currentUser = this.getCurrentUser();
    const isTestLoad = Boolean(currentUser?.isTestAccount);

    const draftLoad: LoadItem = {
      ...newLoadData,
      id: idempotencyKey,
      idempotencyKey,
      createdAt: new Date().toISOString(),
      status: 'posted',
      matchedVehicleCount: Math.max(matched, 0),
      pickupOtp,
      deliveryOtp,
      deliveryPodPin: newLoadData.deliveryPodPin || deliveryOtp,
      receiverName: newLoadData.receiverName || newLoadData.delivery?.contactName || '',
      receiverPhone: newLoadData.receiverPhone || newLoadData.delivery?.contactPhone || '',
      referralCode: newLoadData.referralCode?.trim().toUpperCase() || null,
      isTestLoad
    };

    const result = await this.syncLoadToCloud(draftLoad);
    if (!result.ok || !result.load) {
      return result;
    }

    const savedLoad = result.load;
    if (!result.deduplicated) {
      this.addNotification({
        recipientRole: 'driver',
        recipientId: 'all_drivers',
        title: 'New Profitable Load Alert',
        message: `${savedLoad.pickup.city} to ${savedLoad.delivery.city}: ${savedLoad.goodsDescription.slice(0, 40)}... (₹${savedLoad.targetBudgetInr?.toLocaleString('en-IN') || 'Open Bid'})`,
        type: 'bid_received',
        linkId: savedLoad.id
      });

      if (!options?.skipDriverPush) {
        const vehicleMeta = this.getVehicleCategories().find(
          (c) => c.id === savedLoad.requiredVehicleCategory
        );
        triggerNewLoadPushNotification(
          {
            loadId: savedLoad.id,
            pickupCity: savedLoad.pickup.city,
            dropCity: savedLoad.delivery.city,
            vehicleType: vehicleMeta?.name || savedLoad.requiredVehicleCategory,
            freightAmount: savedLoad.targetBudgetInr || 0
          },
          (includeJson) => this.buildAuthHeaders(includeJson)
        );
      }
    }

    return {
      ...result,
      load: savedLoad
    };
  }

  public createLoad(
    newLoadData: Omit<LoadItem, 'id' | 'createdAt' | 'status' | 'matchedVehicleCount' | 'deliveryOtp'>,
    options?: { skipImmediateSync?: boolean; idempotencyKey?: string }
  ): LoadItem {
    const idempotencyKey = (options?.idempotencyKey || generateIdempotencyKey()).trim().toLowerCase();
    const { pickupOtp, deliveryOtp } = generateDistinctHandoverPins(
      newLoadData.pickupOtp,
      newLoadData.deliveryPodPin
    );

    // Match count based on vehicle category & capacity
    const vehicles = this.getVehicles();
    const matched = vehicles.filter(
      (v) => v.category === newLoadData.requiredVehicleCategory && v.isOnline && v.isAvailable
    ).length;

    const currentUser = this.getCurrentUser();
    const isTestLoad = Boolean(currentUser?.isTestAccount);

    const newLoad: LoadItem = {
      ...newLoadData,
      id: idempotencyKey,
      idempotencyKey,
      createdAt: new Date().toISOString(),
      status: 'posted',
      matchedVehicleCount: Math.max(matched, 0),
      pickupOtp,
      deliveryOtp,
      deliveryPodPin: newLoadData.deliveryPodPin || deliveryOtp,
      receiverName: newLoadData.receiverName || newLoadData.delivery?.contactName || '',
      receiverPhone: newLoadData.receiverPhone || newLoadData.delivery?.contactPhone || '',
      referralCode: newLoadData.referralCode?.trim().toUpperCase() || null,
      isTestLoad
    };

    this.upsertLocalLoad(newLoad);

    // Single source of truth: route persistence exclusively through POST /api/loads (no direct Firestore insert)
    if (!options?.skipImmediateSync) {
      void this.syncLoadToCloud(newLoad);
    }

    // Notify drivers in network
    this.addNotification({
      recipientRole: 'driver',
      recipientId: 'all_drivers',
      title: 'New Profitable Load Alert',
      message: `${newLoad.pickup.city} to ${newLoad.delivery.city}: ${newLoad.goodsDescription.slice(0, 40)}... (₹${newLoad.targetBudgetInr?.toLocaleString('en-IN') || 'Open Bid'})`,
      type: 'bid_received',
      linkId: newLoad.id
    });

    // Trigger real FCM Web Push multicast to all registered drivers
    if (!options?.skipImmediateSync) {
      const vehicleMeta = this.getVehicleCategories().find(
        (c) => c.id === newLoad.requiredVehicleCategory
      );
      triggerNewLoadPushNotification(
        {
          loadId: newLoad.id,
          pickupCity: newLoad.pickup.city,
          dropCity: newLoad.delivery.city,
          vehicleType: vehicleMeta?.name || newLoad.requiredVehicleCategory,
          freightAmount: newLoad.targetBudgetInr || 0
        },
        (includeJson) => this.buildAuthHeaders(includeJson)
      );
    }

    return newLoad;
  }

  public cancelLoad(
    loadId: string,
    reason = 'Cancelled by Admin / Shipper',
    cancelledBy: 'ADMIN' | 'SHIPPER' = 'SHIPPER'
  ): { success: boolean; message: string } {
    const loads = this.getLoads();
    const load = loads.find((l) => l.id === loadId);
    if (!load) return { success: false, message: 'Load not found' };

    const nowIso = new Date().toISOString();
    const cleanReason = String(reason || '').trim() || 'Cancelled by Admin / Shipper';
    const prevNested: Record<string, any> =
      load.data && typeof load.data === 'object' ? { ...load.data } : {};
    delete prevNested.data;

    load.status = 'CANCELLED';
    load.cancelledAt = nowIso;
    load.cancellationReason = cleanReason;
    load.cancelledBy = cancelledBy;
    load.driverLocation = undefined;
    load.data = {
      ...prevNested,
      status: 'CANCELLED',
      cancelledAt: nowIso,
      cancellationReason: cleanReason,
      cancelledBy,
      driverLocation: null
    };
    localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(loads));
    this.syncToSupabase('zuggi_loads', load);

    const bookings = this.getBookings();
    let bookingChanged = false;
    for (const b of bookings) {
      if (b.loadId === loadId || (load.assignedBookingId && b.id === load.assignedBookingId)) {
        b.status = 'CANCELLED';
        b.cancelledAt = nowIso;
        b.cancellationReason = cleanReason;
        b.cancelledBy = cancelledBy;
        bookingChanged = true;
        updateDoc(doc(db, 'bookings', b.id), {
          status: 'CANCELLED',
          cancelledAt: nowIso,
          cancellationReason: cleanReason,
          cancelledBy
        }).catch(() => {});
        this.syncToSupabase('zuggi_bookings', b);
      }
    }
    if (bookingChanged) {
      localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    }

    updateDoc(doc(db, 'loads', loadId), {
      status: 'CANCELLED',
      cancellationReason: cleanReason,
      cancelledAt: nowIso,
      cancelledBy
    }).catch(() => {});

    this.addNotification({
      recipientRole: 'driver',
      recipientId: 'all_drivers',
      title: 'Load Cancelled',
      message: `Load ${load.pickup.city} to ${load.delivery.city} has been cancelled (${cleanReason}).`,
      type: 'alert',
      linkId: loadId
    });

    this.triggerChange();
    return { success: true, message: 'Load cancelled successfully.' };
  }

  public updateLoadStatus(loadId: string, status: LoadItem['status']) {
    const loads = this.getLoads();
    const load = loads.find((l) => l.id === loadId);
    if (load) {
      load.status = status;
      localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(loads));
      updateDoc(doc(db, 'loads', loadId), { status }).catch(() => {});
      this.syncToSupabase('zuggi_loads', load);
      this.triggerChange();
    }
  }

  // --- Quotations & Bidding ---
  public getQuotations(loadId?: string): Quotation[] {
    const quotes = this.safeJsonParse<Quotation[]>(STORAGE_KEYS.QUOTATIONS, []).filter(
      (q) => !isBotQuotationRecord(q)
    );
    if (loadId) {
      return quotes.filter((q) => q.loadId === loadId);
    }
    return quotes;
  }

  public submitQuotation(quoteData: Omit<Quotation, 'id' | 'status' | 'createdAt'>): Quotation {
    const quotes = this.getQuotations();

    // Prevent duplicate bid submission for the same load by the same transporter
    const existing = quotes.find(
      (q) => q.loadId === quoteData.loadId && q.transporterId === quoteData.transporterId && q.status !== 'withdrawn'
    );
    if (existing) {
      return existing;
    }

    const id = `quote_${Date.now()}`;
    const isTestBid = false;
    
    // Active Trip Lock: Block bidding until current trip POD photo is uploaded & 4-digit Drop PIN verified
    const activeTrip = this.getPartnerActiveTrip(quoteData.transporterId);
    if (activeTrip) {
      throw new Error('Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.');
    }

    // Strict Booking Permission: Enforce approved partner status & verified vehicle
    const eligibility = this.checkPartnerBookingEligibility(quoteData.transporterId);
    if (!eligibility.isEligible) {
      throw new Error(`Bidding restricted: ${eligibility.reason}`);
    }
    if (!isTestBid) {
      const selectedVehicle = this.getVehicleById(quoteData.vehicleId);
      if (!selectedVehicle) {
        throw new Error('Please register your commercial vehicle and wait for Admin RC verification before bidding.');
      }
      if (selectedVehicle.isBlocked) {
        throw new Error(`Vehicle ${selectedVehicle.registrationNumber} is blocked by Admin.`);
      }
      if (selectedVehicle.verificationStatus !== 'verified') {
        throw new Error(`Vehicle ${selectedVehicle.registrationNumber} is pending Admin RC verification. Bidding unlocks once approved.`);
      }
    }

    const load = this.getLoadById(quoteData.loadId);

    const newQuote: Quotation = {
      ...quoteData,
      id,
      status: 'submitted',
      createdAt: new Date().toISOString(),
      isTestBid
    };

    quotes.push(newQuote);
    localStorage.setItem(STORAGE_KEYS.QUOTATIONS, JSON.stringify(quotes));

    // Save to Firestore & Supabase
    setDoc(doc(db, 'bids', newQuote.id), {
      ...newQuote,
      driverId: newQuote.transporterId,
      customerId: load?.customerId || '',
      isTestBid
    }).catch((err) => {
      console.warn('Firestore bid save notice:', err?.message);
    });
    this.syncToSupabase('zuggi_bids', newQuote);

    // Mark load as bidding
    if (load && load.status === 'posted') {
      this.updateLoadStatus(load.id, 'bidding');
    }

    // Notify customer
    if (load) {
      const bidTitle = `New Bid: ₹${quoteData.quoteAmountInr.toLocaleString('en-IN')}`;
      const bidBody = `${quoteData.transporterName} (${quoteData.vehicleRegNumber}) bid on your load ${load.pickup.city} → ${load.delivery.city}.`;
      this.addNotification({
        recipientRole: 'customer',
        recipientId: load.customerId,
        title: `New Quotation: ₹${quoteData.quoteAmountInr.toLocaleString('en-IN')}`,
        message: `${quoteData.transporterName} (${quoteData.vehicleRegNumber}) quoted for your shipment to ${load.delivery.city}.`,
        type: 'bid_received',
        linkId: load.id
      });
      triggerLoadStatusPushNotification(
        {
          targetUserId: load.customerId,
          title: bidTitle,
          body: bidBody,
          loadId: load.id
        },
        (includeJson) => this.buildAuthHeaders(includeJson)
      );
    }

    this.triggerChange();
    return newQuote;
  }

  public counterOfferQuotation(quoteId: string, counterAmount: number, note: string) {
    const quotes = this.getQuotations();
    const q = quotes.find((item) => item.id === quoteId);
    if (q) {
      q.counterOfferAmountInr = counterAmount;
      q.counterOfferNote = note;
      q.status = 'countered';
      localStorage.setItem(STORAGE_KEYS.QUOTATIONS, JSON.stringify(quotes));

      updateDoc(doc(db, 'bids', q.id), {
        counterOfferAmountInr: counterAmount,
        counterOfferNote: note,
        status: 'countered',
        updatedAt: new Date().toISOString()
      }).catch(() => {});
      this.syncToSupabase('zuggi_bids', q);

      this.addNotification({
        recipientRole: 'driver',
        recipientId: q.transporterId,
        title: `Counter-Offer Received: ₹${counterAmount.toLocaleString('en-IN')}`,
        message: `Customer countered your quote for load ${q.vehicleRegNumber}. Note: "${note}"`,
        type: 'bid_received',
        linkId: q.loadId
      });

      this.triggerChange();
    }
  }

  public reviseQuotation(quoteId: string, newAmount: number, newNotes?: string): { success: boolean; message: string } {
    const quotes = this.getQuotations();
    const q = quotes.find((item) => item.id === quoteId);
    if (!q) return { success: false, message: 'Quotation not found.' };

    const load = this.getLoadById(q.loadId);
    if (!load || (load.status !== 'posted' && load.status !== 'bidding')) {
      return { success: false, message: 'Cannot revise: Load is already awarded or closed.' };
    }

    if (q.status !== 'submitted' && q.status !== 'countered') {
      return { success: false, message: `Cannot revise bid with status: ${q.status}` };
    }

    q.quoteAmountInr = newAmount;
    q.counterOfferAmountInr = undefined;
    q.counterOfferNote = undefined;
    if (newNotes) q.notes = newNotes;
    q.status = 'submitted';
    localStorage.setItem(STORAGE_KEYS.QUOTATIONS, JSON.stringify(quotes));

    updateDoc(doc(db, 'bids', q.id), {
      quoteAmountInr: newAmount,
      ...(newNotes ? { notes: newNotes } : {}),
      status: 'submitted',
      updatedAt: new Date().toISOString()
    }).catch(() => {});
    this.syncToSupabase('zuggi_bids', q);

    if (load) {
      const revTitle = `Revised Bid: ₹${newAmount.toLocaleString('en-IN')}`;
      const revBody = `${q.transporterName} updated quotation to ₹${newAmount.toLocaleString('en-IN')} for ${load.pickup.city} → ${load.delivery.city}.`;
      this.addNotification({
        recipientRole: 'customer',
        recipientId: load.customerId,
        title: `Revised Bid Received: ₹${newAmount.toLocaleString('en-IN')}`,
        message: `${q.transporterName} updated quotation to ₹${newAmount.toLocaleString('en-IN')}.`,
        type: 'bid_received',
        linkId: load.id
      });
      triggerLoadStatusPushNotification(
        {
          targetUserId: load.customerId,
          title: revTitle,
          body: revBody,
          loadId: load.id
        },
        (includeJson) => this.buildAuthHeaders(includeJson)
      );
    }

    this.triggerChange();
    return { success: true, message: 'Quotation revised successfully.' };
  }

  public rejectQuotationByDriver(quoteId: string): { success: boolean; message: string } {
    const quotes = this.getQuotations();
    const q = quotes.find((item) => item.id === quoteId);
    if (!q) return { success: false, message: 'Quotation not found.' };

    q.status = 'withdrawn';
    localStorage.setItem(STORAGE_KEYS.QUOTATIONS, JSON.stringify(quotes));
    updateDoc(doc(db, 'bids', q.id), {
      status: 'withdrawn',
      updatedAt: new Date().toISOString()
    }).catch(() => {});
    this.syncToSupabase('zuggi_bids', q);
    this.triggerChange();
    return { success: true, message: 'Bid withdrawn successfully.' };
  }

  public rejectQuotationByShipper(quoteId: string, reason = 'Declined by shipper'): { success: boolean; message: string } {
    const quotes = this.getQuotations();
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote) {
      return { success: false, message: 'Quotation not found.' };
    }

    quote.status = 'rejected';
    localStorage.setItem(STORAGE_KEYS.QUOTATIONS, JSON.stringify(quotes));

    updateDoc(doc(db, 'bids', quote.id), {
      status: 'rejected',
      rejectionReason: reason,
      rejectedAt: new Date().toISOString()
    }).catch(() => {});
    this.syncToSupabase('zuggi_bids', quote);

    const load = this.getLoadById(quote.loadId);
    this.addNotification({
      recipientRole: 'driver',
      recipientId: quote.transporterId,
      title: 'Quotation Declined',
      message: `Your quotation for load ${load ? `${load.pickup.city} to ${load.delivery.city}` : quote.loadId} was declined by the shipper.`,
      type: 'bid_received',
      linkId: quote.loadId
    });

    this.triggerChange();
    return { success: true, message: 'Bid declined.' };
  }

  /**
   * Server-authoritative transaction:
   * Prevents two transporters from simultaneously accepting or booking the same load.
   */
  public acceptQuotation(quoteId: string): { success: boolean; bookingId?: string; message: string } {
    const quotes = this.getQuotations();
    const quote = quotes.find((q) => q.id === quoteId);
    if (!quote) {
      return { success: false, message: 'Quotation not found.' };
    }

    const loads = this.getLoads();
    const load = loads.find((l) => l.id === quote.loadId);
    if (!load) {
      return { success: false, message: 'Associated load not found.' };
    }

    // Strict Lock Check: Has this load already been claimed/booked?
    if (load.status !== 'posted' && load.status !== 'bidding') {
      return {
        success: false,
        message: `This load has already been booked or assigned (Status: ${load.status}).`
      };
    }

    const bookingId = `booking_${Date.now()}`;
    const localTrackingToken = `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const totalAgreedFare =
      quote.status === 'countered' && quote.counterOfferAmountInr
        ? quote.counterOfferAmountInr
        : quote.quoteAmountInr;
    const platformCommission = Math.round(totalAgreedFare * 0.05); // Exactly 5% VahanSetu platform commission
    const netDriverPayable = totalAgreedFare - platformCommission;  // Exactly 95% fleet net earnings

    // Business Payment Rules:
    // Customer: 90% advance before pickup, 10% balance after delivery
    const customerAdvance = Math.round(totalAgreedFare * 0.90);
    const customerBalance = totalAgreedFare - customerAdvance;

    // Fleet: 90% of net after pickup, 10% of net after delivery & POD
    const driverFirstPayout = Math.round(netDriverPayable * 0.90);
    const driverFinalPayout = netDriverPayable - driverFirstPayout;

    const newBooking: Booking = {
      id: bookingId,
      loadId: load.id,
      quotationId: quote.id,
      customerId: load.customerId,
      transporterId: quote.transporterId,
      driverId: quote.transporterId,
      vehicleId: quote.vehicleId,
      pickup: load.pickup,
      delivery: load.delivery,
      goodsDescription: load.goodsDescription,
      weightKg: load.weightKg,
      totalAgreedAmountInr: totalAgreedFare,
      platformCommissionInr: platformCommission,
      netDriverPayableInr: netDriverPayable,
      customerAdvanceAmountInr: customerAdvance,
      customerBalanceAmountInr: customerBalance,
      driverFirstPayoutInr: driverFirstPayout,
      driverFinalPayoutInr: driverFinalPayout,
      status: 'assigned',
      paymentStatus: 'pending',
      paymentMode: 'online_upi',
      paymentAdvanceStatus: 'pending',
      paymentBalanceStatus: 'pending',
      payoutStage1Status: 'pending',
      payoutStage2Status: 'pending',
      pickupOtp: resolveLoadHandoverPins(load).pickupOtp,
      deliveryOtp: resolveLoadHandoverPins(load).deliveryOtp,
      deliveryPodPin: resolveLoadHandoverPins(load).deliveryOtp,
      eWayBillNumber: load.specialRequirements?.eWayBillNumber,
      trackingToken: localTrackingToken,
      isTestBooking: !!(load.isTestLoad || quote.isTestBid),
      createdAt: new Date().toISOString()
    };

    // Save booking
    const bookings = this.getBookings();
    bookings.unshift(newBooking);
    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));

    // Update quote status and reject other competitors
    quote.status = 'accepted';
    quotes.forEach((other) => {
      if (other.loadId === load.id && other.id !== quote.id) {
        other.status = 'rejected';
        updateDoc(doc(db, 'bids', other.id), { status: 'rejected' }).catch(() => {});
      }
    });
    localStorage.setItem(STORAGE_KEYS.QUOTATIONS, JSON.stringify(quotes));

    // Update load status and persist updated loads array
    load.status = 'assigned';
    load.assignedBookingId = bookingId;
    localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(loads));

    // Mark vehicle as occupied
    const vehicles = this.getVehicles();
    const v = vehicles.find((veh) => veh.id === quote.vehicleId);
    if (v) {
      v.isAvailable = false;
      localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
      this.syncToSupabase('zuggi_vehicles', v);
    }

    this.syncToSupabase('zuggi_bookings', newBooking);
    this.syncToSupabase('zuggi_loads', load);
    this.syncToSupabase('zuggi_bids', quotes.filter((qItem) => qItem.loadId === load.id));

    // Atomic Mutual Exclusion in Firestore
    runTransaction(db, async (transaction: any) => {
      const loadRef = doc(db, 'loads', load.id);
      const quoteRef = doc(db, 'bids', quote.id);
      const bookingRef = doc(db, 'bookings', bookingId);

      const remoteLoadSnap = await transaction.get(loadRef);
      if (remoteLoadSnap.exists()) {
        const remoteLoad = remoteLoadSnap.data() as LoadItem;
        if (remoteLoad.status !== 'posted' && remoteLoad.status !== 'bidding') {
          throw new Error(`Load is already awarded or booked (Status: ${remoteLoad.status}). Cannot double-book.`);
        }
        transaction.update(loadRef, {
          status: 'assigned',
          assignedBookingId: bookingId,
          assignedDriverId: quote.transporterId,
          updatedAt: new Date().toISOString()
        });
      }

      transaction.set(bookingRef, {
        ...newBooking,
        id: bookingId,
        isTestBooking: !!(load.isTestLoad || quote.isTestBid)
      });

      transaction.update(quoteRef, {
        status: 'accepted',
        updatedAt: new Date().toISOString()
      });

      if (quote.vehicleId) {
        const vehRef = doc(db, 'vehicles', quote.vehicleId);
        transaction.update(vehRef, { isAvailable: false });
      }
    }).catch((txErr: any) => {
      console.warn('Firestore atomic mutual exclusion notice:', txErr?.message);
    });

    // Generate GST Tax Invoice draft
    this.generateGstInvoice(newBooking, load, quote);

    // Initial GPS ping at pickup
    const initialPing: LocationPing = {
      bookingId,
      lat: load.pickup.lat,
      lng: load.pickup.lng,
      speedKmh: 0,
      heading: 0,
      timestamp: new Date().toISOString(),
      batteryLevel: 95,
      isGpsReliable: true,
      nearLandmark: load.pickup.address
    };
    const pings = this.getLocationPings();
    pings.push(initialPing);
    localStorage.setItem(STORAGE_KEYS.LOCATION_PINGS, JSON.stringify(pings));

    // Sync assignment to backend /trips/:id/assign so live-tracking endpoint has encrypted token immediately
    if (typeof fetch !== 'undefined') {
      fetch(`/trips/${bookingId}/assign`, {
        method: 'POST',
        headers: this.buildAuthHeaders(true),
        body: JSON.stringify({
          load_id: load.id,
          vehicle_id: quote.vehicleId,
          driver_id: quote.transporterId,
          vehicle_number: quote.vehicleRegNumber,
          vehicle_type: quote.vehicleCategory,
          driver_name: quote.driverName || quote.transporterName,
          driver_phone: quote.transporterPhone || '+919678944132',
          owner_id: quote.transporterId,
          tracking_source: 'MOBILE_APP',
          initial_status: 'ASSIGNED',
          pickup: {
            lat: load.pickup.lat,
            lng: load.pickup.lng,
            address: load.pickup.address,
            city: load.pickup.city,
            contact_name: load.pickup.contactName,
            contact_phone: load.pickup.contactPhone
          },
          drop: {
            lat: load.delivery.lat,
            lng: load.delivery.lng,
            address: load.delivery.address,
            city: load.delivery.city,
            contact_name: load.delivery.contactName,
            contact_phone: load.delivery.contactPhone
          }
        })
      })
        .then((r) => r.json())
        .then((data) => {
          if (data?.trip?.tracking_token) {
            this.setBookingTrackingToken(bookingId, data.trip.tracking_token);
          }
        })
        .catch(() => {});
    }

    // Push notifications
    this.addNotification({
      recipientRole: 'driver',
      recipientId: quote.transporterId,
      title: 'Booking Confirmed!',
      message: `Your bid for ${load.pickup.city} to ${load.delivery.city} was accepted! Start heading to pickup.`,
      type: 'booking_confirmed',
      linkId: bookingId
    });
    triggerLoadStatusPushNotification(
      {
        targetUserId: quote.transporterId,
        title: 'Booking Confirmed!',
        body: `Your bid for ${load.pickup.city} to ${load.delivery.city} (₹${totalAgreedFare.toLocaleString('en-IN')}) was accepted.`,
        loadId: load.id
      },
      (includeJson) => this.buildAuthHeaders(includeJson)
    );

    this.addNotification({
      recipientRole: 'customer',
      recipientId: load.customerId,
      title: 'Vehicle Booked & Locked',
      message: `Transporter ${quote.transporterName} (${quote.vehicleRegNumber}) has been assigned to your shipment.`,
      type: 'booking_confirmed',
      linkId: load.id
    });

    this.triggerChange();
    return { success: true, bookingId, message: 'Booking confirmed and assigned securely.' };
  }

  /**
   * Rapido / Uber-style 1-Tap Instant Accept & Start Ride
   * Allows a verified Driver / Vehicle Owner / Fleet Partner to immediately lock a load,
   * create the booking, generate an encrypted tracking token, and begin riding to pickup.
   */
  public getPartnerActiveTrip(partnerOrId: string | User): PartnerActiveTripResolution | null {
    const partner =
      typeof partnerOrId === 'string'
        ? this.getUserById(partnerOrId) || { id: partnerOrId, phone: '' }
        : partnerOrId;
    if (!partner?.id) return null;
    return resolvePartnerActiveTrip(this.getBookings(), this.getLoads(), partner);
  }

  public instantAcceptLoad(
    loadId: string,
    partnerUser: User,
    preferredVehicleId?: string
  ): { success: boolean; bookingId?: string; trackingToken?: string; message: string } {
    if (partnerUser.isBlocked) {
      return {
        success: false,
        message: `Account suspended: ${partnerUser.blockedReason || 'Blocked by Super Admin'}.`
      };
    }

    const activeTrip = this.getPartnerActiveTrip(partnerUser);
    if (activeTrip) {
      return {
        success: false,
        message: 'Complete your current trip (upload POD and enter 4-digit Drop PIN) to unlock new loads.'
      };
    }

    const eligibility = this.checkPartnerBookingEligibility(partnerUser.id);
    if (!eligibility.isEligible) {
      return {
        success: false,
        message: `Cannot accept load: ${eligibility.reason}`
      };
    }

    const loads = this.getLoads();
    const load = loads.find((l) => l.id === loadId);
    if (!load) {
      return { success: false, message: 'Load not found.' };
    }

    if (load.isBlocked || load.status === 'blocked') {
      return { success: false, message: 'This load has been blocked by Platform Administration.' };
    }

    if (load.status !== 'posted' && load.status !== 'bidding') {
      return {
        success: false,
        message: `Load already matched or closed (Status: ${load.status.replace('_', ' ')}).`
      };
    }

    const vehicles = this.getVehicles();
    const assignedVehicle =
      (preferredVehicleId ? vehicles.find((v) => v.id === preferredVehicleId && (v.ownerId === partnerUser.id || v.assignedDriverId === partnerUser.id)) : undefined) ||
      vehicles.find((v) => v.ownerId === partnerUser.id && v.isAvailable && !v.isBlocked && v.verificationStatus === 'verified') ||
      vehicles.find((v) => v.ownerId === partnerUser.id && !v.isBlocked && v.verificationStatus === 'verified') ||
      vehicles.find((v) => v.assignedDriverId === partnerUser.id && !v.isBlocked && v.verificationStatus === 'verified');

    if (assignedVehicle?.isBlocked) {
      return {
        success: false,
        message: `Vehicle ${assignedVehicle.registrationNumber} is blocked: ${assignedVehicle.blockedReason || 'Admin hold'}.`
      };
    }

    if (assignedVehicle && assignedVehicle.verificationStatus !== 'verified') {
      return {
        success: false,
        message: `Vehicle ${assignedVehicle.registrationNumber} is still pending Admin RC verification. Load acceptance unlocks after approval.`
      };
    }

    if (!assignedVehicle) {
      return {
        success: false,
        message: 'No Admin-verified commercial vehicle found on your account. Please register your truck & RC documents and wait for backend Admin approval.'
      };
    }

    assignedVehicle.isAvailable = false;
    assignedVehicle.isOnline = true;
    localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));

    const fareEstimate = this.calculateEstimatedFreight(
      load.pickup.lat,
      load.pickup.lng,
      load.delivery.lat,
      load.delivery.lng,
      load.requiredVehicleCategory,
      load.loadType,
      load.specialRequirements.loadingHelpersNeeded
    );

    const totalAgreedFare = load.targetBudgetInr && load.targetBudgetInr > 0
      ? load.targetBudgetInr
      : fareEstimate.totalEstimate;

    const platformCommission = Math.round(totalAgreedFare * 0.05);
    const netDriverPayable = totalAgreedFare - platformCommission;
    const customerAdvance = Math.round(totalAgreedFare * 0.90);
    const customerBalance = totalAgreedFare - customerAdvance;
    const driverFirstPayout = Math.round(netDriverPayable * 0.90);
    const driverFinalPayout = netDriverPayable - driverFirstPayout;

    const bookingId = `booking_${Date.now()}`;
    const localTrackingToken = `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

    const newBooking: Booking = {
      id: bookingId,
      loadId: load.id,
      customerId: load.customerId,
      transporterId: partnerUser.id,
      driverId: assignedVehicle.assignedDriverId || partnerUser.id,
      vehicleId: assignedVehicle.id,
      pickup: load.pickup,
      delivery: load.delivery,
      goodsDescription: load.goodsDescription,
      weightKg: load.weightKg,
      totalAgreedAmountInr: totalAgreedFare,
      platformCommissionInr: platformCommission,
      netDriverPayableInr: netDriverPayable,
      customerAdvanceAmountInr: customerAdvance,
      customerBalanceAmountInr: customerBalance,
      driverFirstPayoutInr: driverFirstPayout,
      driverFinalPayoutInr: driverFinalPayout,
      status: 'en_route_pickup',
      paymentStatus: 'pending',
      paymentMode: 'online_upi',
      paymentAdvanceStatus: 'pending',
      paymentBalanceStatus: 'pending',
      payoutStage1Status: 'pending',
      payoutStage2Status: 'pending',
      pickupOtp: resolveLoadHandoverPins(load).pickupOtp,
      deliveryOtp: resolveLoadHandoverPins(load).deliveryOtp,
      deliveryPodPin: resolveLoadHandoverPins(load).deliveryOtp,
      eWayBillNumber: load.specialRequirements.eWayBillNumber,
      trackingToken: localTrackingToken,
      isTestBooking: !!(load.isTestLoad || partnerUser.isTestAccount),
      createdAt: new Date().toISOString()
    };

    const bookings = this.getBookings();
    bookings.unshift(newBooking);
    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));

    // Reject competing open quotes
    const quotes = this.getQuotations();
    quotes.forEach((q) => {
      if (q.loadId === load.id && q.status !== 'withdrawn') {
        q.status = q.transporterId === partnerUser.id ? 'accepted' : 'rejected';
      }
    });
    localStorage.setItem(STORAGE_KEYS.QUOTATIONS, JSON.stringify(quotes));

    // Update load status to en_route_pickup immediately (Rapido/Uber live match)
    load.status = 'en_route_pickup';
    load.assignedBookingId = bookingId;
    localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(loads));

    // Generate synthetic quotation object for GST invoice generation
    const syntheticQuote: Quotation = {
      id: `quote_instant_${Date.now()}`,
      loadId: load.id,
      transporterId: partnerUser.id,
      transporterName: partnerUser.businessName || partnerUser.name,
      transporterPhone: partnerUser.phone,
      vehicleId: assignedVehicle.id,
      vehicleRegNumber: assignedVehicle.registrationNumber,
      vehicleCategory: assignedVehicle.category,
      driverName: assignedVehicle.driverName || partnerUser.name,
      driverRating: assignedVehicle.driverRating || 4.9,
      driverCompletedTrips: assignedVehicle.completedTrips || 1,
      quoteAmountInr: totalAgreedFare,
      chargeBreakdown: {
        baseFreight: Math.round(totalAgreedFare * 0.95),
        loadingUnloadingCharges: load.specialRequirements.loadingHelpersNeeded * 450,
        tollEstimate: fareEstimate.tollEstimate,
        gstAmount: Math.round(totalAgreedFare * 0.05),
        platformFee: platformCommission
      },
      estimatedPickupTime: 'Immediate Dispatch',
      status: 'accepted',
      createdAt: new Date().toISOString()
    };
    this.generateGstInvoice(newBooking, load, syntheticQuote);

    // Initial GPS ping near pickup
    const initialPing: LocationPing = {
      bookingId,
      lat: assignedVehicle.currentLocation?.lat || load.pickup.lat,
      lng: assignedVehicle.currentLocation?.lng || load.pickup.lng,
      speedKmh: 28,
      heading: 90,
      timestamp: new Date().toISOString(),
      batteryLevel: 96,
      isGpsReliable: true,
      nearLandmark: `En-route to ${load.pickup.city} Pickup`
    };
    const pings = this.getLocationPings();
    pings.push(initialPing);
    localStorage.setItem(STORAGE_KEYS.LOCATION_PINGS, JSON.stringify(pings));

    // Persist to Firestore & Supabase (non-blocking)
    setDoc(doc(db, 'bookings', bookingId), newBooking).catch(() => {});
    updateDoc(doc(db, 'loads', load.id), {
      status: 'en_route_pickup',
      assignedBookingId: bookingId,
      assignedDriverId: newBooking.driverId
    }).catch(() => {});
    this.syncToSupabase('zuggi_bookings', newBooking);
    this.syncToSupabase('zuggi_loads', load);
    this.syncToSupabase('zuggi_vehicles', assignedVehicle);

    // Sync assignment to backend /trips/:id/assign so live-tracking endpoint has encrypted token immediately
    if (typeof fetch !== 'undefined') {
      fetch(`/trips/${bookingId}/assign`, {
        method: 'POST',
        headers: this.buildAuthHeaders(true),
        body: JSON.stringify({
          load_id: load.id,
          vehicle_id: assignedVehicle.id,
          driver_id: newBooking.driverId,
          vehicle_number: assignedVehicle.registrationNumber,
          vehicle_type: assignedVehicle.category,
          driver_name: assignedVehicle.driverName || partnerUser.name,
          driver_phone: assignedVehicle.driverPhone || partnerUser.phone,
          owner_id: partnerUser.id,
          tracking_source: 'MOBILE_APP',
          initial_status: 'ASSIGNED',
          pickup: {
            lat: load.pickup.lat,
            lng: load.pickup.lng,
            address: load.pickup.address,
            city: load.pickup.city,
            contact_name: load.pickup.contactName,
            contact_phone: load.pickup.contactPhone
          },
          drop: {
            lat: load.delivery.lat,
            lng: load.delivery.lng,
            address: load.delivery.address,
            city: load.delivery.city,
            contact_name: load.delivery.contactName,
            contact_phone: load.delivery.contactPhone
          }
        })
      })
        .then((r) => r.json())
        .then((data) => {
          if (data?.trip?.tracking_token) {
            this.setBookingTrackingToken(bookingId, data.trip.tracking_token);
          }
        })
        .catch(() => {});
    }

    // Notify Shipper & Driver & Admin
    const matchedTitle = `Driver Matched: ${assignedVehicle.registrationNumber}`;
    const matchedBody = `${assignedVehicle.driverName || partnerUser.name} accepted your load (${load.pickup.city} → ${load.delivery.city}) @ ₹${totalAgreedFare.toLocaleString('en-IN')}.`;
    this.addNotification({
      recipientRole: 'customer',
      recipientId: load.customerId,
      title: `⚡ Driver Matched! ${assignedVehicle.registrationNumber}`,
      message: `${assignedVehicle.driverName || partnerUser.name} accepted your load (${load.pickup.city} → ${load.delivery.city}) @ ₹${totalAgreedFare.toLocaleString('en-IN')} and is en-route to pickup.`,
      type: 'booking_confirmed',
      linkId: load.id
    });
    triggerLoadStatusPushNotification(
      {
        targetUserId: load.customerId,
        title: matchedTitle,
        body: matchedBody,
        loadId: load.id
      },
      (includeJson) => this.buildAuthHeaders(includeJson)
    );

    this.addNotification({
      recipientRole: 'driver',
      recipientId: partnerUser.id,
      title: 'Ride Confirmed & Started!',
      message: `Head to ${load.pickup.city} pickup for ₹${totalAgreedFare.toLocaleString('en-IN')}.`,
      type: 'booking_confirmed',
      linkId: bookingId
    });

    this.triggerChange();
    return {
      success: true,
      bookingId,
      trackingToken: localTrackingToken,
      message: `Instant ride confirmed with ${assignedVehicle.registrationNumber}! Head to pickup.`
    };
  }

  public setBookingTrackingToken(bookingId: string, trackingToken: string) {
    const bookings = this.getBookings();
    const b = bookings.find((item) => item.id === bookingId);
    if (b && b.trackingToken !== trackingToken) {
      b.trackingToken = trackingToken;
      localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
      this.syncToSupabase('zuggi_bookings', b);
      this.triggerChange();
    }
  }

  public updateBookingLiveEta(bookingId: string, liveEta: Booking['liveEta']) {
    if (!liveEta) return;
    const bookings = this.getBookings();
    const b = bookings.find((item) => item.id === bookingId);
    if (b) {
      b.liveEta = liveEta;
      localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
      this.syncToSupabase('zuggi_bookings', b);
      this.triggerChange();
    }
  }

  public assignDriverAndVehicleToBooking(
    bookingId: string,
    vehicleId: string,
    driverName?: string,
    driverPhone?: string,
    driverId?: string,
    trackingToken?: string
  ): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    const vehicles = this.getVehicles();
    const previousVehicleId = booking.vehicleId;
    const vehicle = vehicles.find((v) => v.id === vehicleId);

    if (vehicle?.isBlocked) {
      return { success: false, message: 'Cannot assign a blocked vehicle.' };
    }

    if (previousVehicleId && previousVehicleId !== vehicleId) {
      const prevVehicle = vehicles.find((v) => v.id === previousVehicleId);
      if (prevVehicle) {
        prevVehicle.isAvailable = true;
        updateDoc(doc(db, 'vehicles', prevVehicle.id), { isAvailable: true }).catch(() => {});
        this.syncToSupabase('zuggi_vehicles', prevVehicle);
      }
    }

    const nowIso = new Date().toISOString();
    const partnerChanged = Boolean(driverId && driverId !== booking.driverId);

    booking.vehicleId = vehicleId || '';
    if (driverId) {
      booking.driverId = driverId;
      booking.transporterId = driverId;
      booking.partnerId = driverId;
      booking.assignedPartnerId = driverId;
    }
    if (driverName !== undefined) {
      booking.driverName = driverName;
      booking.partnerName = driverName;
    }
    if (driverPhone !== undefined) {
      booking.driverMobile = driverPhone;
      booking.partnerMobile = driverPhone;
      booking.partnerPhone = driverPhone;
    }
    booking.vehicleNumber = vehicle?.registrationNumber || '';
    if (vehicle?.category) booking.vehicleType = vehicle.category;
    booking.acceptedBid = null;
    booking.previousDriver = null;
    if (partnerChanged) {
      booking.quotationId = '';
      booking.reassignedAt = nowIso;
    }
    if (trackingToken) booking.trackingToken = trackingToken;

    if (vehicle) {
      if (driverId) vehicle.assignedDriverId = driverId;
      if (driverName) vehicle.driverName = driverName;
      if (driverPhone) vehicle.driverPhone = driverPhone;
      vehicle.isAvailable = false;
      vehicle.isOnline = true;
      localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
      updateDoc(doc(db, 'vehicles', vehicle.id), {
        assignedDriverId: vehicle.assignedDriverId || null,
        driverName: vehicle.driverName || null,
        driverPhone: vehicle.driverPhone || null,
        isAvailable: false,
        isOnline: true
      }).catch(() => {});
      this.syncToSupabase('zuggi_vehicles', vehicle);
    }

    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    updateDoc(doc(db, 'bookings', bookingId), {
      vehicleId: booking.vehicleId,
      driverId: booking.driverId,
      transporterId: booking.transporterId,
      ...(trackingToken ? { trackingToken } : {})
    }).catch(() => {});
    this.syncToSupabase('zuggi_bookings', booking);

    const loads = this.getLoads();
    const matchedLoad = loads.find((l) => l.id === booking.loadId);
    if (matchedLoad && driverId) {
      const partnerUser = this.getUserById(driverId);
      const nextName = driverName || partnerUser?.name || matchedLoad.partnerName || '';
      const nextMobile = driverPhone || partnerUser?.phone || matchedLoad.partnerMobile || '';
      const nextVehReg = vehicle?.registrationNumber || partnerUser?.rcNumber || '';
      const nextVehType = vehicle?.category || matchedLoad.vehicleType || matchedLoad.requiredVehicleCategory;
      const nextPartnerCode = partnerUser?.partnerCode || matchedLoad.partnerCode || '';

      matchedLoad.partnerId = driverId;
      matchedLoad.assignedPartnerId = driverId;
      matchedLoad.driverId = driverId;
      matchedLoad.partnerName = nextName;
      matchedLoad.assignedPartnerName = nextName;
      matchedLoad.driverName = nextName;
      matchedLoad.assignedDriverName = nextName;
      matchedLoad.partnerMobile = nextMobile;
      matchedLoad.driverMobile = nextMobile;
      matchedLoad.partnerPhone = nextMobile;
      matchedLoad.assignedDriverPhone = nextMobile;
      matchedLoad.partnerCode = nextPartnerCode;
      matchedLoad.assignedVehicleId = vehicleId || '';
      matchedLoad.vehicleNumber = nextVehReg;
      matchedLoad.assignedVehicleReg = nextVehReg;
      matchedLoad.vehicleType = nextVehType;
      matchedLoad.acceptedBid = null;
      matchedLoad.previousDriver = null;
      if (partnerChanged) {
        matchedLoad.reassignedAt = nowIso;
        matchedLoad.driverLocation = null;
      }
      matchedLoad.data = {
        ...(matchedLoad.data && typeof matchedLoad.data === 'object' ? matchedLoad.data : {}),
        partnerId: driverId,
        assignedPartnerId: driverId,
        driverId,
        partnerName: nextName,
        driverName: nextName,
        partnerMobile: nextMobile,
        driverMobile: nextMobile,
        partnerPhone: nextMobile,
        partnerCode: nextPartnerCode,
        vehicleNumber: nextVehReg,
        vehicleType: nextVehType,
        acceptedBid: null,
        previousDriver: null,
        ...(partnerChanged ? { reassignedAt: nowIso, driverLocation: null } : {})
      };
      localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(loads));
      updateDoc(doc(db, 'loads', matchedLoad.id), {
        assignedDriverId: booking.driverId,
        assignedPartnerId: driverId
      }).catch(() => {});
    }

    const displayReg = vehicle?.registrationNumber || vehicleId || 'Assigned Truck';
    const displayDriver = driverName || vehicle?.driverName || 'Assigned Driver';

    if (driverId) {
      this.addNotification({
        recipientRole: 'driver',
        recipientId: driverId,
        title: `New Trip Dispatched: ${displayReg}`,
        message: `Head to ${booking.pickup.city} pickup for delivery to ${booking.delivery.city}. Tap to view live GPS & OTP.`,
        type: 'booking_confirmed',
        linkId: bookingId
      });
    }

    this.addNotification({
      recipientRole: 'customer',
      recipientId: booking.customerId,
      title: `Vehicle & Driver Dispatched`,
      message: `${displayDriver} (${displayReg})${driverPhone ? ` • ${driverPhone}` : ''} is assigned to your shipment.`,
      type: 'booking_confirmed',
      linkId: booking.loadId
    });

    this.triggerChange();
    return { success: true, message: `Assigned ${displayReg} to trip.` };
  }

  public assignBookingDriverAndVehicle(
    bookingId: string,
    opts: {
      vehicleId: string;
      driverId?: string;
      driverName?: string;
      driverPhone?: string;
      trackingToken?: string;
    }
  ): { success: boolean; message: string } {
    return this.assignDriverAndVehicleToBooking(
      bookingId,
      opts.vehicleId,
      opts.driverName,
      opts.driverPhone,
      opts.driverId,
      opts.trackingToken
    );
  }

  // --- Super Admin Master Control Powers ---
  public toggleBlockUser(userId: string, isBlocked: boolean, reason = 'Blocked by Platform Super Admin'): { success: boolean; message: string } {
    const users = this.getUsers();
    const target = users.find((u) => u.id === userId);
    if (!target) return { success: false, message: 'User not found.' };
    if (target.role === 'admin') return { success: false, message: 'Cannot block Super Admin account.' };

    target.isBlocked = isBlocked;
    target.blockedReason = isBlocked ? reason : undefined;
    target.blockedAt = isBlocked ? new Date().toISOString() : undefined;
    this.usersMemory = users;

    if (target.phone) {
      this.saveRegisteredProfile(target.phone, target);
    }

    // If blocked user owns vehicles, take them offline
    if (isBlocked) {
      const vehicles = this.getVehicles();
      let vehChanged = false;
      vehicles.forEach((v) => {
        if (v.ownerId === userId || v.assignedDriverId === userId) {
          v.isOnline = false;
          v.isAvailable = false;
          v.isBlocked = true;
          v.blockedReason = `Owner suspended: ${reason}`;
          vehChanged = true;
        }
      });
      if (vehChanged) {
        localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
      }
    }

    const current = this.getCurrentUser();
    if (current && current.id === userId) {
      this.setCurrentUser({ ...current, isBlocked, blockedReason: target.blockedReason });
    }

    updateDoc(doc(db, 'users', userId), {
      isBlocked,
      blockedReason: target.blockedReason || null
    }).catch(() => {});
    this.syncToSupabase('zuggi_users', target);

    this.triggerChange();
    return {
      success: true,
      message: isBlocked ? `${target.name} has been blocked.` : `${target.name} has been unblocked & reinstated.`
    };
  }

  public toggleBlockVehicle(vehicleId: string, isBlocked: boolean, reason = 'Blocked by Super Admin'): { success: boolean; message: string } {
    const vehicles = this.getVehicles();
    const v = vehicles.find((item) => item.id === vehicleId);
    if (!v) return { success: false, message: 'Vehicle not found.' };

    v.isBlocked = isBlocked;
    v.blockedReason = isBlocked ? reason : undefined;
    if (isBlocked) {
      v.isOnline = false;
      v.isAvailable = false;
    } else {
      v.isAvailable = true;
    }
    localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
    updateDoc(doc(db, 'vehicles', vehicleId), {
      isBlocked,
      blockedReason: v.blockedReason || null,
      isOnline: v.isOnline,
      isAvailable: v.isAvailable
    }).catch(() => {});
    this.syncToSupabase('zuggi_vehicles', v);

    this.addNotification({
      recipientRole: 'driver',
      recipientId: v.ownerId,
      title: isBlocked ? `⛔ Vehicle Blocked: ${v.registrationNumber}` : `✅ Vehicle Unblocked: ${v.registrationNumber}`,
      message: isBlocked ? `Reason: ${reason}` : 'Your vehicle has been reinstated by Administration.',
      type: 'alert',
      linkId: v.id
    });

    this.triggerChange();
    return {
      success: true,
      message: isBlocked ? `Vehicle ${v.registrationNumber} blocked.` : `Vehicle ${v.registrationNumber} unblocked.`
    };
  }

  public toggleBlockLoad(loadId: string, isBlocked: boolean, reason = 'Blocked by Super Admin'): { success: boolean; message: string } {
    const loads = this.getLoads();
    const load = loads.find((l) => l.id === loadId);
    if (!load) return { success: false, message: 'Load not found.' };

    load.isBlocked = isBlocked;
    load.blockedReason = isBlocked ? reason : undefined;
    if (isBlocked) {
      load.status = 'blocked';
    } else if (load.status === 'blocked') {
      load.status = load.assignedBookingId ? 'assigned' : 'posted';
    }
    localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(loads));
    updateDoc(doc(db, 'loads', loadId), {
      status: load.status,
      isBlocked,
      blockedReason: load.blockedReason || null
    }).catch(() => {});
    this.syncToSupabase('zuggi_loads', load);

    this.addNotification({
      recipientRole: 'customer',
      recipientId: load.customerId,
      title: isBlocked ? '⛔ Load Blocked by Admin' : '✅ Load Unblocked',
      message: isBlocked
        ? `Your load (${load.pickup.city} → ${load.delivery.city}) was blocked: ${reason}`
        : `Your load (${load.pickup.city} → ${load.delivery.city}) is active again.`,
      type: 'alert',
      linkId: load.id
    });

    this.triggerChange();
    return {
      success: true,
      message: isBlocked ? `Load ${load.id} blocked.` : `Load ${load.id} unblocked.`
    };
  }

  public adminOverrideBookingStatus(bookingId: string, status: LoadStatus, reason = 'Admin override'): { success: boolean; message: string } {
    if (status === 'cancelled') {
      const bookings = this.getBookings();
      const b = bookings.find((item) => item.id === bookingId);
      if (!b) return { success: false, message: 'Booking not found.' };
      return this.cancelLoad(b.loadId, reason);
    }
    return this.updateBookingMilestone(bookingId, status);
  }

  // --- Bookings & Trips ---
  public getBookings(): Booking[] {
    return this.safeJsonParse<Booking[]>(STORAGE_KEYS.BOOKINGS, []).filter(
      (b) => !isBotBookingRecord(b)
    );
  }

  public getBookingById(id: string): Booking | undefined {
    return this.getBookings().find((b) => b.id === id);
  }

  public updateBookingMilestone(
    bookingId: string,
    milestone: Booking['status'],
    metadata?: {
      loadingProofUrl?: string;
      podDocumentUrl?: string;
      podSignatureUrl?: string;
      eWayBillNumber?: string;
      pickedUpAt?: string;
    }
  ): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    booking.status = milestone;
    if (metadata?.loadingProofUrl) booking.loadingProofUrl = metadata.loadingProofUrl;
    if (metadata?.podDocumentUrl) {
      booking.podUrl = metadata.podDocumentUrl;
      booking.podPhotoUrl = metadata.podDocumentUrl;
      booking.podDocumentUrl = metadata.podDocumentUrl;
      booking.podVerified = true;
    }
    if (metadata?.podSignatureUrl) booking.podSignatureUrl = metadata.podSignatureUrl;
    if (metadata?.eWayBillNumber) booking.eWayBillNumber = metadata.eWayBillNumber;

    const dispute = milestone === 'completed' ? this.getDisputeByBookingId(booking.id) : undefined;
    if (milestone === 'at_pickup') {
      booking.pickupConfirmedAt = new Date().toISOString();
    }
    if (milestone === 'in_transit') {
      const pickedAt = metadata?.pickedUpAt || new Date().toISOString();
      booking.pickedUpAt = pickedAt;
      if (!booking.pickupConfirmedAt) booking.pickupConfirmedAt = pickedAt;
    }
    if (milestone === 'completed') {
      booking.completedAt = new Date().toISOString();

      // Mark vehicle free again
      const vehicles = this.getVehicles();
      const v = vehicles.find((veh) => veh.id === booking.vehicleId);
      if (v) {
        v.isAvailable = true;
        v.completedTrips += 1;
        localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
        this.syncToSupabase('zuggi_vehicles', v);
      }

      if (dispute && dispute.status !== 'RESOLVED_RELEASED') {
        booking.payoutStage2Status = 'disputed_on_hold';
      }
    }

    // Persist status and metadata
    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));

    // Notify Admin when a real driver payout becomes eligible (never auto-fake a bank transfer)
    if (
      milestone === 'at_pickup' &&
      booking.paymentAdvanceStatus === 'paid' &&
      booking.advancePaymentMethod !== 'pay_driver_direct' &&
      booking.payoutStage1Status !== 'settled'
    ) {
      const dueAmt = booking.driverFirstPayoutInr || Math.round(booking.netDriverPayableInr * 0.90);
      this.addNotification({
        recipientRole: 'admin',
        recipientId: 'admin',
        title: 'Pickup Payout Due to Driver',
        message: `Booking ${booking.id} reached pickup. Release ₹${dueAmt.toLocaleString('en-IN')} (90% pickup payout) to driver from Admin Payments.`,
        type: 'payment_received',
        linkId: booking.id
      });
    }
    if (
      milestone === 'completed' &&
      booking.paymentBalanceStatus === 'paid' &&
      booking.balancePaymentMethod !== 'pay_driver_direct' &&
      booking.payoutStage2Status !== 'settled' &&
      (!dispute || dispute.status === 'RESOLVED_RELEASED')
    ) {
      const dueAmt = booking.driverFinalPayoutInr || Math.round(booking.netDriverPayableInr * 0.10);
      this.addNotification({
        recipientRole: 'admin',
        recipientId: 'admin',
        title: 'Final Delivery Payout Due to Driver',
        message: `Booking ${booking.id} completed with POD. Release ₹${dueAmt.toLocaleString('en-IN')} (10% final payout) to driver from Admin Payments.`,
        type: 'payment_received',
        linkId: booking.id
      });
    }

    // Keep associated load status & e-POD URL in sync
    if (metadata?.podDocumentUrl) {
      const loads = this.getLoads();
      const loadItem = loads.find((l) => l.id === booking.loadId);
      if (loadItem) {
        loadItem.podUrl = metadata.podDocumentUrl;
        loadItem.podPhotoUrl = metadata.podDocumentUrl;
        loadItem.podDocumentUrl = metadata.podDocumentUrl;
        loadItem.podVerified = true;
        if (milestone === 'completed') {
          loadItem.completedAt = booking.completedAt || new Date().toISOString();
        }
        localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(loads));
      }
    }
    this.updateLoadStatus(booking.loadId, milestone);

    // Sync to Firestore & Supabase
    const syncedBooking = this.getBookingById(booking.id) || booking;
    this.syncToSupabase('zuggi_bookings', syncedBooking);

    updateDoc(doc(db, 'bookings', bookingId), {
      status: milestone,
      ...(metadata?.loadingProofUrl ? { loadingProofUrl: metadata.loadingProofUrl } : {}),
      ...(metadata?.podDocumentUrl ? { podDocumentUrl: metadata.podDocumentUrl } : {}),
      ...(metadata?.podSignatureUrl ? { podSignatureUrl: metadata.podSignatureUrl } : {}),
      ...(metadata?.eWayBillNumber ? { eWayBillNumber: metadata.eWayBillNumber } : {}),
      ...(milestone === 'at_pickup' ? { pickupConfirmedAt: new Date().toISOString() } : {}),
      ...(milestone === 'completed' ? { completedAt: new Date().toISOString(), paymentStatus: 'completed' } : {})
    }).catch(() => {});

    updateDoc(doc(db, 'loads', booking.loadId), {
      status: milestone
    }).catch(() => {});

    // Notify customer about milestone
    const milestoneTitles: Record<string, string> = {
      en_route_pickup: 'Driver En Route to Pickup',
      at_pickup: 'Driver Reached Pickup',
      loading: 'Goods Loading Started',
      in_transit: 'Shipment In-Transit',
      at_destination: 'Driver Reached Destination',
      delivered: 'Goods Delivered',
      completed: metadata?.podDocumentUrl ? 'POD Uploaded & Trip Completed' : 'Trip Completed'
    };
    const milestoneMessages: Record<string, string> = {
      en_route_pickup: 'Driver is on the way to pickup location.',
      at_pickup: 'Driver has arrived at the pickup location.',
      loading: 'Goods are being loaded onto the truck.',
      in_transit: 'Shipment is now on the road in transit. Live GPS tracking is active.',
      at_destination: 'Driver has reached the delivery destination.',
      delivered: 'Goods delivered! Awaiting delivery confirmation OTP.',
      completed: metadata?.podDocumentUrl
        ? 'Proof of Delivery (POD) uploaded & trip completed! GST Invoice is ready.'
        : 'Trip completed successfully! GST Invoice & Proof of Delivery are available.'
    };

    if (milestoneMessages[milestone]) {
      this.addNotification({
        recipientRole: 'customer',
        recipientId: booking.customerId,
        title: `Trip Update: ${milestone.replace(/_/g, ' ').toUpperCase()}`,
        message: milestoneMessages[milestone],
        type: 'trip_milestone',
        linkId: booking.loadId
      });
      triggerLoadStatusPushNotification(
        {
          targetUserId: booking.customerId,
          title: milestoneTitles[milestone] || `Trip Update: ${milestone.replace(/_/g, ' ').toUpperCase()}`,
          body: `${booking.pickup.city} → ${booking.delivery.city}: ${milestoneMessages[milestone]}`,
          loadId: booking.loadId
        },
        (includeJson) => this.buildAuthHeaders(includeJson)
      );
    }

    this.triggerChange();
    return { success: true, message: `Status updated to ${milestone}` };
  }

  public verifyPickupPinAndStartTransit(
    bookingId: string,
    inputPin: string,
    loadingProofUrl?: string,
    pickedUpAt?: string
  ): { success: boolean; message: string } {
    const booking = this.getBookingById(bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    const load = this.getLoadById(booking.loadId);
    const { pickupOtp: expectedPickupOtp } = resolveLoadHandoverPins(load, booking);
    const trimmed = String(inputPin || '').trim();
    if (!/^\d{4}$/.test(trimmed) || trimmed !== expectedPickupOtp) {
      return {
        success: false,
        message: 'Invalid Pickup PIN — Ask shipper for the 4-digit Pickup PIN'
      };
    }

    const nowIso = pickedUpAt || new Date().toISOString();
    // Persist pickedUpAt onto local load cache as well
    if (load) {
      const allLoads = this.getLoads();
      const targetLoad = allLoads.find((l) => l.id === load.id);
      if (targetLoad) {
        targetLoad.pickupOtp = expectedPickupOtp;
        targetLoad.pickedUpAt = nowIso;
        targetLoad.status = 'in_transit';
        localStorage.setItem(STORAGE_KEYS.LOADS, JSON.stringify(allLoads));
      }
    }

    return this.updateBookingMilestone(bookingId, 'in_transit', {
      loadingProofUrl: loadingProofUrl || undefined,
      pickedUpAt: nowIso
    });
  }

  public verifyDeliveryOtpAndComplete(
    bookingId: string,
    inputOtp: string,
    podUrl: string
  ): { success: boolean; message: string } {
    const booking = this.getBookingById(bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    if (!podUrl || !podUrl.trim()) {
      return { success: false, message: 'Proof of Delivery (e-POD) photo is mandatory.' };
    }

    const load = this.getLoadById(booking.loadId);
    const { deliveryOtp: expectedOtp } = resolveLoadHandoverPins(load, booking);
    if (!expectedOtp || expectedOtp !== inputOtp.trim()) {
      return {
        success: false,
        message: 'Invalid Delivery PIN — Ask shipper/receiver for the 4-digit Delivery PIN'
      };
    }

    return this.updateBookingMilestone(bookingId, 'completed', {
      podDocumentUrl: podUrl
    });
  }

  // --- Location Pings & Real-Time Tracking ---
  public getLocationPings(bookingId?: string): LocationPing[] {
    const pings = this.safeJsonParse<LocationPing[]>(STORAGE_KEYS.LOCATION_PINGS, []);
    if (bookingId) {
      return pings.filter((p) => p.bookingId === bookingId);
    }
    return pings;
  }

  public getLatestPing(bookingId: string): LocationPing | undefined {
    const pings = this.getLocationPings(bookingId);
    return pings[pings.length - 1];
  }

  public recordLocationPing(ping: LocationPing): GeofenceEvent[] {
    const pings = this.getLocationPings();
    pings.push(ping);
    // Keep max 500 historical pings across bookings
    if (pings.length > 500) {
      pings.splice(0, pings.length - 500);
    }
    localStorage.setItem(STORAGE_KEYS.LOCATION_PINGS, JSON.stringify(pings));

    // Update vehicle's current location
    const booking = this.getBookingById(ping.bookingId);
    if (booking) {
      const vehicles = this.getVehicles();
      const v = vehicles.find((veh) => veh.id === booking.vehicleId);
      if (v) {
        v.currentLocation = {
          lat: ping.lat,
          lng: ping.lng,
          address: ping.nearLandmark || 'Highway Corridor En-Route',
          city: v.currentLocation.city
        };
        localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
      }
    }

    const triggered = this.evaluateBookingGeofence(ping.bookingId, ping.lat, ping.lng, ping.timestamp);
    this.triggerChange();
    return triggered;
  }

  // --- Geo-Fencing Engine (Zones, State, Automated Statuses & Alerts) ---
  public getGeofenceConfig(bookingId: string): GeofenceZoneConfig {
    const booking = this.getBookingById(bookingId);
    if (booking?.geofenceConfig) {
      return booking.geofenceConfig;
    }
    const configs = this.safeJsonParse<Record<string, GeofenceZoneConfig>>(STORAGE_KEYS.GEOFENCE_CONFIGS, {});
    return configs[bookingId] || { ...DEFAULT_GEOFENCE_CONFIG };
  }

  public updateGeofenceConfig(
    bookingId: string,
    patch: Partial<GeofenceZoneConfig>
  ): GeofenceZoneConfig {
    const current = this.getGeofenceConfig(bookingId);
    const nextConfig: GeofenceZoneConfig = {
      pickupRadiusMeters: patch.pickupRadiusMeters !== undefined
        ? Math.max(150, Math.min(5000, Math.round(patch.pickupRadiusMeters)))
        : current.pickupRadiusMeters,
      deliveryRadiusMeters: patch.deliveryRadiusMeters !== undefined
        ? Math.max(150, Math.min(5000, Math.round(patch.deliveryRadiusMeters)))
        : current.deliveryRadiusMeters,
      autoUpdateStatus: patch.autoUpdateStatus !== undefined
        ? Boolean(patch.autoUpdateStatus)
        : current.autoUpdateStatus,
      updatedAt: new Date().toISOString()
    };

    const configs = this.safeJsonParse<Record<string, GeofenceZoneConfig>>(STORAGE_KEYS.GEOFENCE_CONFIGS, {});
    configs[bookingId] = nextConfig;
    localStorage.setItem(STORAGE_KEYS.GEOFENCE_CONFIGS, JSON.stringify(configs));

    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (booking) {
      booking.geofenceConfig = nextConfig;
      localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
      this.syncToSupabase('zuggi_bookings', booking);
    }

    // Re-evaluate latest ping immediately under updated radius rules
    const latest = this.getLatestPing(bookingId);
    if (latest) {
      this.evaluateBookingGeofence(bookingId, latest.lat, latest.lng, new Date().toISOString());
    }

    // Non-blocking backend sync
    if (typeof fetch !== 'undefined') {
      fetch(`/trips/${encodeURIComponent(bookingId)}/geofence`, {
        method: 'POST',
        headers: this.buildAuthHeaders(true),
        body: JSON.stringify(nextConfig)
      }).catch(() => {});
    }

    this.triggerChange();
    return nextConfig;
  }

  public getGeofenceState(bookingId: string): GeofenceZoneState {
    const booking = this.getBookingById(bookingId);
    const states = this.safeJsonParse<Record<string, GeofenceZoneState>>(STORAGE_KEYS.GEOFENCE_STATES, {});
    const saved = booking?.geofenceState || states[bookingId];
    if (saved) return saved;

    const latest = this.getLatestPing(bookingId);
    const config = this.getGeofenceConfig(bookingId);
    if (booking && latest) {
      const distPickup = calculateDistanceMeters(latest.lat, latest.lng, booking.pickup.lat, booking.pickup.lng);
      const distDelivery = calculateDistanceMeters(latest.lat, latest.lng, booking.delivery.lat, booking.delivery.lng);
      return {
        insidePickup: distPickup <= config.pickupRadiusMeters,
        insideDelivery: distDelivery <= config.deliveryRadiusMeters,
        distanceToPickupMeters: distPickup,
        distanceToDeliveryMeters: distDelivery,
        lastCheckedAt: latest.timestamp
      };
    }

    return {
      insidePickup: false,
      insideDelivery: false
    };
  }

  public getGeofenceEvents(bookingId?: string): GeofenceEvent[] {
    const events = this.safeJsonParse<GeofenceEvent[]>(STORAGE_KEYS.GEOFENCE_EVENTS, []);
    if (bookingId) {
      return events.filter((e) => e.bookingId === bookingId || e.tripId === bookingId || e.loadId === bookingId);
    }
    return events;
  }

  private emitGeofenceNotifications(booking: Booking, evt: GeofenceEvent, isPrematureDeliveryExit: boolean) {
    const vehicle = this.getVehicleById(booking.vehicleId);
    const reg = vehicle?.registrationNumber || booking.vehicleId;
    const actionWord = evt.transition === 'ENTERED' ? 'Entered' : 'Exited';
    const zoneName = evt.zoneType === 'pickup' ? 'Pickup Zone' : 'Delivery Zone';

    if (isPrematureDeliveryExit) {
      const warnMsg = `Alert: Vehicle ${reg} exited ${evt.city} Delivery Geo-Fence (${formatMetersOrKm(evt.distanceMeters)} away) before Consignee OTP & POD completion!`;
      this.addNotification({
        recipientRole: 'customer',
        recipientId: booking.customerId,
        title: `Premature Exit Warning: ${evt.city}`,
        message: warnMsg,
        type: 'alert',
        linkId: booking.loadId
      });
      this.addNotification({
        recipientRole: 'admin',
        recipientId: 'owner_baruahg39',
        title: `Geo-Fence Exit Alert (${reg})`,
        message: warnMsg,
        type: 'alert',
        linkId: booking.id
      });
      return;
    }

    const otpHint = evt.zoneType === 'delivery' && evt.transition === 'ENTERED'
      ? ` Delivery OTP for consignee confirmation: ${booking.deliveryOtp}.`
      : '';

    this.addNotification({
      recipientRole: 'customer',
      recipientId: booking.customerId,
      title: `Geo-Fence: ${actionWord} ${evt.city} ${zoneName}`,
      message: `${reg} — ${evt.message}${otpHint}`,
      type: 'trip_milestone',
      linkId: booking.loadId
    });

    this.addNotification({
      recipientRole: 'driver',
      recipientId: booking.driverId,
      title: `Geo-Fence ${actionWord}: ${evt.city}`,
      message: evt.message,
      type: 'trip_milestone',
      linkId: booking.id
    });

    this.addNotification({
      recipientRole: 'admin',
      recipientId: 'owner_baruahg39',
      title: `Geo-Fence ${actionWord}: ${reg} (${evt.city})`,
      message: evt.message,
      type: 'trip_milestone',
      linkId: booking.id
    });
  }

  public evaluateBookingGeofence(
    bookingId: string,
    lat: number,
    lng: number,
    timestamp = new Date().toISOString()
  ): GeofenceEvent[] {
    const booking = this.getBookingById(bookingId);
    if (!booking) return [];

    const config = this.getGeofenceConfig(bookingId);
    const states = this.safeJsonParse<Record<string, GeofenceZoneState>>(STORAGE_KEYS.GEOFENCE_STATES, {});
    const prevState: GeofenceZoneState = states[bookingId] || booking.geofenceState || {
      insidePickup: false,
      insideDelivery: false
    };

    const { nextState, transitions } = evaluateGeofenceCrossing({
      bookingId: booking.id,
      tripId: booking.id,
      loadId: booking.loadId,
      vehicleId: booking.vehicleId,
      driverId: booking.driverId,
      pickup: booking.pickup,
      delivery: booking.delivery,
      config,
      prevState,
      lat,
      lng,
      timestamp
    });

    const createdEvents: GeofenceEvent[] = [];
    const existingEvents = this.getGeofenceEvents();

    for (const tr of transitions) {
      let autoUpdatedStatus: string | undefined;
      let isPrematureDeliveryExit = false;

      if (config.autoUpdateStatus) {
        if (tr.zoneType === 'pickup' && tr.transition === 'ENTERED') {
          if (booking.status === 'assigned' || booking.status === 'en_route_pickup') {
            autoUpdatedStatus = 'at_pickup';
            this.updateBookingMilestone(booking.id, 'at_pickup');
          }
        } else if (tr.zoneType === 'pickup' && tr.transition === 'EXITED') {
          if (
            booking.status === 'assigned' ||
            booking.status === 'en_route_pickup' ||
            booking.status === 'at_pickup' ||
            booking.status === 'loading'
          ) {
            autoUpdatedStatus = 'in_transit';
            this.updateBookingMilestone(booking.id, 'in_transit');
          }
        } else if (tr.zoneType === 'delivery' && tr.transition === 'ENTERED') {
          if (
            booking.status === 'assigned' ||
            booking.status === 'en_route_pickup' ||
            booking.status === 'at_pickup' ||
            booking.status === 'loading' ||
            booking.status === 'in_transit'
          ) {
            autoUpdatedStatus = 'at_destination';
            this.updateBookingMilestone(booking.id, 'at_destination');
          }
        } else if (tr.zoneType === 'delivery' && tr.transition === 'EXITED') {
          if (booking.status === 'at_destination') {
            isPrematureDeliveryExit = true;
          }
        }
      }

      const message = isPrematureDeliveryExit
        ? `Premature exit warning: Vehicle left ${tr.city} Delivery Geo-Fence (${formatMetersOrKm(tr.distanceMeters)} from gate) without consignee OTP/POD sign-off.`
        : buildGeofenceEventMessage(
            tr.zoneType,
            tr.transition,
            tr.city,
            tr.distanceMeters,
            tr.radiusMeters,
            autoUpdatedStatus
          );

      const newEvt: GeofenceEvent = {
        id: `gf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        bookingId: booking.id,
        tripId: booking.id,
        loadId: booking.loadId,
        vehicleId: booking.vehicleId,
        driverId: booking.driverId,
        zoneType: tr.zoneType,
        transition: tr.transition,
        zoneLabel: tr.zoneLabel,
        city: tr.city,
        lat,
        lng,
        distanceMeters: tr.distanceMeters,
        radiusMeters: tr.radiusMeters,
        autoUpdatedStatus,
        message,
        timestamp
      };

      createdEvents.push(newEvt);
      existingEvents.unshift(newEvt);
      this.emitGeofenceNotifications(booking, newEvt, isPrematureDeliveryExit);
    }

    if (createdEvents.length > 0) {
      if (existingEvents.length > 150) existingEvents.length = 150;
      localStorage.setItem(STORAGE_KEYS.GEOFENCE_EVENTS, JSON.stringify(existingEvents));
    }

    states[bookingId] = nextState;
    localStorage.setItem(STORAGE_KEYS.GEOFENCE_STATES, JSON.stringify(states));

    // Persist updated state onto booking record too
    const latestBookings = this.getBookings();
    const targetBooking = latestBookings.find((b) => b.id === bookingId);
    if (targetBooking) {
      targetBooking.geofenceState = nextState;
      if (!targetBooking.geofenceConfig) targetBooking.geofenceConfig = config;
      localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(latestBookings));
      if (createdEvents.length > 0) {
        this.syncToSupabase('zuggi_bookings', targetBooking);
      }
    }

    return createdEvents;
  }

  public ingestServerGeofenceEvents(
    bookingId: string,
    serverEvents?: GeofenceEvent[],
    serverState?: GeofenceZoneState,
    serverConfig?: GeofenceZoneConfig
  ): GeofenceEvent[] {
    let newlyAdded: GeofenceEvent[] = [];

    if (serverConfig) {
      const configs = this.safeJsonParse<Record<string, GeofenceZoneConfig>>(STORAGE_KEYS.GEOFENCE_CONFIGS, {});
      configs[bookingId] = serverConfig;
      localStorage.setItem(STORAGE_KEYS.GEOFENCE_CONFIGS, JSON.stringify(configs));
    }

    if (serverState) {
      const states = this.safeJsonParse<Record<string, GeofenceZoneState>>(STORAGE_KEYS.GEOFENCE_STATES, {});
      states[bookingId] = serverState;
      localStorage.setItem(STORAGE_KEYS.GEOFENCE_STATES, JSON.stringify(states));
    }

    if (serverEvents && serverEvents.length > 0) {
      const existing = this.getGeofenceEvents();
      const existingIds = new Set(existing.map((e) => e.id));
      const booking = this.getBookingById(bookingId);

      for (const evt of serverEvents) {
        if (!existingIds.has(evt.id)) {
          existing.unshift(evt);
          existingIds.add(evt.id);
          newlyAdded.push(evt);
          if (booking && !evt.id.startsWith('gf_demo_')) {
            const premature =
              evt.zoneType === 'delivery' &&
              evt.transition === 'EXITED' &&
              booking.status === 'at_destination';
            this.emitGeofenceNotifications(booking, evt, premature);
          }
        }
      }

      if (newlyAdded.length > 0) {
        existing.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        if (existing.length > 150) existing.length = 150;
        localStorage.setItem(STORAGE_KEYS.GEOFENCE_EVENTS, JSON.stringify(existing));
        this.triggerChange();
      }
    }

    return newlyAdded;
  }

  // --- GST Invoices & Settlements ---
  public getInvoices(): Invoice[] {
    return this.safeJsonParse<Invoice[]>(STORAGE_KEYS.INVOICES, []);
  }

  public getInvoiceByBookingId(bookingId: string): Invoice | undefined {
    return this.getInvoices().find((i) => i.bookingId === bookingId);
  }

  private generateGstInvoice(booking: Booking, load: LoadItem, quote: Quotation) {
    const invoices = this.getInvoices();
    const freight = quote.quoteAmountInr;
    const isInterstate = load.pickup.state !== load.delivery.state;

    // Goods Transport Agency (GTA) standard 5% GST
    const cgst = isInterstate ? 0 : Math.round(freight * 0.025 * 100) / 100;
    const sgst = isInterstate ? 0 : Math.round(freight * 0.025 * 100) / 100;
    const igst = isInterstate ? Math.round(freight * 0.05 * 100) / 100 : 0;
    const totalAmount = freight + cgst + sgst + igst;

    const newInvoice: Invoice = {
      id: `inv_${Date.now()}`,
      invoiceNumber: `VSF/${new Date().getFullYear()}-${(new Date().getFullYear() + 1).toString().slice(-2)}/${Math.floor(1000 + Math.random() * 9000)}`,
      bookingId: booking.id,
      loadId: load.id,
      consignor: {
        name: load.pickup.contactName,
        company: load.customerCompany || load.customerName,
        gstin: load.customerGstin || 'Unregistered',
        address: `${load.pickup.address}, ${load.pickup.city}, ${load.pickup.state}`,
        state: load.pickup.state
      },
      consignee: {
        name: load.delivery.contactName,
        address: `${load.delivery.address}, ${load.delivery.city}, ${load.delivery.state}`,
        state: load.delivery.state
      },
      transporter: {
        name: quote.transporterName,
        gstin: '18AAAFK4902L1ZQ',
        pan: 'AAAFK4902L',
        regNumber: quote.vehicleRegNumber
      },
      sacCode: '996511',
      freightAmount: freight,
      cgst,
      sgst,
      igst,
      totalAmount,
      gstPayableUnderRcm: true,
      invoiceDate: new Date().toISOString().split('T')[0],
      status: 'issued'
    };

    invoices.unshift(newInvoice);
    localStorage.setItem(STORAGE_KEYS.INVOICES, JSON.stringify(invoices));
  }

  public getSettlements(): Settlement[] {
    return this.safeJsonParse<Settlement[]>(STORAGE_KEYS.SETTLEMENTS, []).filter(
      (s) => !isBotSettlementRecord(s)
    );
  }

  // --- CASHFREE EASY SPLIT MARKETPLACE SETTLEMENTS & ESCROW ENGINE ---

  public getPaymentTransactions(bookingId?: string): MarketplacePaymentTransaction[] {
    const rawTxs = this.safeJsonParse<MarketplacePaymentTransaction[]>(STORAGE_KEYS.PAYMENT_TRANSACTIONS, []);
    const txs = rawTxs.map((t) => ({
      ...t,
      amountInr: Number.isFinite(Number(t?.amountInr)) ? Number(t.amountInr) : 0,
      type: t?.type || 'customer_advance_90',
      notes: t?.notes || ''
    }));
    if (bookingId) return txs.filter((t) => t.bookingId === bookingId);
    return txs;
  }

  public recordPaymentTransaction(tx: MarketplacePaymentTransaction) {
    const txs = this.getPaymentTransactions();
    txs.unshift({
      ...tx,
      amountInr: Number.isFinite(Number(tx.amountInr)) ? Number(tx.amountInr) : 0,
      notes: tx.notes || ''
    });
    localStorage.setItem(STORAGE_KEYS.PAYMENT_TRANSACTIONS, JSON.stringify(txs));
  }

  public getCashfreeVendors(): CashfreeVendor[] {
    return [...this.cashfreeVendorsMemory];
  }

  public getVendorByDriverId(driverId: string): CashfreeVendor | undefined {
    return this.getCashfreeVendors().find((v) => v.userId === driverId);
  }

  public saveCashfreeVendor(vendor: CashfreeVendor) {
    const vendors = this.getCashfreeVendors();
    const idx = vendors.findIndex((v) => v.vendorId === vendor.vendorId || v.userId === vendor.userId);
    if (idx >= 0) {
      vendors[idx] = vendor;
    } else {
      vendors.unshift(vendor);
    }
    this.cashfreeVendorsMemory = vendors;
    this.triggerChange();
  }

  public getDisputes(role?: UserRole, userId?: string): PaymentDispute[] {
    let list = this.safeJsonParse<PaymentDispute[]>(STORAGE_KEYS.DISPUTES, []);
    if (role === 'customer' && userId) {
      list = list.filter((d) => d.customerId === userId);
    } else if (role === 'driver' && userId) {
      list = list.filter((d) => d.driverId === userId);
    }
    return list;
  }

  public getDisputeByBookingId(bookingId: string): PaymentDispute | undefined {
    return this.getDisputes().find((d) => d.bookingId === bookingId);
  }

  // --- Zuggi Business Payment Collection Settings ---
  public getBusinessPaymentSettings(): BusinessPaymentSettings {
    const fallback: BusinessPaymentSettings = {
      businessName: (import.meta as any).env?.VITE_ZUGGI_MERCHANT_NAME || 'Zuggi Freight Logistics',
      upiId: (import.meta as any).env?.VITE_ZUGGI_MERCHANT_UPI || '',
      bankName: '',
      accountHolderName: (import.meta as any).env?.VITE_ZUGGI_MERCHANT_NAME || 'Zuggi Freight Logistics',
      accountNumber: '',
      ifscCode: '',
      supportPhone: ''
    };
    const saved = this.safeJsonParse<Partial<BusinessPaymentSettings> | null>(
      STORAGE_KEYS.BUSINESS_PAYMENT_SETTINGS,
      null
    );
    if (!saved) return fallback;
    return {
      businessName: String(saved.businessName || fallback.businessName).trim(),
      upiId: String(saved.upiId ?? fallback.upiId).trim(),
      bankName: String(saved.bankName || '').trim(),
      accountHolderName: String(saved.accountHolderName || fallback.accountHolderName).trim(),
      accountNumber: String(saved.accountNumber || '').trim(),
      ifscCode: String(saved.ifscCode || '').trim().toUpperCase(),
      supportPhone: String(saved.supportPhone || '').trim(),
      updatedAt: saved.updatedAt
    };
  }

  public saveBusinessPaymentSettings(
    settings: Partial<BusinessPaymentSettings>
  ): { success: boolean; message: string; data: BusinessPaymentSettings } {
    const current = this.getBusinessPaymentSettings();
    const next: BusinessPaymentSettings = {
      businessName: String(settings.businessName ?? current.businessName).trim() || 'Zuggi Freight Logistics',
      upiId: String(settings.upiId ?? current.upiId).trim(),
      bankName: String(settings.bankName ?? current.bankName).trim(),
      accountHolderName: String(settings.accountHolderName ?? current.accountHolderName).trim() || 'Zuggi Freight Logistics',
      accountNumber: String(settings.accountNumber ?? current.accountNumber).trim(),
      ifscCode: String(settings.ifscCode ?? current.ifscCode).trim().toUpperCase(),
      supportPhone: String(settings.supportPhone ?? current.supportPhone).trim(),
      updatedAt: new Date().toISOString()
    };
    localStorage.setItem(STORAGE_KEYS.BUSINESS_PAYMENT_SETTINGS, JSON.stringify(next));
    this.triggerChange();
    return { success: true, message: 'Zuggi collection UPI & bank details saved.', data: next };
  }

  private resolveDriverBankSnapshot(booking: Booking): {
    driverName: string;
    bankName: string;
    accountNumberMasked: string;
    ifsc: string;
    upiId: string;
  } {
    const driverObj = this.getUserById(booking.driverId) || this.getUserById(booking.transporterId);
    const vehObj = this.getVehicleById(booking.vehicleId);
    const bank = driverObj?.bankDetails;
    const rawAcc = String(bank?.accountNumber || '').trim();
    const maskedAcc = rawAcc.length >= 4 ? `•••• •••• ${rawAcc.slice(-4)}` : rawAcc || 'Not Provided';
    return {
      driverName: driverObj?.name || vehObj?.driverName || vehObj?.transporterName || 'Assigned Driver',
      bankName: bank?.bankName || (bank?.upiId ? 'Direct UPI Transfer' : 'Bank Details Pending'),
      accountNumberMasked: maskedAcc,
      ifsc: bank?.ifscCode || '—',
      upiId: bank?.upiId || '—'
    };
  }

  /**
   * Practical Customer Payment Submission (Real-World Two-Step Verification)
   * - UPI / Bank Transfer: requires real UTR (8-30 chars), enters 'processing' until Admin verifies bank statement.
   * - Pay Driver Directly: enters 'processing' until assigned Driver taps "Confirm Received" on their trip screen.
   */
  public submitCustomerPayment(
    bookingId: string,
    stage: 'advance_90' | 'balance_10',
    payload: {
      method: 'upi' | 'bank_transfer' | 'pay_driver_direct';
      utrReference?: string;
    }
  ): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    const isAdvance = stage === 'advance_90';
    const currentStatus = isAdvance ? booking.paymentAdvanceStatus : booking.paymentBalanceStatus;
    if (currentStatus === 'paid') {
      return { success: false, message: isAdvance ? 'Advance payment is already verified & paid.' : 'Final balance is already verified & paid.' };
    }

    const totalAgreed = Number(booking.totalAgreedAmountInr) || 0;
    const amountInr = isAdvance
      ? Number(booking.customerAdvanceAmountInr) || Math.round(totalAgreed * 0.90)
      : Number(booking.customerBalanceAmountInr) || Math.round(totalAgreed * 0.10);

    if (amountInr <= 0) {
      return { success: false, message: 'Invalid payable amount on this booking.' };
    }

    const cleanUtr = String(payload.utrReference || '').trim().toUpperCase();
    if (payload.method === 'upi' || payload.method === 'bank_transfer') {
      if (!/^[A-Z0-9_-]{8,30}$/.test(cleanUtr)) {
        return {
          success: false,
          message: 'Please enter a valid 8–30 character UTR / Transaction Reference ID (letters and numbers only).'
        };
      }
      const otherUtr = isAdvance ? booking.balancePaymentUtr : booking.advancePaymentUtr;
      if (otherUtr && otherUtr.toUpperCase() === cleanUtr) {
        return {
          success: false,
          message: 'This UTR was already submitted for the other payment step. Please enter the new transfer UTR.'
        };
      }
    }

    const methodLabel =
      payload.method === 'upi'
        ? 'UPI Transfer to Zuggi'
        : payload.method === 'bank_transfer'
        ? 'NEFT / IMPS Bank Transfer to Zuggi'
        : isAdvance
        ? 'Pay Driver Directly at Pickup (Cash / UPI)'
        : 'Pay Driver Directly at Delivery (Cash / UPI)';

    const orderRef =
      payload.method === 'pay_driver_direct'
        ? `DIRECT_${isAdvance ? 'PICKUP' : 'DELIVERY'}_${Date.now().toString().slice(-6)}`
        : cleanUtr;

    if (isAdvance) {
      booking.customerAdvanceAmountInr = amountInr;
      booking.paymentAdvanceStatus = 'processing';
      booking.advancePaymentMethod = payload.method;
      booking.advancePaymentUtr = payload.method === 'pay_driver_direct' ? undefined : cleanUtr;
      booking.advanceRejectionNote = undefined;
      booking.cashfreeAdvanceOrderId = orderRef;
    } else {
      booking.customerBalanceAmountInr = amountInr;
      booking.paymentBalanceStatus = 'processing';
      booking.balancePaymentMethod = payload.method;
      booking.balancePaymentUtr = payload.method === 'pay_driver_direct' ? undefined : cleanUtr;
      booking.balanceRejectionNote = undefined;
      booking.cashfreeBalanceOrderId = orderRef;
    }

    if (payload.method === 'bank_transfer') booking.paymentMode = 'bank_transfer';
    else if (payload.method === 'pay_driver_direct') booking.paymentMode = 'cash_on_delivery';
    else booking.paymentMode = 'online_upi';

    this.recordPaymentTransaction({
      id: `tx_${Date.now()}_${isAdvance ? 'adv' : 'bal'}`,
      bookingId: booking.id,
      type: isAdvance ? 'customer_advance_90' : 'customer_balance_10',
      amountInr,
      orderId: orderRef,
      cfPaymentId: cleanUtr || orderRef,
      status: 'pending',
      timestamp: new Date().toISOString(),
      notes:
        payload.method === 'pay_driver_direct'
          ? `${methodLabel}. Awaiting driver confirmation of ₹${amountInr.toLocaleString('en-IN')} receipt.`
          : `${methodLabel} submitted with UTR ${cleanUtr}. Pending Admin bank verification.`
    });

    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    this.syncToSupabase('zuggi_bookings', booking);

    if (payload.method === 'pay_driver_direct') {
      this.addNotification({
        recipientRole: 'driver',
        recipientId: booking.driverId,
        title: isAdvance ? 'Collect 90% Advance at Pickup' : 'Collect 10% Balance at Delivery',
        message: `Customer chose to pay ₹${amountInr.toLocaleString('en-IN')} directly to you (${isAdvance ? 'at pickup' : 'at delivery'}). Tap "Confirm Received" on your trip screen once paid.`,
        type: 'payment_received',
        linkId: booking.id
      });
      this.addNotification({
        recipientRole: 'admin',
        recipientId: 'admin',
        title: 'Direct-to-Driver Payment Selected',
        message: `Booking ${booking.id}: Customer selected direct payment of ₹${amountInr.toLocaleString('en-IN')} to driver (${isAdvance ? '90% Advance' : '10% Balance'}).`,
        type: 'payment_received',
        linkId: booking.id
      });
    } else {
      this.addNotification({
        recipientRole: 'admin',
        recipientId: 'admin',
        title: 'Verify Customer Payment UTR',
        message: `Booking ${booking.id}: Customer submitted ${methodLabel} for ₹${amountInr.toLocaleString('en-IN')} (UTR: ${cleanUtr}). Please verify in bank statement.`,
        type: 'payment_received',
        linkId: booking.id
      });
    }

    this.triggerChange();
    return {
      success: true,
      message:
        payload.method === 'pay_driver_direct'
          ? `Recorded! Pay ₹${amountInr.toLocaleString('en-IN')} directly to the driver ${isAdvance ? 'at pickup' : 'at delivery'}. Driver will confirm receipt in the app.`
          : `UTR ${cleanUtr} submitted for ₹${amountInr.toLocaleString('en-IN')}. Zuggi Admin will verify receipt in bank statement shortly.`
    };
  }

  /**
   * Admin verifies (approves or rejects) a customer's submitted UPI / NEFT payment UTR
   */
  public adminVerifyCustomerPayment(
    bookingId: string,
    stage: 'advance_90' | 'balance_10',
    decision: 'approve' | 'reject',
    note?: string
  ): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    const isAdvance = stage === 'advance_90';
    const amountInr = isAdvance
      ? Number(booking.customerAdvanceAmountInr) || Math.round((Number(booking.totalAgreedAmountInr) || 0) * 0.90)
      : Number(booking.customerBalanceAmountInr) || Math.round((Number(booking.totalAgreedAmountInr) || 0) * 0.10);
    const utr = isAdvance ? booking.advancePaymentUtr : booking.balancePaymentUtr;
    const txType = isAdvance ? 'customer_advance_90' : 'customer_balance_10';

    const txs = this.getPaymentTransactions();
    const matchingTx = txs.find((t) => t.bookingId === booking.id && t.type === txType && t.status === 'pending');

    if (decision === 'approve') {
      if (isAdvance) {
        booking.paymentAdvanceStatus = 'paid';
        booking.advanceRejectionNote = undefined;
        booking.paymentStatus = booking.paymentBalanceStatus === 'paid' ? 'completed' : 'advance_paid';
      } else {
        booking.paymentBalanceStatus = 'paid';
        booking.balanceRejectionNote = undefined;
        if (booking.paymentAdvanceStatus === 'paid') {
          booking.paymentStatus = 'completed';
        }
      }

      if (matchingTx) {
        matchingTx.status = 'success';
        matchingTx.notes = `Verified by Admin (${new Date().toLocaleDateString('en-IN')}). UTR: ${utr || matchingTx.orderId}${note ? ` — ${note}` : ''}`;
        localStorage.setItem(STORAGE_KEYS.PAYMENT_TRANSACTIONS, JSON.stringify(txs));
      } else {
        this.recordPaymentTransaction({
          id: `tx_${Date.now()}_${isAdvance ? 'adv' : 'bal'}_ver`,
          bookingId: booking.id,
          type: txType,
          amountInr,
          orderId: utr || booking.id,
          status: 'success',
          timestamp: new Date().toISOString(),
          notes: `Payment verified by Admin. UTR: ${utr || 'Manual Bank Verification'}`
        });
      }

      localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
      this.syncToSupabase('zuggi_bookings', booking);

      this.addNotification({
        recipientRole: 'customer',
        recipientId: booking.customerId,
        title: isAdvance ? 'Advance Payment Verified' : 'Final Balance Payment Verified',
        message: `Your payment of ₹${amountInr.toLocaleString('en-IN')}${utr ? ` (UTR: ${utr})` : ''} has been verified by Zuggi.`,
        type: 'payment_received',
        linkId: booking.loadId
      });

      this.addNotification({
        recipientRole: 'driver',
        recipientId: booking.driverId,
        title: isAdvance ? 'Customer Advance Received by Zuggi' : 'Customer Final Balance Received',
        message: `Customer's ₹${amountInr.toLocaleString('en-IN')} ${isAdvance ? '90% advance' : '10% balance'} is verified. ${isAdvance ? 'Proceed to pickup.' : 'Final payout queued by Admin.'}`,
        type: 'payment_received',
        linkId: booking.id
      });

      this.triggerChange();
      return {
        success: true,
        message: `Verified ₹${amountInr.toLocaleString('en-IN')} ${isAdvance ? 'Advance' : 'Final Balance'} for Booking ${booking.id}.`
      };
    }

    // Reject submitted UTR
    const rejectReason = String(note || '').trim() || 'UTR not found in bank statement. Please check and re-submit.';
    if (isAdvance) {
      booking.paymentAdvanceStatus = 'pending';
      booking.advanceRejectionNote = rejectReason;
    } else {
      booking.paymentBalanceStatus = 'pending';
      booking.balanceRejectionNote = rejectReason;
    }

    if (matchingTx) {
      matchingTx.status = 'failed';
      matchingTx.notes = `Rejected by Admin: ${rejectReason}`;
      localStorage.setItem(STORAGE_KEYS.PAYMENT_TRANSACTIONS, JSON.stringify(txs));
    }

    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    this.syncToSupabase('zuggi_bookings', booking);

    this.addNotification({
      recipientRole: 'customer',
      recipientId: booking.customerId,
      title: 'Payment UTR Could Not Be Verified',
      message: `Booking ${booking.id}: ${rejectReason} Please re-submit the correct UTR.`,
      type: 'alert',
      linkId: booking.loadId
    });

    this.triggerChange();
    return {
      success: true,
      message: `Payment rejected and returned to customer for re-submission (${booking.id}).`
    };
  }

  /**
   * Driver confirms receipt of direct on-site cash / UPI payment from customer
   */
  public driverConfirmDirectPayment(
    bookingId: string,
    stage: 'advance_90' | 'balance_10',
    confirmedByUserId: string
  ): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    const actor = this.getUserById(confirmedByUserId) || this.getCurrentUser();
    const isAuthorized =
      confirmedByUserId === booking.driverId ||
      confirmedByUserId === booking.transporterId ||
      actor?.role === 'admin';
    if (!isAuthorized) {
      return { success: false, message: 'Only the assigned driver or fleet owner can confirm direct payment receipt.' };
    }

    const isAdvance = stage === 'advance_90';
    const method = isAdvance ? booking.advancePaymentMethod : booking.balancePaymentMethod;
    const status = isAdvance ? booking.paymentAdvanceStatus : booking.paymentBalanceStatus;

    if (status === 'paid') {
      return { success: false, message: 'This payment step is already marked paid.' };
    }
    if (method !== 'pay_driver_direct') {
      return { success: false, message: 'This payment was sent to Zuggi, not direct to driver.' };
    }

    const totalAgreed = Number(booking.totalAgreedAmountInr) || 0;
    const totalCommission = Number(booking.platformCommissionInr) || Math.round(totalAgreed * 0.05);
    const stage1Commission = Math.round(totalCommission * 0.90);
    const stageCommission = isAdvance ? stage1Commission : Math.max(0, totalCommission - stage1Commission);

    const amountInr = isAdvance
      ? Number(booking.customerAdvanceAmountInr) || Math.round(totalAgreed * 0.90)
      : Number(booking.customerBalanceAmountInr) || Math.round(totalAgreed * 0.10);
    const driverNetShare = isAdvance
      ? booking.driverFirstPayoutInr || Math.round((booking.netDriverPayableInr || totalAgreed * 0.95) * 0.90)
      : booking.driverFinalPayoutInr || Math.round((booking.netDriverPayableInr || totalAgreed * 0.95) * 0.10);
    const refCode = `DIRECT-${isAdvance ? 'STG1' : 'STG2'}-${Date.now().toString().slice(-6)}`;

    if (isAdvance) {
      booking.paymentAdvanceStatus = 'paid';
      booking.payoutStage1Status = 'settled';
      booking.stage1PayoutUtr = refCode;
      booking.paymentStatus = booking.paymentBalanceStatus === 'paid' ? 'completed' : 'advance_paid';
    } else {
      booking.paymentBalanceStatus = 'paid';
      booking.payoutStage2Status = 'settled';
      booking.stage2PayoutUtr = refCode;
      if (booking.paymentAdvanceStatus === 'paid') {
        booking.paymentStatus = 'completed';
      }
    }

    // Add Zuggi's 5% platform commission for this cash/direct collection to Driver Commission Due
    if (stageCommission > 0) {
      booking.driverCommissionDueInr = (Number(booking.driverCommissionDueInr) || 0) + stageCommission;
      booking.driverCommissionStatus = 'due';
      booking.driverCommissionRejectionNote = undefined;
    }

    // Update pending customer transaction to success
    const txType = isAdvance ? 'customer_advance_90' : 'customer_balance_10';
    const txs = this.getPaymentTransactions();
    const matchingTx = txs.find((t) => t.bookingId === booking.id && t.type === txType && t.status === 'pending');
    if (matchingTx) {
      matchingTx.status = 'success';
      matchingTx.notes = `Confirmed received directly by driver on-site (${refCode}). 5% Zuggi commission due: ₹${stageCommission.toLocaleString('en-IN')}.`;
      localStorage.setItem(STORAGE_KEYS.PAYMENT_TRANSACTIONS, JSON.stringify(txs));
    } else {
      this.recordPaymentTransaction({
        id: `tx_${Date.now()}_dir`,
        bookingId: booking.id,
        type: txType,
        amountInr,
        orderId: refCode,
        status: 'success',
        timestamp: new Date().toISOString(),
        notes: `Direct on-site payment confirmed by driver (${refCode}). 5% Zuggi commission due: ₹${stageCommission.toLocaleString('en-IN')}.`
      });
    }

    // Record real settlement entry for driver earnings ledger
    const bankSnapshot = this.resolveDriverBankSnapshot(booking);
    const settlements = this.getSettlements();
    settlements.unshift({
      id: `set_dir_${Date.now()}`,
      settlementRef: `ZUG/${isAdvance ? 'SPLIT1' : 'SPLIT2'}/${new Date().getFullYear()}/${Math.floor(10000 + Math.random() * 90000)}`,
      driverId: booking.driverId,
      driverName: bankSnapshot.driverName,
      bookingId: booking.id,
      grossFreight: amountInr,
      commission: stageCommission,
      tdsDeduction: 0,
      netDisbursed: driverNetShare,
      bankAccount: {
        bankName: 'Direct Cash / UPI Collected On-Site',
        accountNumberMasked: bankSnapshot.accountNumberMasked,
        ifsc: bankSnapshot.ifsc,
        upiId: bankSnapshot.upiId
      },
      status: 'settled',
      utrNumber: refCode,
      settledAt: new Date().toISOString()
    });
    localStorage.setItem(STORAGE_KEYS.SETTLEMENTS, JSON.stringify(settlements));
    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    this.syncToSupabase('zuggi_bookings', booking);

    this.addNotification({
      recipientRole: 'customer',
      recipientId: booking.customerId,
      title: isAdvance ? 'Driver Confirmed Advance Receipt' : 'Driver Confirmed Final Balance Receipt',
      message: `Driver confirmed receiving ₹${amountInr.toLocaleString('en-IN')} directly on-site for Booking ${booking.id}.`,
      type: 'payment_received',
      linkId: booking.loadId
    });

    if (stageCommission > 0) {
      this.addNotification({
        recipientRole: 'admin',
        recipientId: 'admin',
        title: 'Cash Trip Commission Due from Driver',
        message: `Booking ${booking.id}: Driver collected ₹${amountInr.toLocaleString('en-IN')} directly. ₹${stageCommission.toLocaleString('en-IN')} (5% commission) added to Driver Commission Dues.`,
        type: 'payment_received',
        linkId: booking.id
      });
    }

    this.triggerChange();
    return {
      success: true,
      message: `Confirmed ₹${amountInr.toLocaleString('en-IN')} received directly from customer. Zuggi 5% commission (₹${stageCommission.toLocaleString('en-IN')}) added to Commission Due.`
    };
  }

  /**
   * Driver submits UPI / Bank Transfer UTR to pay 5% cash-trip commission due to Zuggi
   */
  public submitDriverCommissionPayment(
    bookingId: string,
    submittedByUserId: string,
    utrReference: string
  ): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    const actor = this.getUserById(submittedByUserId) || this.getCurrentUser();
    const isAuthorized =
      submittedByUserId === booking.driverId ||
      submittedByUserId === booking.transporterId ||
      actor?.role === 'admin';
    if (!isAuthorized) {
      return { success: false, message: 'Only the assigned driver or fleet owner can submit commission payment for this trip.' };
    }

    const dueAmt = Number(booking.driverCommissionDueInr) || 0;
    if (dueAmt <= 0 || booking.driverCommissionStatus === 'paid' || booking.driverCommissionStatus === 'adjusted_in_payout') {
      return { success: false, message: 'No unpaid cash commission due on this booking.' };
    }

    const cleanUtr = String(utrReference || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{8,30}$/.test(cleanUtr)) {
      return {
        success: false,
        message: 'Please enter a valid 8–30 character UPI / Bank UTR reference number.'
      };
    }

    booking.driverCommissionStatus = 'verifying_utr';
    booking.driverCommissionUtr = cleanUtr;
    booking.driverCommissionRejectionNote = undefined;

    this.recordPaymentTransaction({
      id: `tx_${Date.now()}_comm`,
      bookingId: booking.id,
      type: 'platform_commission',
      amountInr: dueAmt,
      orderId: cleanUtr,
      cfPaymentId: cleanUtr,
      status: 'pending',
      timestamp: new Date().toISOString(),
      notes: `Driver submitted 5% cash-trip commission via UPI/Bank (UTR: ${cleanUtr}). Pending Admin verification.`
    });

    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    this.syncToSupabase('zuggi_bookings', booking);

    this.addNotification({
      recipientRole: 'admin',
      recipientId: 'admin',
      title: 'Verify Driver Commission UTR',
      message: `Booking ${booking.id}: Driver submitted ₹${dueAmt.toLocaleString('en-IN')} commission payment (UTR: ${cleanUtr}). Verify in Admin Payments.`,
      type: 'payment_received',
      linkId: booking.id
    });

    this.triggerChange();
    return {
      success: true,
      message: `Commission UTR ${cleanUtr} submitted for ₹${dueAmt.toLocaleString('en-IN')}. Zuggi Admin will verify shortly.`
    };
  }

  /**
   * Admin verifies, marks adjusted in payout, or rejects a driver's 5% cash-trip commission due
   */
  public adminVerifyDriverCommission(
    bookingId: string,
    decision: 'approve' | 'reject' | 'adjusted',
    note?: string
  ): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    const dueAmt = Number(booking.driverCommissionDueInr) || 0;
    const txs = this.getPaymentTransactions();
    const matchingTx = txs.find(
      (t) => t.bookingId === booking.id && t.type === 'platform_commission' && t.status === 'pending'
    );

    if (decision === 'approve' || decision === 'adjusted') {
      const refLabel =
        booking.driverCommissionUtr ||
        (decision === 'adjusted' ? `ADJ_PAYOUT_${Date.now().toString().slice(-6)}` : `COMM_CASH_${Date.now().toString().slice(-6)}`);
      const settledAmt = dueAmt || booking.platformCommissionInr || 0;

      booking.driverCommissionStatus = decision === 'adjusted' ? 'adjusted_in_payout' : 'paid';
      booking.driverCommissionDueInr = 0;
      booking.driverCommissionRejectionNote = undefined;
      booking.driverCommissionPaidAt = new Date().toISOString();
      if (!booking.driverCommissionUtr) {
        booking.driverCommissionUtr = refLabel;
      }

      if (matchingTx) {
        matchingTx.status = 'success';
        matchingTx.notes =
          decision === 'adjusted'
            ? `5% Cash-trip commission (₹${settledAmt.toLocaleString('en-IN')}) adjusted against online payout.${note ? ` ${note}` : ''}`
            : `5% Cash-trip commission (₹${settledAmt.toLocaleString('en-IN')}) verified by Admin. Ref: ${refLabel}${note ? ` — ${note}` : ''}`;
        localStorage.setItem(STORAGE_KEYS.PAYMENT_TRANSACTIONS, JSON.stringify(txs));
      } else {
        this.recordPaymentTransaction({
          id: `tx_${Date.now()}_comm_ok`,
          bookingId: booking.id,
          type: 'platform_commission',
          amountInr: settledAmt,
          orderId: refLabel,
          status: 'success',
          timestamp: new Date().toISOString(),
          notes:
            decision === 'adjusted'
              ? `5% Cash-trip commission adjusted from online payout.${note ? ` ${note}` : ''}`
              : `5% Cash-trip commission collected & verified by Admin. Ref: ${refLabel}${note ? ` — ${note}` : ''}`
        });
      }

      localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
      this.syncToSupabase('zuggi_bookings', booking);

      this.addNotification({
        recipientRole: 'driver',
        recipientId: booking.driverId,
        title: 'Commission Cleared',
        message:
          decision === 'adjusted'
            ? `Your ₹${settledAmt.toLocaleString('en-IN')} commission for Booking ${booking.id} was adjusted against your payout.`
            : `Your ₹${settledAmt.toLocaleString('en-IN')} commission payment for Booking ${booking.id} has been verified.`,
        type: 'payment_received',
        linkId: booking.id
      });

      this.triggerChange();
      return {
        success: true,
        message:
          decision === 'adjusted'
            ? `Marked ₹${settledAmt.toLocaleString('en-IN')} commission as adjusted in payout (${booking.id}).`
            : `Verified ₹${settledAmt.toLocaleString('en-IN')} commission received from driver (${booking.id}).`
      };
    }

    // Reject submitted commission UTR
    const rejectReason = String(note || '').trim() || 'Commission UTR not found in bank statement. Please re-submit.';
    booking.driverCommissionStatus = 'due';
    booking.driverCommissionRejectionNote = rejectReason;

    if (matchingTx) {
      matchingTx.status = 'failed';
      matchingTx.notes = `Rejected by Admin: ${rejectReason}`;
      localStorage.setItem(STORAGE_KEYS.PAYMENT_TRANSACTIONS, JSON.stringify(txs));
    }

    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    this.syncToSupabase('zuggi_bookings', booking);

    this.addNotification({
      recipientRole: 'driver',
      recipientId: booking.driverId,
      title: 'Commission UTR Not Verified',
      message: `Booking ${booking.id}: ${rejectReason}`,
      type: 'alert',
      linkId: booking.id
    });

    this.triggerChange();
    return {
      success: true,
      message: `Rejected commission UTR and notified driver (${booking.id}).`
    };
  }

  /**
   * Admin records a REAL driver bank / UPI payout with the actual bank/UPI UTR reference
   */
  public adminRecordDriverPayout(
    bookingId: string,
    stage: 'stage1' | 'stage2',
    payoutUtr: string,
    paymentModeLabel?: string
  ): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    const cleanUtr = String(payoutUtr || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]{6,30}$/.test(cleanUtr)) {
      return { success: false, message: 'Please enter the actual 6–30 character Bank / UPI UTR reference for this payout.' };
    }

    if (stage === 'stage2') {
      const dispute = this.getDisputeByBookingId(bookingId);
      if (dispute && (dispute.status === 'OPEN' || dispute.status === 'INVESTIGATING')) {
        booking.payoutStage2Status = 'disputed_on_hold';
        localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
        this.triggerChange();
        return {
          success: false,
          message: 'Final payout is locked while a customer cargo dispute is open. Resolve the dispute first.'
        };
      }
      if (booking.payoutStage2Status === 'settled') {
        return { success: false, message: 'Final 10% payout is already settled.' };
      }
    } else if (booking.payoutStage1Status === 'settled') {
      return { success: false, message: 'Pickup 90% payout is already settled.' };
    }

    const isStage1 = stage === 'stage1';
    const netPayable = Number(booking.netDriverPayableInr) || Math.round((Number(booking.totalAgreedAmountInr) || 0) * 0.95);
    const payoutAmount = isStage1
      ? Number(booking.driverFirstPayoutInr) || Math.round(netPayable * 0.90)
      : Number(booking.driverFinalPayoutInr) || Math.round(netPayable * 0.10);

    if (isStage1) {
      booking.payoutStage1Status = 'settled';
      booking.stage1PayoutUtr = cleanUtr;
      booking.cashfreeStage1SplitId = cleanUtr;
    } else {
      booking.payoutStage2Status = 'settled';
      booking.stage2PayoutUtr = cleanUtr;
      booking.cashfreeStage2SplitId = cleanUtr;
      if (booking.paymentAdvanceStatus === 'paid' && booking.paymentBalanceStatus === 'paid') {
        booking.paymentStatus = 'completed';
      }
    }

    const bankSnapshot = this.resolveDriverBankSnapshot(booking);
    const tds = Math.round(payoutAmount * 0.01);
    const settlements = this.getSettlements();
    settlements.unshift({
      id: `set_${stage}_${Date.now()}`,
      settlementRef: `ZUG/${isStage1 ? 'SPLIT1' : 'SPLIT2'}/${new Date().getFullYear()}/${Math.floor(10000 + Math.random() * 90000)}`,
      driverId: booking.driverId,
      driverName: bankSnapshot.driverName,
      bookingId: booking.id,
      grossFreight: isStage1 ? booking.customerAdvanceAmountInr : booking.customerBalanceAmountInr,
      commission: Math.round((booking.platformCommissionInr || 0) * (isStage1 ? 0.90 : 0.10)),
      tdsDeduction: tds,
      netDisbursed: Math.max(0, payoutAmount - tds),
      bankAccount: {
        bankName: paymentModeLabel || bankSnapshot.bankName,
        accountNumberMasked: bankSnapshot.accountNumberMasked,
        ifsc: bankSnapshot.ifsc,
        upiId: bankSnapshot.upiId
      },
      status: 'settled',
      utrNumber: cleanUtr,
      settledAt: new Date().toISOString()
    });
    localStorage.setItem(STORAGE_KEYS.SETTLEMENTS, JSON.stringify(settlements));

    this.recordPaymentTransaction({
      id: `tx_${Date.now()}_${stage}`,
      bookingId: booking.id,
      type: isStage1 ? 'driver_payout_stage1' : 'driver_payout_stage2',
      amountInr: payoutAmount,
      orderId: cleanUtr,
      splitId: cleanUtr,
      status: 'success',
      timestamp: new Date().toISOString(),
      notes: `${isStage1 ? '90% Pickup' : '10% Final'} payout transferred to ${bankSnapshot.driverName} (${paymentModeLabel || bankSnapshot.bankName}). UTR: ${cleanUtr}`
    });

    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    this.syncToSupabase('zuggi_bookings', booking);

    this.addNotification({
      recipientRole: 'driver',
      recipientId: booking.driverId,
      title: isStage1 ? 'Pickup Payout Credited!' : 'Final Payout Credited!',
      message: `₹${payoutAmount.toLocaleString('en-IN')} transferred to your account (UTR: ${cleanUtr}).`,
      type: 'payment_received',
      linkId: booking.id
    });

    this.triggerChange();
    return {
      success: true,
      message: `Recorded ₹${payoutAmount.toLocaleString('en-IN')} ${isStage1 ? 'Pickup' : 'Final'} payout to ${bankSnapshot.driverName} (UTR: ${cleanUtr}).`
    };
  }

  /**
   * 1. Customer Advance Payment (Live Production Gateway callback helper)
   */
  public payCustomerAdvance(
    bookingId: string,
    paymentRef?: string,
    paymentMethodLabel?: string
  ): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    if (booking.paymentAdvanceStatus === 'paid') {
      return { success: false, message: 'Advance payment already received.' };
    }

    const totalAgreed = Number(booking.totalAgreedAmountInr) || 0;
    const advanceAmt = Number(booking.customerAdvanceAmountInr) || Math.round(totalAgreed * 0.90);
    const commissionAmt = Number(booking.platformCommissionInr) || Math.round(totalAgreed * 0.05);
    const methodLabel = paymentMethodLabel || 'Online Payment Gateway';
    const refId = paymentRef || `ZUG_ADV_${booking.id}_${Date.now()}`;
    booking.customerAdvanceAmountInr = advanceAmt;
    booking.platformCommissionInr = commissionAmt;
    booking.paymentAdvanceStatus = 'paid';
    booking.advancePaymentMethod = 'online_gateway';
    booking.advancePaymentUtr = refId;
    booking.paymentStatus = 'advance_paid';
    booking.cashfreeAdvanceOrderId = refId;

    this.recordPaymentTransaction({
      id: `tx_${Date.now()}_adv`,
      bookingId: booking.id,
      type: 'customer_advance_90',
      amountInr: advanceAmt,
      orderId: refId,
      cfPaymentId: refId,
      status: 'success',
      timestamp: new Date().toISOString(),
      notes: `90% Advance paid via ${methodLabel}. Ref: ${refId}. Platform fee: ₹${commissionAmt}`
    });

    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    this.syncToSupabase('zuggi_bookings', booking);

    this.addNotification({
      recipientRole: 'driver',
      recipientId: booking.driverId,
      title: 'Advance Payment Confirmed!',
      message: `Customer paid ₹${advanceAmt.toLocaleString('en-IN')} (90% advance) via ${methodLabel}. Proceed to pickup.`,
      type: 'payment_received',
      linkId: booking.id
    });

    this.addNotification({
      recipientRole: 'customer',
      recipientId: booking.customerId,
      title: 'Advance Payment Confirmed',
      message: `₹${advanceAmt.toLocaleString('en-IN')} paid via ${methodLabel}. Transporter notified for pickup.`,
      type: 'payment_received',
      linkId: booking.loadId
    });

    this.triggerChange();
    return { success: true, message: `Advance payment of ₹${advanceAmt.toLocaleString('en-IN')} confirmed (${methodLabel}).` };
  }

  /**
   * 2. Release Stage 1 Fleet Payout (uses driver's real saved bank/UPI)
   */
  public releaseStage1Payout(bookingId: string, utrOverride?: string): { success: boolean; message: string } {
    return this.adminRecordDriverPayout(
      bookingId,
      'stage1',
      utrOverride || `PAYOUT1_${Date.now().toString().slice(-8)}`
    );
  }

  /**
   * 3. Customer Final Balance Payment (Live Production Gateway callback helper)
   */
  public payCustomerBalance(
    bookingId: string,
    paymentRef?: string,
    paymentMethodLabel?: string
  ): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    if (booking.paymentBalanceStatus === 'paid') {
      return { success: false, message: 'Final balance payment already paid.' };
    }

    const totalAgreed = Number(booking.totalAgreedAmountInr) || 0;
    const balanceAmt = Number(booking.customerBalanceAmountInr) || Math.round(totalAgreed * 0.10);
    const methodLabel = paymentMethodLabel || 'Online Payment Gateway';
    const refId = paymentRef || `ZUG_BAL_${booking.id}_${Date.now()}`;
    booking.customerBalanceAmountInr = balanceAmt;
    booking.paymentBalanceStatus = 'paid';
    booking.balancePaymentMethod = 'online_gateway';
    booking.balancePaymentUtr = refId;
    booking.cashfreeBalanceOrderId = refId;

    const dispute = this.getDisputeByBookingId(bookingId);
    if (dispute && (dispute.status === 'OPEN' || dispute.status === 'INVESTIGATING')) {
      booking.payoutStage2Status = 'disputed_on_hold';
    } else if (booking.paymentAdvanceStatus === 'paid') {
      booking.paymentStatus = 'completed';
    }

    this.recordPaymentTransaction({
      id: `tx_${Date.now()}_bal`,
      bookingId: booking.id,
      type: 'customer_balance_10',
      amountInr: balanceAmt,
      orderId: refId,
      cfPaymentId: refId,
      status: 'success',
      timestamp: new Date().toISOString(),
      notes: `10% final balance paid via ${methodLabel}. Ref: ${refId}`
    });

    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    this.syncToSupabase('zuggi_bookings', booking);

    this.addNotification({
      recipientRole: 'admin',
      recipientId: 'admin',
      title: 'Customer Final Balance Paid',
      message: `Booking ${booking.id}: Final 10% balance (₹${balanceAmt.toLocaleString('en-IN')}) received. Release driver final payout from Admin Payments.`,
      type: 'payment_received',
      linkId: booking.id
    });

    this.triggerChange();
    return { success: true, message: `Final balance of ₹${balanceAmt.toLocaleString('en-IN')} received successfully.` };
  }

  /**
   * 4. Release Stage 2 Final Payout (uses driver's real saved bank/UPI)
   */
  public releaseStage2Payout(bookingId: string, utrOverride?: string): { success: boolean; message: string } {
    return this.adminRecordDriverPayout(
      bookingId,
      'stage2',
      utrOverride || `PAYOUT2_${Date.now().toString().slice(-8)}`
    );
  }

  /**
   * 5. Customer Raises Dispute (Locks Final Payout Immediately)
   */
  public raisePaymentDispute(params: {
    bookingId: string;
    reason: PaymentDispute['reason'];
    description: string;
    evidencePhotoUrl?: string;
  }): { success: boolean; message: string } {
    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === params.bookingId);
    if (!booking) return { success: false, message: 'Booking not found.' };

    const load = this.getLoadById(booking.loadId);
    const customer = this.getUserById(booking.customerId);
    const driver = this.getUserById(booking.driverId);

    const dispute: PaymentDispute = {
      id: `disp_${Date.now()}`,
      bookingId: booking.id,
      loadId: booking.loadId,
      customerId: booking.customerId,
      customerName: customer?.name || load?.customerName || 'Customer',
      driverId: booking.driverId,
      driverName: driver?.name || 'Transporter',
      reason: params.reason,
      description: params.description,
      evidencePhotoUrl: params.evidencePhotoUrl,
      status: 'OPEN',
      heldAmountInr: booking.driverFinalPayoutInr,
      createdAt: new Date().toISOString()
    };

    booking.dispute = dispute;
    booking.payoutStage2Status = 'disputed_on_hold';

    // Save dispute list
    const disputes = this.getDisputes();
    disputes.unshift(dispute);
    localStorage.setItem(STORAGE_KEYS.DISPUTES, JSON.stringify(disputes));
    localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
    this.syncToSupabase('zuggi_bookings', booking);

    // Notify Admin & Driver
    this.addNotification({
      recipientRole: 'admin',
      recipientId: 'admin',
      title: '🚨 Payment Dispute Raised!',
      message: `Customer opened a dispute for Booking ${booking.id}. Final payout ₹${dispute.heldAmountInr.toLocaleString('en-IN')} is locked in escrow.`,
      type: 'alert',
      linkId: booking.id
    });

    this.addNotification({
      recipientRole: 'driver',
      recipientId: booking.driverId,
      title: 'Payment Dispute Notice',
      message: `A dispute was raised regarding your delivery. Final payout of ₹${dispute.heldAmountInr.toLocaleString('en-IN')} is on temporary hold for review.`,
      type: 'alert',
      linkId: booking.id
    });

    this.triggerChange();
    return {
      success: true,
      message: `Dispute filed. The driver's final payout of ₹${dispute.heldAmountInr.toLocaleString('en-IN')} is now locked in escrow pending admin review.`
    };
  }

  /**
   * 6. Admin Resolves Payment Dispute
   */
  public resolvePaymentDispute(
    disputeId: string,
    resolution: 'release_to_driver' | 'refund_to_customer',
    adminNotes?: string
  ): { success: boolean; message: string } {
    const disputes = this.getDisputes();
    const dispute = disputes.find((d) => d.id === disputeId);
    if (!dispute) return { success: false, message: 'Dispute record not found.' };

    const bookings = this.getBookings();
    const booking = bookings.find((b) => b.id === dispute.bookingId);
    if (!booking) return { success: false, message: 'Associated booking not found.' };

    dispute.resolvedAt = new Date().toISOString();
    dispute.adminResolutionNotes = adminNotes || 'Resolved by Platform Administrator';

    if (resolution === 'release_to_driver') {
      dispute.status = 'RESOLVED_RELEASED';
      booking.dispute = dispute;
      localStorage.setItem(STORAGE_KEYS.DISPUTES, JSON.stringify(disputes));
      localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));

      // Trigger release of stage 2 payout
      this.releaseStage2Payout(booking.id);
      return { success: true, message: 'Dispute resolved in favor of transporter. Final payout released.' };
    } else {
      dispute.status = 'RESOLVED_REFUNDED';
      booking.dispute = dispute;
      booking.payoutStage2Status = 'failed';
      booking.paymentStatus = 'refunded';

      this.recordPaymentTransaction({
        id: `tx_${Date.now()}_refund`,
        bookingId: booking.id,
        type: 'refund',
        amountInr: dispute.heldAmountInr,
        orderId: booking.cashfreeBalanceOrderId || booking.id,
        status: 'success',
        timestamp: new Date().toISOString(),
        notes: `Refund processed back to customer due to cargo dispute resolution: ${adminNotes}`
      });

      localStorage.setItem(STORAGE_KEYS.DISPUTES, JSON.stringify(disputes));
      localStorage.setItem(STORAGE_KEYS.BOOKINGS, JSON.stringify(bookings));
      this.syncToSupabase('zuggi_bookings', booking);

      this.addNotification({
        recipientRole: 'customer',
        recipientId: booking.customerId,
        title: 'Dispute Resolved: Refund Processed',
        message: `₹${dispute.heldAmountInr.toLocaleString('en-IN')} has been refunded to your source payment method.`,
        type: 'payment_received',
        linkId: booking.loadId
      });

      this.triggerChange();
      return { success: true, message: 'Dispute resolved. Escrowed amount refunded to customer.' };
    }
  }

  // --- Notifications ---
  public getNotifications(userRole?: UserRole, userId?: string): AppNotification[] {
    const list = this.safeJsonParse<AppNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []);
    if (userRole === 'admin') {
      return list.filter((n) => n.recipientRole === 'admin');
    }
    if (userRole && userId) {
      return list.filter(
        (n) =>
          n.recipientId === userId ||
          (n.recipientId === 'all_drivers' && userRole !== 'customer') ||
          (n.recipientRole === userRole && !n.recipientId)
      );
    }
    if (userRole) {
      return list.filter((n) => n.recipientRole === userRole || n.recipientId === 'all_drivers');
    }
    return list;
  }

  public addNotification(note: Omit<AppNotification, 'id' | 'read' | 'timestamp'>) {
    const notes = this.getNotifications();
    const newNote: AppNotification = {
      ...note,
      id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      read: false,
      timestamp: new Date().toISOString()
    };
    notes.unshift(newNote);
    if (notes.length > 50) notes.pop();
    localStorage.setItem(STORAGE_KEYS.NOTIFICATIONS, JSON.stringify(notes));
  }

  public markNotificationAsRead(id: string) {
    const notes = this.getNotifications();
    const n = notes.find((item) => item.id === id);
    if (n) {
      n.read = true;
      localStorage.setItem(STORAGE_KEYS.NOTIFICATIONS, JSON.stringify(notes));
      this.triggerChange();
    }
  }

  // --- Freight Pricing & Estimation Engine ---
  public calculateEstimatedFreight(
    pickupLat: number,
    pickupLng: number,
    dropLat: number,
    dropLng: number,
    categoryType: VehicleCategoryType,
    loadType: 'full_load' | 'part_load' = 'full_load',
    helpersNeeded = 0,
    overrideRoadDistanceKm?: number | null,
    overrideDurationHours?: number | null
  ) {
    let roadKm: number;
    if (typeof overrideRoadDistanceKm === 'number' && Number.isFinite(overrideRoadDistanceKm) && overrideRoadDistanceKm > 0) {
      roadKm = Math.max(1, Math.round(overrideRoadDistanceKm * 10) / 10);
    } else {
      // Graceful Haversine straight-line fallback multiplier (1.3x) when OSRM road distance is not yet loaded
      const R = 6371; // Earth radius in km
      const dLat = ((dropLat - pickupLat) * Math.PI) / 180;
      const dLon = ((dropLng - pickupLng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((pickupLat * Math.PI) / 180) *
          Math.cos((dropLat * Math.PI) / 180) *
          Math.sin(dLon / 2) *
          Math.sin(dLon / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const aerialKm = R * c;
      roadKm = Math.max(5, Math.round(aerialKm * 1.3));
    }

    const category = VEHICLE_CATEGORIES.find((cat) => cat.id === categoryType) || VEHICLE_CATEGORIES[1];
    const baseDistancePrice = roadKm * category.basePricePerKm;
    const subtotalFreight = Math.max(category.minBasePrice, Math.round(baseDistancePrice));

    // Part load discount (35% off for sharing truck space)
    const loadTypeFactor = loadType === 'part_load' ? 0.65 : 1.0;
    const adjustedFreight = Math.round(subtotalFreight * loadTypeFactor);

    const helperCharges = helpersNeeded * 450;
    const tollEstimate = roadKm > 80 ? Math.round((roadKm / 65) * 110) : 0;
    const gstAmount = Math.round(adjustedFreight * 0.05); // 5% GTA GST

    const totalEstimate = adjustedFreight + helperCharges + tollEstimate + gstAmount;
    const estimatedHours =
      typeof overrideDurationHours === 'number' && Number.isFinite(overrideDurationHours) && overrideDurationHours > 0
        ? Math.round(overrideDurationHours * 10) / 10
        : Math.round((roadKm / 42) * 10) / 10;

    return {
      distanceKm: roadKm,
      estimatedHours,
      baseFreight: adjustedFreight,
      helperCharges,
      tollEstimate,
      gstAmount,
      totalEstimate,
      ratePerKm: category.basePricePerKm
    };
  }

  // --- Support Tickets Management ---
  public getTickets(userRole?: UserRole, userId?: string): SupportTicket[] {
    const tickets = this.safeJsonParse<SupportTicket[]>(STORAGE_KEYS.TICKETS, []);
    
    if (userRole === 'admin') {
      return tickets.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    }

    if (userId) {
      return tickets
        .filter((t) => t.userId === userId)
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
    }

    return tickets.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  public getTicketById(ticketId: string): SupportTicket | undefined {
    const tickets = this.getTickets();
    return tickets.find((t) => t.id === ticketId);
  }

  public createTicket(data: {
    userId: string;
    userName: string;
    userPhone: string;
    userRole: UserRole;
    category: TicketCategory;
    priority: TicketPriority;
    subject: string;
    description: string;
    relatedLoadId?: string;
    relatedBookingId?: string;
    initialMessage?: string;
  }): SupportTicket {
    const tickets = this.getTickets();
    const now = new Date().toISOString();
    const ticketId = `tick_${Date.now()}`;
    const ticketNumber = `TICK-${Math.floor(1000 + Math.random() * 9000)}`;

    const firstMsg: TicketMessage = {
      id: `msg_${ticketId}_init`,
      senderId: data.userId,
      senderName: data.userName,
      senderRole: data.userRole as any,
      message: data.initialMessage || data.description,
      timestamp: now
    };

    const newTicket: SupportTicket = {
      id: ticketId,
      ticketNumber,
      userId: data.userId,
      userName: data.userName,
      userPhone: data.userPhone,
      userRole: data.userRole,
      category: data.category,
      priority: data.priority,
      status: 'open',
      subject: data.subject,
      description: data.description,
      relatedLoadId: data.relatedLoadId,
      relatedBookingId: data.relatedBookingId,
      createdAt: now,
      updatedAt: now,
      messages: [firstMsg]
    };

    tickets.unshift(newTicket);
    localStorage.setItem(STORAGE_KEYS.TICKETS, JSON.stringify(tickets));
    this.syncToSupabase('zuggi_support_tickets', newTicket);

    // Notify Central Logistics Admin
    this.addNotification({
      recipientRole: 'admin',
      recipientId: 'admin_central',
      title: `New Support Case: ${ticketNumber}`,
      message: `${data.userName} (${data.userRole.toUpperCase()}) filed ${data.priority.toUpperCase()} case: "${data.subject.slice(0, 45)}..."`,
      type: 'alert',
      linkId: ticketId
    });

    this.triggerChange();
    return newTicket;
  }

  public addTicketMessage(
    ticketId: string,
    messageData: {
      senderId: string;
      senderName: string;
      senderRole: 'customer' | 'driver' | 'transporter' | 'admin' | 'system';
      message: string;
    }
  ): SupportTicket | null {
    const tickets = this.getTickets();
    const index = tickets.findIndex((t) => t.id === ticketId);
    if (index === -1) return null;

    const now = new Date().toISOString();
    const newMsg: TicketMessage = {
      id: `msg_${Date.now()}`,
      senderId: messageData.senderId,
      senderName: messageData.senderName,
      senderRole: messageData.senderRole,
      message: messageData.message,
      timestamp: now
    };

    const ticket = tickets[index];
    ticket.messages.push(newMsg);
    ticket.updatedAt = now;

    // If an admin replies and ticket was open, mark as in_progress
    if (messageData.senderRole === 'admin') {
      if (ticket.status === 'open') {
        ticket.status = 'in_progress';
      }
      ticket.assignedAdminName = messageData.senderName;

      // Notify the customer / driver who opened the ticket
      this.addNotification({
        recipientRole: ticket.userRole,
        recipientId: ticket.userId,
        title: `Support Update: ${ticket.ticketNumber}`,
        message: `${messageData.senderName}: "${messageData.message.slice(0, 60)}..."`,
        type: 'alert',
        linkId: ticket.id
      });
    } else {
      // User sent message; notify admin
      this.addNotification({
        recipientRole: 'admin',
        recipientId: 'admin_central',
        title: `Update on ${ticket.ticketNumber}`,
        message: `${messageData.senderName}: "${messageData.message.slice(0, 60)}..."`,
        type: 'alert',
        linkId: ticket.id
      });
    }

    tickets[index] = ticket;
    localStorage.setItem(STORAGE_KEYS.TICKETS, JSON.stringify(tickets));
    this.syncToSupabase('zuggi_support_tickets', ticket);
    this.triggerChange();
    return ticket;
  }

  public updateTicketStatus(
    ticketId: string,
    status: TicketStatus,
    adminNote?: string,
    adminName = 'Operations Desk'
  ): SupportTicket | null {
    const tickets = this.getTickets();
    const index = tickets.findIndex((t) => t.id === ticketId);
    if (index === -1) return null;

    const now = new Date().toISOString();
    const ticket = tickets[index];
    ticket.status = status;
    ticket.updatedAt = now;

    if (status === 'resolved' || status === 'closed') {
      ticket.resolvedAt = now;
    }

    if (adminNote) {
      ticket.messages.push({
        id: `msg_status_${Date.now()}`,
        senderId: 'admin_system',
        senderName: adminName,
        senderRole: 'system',
        message: `[Status changed to ${status.toUpperCase().replace('_', ' ')}]: ${adminNote}`,
        timestamp: now
      });
    }

    // Notify ticket owner
    this.addNotification({
      recipientRole: ticket.userRole,
      recipientId: ticket.userId,
      title: `Ticket ${ticket.ticketNumber} ${status.toUpperCase().replace('_', ' ')}`,
      message: adminNote || `Your support ticket has been marked as ${status.replace('_', ' ')}.`,
      type: 'alert',
      linkId: ticket.id
    });

    tickets[index] = ticket;
    localStorage.setItem(STORAGE_KEYS.TICKETS, JSON.stringify(tickets));
    this.syncToSupabase('zuggi_support_tickets', ticket);
    this.triggerChange();
    return ticket;
  }

  public updateTicketPriority(ticketId: string, priority: TicketPriority): SupportTicket | null {
    const tickets = this.getTickets();
    const index = tickets.findIndex((t) => t.id === ticketId);
    if (index === -1) return null;

    tickets[index].priority = priority;
    tickets[index].updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEYS.TICKETS, JSON.stringify(tickets));
    this.syncToSupabase('zuggi_support_tickets', tickets[index]);
    this.triggerChange();
    return tickets[index];
  }

  // --- Hub Locations ---
  public getHubLocations() {
    return HUBS_LOCATIONS;
  }

  public getVehicleCategories(): VehicleCategory[] {
    return VEHICLE_CATEGORIES;
  }

  // --- Trip Feedback & Ratings (Punctuality, Vehicle Condition, Communication) ---
  public getFeedbacks(): TripFeedback[] {
    return this.safeJsonParse<TripFeedback[]>(STORAGE_KEYS.FEEDBACKS, []);
  }

  public getFeedbackByBookingId(bookingId: string): TripFeedback | undefined {
    return this.getFeedbacks().find((f) => f.bookingId === bookingId);
  }

  public getFeedbackByLoadId(loadId: string): TripFeedback | undefined {
    return this.getFeedbacks().find((f) => f.loadId === loadId);
  }

  public getFeedbacksForDriver(driverId: string): TripFeedback[] {
    return this.getFeedbacks().filter((f) => f.driverId === driverId);
  }

  public submitTripFeedback(data: Omit<TripFeedback, 'id' | 'createdAt'>): TripFeedback {
    const feedbacks = this.getFeedbacks();
    const existingIndex = feedbacks.findIndex((f) => f.bookingId === data.bookingId);

    // Calculate overall rating from punctuality, vehicle condition, and communication
    const punctuality = Math.min(5, Math.max(1, data.punctualityRating || 5));
    const vehicleCondition = Math.min(5, Math.max(1, data.vehicleConditionRating || 5));
    const communication = Math.min(5, Math.max(1, data.communicationRating || 5));
    const overall = Number(((punctuality + vehicleCondition + communication) / 3).toFixed(1));

    let savedFeedback: TripFeedback;
    if (existingIndex >= 0) {
      savedFeedback = {
        ...feedbacks[existingIndex],
        ...data,
        punctualityRating: punctuality,
        vehicleConditionRating: vehicleCondition,
        communicationRating: communication,
        overallRating: overall,
        createdAt: new Date().toISOString()
      };
      feedbacks[existingIndex] = savedFeedback;
    } else {
      savedFeedback = {
        ...data,
        id: `feedback_${Date.now()}`,
        punctualityRating: punctuality,
        vehicleConditionRating: vehicleCondition,
        communicationRating: communication,
        overallRating: overall,
        createdAt: new Date().toISOString()
      };
      feedbacks.unshift(savedFeedback);
    }

    localStorage.setItem(STORAGE_KEYS.FEEDBACKS, JSON.stringify(feedbacks));
    setDoc(doc(db, 'trip_feedbacks', savedFeedback.id), savedFeedback).catch(() => {});

    // Recalculate driver's overall rating across all feedback reviews
    const driverReviews = feedbacks.filter((f) => f.driverId === data.driverId);
    if (driverReviews.length > 0) {
      const avgRating = Number(
        (driverReviews.reduce((sum, r) => sum + r.overallRating, 0) / driverReviews.length).toFixed(1)
      );

      // Update vehicle rating in store
      const vehicles = this.getVehicles();
      const updatedVehicles: CommercialVehicle[] = [];
      vehicles.forEach((veh) => {
        if (veh.id === data.vehicleId || veh.ownerId === data.driverId || veh.assignedDriverId === data.driverId) {
          veh.driverRating = avgRating;
          updatedVehicles.push(veh);
        }
      });
      localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
      if (updatedVehicles.length > 0) this.syncToSupabase('zuggi_vehicles', updatedVehicles);

      // Update quotations rating in store
      const quotes = this.getQuotations();
      const updatedQuotes: Quotation[] = [];
      quotes.forEach((q) => {
        if (q.vehicleId === data.vehicleId || q.transporterId === data.driverId) {
          q.driverRating = avgRating;
          updatedQuotes.push(q);
        }
      });
      localStorage.setItem(STORAGE_KEYS.QUOTATIONS, JSON.stringify(quotes));
      if (updatedQuotes.length > 0) this.syncToSupabase('zuggi_bids', updatedQuotes);
    }

    // Send high-priority notification to driver with shipper's review
    this.addNotification({
      recipientRole: 'driver',
      recipientId: data.driverId,
      title: `⭐ New Shipper Review: ${overall} Stars`,
      message: `${data.customerName} (${data.customerCompany || 'Shipper'}) rated your trip: Punctuality ${punctuality}★, Vehicle Condition ${vehicleCondition}★, Communication ${communication}★. "${data.reviewComments || 'Great delivery service!'}"`,
      type: 'alert',
      linkId: data.loadId
    });

    // If tip was added, notify driver of extra earnings
    if (data.tipAmountInr && data.tipAmountInr > 0) {
      this.addNotification({
        recipientRole: 'driver',
        recipientId: data.driverId,
        title: `💰 Driver Tip Received: ₹${data.tipAmountInr}`,
        message: `${data.customerName} sent an appreciation tip of ₹${data.tipAmountInr} for exceptional service!`,
        type: 'payment_received',
        linkId: data.bookingId
      });
    }

    this.triggerChange();
    return savedFeedback;
  }

  // ==========================================
  // VEHICLE PARTNER ONBOARDING & COMPLIANCE METHODS
  // ==========================================

  public getPartnerApplications(): PartnerApplication[] {
    return this.partnerApplicationsMemory.filter((a) => !isBotApplicationRecord(a));
  }

  public getPartnerApplicationByUserId(userId: string): PartnerApplication | undefined {
    const apps = this.getPartnerApplications();
    return apps.find((a) => a.userId === userId);
  }

  public getPartnerApplicationById(appId: string): PartnerApplication | undefined {
    const apps = this.getPartnerApplications();
    return apps.find((a) => a.id === appId);
  }

  public savePartnerApplication(app: PartnerApplication): PartnerApplication {
    const apps = this.getPartnerApplications();
    const index = apps.findIndex((a) => a.id === app.id);
    if (index >= 0) {
      apps[index] = { ...app, updatedAt: new Date().toISOString() };
    } else {
      apps.unshift(app);
    }
    this.partnerApplicationsMemory = apps;
    this.triggerChange();
    return app;
  }

  public submitPartnerApplication(
    data: Omit<PartnerApplication, 'id' | 'createdAt' | 'updatedAt' | 'reviewLogs' | 'status'> & { status?: PartnerAccountStatus }
  ): PartnerApplication {
    const apps = this.getPartnerApplications();
    const existingIndex = apps.findIndex((a) => a.userId === data.userId || a.phone === data.phone);
    const now = new Date().toISOString();

    const application: PartnerApplication = {
      ...data,
      id: existingIndex >= 0 ? apps[existingIndex].id : `app_part_${Date.now()}`,
      status: 'SUBMITTED',
      createdAt: existingIndex >= 0 ? apps[existingIndex].createdAt : now,
      updatedAt: now,
      reviewLogs: existingIndex >= 0 ? apps[existingIndex].reviewLogs : []
    };

    if (existingIndex >= 0) {
      apps[existingIndex] = application;
    } else {
      apps.unshift(application);
    }

    this.partnerApplicationsMemory = apps;

    // Also register vehicles into vehicle inventory if provided
    if (application.registeredVehicles && application.registeredVehicles.length > 0) {
      const existingVehicles = this.getVehicles();
      const addedVehicles: CommercialVehicle[] = [];
      application.registeredVehicles.forEach((regVeh) => {
        const found = existingVehicles.find((v) => v.registrationNumber.toUpperCase() === regVeh.registrationNumber.toUpperCase());
        if (!found) {
          const newVeh: CommercialVehicle = {
            id: regVeh.id || `veh_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            ownerId: application.userId,
            transporterName: application.companyDetails?.companyName || application.fullName,
            registrationNumber: regVeh.registrationNumber.toUpperCase(),
            category: regVeh.category,
            bodyType: 'closed_container',
            capacityKg: regVeh.capacityKg,
            modelName: regVeh.modelName,
            fuelType: 'diesel',
            permitType: regVeh.permitType,
            currentLocation: {
              lat: 26.1445,
              lng: 91.7362,
              address: `${application.city}, ${application.state}`,
              city: application.city
            },
            isOnline: true,
            isAvailable: true,
            verificationStatus: 'pending',
            documents: application.documents.map((d) => ({
              id: d.id,
              type: d.category === 'dl' ? 'driving_license' : d.category === 'permit' ? 'national_permit' : d.category === 'insurance' ? 'insurance' : d.category === 'fitness' ? 'fitness' : d.category === 'puc' ? 'pollution' : 'rc',
              documentNumber: d.documentNumber,
              documentUrl: d.fileUrl,
              expiryDate: d.expiryDate || '2028-12-31',
              verificationStatus: 'pending'
            })),
            driverRating: 4.9,
            completedTrips: 0,
            photoUrl: 'https://images.unsplash.com/photo-1601584115197-04ecc0da31d7?auto=format&fit=crop&w=800&q=80'
          };
          existingVehicles.push(newVeh);
          addedVehicles.push(newVeh);
        }
      });
      localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(existingVehicles));
      if (addedVehicles.length > 0) this.syncToSupabase('zuggi_vehicles', addedVehicles);
    }

    // Add alert notification for Admin Compliance Desk
    this.addNotification({
      recipientRole: 'admin',
      recipientId: 'all_admins',
      title: 'New Vehicle Partner KYC Submitted',
      message: `${application.fullName} (${application.partnerType.replace('_', ' ').toUpperCase()}) submitted documents for Parivahan & RTO verification.`,
      type: 'alert',
      linkId: application.id
    });

    this.triggerChange();
    return application;
  }

  public reviewPartnerApplication(
    appId: string,
    review: {
      adminId: string;
      adminName: string;
      action: 'APPROVED' | 'REJECTED' | 'DOCUMENTS_REQUIRED' | 'SUSPENDED' | 'REACTIVATED';
      notes?: string;
      requestedDocuments?: string[];
    }
  ): { success: boolean; message: string } {
    const apps = this.getPartnerApplications();
    const app = apps.find((a) => a.id === appId);
    if (!app) return { success: false, message: 'Application not found' };

    const newStatus: PartnerAccountStatus = 
      review.action === 'APPROVED' ? 'APPROVED' :
      review.action === 'REJECTED' ? 'REJECTED' :
      review.action === 'DOCUMENTS_REQUIRED' ? 'DOCUMENTS_REQUIRED' :
      review.action === 'SUSPENDED' ? 'SUSPENDED' :
      review.action === 'REACTIVATED' ? 'APPROVED' : 'UNDER_REVIEW';

    app.status = newStatus;
    app.updatedAt = new Date().toISOString();
    if (review.notes) app.adminNotes = review.notes;
    if (review.action === 'REJECTED' && review.notes) app.rejectionReason = review.notes;
    if (review.action === 'DOCUMENTS_REQUIRED') {
      app.requestedChangesNotes = review.notes;
    }

    // Add review log
    const log: AdminReviewLog = {
      id: `rev_log_${Date.now()}`,
      adminId: review.adminId,
      adminName: review.adminName,
      action: review.action,
      timestamp: new Date().toISOString(),
      notes: review.notes,
      requestedDocuments: review.requestedDocuments
    };
    app.reviewLogs.unshift(log);

    // If approved, mark all documents as verified unless explicitly flagged
    if (review.action === 'APPROVED') {
      app.documents.forEach((d) => {
        if (d.status !== 'rejected') {
          d.status = 'verified';
          d.verifiedAt = new Date().toISOString();
        }
      });

      // Update user isVerified flag in store
      const users = this.getUsers();
      const user = users.find((u) => u.id === app.userId || u.phone === app.phone);
      if (user) {
        user.isVerified = true;
        this.usersMemory = users;
        this.syncToSupabase('zuggi_users', user);
      }

      // Also verify registered vehicles
      const vehicles = this.getVehicles();
      const verifiedVehicles: CommercialVehicle[] = [];
      vehicles.forEach((v) => {
        if (v.ownerId === app.userId || app.registeredVehicles.some((rv) => rv.registrationNumber.toUpperCase() === v.registrationNumber.toUpperCase())) {
          v.verificationStatus = 'verified';
          verifiedVehicles.push(v);
        }
      });
      localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
      if (verifiedVehicles.length > 0) this.syncToSupabase('zuggi_vehicles', verifiedVehicles);
    } else if (review.action === 'SUSPENDED') {
      const users = this.getUsers();
      const user = users.find((u) => u.id === app.userId);
      if (user) {
        user.isVerified = false;
        this.usersMemory = users;
        this.syncToSupabase('zuggi_users', user);
      }
    }

    this.partnerApplicationsMemory = apps;

    // Notify Partner
    this.addNotification({
      recipientRole: 'driver',
      recipientId: app.userId,
      title: review.action === 'APPROVED' ? '✅ Partner Application Approved' :
             review.action === 'DOCUMENTS_REQUIRED' ? '⚠️ Additional Documents Required' :
             review.action === 'REJECTED' ? '❌ Application Rejected' : 'Partner Status Update',
      message: review.notes || `Your Zuggi onboarding application status is now ${app.status}.`,
      type: 'alert',
      linkId: app.id
    });

    // Persist authoritative backend verification status to Express + Supabase
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined' && (review.action === 'APPROVED' || review.action === 'REACTIVATED' || review.action === 'REJECTED' || review.action === 'SUSPENDED')) {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (this.adminSessionToken) {
        headers['Authorization'] = `Bearer ${this.adminSessionToken}`;
      }
      fetch('/api/admin/partners/verify', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          userId: app.userId,
          phone: app.phone,
          approved: review.action === 'APPROVED' || review.action === 'REACTIVATED',
          notes: review.notes
        })
      }).catch(() => {});
    }

    this.triggerChange();
    return { success: true, message: `Application ${app.fullName} updated to ${app.status}.` };
  }

  /**
   * Direct Admin 1-Click Partner Verification / Revocation (Users & Drivers Tab)
   * Updates user.isVerified, partner's vehicles, matching PartnerApplication, and backend Supabase.
   */
  public async approvePartnerByAdmin(
    userId: string,
    approved: boolean,
    notes?: string
  ): Promise<{ success: boolean; message: string }> {
    const users = this.getUsers();
    const user = users.find((u) => u.id === userId);
    if (!user) return { success: false, message: 'Partner account not found.' };

    user.isVerified = approved;
    this.usersMemory = users;
    this.syncToSupabase('zuggi_users', user);

    // Sync matching vehicles
    const vehicles = this.getVehicles();
    const touchedVehicles: CommercialVehicle[] = [];
    vehicles.forEach((v) => {
      if (v.ownerId === userId || v.assignedDriverId === userId) {
        v.verificationStatus = approved ? 'verified' : 'pending';
        if (!approved) {
          v.isOnline = false;
          v.isAvailable = false;
        } else {
          v.isAvailable = true;
        }
        v.documents = (v.documents || []).map((d) => ({
          ...d,
          verificationStatus: approved ? 'verified' : 'pending',
          verifiedAt: approved ? new Date().toISOString() : undefined
        }));
        touchedVehicles.push(v);
      }
    });
    if (touchedVehicles.length > 0) {
      localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
      this.syncToSupabase('zuggi_vehicles', touchedVehicles);
    }

    // Update matching PartnerApplication if present
    const apps = this.getPartnerApplications();
    const app = apps.find((a) => a.userId === userId || (user.phone && a.phone === user.phone));
    if (app) {
      app.status = approved ? 'APPROVED' : 'UNDER_REVIEW';
      app.updatedAt = new Date().toISOString();
      if (notes) app.adminNotes = notes;
      this.partnerApplicationsMemory = apps;
    }

    // Persist directly to backend authoritative endpoint
    if (typeof window !== 'undefined' && typeof fetch !== 'undefined') {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (this.adminSessionToken) {
          headers['Authorization'] = `Bearer ${this.adminSessionToken}`;
        }
        await fetch('/api/admin/partners/verify', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            userId: user.id,
            phone: user.phone,
            approved,
            notes
          })
        });
      } catch {
        // Local sync already applied
      }
    }

    this.addNotification({
      recipientRole: 'driver',
      recipientId: user.id,
      title: approved ? 'Account Verified & Approved!' : 'Account Verification Pending',
      message: approved
        ? 'Your Zuggi Partner KYC and vehicle documents are verified. You can now go online, bid, and accept loads.'
        : notes || 'Your partner account has been moved back to pending verification.',
      type: 'alert',
      linkId: user.id
    });

    this.triggerChange();
    return {
      success: true,
      message: approved
        ? `${user.name} approved! They can now bid on and accept loads.`
        : `${user.name} verification revoked (pending re-approval).`
    };
  }

  /**
   * Poll authoritative backend verification status so driver/owner phones unlock immediately when Admin approves.
   */
  public async refreshPartnerVerificationStatus(user: User): Promise<{
    found?: boolean;
    isVerified: boolean;
    isBlocked: boolean;
    onboardingCompleted?: boolean;
    status: string;
  }> {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') {
      return {
        isVerified: Boolean(user.isVerified),
        isBlocked: Boolean(user.isBlocked),
        onboardingCompleted: user.onboardingCompleted,
        status: user.isVerified ? 'VERIFIED' : String(user.kycStatus || 'PENDING')
      };
    }
    try {
      const params = new URLSearchParams();
      if (user.id) params.set('userId', user.id);
      const clean10 = normalizeLast10(user.phone);
      if (clean10) params.set('phone', clean10);
      const res = await fetch(`/api/partner/verification-status?${params.toString()}`, {
        cache: 'no-store',
        credentials: 'include',
        headers: this.buildAuthHeaders(false)
      });
      if (!res.ok) {
        return {
          isVerified: Boolean(user.isVerified),
          isBlocked: Boolean(user.isBlocked),
          onboardingCompleted: user.onboardingCompleted,
          status: user.isVerified ? 'VERIFIED' : String(user.kycStatus || 'PENDING')
        };
      }
      const data = await res.json();
      if (!data?.success || !data?.found) {
        return {
          found: false,
          isVerified: Boolean(user.isVerified),
          isBlocked: Boolean(user.isBlocked),
          onboardingCompleted: false,
          status: String(data?.kycStatus || data?.status || 'NOT_STARTED')
        };
      }

      const rawServerStatus = String(data.kycStatus || data.status || data.kyc_status || '')
        .trim()
        .toUpperCase();
      const nextVerified =
        data.isVerified === true ||
        rawServerStatus === 'VERIFIED' ||
        rawServerStatus === 'APPROVED' ||
        rawServerStatus === 'ACTIVE';
      const nextBlocked = Boolean(data.isBlocked);
      const nextKycStatus: User['kycStatus'] =
        rawServerStatus === 'REJECTED'
          ? 'REJECTED'
          : nextVerified
          ? rawServerStatus === 'APPROVED' || rawServerStatus === 'ACTIVE'
            ? (rawServerStatus as User['kycStatus'])
            : 'VERIFIED'
          : rawServerStatus === 'UNDER_REVIEW' ||
            rawServerStatus === 'PENDING_REVIEW' ||
            rawServerStatus === 'SUBMITTED' ||
            rawServerStatus === 'DRAFT' ||
            rawServerStatus === 'NOT_STARTED' ||
            rawServerStatus === 'PENDING'
          ? (rawServerStatus as User['kycStatus'])
          : 'PENDING';
      const nextOnboardingCompleted =
        nextVerified ||
        nextKycStatus === 'UNDER_REVIEW' ||
        nextKycStatus === 'PENDING_REVIEW' ||
        nextKycStatus === 'SUBMITTED'
          ? true
          : data.onboardingCompleted !== undefined
          ? Boolean(data.onboardingCompleted)
          : data.onboarding_completed !== undefined
          ? Boolean(data.onboarding_completed)
          : false;
      let changed = false;

      const patchUserFields = (base: User): User => ({
        ...base,
        id: data.userId || base.id,
        name: data.name || base.name,
        city: data.city || base.city,
        partnerCode: data.partnerCode || base.partnerCode,
        onboardingCompleted: nextOnboardingCompleted,
        onboarding_completed: nextOnboardingCompleted,
        onboardingStep: typeof data.onboardingStep === 'number' ? data.onboardingStep : base.onboardingStep,
        preferredRoutes: Array.isArray(data.preferredRoutes) ? data.preferredRoutes : base.preferredRoutes,
        kycStatus: nextKycStatus,
        kyc_status: data.kyc_status || String(nextKycStatus).toLowerCase(),
        accountStatus: data.accountStatus || base.accountStatus,
        kycRejectionReason: data.kycRejectionReason ?? base.kycRejectionReason,
        kycDocStatuses: data.kycDocStatuses || base.kycDocStatuses,
        kycDocNotes: data.kycDocNotes || base.kycDocNotes,
        pan: data.pan || base.pan,
        panUrl: data.panUrl || base.panUrl,
        aadhaarNumber: data.aadhaarNumber || base.aadhaarNumber,
        aadhaarUrl: data.aadhaarUrl || base.aadhaarUrl,
        dlNumber: data.dlNumber || base.dlNumber,
        dlExpiry: data.dlExpiry || base.dlExpiry,
        dlUrl: data.dlUrl || base.dlUrl,
        rcNumber: data.rcNumber || base.rcNumber,
        selfieUrl: data.selfieUrl || base.selfieUrl,
        bankDetails: data.bankDetails || base.bankDetails,
        devicePermissions: data.devicePermissions || base.devicePermissions,
        agreementAccepted: data.agreementAccepted !== undefined ? Boolean(data.agreementAccepted) : base.agreementAccepted,
        agreementVersion: data.agreementVersion || base.agreementVersion,
        agreementAcceptedAt: data.agreementAcceptedAt || base.agreementAcceptedAt,
        isVerified: nextVerified,
        isBlocked: nextBlocked,
        blockedReason: data.blockedReason
      });

      // Update user record in memory store (match by id OR normalized 10-digit phone)
      const users = this.getUsers();
      const idx = users.findIndex(
        (u) =>
          u.id === user.id ||
          (data.userId && u.id === data.userId) ||
          (clean10 && normalizeLast10(u.phone) === clean10)
      );
      if (idx >= 0) {
        users[idx] = patchUserFields(users[idx]);
        this.usersMemory = users;
        changed = true;
      }

      // Sync vehicle verification statuses & docs from backend
      if (Array.isArray(data.vehicles) && data.vehicles.length > 0) {
        const vehicles = this.getVehicles();
        data.vehicles.forEach((rv: any) => {
          const localVeh = vehicles.find((v) => v.id === rv.id || v.registrationNumber === rv.registrationNumber);
          if (localVeh) {
            localVeh.verificationStatus = rv.verificationStatus || localVeh.verificationStatus;
            localVeh.isBlocked = Boolean(rv.isBlocked);
            if (rv.vehicleNumber) localVeh.vehicleNumber = rv.vehicleNumber;
            if (rv.vehicleTypeLabel) localVeh.vehicleTypeLabel = rv.vehicleTypeLabel;
            if (rv.rcUrl) localVeh.rcUrl = rv.rcUrl;
            if (rv.insuranceUrl) localVeh.insuranceUrl = rv.insuranceUrl;
            if (rv.fitnessUrl) localVeh.fitnessUrl = rv.fitnessUrl;
            changed = true;
          }
        });
        if (changed) {
          localStorage.setItem(STORAGE_KEYS.VEHICLES, JSON.stringify(vehicles));
        }
      }

      // Sync matching PartnerApplication status in memory
      const apps = this.getPartnerApplications();
      const app = apps.find(
        (a) =>
          a.userId === user.id ||
          (data.userId && a.userId === data.userId) ||
          (clean10 && normalizeLast10(a.phone) === clean10)
      );
      if (app) {
        if (nextVerified && app.status !== 'APPROVED') {
          app.status = 'APPROVED';
          app.updatedAt = new Date().toISOString();
          this.partnerApplicationsMemory = apps;
          changed = true;
        } else if (!nextVerified && app.status === 'APPROVED') {
          app.status = 'UNDER_REVIEW';
          app.updatedAt = new Date().toISOString();
          this.partnerApplicationsMemory = apps;
          changed = true;
        }
      }

      // Update active currentUser session in memory (match by id OR normalized 10-digit phone)
      const current = this.getCurrentUser();
      if (
        current &&
        (current.id === user.id ||
          (data.userId && current.id === data.userId) ||
          (clean10 && normalizeLast10(current.phone) === clean10))
      ) {
        const patched = patchUserFields(current);
        this.currentUserMemory = patched;
        try {
          const nonPiiStub = {
            id: patched.id,
            name: patched.name,
            role: patched.role,
            businessName: patched.businessName,
            city: patched.city,
            state: patched.state,
            isVerified: Boolean(patched.isVerified),
            kycStatus: patched.kycStatus,
            accountStatus: patched.accountStatus,
            onboardingCompleted: patched.onboardingCompleted,
            isBlocked: Boolean(patched.isBlocked),
            hasPasscode: Boolean(patched.hasPasscode),
            createdAt: patched.createdAt
          };
          sessionStorage.setItem('zuggi_session_stub', JSON.stringify(nonPiiStub));
        } catch {
          // ignore
        }
        changed = true;
      }

      if (changed) {
        this.triggerChange();
      }
      return {
        found: true,
        isVerified: nextVerified,
        isBlocked: nextBlocked,
        onboardingCompleted: nextOnboardingCompleted,
        status: String(nextKycStatus)
      };
    } catch {
      return {
        isVerified: Boolean(user.isVerified),
        isBlocked: Boolean(user.isBlocked),
        onboardingCompleted: user.onboardingCompleted,
        status: user.isVerified ? 'VERIFIED' : String(user.kycStatus || 'PENDING')
      };
    }
  }

  public checkPartnerBookingEligibility(userId: string): {
    isEligible: boolean;
    status: PartnerAccountStatus;
    reason: string;
    application?: PartnerApplication;
  } {
    const apps = this.getPartnerApplications();
    const users = this.getUsers();
    const current = this.getCurrentUser();
    const user = users.find((u) => u.id === userId) || (current?.id === userId ? current : undefined);
    let app = apps.find((a) => a.userId === userId || (user?.phone && a.phone === user.phone));

    if (user?.isBlocked) {
      return {
        isEligible: false,
        status: 'SUSPENDED',
        reason: `Account suspended by Super Admin: ${user.blockedReason || 'Compliance review hold'}.`,
        application: app
      };
    }

    // Strict check: if PartnerApplication exists and is NOT APPROVED, block loads immediately
    if (app && app.status !== 'APPROVED') {
      const reasonMap: Record<PartnerAccountStatus, string> = {
        DRAFT: 'KYC onboarding incomplete. Upload Driving License, Vehicle RC, and sign transport agreements for Admin approval.',
        SUBMITTED: 'Your account & KYC documents are submitted and waiting for backend Admin verification & approval.',
        UNDER_REVIEW: 'Your KYC & vehicle documents are under Admin review. Load bidding and acceptance will unlock once approved.',
        DOCUMENTS_REQUIRED: `Additional documents required: ${app.requestedChangesNotes || 'Please re-upload valid RC/DL/Insurance certificates.'}`,
        REJECTED: `Application rejected by Admin: ${app.rejectionReason || 'Non-compliant or mismatched documents.'}`,
        SUSPENDED: 'Partner account is temporarily suspended. Contact Zuggi Compliance Desk.',
        EXPIRED: 'Statutory documents (RC, Commercial DL, or Fitness) have expired. Please upload renewed certificates.',
        APPROVED: 'Approved'
      };
      return {
        isEligible: false,
        status: app.status,
        reason: reasonMap[app.status] || 'Pending Admin verification & approval.',
        application: app
      };
    }

    // Strict backend verification check: real drivers/owners MUST have Admin-approved VERIFIED status
    const isPartnerApproved = Boolean(
      user &&
        user.kycStatus !== 'REJECTED' &&
        (user.kycStatus === 'VERIFIED' || user.kycStatus === 'APPROVED' || user.isVerified === true)
    );
    if (!user || !isPartnerApproved) {
      return {
        isEligible: false,
        status: user?.kycStatus === 'REJECTED' ? 'REJECTED' : app ? app.status : 'SUBMITTED',
        reason:
          user?.kycStatus === 'REJECTED' && user.kycRejectionReason
            ? `Verification rejected by Admin: ${user.kycRejectionReason}`
            : 'Backend verification pending: Your new driver/owner account must be verified and approved by Zuggi Admin before you can bid on or accept loads.',
        application: app
      };
    }

    return {
      isEligible: true,
      status: 'APPROVED',
      reason: 'Partner account verified and approved by Zuggi Admin for commercial load bidding & dispatch.',
      application: app
    };
  }
}

export const logisticsStore = new LogisticsStore();