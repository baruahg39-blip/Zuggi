import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  Truck,
  MapPin,
  Phone,
  ShieldCheck,
  Clock,
  CheckCircle2,
  Navigation,
  ExternalLink,
  RefreshCw,
  KeyRound,
  FileCheck,
  Download,
  AlertCircle,
  ArrowLeft,
  Radio,
  Package,
  Loader2,
  X,
  Lock,
  Copy,
  Check,
  Smartphone,
  Calendar,
  Ban
} from 'lucide-react';
import type { User } from '../../types';
import { VEHICLE_CATEGORIES } from '../../data/mockData';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { LiveTelemetryFallbackMap } from '../maps/LiveTelemetryFallbackMap';
import { navigateSpa } from '../../utils/seo';
import { getCustomerWhatsAppLoadUrl, ZUGGI_ADMIN_WHATSAPP } from '../../constants/whatsapp';
import { WhatsAppIcon } from '../shared/FloatingWhatsAppButton';
import { formatIstDateTime } from '../../utils/dateTime';
import { showToast } from '../shared/Toast';
import { buildHandoverPinWhatsAppUrl } from '../../utils/handoverPins';
import {
  isLoadCancelledStatus,
  MASKED_CANCELLED_CONTACT_TEXT
} from '../../utils/loadCancellation';
import { formatVehicleNumberDisplay } from '../../utils/vehicleNumber';

interface TrackedShipment {
  id: string;
  trackingCode: string;
  status: string;
  createdAt: string;
  customerName: string;
  pickup: { city: string; address: string; state: string; lat: number; lng: number };
  delivery: { city: string; address: string; state: string; lat: number; lng: number };
  goodsDescription: string;
  weightKg: number;
  requiredVehicleCategory: string;
  pinsUnlocked: boolean;
  pickupOtp: string;
  deliveryOtp: string;
  pickedUpAt: string | null;
  reassignedAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  cancelledBy?: string | null;
  driverLocation: { lat: number; lng: number; heading?: number; speedKmh?: number; updatedAt: string } | null;
  driver: {
    name: string;
    phone: string;
    contactDisabled?: boolean;
    vehicleReg: string;
    vehicleType?: string;
    partnerId?: string;
    partnerCode?: string;
    isVerified: boolean;
  } | null;
  podPhotoUrl: string | null;
  podVerified: boolean;
  completedAt: string | null;
  agreedAmountInr: number;
}

interface MobileFoundLoad {
  id: string;
  trackingCode: string;
  pickupCity: string;
  dropCity: string;
  createdAt: string;
  requiredVehicleCategory: string;
  goodsDescription: string;
  weightKg: number;
  status: string;
  milestoneLabel: string;
  hasAssignedTruck: boolean;
  hasPod: boolean;
  locked: boolean;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  cancelledBy?: string | null;
}

interface PublicShipmentTrackPageProps {
  currentUser?: User | null;
  onOpenOtpLogin?: () => void;
}

const MILESTONE_STEPS = [
  { key: 'confirmed', label: 'Load Confirmed', sub: 'Booking logged & dispatched' },
  { key: 'assigned', label: 'Verified Truck Assigned', sub: 'KYC driver & vehicle allotted' },
  { key: 'pickup', label: 'Reached Pickup', sub: 'At loading hub / loading cargo' },
  { key: 'transit', label: 'In Transit', sub: 'Moving live toward destination' },
  { key: 'delivered', label: 'Unloaded & Delivered', sub: 'Delivery OTP & e-POD verified' }
] as const;

function resolveMilestoneIndex(status: string): number {
  const s = (status || '').toLowerCase();
  if (s === 'completed' || s === 'delivered') return 4;
  if (s === 'in_transit' || s === 'at_destination') return 3;
  if (s === 'at_pickup' || s === 'loading' || s === 'reached_pickup') return 2;
  if (s === 'assigned' || s === 'en_route_pickup') return 1;
  return 0;
}

function resolveMilestoneBadgeStyle(milestoneLabel: string): string {
  const m = milestoneLabel.toLowerCase();
  if (m.includes('deliver')) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (m.includes('transit')) return 'bg-blue-50 text-blue-800 border-blue-200';
  if (m.includes('pickup')) return 'bg-amber-50 text-amber-800 border-amber-200';
  if (m.includes('assigned')) return 'bg-indigo-50 text-indigo-800 border-indigo-200';
  if (m.includes('cancel')) return 'bg-rose-50 text-rose-800 border-rose-200';
  return 'bg-orange-50 text-[#F97316] border-orange-200';
}

