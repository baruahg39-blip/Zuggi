import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  MapPin,
  Truck,
  Phone,
  CheckCircle2,
  Navigation,
  KeyRound,
  Camera,
  LocateFixed,
  Lock,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
  Search,
  RefreshCw,
  Image as ImageIcon,
  History,
  X
} from 'lucide-react';
import {
  Booking,
  BookingLiveEta,
  GeofenceZoneState,
  LoadItem
} from '../../types';
import { logisticsStore } from '../../services/store';
import {
  calculateLiveDestinationEta,
  computeHaversineMeters
} from '../../services/routeMatrixEta';
import {
  GEOFENCE_ALERT_RADIUS_METERS,
  check500mGeofenceEntry,
  formatMetersOrKm,
  triggerGeofenceBrowserNotification
} from '../../utils/geofence';
import { showToast } from '../shared/Toast';
import { commissionClient } from '../../services/commissionClient';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { uploadToGoogleDrive } from '../../services/driveUpload';
import { resolveLoadTrackingCode } from '../../utils/whatsappLoadHelper';
import { formatIstDateTime } from '../../utils/dateTime';
import {
  hasUploadedPodAndVerifiedPin,
  isBookingAssignedToPartner
} from '../../utils/partnerAssignment';
import {
  extractCancellationMetadata,
  isLoadOrBookingCancelled
} from '../../utils/loadCancellation';

interface DriverTripExecutionProps {
  bookingId: string | null;
  onBack: () => void;
  onTripCompleted: () => void;
  onFindLoads?: () => void;
}

const ALLOWED_POD_IMAGE_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const MAX_POD_IMAGE_BYTES = 10 * 1024 * 1024;
const GEOFENCE_LOCK_METERS = 400;

function buildGoogleMapsNavUrl(lat?: number, lng?: number, address?: string, city?: string): string {
  if (typeof lat === 'number' && typeof lng === 'number' && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
  }
  const q = encodeURIComponent([address, city].filter(Boolean).join(', '));
  return `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`;
}

const STEP_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Reach Pickup',
  2: 'Pickup PIN',
  3: 'Reach Destination',
  4: 'Upload POD Photo',
  5: 'Drop PIN & Complete'
};

