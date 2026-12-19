/**
 * VahanSetu Freight - Commercial Goods Transportation Platform
 * Target Market: India (Assam & Northeast Core, Expanding Nationwide)
 * Production Architecture: Strict Role-Based Access Control & Centralized Firestore Backend
 */

import React, { useState, useEffect, Suspense, lazy } from 'react';
import { User, UserRole } from './types';
import { logisticsStore } from './services/store';
import { authService } from './services/authService';
import { setupFcmPushForUser } from './services/fcmClient';
import { SUPER_ADMIN_EMAIL, testFirestoreConnection } from './services/firebase';
import { Header } from './components/shared/Header';
import type { RebookTripPrefill } from './services/businessClient';
import { LandingPage } from './components/landing/LandingPage';
import { isSeoLandingRoute } from './data/seoLandingPages';
import { isSeoLocationRoute } from './data/seoLocations';
import { isSeoGuideRoute } from './data/seoGuides';
import { ToastContainer, showToast } from './components/shared/Toast';
import { FloatingWhatsAppButton } from './components/shared/FloatingWhatsAppButton';

// Code-split heavy non-homepage portals, maps, PDF tools, and modals so the homepage JS stays tiny
const CustomerHome = lazy(() => import('./components/customer/CustomerHome').then((m) => ({ default: m.CustomerHome })));
const CustomerLoadDetails = lazy(() => import('./components/customer/CustomerLoadDetails').then((m) => ({ default: m.CustomerLoadDetails })));
const CreateLoadModal = lazy(() => import('./components/customer/CreateLoadModal').then((m) => ({ default: m.CreateLoadModal })));
const CustomerProfileModal = lazy(() => import('./components/customer/CustomerProfileModal').then((m) => ({ default: m.CustomerProfileModal })));
const BusinessDashboard = lazy(() => import('./components/business/BusinessDashboard').then((m) => ({ default: m.BusinessDashboard })));
const FindLoads = lazy(() => import('./components/driver/FindLoads').then((m) => ({ default: m.FindLoads })));
const DriverTripExecution = lazy(() => import('./components/driver/DriverTripExecution').then((m) => ({ default: m.DriverTripExecution })));
const DriverFleetManagement = lazy(() => import('./components/driver/DriverFleetManagement').then((m) => ({ default: m.DriverFleetManagement })));
const DriverEarnings = lazy(() => import('./components/driver/DriverEarnings').then((m) => ({ default: m.DriverEarnings })));
const DriverTripHistory = lazy(() => import('./components/driver/DriverTripHistory').then((m) => ({ default: m.DriverTripHistory })));
const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const AdminSingleLoadMapPage = lazy(() => import('./components/admin/AdminSingleLoadMapPage').then((m) => ({ default: m.AdminSingleLoadMapPage })));
const CreatorPortal = lazy(() => import('./components/creator/CreatorPortal').then((m) => ({ default: m.CreatorPortal })));
const InvoiceModal = lazy(() => import('./components/shared/InvoiceModal').then((m) => ({ default: m.InvoiceModal })));
const KycManagerModal = lazy(() => import('./components/shared/KycManagerModal').then((m) => ({ default: m.KycManagerModal })));
const SupportTicketModal = lazy(() => import('./components/shared/SupportTicketModal').then((m) => ({ default: m.SupportTicketModal })));
const AuthModal = lazy(() => import('./components/auth/AuthModal').then((m) => ({ default: m.AuthModal })));
const PublicRouteView = lazy(() => import('./components/landing/PublicRouteView').then((m) => ({ default: m.PublicRouteView })));
const LegalPagesView = lazy(() => import('./components/landing/LegalPagesView').then((m) => ({ default: m.LegalPagesView })));
const AboutContactPagesView = lazy(() => import('./components/landing/AboutContactPagesView').then((m) => ({ default: m.AboutContactPagesView })));
const SeoLandingPageView = lazy(() => import('./components/landing/SeoLandingPageView').then((m) => ({ default: m.SeoLandingPageView })));
const NotFoundView = lazy(() => import('./components/landing/NotFoundView').then((m) => ({ default: m.NotFoundView })));
const FreeBiltyMakerPage = lazy(() => import('./components/tools/FreeBiltyMakerPage').then((m) => ({ default: m.FreeBiltyMakerPage })));
const FreightCalculatorPage = lazy(() => import('./components/tools/FreightCalculatorPage').then((m) => ({ default: m.FreightCalculatorPage })));
const GstFreightInvoicePage = lazy(() => import('./components/tools/GstFreightInvoicePage').then((m) => ({ default: m.GstFreightInvoicePage })));
const CityHubPage = lazy(() => import('./components/landing/CityHubPage').then((m) => ({ default: m.CityHubPage })));
const GuidesView = lazy(() => import('./components/landing/GuidesView').then((m) => ({ default: m.GuidesView })));
const MobileAppInstallModal = lazy(() => import('./components/mobile/MobileAppInstallModal').then((m) => ({ default: m.MobileAppInstallModal })));
const MobileBottomNav = lazy(() => import('./components/mobile/MobileBottomNav').then((m) => ({ default: m.MobileBottomNav })));
const DriverWebTrackingPage = lazy(() => import('./components/tracking/DriverWebTrackingPage').then((m) => ({ default: m.DriverWebTrackingPage })));
const PublicShipmentTrackPage = lazy(() => import('./components/tracking/PublicShipmentTrackPage').then((m) => ({ default: m.PublicShipmentTrackPage })));
const PartnerPermissionsModal = lazy(() => import('./components/partner/PartnerPermissionsModal').then((m) => ({ default: m.PartnerPermissionsModal })));
const PartnerAppEntry = lazy(() => import('./components/partner/PartnerAppEntry').then((m) => ({ default: m.PartnerAppEntry })));
const PartnerOnboardingWizard = lazy(() => import('./components/partner/PartnerOnboardingWizard').then((m) => ({ default: m.PartnerOnboardingWizard })));
const PartnerTopBar = lazy(() => import('./components/partner/PartnerTopBar').then((m) => ({ default: m.PartnerTopBar })));
const PartnerProfileTab = lazy(() => import('./components/partner/PartnerProfileTab').then((m) => ({ default: m.PartnerProfileTab })));
import { ShieldAlert, LogIn, Lock, Truck, Building2, ArrowRight, ShieldCheck } from 'lucide-react';
import { AppPortalMode, detectPortalMode, isPartnerRole, navigateToPortal } from './utils/portalMode';
import { isPartnerKycVerified, isPartnerUserRole, shouldGatePartnerOnboarding } from './utils/partnerOnboarding';
import { resolvePartnerActiveTrip } from './utils/partnerAssignment';
import {
  areCoreDriverPermissionsGranted,
  getDevicePermissionsSnapshot,
  hasAcknowledgedPartnerPermissions
} from './utils/devicePermissions';
import { applyClientSeo, navigateSpa } from './utils/seo';

function isBusinessDashboardRoute(pathname: string): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase();
  return clean === '/business/dashboard';
}

