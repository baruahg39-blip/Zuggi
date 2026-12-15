import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  Loader2,
  MapPin,
  Radio,
  RefreshCw,
  Truck
} from 'lucide-react';
import type { Booking, CommercialVehicle, LoadItem, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient, type LiveAdminTripRow } from '../../services/zuggiOpsClient';
import { normalizeLoad } from '../../utils/adminNormalizer';
import { copyPinSafely } from '../../utils/handoverPins';
import { resolveLoadTrackingCode } from '../../utils/whatsappLoadHelper';
import { navigateSpa } from '../../utils/seo';
import { LiveTelemetryFallbackMap } from '../maps/LiveTelemetryFallbackMap';
import { showToast } from '../shared/Toast';
import type { ControlTowerLoadStatus } from './AdminLoadControlDrawer';
import { formatVehicleNumberDisplay } from '../../utils/vehicleNumber';

interface AdminSingleLoadMapPageProps {
  loadId: string;
  currentUser: User;
}

const CITY_FALLBACK_COORDS: Record<string, { lat: number; lng: number }> = {
  guwahati: { lat: 26.1445, lng: 91.7362 },
  dibrugarh: { lat: 27.4728, lng: 94.912 },
  jorhat: { lat: 26.7509, lng: 94.2037 },
  silchar: { lat: 24.8333, lng: 92.7789 },
  agartala: { lat: 23.8315, lng: 91.2868 },
  dimapur: { lat: 25.9091, lng: 93.7266 },
  shillong: { lat: 25.5788, lng: 91.8933 },
  kolkata: { lat: 22.5726, lng: 88.3639 },
  siliguri: { lat: 26.7271, lng: 88.3953 },
  tezpur: { lat: 26.6528, lng: 92.7926 },
  tinsukia: { lat: 27.4922, lng: 95.3468 },
  nagaon: { lat: 26.348, lng: 92.6838 },
  imphal: { lat: 24.817, lng: 93.9368 },
  aizawl: { lat: 23.7271, lng: 92.7176 },
  itanagar: { lat: 27.0844, lng: 93.6053 },
  kohima: { lat: 25.6751, lng: 94.1086 }
};

function resolveCoordOrFallback(
  lat: number | null | undefined,
  lng: number | null | undefined,
  city?: string,
  fallbackDefault = { lat: 26.1445, lng: 91.7362 }
): { lat: number; lng: number } {
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (Number.isFinite(nLat) && Number.isFinite(nLng) && (Math.abs(nLat) > 0.5 || Math.abs(nLng) > 0.5)) {
    return { lat: nLat, lng: nLng };
  }
  const key = String(city || '').trim().toLowerCase();
  for (const [cityKey, coords] of Object.entries(CITY_FALLBACK_COORDS)) {
    if (key.includes(cityKey)) return coords;
  }
  return fallbackDefault;
}