export const DriverTripExecution: React.FC<DriverTripExecutionProps> = ({
  bookingId,
  onBack,
  onTripCompleted,
  onFindLoads
}) => {
  const [booking, setBooking] = useState<Booking | undefined>(() =>
    bookingId ? logisticsStore.getBookingById(bookingId) : undefined
  );
  const [load, setLoad] = useState<LoadItem | undefined>(undefined);
  const [pickupOtpInput, setPickupOtpInput] = useState<string>('');
  const [pickupPinError, setPickupPinError] = useState<string | null>(null);
  const [verifyingPickupPin, setVerifyingPickupPin] = useState<boolean>(false);
  const [deliveryOtpInput, setDeliveryOtpInput] = useState<string>('');
  const [deliveryPinError, setDeliveryPinError] = useState<string | null>(null);
  const [podPhotoDataUrl, setPodPhotoDataUrl] = useState<string | null>(null);
  const [uploadingPod, setUploadingPod] = useState<boolean>(false);
  const [gpsLockReason, setGpsLockReason] = useState<string | null>(null);
  const [retryingGps, setRetryingGps] = useState<boolean>(false);
  const [tripSectionTab, setTripSectionTab] = useState<'active' | 'history'>('active');
  const [pastTrips, setPastTrips] = useState<Booking[]>([]);
  const [previewPodUrl, setPreviewPodUrl] = useState<string | null>(null);
  const [submittingPod, setSubmittingPod] = useState<boolean>(false);
  const [geofenceState, setGeofenceState] = useState<GeofenceZoneState>(() =>
    logisticsStore.getGeofenceState(bookingId || 'none')
  );
  const [proximityDistances, setProximityDistances] = useState<{
    distanceToPickupMeters?: number;
    distanceToDeliveryMeters?: number;
  }>({});

  const podFileInputRef = useRef<HTMLInputElement | null>(null);
  const lastWatchSentAtRef = useRef<number>(0);
  const lastEtaCalcAtRef = useRef<number>(0);
  const lastEtaCoordRef = useRef<{ lat: number; lng: number } | null>(null);
  const etaInFlightRef = useRef<boolean>(false);
  const wasInside500mRef = useRef<{ pickup: boolean; delivery: boolean }>({
    pickup: false,
    delivery: false
  });
  const lastEvaluated500mPingKeyRef = useRef<string | null>(null);
  const reassignedExitHandledRef = useRef<string | null>(null);

  useEffect(() => {
    const update = () => {
      const currUser = logisticsStore.getCurrentUser();
      const loadsById = new Map(logisticsStore.getLoads().map((l) => [l.id, l]));
      if (currUser) {
        const allMyPast = logisticsStore
          .getBookings()
          .filter((item) => {
            const itemLoad = loadsById.get(item.loadId);
            if (!isBookingAssignedToPartner(item, itemLoad, currUser)) return false;
            const st = String(item.status || '').toLowerCase();
            return (
              st === 'completed' ||
              (st === 'delivered' && hasUploadedPodAndVerifiedPin(item, itemLoad)) ||
              isLoadOrBookingCancelled(itemLoad, item)
            );
          })
          .sort(
            (a, b) =>
              new Date(b.cancelledAt || b.completedAt || b.createdAt).getTime() -
              new Date(a.cancelledAt || a.completedAt || a.createdAt).getTime()
          );
        setPastTrips(allMyPast);
      }

      if (!bookingId) {
        setBooking(undefined);
        setLoad(undefined);
        return;
      }
      const b = logisticsStore.getBookingById(bookingId);
      const linkedLoad = b ? loadsById.get(b.loadId) || logisticsStore.getLoadById(b.loadId) : undefined;

      if (b && isLoadOrBookingCancelled(linkedLoad, b)) {
        setBooking(undefined);
        setLoad(undefined);
        if (reassignedExitHandledRef.current !== `cancel:${bookingId}`) {
          reassignedExitHandledRef.current = `cancel:${bookingId}`;
          showToast('This shipment was cancelled. Trip removed from Active Execution.', 'info');
          onBack();
        }
        return;
      }

      if (
        b &&
        currUser &&
        currUser.role !== 'admin' &&
        !isBookingAssignedToPartner(b, linkedLoad, currUser)
      ) {
        setBooking(undefined);
        setLoad(undefined);
        if (reassignedExitHandledRef.current !== bookingId) {
          reassignedExitHandledRef.current = bookingId;
          showToast('This trip was reassigned to another partner by Zuggi Operations.', 'info');
          onBack();
        }
        return;
      }

      setBooking(b);
      if (b) {
        setLoad(linkedLoad);
        const existingPod =
          b.podDocumentUrl || b.podPhotoUrl || b.podUrl || linkedLoad?.podDocumentUrl || linkedLoad?.podPhotoUrl || linkedLoad?.podUrl;
        if (existingPod) setPodPhotoDataUrl(existingPod);
      }
      setGeofenceState(logisticsStore.getGeofenceState(bookingId));
    };
    update();
    const unsub = logisticsStore.subscribe(update);
    const runPoll = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void logisticsStore.forceLiveRefresh().then(() => update()).catch(() => {});
    };
    const intervalId = window.setInterval(runPoll, 12_000);
    const onFocus = () => runPoll();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runPoll();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      unsub();
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [bookingId, onBack]);

  useEffect(() => {
    wasInside500mRef.current = { pickup: false, delivery: false };
    lastEvaluated500mPingKeyRef.current = null;
    setProximityDistances({});
  }, [bookingId]);

  const evaluateGeofenceBehindScenes = useCallback(
    async (b: Booking, lat: number, lng: number) => {
      if (b.status === 'completed' || b.status === 'cancelled') return;

      const evaluation = check500mGeofenceEntry({
        lat,
        lng,
        pickup: { lat: b.pickup.lat, lng: b.pickup.lng },
        delivery: { lat: b.delivery.lat, lng: b.delivery.lng },
        wasInsidePickup: wasInside500mRef.current.pickup,
        wasInsideDelivery: wasInside500mRef.current.delivery,
        radiusMeters: GEOFENCE_ALERT_RADIUS_METERS
      });

      wasInside500mRef.current = {
        pickup: evaluation.insidePickup,
        delivery: evaluation.insideDelivery
      };

      setProximityDistances({
        distanceToPickupMeters: evaluation.distanceToPickupMeters,
        distanceToDeliveryMeters: evaluation.distanceToDeliveryMeters
      });

      if (evaluation.newlyEnteredZones.length === 0) return;

      const vehicleReg = logisticsStore.getVehicleById(b.vehicleId)?.registrationNumber;
      for (const zoneType of evaluation.newlyEnteredZones) {
        const point = zoneType === 'pickup' ? b.pickup : b.delivery;
        const distanceMeters =
          zoneType === 'pickup'
            ? evaluation.distanceToPickupMeters
            : evaluation.distanceToDeliveryMeters;

        const notifResult = await triggerGeofenceBrowserNotification({
          zoneType,
          city: point.city,
          address: point.address,
          distanceMeters,
          radiusMeters: GEOFENCE_ALERT_RADIUS_METERS,
          bookingId: b.id,
          vehicleRegNumber: vehicleReg
        });
        showToast(`${notifResult.title} (${formatMetersOrKm(distanceMeters)} away)`, 'info');
      }
    },
    []
  );

  const ensureBackendTripToken = useCallback(async (b: Booking, l: LoadItem): Promise<string | null> => {
    try {
      const liveRes = await fetch(`/trips/${b.id}/live-tracking`, {
        headers: logisticsStore.buildAuthHeaders(false)
      });
      if (liveRes.ok) {
        const liveData = await liveRes.json();
        if (liveData?.tracking_token) {
          logisticsStore.setBookingTrackingToken(b.id, liveData.tracking_token);
          return liveData.tracking_token;
        }
      }
      const veh = logisticsStore.getVehicleById(b.vehicleId);
      const drv = logisticsStore.getUserById(b.driverId);
      const assignRes = await fetch(`/trips/${b.id}/assign`, {
        method: 'POST',
        headers: logisticsStore.buildAuthHeaders(true),
        body: JSON.stringify({
          load_id: l.id,
          vehicle_id: b.vehicleId,
          driver_id: b.driverId,
          vehicle_number: veh?.registrationNumber,
          vehicle_type: veh?.category,
          driver_name: veh?.driverName || drv?.name,
          driver_phone: veh?.driverPhone || drv?.phone,
          owner_id: b.transporterId,
          tracking_source: 'MOBILE_APP',
          pickup: b.pickup,
          drop: b.delivery
        })
      });
      const assignData = await assignRes.json();
      const tok = assignData?.trip?.tracking_token;
      if (tok) {
        logisticsStore.setBookingTrackingToken(b.id, tok);
        return tok;
      }
    } catch {
      // Ignore network fallback
    }
    return b.trackingToken || null;
  }, []);

  const syncStatusToServer = useCallback(async (b: Booking, nextStatus: Booking['status']) => {
    const statusMap: Record<string, string> = {
      assigned: 'ASSIGNED',
      en_route_pickup: 'ASSIGNED',
      at_pickup: 'AT_PICKUP',
      loading: 'AT_PICKUP',
      in_transit: 'IN_TRANSIT',
      at_destination: 'IN_TRANSIT',
      delivered: 'DELIVERED',
      completed: 'DELIVERED'
    };
    const backendStatus = statusMap[nextStatus];
    if (!backendStatus) return;
    try {
      await fetch(`/trips/${b.id}/status`, {
        method: 'POST',
        headers: logisticsStore.buildAuthHeaders(true),
        body: JSON.stringify({ status: backendStatus, tracking_token: b.trackingToken })
      });
    } catch {
      // Ignore offline
    }
  }, []);

  useEffect(() => {
    if (booking && load && !booking.trackingToken) {
      void ensureBackendTripToken(booking, load);
    }
  }, [booking?.id, booking?.trackingToken, load?.id, ensureBackendTripToken]);

  const refreshLiveEta = useCallback(
    async (b: Booking, originLat: number, originLng: number, force = false): Promise<BookingLiveEta | null> => {
      if (b.status === 'completed' || b.status === 'cancelled') return null;
      if (etaInFlightRef.current) return null;

      const nowMs = Date.now();
      const prevCoord = lastEtaCoordRef.current;
      const elapsedMs = nowMs - lastEtaCalcAtRef.current;
      const movedMeters = prevCoord
        ? computeHaversineMeters(prevCoord.lat, prevCoord.lng, originLat, originLng)
        : Infinity;

      if (!force && elapsedMs < 60_000 && movedMeters < 500) {
        return null;
      }

      etaInFlightRef.current = true;
      try {
        const computed = await calculateLiveDestinationEta({
          origin: { lat: originLat, lng: originLng },
          destination: { lat: b.delivery.lat, lng: b.delivery.lng },
          destinationCity: b.delivery.city
        });

        lastEtaCalcAtRef.current = Date.now();
        lastEtaCoordRef.current = { lat: originLat, lng: originLng };
        logisticsStore.updateBookingLiveEta(b.id, computed);

        fetch(`/trips/${encodeURIComponent(b.id)}/live-eta`, {
          method: 'POST',
          headers: logisticsStore.buildAuthHeaders(true),
          body: JSON.stringify({
            tracking_token: b.trackingToken,
            minutes: Math.max(0, Math.round(computed.durationSeconds / 60)),
            formatted: computed.formattedDuration,
            distance_remaining_km: computed.distanceKm,
            eta_iso: computed.etaIso,
            formatted_arrival_time: computed.formattedArrivalTime,
            traffic_condition: computed.trafficCondition,
            traffic_delay_minutes: computed.trafficDelayMinutes,
            source: computed.source,
            calculated_at: computed.calculatedAt
          })
        }).catch(() => {});

        return computed;
      } finally {
        etaInFlightRef.current = false;
      }
    },
    []
  );

  const transmitRealGpsPoint = useCallback(
    async (b: Booking, l: LoadItem, lat: number, lng: number, speed: number, heading: number) => {
      const now = new Date().toISOString();
      logisticsStore.recordLocationPing({
        bookingId: b.id,
        lat,
        lng,
        speedKmh: speed,
        heading,
        timestamp: now,
        batteryLevel: 88,
        isGpsReliable: true,
        nearLandmark: 'Live Device GPS'
      });

      const token = await ensureBackendTripToken(b, l);
      if (token) {
        try {
          const pingRes = await fetch(`/trips/${b.id}/location-ping`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
              lat,
              lng,
              speed,
              heading,
              battery_level: 88,
              recorded_at: now
            })
          });
          if (pingRes.ok) {
            const pingData = await pingRes.json();
            if (Array.isArray(pingData?.geofence_events_triggered)) {
              logisticsStore.ingestServerGeofenceEvents(
                b.id,
                pingData.geofence_events_triggered,
                pingData.geofence_state,
                pingData.geofence_config
              );
            }
          }
        } catch {
          // Offline buffered in store
        }
      }

      void zuggiOpsClient
        .syncLoadDriverLocation(l.id, {
          lat,
          lng,
          heading,
          speedKmh: speed,
          status: b.status
        })
        .catch(() => {});

      const pingKey = `${now}:${lat.toFixed(6)},${lng.toFixed(6)}`;
      lastEvaluated500mPingKeyRef.current = pingKey;
      void evaluateGeofenceBehindScenes(b, lat, lng);
      void refreshLiveEta(b, lat, lng, false);
    },
    [ensureBackendTripToken, evaluateGeofenceBehindScenes, refreshLiveEta]
  );

  const isMandatoryGpsStage = Boolean(
    booking &&
      (booking.status === 'at_pickup' ||
        booking.status === 'loading' ||
        booking.status === 'in_transit' ||
        booking.status === 'at_destination')
  );
  const isGpsLocked = Boolean(isMandatoryGpsStage && gpsLockReason);

  // Silent real device GPS stream + 15s sync for 400m geofence checks & shipper tracking
  useEffect(() => {
    if (!booking || !load) {
      setGpsLockReason(null);
      return;
    }
    if (booking.status === 'completed' || booking.status === 'cancelled') {
      setGpsLockReason(null);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (isMandatoryGpsStage) {
        setGpsLockReason('GPS Location Services are unavailable on this device. Enable Location to continue trip.');
      }
      return;
    }

    const handlePosition = (pos: GeolocationPosition, minIntervalMs = 0) => {
      setGpsLockReason(null);
      const nowMs = Date.now();
      if (minIntervalMs > 0 && nowMs - lastWatchSentAtRef.current < minIntervalMs) {
        return;
      }
      lastWatchSentAtRef.current = nowMs;
      const speedKmh =
        pos.coords.speed != null && pos.coords.speed >= 0
          ? Math.round(pos.coords.speed * 3.6)
          : 0;
      const heading =
        pos.coords.heading != null && !Number.isNaN(pos.coords.heading)
          ? Math.round(pos.coords.heading)
          : 0;
      void transmitRealGpsPoint(booking, load, pos.coords.latitude, pos.coords.longitude, speedKmh, heading);
    };

    const handleGeoError = (err: GeolocationPositionError) => {
      if (err.code === err.PERMISSION_DENIED && isMandatoryGpsStage) {
        setGpsLockReason(
          'Location permission is denied. Allow GPS Location permission in phone settings to continue your trip.'
        );
      } else if (err.code === err.POSITION_UNAVAILABLE && isMandatoryGpsStage) {
        setGpsLockReason(
          'Device GPS signal is turned off or unavailable. Switch ON Location / High-Accuracy GPS to continue.'
        );
      }
    };

    let permStatusObj: PermissionStatus | null = null;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          permStatusObj = status;
          if (status.state === 'denied' && isMandatoryGpsStage) {
            setGpsLockReason(
              'Location access is blocked. Turn on GPS permissions in phone/browser settings to continue.'
            );
          }
          status.onchange = () => {
            if (status.state === 'denied' && isMandatoryGpsStage) {
              setGpsLockReason(
                'Location access was turned off mid-trip. Re-enable GPS to continue delivering this shipment.'
              );
            } else if (status.state === 'granted') {
              setGpsLockReason(null);
            }
          };
        })
        .catch(() => {});
    }

    let watchId: number | null = null;
    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => handlePosition(pos, 12_000),
        handleGeoError,
        { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 }
      );
    } catch {
      watchId = null;
    }

    const pushCurrentFix = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => handlePosition(pos, 0),
        handleGeoError,
        { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 }
      );
    };

    pushCurrentFix();
    const intervalId = window.setInterval(pushCurrentFix, 15_000);

    return () => {
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      window.clearInterval(intervalId);
      if (permStatusObj) permStatusObj.onchange = null;
    };
  }, [booking, load, isMandatoryGpsStage, transmitRealGpsPoint]);

  const handleRetryMandatoryGps = useCallback(() => {
    if (!booking || !load || retryingGps) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsLockReason('Location Services are unavailable on this device.');
      return;
    }
    setRetryingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setRetryingGps(false);
        setGpsLockReason(null);
        const speedKmh =
          pos.coords.speed != null && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : 0;
        const heading =
          pos.coords.heading != null && !Number.isNaN(pos.coords.heading)
            ? Math.round(pos.coords.heading)
            : 0;
        void transmitRealGpsPoint(booking, load, pos.coords.latitude, pos.coords.longitude, speedKmh, heading);
      },
      (err) => {
        setRetryingGps(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsLockReason(
            'GPS permission is still blocked. Open your phone Settings → Apps → Zuggi Partner → Permissions → Allow Location.'
          );
        } else {
          setGpsLockReason(
            'Could not lock GPS signal yet. Ensure Location / GPS is switched ON in your device settings and retry.'
          );
        }
        showToast('Turn ON Location / GPS to continue your active trip.', 'error');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 }
    );
  }, [booking, load, retryingGps, transmitRealGpsPoint]);

  const renderHeaderSwitcher = () => (
    <div className="flex items-center justify-between gap-2">
      <h1 className="text-lg sm:text-xl font-extrabold text-[#0F172A] tracking-tight">My Trip</h1>
      <div className="flex items-center bg-white p-1 rounded-2xl border border-slate-100 text-xs font-bold shadow-[0_2px_8px_rgba(15,23,42,0.04)]">
        <button
          type="button"
          onClick={() => setTripSectionTab('active')}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl transition cursor-pointer inline-flex items-center gap-1.5 ${
            tripSectionTab === 'active'
              ? 'bg-[#F97316] text-white shadow-xs'
              : 'text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          <Navigation className="w-3.5 h-3.5" />
          <span>Active</span>
        </button>
        <button
          type="button"
          onClick={() => setTripSectionTab('history')}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-xl transition cursor-pointer inline-flex items-center gap-1.5 tabular-nums ${
            tripSectionTab === 'history'
              ? 'bg-[#F97316] text-white shadow-xs'
              : 'text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>History ({pastTrips.length})</span>
        </button>
      </div>
    </div>
  );

  const renderPastTripsHistory = () => (
    <div className="space-y-3">
      {pastTrips.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-2">
          <History className="w-9 h-9 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-[#0F172A]">No Completed Trips Yet</h3>
          <p className="text-xs text-[#64748B] max-w-sm mx-auto">
            Completed deliveries with signed e-POD and commission settlement status appear here.
          </p>
        </div>
      ) : (
        pastTrips.map((trip) => {
          const tripLoad = logisticsStore.getLoadById(trip.loadId);
          const trackingLabel = tripLoad?.trackingCode || `#${trip.id.slice(-8).toUpperCase()}`;
          const cancelMeta = extractCancellationMetadata(tripLoad, trip);

          if (cancelMeta.isCancelled) {
            return (
              <article
                key={trip.id}
                className="p-4 sm:p-5 rounded-2xl bg-white border border-rose-200 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-2.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono tabular-nums text-xs font-extrabold text-[#64748B]">
                        {trackingLabel}
                      </span>
                      <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700">
                        Cancelled
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-[#0F172A]">
                      {trip.pickup.city} <span className="text-slate-400">→</span> {trip.delivery.city}
                    </h3>
                    <p className="text-xs text-rose-700 font-medium">
                      Reason: {cancelMeta.cancellationReason}
                    </p>
                  </div>
                </div>
                <div className="text-[11px] text-[#64748B]">
                  {cancelMeta.cancelledAt
                    ? `Cancelled ${formatIstDateTime(cancelMeta.cancelledAt)}`
                    : `Logged ${formatIstDateTime(trip.createdAt)}`}
                </div>
              </article>
            );
          }

          const commissionDue =
            Number(trip.driverCommissionDueInr ?? trip.partnerCommissionAmount ?? trip.platformCommissionInr) ||
            Math.round((Number(trip.totalAgreedAmountInr) || 0) * 0.05);

          return (
            <article
              key={trip.id}
              className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono tabular-nums text-xs font-extrabold text-[#F97316]">
                      {trackingLabel}
                    </span>
                    <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                      Completed
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-[#0F172A]">
                    {trip.pickup.city} <span className="text-[#F97316]">→</span> {trip.delivery.city}
                  </h3>
                  <p className="text-xs text-[#64748B]">
                    {formatIstDateTime(trip.completedAt || trip.createdAt)}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-[10px] font-bold uppercase text-[#64748B] block">Freight</span>
                  <span className="font-mono tabular-nums text-lg font-extrabold text-emerald-700">
                    ₹{(Number(trip.totalAgreedAmountInr) || 0).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="px-3 py-1 rounded-xl bg-slate-50 text-[#0F172A] font-semibold font-mono tabular-nums">
                  Commission: ₹{commissionDue.toLocaleString('en-IN')}
                </span>

                {trip.podDocumentUrl && (
                  <button
                    type="button"
                    onClick={() => setPreviewPodUrl(trip.podDocumentUrl || null)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#F97316]" />
                    <span>View POD</span>
                  </button>
                )}
              </div>
            </article>
          );
        })
      )}

      {previewPodUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPodUrl(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-white border-b border-slate-100 flex items-center justify-between">
              <span className="text-sm font-bold text-[#0F172A]">Signed Proof of Delivery (POD)</span>
              <button
                type="button"
                onClick={() => setPreviewPodUrl(null)}
                className="p-1.5 rounded-xl text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                aria-label="Close POD preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 bg-slate-50">
              <img
                src={previewPodUrl}
                alt="Signed Proof of Delivery"
                referrerPolicy="no-referrer"
                className="w-full max-h-[70vh] object-contain rounded-xl bg-white"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (tripSectionTab === 'history') {
    return (
      <div className="min-h-screen bg-[#F4F6F9]">
        <div className="space-y-4 max-w-xl mx-auto pb-24">
          {renderHeaderSwitcher()}
          {renderPastTripsHistory()}
        </div>
      </div>
    );
  }

  if (!booking || !load) {
    return (
      <div className="min-h-screen bg-[#F4F6F9]">
        <div className="space-y-4 max-w-xl mx-auto pb-24">
          {renderHeaderSwitcher()}
          <div className="p-6 sm:p-8 bg-white rounded-2xl border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-orange-50 flex items-center justify-center mx-auto text-[#F97316]">
              <Navigation className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-extrabold text-[#0F172A]">No Active Trip</h2>
              <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed">
                Accept a load from the Live Load Board to start your trip here.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              {onFindLoads && (
                <button
                  type="button"
                  onClick={onFindLoads}
                  className="w-full sm:w-auto h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <Search className="w-4 h-4" />
                  <span>Browse Loads</span>
                </button>
              )}
              {pastTrips.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTripSectionTab('history')}
                  className="w-full sm:w-auto h-12 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <History className="w-4 h-4" />
                  <span>Trip History ({pastTrips.length})</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Real-time 400m Geofence checks running cleanly behind the scenes
  const latestPingForFence = logisticsStore.getLatestPing(booking.id);
  const currentLat = latestPingForFence?.lat ?? booking.latestLat;
  const currentLng = latestPingForFence?.lng ?? booking.latestLng;

  const pickupDistanceMeters =
    typeof currentLat === 'number' && typeof currentLng === 'number'
      ? Math.round(computeHaversineMeters(currentLat, currentLng, booking.pickup.lat, booking.pickup.lng))
      : proximityDistances.distanceToPickupMeters ?? geofenceState.distanceToPickupMeters ?? null;

  const deliveryDistanceMeters =
    typeof currentLat === 'number' && typeof currentLng === 'number'
      ? Math.round(computeHaversineMeters(currentLat, currentLng, booking.delivery.lat, booking.delivery.lng))
      : proximityDistances.distanceToDeliveryMeters ?? geofenceState.distanceToDeliveryMeters ?? null;

  const isGeofenceOverridden = Boolean(booking.geofenceOverridden);
  const pickupGeofenceBlocked =
    !isGeofenceOverridden &&
    (pickupDistanceMeters === null || pickupDistanceMeters > GEOFENCE_LOCK_METERS);
  const deliveryGeofenceBlocked =
    !isGeofenceOverridden &&
    (deliveryDistanceMeters === null || deliveryDistanceMeters > GEOFENCE_LOCK_METERS);

  const formatKmLabel = (meters: number | null): string => {
    if (meters === null || !Number.isFinite(meters)) return 'unknown';
    return (meters / 1000).toFixed(2);
  };

  // Step calculation: strict 1-step-at-a-time mapping
  const statusLower = String(booking.status || 'assigned').toLowerCase();
  const isCompleted = statusLower === 'completed';
  const currentStep: 1 | 2 | 3 | 4 | 5 =
    statusLower === 'assigned' || statusLower === 'en_route_pickup'
      ? 1
      : statusLower === 'at_pickup' || statusLower === 'loading'
      ? 2
      : statusLower === 'in_transit'
      ? 3
      : !podPhotoDataUrl
      ? 4
      : 5;

  // Step 1 action: Reach Pickup
  const handleReachPickup = () => {
    if (isGpsLocked) {
      showToast('Location Off — Turn ON GPS to continue.', 'error');
      return;
    }
    if (pickupGeofenceBlocked) {
      showToast(
        `Move within 400m of pickup location to unlock (Currently ${formatKmLabel(pickupDistanceMeters)} km away)`,
        'error'
      );
      return;
    }
    const res = logisticsStore.updateBookingMilestone(booking.id, 'at_pickup');
    if (res.success) {
      void syncStatusToServer(booking, 'at_pickup');
      showToast('Arrived at Pickup! Enter the 4-digit Pickup PIN from shipper.', 'success');
    } else {
      showToast(res.message, 'error');
    }
  };

  // Step 2 action: Verify 4-digit Pickup PIN -> in_transit
  const handleVerifyPickupPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyingPickupPin) return;
    setPickupPinError(null);

    if (isGpsLocked) {
      const msg = 'Location Off — Turn ON GPS to verify Pickup PIN.';
      setPickupPinError(msg);
      showToast(msg, 'error');
      return;
    }

    const trimmedPin = pickupOtpInput.trim();
    if (!/^\d{4}$/.test(trimmedPin)) {
      const msg = 'Ask shipper for the 4-digit Pickup PIN.';
      setPickupPinError(msg);
      showToast(msg, 'error');
      return;
    }

    setVerifyingPickupPin(true);
    try {
      const opsRes = await zuggiOpsClient.verifyPickupPin(booking.id, trimmedPin);
      if (!opsRes.success) {
        const isNotFoundOnly =
          typeof opsRes.message === 'string' &&
          opsRes.message.toLowerCase().includes('booking record not found');
        if (!isNotFoundOnly) {
          const err = opsRes.message || 'Invalid Pickup PIN — Ask shipper for the 4-digit Pickup PIN.';
          setPickupPinError(err);
          showToast(err, 'error');
          return;
        }
      }

      const localRes = logisticsStore.verifyPickupPinAndStartTransit(
        booking.id,
        trimmedPin,
        undefined,
        opsRes.pickedUpAt
      );
      if (!localRes.success && !opsRes.success) {
        const err = localRes.message || 'Invalid Pickup PIN — Ask shipper for the 4-digit Pickup PIN.';
        setPickupPinError(err);
        showToast(err, 'error');
        return;
      }

      setPickupOtpInput('');
      setPickupPinError(null);
      void syncStatusToServer(booking, 'in_transit');
      await logisticsStore.forceLiveRefresh();
      showToast('Pickup PIN verified! Trip is now in transit.', 'success');
    } catch {
      const err = 'Could not verify Pickup PIN. Check connection and retry.';
      setPickupPinError(err);
      showToast(err, 'error');
    } finally {
      setVerifyingPickupPin(false);
    }
  };

  // Step 3 action: Reach Destination -> at_destination
  const handleReachDestination = () => {
    if (isGpsLocked) {
      showToast('Location Off — Turn ON GPS to continue.', 'error');
      return;
    }
    if (deliveryGeofenceBlocked) {
      showToast(
        `Move within 400m of destination to unlock (Currently ${formatKmLabel(deliveryDistanceMeters)} km away)`,
        'error'
      );
      return;
    }
    const res = logisticsStore.updateBookingMilestone(booking.id, 'at_destination');
    if (res.success) {
      void syncStatusToServer(booking, 'at_destination');
      showToast('Arrived at destination! Upload Proof of Delivery photo.', 'success');
    } else {
      showToast(res.message, 'error');
    }
  };

  // Step 4 action: Upload POD Photo
  const handlePodPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_POD_IMAGE_TYPES.has((file.type || '').toLowerCase())) {
      showToast('Only JPEG, PNG, and WebP photos are allowed.', 'error');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_POD_IMAGE_BYTES) {
      showToast('Image exceeds the 10 MB file size limit.', 'error');
      e.target.value = '';
      return;
    }
    setUploadingPod(true);
    try {
      const trackingCode = load
        ? resolveLoadTrackingCode(load)
        : `ZUG-LD-${String(booking.loadId || booking.id).replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase()}`;
      const result = await uploadToGoogleDrive(file, {
        folder: 'Trip_ePOD',
        fileName: `${trackingCode}_ePOD.jpg`
      });
      setPodPhotoDataUrl(result.url);
      showToast('POD photo uploaded! Now enter the 4-digit Drop PIN.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'POD upload failed. Please retry.', 'error');
    } finally {
      setUploadingPod(false);
      e.target.value = '';
    }
  };

  // Step 5 action: Drop PIN & Mark Delivered -> completed
  const handleCompleteDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingPod) return;
    setDeliveryPinError(null);

    if (isGpsLocked) {
      const err = 'Location Off — Turn ON GPS to complete delivery.';
      setDeliveryPinError(err);
      showToast(err, 'error');
      return;
    }
    if (deliveryGeofenceBlocked) {
      const err = `Move within 400m of destination to complete (Currently ${formatKmLabel(deliveryDistanceMeters)} km away)`;
      setDeliveryPinError(err);
      showToast(err, 'error');
      return;
    }
    if (!podPhotoDataUrl) {
      const err = 'Upload POD photo first.';
      setDeliveryPinError(err);
      showToast(err, 'error');
      return;
    }
    const trimmedOtp = deliveryOtpInput.trim();
    if (!/^\d{4}$/.test(trimmedOtp)) {
      const err = 'Ask receiver for the 4-digit Drop PIN.';
      setDeliveryPinError(err);
      showToast(err, 'error');
      return;
    }

    setSubmittingPod(true);
    try {
      const opsRes = await zuggiOpsClient.completePodAndPin(booking.id, trimmedOtp, podPhotoDataUrl);
      if (!opsRes.success) {
        const err = opsRes.message || 'Invalid Drop PIN — Ask receiver for the 4-digit Drop PIN.';
        setDeliveryPinError(err);
        showToast(err, 'error');
        return;
      }

      const res = logisticsStore.verifyDeliveryOtpAndComplete(booking.id, trimmedOtp, podPhotoDataUrl);
      if (!res.success && !opsRes.success) {
        const err = res.message || 'Invalid Drop PIN — Ask receiver for the 4-digit Drop PIN.';
        setDeliveryPinError(err);
        showToast(err, 'error');
        return;
      }

      void syncStatusToServer(booking, 'completed');
      void commissionClient
        .submitPod(booking.id, {
          podReference: `POD-${booking.id.slice(-8).toUpperCase()}`,
          podVerified: true,
          routeSummary: `${booking.pickup.city} → ${booking.delivery.city}`,
          transporterId: booking.transporterId,
          driverId: booking.driverId,
          customerId: booking.customerId,
          freightAmountInr: Number(booking.totalAgreedAmountInr || 0),
          loadId: booking.loadId
        })
        .catch(() => {});

      await logisticsStore.forceLiveRefresh();

      const commissionDue =
        opsRes.commissionDue ?? Math.round((Number(booking.totalAgreedAmountInr) || 0) * 0.05);
      showToast(
        `Delivery completed! Pending Zuggi commission: ₹${commissionDue.toLocaleString('en-IN')}.`,
        'success'
      );
      setTimeout(() => {
        onTripCompleted();
      }, 1200);
    } catch {
      const err = 'Network error verifying Drop PIN. Please retry.';
      setDeliveryPinError(err);
      showToast(err, 'error');
    } finally {
      setSubmittingPod(false);
    }
  };

  const pickupNavUrl = buildGoogleMapsNavUrl(
    booking.pickup.lat,
    booking.pickup.lng,
    booking.pickup.address,
    booking.pickup.city
  );
  const dropNavUrl = buildGoogleMapsNavUrl(
    booking.delivery.lat,
    booking.delivery.lng,
    booking.delivery.address,
    booking.delivery.city
  );
  const trackingCode = load.trackingCode || `#${booking.id.slice(-8).toUpperCase()}`;

  return (
    <div className="min-h-screen bg-[#F4F6F9]">
      <div className="space-y-4 max-w-xl mx-auto pb-24">
        {/* Mandatory GPS Lock Guard Modal (Only if GPS permission/signal lost mid-trip) */}
        {isGpsLocked && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="gps-lock-title"
            className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="w-full max-w-sm rounded-2xl bg-white text-[#0F172A] p-6 shadow-2xl space-y-4 text-center">
              <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h2 id="gps-lock-title" className="text-lg font-extrabold text-[#0F172A]">
                  Turn On Device GPS
                </h2>
                <p className="text-xs text-[#64748B] leading-relaxed">{gpsLockReason}</p>
              </div>
              <button
                type="button"
                onClick={handleRetryMandatoryGps}
                disabled={retryingGps}
                className="w-full h-14 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <LocateFixed className={`w-5 h-5 ${retryingGps ? 'animate-spin' : ''}`} />
                <span>{retryingGps ? 'Checking GPS...' : 'Retry GPS Signal'}</span>
              </button>
            </div>
          </div>
        )}

        {renderHeaderSwitcher()}

        {/* Hidden POD Camera / File Input */}
        <input
          ref={podFileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePodPhotoSelected}
          className="hidden"
        />

        {isCompleted ? (
          <div className="p-6 sm:p-8 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-extrabold text-[#0F172A]">Trip Completed</h2>
              <p className="text-xs sm:text-sm text-[#64748B]">
                POD uploaded and Drop PIN verified for {booking.pickup.city} → {booking.delivery.city}.
              </p>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="w-full h-14 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] text-white font-bold text-sm cursor-pointer transition"
            >
              Back to Dashboard
            </button>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] p-5 space-y-5">
            {/* Sleek Thin Top Progress Indicator */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-[#0F172A] tabular-nums">
                  Step {currentStep} of 5 · {STEP_LABELS[currentStep]}
                </span>
                <span className="font-mono font-bold text-[#F97316] tabular-nums shrink-0">
                  {trackingCode}
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#F97316] transition-all duration-300"
                  style={{ width: `${(currentStep / 5) * 100}%` }}
                />
              </div>
            </div>

            {/* Compact Route Context */}
            <div className="pt-1 border-t border-slate-100">
              <h2 className="text-base sm:text-lg font-extrabold text-[#0F172A] tracking-tight">
                {booking.pickup.city} <span className="text-[#F97316]">→</span> {booking.delivery.city}
              </h2>
            </div>

            {/* STEP 1: REACH PICKUP */}
            {currentStep === 1 && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 space-y-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                    Pickup Location
                  </span>
                  <p className="text-sm font-bold text-[#0F172A] leading-snug">
                    {booking.pickup.address}, {booking.pickup.city}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={pickupNavUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-100 transition"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#F97316]" />
                      <span>Open Maps</span>
                      <ExternalLink className="w-3 h-3 text-[#64748B]" />
                    </a>
                    {booking.pickup.contactPhone && (
                      <a
                        href={`tel:${booking.pickup.contactPhone.replace(/\s+/g, '')}`}
                        className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-100 transition"
                      >
                        <Phone className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Call Shipper</span>
                      </a>
                    )}
                  </div>
                </div>

                {pickupGeofenceBlocked && (
                  <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Move within 400m of pickup location to unlock (Currently {formatKmLabel(pickupDistanceMeters)} km away)
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleReachPickup}
                  disabled={pickupGeofenceBlocked || isGpsLocked}
                  className="w-full h-14 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold text-base flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shadow-orange-500/20"
                >
                  <MapPin className="w-5 h-5" />
                  <span>Reach Pickup</span>
                </button>
              </div>
            )}

            {/* STEP 2: PICKUP PIN */}
            {currentStep === 2 && (
              <form onSubmit={handleVerifyPickupPin} className="space-y-4">
                <div className="space-y-2">
                  <label
                    htmlFor="driver-pickup-pin-input"
                    className="block text-sm font-bold text-[#0F172A]"
                  >
                    Ask shipper for 4-digit Pickup PIN
                  </label>
                  <div className="relative">
                    <KeyRound className="w-5 h-5 absolute left-4 top-4.5 text-[#F97316]" />
                    <input
                      id="driver-pickup-pin-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={4}
                      value={pickupOtpInput}
                      onChange={(e) => {
                        setPickupOtpInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                        if (pickupPinError) setPickupPinError(null);
                      }}
                      placeholder="••••"
                      className="w-full h-14 pl-12 pr-4 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-center text-2xl font-mono font-extrabold tracking-[0.45em] text-[#0F172A] transition"
                    />
                  </div>
                </div>

                {pickupPinError && (
                  <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>{pickupPinError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isGpsLocked || verifyingPickupPin || pickupOtpInput.trim().length < 4}
                  className="w-full h-14 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold text-base flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shadow-orange-500/20"
                >
                  <Truck className="w-5 h-5" />
                  <span>{verifyingPickupPin ? 'Verifying...' : 'Verify Pickup PIN'}</span>
                </button>
              </form>
            )}

            {/* STEP 3: REACH DESTINATION */}
            {currentStep === 3 && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 space-y-2.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                    Drop Location
                  </span>
                  <p className="text-sm font-bold text-[#0F172A] leading-snug">
                    {booking.delivery.address}, {booking.delivery.city}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={dropNavUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-100 transition"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#F97316]" />
                      <span>Open Maps</span>
                      <ExternalLink className="w-3 h-3 text-[#64748B]" />
                    </a>
                    {booking.delivery.contactPhone && (
                      <a
                        href={`tel:${booking.delivery.contactPhone.replace(/\s+/g, '')}`}
                        className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-slate-100 transition"
                      >
                        <Phone className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Call Receiver</span>
                      </a>
                    )}
                  </div>
                </div>

                {deliveryGeofenceBlocked && (
                  <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Move within 400m of destination to unlock (Currently {formatKmLabel(deliveryDistanceMeters)} km away)
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleReachDestination}
                  disabled={deliveryGeofenceBlocked || isGpsLocked}
                  className="w-full h-14 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold text-base flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shadow-orange-500/20"
                >
                  <MapPin className="w-5 h-5" />
                  <span>Reach Destination</span>
                </button>
              </div>
            )}

            {/* STEP 4: UPLOAD POD PHOTO */}
            {currentStep === 4 && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-slate-50 space-y-1.5">
                  <span className="text-sm font-bold text-[#0F172A] block">
                    Upload Proof of Delivery (POD) Photo
                  </span>
                  <p className="text-xs text-[#64748B]">
                    Take a clear photo of the signed bilty / challan or delivered cargo.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={uploadingPod || isGpsLocked}
                  onClick={() => podFileInputRef.current?.click()}
                  className="w-full h-14 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold text-base flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shadow-orange-500/20"
                >
                  {uploadingPod ? (
                    <>
                      <RefreshCw className="w-5 h-5 animate-spin" />
                      <span>Uploading POD Photo...</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-5 h-5" />
                      <span>Upload POD Photo</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {/* STEP 5: DROP PIN & COMPLETE DELIVERY */}
            {currentStep === 5 && (
              <form onSubmit={handleCompleteDelivery} className="space-y-4">
                {podPhotoDataUrl && (
                  <div className="p-3 rounded-2xl bg-emerald-50 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <img
                        src={podPhotoDataUrl}
                        alt="Uploaded POD"
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-xl object-cover bg-white shrink-0"
                      />
                      <span className="text-xs font-bold text-emerald-800 truncate">
                        POD Photo Uploaded
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={uploadingPod}
                      onClick={() => podFileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-xl bg-white text-[#0F172A] text-xs font-bold cursor-pointer shrink-0 hover:bg-slate-100 transition"
                    >
                      {uploadingPod ? 'Uploading...' : 'Retake'}
                    </button>
                  </div>
                )}

                <div className="space-y-2">
                  <label
                    htmlFor="driver-drop-pin-input"
                    className="block text-sm font-bold text-[#0F172A]"
                  >
                    Ask receiver for 4-digit Drop PIN
                  </label>
                  <div className="relative">
                    <KeyRound className="w-5 h-5 absolute left-4 top-4.5 text-[#F97316]" />
                    <input
                      id="driver-drop-pin-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={4}
                      value={deliveryOtpInput}
                      onChange={(e) => {
                        setDeliveryOtpInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                        if (deliveryPinError) setDeliveryPinError(null);
                      }}
                      placeholder="••••"
                      className="w-full h-14 pl-12 pr-4 rounded-2xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-center text-2xl font-mono font-extrabold tracking-[0.45em] text-[#0F172A] transition"
                    />
                  </div>
                </div>

                {deliveryGeofenceBlocked && (
                  <div className="p-3 rounded-xl bg-amber-50 text-amber-800 text-xs font-semibold flex items-center gap-2">
                    <Lock className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      Move within 400m of destination to complete (Currently {formatKmLabel(deliveryDistanceMeters)} km away)
                    </span>
                  </div>
                )}

                {deliveryPinError && (
                  <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                    <span>{deliveryPinError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    deliveryGeofenceBlocked ||
                    isGpsLocked ||
                    submittingPod ||
                    !podPhotoDataUrl ||
                    deliveryOtpInput.trim().length < 4
                  }
                  className="w-full h-14 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white font-bold text-base flex items-center justify-center gap-2 transition-all cursor-pointer shadow-sm shadow-orange-500/20"
                >
                  <CheckCircle2 className="w-5 h-5" />
                  <span>{submittingPod ? 'Completing...' : 'Mark Delivered'}</span>
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