function resolveVehicleLabel(category: string): string {
  const found = VEHICLE_CATEGORIES.find((v) => v.id === category);
  if (found) return found.name;
  return String(category || 'Commercial Truck')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatRelativeSeconds(isoDate?: string | null, nowMs = Date.now()): string {
  if (!isoDate) return 'Waiting for first GPS ping';
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return 'Waiting for first GPS ping';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 10) return 'Updated just now';
  if (diffSec < 60) return `Updated ${diffSec} secs ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `Updated ${mins} min${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Updated ${hrs} hr${hrs === 1 ? '' : 's'} ago`;
  return `Updated ${formatIstDateTime(isoDate)}`;
}

function isSafeDisplayImage(url: string | null): boolean {
  if (!url) return false;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url)) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export const PublicShipmentTrackPage: React.FC<PublicShipmentTrackPageProps> = ({
  currentUser = null,
  onOpenOtpLogin
}) => {
  const initialParams = useMemo(() => {
    if (typeof window === 'undefined') return { id: '', mobile: '' };
    const sp = new URLSearchParams(window.location.search);
    return {
      id: (sp.get('id') || sp.get('trackingCode') || '').trim().toUpperCase(),
      mobile: (sp.get('mobile') || sp.get('phone') || '').replace(/\D/g, '').slice(-10)
    };
  }, []);

  const signedInPhone10 = useMemo(() => {
    return String(currentUser?.phone || '').replace(/\D/g, '').slice(-10);
  }, [currentUser?.phone]);

  // Mode: 'id' (Tracking ID + Mobile) or 'mobile' (Instant Find by Mobile Number without OTP)
  const [lookupMode, setLookupMode] = useState<'id' | 'mobile'>(() => {
    if (!initialParams.id && initialParams.mobile.length === 10) return 'mobile';
    return 'id';
  });

  // Mode 1: Direct ID + Mobile Lookup
  const [trackingIdInput, setTrackingIdInput] = useState(initialParams.id);
  const [mobileInput, setMobileInput] = useState(initialParams.mobile || signedInPhone10);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shipment, setShipment] = useState<TrackedShipment | null>(null);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [podZoomOpen, setPodZoomOpen] = useState(false);

  // Mode 2: Instant Mobile Number Load Recovery (No OTP needed to list Tracking IDs)
  const [mobileOnlyInput, setMobileOnlyInput] = useState(initialParams.mobile || signedInPhone10);
  const [mobileSearching, setMobileSearching] = useState(false);
  const [mobileLookupDone, setMobileLookupDone] = useState(false);
  const [mobileSearchedNumber, setMobileSearchedNumber] = useState('');
  const [mobileFoundLoads, setMobileFoundLoads] = useState<MobileFoundLoad[]>([]);
  const [serverUnlockedForMobile, setServerUnlockedForMobile] = useState(false);
  const [copiedTrackingId, setCopiedTrackingId] = useState<string | null>(null);

  const isSignedInForSearchedMobile = useMemo(() => {
    if (!mobileSearchedNumber) return false;
    if (currentUser?.role === 'admin') return true;
    return signedInPhone10.length === 10 && signedInPhone10 === mobileSearchedNumber;
  }, [currentUser?.role, signedInPhone10, mobileSearchedNumber]);

  const isMobileResultsUnlocked = serverUnlockedForMobile || isSignedInForSearchedMobile;

  const performLookup = useCallback(async (idVal: string, mobVal: string, silent = false) => {
    const cleanId = idVal.trim().toUpperCase();
    const cleanMobile = mobVal.replace(/\D/g, '').slice(-10);

    if (!cleanId || cleanMobile.length !== 10) {
      if (!silent) {
        setError('Please enter both your Tracking ID (e.g. ZUG-LD-1234) and 10-digit registered mobile number.');
      }
      return;
    }

    if (!silent) {
      setLoading(true);
      setError(null);
    } else {
      setRefreshing(true);
    }

    try {
      const res = await zuggiOpsClient.trackShipment(cleanId, cleanMobile);
      if (!res.success || !res.shipment) {
        if (!silent) {
          setShipment(null);
          setError(res.message || 'No shipment matched that Tracking ID and mobile number.');
        }
        return;
      }
      setShipment(res.shipment);
      setError(null);
      if (typeof window !== 'undefined' && !silent) {
        const nextUrl = `/track?id=${encodeURIComponent(res.shipment.trackingCode)}&mobile=${encodeURIComponent(cleanMobile)}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      if (!silent) {
        setError('Unable to reach live tracking servers right now. Please try again.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const performMobileLookup = useCallback(async (mobVal: string, silent = false) => {
    const cleanMobile = mobVal.replace(/\D/g, '').slice(-10);
    if (cleanMobile.length !== 10) {
      if (!silent) {
        setError('Please enter a valid 10-digit Indian mobile number.');
      }
      return;
    }

    if (!silent) {
      setMobileSearching(true);
      setError(null);
    }

    try {
      const res = await zuggiOpsClient.findLoadsByMobile(cleanMobile);
      if (!res.success) {
        if (!silent) {
          setMobileFoundLoads([]);
          setMobileLookupDone(true);
          setMobileSearchedNumber(cleanMobile);
          setServerUnlockedForMobile(false);
          setError(res.message || 'Could not search loads for that mobile number.');
        }
        return;
      }
      setMobileFoundLoads(Array.isArray(res.loads) ? res.loads : []);
      setMobileSearchedNumber(cleanMobile);
      setServerUnlockedForMobile(Boolean(res.unlocked));
      setMobileLookupDone(true);
      setError(null);
    } catch {
      if (!silent) {
        setError('Unable to reach live tracking servers right now. Please try again.');
      }
    } finally {
      setMobileSearching(false);
    }
  }, []);

  // Auto-open when URL params /track?id=ZUG-LD-XXXX&mobile=... OR /track?mobile=... are supplied
  useEffect(() => {
    if (initialParams.id && initialParams.mobile.length === 10) {
      void performLookup(initialParams.id, initialParams.mobile, false);
    } else if (!initialParams.id && initialParams.mobile.length === 10) {
      void performMobileLookup(initialParams.mobile, false);
    }
  }, [initialParams.id, initialParams.mobile, performLookup, performMobileLookup]);

  // Auto-unlock mobile lookup & active shipment PINs immediately if the shipper signs in via OTP
  useEffect(() => {
    if (mobileLookupDone && mobileSearchedNumber && isSignedInForSearchedMobile && !serverUnlockedForMobile) {
      void performMobileLookup(mobileSearchedNumber, true);
    }
  }, [mobileLookupDone, mobileSearchedNumber, isSignedInForSearchedMobile, serverUnlockedForMobile, performMobileLookup]);

  useEffect(() => {
    if (shipment && !shipment.pinsUnlocked && currentUser) {
      const lookupMob = mobileInput || initialParams.mobile || mobileSearchedNumber || signedInPhone10;
      if (lookupMob.length === 10) {
        void performLookup(shipment.trackingCode, lookupMob, true);
      }
    }
  }, [currentUser, shipment, mobileInput, initialParams.mobile, mobileSearchedNumber, signedInPhone10, performLookup]);

  // Live relative clock tick (every 5s)
  useEffect(() => {
    const timer = window.setInterval(() => setNowTickMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  // Auto-poll live GPS & partner reassignment every 12s + on window focus/visibilitychange
  useEffect(() => {
    const refreshActiveTracking = () => {
      if (shipment) {
        const statusLower = shipment.status.toLowerCase();
        if (statusLower !== 'completed' && statusLower !== 'delivered' && statusLower !== 'cancelled') {
          const lookupMob =
            mobileInput || initialParams.mobile || mobileSearchedNumber || signedInPhone10;
          if (lookupMob.length === 10) {
            void performLookup(shipment.trackingCode, lookupMob, true);
          }
        }
      } else if (mobileLookupDone && mobileSearchedNumber.length === 10) {
        void performMobileLookup(mobileSearchedNumber, true);
      }
    };

    if (!shipment && !(mobileLookupDone && mobileSearchedNumber.length === 10)) {
      return;
    }

    const poll = window.setInterval(refreshActiveTracking, 12_000);
    const handleFocus = () => {
      if (document.visibilityState === 'hidden') return;
      refreshActiveTracking();
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleFocus);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleFocus);
    };
  }, [
    shipment,
    mobileInput,
    initialParams.mobile,
    mobileSearchedNumber,
    mobileLookupDone,
    signedInPhone10,
    performLookup,
    performMobileLookup
  ]);

  const handleSubmitIdLookup = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(trackingIdInput, mobileInput, false);
  };

  const handleSubmitMobileLookup = (e: React.FormEvent) => {
    e.preventDefault();
    setShipment(null);
    void performMobileLookup(mobileOnlyInput, false);
  };

  const handleCopyTrackingCode = async (code: string) => {
    const ok = await copyTextSafely(code);
    if (ok) {
      setCopiedTrackingId(code);
      showToast(`Tracking ID ${code} copied!`, 'success');
      window.setTimeout(() => setCopiedTrackingId((prev) => (prev === code ? null : prev)), 2200);
    } else {
      showToast('Could not copy automatically. Please copy manually.', 'error');
    }
  };

  const handleOpenUnlockedLoad = (item: MobileFoundLoad) => {
    setTrackingIdInput(item.trackingCode);
    setMobileInput(mobileSearchedNumber);
    setLookupMode('id');
    void performLookup(item.trackingCode, mobileSearchedNumber, false);
  };

  const activeStepIdx = shipment ? resolveMilestoneIndex(shipment.status) : 0;
  const hasLiveGps = Boolean(
    shipment?.driverLocation &&
      Number.isFinite(shipment.driverLocation.lat) &&
      Number.isFinite(shipment.driverLocation.lng)
  );
  const mapVehiclePos = shipment
    ? hasLiveGps && shipment.driverLocation
      ? { lat: shipment.driverLocation.lat, lng: shipment.driverLocation.lng }
      : { lat: shipment.pickup.lat, lng: shipment.pickup.lng }
    : null;

  const googleMapsExternalUrl = mapVehiclePos
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${mapVehiclePos.lat},${mapVehiclePos.lng}`
      )}`
    : null;

  const safePodUrl = shipment && isSafeDisplayImage(shipment.podPhotoUrl) ? shipment.podPhotoUrl : null;

  return (
    <div className="min-h-[calc(100dvh-64px)] bg-[#F8FAFC] text-[#0B1120] pb-16">
      {/* Top Deep Navy Lookup Band */}
      <section className="bg-[#0B1120] text-white border-b border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <button
                type="button"
                onClick={() => navigateSpa('/')}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-white transition mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Zuggi Home</span>
              </button>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Track Your Shipment Live
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1">
                Track with your <span className="font-mono font-bold text-white">ZUG-LD-XXXX</span> ID, or find all your booked loads instantly using just your mobile number.
              </p>
            </div>

            <a
              href={getCustomerWhatsAppLoadUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-400/45 text-emerald-300 hover:bg-emerald-500/15 text-xs sm:text-sm font-bold transition whitespace-nowrap"
            >
              <WhatsAppIcon className="w-4 h-4 shrink-0" />
              <span>Dispatch Helpline (8 AM–9 PM)</span>
            </a>
          </div>

          {/* Lookup Mode Switcher */}
          <div className="inline-flex p-1 rounded-xl bg-white/10 border border-white/15 gap-1">
            <button
              type="button"
              onClick={() => {
                setLookupMode('id');
                setError(null);
              }}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                lookupMode === 'id'
                  ? 'bg-[#F97316] text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Search className="w-3.5 h-3.5" />
              <span>Track by ID + Mobile</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setLookupMode('mobile');
                setError(null);
              }}
              className={`px-4 py-2 rounded-lg text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                lookupMode === 'mobile'
                  ? 'bg-[#F97316] text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-white/10'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Find by Mobile Number</span>
            </button>
          </div>

          {/* Mode 1: Direct Tracking ID + Mobile Lookup Form */}
          {lookupMode === 'id' ? (
            <form
              onSubmit={handleSubmitIdLookup}
              className="bg-white text-[#0B1120] rounded-2xl p-4 sm:p-5 shadow-xl border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-5">
                <label
                  htmlFor="track-id-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                >
                  Tracking ID
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="track-id-input"
                    type="text"
                    value={trackingIdInput}
                    onChange={(e) => setTrackingIdInput(e.target.value.toUpperCase())}
                    placeholder="e.g. ZUG-LD-4829"
                    required
                    className="w-full h-12 pl-9 pr-3 rounded-xl border border-slate-300 bg-slate-50 focus:bg-white focus:border-[#0B1120] outline-none text-base font-bold font-mono text-[#0B1120] uppercase"
                  />
                </div>
              </div>

              <div className="md:col-span-4">
                <label
                  htmlFor="track-mobile-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                >
                  Registered Mobile Number
                </label>
                <div className="flex items-center rounded-xl border border-slate-300 bg-slate-50 focus-within:bg-white focus-within:border-[#0B1120] overflow-hidden">
                  <span className="px-3 h-12 flex items-center bg-slate-100 border-r border-slate-200 text-sm font-extrabold text-slate-700">
                    +91
                  </span>
                  <input
                    id="track-mobile-input"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={mobileInput}
                    onChange={(e) => setMobileInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    placeholder="10-digit mobile"
                    required
                    className="w-full h-12 px-3 bg-transparent outline-none text-base font-semibold text-[#0B1120]"
                  />
                </div>
              </div>

              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-base font-extrabold shadow-md shadow-orange-500/25 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Searching...</span>
                    </>
                  ) : (
                    <>
                      <Navigation className="w-4 h-4" />
                      <span>Track Load</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            /* Mode 2: Instant Mobile-Only Load Recovery (No OTP Required) */
            <form
              onSubmit={handleSubmitMobileLookup}
              className="bg-white text-[#0B1120] rounded-2xl p-4 sm:p-5 shadow-xl border border-slate-200 space-y-3"
            >
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-8">
                  <label
                    htmlFor="track-mobile-only-input"
                    className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                  >
                    Enter Your 10-Digit Mobile Number (Instant Load Recovery — No OTP Required)
                  </label>
                  <div className="flex items-center rounded-xl border border-slate-300 bg-slate-50 focus-within:bg-white focus-within:border-[#0B1120] overflow-hidden">
                    <span className="px-3.5 h-12 flex items-center bg-slate-100 border-r border-slate-200 text-sm font-extrabold text-slate-700">
                      +91
                    </span>
                    <input
                      id="track-mobile-only-input"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={mobileOnlyInput}
                      onChange={(e) => setMobileOnlyInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="Enter 10-digit registered mobile number"
                      required
                      className="w-full h-12 px-3 bg-transparent outline-none text-base font-semibold text-[#0B1120]"
                    />
                  </div>
                </div>

                <div className="md:col-span-4">
                  <button
                    type="submit"
                    disabled={mobileSearching || mobileOnlyInput.length !== 10}
                    className="w-full h-12 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-base font-extrabold shadow-md shadow-orange-500/25 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                  >
                    {mobileSearching ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Finding Loads...</span>
                      </>
                    ) : (
                      <>
                        <Search className="w-4 h-4" />
                        <span>Find My Loads</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  Instantly recover your <span className="font-mono font-bold text-slate-700">ZUG-LD-XXXX</span> Tracking IDs &amp; milestone status. Sensitive details (Delivery OTP, Driver Phone &amp; e-POD) stay privacy-protected until OTP verification.
                </span>
              </div>
            </form>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-red-950/70 border border-red-700/80 text-red-200 text-sm font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </section>

      {/* Results Body */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Mobile Lookup Results List */}
        {lookupMode === 'mobile' && mobileLookupDone && !shipment && (
          <div className="space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-lg font-extrabold text-[#0B1120]">
                    Loads Linked to +91 {mobileSearchedNumber}
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 tabular-nums">
                    {mobileFoundLoads.length} {mobileFoundLoads.length === 1 ? 'Load' : 'Loads'}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isMobileResultsUnlocked
                    ? 'OTP Verified — Live GPS Map, Driver Contact, Delivery OTP & e-POD are unlocked for your account.'
                    : 'Copy any Tracking ID below, or verify via OTP to unlock Live GPS Map, Driver Phone, Delivery OTP & e-POD.'}
                </p>
              </div>

              {isMobileResultsUnlocked ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-extrabold shrink-0">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>OTP Verified — Unlocked</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (onOpenOtpLogin) {
                      onOpenOtpLogin();
                    } else {
                      navigateSpa('/dashboard');
                    }
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer shrink-0"
                >
                  <Lock className="w-4 h-4 text-[#F97316]" />
                  <span>Verify OTP to Unlock Live Map, Driver Contact &amp; e-POD</span>
                </button>
              )}
            </div>

            {mobileFoundLoads.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3 shadow-xs">
                <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
                  <Package className="w-6 h-6" />
                </div>
                <h3 className="text-base font-extrabold text-[#0B1120]">
                  No Bookings Found for +91 {mobileSearchedNumber}
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                  Double-check the 10-digit mobile number used while posting your load, or message our Guwahati Dispatch Desk (8:00 AM – 9:00 PM IST) on WhatsApp for help.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {mobileFoundLoads.map((item) => {
                  const vehicleLabel = resolveVehicleLabel(item.requiredVehicleCategory);
                  const weightTon = item.weightKg
                    ? `${(item.weightKg / 1000).toFixed(1).replace(/\.0$/, '')} MT`
                    : '';
                  const isCopied = copiedTrackingId === item.trackingCode;

                  return (
                    <div
                      key={item.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4"
                    >
                      {/* Top Row: Tracking ID + Copy + Milestone Status */}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-base sm:text-lg font-black text-[#0B1120]">
                              {item.trackingCode}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopyTrackingCode(item.trackingCode)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-[11px] font-bold text-[#0B1120] transition cursor-pointer"
                            >
                              {isCopied ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  <span className="text-emerald-700">Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5 text-slate-500" />
                                  <span>Copy Tracking ID</span>
                                </>
                              )}
                            </button>
                            <span
                              className={`text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg border ${resolveMilestoneBadgeStyle(
                                item.milestoneLabel
                              )}`}
                            >
                              {item.milestoneLabel}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-base font-extrabold text-[#0B1120]">
                            <span className="text-emerald-700">{item.pickupCity}</span>
                            <span className="text-slate-400">→</span>
                            <span className="text-[#F97316]">{item.dropCity}</span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                            <span className="inline-flex items-center gap-1 font-semibold">
                              <Truck className="w-3.5 h-3.5 text-slate-400" />
                              {vehicleLabel}
                              {weightTon ? ` · ${weightTon}` : ''}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-slate-400" />
                              Booked {formatIstDateTime(item.createdAt)}
                            </span>
                          </div>
                        </div>

                        {isMobileResultsUnlocked && !isLoadCancelledStatus(item.status) && (
                          <button
                            type="button"
                            onClick={() => handleOpenUnlockedLoad(item)}
                            className="min-h-[42px] px-4 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer shrink-0"
                          >
                            <Navigation className="w-4 h-4" />
                            <span>Open Live Map &amp; e-POD</span>
                          </button>
                        )}
                      </div>

                      {isLoadCancelledStatus(item.status) ? (
                        <div className="rounded-xl bg-rose-50 border border-rose-300 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="flex items-start gap-2.5">
                            <Ban className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                            <div className="text-xs text-rose-900 space-y-0.5">
                              <div className="font-extrabold">
                                Shipment Cancelled{item.cancelledBy ? ` (${item.cancelledBy === 'ADMIN' ? 'Admin' : 'Shipper'})` : ''}
                              </div>
                              <div className="text-rose-800">
                                Reason: {item.cancellationReason || 'Cancelled by Admin / Shipper'}
                                {item.cancelledAt ? ` · ${formatIstDateTime(item.cancelledAt)}` : ''}
                              </div>
                              <div className="text-[11px] font-semibold text-rose-700">
                                {MASKED_CANCELLED_CONTACT_TEXT} · Pickup &amp; Delivery PINs Disabled
                              </div>
                            </div>
                          </div>
                          {isMobileResultsUnlocked && (
                            <button
                              type="button"
                              onClick={() => handleOpenUnlockedLoad(item)}
                              className="min-h-[38px] px-3.5 rounded-lg bg-white border border-rose-300 text-rose-800 hover:bg-rose-100 text-xs font-bold shrink-0 cursor-pointer"
                            >
                              View Cancellation Details
                            </button>
                          )}
                        </div>
                      ) : !isMobileResultsUnlocked && (
                        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1">
                            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200">
                              <KeyRound className="w-4 h-4 text-slate-400 shrink-0" />
                              <div className="min-w-0">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                  Delivery OTP
                                </div>
                                <div className="font-mono text-xs font-bold text-slate-400 flex items-center gap-1">
                                  <Lock className="w-3 h-3" />
                                  <span>• • • • (Protected)</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200">
                              <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                              <div className="min-w-0">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                  Driver Phone
                                </div>
                                <div className="font-mono text-xs font-bold text-slate-400 flex items-center gap-1">
                                  <Lock className="w-3 h-3" />
                                  <span>+91 ••••• •••••</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200">
                              <FileCheck className="w-4 h-4 text-slate-400 shrink-0" />
                              <div className="min-w-0">
                                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                                  e-POD Download
                                </div>
                                <div className="text-xs font-bold text-slate-400 flex items-center gap-1">
                                  <Lock className="w-3 h-3" />
                                  <span>{item.hasPod ? 'Ready (OTP Required)' : 'Protected'}</span>
                                </div>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              if (onOpenOtpLogin) {
                                onOpenOtpLogin();
                              } else {
                                navigateSpa('/dashboard');
                              }
                            }}
                            className="min-h-[42px] px-4 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
                          >
                            <Lock className="w-3.5 h-3.5 text-[#F97316]" />
                            <span>Verify OTP to Unlock Live Map, Driver Contact &amp; e-POD</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Default Empty State */}
        {!shipment && !loading && !(lookupMode === 'mobile' && mobileLookupDone) && (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3 shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-[#0B1120] flex items-center justify-center mx-auto">
              <Truck className="w-7 h-7 text-[#F97316]" />
            </div>
            <h2 className="text-lg font-extrabold text-[#0B1120]">
              Real-Time Highway Tracking &amp; Instant Load Recovery
            </h2>
            <p className="text-sm text-slate-600 max-w-lg mx-auto">
              Enter your Tracking ID (<span className="font-mono font-bold text-[#0B1120]">ZUG-LD-XXXX</span>) and mobile number for full live GPS tracking, or switch to{' '}
              <button
                type="button"
                onClick={() => setLookupMode('mobile')}
                className="font-bold text-[#F97316] hover:underline cursor-pointer"
              >
                Find by Mobile Number
              </button>{' '}
              to instantly list all loads booked with your phone number.
            </p>
          </div>
        )}

        {/* Full Live Shipment View (ID + Mobile or OTP-Unlocked Load) */}
        {shipment && (() => {
          const isShipmentCancelled = isLoadCancelledStatus(shipment.status);
          return (
          <>
            {/* Prominent Red Shipment Cancelled Banner */}
            {isShipmentCancelled && (
              <div
                role="alert"
                className="rounded-2xl bg-rose-600 text-white border-2 border-rose-700 p-5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                    <Ban className="w-6 h-6 text-white" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base sm:text-lg font-black tracking-tight text-white">
                        Shipment Cancelled
                      </h2>
                      <span className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white/20 text-white">
                        Cancelled by {shipment.cancelledBy === 'SHIPPER' ? 'Shipper' : 'Admin'}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-rose-50">
                      Reason: {shipment.cancellationReason || 'Cancelled by Admin / Shipper'}
                    </p>
                    <p className="text-xs text-rose-100/90 font-mono">
                      {shipment.cancelledAt
                        ? `Cancelled on ${formatIstDateTime(shipment.cancelledAt)}`
                        : 'Status synced from Zuggi Operations'}
                      {' · '}Driver contact &amp; handover PINs have been automatically disabled.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Shipment Top Summary Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg sm:text-xl font-black font-mono text-[#0B1120]">
                    {shipment.trackingCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyTrackingCode(shipment.trackingCode)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    {copiedTrackingId === shipment.trackingCode ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy ID</span>
                      </>
                    )}
                  </button>
                  <span
                    className={`text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg border ${
                      isShipmentCancelled
                        ? 'bg-rose-100 text-rose-800 border-rose-300'
                        : 'bg-orange-50 text-[#F97316] border-orange-200'
                    }`}
                  >
                    {isShipmentCancelled ? 'CANCELLED' : shipment.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-base font-extrabold text-[#0B1120]">
                  <span className="text-emerald-700">{shipment.pickup.city}</span>
                  <span className="text-slate-400">→</span>
                  <span className="text-[#F97316]">{shipment.delivery.city}</span>
                </div>
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1">
                    <Package className="w-3.5 h-3.5" />
                    {shipment.goodsDescription} ({(shipment.weightKg / 1000).toFixed(1)} MT)
                  </span>
                  <span>Booked {formatIstDateTime(shipment.createdAt)}</span>
                </div>
                {shipment.agreedAmountInr > 0 && (
                  <div className="pt-2 flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-extrabold text-[#0B1120] font-mono tabular-nums">
                      Total Agreed Freight: ₹{Math.round(shipment.agreedAmountInr).toLocaleString('en-IN')}
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Direct Settlement / To-Pay on Delivery</span>
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  void performLookup(
                    shipment.trackingCode,
                    mobileInput || initialParams.mobile || mobileSearchedNumber,
                    true
                  )
                }
                disabled={refreshing}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1120] text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Refreshing...' : 'Refresh Status'}</span>
              </button>
            </div>

            {/* Interactive Live Vehicle Map Card (Leaflet + OpenStreetMap) */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="px-5 py-3.5 bg-[#0B1120] text-white flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Radio className={`w-4 h-4 ${isShipmentCancelled ? 'text-rose-400' : hasLiveGps ? 'text-emerald-400' : 'text-amber-400'}`} />
                  <span className="text-sm font-extrabold">Live Vehicle Map</span>
                  {isShipmentCancelled ? (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/25 text-rose-200 border border-rose-400/40">
                      Tracking Stopped — Shipment Cancelled
                    </span>
                  ) : hasLiveGps ? (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      Live GPS Active
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      Waiting for Driver GPS Ping
                    </span>
                  )}
                </div>

                {!isShipmentCancelled && googleMapsExternalUrl && (
                  <a
                    href={googleMapsExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-bold text-white transition"
                  >
                    <span>View on Google Maps</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>

              <div className="h-[340px] sm:h-[400px] w-full relative">
                <LiveTelemetryFallbackMap
                  pickup={{
                    lat: shipment.pickup.lat,
                    lng: shipment.pickup.lng,
                    city: shipment.pickup.city,
                    address: shipment.pickup.address
                  }}
                  drop={{
                    lat: shipment.delivery.lat,
                    lng: shipment.delivery.lng,
                    city: shipment.delivery.city,
                    address: shipment.delivery.address
                  }}
                  currentLocation={mapVehiclePos}
                  vehicleNumber={formatVehicleNumberDisplay(shipment.driver?.vehicleReg, shipment.trackingCode)}
                  speedKmh={shipment.driverLocation?.speedKmh || 0}
                  heading={shipment.driverLocation?.heading || 0}
                  autoFollowVehicle={hasLiveGps}
                />
              </div>

              {/* Live Status Bar Beneath the Map */}
              <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-center">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#0B1120] shrink-0">
                    <Clock className="w-4 h-4 text-[#F97316]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Last GPS Update
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold text-[#0B1120] truncate">
                      {hasLiveGps
                        ? formatRelativeSeconds(shipment.driverLocation?.updatedAt, nowTickMs)
                        : 'Awaiting Driver Ping'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-[#0B1120] shrink-0">
                    <Truck className="w-4 h-4 text-[#0B1120]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Assigned Truck
                    </div>
                    <div className="text-xs sm:text-sm font-extrabold font-mono text-[#0B1120] truncate">
                      {formatVehicleNumberDisplay(shipment.driver?.vehicleReg, 'Assigning Verified Truck')}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-emerald-600 shrink-0">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Assigned Driver
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs sm:text-sm font-extrabold text-[#0B1120] truncate">
                        {shipment.driver?.name || 'Dispatch in Progress'}
                      </span>
                      {shipment.driver?.partnerCode && (
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700">
                          {shipment.driver.partnerCode}
                        </span>
                      )}
                      {shipment.driver?.isVerified && !isShipmentCancelled && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          Verified
                        </span>
                      )}
                    </div>
                    {isShipmentCancelled && (
                      <div className="text-[11px] font-bold text-rose-700 mt-0.5">
                        {MASKED_CANCELLED_CONTACT_TEXT}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex sm:justify-end">
                  {isShipmentCancelled ? (
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      className="w-full sm:w-auto min-h-[46px] px-4 rounded-xl bg-slate-200 border border-slate-300 text-slate-500 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-not-allowed select-none"
                    >
                      <Ban className="w-4 h-4 text-rose-500 shrink-0" />
                      <span>Call Driver Disabled</span>
                    </button>
                  ) : shipment.driver?.phone ? (
                    <a
                      href={`tel:${shipment.driver.phone}`}
                      className="w-full sm:w-auto min-h-[46px] px-4 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition"
                    >
                      <Phone className="w-4 h-4 text-[#10B981]" />
                      <span>Call Driver</span>
                    </a>
                  ) : (
                    <a
                      href={`tel:+${ZUGGI_ADMIN_WHATSAPP}`}
                      className="w-full sm:w-auto min-h-[46px] px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-[#0B1120] text-sm font-bold inline-flex items-center justify-center gap-2 transition"
                    >
                      <Phone className="w-4 h-4 text-[#F97316]" />
                      <span>Call Dispatch Desk</span>
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* Step-by-Step Trip Milestone Tracker */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base sm:text-lg font-extrabold text-[#0B1120]">
                  Shipment Milestones
                </h2>
                <span className="text-xs font-bold text-slate-500 tabular-nums">
                  Step {activeStepIdx + 1} of {MILESTONE_STEPS.length}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                {MILESTONE_STEPS.map((step, idx) => {
                  const isCompleted = idx < activeStepIdx || (idx === 4 && activeStepIdx === 4);
                  const isCurrent = idx === activeStepIdx && activeStepIdx < 4;
                  return (
                    <div
                      key={step.key}
                      className={`p-3.5 rounded-xl border transition ${
                        isCompleted
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : isCurrent
                          ? 'bg-orange-50/80 border-[#F97316]'
                          : 'bg-slate-50 border-slate-200 opacity-70'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${
                            isCompleted
                              ? 'bg-emerald-600 text-white'
                              : isCurrent
                              ? 'bg-[#F97316] text-white'
                              : 'bg-slate-200 text-slate-600'
                          }`}
                        >
                          {isCompleted ? <CheckCircle2 className="w-4 h-4" /> : idx + 1}
                        </div>
                        <span className="text-xs font-extrabold text-[#0B1120] leading-tight">
                          {step.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-2 leading-snug">{step.sub}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Security Handover PINs + Digital e-POD Viewer */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Security Handover PINs Card (Masked until Shipper OTP Verified) */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-orange-50 border border-orange-200 text-[#F97316] flex items-center justify-center shrink-0">
                      <KeyRound className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-[#0B1120]">
                        Security Handover PINs
                      </h3>
                      <p className="text-xs text-slate-500">
                        4-digit Pickup &amp; Delivery verification codes
                      </p>
                    </div>
                  </div>
                  {isShipmentCancelled ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold shrink-0">
                      <Ban className="w-3.5 h-3.5" />
                      Disabled
                    </span>
                  ) : shipment.pinsUnlocked ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold shrink-0">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      OTP Verified
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold shrink-0">
                      <Lock className="w-3.5 h-3.5" />
                      Protected
                    </span>
                  )}
                </div>

                {isShipmentCancelled ? (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-sm font-extrabold text-rose-800">
                      <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>Pickup &amp; Delivery PINs Disabled</span>
                    </div>
                    <p className="text-xs text-rose-700 leading-relaxed">
                      This shipment has been cancelled. All 4-digit Pickup and Delivery handover PINs have been permanently revoked and disabled.
                    </p>
                  </div>
                ) : shipment.pinsUnlocked ? (
                  <div className="space-y-3">
                    {/* Pickup Confirmation PIN */}
                    <div className="rounded-xl bg-[#0B1120] text-white p-4 space-y-2.5 border border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] uppercase tracking-wider text-sky-300 font-bold">
                            Pickup Confirmation PIN
                          </div>
                          <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-sky-500/20 text-sky-200 border border-sky-400/30 text-[11px] font-semibold">
                            Share with driver at loading
                          </span>
                        </div>
                        {shipment.pickedUpAt ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Verified
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="text-3xl font-black tracking-[0.26em] font-mono text-sky-400">
                          {shipment.pickupOtp || '----'}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopyTrackingCode(shipment.pickupOtp)}
                            className="min-h-[38px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                          >
                            {copiedTrackingId === shipment.pickupOtp ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                          <a
                            href={buildHandoverPinWhatsAppUrl({
                              kind: 'pickup',
                              pin: shipment.pickupOtp,
                              trackingCode: shipment.trackingCode,
                              pickupCity: shipment.pickup.city,
                              dropCity: shipment.delivery.city
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[38px] px-3 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        </div>
                      </div>
                    </div>

                    {/* Delivery Confirmation PIN */}
                    <div className="rounded-xl bg-[#0B1120] text-white p-4 space-y-2.5 border border-slate-800">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] uppercase tracking-wider text-orange-300 font-bold">
                            Delivery Confirmation PIN
                          </div>
                          <span className="inline-block mt-1 px-2 py-0.5 rounded-md bg-orange-500/20 text-orange-200 border border-orange-400/30 text-[11px] font-semibold">
                            Share with driver only after unloading
                          </span>
                        </div>
                        {shipment.podVerified ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Verified
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="text-3xl font-black tracking-[0.26em] font-mono text-[#F97316]">
                          {shipment.deliveryOtp || '----'}
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handleCopyTrackingCode(shipment.deliveryOtp)}
                            className="min-h-[38px] px-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                          >
                            {copiedTrackingId === shipment.deliveryOtp ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                          <a
                            href={buildHandoverPinWhatsAppUrl({
                              kind: 'delivery',
                              pin: shipment.deliveryOtp,
                              trackingCode: shipment.trackingCode,
                              pickupCity: shipment.pickup.city,
                              dropCity: shipment.delivery.city
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[38px] px-3 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                          >
                            <WhatsAppIcon className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl bg-slate-900 text-white p-4 border border-slate-800">
                        <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                          Pickup Confirmation PIN
                        </div>
                        <div className="text-2xl font-black tracking-[0.28em] font-mono text-slate-500 mt-1 select-none">
                          • • • •
                        </div>
                        <span className="inline-block mt-1.5 text-[11px] text-slate-400">
                          Share with driver at loading
                        </span>
                      </div>
                      <div className="rounded-xl bg-slate-900 text-white p-4 border border-slate-800">
                        <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                          Delivery Confirmation PIN
                        </div>
                        <div className="text-2xl font-black tracking-[0.28em] font-mono text-slate-500 mt-1 select-none">
                          • • • •
                        </div>
                        <span className="inline-block mt-1.5 text-[11px] text-slate-400">
                          Share only after unloading
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-2.5">
                      <p className="text-xs text-amber-950 font-medium leading-relaxed">
                        For cargo handover security, both 4-digit Pickup and Delivery PINs remain masked until you verify your shipper mobile number via OTP.
                      </p>
                      {onOpenOtpLogin && (
                        <button
                          type="button"
                          onClick={onOpenOtpLogin}
                          className="w-full min-h-[44px] px-4 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
                        >
                          <Lock className="w-4 h-4 text-[#F97316]" />
                          <span>Verify Shipper OTP to Unlock Pickup &amp; Delivery PINs</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Digital e-POD Preview & Download Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                      <FileCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-[#0B1120]">
                        Digital Proof of Delivery (e-POD)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Signed bilty / unloading photo captured by driver
                      </p>
                    </div>
                  </div>
                </div>

                {safePodUrl ? (
                  <div className="space-y-3">
                    <button
                      type="button"
                      onClick={() => setPodZoomOpen(true)}
                      className="block w-full rounded-xl overflow-hidden border border-slate-200 bg-slate-100 cursor-pointer group relative"
                    >
                      <img
                        src={safePodUrl}
                        alt={`Proof of Delivery for ${shipment.trackingCode}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-48 object-cover group-hover:scale-[1.02] transition"
                      />
                      <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-[#0B1120]/85 text-white text-[11px] font-bold">
                        Tap to Enlarge
                      </span>
                    </button>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                        <CheckCircle2 className="w-4 h-4" />
                        e-POD Uploaded
                        {shipment.completedAt ? ` · ${formatIstDateTime(shipment.completedAt)}` : ''}
                      </span>
                      <a
                        href={safePodUrl}
                        download={`Zuggi-POD-${shipment.trackingCode}.jpg`}
                        className="min-h-[42px] px-4 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
                      >
                        <Download className="w-4 h-4" />
                        <span>Download e-POD</span>
                      </a>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 p-6 text-center space-y-2">
                    <MapPin className="w-6 h-6 text-slate-400 mx-auto" />
                    <p className="text-sm font-bold text-slate-700">
                      e-POD Will Appear Automatically After Unloading
                    </p>
                    <p className="text-xs text-slate-500">
                      Once the driver uploads the signed LR/POD photo and enters your Delivery OTP, it will be available here for instant preview and download.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </>
          );
        })()}
      </div>

      {/* Fullscreen e-POD Lightbox */}
      {podZoomOpen && safePodUrl && shipment && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPodZoomOpen(false)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#0B1120] text-white flex items-center justify-between">
              <span className="text-sm font-extrabold font-mono">
                Digital e-POD · {shipment.trackingCode}
              </span>
              <button
                type="button"
                onClick={() => setPodZoomOpen(false)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-slate-950 p-2 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img
                src={safePodUrl}
                alt={`e-POD ${shipment.trackingCode}`}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[70vh] object-contain rounded-lg"
              />
            </div>
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <a
                href={safePodUrl}
                download={`Zuggi-POD-${shipment.trackingCode}.jpg`}
                className="min-h-[42px] px-4 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-4 h-4" />
                <span>Download e-POD Image</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