function formatStatusLabel(status: ControlTowerLoadStatus): { label: string; badgeClass: string } {
  switch (status) {
    case 'open':
      return { label: 'Open', badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/40' };
    case 'assigned':
      return { label: 'Assigned', badgeClass: 'bg-sky-500/20 text-sky-200 border-sky-400/40' };
    case 'picked_up':
      return { label: 'Picked Up', badgeClass: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/40' };
    case 'in_transit':
      return { label: 'In Transit', badgeClass: 'bg-[#E83E83]/25 text-pink-200 border-[#E83E83]/50' };
    case 'delivered':
      return { label: 'Delivered', badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40' };
    case 'cancelled':
      return { label: 'Cancelled', badgeClass: 'bg-rose-500/20 text-rose-200 border-rose-400/40' };
  }
}

function formatGpsFreshness(isoDate: string | null | undefined, nowMs: number): string {
  if (!isoDate) return 'Waiting for live GPS ping';
  const ts = new Date(isoDate).getTime();
  if (!Number.isFinite(ts)) return 'Live GPS synced';
  const sec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (sec < 12) return 'Live · Just now';
  if (sec < 60) return `Live · ${sec}s ago`;
  const mins = Math.floor(sec / 60);
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `Updated ${hrs}h ago`;
}

export const AdminSingleLoadMapPage: React.FC<AdminSingleLoadMapPageProps> = ({ loadId }) => {
  const [loads, setLoads] = useState<LoadItem[]>(() => logisticsStore.getLoads());
  const [bookings, setBookings] = useState<Booking[]>(() => logisticsStore.getBookings());
  const [vehicles, setVehicles] = useState<CommercialVehicle[]>(() => logisticsStore.getVehicles());
  const [users, setUsers] = useState<User[]>(() => logisticsStore.getUsers());
  const [liveTrips, setLiveTrips] = useState<LiveAdminTripRow[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [copiedPin, setCopiedPin] = useState<'pickup' | 'delivery' | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [fitBoundsSeq, setFitBoundsSeq] = useState(1);

  const syncFromStore = useCallback(() => {
    setLoads(logisticsStore.getLoads());
    setBookings(logisticsStore.getBookings());
    setVehicles(logisticsStore.getVehicles());
    setUsers(logisticsStore.getUsers());
  }, []);

  const pollLiveData = useCallback(
    async (showSpinner = false) => {
      if (showSpinner) setRefreshing(true);
      try {
        await logisticsStore.forceLiveRefresh().catch(() => null);
        syncFromStore();
        const tripsRes = await zuggiOpsClient.getAdminLiveTrips().catch(() => ({ success: false, trips: [] }));
        if (tripsRes.success && Array.isArray(tripsRes.trips)) {
          setLiveTrips(tripsRes.trips);
        }
      } finally {
        setInitialLoading(false);
        if (showSpinner) setRefreshing(false);
      }
    },
    [syncFromStore]
  );

  // Subscribe to store + poll live GPS every 8 seconds
  useEffect(() => {
    syncFromStore();
    const unsub = logisticsStore.subscribe(syncFromStore);
    void pollLiveData(false);

    const gpsInterval = window.setInterval(() => {
      void pollLiveData(false);
    }, 8000);

    const clockInterval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 5000);

    return () => {
      unsub();
      window.clearInterval(gpsInterval);
      window.clearInterval(clockInterval);
    };
  }, [syncFromStore, pollLiveData]);

  // Resolve target load by ID, trackingCode (ZUG-LD-XXXX), or linked bookingId
  const matchedLoad = useMemo(() => {
    const clean = decodeURIComponent(String(loadId || '')).trim();
    const upper = clean.toUpperCase();
    if (!clean) return null;

    const direct = loads.find(
      (l) =>
        l.id === clean ||
        l.id.toUpperCase() === upper ||
        resolveLoadTrackingCode(l).toUpperCase() === upper
    );
    if (direct) return direct;

    const byBooking = bookings.find((b) => b.id === clean || b.id.toUpperCase() === upper);
    if (byBooking?.loadId) {
      return loads.find((l) => l.id === byBooking.loadId) || null;
    }
    return null;
  }, [loadId, loads, bookings]);

  const matchedBooking = useMemo(() => {
    if (!matchedLoad) return null;
    return (
      bookings.find((b) => b.loadId === matchedLoad.id) ||
      (matchedLoad.assignedBookingId
        ? bookings.find((b) => b.id === matchedLoad.assignedBookingId) || null
        : null)
    );
  }, [matchedLoad, bookings]);

  const matchedLiveTrip = useMemo(() => {
    if (!matchedLoad) return null;
    return (
      liveTrips.find(
        (t) =>
          t.loadId === matchedLoad.id ||
          (matchedBooking && (t.bookingId === matchedBooking.id || t.id === matchedBooking.id))
      ) || null
    );
  }, [matchedLoad, matchedBooking, liveTrips]);

  const normalized = useMemo(() => {
    if (!matchedLoad) return null;
    return normalizeLoad(matchedLoad, matchedBooking, users, vehicles);
  }, [matchedLoad, matchedBooking, users, vehicles]);

  // Re-trigger fitBounds cleanly once the target load first resolves
  useEffect(() => {
    if (normalized?.id) {
      setFitBoundsSeq((s) => s + 1);
    }
  }, [normalized?.id]);

  // Resolve authoritative Pickup, Drop, and Live GPS Driver Marker for ONLY this load
  const mapPoints = useMemo(() => {
    if (!matchedLoad || !normalized) return null;

    const pickupCoords = resolveCoordOrFallback(
      matchedLiveTrip?.pickupLat ?? matchedLoad.pickup?.lat,
      matchedLiveTrip?.pickupLng ?? matchedLoad.pickup?.lng,
      normalized.pickupCity,
      { lat: 26.1445, lng: 91.7362 }
    );
    const dropCoords = resolveCoordOrFallback(
      matchedLiveTrip?.dropLat ?? matchedLoad.delivery?.lat,
      matchedLiveTrip?.dropLng ?? matchedLoad.delivery?.lng,
      normalized.dropCity,
      { lat: 27.4728, lng: 94.912 }
    );

    const storePing = matchedBooking ? logisticsStore.getLatestPing(matchedBooking.id) : null;
    const historyPings = matchedBooking ? logisticsStore.getLocationPings(matchedBooking.id) : [];

    let liveLocation: { lat: number; lng: number } | null = null;
    let speedKmh = 0;
    let heading = 0;
    let updatedAt: string | null = null;
    let hasLiveGpsFix = false;

    const loadDriverLoc = (matchedLoad as any).driverLocation;

    if (
      matchedLiveTrip &&
      Number.isFinite(Number(matchedLiveTrip.latestLat)) &&
      Number.isFinite(Number(matchedLiveTrip.latestLng)) &&
      (Math.abs(Number(matchedLiveTrip.latestLat)) > 0.5 ||
        Math.abs(Number(matchedLiveTrip.latestLng)) > 0.5)
    ) {
      liveLocation = { lat: Number(matchedLiveTrip.latestLat), lng: Number(matchedLiveTrip.latestLng) };
      updatedAt = matchedLiveTrip.updatedAt || null;
      hasLiveGpsFix = true;
    } else if (
      loadDriverLoc &&
      Number.isFinite(Number(loadDriverLoc.lat)) &&
      Number.isFinite(Number(loadDriverLoc.lng))
    ) {
      liveLocation = { lat: Number(loadDriverLoc.lat), lng: Number(loadDriverLoc.lng) };
      speedKmh = Number(loadDriverLoc.speedKmh || 0);
      heading = Number(loadDriverLoc.heading || 0);
      updatedAt = loadDriverLoc.updatedAt || null;
      hasLiveGpsFix = true;
    } else if (storePing && Number.isFinite(storePing.lat) && Number.isFinite(storePing.lng)) {
      liveLocation = { lat: storePing.lat, lng: storePing.lng };
      speedKmh = Number(storePing.speedKmh || 0);
      heading = Number(storePing.heading || 0);
      updatedAt = storePing.timestamp || null;
      hasLiveGpsFix = true;
    } else if (normalized.isAssigned) {
      const assignedVehicle = vehicles.find(
        (v) =>
          (normalized.vehicleNumber && v.registrationNumber === normalized.vehicleNumber) ||
          (normalized.partnerId &&
            (v.ownerId === normalized.partnerId || v.assignedDriverId === normalized.partnerId))
      );
      if (
        assignedVehicle?.currentLocation &&
        Number.isFinite(Number(assignedVehicle.currentLocation.lat)) &&
        Number.isFinite(Number(assignedVehicle.currentLocation.lng)) &&
        (Math.abs(Number(assignedVehicle.currentLocation.lat)) > 0.5 ||
          Math.abs(Number(assignedVehicle.currentLocation.lng)) > 0.5)
      ) {
        liveLocation = {
          lat: Number(assignedVehicle.currentLocation.lat),
          lng: Number(assignedVehicle.currentLocation.lng)
        };
        hasLiveGpsFix = true;
      }
    }

    return {
      pickup: {
        lat: pickupCoords.lat,
        lng: pickupCoords.lng,
        city: normalized.pickupCity,
        address: normalized.pickupAddress
      },
      drop: {
        lat: dropCoords.lat,
        lng: dropCoords.lng,
        city: normalized.dropCity,
        address: normalized.dropAddress
      },
      liveLocation,
      historyPings,
      speedKmh,
      heading,
      updatedAt,
      hasLiveGpsFix
    };
  }, [matchedLoad, normalized, matchedLiveTrip, matchedBooking, vehicles]);

  const handleCopyPin = async (kind: 'pickup' | 'delivery', pin: string) => {
    const ok = await copyPinSafely(pin);
    if (ok) {
      setCopiedPin(kind);
      showToast(`${kind === 'pickup' ? 'Pickup' : 'Delivery'} PIN (${pin}) copied!`, 'success');
      window.setTimeout(() => {
        setCopiedPin((prev) => (prev === kind ? null : prev));
      }, 2000);
    }
  };

  if (initialLoading && !normalized) {
    return (
      <div className="h-[100dvh] w-full bg-[#0B1120] text-white flex flex-col items-center justify-center gap-3 p-6">
        <div className="w-12 h-12 rounded-2xl bg-[#060309] border border-white/15 overflow-hidden flex items-center justify-center p-1">
          <img src="/zuggi-logo.png" alt="Zuggi Logo" className="w-full h-full object-contain" />
        </div>
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Loader2 className="w-4 h-4 animate-spin text-[#E83E83]" />
          <span>Loading Live Load Telemetry…</span>
        </div>
      </div>
    );
  }

  if (!normalized || !mapPoints) {
    return (
      <div className="h-[100dvh] w-full bg-[#0B1120] text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-slate-900 border border-slate-700 flex items-center justify-center text-[#E83E83]">
          <MapPin className="w-7 h-7" />
        </div>
        <div className="space-y-1 max-w-md">
          <h1 className="text-lg font-extrabold tracking-tight">Load Not Found on Live Map</h1>
          <p className="text-xs text-slate-400">
            Could not locate load <span className="font-mono text-white">{loadId}</span> in Control Tower records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void pollLiveData(true)}
            className="px-4 py-2 rounded-lg bg-[#E83E83] hover:bg-[#d12f72] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Retry Sync
          </button>
          <a
            href="/admin"
            onClick={(e) => {
              e.preventDefault();
              navigateSpa('/admin');
            }}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Admin
          </a>
        </div>
      </div>
    );
  }

  const statusMeta = formatStatusLabel(normalized.controlStatus);
  const driverNameDisplay =
    matchedLiveTrip?.driverName || normalized.partnerName || 'Unassigned';
  const driverPhoneDisplay =
    matchedLiveTrip?.driverPhone || normalized.partnerMobile || '';
  const truckRegDisplay = formatVehicleNumberDisplay(
    matchedLiveTrip?.vehicleReg || normalized.vehicleNumber,
    'Truck Pending'
  );
  const showVehiclePin = Boolean(
    !normalized.isCancelled && (mapPoints.hasLiveGpsFix || normalized.isAssigned)
  );

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#0B1120] flex flex-col">
      {/* Clean Floating Admin Live Map Header Bar */}
      <header className="pointer-events-none absolute top-3 left-3 right-3 z-[450] flex justify-center">
        <div className="pointer-events-auto w-full max-w-6xl rounded-2xl bg-[#0B1120]/94 backdrop-blur-md border border-slate-700/80 shadow-2xl px-3.5 py-2.5 text-white flex flex-wrap items-center justify-between gap-3">
          {/* Brand + Tracking Code + Route */}
          <div className="flex items-center gap-3 min-w-0">
            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/admin');
              }}
              title="Back to Admin Control Tower"
              className="w-9 h-9 rounded-xl bg-[#060309] border border-white/15 overflow-hidden flex items-center justify-center shrink-0 hover:border-[#E83E83] transition-colors"
            >
              <img
                src="/zuggi-logo.png"
                alt="Zuggi Logo"
                className="w-full h-full object-contain p-0.5"
              />
            </a>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-extrabold text-xs sm:text-sm text-orange-300 bg-orange-500/15 border border-orange-400/30 px-2 py-0.5 rounded-md tabular-nums">
                  {normalized.trackingCode}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${statusMeta.badgeClass}`}
                >
                  {statusMeta.label}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
                  <span className="relative flex h-2 w-2">
                    {mapPoints.hasLiveGpsFix && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    )}
                    <span
                      className={`relative inline-flex rounded-full h-2 w-2 ${
                        mapPoints.hasLiveGpsFix ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                  </span>
                  <span className="hidden sm:inline">
                    {formatGpsFreshness(mapPoints.updatedAt, nowMs)}
                  </span>
                </span>
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
                <span className="font-bold text-white truncate max-w-[260px] sm:max-w-[360px]">
                  {normalized.pickupCity} → {normalized.dropCity}
                </span>
                {normalized.distanceKm > 0 && (
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {Math.round(normalized.distanceKm).toLocaleString('en-IN')} km
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Assigned Driver & Truck */}
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs min-w-0">
            <Truck className="w-4 h-4 text-[#E83E83] shrink-0" />
            <div className="min-w-0 leading-tight">
              <div className="font-bold text-white truncate max-w-[170px]">
                {driverNameDisplay}
                {driverPhoneDisplay ? ` · ${driverPhoneDisplay}` : ''}
              </div>
              <div className="font-mono text-[11px] text-slate-300 truncate">
                {truckRegDisplay}
                {mapPoints.speedKmh > 0 ? ` · ${mapPoints.speedKmh} km/h` : ''}
              </div>
            </div>
          </div>

          {/* Handover PINs + Controls */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!normalized.isCancelled ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyPin('pickup', normalized.pickupOtp)}
                  title={`Copy Pickup PIN (${normalized.pickupOtp})`}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 font-mono text-[11px] font-bold transition cursor-pointer"
                >
                  <KeyRound className="w-3 h-3 text-sky-300 shrink-0" />
                  <span>P: {normalized.pickupOtp}</span>
                  {copiedPin === 'pickup' ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-2.5 h-2.5 opacity-75" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyPin('delivery', normalized.deliveryOtp)}
                  title={`Copy Delivery PIN (${normalized.deliveryOtp})`}
                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-orange-500/15 hover:bg-orange-500/25 border border-orange-400/35 text-orange-200 font-mono text-[11px] font-bold transition cursor-pointer"
                >
                  <KeyRound className="w-3 h-3 text-orange-300 shrink-0" />
                  <span>D: {normalized.deliveryOtp}</span>
                  {copiedPin === 'delivery' ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-2.5 h-2.5 opacity-75" />
                  )}
                </button>
              </div>
            ) : (
              <span className="px-2 py-1 rounded-lg bg-rose-500/15 border border-rose-400/35 text-rose-200 text-[11px] font-bold">
                PINs Disabled
              </span>
            )}

            <button
              type="button"
              onClick={() => void pollLiveData(true)}
              disabled={refreshing}
              title="Poll latest GPS coordinates now"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-semibold transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Refresh</span>
            </button>

            <a
              href="/admin"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/admin');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-xs font-semibold transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Control Tower</span>
            </a>
          </div>
        </div>
      </header>

      {/* Full-Screen (100vh) Single-Load Map Strictly Focused on This Load */}
      <div className="flex-1 w-full h-full min-h-0">
        <LiveTelemetryFallbackMap
          pickup={mapPoints.pickup}
          drop={mapPoints.drop}
          currentLocation={mapPoints.liveLocation}
          historyPings={mapPoints.historyPings}
          vehicleNumber={truckRegDisplay}
          speedKmh={mapPoints.speedKmh}
          heading={mapPoints.heading}
          fitBoundsSeq={fitBoundsSeq}
          hideVehicleMarker={!showVehiclePin}
        />
      </div>

      {/* Subtle Bottom-Left Single-Load Legend Pill */}
      {!showVehiclePin && (
        <div className="pointer-events-none absolute left-3 bottom-12 z-[420]">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B1120]/90 border border-slate-700 text-slate-200 text-[11px] font-semibold shadow-lg">
            <Radio className="w-3.5 h-3.5 text-amber-400" />
            <span>
              {normalized.isCancelled
                ? 'Load cancelled — live vehicle GPS disabled'
                : 'Showing Pickup, Drop & Route — live truck marker appears once partner starts GPS'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