function isCreatorRoute(pathname: string): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase();
  return clean === '/creator';
}

function isAdminRoute(pathname: string): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase();
  return clean === '/admin' || clean === '/admin-login' || clean.startsWith('/admin/map/');
}

function extractAdminMapLoadId(pathname: string, search = ''): string | null {
  const clean = (pathname || '/').replace(/\/+$/, '');
  const match = clean.match(/^\/admin\/map\/([^/]+)$/i);
  if (match && match[1]) {
    try {
      return decodeURIComponent(match[1]).trim() || null;
    } catch {
      return match[1].trim() || null;
    }
  }
  if (clean.toLowerCase() === '/track' && search) {
    const sp = new URLSearchParams(search);
    if (sp.get('mode')?.toLowerCase() === 'admin') {
      const id = (sp.get('id') || sp.get('loadId') || '').trim();
      if (id) return id;
    }
  }
  return null;
}

function isPublicCatalogRoute(pathname: string): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  return (
    clean === '/freight' ||
    clean.startsWith('/freight/') ||
    clean === '/corridors' ||
    clean.startsWith('/corridors/') ||
    clean === '/fleet' ||
    clean.startsWith('/fleet/')
  );
}

function isLegalRoute(pathname: string): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase();
  return (
    clean === '/privacy' ||
    clean === '/privacy-policy' ||
    clean === '/terms' ||
    clean === '/terms-and-conditions' ||
    clean === '/refund-policy' ||
    clean === '/delete-account' ||
    clean === '/account-deletion'
  );
}

function isAboutOrContactRoute(pathname: string): 'about' | 'contact' | null {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase();
  if (clean === '/about') return 'about';
  if (clean === '/contact') return 'contact';
  return null;
}

function isFreeToolRoute(pathname: string): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase();
  return (
    clean === '/tools/free-bilty-maker' ||
    clean === '/tools/freight-calculator' ||
    clean === '/tools/gst-freight-invoice'
  );
}

function isPublicTrackRoute(pathname: string): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '').toLowerCase();
  return clean === '/track';
}

function isKnownSignedOutRoute(pathname: string): boolean {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  return (
    clean === '/' ||
    clean === '/about' ||
    clean === '/contact' ||
    clean === '/track' ||
    clean === '/partner' ||
    clean === '/driver-app' ||
    isBusinessDashboardRoute(clean) ||
    isCreatorRoute(clean) ||
    isAdminRoute(clean) ||
    isLegalRoute(clean) ||
    isFreeToolRoute(clean) ||
    isPublicCatalogRoute(clean) ||
    isSeoLandingRoute(clean) ||
    isSeoLocationRoute(clean) ||
    isSeoGuideRoute(clean)
  );
}

