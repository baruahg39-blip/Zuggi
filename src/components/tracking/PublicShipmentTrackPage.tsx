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
  X
} from 'lucide-react';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { LiveTelemetryFallbackMap } from '../maps/LiveTelemetryFallbackMap';
import { navigateSpa } from '../../utils/seo';
import { getCustomerWhatsAppLoadUrl, ZUGGI_ADMIN_WHATSAPP } from '../../constants/whatsapp';
import { WhatsAppIcon } from '../shared/FloatingWhatsAppButton';
import { formatIstDateTime } from '../../utils/dateTime';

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
  deliveryOtp: string;
  driverLocation: { lat: number; lng: number; heading?: number; speedKmh?: number; updatedAt: string } | null;
  driver: { name: string; phone: string; vehicleReg: string; isVerified: boolean } | null;
  podPhotoUrl: string | null;
  podVerified: boolean;
  completedAt: string | null;
  agreedAmountInr: number;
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

export const PublicShipmentTrackPage: React.FC = () => {
  const initialParams = useMemo(() => {
    if (typeof window === 'undefined') return { id: '', mobile: '' };
    const sp = new URLSearchParams(window.location.search);
    return {
      id: (sp.get('id') || sp.get('trackingCode') || '').trim().toUpperCase(),
      mobile: (sp.get('mobile') || sp.get('phone') || '').replace(/\D/g, '').slice(-10)
    };
  }, []);

  const [trackingIdInput, setTrackingIdInput] = useState(initialParams.id);
  const [mobileInput, setMobileInput] = useState(initialParams.mobile);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shipment, setShipment] = useState<TrackedShipment | null>(null);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [podZoomOpen, setPodZoomOpen] = useState(false);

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

  // Auto-open when URL params /track?id=ZUG-LD-XXXX&mobile=... are supplied
  useEffect(() => {
    if (initialParams.id && initialParams.mobile.length === 10) {
      void performLookup(initialParams.id, initialParams.mobile, false);
    }
  }, [initialParams.id, initialParams.mobile, performLookup]);

  // Live relative clock tick (every 5s)
  useEffect(() => {
    const timer = window.setInterval(() => setNowTickMs(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  // Auto-poll live GPS every 20s while shipment is active
  useEffect(() => {
    if (!shipment) return;
    const statusLower = shipment.status.toLowerCase();
    if (statusLower === 'completed' || statusLower === 'delivered' || statusLower === 'cancelled') {
      return;
    }
    const poll = window.setInterval(() => {
      void performLookup(shipment.trackingCode, mobileInput || initialParams.mobile, true);
    }, 20_000);
    return () => window.clearInterval(poll);
  }, [shipment, mobileInput, initialParams.mobile, performLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void performLookup(trackingIdInput, mobileInput, false);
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
                Enter your Zuggi Tracking ID and registered mobile number for live vehicle GPS, delivery OTP, and digital e-POD.
              </p>
            </div>

            <a
              href={getCustomerWhatsAppLoadUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-400/45 text-emerald-300 hover:bg-emerald-500/15 text-xs sm:text-sm font-bold transition whitespace-nowrap"
            >
              <WhatsAppIcon className="w-4 h-4 shrink-0" />
              <span>24×7 Dispatch Helpline</span>
            </a>
          </div>

          {/* Tracking Lookup Form */}
          <form
            onSubmit={handleSubmit}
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
        {!shipment && !loading && (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3 shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 text-[#0B1120] flex items-center justify-center mx-auto">
              <Truck className="w-7 h-7 text-[#F97316]" />
            </div>
            <h2 className="text-lg font-extrabold text-[#0B1120]">
              Real-Time Highway Tracking &amp; Digital e-POD
            </h2>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Enter the Tracking ID (<span className="font-mono font-bold text-[#0B1120]">ZUG-LD-XXXX</span>) and mobile number from your booking confirmation to view live GPS location, driver details, and signed delivery proof.
            </p>
          </div>
        )}

        {shipment && (
          <>
            {/* Shipment Top Summary Card */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg sm:text-xl font-black font-mono text-[#0B1120]">
                    {shipment.trackingCode}
                  </span>
                  <span className="text-xs font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-orange-50 text-[#F97316] border border-orange-200">
                    {shipment.status.replace(/_/g, ' ')}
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
              </div>

              <button
                type="button"
                onClick={() =>
                  void performLookup(shipment.trackingCode, mobileInput || initialParams.mobile, true)
                }
                disabled={refreshing}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1120] text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Refreshing...' : 'Refresh Live GPS'}</span>
              </button>
            </div>

            {/* Interactive Live Vehicle Map Card (Leaflet + OpenStreetMap) */}
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
              <div className="px-5 py-3.5 bg-[#0B1120] text-white flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Radio className={`w-4 h-4 ${hasLiveGps ? 'text-emerald-400' : 'text-amber-400'}`} />
                  <span className="text-sm font-extrabold">Live Vehicle Map</span>
                  {hasLiveGps ? (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      Live GPS Active
                    </span>
                  ) : (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      Waiting for Driver GPS Ping
                    </span>
                  )}
                </div>

                {googleMapsExternalUrl && (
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
                  vehicleNumber={shipment.driver?.vehicleReg || shipment.trackingCode}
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
                      {shipment.driver?.vehicleReg || 'Assigning Verified Truck'}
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
                      {shipment.driver?.isVerified && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                          Verified
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex sm:justify-end">
                  {shipment.driver?.phone ? (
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

            {/* Delivery Verification OTP + Digital e-POD Viewer */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Delivery Verification OTP Card */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-orange-50 border border-orange-200 text-[#F97316] flex items-center justify-center shrink-0">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-[#0B1120]">
                      Delivery Verification OTP
                    </h3>
                    <p className="text-xs text-slate-500">
                      Required by driver at unloading handover
                    </p>
                  </div>
                </div>

                <div className="rounded-xl bg-[#0B1120] text-white p-4 flex items-center justify-between">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                      4-Digit Unloading PIN
                    </div>
                    <div className="text-3xl font-black tracking-[0.28em] font-mono text-[#F97316] mt-1">
                      {shipment.deliveryOtp || '----'}
                    </div>
                  </div>
                  {shipment.podVerified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-600 leading-relaxed">
                  Share this Delivery OTP with the assigned driver only after inspecting your goods and completing safe unloading at <strong>{shipment.delivery.city}</strong>.
                </p>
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
        )}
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