export default function App() {
  const [portalMode, setPortalMode] = useState<AppPortalMode>(() => detectPortalMode());
  const [currentPath, setCurrentPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [currentUser, setCurrentUser] = useState<User | null>(() => logisticsStore.getCurrentUser());
  // Tracks whether Supabase has confirmed the latest profile & KYC/onboarding status for the active partner
  const [resolvedPartnerKey, setResolvedPartnerKey] = useState<string | null>(null);
  const [isBootSessionChecking, setIsBootSessionChecking] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return !logisticsStore.isSessionHydrated() && Boolean(logisticsStore.getCurrentUser());
  });

  // Zero-login Driver Link Web GPS route detection (/track/driver?token=...&trip_id=...)
  const [driverLinkParams, setDriverLinkParams] = useState<{ tripId: string; token: string } | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const isDriverTrackPath =
      window.location.pathname.startsWith('/track/driver') || params.get('track_driver') === '1';
    if (!isDriverTrackPath) return null;
    return {
      tripId: params.get('trip_id') || '',
      token: params.get('token') || ''
    };
  });

  // Authentication Modal State (strictly connected with isAuthOpen and initialRole state flags)
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [initialRole, setInitialRole] = useState<'customer' | 'driver' | 'admin'>('customer');
  const [initialLoginMethod, setInitialLoginMethod] = useState<'passcode' | 'otp'>('passcode');
  const [initialAdminMode, setInitialAdminMode] = useState<'staff' | 'owner'>('staff');
  const [authInitialPhone, setAuthInitialPhone] = useState<string>('');
  const [authAutoSendOtp, setAuthAutoSendOtp] = useState<boolean>(false);

  // Mobile App / APK Install Modal State
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showPartnerPermissionsModal, setShowPartnerPermissionsModal] = useState(false);

  // Customer Navigation State
  const [customerActiveLoadId, setCustomerActiveLoadId] = useState<string | null>(null);
  const [showCreateLoadModal, setShowCreateLoadModal] = useState(false);
  const [rebookPrefill, setRebookPrefill] = useState<RebookTripPrefill | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showKycModal, setShowKycModal] = useState(false);
  const [showSupportModal, setShowSupportModal] = useState(false);
  const [supportPreselectedLoadId, setSupportPreselectedLoadId] = useState<string | undefined>(undefined);

  // Driver / Partner Navigation Subviews: 'home' | 'find_loads' | 'trip' | 'fleet' | 'earnings' | 'history' | 'profile'
  const [driverSubView, setDriverSubView] = useState<'home' | 'find_loads' | 'trip' | 'fleet' | 'earnings' | 'history' | 'profile'>(() => {
    if (typeof window !== 'undefined') {
      const view = new URLSearchParams(window.location.search).get('view')?.toLowerCase();
      if (view === 'trips' || view === 'trip') return 'trip';
      if (view === 'earnings') return 'earnings';
      if (view === 'profile') return 'profile';
      if (view === 'fleet') return 'fleet';
      if (view === 'find_loads' || view === 'loads') return 'find_loads';
    }
    return 'find_loads';
  });
  const [activeDriverBookingId, setActiveDriverBookingId] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);

  // Invoice Modal State
  const [activeInvoiceBookingId, setActiveInvoiceBookingId] = useState<string | null>(null);

  // Auto-prompt drivers/partners for required Location, Camera, Notifications & Contacts on first sign-in or app install
  useEffect(() => {
    const openManually = () => setShowPartnerPermissionsModal(true);
    window.addEventListener('zuggi-open-partner-permissions', openManually);
    const onAppInstalled = () => {
      const user = logisticsStore.getCurrentUser();
      if (user && isPartnerRole(user.role)) {
        setShowPartnerPermissionsModal(true);
      }
    };
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('zuggi-open-partner-permissions', openManually);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  // Always fetch latest partner profile & KYC status from Supabase on boot/login BEFORE deciding Onboarding vs Dashboard
  const currentPartnerCheckKey =
    currentUser && isPartnerUserRole(currentUser.role)
      ? `${currentUser.id}:${(currentUser.phone || '').replace(/\D/g, '').slice(-10)}`
      : null;
  const isPartnerStatusLoading = Boolean(
    isBootSessionChecking ||
      (currentPartnerCheckKey && resolvedPartnerKey !== currentPartnerCheckKey)
  );

  useEffect(() => {
    let active = true;
    const ensureSessionHydrated = async () => {
      if (logisticsStore.isSessionHydrated()) {
        if (active) setIsBootSessionChecking(false);
        return;
      }
      try {
        await logisticsStore.hydrateSessionFromServer();
      } finally {
        if (active) setIsBootSessionChecking(false);
      }
    };
    void ensureSessionHydrated();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!currentUser) {
      if (resolvedPartnerKey !== null) setResolvedPartnerKey(null);
      return;
    }
    if (!isPartnerUserRole(currentUser.role)) return;
    if (isBootSessionChecking) return;
    const checkKey = `${currentUser.id}:${(currentUser.phone || '').replace(/\D/g, '').slice(-10)}`;
    if (resolvedPartnerKey === checkKey) return;

    let active = true;
    const verifyPartnerFromSupabase = async () => {
      try {
        await logisticsStore.refreshPartnerVerificationStatus(currentUser);
      } finally {
        if (active) {
          const latest = logisticsStore.getCurrentUser() || currentUser;
          const latestKey = `${latest.id}:${(latest.phone || '').replace(/\D/g, '').slice(-10)}`;
          setCurrentUser(latest);
          setResolvedPartnerKey(latestKey);
        }
      }
    };
    void verifyPartnerFromSupabase();
    return () => {
      active = false;
    };
  }, [currentUser?.id, currentUser?.phone, currentUser?.role, isBootSessionChecking, resolvedPartnerKey]);

  useEffect(() => {
    if (!currentUser || !isPartnerRole(currentUser.role)) return;
    if (isPartnerStatusLoading) return;
    // PartnerOnboardingWizard renders its own full-screen "Enable Essential Permissions" screen before Step 1
    if (shouldGatePartnerOnboarding(currentUser)) return;
    if (hasAcknowledgedPartnerPermissions(currentUser.id)) return;
    let cancelled = false;
    getDevicePermissionsSnapshot().then((snap) => {
      if (cancelled) return;
      if (!areCoreDriverPermissionsGranted(snap)) {
        setShowPartnerPermissionsModal(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.role, currentUser?.onboardingCompleted, currentUser?.kycStatus, isPartnerStatusLoading]);

  // Test Firestore Connection on boot per Skill constraint
  useEffect(() => {
    testFirestoreConnection();
  }, []);

  // Register FCM Web Push notification token to Supabase whenever a Shipper or Driver signs in
  useEffect(() => {
    if (!currentUser?.id) return;
    let active = true;
    let cleanup: (() => void) | undefined;

    setupFcmPushForUser(currentUser, (includeJson) => logisticsStore.buildAuthHeaders(includeJson))
      .then((unsub) => {
        if (active) {
          cleanup = unsub;
        } else {
          unsub();
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      cleanup?.();
    };
  }, [currentUser?.id, currentUser?.role]);

  // Lightweight 3-minute activity heartbeat updating last_seen_at in zuggi_users while app is open
  useEffect(() => {
    if (!currentUser?.id) return;
    const HEARTBEAT_MS = 3 * 60 * 1000;
    let active = true;
    let lastSentAt = 0;

    const sendHeartbeat = () => {
      if (!active || document.hidden) return;
      const now = Date.now();
      if (now - lastSentAt < 60 * 1000) return;
      lastSentAt = now;
      fetch('/api/auth/heartbeat', {
        method: 'POST',
        credentials: 'include',
        headers: logisticsStore.buildAuthHeaders(false)
      }).catch(() => {});
    };

    // Initial ping shortly after session loads so restored tabs mark the user Online promptly
    const initialTimer = window.setTimeout(sendHeartbeat, 2000);
    const intervalId = window.setInterval(sendHeartbeat, HEARTBEAT_MS);
    const handleVisibilityChange = () => {
      if (!document.hidden && Date.now() - lastSentAt >= HEARTBEAT_MS) {
        sendHeartbeat();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentUser?.id]);

  // Track device network status for highway offline banner
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Dynamically resolve the logged-in partner's current active booking strictly by authoritative load/booking partner assignment
  const resolvePartnerActiveBookingId = (user: User | null): string | null => {
    if (!user || !isPartnerRole(user.role)) return null;
    const activeTrip = resolvePartnerActiveTrip(
      logisticsStore.getBookings(),
      logisticsStore.getLoads(),
      user
    );
    return activeTrip?.bookingId || null;
  };

  const [partnerActiveTripId, setPartnerActiveTripId] = useState<string | null>(() =>
    resolvePartnerActiveBookingId(logisticsStore.getCurrentUser())
  );

  // Sync current user state and active trip ID from logisticsStore, with 12s + focus live refresh for partners
  useEffect(() => {
    const update = () => {
      const u = logisticsStore.getCurrentUser();
      setCurrentUser(u || null);
      setPartnerActiveTripId(resolvePartnerActiveBookingId(u || null));
    };
    update();
    const unsub = logisticsStore.subscribe(update);
    const runPartnerPoll = () => {
      const u = logisticsStore.getCurrentUser();
      if (!u || !isPartnerRole(u.role)) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void logisticsStore.forceLiveRefresh().catch(() => {});
    };
    const intervalId = window.setInterval(runPartnerPoll, 12_000);
    const onFocus = () => runPartnerPoll();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runPartnerPoll();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsub();
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Redirect /driver-app -> /partner, /privacy -> /privacy-policy, and /terms-and-conditions -> /terms cleanly
  useEffect(() => {
    const normalizeCanonicalAliases = () => {
      if (typeof window === 'undefined') return;
      const clean = (window.location.pathname || '/').replace(/\/+$/, '').toLowerCase();
      const search = window.location.search || '';
      if (clean === '/driver-app' || clean.startsWith('/driver-app/')) {
        window.history.replaceState({}, '', `/partner${search}`);
        setCurrentPath('/partner');
        setPortalMode('partner');
      } else if (clean === '/privacy') {
        window.history.replaceState({}, '', `/privacy-policy${search}`);
        setCurrentPath('/privacy-policy');
      } else if (clean === '/terms-and-conditions') {
        window.history.replaceState({}, '', `/terms${search}`);
        setCurrentPath('/terms');
      }
    };
    normalizeCanonicalAliases();
    const syncPortalAndRoute = () => {
      normalizeCanonicalAliases();
      setPortalMode(detectPortalMode());
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', syncPortalAndRoute);
    return () => window.removeEventListener('popstate', syncPortalAndRoute);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const existingManifestLinks = Array.from(document.querySelectorAll('link[rel="manifest"]'));

    const targetManifest = portalMode === 'partner' ? '/driver-manifest.json' : '/manifest.json';
    if (existingManifestLinks.length > 0) {
      existingManifestLinks[0].setAttribute('href', targetManifest);
      existingManifestLinks.slice(1).forEach((el) => el.remove());
    } else {
      const link = document.createElement('link');
      link.rel = 'manifest';
      link.href = targetManifest;
      document.head.appendChild(link);
    }

    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', '#F97316');
    }

    // Dynamic catalog, SEO landing, city hub, guides, free tools, 404, about/contact, and legal routes manage their own route-specific title, meta & JSON-LD
    if (
      isLegalRoute(currentPath) ||
      isAboutOrContactRoute(currentPath) ||
      isFreeToolRoute(currentPath) ||
      isSeoGuideRoute(currentPath) ||
      (!currentUser &&
        (isPublicCatalogRoute(currentPath) ||
          isSeoLandingRoute(currentPath) ||
          isSeoLocationRoute(currentPath) ||
          !isKnownSignedOutRoute(currentPath)))
    ) {
      return;
    }

    if (portalMode === 'partner') {
      applyClientSeo({
        title: 'Zuggi Partner — Driver & Fleet Owner Freight Portal',
        description:
          'Attach your commercial truck or fleet with Zuggi. Bid directly on verified loads across Assam, Northeast India & Pan-India corridors with transparent settlements.',
        canonicalPath: '/partner',
        robots: 'index, follow'
      });
    } else if (!customerActiveLoadId) {
      applyClientSeo({
        title: 'Zuggi | Commercial Truck Booking Across Guwahati & Northeast India',
        description:
          'Book verified trucks directly from transporters across Assam and Northeast India at direct transporter rates with no middleman markup. Live GPS tracking, OTP delivery confirmation, and safe direct payment.',
        canonicalPath: '/',
        robots: 'index, follow'
      });
    }
  }, [portalMode, currentPath, currentUser, customerActiveLoadId]);

  // Reset sub-navigation states cleanly whenever active user or role changes & honor manifest shortcuts
  useEffect(() => {
    setCustomerActiveLoadId(null);
    const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
    const viewParam = params?.get('view');
    if (portalMode === 'partner' && viewParam === 'find_loads') {
      setDriverSubView('find_loads');
    } else if (portalMode === 'partner' && viewParam === 'trips') {
      setActiveDriverBookingId(resolvePartnerActiveBookingId(currentUser));
      setDriverSubView('trip');
    } else if (portalMode === 'partner' && viewParam === 'fleet') {
      setDriverSubView('fleet');
    } else if (portalMode === 'partner' && viewParam === 'earnings') {
      setDriverSubView('earnings');
    } else {
      setDriverSubView('home');
    }
  }, [currentUser?.id, currentUser?.role, portalMode]);

  const handleOpenAuthModal = (
    role?: 'customer' | 'driver' | 'admin',
    method?: 'passcode' | 'otp',
    prefillPhone?: string,
    autoSendOtp = false
  ) => {
    const resolvedRole = portalMode === 'partner' ? 'driver' : (role === 'driver' ? 'customer' : (role || 'customer'));
    setInitialRole(resolvedRole);
    setInitialLoginMethod(method || (portalMode === 'partner' ? 'otp' : 'passcode'));
    setAuthInitialPhone(prefillPhone ? prefillPhone.replace(/\D/g, '').slice(-10) : '');
    setAuthAutoSendOtp(Boolean(autoSendOtp && prefillPhone));
    setIsAuthOpen(true);
  };

  const handleOpenLoadDetails = (loadId: string) => {
    setCustomerActiveLoadId(loadId);
  };

  const handleOpenSupport = (loadId?: string) => {
    setSupportPreselectedLoadId(loadId);
    setShowSupportModal(true);
  };

  // Verify Super Admin or designated non-blocked RBAC Admin Staff permission
  const isAuthorizedAdmin =
    currentUser &&
    currentUser.role === 'admin' &&
    !currentUser.isBlocked &&
    (currentUser.email.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase() ||
      currentUser.id.includes('owner') ||
      (currentUser.phone && currentUser.phone.replace(/\D/g, '').endsWith('9678944132')) ||
      Boolean(currentUser.designation || currentUser.permissions));

  // Zero-login Driver Link Web GPS Transmitter route
  if (driverLinkParams) {
    return (
      <Suspense fallback={null}>
        <DriverWebTrackingPage
          tripId={driverLinkParams.tripId}
          token={driverLinkParams.token}
          onExitToMainApp={() => {
            window.history.pushState({}, '', '/');
            setDriverLinkParams(null);
          }}
        />
        <ToastContainer />
      </Suspense>
    );
  }

  // Standalone Influencer / Creator Dashboard (/creator)
  if (isCreatorRoute(currentPath)) {
    return (
      <Suspense fallback={null}>
        <CreatorPortal onBackHome={() => navigateSpa('/')} />
        <ToastContainer />
      </Suspense>
    );
  }

  // Standalone Full-Screen Single-Load Admin Live Map (/admin/map/:loadId or /track?id=<loadId>&mode=admin)
  const adminMapLoadId = extractAdminMapLoadId(
    currentPath,
    typeof window !== 'undefined' ? window.location.search : ''
  );
  if (adminMapLoadId && currentUser && isAuthorizedAdmin) {
    return (
      <Suspense fallback={null}>
        <AdminSingleLoadMapPage loadId={adminMapLoadId} currentUser={currentUser} />
        <ToastContainer />
      </Suspense>
    );
  }

  const isPartnerLoginView =
    !currentUser &&
    portalMode === 'partner' &&
    !isLegalRoute(currentPath) &&
    !isFreeToolRoute(currentPath) &&
    !isSeoGuideRoute(currentPath) &&
    !isAdminRoute(currentPath) &&
    !isBusinessDashboardRoute(currentPath) &&
    !isPublicCatalogRoute(currentPath) &&
    !isSeoLandingRoute(currentPath) &&
    !isSeoLocationRoute(currentPath) &&
    isKnownSignedOutRoute(currentPath);

  const isPartnerOnboardingGated = Boolean(
    currentUser && !isPartnerStatusLoading && shouldGatePartnerOnboarding(currentUser)
  );

  const isPartnerSurface =
    portalMode === 'partner' ||
    isPartnerOnboardingGated ||
    Boolean(currentUser && isPartnerUserRole(currentUser.role));

  return (
    <div
      className={`min-h-[100dvh] flex flex-col font-sans selection:bg-[#F97316] selection:text-white w-full max-w-full overflow-x-clip ${
        isPartnerSurface ? 'bg-[#F4F6F9] text-[#0F172A]' : 'bg-[#F8FAFC] text-[#0B1120]'
      }`}
    >
      {/* Main Header (hidden on Partner Login view where PartnerAppEntry renders a single compact native header) */}
      {!isPartnerLoginView && (
        <Header
          currentUser={currentUser}
          portalMode={portalMode}
          onOpenProfile={() => setShowProfileModal(true)}
          onOpenKyc={() => setShowKycModal(true)}
          onOpenSupport={() => handleOpenSupport()}
          onOpenAuth={() => handleOpenAuthModal(portalMode === 'partner' ? 'driver' : 'customer')}
          onOpenPostLoad={() => {
            setRebookPrefill(null);
            setShowCreateLoadModal(true);
          }}
          onOpenInstall={() => setShowInstallModal(true)}
        />
      )}

      {/* Main Content Area */}
      <main
        className={
          isPartnerLoginView
            ? 'flex-1 w-full bg-[#F4F6F9]'
            : isPartnerOnboardingGated
            ? 'flex-1 w-full bg-[#F4F6F9]'
            : (!currentUser && portalMode === 'web') || (currentUser?.role === 'admin' && isAuthorizedAdmin)
            ? 'flex-1 w-full pb-20 md:pb-0'
            : 'flex-1 p-3 sm:p-5 lg:p-8 pb-24 md:pb-6 max-w-7xl mx-auto w-full'
        }
      >
        <Suspense fallback={<div className="min-h-[40vh]" />}>
        {/* Legal Policy Pages, About/Contact Pages & No-Login Free Logistics Tools */}
        {isLegalRoute(currentPath) ? (
          <LegalPagesView pathname={currentPath} isSignedIn={Boolean(currentUser)} />
        ) : isAboutOrContactRoute(currentPath) ? (
          <AboutContactPagesView
            page={isAboutOrContactRoute(currentPath)!}
            onOpenAuth={handleOpenAuthModal}
            onSwitchToPartner={() => navigateToPortal('partner')}
          />
        ) : (currentPath || '/').replace(/\/+$/, '').toLowerCase() === '/tools/free-bilty-maker' ? (
          <FreeBiltyMakerPage onOpenAuth={handleOpenAuthModal} />
        ) : (currentPath || '/').replace(/\/+$/, '').toLowerCase() === '/tools/freight-calculator' ? (
          <FreightCalculatorPage onOpenAuth={handleOpenAuthModal} />
        ) : (currentPath || '/').replace(/\/+$/, '').toLowerCase() === '/tools/gst-freight-invoice' ? (
          <GstFreightInvoicePage onOpenAuth={handleOpenAuthModal} />
        ) : isSeoGuideRoute(currentPath) ? (
          <GuidesView pathname={currentPath} onOpenAuth={handleOpenAuthModal} />
        ) : !currentUser ? (
          isAdminRoute(currentPath) ? (
            <div className="min-h-[60vh] flex flex-col items-center justify-center text-center p-6 sm:p-10 space-y-5 bg-white rounded-3xl border border-slate-200 shadow-sm max-w-lg mx-auto my-10">
              <div className="w-14 h-14 rounded-2xl bg-[#171318] text-white flex items-center justify-center">
                <ShieldCheck className="w-7 h-7 text-[#E83E83]" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl sm:text-2xl font-black text-[#171318]">
                  Zuggi Admin Control Tower
                </h1>
                <p className="text-xs sm:text-sm text-[#77717A] leading-relaxed">
                  Sign in with your individual Staff Mobile + PIN (or SMS OTP), or authenticate with Super Admin master credentials.
                </p>
              </div>
              <div className="w-full space-y-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setInitialAdminMode('staff');
                    handleOpenAuthModal('admin');
                  }}
                  className="w-full px-6 py-3 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Staff Member Login (Mobile + PIN / OTP)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInitialAdminMode('owner');
                    handleOpenAuthModal('admin');
                  }}
                  className="w-full px-6 py-3 rounded-xl bg-[#171318] hover:bg-black text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Lock className="w-4 h-4 text-[#E83E83]" />
                  <span>Super Admin Master Login</span>
                </button>
              </div>
            </div>
          ) : isBusinessDashboardRoute(currentPath) ? (
            <div className="min-h-[60vh] flex flex-col items-center justify-center text-center p-6 sm:p-10 space-y-4 bg-white rounded-3xl border border-slate-200 shadow-sm max-w-lg mx-auto my-10">
              <div className="w-14 h-14 rounded-2xl bg-[#FFF0F6] border border-[#E83E83]/25 flex items-center justify-center text-[#E83E83]">
                <Building2 className="w-7 h-7" />
              </div>
              <h1 className="text-xl sm:text-2xl font-black text-[#171318]">
                Customer Business Dashboard
              </h1>
              <p className="text-xs sm:text-sm text-[#77717A] leading-relaxed">
                Sign in with your business shipper account to track active shipments, download Digital LRs, GST Tax Invoices, and PODs, and manage saved warehouse locations.
              </p>
              <button
                type="button"
                onClick={() => handleOpenAuthModal('customer')}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Sign In to Business Dashboard</span>
              </button>
            </div>
          ) : isPublicTrackRoute(currentPath) ? (
            <PublicShipmentTrackPage
              currentUser={currentUser}
              onOpenOtpLogin={() => handleOpenAuthModal('customer')}
            />
          ) : isPublicCatalogRoute(currentPath) ? (
            <PublicRouteView
              pathname={currentPath}
              onOpenAuth={handleOpenAuthModal}
              onSwitchToPartner={() => navigateToPortal('partner')}
            />
          ) : isSeoLandingRoute(currentPath) ? (
            <SeoLandingPageView
              pathname={currentPath}
              onOpenAuth={handleOpenAuthModal}
              onSwitchToPartner={() => navigateToPortal('partner')}
            />
          ) : isSeoLocationRoute(currentPath) ? (
            <CityHubPage
              pathname={currentPath}
              onOpenAuth={handleOpenAuthModal}
              onSwitchToPartner={() => navigateToPortal('partner')}
            />
          ) : !isKnownSignedOutRoute(currentPath) ? (
            <NotFoundView
              pathname={currentPath}
              onPostLoad={() => {
                setRebookPrefill(null);
                setShowCreateLoadModal(true);
              }}
            />
          ) : portalMode === 'partner' ? (
            <PartnerAppEntry
              onOpenAuth={(role, method, prefillPhone, autoSend) =>
                handleOpenAuthModal(role, method, prefillPhone, autoSend)
              }
              onOpenInstall={() => setShowInstallModal(true)}
            />
          ) : (
            <LandingPage
              portalMode={portalMode}
              onOpenAuth={handleOpenAuthModal}
              onOpenPostLoad={() => {
                setRebookPrefill(null);
                setShowCreateLoadModal(true);
              }}
              onOpenInstall={() => setShowInstallModal(true)}
              onSwitchPortal={(mode) => navigateToPortal(mode)}
              onInstantBookLoad={(prefill) => {
                const CITY_COORDS: Record<string, { lat: number; lng: number; state: string; pincode: string }> = {
                  Guwahati: { lat: 26.1445, lng: 91.7362, state: 'Assam', pincode: '781028' },
                  Dibrugarh: { lat: 27.4728, lng: 94.912, state: 'Assam', pincode: '786001' },
                  Silchar: { lat: 24.8333, lng: 92.7789, state: 'Assam', pincode: '788001' },
                  Agartala: { lat: 23.8315, lng: 91.2868, state: 'Tripura', pincode: '799001' },
                  Dimapur: { lat: 25.9091, lng: 93.7266, state: 'Nagaland', pincode: '797112' },
                  Shillong: { lat: 25.5788, lng: 91.8933, state: 'Meghalaya', pincode: '793001' },
                  Kolkata: { lat: 22.5726, lng: 88.3639, state: 'West Bengal', pincode: '700001' },
                  Jorhat: { lat: 26.7509, lng: 94.2037, state: 'Assam', pincode: '785001' },
                  Tinsukia: { lat: 27.4922, lng: 95.3468, state: 'Assam', pincode: '786125' },
                  Nagaon: { lat: 26.348, lng: 92.6838, state: 'Assam', pincode: '782001' },
                  Tezpur: { lat: 26.6528, lng: 92.7926, state: 'Assam', pincode: '784001' },
                  Siliguri: { lat: 26.7271, lng: 88.3953, state: 'West Bengal', pincode: '734001' }
                };
                const pickMeta = CITY_COORDS[prefill.pickupCity] || { lat: 26.1445, lng: 91.7362, state: 'Assam', pincode: '781001' };
                const dropMeta = CITY_COORDS[prefill.deliveryCity] || { lat: 27.4728, lng: 94.912, state: 'Assam', pincode: '786001' };
                setRebookPrefill({
                  sourceTripId: 'instant-booking',
                  pickup: {
                    address: `${prefill.pickupCity}, ${pickMeta.state}`,
                    city: prefill.pickupCity,
                    state: pickMeta.state,
                    pincode: pickMeta.pincode,
                    lat: pickMeta.lat,
                    lng: pickMeta.lng,
                    contactName: '',
                    contactPhone: ''
                  },
                  delivery: {
                    address: `${prefill.deliveryCity}, ${dropMeta.state}`,
                    city: prefill.deliveryCity,
                    state: dropMeta.state,
                    pincode: dropMeta.pincode,
                    lat: dropMeta.lat,
                    lng: dropMeta.lng,
                    contactName: '',
                    contactPhone: ''
                  },
                  requiredVehicleCategory: prefill.vehicleCategory,
                  goodsCategory: 'general_freight',
                  goodsDescription: '',
                  weightKg: 2500,
                  packageCount: 1
                });
                setShowCreateLoadModal(true);
              }}
            />
          )
        ) : isAdminRoute(currentPath) && currentUser.role !== 'admin' ? (
          <div className="min-h-[55vh] flex flex-col items-center justify-center text-center p-8 space-y-4 bg-white rounded-3xl border border-rose-200 shadow-lg max-w-lg mx-auto my-10">
            <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-black text-[#171318]">Admin Access Restricted</h2>
            <p className="text-xs sm:text-sm text-[#77717A] leading-relaxed">
              You are currently signed in as <strong className="text-[#171318] uppercase">{currentUser.role}</strong>. This hidden operations route requires strict <span className="font-mono font-bold text-[#171318]">role === &apos;admin&apos;</span> verification.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => navigateSpa('/')}
                className="px-4 py-2.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-[#171318] text-xs font-bold transition cursor-pointer"
              >
                Return to Portal
              </button>
              <button
                type="button"
                onClick={() => authService.logout()}
                className="px-5 py-2.5 rounded-xl bg-[#171318] hover:bg-black text-white text-xs font-bold transition cursor-pointer"
              >
                Sign Out &amp; Login as Admin
              </button>
            </div>
          </div>
        ) : !isKnownSignedOutRoute(currentPath) &&
            !currentPath.startsWith('/trips') &&
            !currentPath.startsWith('/track') ? (
          <NotFoundView
            pathname={currentPath}
            onPostLoad={() => {
              setRebookPrefill(null);
              setShowCreateLoadModal(true);
            }}
          />
        ) : isPublicTrackRoute(currentPath) ? (
          <PublicShipmentTrackPage
            currentUser={currentUser}
            onOpenOtpLogin={() => handleOpenAuthModal('customer')}
          />
        ) : currentUser.isBlocked && currentUser.role !== 'admin' ? (
          <div className="min-h-[55vh] flex flex-col items-center justify-center text-center p-6 sm:p-8 space-y-4 bg-white rounded-2xl border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] max-w-xl mx-auto my-8">
            <div className="w-16 h-16 rounded-2xl bg-rose-50 flex items-center justify-center text-rose-600">
              <Lock className="w-8 h-8" />
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-[#0F172A]">Account Temporarily Suspended</h2>
            <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed">
              Your Zuggi account (<span className="font-mono tabular-nums font-bold text-[#0F172A]">{currentUser.phone}</span>) has been blocked by Platform Administration.
            </p>
            <div className="w-full p-3.5 rounded-xl bg-rose-50 text-xs text-rose-700 font-semibold">
              Reason: {currentUser.blockedReason || 'Compliance or operational audit hold.'}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2 w-full">
              <button
                onClick={() => handleOpenSupport()}
                className="min-h-[48px] px-5 rounded-2xl bg-[#0F172A] text-white text-xs font-bold hover:bg-slate-800 active:scale-[0.98] transition-all cursor-pointer"
              >
                Contact Compliance Support
              </button>
              <button
                onClick={() => authService.logout()}
                className="min-h-[48px] px-5 rounded-2xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 active:scale-[0.98] transition-all cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : portalMode === 'web' && isPartnerRole(currentUser.role) ? (
          <div className="min-h-[55vh] flex flex-col items-center justify-center text-center p-6 sm:p-8 space-y-4 bg-white rounded-2xl border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] max-w-lg mx-auto my-8">
            <div className="w-14 h-14 rounded-2xl bg-orange-50 flex items-center justify-center text-[#F97316]">
              <Truck className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-[#0F172A]">Drivers &amp; Fleet Owners Use the Partner App</h2>
            <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed">
              This website is strictly for <strong className="text-[#0F172A]">Shippers &amp; Platform Admin</strong>. Open the dedicated Driver &amp; Fleet App to browse loads and manage vehicles.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 w-full pt-2">
              <button
                onClick={() => navigateToPortal('partner')}
                className="w-full sm:w-auto h-13 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm"
              >
                <span>Open Driver &amp; Fleet App</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => authService.logout()}
                className="w-full sm:w-auto h-13 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] text-sm font-bold transition-all cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : portalMode === 'partner' && !isPartnerRole(currentUser.role) ? (
          <div className="min-h-[55vh] flex flex-col items-center justify-center text-center p-6 sm:p-8 space-y-4 bg-white rounded-2xl border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] max-w-lg mx-auto my-8">
            <div className="w-14 h-14 rounded-2xl bg-sky-50 flex items-center justify-center text-sky-700">
              <Building2 className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-extrabold tracking-tight text-[#0F172A]">Partner App is Only for Drivers &amp; Fleet Owners</h2>
            <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed">
              You are currently signed in as <strong className="text-[#0F172A] uppercase">{currentUser.role}</strong>. Shippers and Admins sign in through the Web Portal.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 w-full pt-2">
              <button
                onClick={() => navigateToPortal('web')}
                className="w-full sm:w-auto h-13 px-5 rounded-2xl bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <span>Go to Shipper Web</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  const switched = authService.switchRole('driver');
                  logisticsStore.setCurrentUser(switched);
                }}
                className="w-full sm:w-auto h-13 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold transition-all cursor-pointer"
              >
                Continue as Partner
              </button>
              <button
                onClick={() => authService.logout()}
                className="w-full sm:w-auto h-13 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] text-xs font-bold transition-all cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* VIEW 1: SHIPPER / CUSTOMER DASHBOARD & ISOLATED /business/dashboard */}
            {(currentUser.role === 'customer' || currentUser.role === 'shipper') && (
              <>
                {customerActiveLoadId ? (
                  <CustomerLoadDetails
                    loadId={customerActiveLoadId}
                    onBack={() => setCustomerActiveLoadId(null)}
                    onViewInvoice={(bookingId) => setActiveInvoiceBookingId(bookingId)}
                    onOpenSupport={handleOpenSupport}
                    onRebookTrip={(prefill) => {
                      setRebookPrefill(prefill);
                      setShowCreateLoadModal(true);
                    }}
                  />
                ) : isBusinessDashboardRoute(currentPath) ? (
                  <BusinessDashboard
                    currentUser={currentUser}
                    onBackToShipperHome={() => navigateSpa('/')}
                    onCreateNewBooking={() => {
                      setRebookPrefill(null);
                      setShowCreateLoadModal(true);
                    }}
                    onRebookTrip={(prefill) => {
                      setRebookPrefill(prefill);
                      setShowCreateLoadModal(true);
                    }}
                    onOpenLoadDetails={handleOpenLoadDetails}
                  />
                ) : (
                  <CustomerHome
                    currentUser={currentUser}
                    onCreateLoadClick={() => {
                      setRebookPrefill(null);
                      setShowCreateLoadModal(true);
                    }}
                    onSelectLoad={handleOpenLoadDetails}
                    onViewInvoice={(bookingId) => setActiveInvoiceBookingId(bookingId)}
                    onOpenSupport={handleOpenSupport}
                    onOpenBusinessDashboard={() => navigateSpa('/business/dashboard')}
                    onRebookTrip={(prefill) => {
                      setRebookPrefill(prefill);
                      setShowCreateLoadModal(true);
                    }}
                  />
                )}
              </>
            )}

            {/* WAIT FOR SUPABASE BEFORE ROUTING: Clean #F4F6F9 loading spinner while fetching partner KYC/onboarding status */}
            {isPartnerUserRole(currentUser.role) && isPartnerStatusLoading ? (
              <div className="min-h-[65vh] w-full bg-[#F4F6F9] flex flex-col items-center justify-center px-4 text-center">
                <div className="w-11 h-11 rounded-full border-4 border-slate-200 border-t-[#F97316] animate-spin mb-4" />
                <p className="text-sm font-bold text-[#0F172A]">Checking your partner account...</p>
                <p className="text-xs text-[#64748B] mt-1">Fetching latest verification status</p>
              </div>
            ) : shouldGatePartnerOnboarding(currentUser) ? (
              <PartnerOnboardingWizard
                key={currentUser.id}
                currentUser={currentUser}
                onVerifiedUnlocked={(verifiedUser) => {
                  const key = `${verifiedUser.id}:${(verifiedUser.phone || '').replace(/\D/g, '').slice(-10)}`;
                  setResolvedPartnerKey(key);
                  setCurrentUser(verifiedUser);
                  setDriverSubView('find_loads');
                }}
                onOpenSupport={handleOpenSupport}
              />
            ) : isPartnerUserRole(currentUser.role) ? (
              <div className="w-full max-w-5xl mx-auto min-w-0">
                {/* Compact Persistent Partner Status Bar (ZUG-PRT-XXXX, Online/Available Toggle, Support) */}
                <PartnerTopBar
                  currentUser={currentUser}
                  activeTab={driverSubView}
                  onOpenSupportTab={() => setDriverSubView('profile')}
                  onNavigateTab={(tab) => {
                    if (tab === 'trip') {
                      setActiveDriverBookingId(partnerActiveTripId);
                    }
                    setDriverSubView(tab);
                  }}
                />

                {/* TAB 1: REAL-TIME LOAD BOARD (default for all verified partner roles) */}
                {(driverSubView === 'find_loads' || driverSubView === 'home') && (
                  <FindLoads
                    currentUser={currentUser}
                    onBack={() => setDriverSubView('profile')}
                    onViewTrip={(bookingId) => {
                      setActiveDriverBookingId(bookingId);
                      setDriverSubView('trip');
                    }}
                  />
                )}

                {/* TAB 2: MY TRIPS (Active Trip Execution + GPS Lock + Google Maps Navigation + Past Trips) */}
                {driverSubView === 'trip' && (
                  <DriverTripExecution
                    bookingId={activeDriverBookingId || partnerActiveTripId}
                    onBack={() => setDriverSubView('find_loads')}
                    onTripCompleted={() => setDriverSubView('earnings')}
                    onFindLoads={() => setDriverSubView('find_loads')}
                  />
                )}

                {/* TAB 3: EARNINGS, PENDING COMMISSION & PRINTABLE INVOICES */}
                {driverSubView === 'earnings' && (
                  <DriverEarnings
                    currentUser={currentUser}
                    onBack={() => setDriverSubView('find_loads')}
                    onNavigateToHistory={() => setDriverSubView('history')}
                  />
                )}

                {/* TAB 4: PARTNER PROFILE (ZUG-PRT-XXXX ID Card, Vehicle Card & In-App Support Desk) */}
                {driverSubView === 'profile' && (
                  <PartnerProfileTab
                    currentUser={currentUser}
                    onOpenManageFleet={() => setDriverSubView('fleet')}
                    onOpenPermissions={() => setShowPartnerPermissionsModal(true)}
                    onOpenAccountSettings={() => setShowProfileModal(true)}
                  />
                )}

                {/* SECONDARY VIEWS: FLEET MANAGEMENT & FULL TRIP HISTORY */}
                {driverSubView === 'fleet' && (
                  <DriverFleetManagement
                    currentUser={currentUser}
                    onBack={() => setDriverSubView('profile')}
                  />
                )}

                {driverSubView === 'history' && (
                  <DriverTripHistory
                    currentUser={currentUser}
                    onBack={() => setDriverSubView('trip')}
                    onViewInvoice={(bookingId) => setActiveInvoiceBookingId(bookingId)}
                    onOpenSupport={handleOpenSupport}
                  />
                )}
              </div>
            ) : null}

            {/* VIEW 5: SUPER ADMIN PANEL */}
            {currentUser.role === 'admin' && (
              <>
                {isAuthorizedAdmin ? (
                  <AdminDashboard
                    currentUser={currentUser}
                    onViewInvoice={(bookingId: string) => setActiveInvoiceBookingId(bookingId)}
                  />
                ) : (
                  <div className="min-h-[50vh] flex flex-col items-center justify-center text-center p-6 space-y-3 bg-white rounded-3xl border border-gray-200 shadow-sm">
                    <ShieldAlert className="w-12 h-12 text-[#DC3545]" />
                    <h2 className="text-lg font-bold text-[#171318]">403 Forbidden: Super Admin Unauthorized</h2>
                    <p className="text-xs text-[#77717A] max-w-md">
                      Only the specifically configured platform owner ({SUPER_ADMIN_EMAIL}) is permitted to access the administrative panel.
                    </p>
                  </div>
                )}
              </>
            )}
          </>
        )}
        </Suspense>
      </main>

      {/* Highway Offline Connectivity Banner */}
      {!isOnline && (
        <div className="fixed bottom-20 md:bottom-4 left-3 right-3 sm:left-4 sm:right-auto z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-xl border border-amber-400">
          <span className="h-2 w-2 rounded-full bg-white animate-pulse shrink-0" />
          <span>Offline Mode — Trip details &amp; GPS pings are buffered until network returns.</span>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar (hidden while loading status or for unverified partners gated in Onboarding Wizard) */}
      <Suspense fallback={null}>
      {currentUser && !isPartnerOnboardingGated && !isPartnerStatusLoading && (
        <MobileBottomNav
          currentUser={currentUser}
          activeDriverSubView={driverSubView === 'history' ? 'trip' : driverSubView}
          hasActiveTrip={Boolean(partnerActiveTripId)}
          onDriverNavigate={(subView) => {
            if (subView === 'trip') {
              setActiveDriverBookingId(partnerActiveTripId);
            }
            setDriverSubView(subView);
          }}
          onCustomerPostLoad={() => setShowCreateLoadModal(true)}
          onCustomerHome={() => setCustomerActiveLoadId(null)}
          onOpenSupport={() => handleOpenSupport()}
          onOpenInstall={() => setShowInstallModal(true)}
          onOpenProfile={() => setShowProfileModal(true)}
        />
      )}

      {/* Create Load Modal (Shipper) */}
      {showCreateLoadModal && (
        <CreateLoadModal
          isOpen={showCreateLoadModal}
          rebookPrefill={rebookPrefill}
          onClose={() => {
            setShowCreateLoadModal(false);
            setRebookPrefill(null);
          }}
          onLoadCreated={(loadId) => {
            setShowCreateLoadModal(false);
            setRebookPrefill(null);
            setCustomerActiveLoadId(loadId);
          }}
          onRequireAuth={(prefillPhone) => {
            setShowCreateLoadModal(false);
            handleOpenAuthModal('customer', 'otp', prefillPhone, false);
          }}
        />
      )}

      {/* Customer Profile Modal */}
      {showProfileModal && currentUser && (
        <CustomerProfileModal
          currentUser={currentUser}
          portalMode={portalMode}
          onClose={() => setShowProfileModal(false)}
          onUserSwitched={(user) => setCurrentUser(user)}
          onOpenAuth={() => handleOpenAuthModal(portalMode === 'partner' ? 'driver' : 'customer')}
        />
      )}

      {/* Statutory KYC / Parivahan Documents Modal */}
      {showKycModal && currentUser && (
        <KycManagerModal
          isOpen={showKycModal}
          onClose={() => setShowKycModal(false)}
          currentUser={currentUser}
        />
      )}

      {/* 24/7 Operations Support Modal */}
      {showSupportModal && currentUser && (
        <SupportTicketModal
          isOpen={showSupportModal}
          onClose={() => setShowSupportModal(false)}
          currentUser={currentUser}
          preselectedLoadId={supportPreselectedLoadId}
        />
      )}

      {/* Mobile App Install / APK Helper Modal */}
      {showInstallModal && (
        <MobileAppInstallModal
          isOpen={showInstallModal}
          onClose={() => setShowInstallModal(false)}
          onOpenPermissions={() => {
            setShowInstallModal(false);
            setShowPartnerPermissionsModal(true);
          }}
        />
      )}

      {/* Driver / Partner Device Permissions Setup Modal */}
      {showPartnerPermissionsModal && (
        <PartnerPermissionsModal
          isOpen={showPartnerPermissionsModal}
          userId={currentUser?.id || 'partner_guest'}
          onClose={() => setShowPartnerPermissionsModal(false)}
        />
      )}

      {/* Authentication Modal with Real SMS OTP, Staff Login & Owner Portal */}
      {isAuthOpen && (
        <AuthModal
          isOpen={isAuthOpen}
          initialRole={initialRole}
          initialLoginMethod={initialLoginMethod}
          initialAdminMode={initialAdminMode}
          initialPhone={authInitialPhone}
          autoSendOtp={authAutoSendOtp}
          portalMode={portalMode}
          onClose={() => {
            setIsAuthOpen(false);
            setAuthAutoSendOtp(false);
          }}
          onLoginSuccess={(user) => {
            if (isPartnerUserRole(user.role)) {
              // Force a fresh Supabase status fetch before deciding Onboarding vs Dashboard
              setResolvedPartnerKey(null);
            }
            setCurrentUser(user);
            setIsAuthOpen(false);
            void logisticsStore.flushPendingCloudSyncLoadsWithIds().then((publishedIds) => {
              if (publishedIds.length > 0) {
                showToast(
                  `${publishedIds.length} saved load${publishedIds.length > 1 ? 's' : ''} automatically published to transporters!`,
                  'success'
                );
                setCustomerActiveLoadId(publishedIds[0]);
              }
            });
          }}
        />
      )}

      {/* GST Consignment Tax Invoice Modal */}
      {activeInvoiceBookingId && (
        <InvoiceModal
          bookingId={activeInvoiceBookingId}
          onClose={() => setActiveInvoiceBookingId(null)}
        />
      )}
      </Suspense>

      {/* Floating Customer WhatsApp CTA (hidden on /partner, /driver-app, /admin, /track/driver, and for admin/partner roles) */}
      {(() => {
        const lowerPath = (currentPath || '/').toLowerCase();
        const isPartnerPath = lowerPath.startsWith('/partner') || lowerPath.startsWith('/driver-app');
        const isAdminPath = isAdminRoute(lowerPath);
        const isDriverTrackPath = Boolean(driverLinkParams) || lowerPath.startsWith('/track/driver');
        const isPartnerOrAdminUser = Boolean(
          currentUser && (currentUser.role === 'admin' || isPartnerRole(currentUser.role))
        );
        const showFloatingWhatsApp =
          portalMode !== 'partner' &&
          !isPartnerPath &&
          !isAdminPath &&
          !isDriverTrackPath &&
          !isPartnerOrAdminUser &&
          !showCreateLoadModal;

        if (!showFloatingWhatsApp) return null;
        return <FloatingWhatsAppButton hasBottomNav={Boolean(currentUser)} />;
      })()}

      {/* Global Toast Feedback Container */}
      <ToastContainer />
    </div>
  );
}
