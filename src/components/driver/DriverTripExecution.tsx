import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ArrowLeft,
  MapPin,
  Truck,
  Phone,
  CheckCircle2,
  Navigation,
  Radio,
  KeyRound,
  Camera,
  LocateFixed,
  Lock,
  AlertCircle,
  AlertTriangle,
  Clock,
  ExternalLink,
  Search,
  RefreshCw,
  Image as ImageIcon,
  Bell,
  BellOff,
  Send,
  History,
  X
} from 'lucide-react';
import {
  Booking,
  BookingLiveEta,
  GeofenceEvent,
  GeofenceZoneConfig,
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
  BrowserNotificationPermissionState,
  check500mGeofenceEntry,
  formatMetersOrKm,
  getBrowserNotificationPermission,
  offsetCoordinateByMeters,
  requestBrowserNotificationPermission,
  triggerGeofenceBrowserNotification
} from '../../utils/geofence';
import { LiveTrackingMap } from '../maps/LiveTrackingMap';
import { GeofenceMonitorPanel } from '../tracking/GeofenceMonitorPanel';
import { showToast } from '../shared/Toast';
import { TripOtpPanel } from '../trust/TripOtpPanel';
import { commissionClient } from '../../services/commissionClient';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { uploadToGoogleDrive } from '../../services/driveUpload';
import { resolveLoadTrackingCode } from '../../utils/whatsappLoadHelper';
import { formatIstDateTime } from '../../utils/dateTime';
import { isBookingAssignedToPartner } from '../../utils/partnerAssignment';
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
const MAX_POD_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB pre-compression limit

function buildGoogleMapsNavUrl(lat?: number, lng?: number, address?: string, city?: string): string {
  if (typeof lat === 'number' && typeof lng === 'number' && !Number.isNaN(lat) && !Number.isNaN(lng)) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
  }
  const q = encodeURIComponent([address, city].filter(Boolean).join(', '));
  return `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`;
}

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
  const [loadingProofDataUrl, setLoadingProofDataUrl] = useState<string | null>(null);
  const [podPhotoDataUrl, setPodPhotoDataUrl] = useState<string | null>(null);
  const [uploadingPhotoType, setUploadingPhotoType] = useState<'loading' | 'pod' | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const [simStep, setSimStep] = useState(5);
  const [autoGpsEnabled, setAutoGpsEnabled] = useState<boolean>(true);
  const [lastGpsPingTime, setLastGpsPingTime] = useState<string | null>(null);
  const [gpsLockReason, setGpsLockReason] = useState<string | null>(null);
  const [retryingGps, setRetryingGps] = useState<boolean>(false);
  const [tripSectionTab, setTripSectionTab] = useState<'active' | 'history'>('active');
  const [pastTrips, setPastTrips] = useState<Booking[]>([]);
  const [previewPodUrl, setPreviewPodUrl] = useState<string | null>(null);
  const [submittingPod, setSubmittingPod] = useState<boolean>(false);
  const [sendingReceiverOtp, setSendingReceiverOtp] = useState<boolean>(false);
  const [geofenceConfig, setGeofenceConfig] = useState<GeofenceZoneConfig>(() =>
    logisticsStore.getGeofenceConfig(bookingId || 'none')
  );
  const [geofenceState, setGeofenceState] = useState<GeofenceZoneState>(() =>
    logisticsStore.getGeofenceState(bookingId || 'none')
  );
  const [geofenceEvents, setGeofenceEvents] = useState<GeofenceEvent[]>(() =>
    logisticsStore.getGeofenceEvents(bookingId || 'none')
  );
  const [liveEta, setLiveEta] = useState<BookingLiveEta | null>(() => {
    const initialBooking = bookingId ? logisticsStore.getBookingById(bookingId) : undefined;
    return initialBooking?.liveEta || null;
  });
  const [isCalculatingEta, setIsCalculatingEta] = useState<boolean>(false);
  const [notificationPermission, setNotificationPermission] =
    useState<BrowserNotificationPermissionState>(() => getBrowserNotificationPermission());
  const [proximity500m, setProximity500m] = useState<{
    distanceToPickupMeters?: number;
    distanceToDeliveryMeters?: number;
    insidePickup: boolean;
    insideDelivery: boolean;
    lastAlert?: {
      zoneType: 'pickup' | 'delivery';
      title: string;
      body: string;
      timestamp: string;
      deliveredViaBrowser: boolean;
    };
  }>({
    insidePickup: false,
    insideDelivery: false
  });

  const loadingFileInputRef = useRef<HTMLInputElement | null>(null);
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
              st === 'delivered' ||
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

      // Immediately revoke active trip execution if shipment was CANCELLED
      if (b && isLoadOrBookingCancelled(linkedLoad, b)) {
        setAutoGpsEnabled(false);
        setBooking(undefined);
        setLoad(undefined);
        if (reassignedExitHandledRef.current !== `cancel:${bookingId}`) {
          reassignedExitHandledRef.current = `cancel:${bookingId}`;
          showToast('This shipment was cancelled. Trip removed from Active Execution.', 'info');
          onBack();
        }
        return;
      }

      // Immediately revoke active trip view if Admin reassigned this load to a different partner
      if (
        b &&
        currUser &&
        currUser.role !== 'admin' &&
        !isBookingAssignedToPartner(b, linkedLoad, currUser)
      ) {
        setAutoGpsEnabled(false);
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
        if (b.podDocumentUrl) setPodPhotoDataUrl(b.podDocumentUrl);
        if (b.loadingProofUrl) setLoadingProofDataUrl(b.loadingProofUrl);
        if (b.liveEta) setLiveEta(b.liveEta);
      }
      setGeofenceConfig(logisticsStore.getGeofenceConfig(bookingId));
      setGeofenceState(logisticsStore.getGeofenceState(bookingId));
      setGeofenceEvents(logisticsStore.getGeofenceEvents(bookingId));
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

  // Keep booking synced from live store
  const GEOFENCE_LOCK_METERS = 400;

  // Reset 500m geofence entry flags whenever the active booking changes
  useEffect(() => {
    wasInside500mRef.current = { pickup: false, delivery: false };
    lastEvaluated500mPingKeyRef.current = null;
    setProximity500m({ insidePickup: false, insideDelivery: false });
    setNotificationPermission(getBrowserNotificationPermission());
  }, [bookingId]);

  const handleEnableBrowserNotifications = useCallback(async () => {
    const perm = await requestBrowserNotificationPermission();
    setNotificationPermission(perm);
    if (perm === 'granted') {
      showToast('Browser geo-fence notifications enabled for 500m pickup & delivery zones.', 'success');
    } else if (perm === 'denied') {
      showToast('Browser notifications are blocked. Allow notifications in browser site settings.', 'error');
    } else {
      showToast('Browser Notification API is not supported on this device; in-app alerts remain active.', 'info');
    }
  }, []);

  // Core 500m geo-fencing monitor: detects entry into 500m radius of pickup or delivery coordinates
  // and dispatches a browser-based Notification (plus in-app banner fallback).
  const evaluate500mGeofence = useCallback(
    async (b: Booking, lat: number, lng: number, forceTriggerZone?: 'pickup' | 'delivery') => {
      if (b.status === 'completed' || b.status === 'cancelled') return;

      const wasInsidePickup = forceTriggerZone === 'pickup' ? false : wasInside500mRef.current.pickup;
      const wasInsideDelivery = forceTriggerZone === 'delivery' ? false : wasInside500mRef.current.delivery;

      const evaluation = check500mGeofenceEntry({
        lat,
        lng,
        pickup: { lat: b.pickup.lat, lng: b.pickup.lng },
        delivery: { lat: b.delivery.lat, lng: b.delivery.lng },
        wasInsidePickup,
        wasInsideDelivery,
        radiusMeters: GEOFENCE_ALERT_RADIUS_METERS
      });

      wasInside500mRef.current = {
        pickup: evaluation.insidePickup,
        delivery: evaluation.insideDelivery
      };

      setProximity500m((prev) => ({
        ...prev,
        distanceToPickupMeters: evaluation.distanceToPickupMeters,
        distanceToDeliveryMeters: evaluation.distanceToDeliveryMeters,
        insidePickup: evaluation.insidePickup,
        insideDelivery: evaluation.insideDelivery
      }));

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

        setNotificationPermission(getBrowserNotificationPermission());
        setProximity500m((prev) => ({
          ...prev,
          lastAlert: {
            zoneType,
            title: notifResult.title,
            body: notifResult.body,
            timestamp: notifResult.timestamp,
            deliveredViaBrowser: notifResult.deliveredViaBrowser
          }
        }));
        showToast(`${notifResult.title} (${formatMetersOrKm(distanceMeters)} away)`, 'success');
      }
    },
    []
  );

  // Ensure backend /trips record exists & obtain tracking token if missing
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
      ensureBackendTripToken(booking, load);
    }
  }, [booking?.id, booking?.trackingToken, load?.id, ensureBackendTripToken]);

  // Compute live traffic-aware ETA to destination via Google Maps Platform Routes API (Compute Route Matrix)
  // and sync immediately to both local logisticsStore and backend /trips/:id/live-eta for the shipper.
  const refreshLiveEta = useCallback(
    async (
      b: Booking,
      originLat: number,
      originLng: number,
      force = false
    ): Promise<BookingLiveEta | null> => {
      if (b.status === 'completed' || b.status === 'cancelled') return null;
      if (etaInFlightRef.current) return null;

      const nowMs = Date.now();
      const prevCoord = lastEtaCoordRef.current;
      const elapsedMs = nowMs - lastEtaCalcAtRef.current;
      const movedMeters = prevCoord
        ? computeHaversineMeters(prevCoord.lat, prevCoord.lng, originLat, originLng)
        : Infinity;

      // Throttle automatic refreshes to protect API quota unless driver moved >= 500m or >= 60s elapsed
      if (!force && elapsedMs < 60_000 && movedMeters < 500) {
        return null;
      }

      etaInFlightRef.current = true;
      setIsCalculatingEta(true);
      try {
        const computed = await calculateLiveDestinationEta({
          origin: { lat: originLat, lng: originLng },
          destination: { lat: b.delivery.lat, lng: b.delivery.lng },
          destinationCity: b.delivery.city
        });

        lastEtaCalcAtRef.current = Date.now();
        lastEtaCoordRef.current = { lat: originLat, lng: originLng };
        setLiveEta(computed);
        logisticsStore.updateBookingLiveEta(b.id, computed);

        // Relay live ETA to backend trip record so cross-device shipper views receive it in /live-tracking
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
        setIsCalculatingEta(false);
      }
    },
    []
  );

  // Auto-calculate initial live ETA when trip opens, and refresh whenever a new GPS ping arrives from map controls
  useEffect(() => {
    if (!booking || booking.status === 'completed' || booking.status === 'cancelled') return;

    const latestPing = logisticsStore.getLatestPing(booking.id);
    const originLat = latestPing?.lat ?? booking.pickup.lat;
    const originLng = latestPing?.lng ?? booking.pickup.lng;

    // Trigger immediate 500m proximity evaluation on initial trip ping if available
    if (latestPing) {
      const initKey = `${latestPing.timestamp}:${latestPing.lat.toFixed(6)},${latestPing.lng.toFixed(6)}`;
      if (lastEvaluated500mPingKeyRef.current !== initKey) {
        lastEvaluated500mPingKeyRef.current = initKey;
        void evaluate500mGeofence(booking, latestPing.lat, latestPing.lng);
      }
    }

    // Trigger immediate calculation if no fresh ETA exists yet
    const existingAgeMs = booking.liveEta
      ? Date.now() - new Date(booking.liveEta.calculatedAt).getTime()
      : Infinity;
    if (!booking.liveEta || existingAgeMs > 90_000) {
      void refreshLiveEta(booking, originLat, originLng, true);
    }

    const unsub = logisticsStore.subscribe(() => {
      const updatedBooking = logisticsStore.getBookingById(booking.id);
      if (!updatedBooking || updatedBooking.status === 'completed' || updatedBooking.status === 'cancelled') {
        return;
      }
      const ping = logisticsStore.getLatestPing(booking.id);
      if (ping) {
        const pingKey = `${ping.timestamp}:${ping.lat.toFixed(6)},${ping.lng.toFixed(6)}`;
        if (lastEvaluated500mPingKeyRef.current !== pingKey) {
          lastEvaluated500mPingKeyRef.current = pingKey;
          void evaluate500mGeofence(updatedBooking, ping.lat, ping.lng);
        }
        void refreshLiveEta(updatedBooking, ping.lat, ping.lng, false);
      }
    });

    return unsub;
  }, [booking?.id, booking?.status, refreshLiveEta, evaluate500mGeofence]);

  const handleManualRefreshEta = useCallback(async () => {
    if (!booking) return;
    const latestPing = logisticsStore.getLatestPing(booking.id);
    const originLat = latestPing?.lat ?? booking.pickup.lat;
    const originLng = latestPing?.lng ?? booking.pickup.lng;
    const updated = await refreshLiveEta(booking, originLat, originLng, true);
    if (updated) {
      showToast(
        `Live ETA updated: ${updated.formattedDuration} (${updated.distanceKm} km) — shared with shipper.`,
        'success'
      );
    }
  }, [booking, refreshLiveEta]);

  const transmitGpsPoint = useCallback(
    async (
      b: Booking,
      l: LoadItem,
      lat: number,
      lng: number,
      speed: number,
      heading: number,
      landmark: string,
      silent = false
    ) => {
      const now = new Date().toISOString();
      const localEvents = logisticsStore.recordLocationPing({
        bookingId: b.id,
        lat,
        lng,
        speedKmh: speed,
        heading,
        timestamp: now,
        batteryLevel: 88,
        isGpsReliable: true,
        nearLandmark: landmark
      });
      localEvents.forEach((evt) => showToast(evt.message, 'info'));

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

      // Sync live driverLocation directly onto zuggi_loads for public /track and Shipper Dashboard maps
      void zuggiOpsClient
        .syncLoadDriverLocation(l.id, {
          lat,
          lng,
          heading,
          speedKmh: speed,
          status: b.status
        })
        .catch(() => {});

      setLastGpsPingTime(
        new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      );

      // Evaluate 500m pickup/delivery geo-fence & trigger browser notification on zone entry
      const pingKey = `${now}:${lat.toFixed(6)},${lng.toFixed(6)}`;
      lastEvaluated500mPingKeyRef.current = pingKey;
      void evaluate500mGeofence(b, lat, lng);

      // Recalculate traffic-aware ETA to destination from the new GPS ping (throttled for quota efficiency)
      void refreshLiveEta(b, lat, lng, !silent);

      if (!silent) {
        const msg =
          localEvents.length > 0
            ? localEvents[0].message
            : `Live GPS ping transmitted (${lat.toFixed(4)}, ${lng.toFixed(4)}) @ ${speed} km/h`;
        setStatusFeedback({ text: msg });
        showToast(msg, 'success');
      }
    },
    [ensureBackendTripToken, refreshLiveEta, evaluate500mGeofence]
  );

  // One-tap verification helper: positions vehicle 180m inside Pickup or Delivery 500m radius
  // and invokes the real browser notification + GPS pipeline.
  const handleSimulate500mZoneEntry = useCallback(
    async (zoneType: 'pickup' | 'delivery') => {
      if (!booking || !load) return;
      if (getBrowserNotificationPermission() === 'default') {
        const perm = await requestBrowserNotificationPermission();
        setNotificationPermission(perm);
      }
      const target = zoneType === 'pickup' ? booking.pickup : booking.delivery;
      const insideCoord = offsetCoordinateByMeters(target.lat, target.lng, 140, 110); // ~178m from center
      wasInside500mRef.current = {
        ...wasInside500mRef.current,
        [zoneType]: false
      };
      await transmitGpsPoint(
        booking,
        load,
        insideCoord.lat,
        insideCoord.lng,
        18,
        90,
        `${target.city} ${zoneType === 'pickup' ? 'Pickup' : 'Delivery'} Gate (500m Geo-Fence)`,
        true
      );
    },
    [booking, load, transmitGpsPoint]
  );

  const isMandatoryGpsStage = Boolean(
    booking &&
      (booking.status === 'at_pickup' ||
        booking.status === 'loading' ||
        booking.status === 'in_transit' ||
        booking.status === 'at_destination')
  );
  const isGpsLocked = Boolean(isMandatoryGpsStage && gpsLockReason);

  // Automatic real-time GPS sharing via watchPosition + 15-second getCurrentPosition sync
  // Enforces mandatory live GPS lock whenever active trip is in REACHED_PICKUP / IN_TRANSIT
  useEffect(() => {
    if (!booking || !load) {
      setGpsLockReason(null);
      return;
    }
    if (booking.status === 'completed' || booking.status === 'cancelled') {
      setAutoGpsEnabled(false);
      setGpsLockReason(null);
      return;
    }

    if (isMandatoryGpsStage && !autoGpsEnabled) {
      setAutoGpsEnabled(true);
    }
    if (!autoGpsEnabled && !isMandatoryGpsStage) return;

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (isMandatoryGpsStage) {
        setGpsLockReason('GPS hardware or browser Geolocation is unavailable on this device. Enable Location Services to continue trip.');
      }
      return;
    }

    const handlePosition = (pos: GeolocationPosition, label: string, minIntervalMs = 0) => {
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
      void transmitGpsPoint(
        booking,
        load,
        pos.coords.latitude,
        pos.coords.longitude,
        speedKmh,
        heading,
        label,
        true
      );
    };

    const handleGeoError = (err: GeolocationPositionError) => {
      if (err.code === err.PERMISSION_DENIED) {
        if (isMandatoryGpsStage) {
          setGpsLockReason(
            'Location permission is denied. Enable GPS Location permission in phone/app settings to resume your trip.'
          );
        } else {
          showToast('Location permission denied. Allow GPS in phone settings for live trip tracking.', 'error');
          setAutoGpsEnabled(false);
        }
      } else if (err.code === err.POSITION_UNAVAILABLE && isMandatoryGpsStage) {
        setGpsLockReason(
          'Device GPS signal is turned off or unavailable. Switch ON Location / High-Accuracy GPS to continue.'
        );
      }
    };

    // Watch live browser permission revocations mid-trip
    let permStatusObj: PermissionStatus | null = null;
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          permStatusObj = status;
          if (status.state === 'denied' && isMandatoryGpsStage) {
            setGpsLockReason(
              'Location access is blocked. Turn on GPS permissions in Android/browser settings to unlock trip actions.'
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

    // Primary continuous stream via watchPosition (throttled to ~12s between server writes)
    let watchId: number | null = null;
    try {
      watchId = navigator.geolocation.watchPosition(
        (pos) => handlePosition(pos, 'Partner Live GPS Stream', 12_000),
        handleGeoError,
        { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 }
      );
    } catch {
      watchId = null;
    }

    // Immediate fix + mandatory 15-second getCurrentPosition sync interval to zuggi_loads
    const pushFallbackFix = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => handlePosition(pos, 'Phone Live GPS (15s)', 0),
        handleGeoError,
        { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 }
      );
    };

    pushFallbackFix();
    const intervalId = window.setInterval(pushFallbackFix, 15_000);

    return () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
      }
      window.clearInterval(intervalId);
      if (permStatusObj) {
        permStatusObj.onchange = null;
      }
    };
  }, [autoGpsEnabled, booking, load, isMandatoryGpsStage, transmitGpsPoint]);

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
        setAutoGpsEnabled(true);
        const speedKmh =
          pos.coords.speed != null && pos.coords.speed >= 0
            ? Math.round(pos.coords.speed * 3.6)
            : 0;
        const heading =
          pos.coords.heading != null && !Number.isNaN(pos.coords.heading)
            ? Math.round(pos.coords.heading)
            : 0;
        void transmitGpsPoint(
          booking,
          load,
          pos.coords.latitude,
          pos.coords.longitude,
          speedKmh,
          heading,
          'GPS Resumed by Partner',
          false
        );
      },
      (err) => {
        setRetryingGps(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsLockReason(
            'GPS permission is still blocked. Open your phone Settings → Apps → Zuggi Partner → Permissions → Allow Location.'
          );
        } else {
          setGpsLockReason(
            'Could not lock GPS signal yet. Ensure Location / GPS is switched ON in your Android quick settings and tap Retry.'
          );
        }
        showToast('Turn ON Location / GPS to continue your active trip.', 'error');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 }
    );
  }, [booking, load, retryingGps, transmitGpsPoint]);

  const renderTripSectionSwitcher = () => (
    <div className="flex items-center justify-between gap-2 pb-1">
      <h1 className="text-lg sm:text-xl font-extrabold text-[#0B1120] tracking-tight">My Trips</h1>
      <div className="flex items-center bg-white p-1 rounded-xl border border-slate-200 text-xs font-bold shadow-2xs">
        <button
          type="button"
          onClick={() => setTripSectionTab('active')}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-lg transition cursor-pointer inline-flex items-center gap-1.5 ${
            tripSectionTab === 'active'
              ? 'bg-[#0B1120] text-white shadow-xs'
              : 'text-slate-600 hover:text-[#0B1120]'
          }`}
        >
          <Navigation className="w-3.5 h-3.5" />
          <span>Active Trip</span>
        </button>
        <button
          type="button"
          onClick={() => setTripSectionTab('history')}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-lg transition cursor-pointer inline-flex items-center gap-1.5 ${
            tripSectionTab === 'history'
              ? 'bg-[#0B1120] text-white shadow-xs'
              : 'text-slate-600 hover:text-[#0B1120]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          <span>Trip History ({pastTrips.length})</span>
        </button>
      </div>
    </div>
  );

  const renderPastTripsHistory = () => (
    <div className="space-y-3">
      {pastTrips.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white border border-slate-200 text-center space-y-2">
          <History className="w-9 h-9 text-slate-400 mx-auto" />
          <h3 className="text-base font-bold text-[#0B1120]">No Completed Trips Yet</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Completed deliveries with signed e-POD and commission settlement status will be archived right here.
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
                className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-rose-200 shadow-xs space-y-2.5 opacity-95"
              >
                <div className="flex flex-wrap items-start justify-between gap-2 pb-2 border-b border-rose-100">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono tabular-nums text-xs font-extrabold text-slate-600">
                        {trackingLabel}
                      </span>
                      <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 border border-rose-300">
                        Cancelled
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-slate-800">
                      {trip.pickup.city} <span className="text-slate-400">→</span> {trip.delivery.city}
                    </h3>
                    <p className="text-xs text-rose-800 font-medium">
                      Reason: {cancelMeta.cancellationReason}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-[10px] font-bold uppercase text-rose-500 block">Status</span>
                    <span className="text-xs font-extrabold text-rose-700">
                      Read-Only Log
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {cancelMeta.cancelledAt
                      ? `Cancelled ${formatIstDateTime(cancelMeta.cancelledAt)}`
                      : `Logged ${formatIstDateTime(trip.createdAt)}`}
                  </span>
                  <span className="font-semibold text-rose-700">
                    Customer contact disabled
                  </span>
                </div>
              </article>
            );
          }

          const commissionDue =
            Number(trip.driverCommissionDueInr ?? trip.partnerCommissionAmount ?? trip.platformCommissionInr) ||
            Math.round((Number(trip.totalAgreedAmountInr) || 0) * 0.05);
          const commStatus = trip.driverCommissionStatus || (trip.paymentStatus === 'completed' ? 'paid' : 'settled');

          return (
            <article
              key={trip.id}
              className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 pb-2.5 border-b border-slate-100">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono tabular-nums text-xs font-extrabold text-[#F97316]">
                      {trackingLabel}
                    </span>
                    <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Completed
                    </span>
                  </div>
                  <h3 className="text-base font-extrabold text-[#0B1120]">
                    {trip.pickup.city} <span className="text-[#F97316]">→</span> {trip.delivery.city}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Shipper: <strong className="text-slate-700">{trip.pickup.contactName || 'Commercial Shipper'}</strong> ·{' '}
                    {formatIstDateTime(trip.completedAt || trip.createdAt)}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Freight Amount</span>
                  <span className="font-mono tabular-nums text-lg font-extrabold text-emerald-700">
                    ₹{(Number(trip.totalAgreedAmountInr) || 0).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold font-mono tabular-nums">
                    Commission: ₹{commissionDue.toLocaleString('en-IN')} ({String(commStatus).replace(/_/g, ' ')})
                  </span>
                </div>

                {trip.podDocumentUrl ? (
                  <button
                    type="button"
                    onClick={() => setPreviewPodUrl(trip.podDocumentUrl || null)}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#F97316]" />
                    <span>View e-POD</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400 font-medium">e-POD verified</span>
                )}
              </div>
            </article>
          );
        })
      )}

      {previewPodUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewPodUrl(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-lg w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#0B1120] text-white flex items-center justify-between">
              <span className="text-sm font-bold">Signed Proof of Delivery (e-POD)</span>
              <button
                type="button"
                onClick={() => setPreviewPodUrl(null)}
                className="p-1 text-slate-300 hover:text-white cursor-pointer"
                aria-label="Close e-POD preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 bg-slate-100">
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

  // If partner selected Trip History tab, render Past Trips directly
  if (tripSectionTab === 'history') {
    return (
      <div className="space-y-4 max-w-4xl mx-auto pb-24">
        {renderTripSectionSwitcher()}
        {renderPastTripsHistory()}
      </div>
    );
  }

  // Empty state when no active trip is assigned yet
  if (!booking || !load) {
    return (
      <div className="space-y-4 max-w-4xl mx-auto pb-24">
        {renderTripSectionSwitcher()}
        <div className="max-w-lg mx-auto my-4 p-7 bg-white rounded-3xl border border-slate-200 shadow-sm text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-orange-50 border border-orange-200 flex items-center justify-center mx-auto text-[#F97316]">
            <Navigation className="w-8 h-8" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-xl font-extrabold text-[#0B1120]">No Active Trip Running</h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Accept a load from the Live Load Board or get awarded a bid to launch live Google Maps navigation, GPS tracking, and e-POD verification here.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2">
            {onFindLoads && (
              <button
                type="button"
                onClick={onFindLoads}
                className="w-full sm:w-auto h-12 px-5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer shadow-md shadow-orange-500/20"
              >
                <Search className="w-4 h-4" />
                <span>Browse Load Board</span>
              </button>
            )}
            {pastTrips.length > 0 && (
              <button
                type="button"
                onClick={() => setTripSectionTab('history')}
                className="w-full sm:w-auto h-12 px-5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1120] text-sm font-bold flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <History className="w-4 h-4" />
                <span>View Past Trips ({pastTrips.length})</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Handle capturing a real Loading Proof or Signed POD photo from phone camera / gallery
  const handlePhotoSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: 'loading' | 'pod'
  ) => {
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
    setUploadingPhotoType(type);
    try {
      const trackingCode = load
        ? resolveLoadTrackingCode(load)
        : `ZUG-LD-${String(booking.loadId || booking.id).replace(/[^A-Z0-9]/gi, '').slice(-4).toUpperCase()}`;
      const fileName = type === 'pod' ? `${trackingCode}_ePOD.jpg` : `${trackingCode}_Loading.jpg`;
      const result = await uploadToGoogleDrive(file, {
        folder: 'Trip_ePOD',
        fileName
      });
      if (type === 'loading') {
        setLoadingProofDataUrl(result.url);
        showToast(
          result.uploadedToDrive
            ? 'Loading photo uploaded to Google Drive!'
            : 'Loading photo compressed & attached!',
          'success'
        );
      } else {
        setPodPhotoDataUrl(result.url);
        showToast(
          result.uploadedToDrive
            ? 'Signed e-POD uploaded to Google Drive!'
            : 'Signed e-POD compressed & attached!',
          'success'
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not process selected photo.', 'error');
    } finally {
      setUploadingPhotoType(null);
      e.target.value = '';
    }
  };

  // Manual single GPS ping (uses real phone GPS first, falls back to route interpolation if indoors/desktop)
  const handleBroadcastGps = async () => {
    const progress = Math.min(0.95, 0.25 + (simStep % 6) * 0.14);
    setSimStep((s) => s + 1);
    const interpLat = booking.pickup.lat + (booking.delivery.lat - booking.pickup.lat) * progress;
    const interpLng = booking.pickup.lng + (booking.delivery.lng - booking.pickup.lng) * progress;

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          void transmitGpsPoint(
            booking,
            load,
            pos.coords.latitude,
            pos.coords.longitude,
            Math.max(10, Math.round((pos.coords.speed || 10) * 3.6)),
            pos.coords.heading != null && !Number.isNaN(pos.coords.heading) ? Math.round(pos.coords.heading) : 240,
            'Device Live GPS'
          );
        },
        () => {
          void transmitGpsPoint(
            booking,
            load,
            interpLat,
            interpLng,
            48,
            240,
            `Highway Transit (${Math.round(progress * 100)}% to ${booking.delivery.city})`
          );
        },
        { enableHighAccuracy: true, timeout: 3500 }
      );
    } else {
      await transmitGpsPoint(
        booking,
        load,
        interpLat,
        interpLng,
        48,
        240,
        `Highway Transit (${Math.round(progress * 100)}% to ${booking.delivery.city})`
      );
    }
  };

  // Real-time 400m Geofencing distance calculation (Haversine)
  const latestPingForFence = logisticsStore.getLatestPing(booking.id);
  const currentLat = latestPingForFence?.lat ?? booking.latestLat;
  const currentLng = latestPingForFence?.lng ?? booking.latestLng;

  const pickupDistanceMeters =
    typeof currentLat === 'number' && typeof currentLng === 'number'
      ? Math.round(computeHaversineMeters(currentLat, currentLng, booking.pickup.lat, booking.pickup.lng))
      : proximity500m.distanceToPickupMeters ?? geofenceState.distanceToPickupMeters ?? null;

  const deliveryDistanceMeters =
    typeof currentLat === 'number' && typeof currentLng === 'number'
      ? Math.round(computeHaversineMeters(currentLat, currentLng, booking.delivery.lat, booking.delivery.lng))
      : proximity500m.distanceToDeliveryMeters ?? geofenceState.distanceToDeliveryMeters ?? null;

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

  // Handle advancing through the driver workflow
  const handleAdvanceMilestone = (nextStatus: Booking['status']) => {
    if (nextStatus === 'in_transit') {
      const msg = 'Invalid Pickup PIN — Ask shipper for the 4-digit Pickup PIN';
      setPickupPinError(msg);
      setStatusFeedback({ text: msg, error: true });
      showToast(msg, 'error');
      return;
    }
    if (isGpsLocked) {
      const msg = 'Location Off — Turn ON GPS to continue trip progression.';
      setStatusFeedback({ text: msg, error: true });
      showToast(msg, 'error');
      return;
    }
    if (nextStatus === 'at_pickup' && pickupGeofenceBlocked) {
      const msg = `Move within 400m of location to unlock (Currently ${formatKmLabel(pickupDistanceMeters)} km away)`;
      setStatusFeedback({ text: msg, error: true });
      showToast(msg, 'error');
      return;
    }
    if (nextStatus === 'at_destination' && deliveryGeofenceBlocked) {
      const msg = `Move within 400m of location to unlock (Currently ${formatKmLabel(deliveryDistanceMeters)} km away)`;
      setStatusFeedback({ text: msg, error: true });
      showToast(msg, 'error');
      return;
    }

    const res = logisticsStore.updateBookingMilestone(booking.id, nextStatus, {
      loadingProofUrl: loadingProofDataUrl || undefined
    });

    if (res.success) {
      void syncStatusToServer(booking, nextStatus);
      const msg = `Milestone updated to: ${nextStatus.replace('_', ' ').toUpperCase()}`;
      setStatusFeedback({ text: msg });
      showToast(msg, 'success');
      if (
        nextStatus === 'en_route_pickup' ||
        nextStatus === 'at_pickup' ||
        nextStatus === 'loading' ||
        nextStatus === 'at_destination'
      ) {
        setAutoGpsEnabled(true);
      }
      setTimeout(() => setStatusFeedback(null), 4000);
    } else {
      setStatusFeedback({ text: res.message, error: true });
      showToast(res.message, 'error');
    }
  };

  // Mandatory 4-digit Pickup PIN gate before transitioning to IN_TRANSIT
  const handleVerifyPickupPinAndStartTransit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (verifyingPickupPin) return;
    setPickupPinError(null);

    if (isGpsLocked) {
      const msg = 'Location Off — Turn ON GPS to verify Pickup PIN and start transit.';
      setPickupPinError(msg);
      setStatusFeedback({ text: msg, error: true });
      showToast(msg, 'error');
      return;
    }

    const trimmedPin = pickupOtpInput.trim();
    if (!/^\d{4}$/.test(trimmedPin)) {
      const msg = 'Invalid Pickup PIN — Ask shipper for the 4-digit Pickup PIN';
      setPickupPinError(msg);
      setStatusFeedback({ text: msg, error: true });
      showToast(msg, 'error');
      return;
    }

    setVerifyingPickupPin(true);
    try {
      const opsRes = await zuggiOpsClient.verifyPickupPin(
        booking.id,
        trimmedPin,
        loadingProofDataUrl || undefined
      );

      if (!opsRes.success) {
        const isNotFoundOnly =
          typeof opsRes.message === 'string' &&
          opsRes.message.toLowerCase().includes('booking record not found');
        if (!isNotFoundOnly) {
          const err = opsRes.message || 'Invalid Pickup PIN — Ask shipper for the 4-digit Pickup PIN';
          setPickupPinError(err);
          setStatusFeedback({ text: err, error: true });
          showToast(err, 'error');
          return;
        }
      }

      const localRes = logisticsStore.verifyPickupPinAndStartTransit(
        booking.id,
        trimmedPin,
        loadingProofDataUrl || undefined,
        opsRes.pickedUpAt
      );

      if (!localRes.success && !opsRes.success) {
        const err = localRes.message || 'Invalid Pickup PIN — Ask shipper for the 4-digit Pickup PIN';
        setPickupPinError(err);
        setStatusFeedback({ text: err, error: true });
        showToast(err, 'error');
        return;
      }

      setPickupOtpInput('');
      setPickupPinError(null);
      setAutoGpsEnabled(true);
      void syncStatusToServer(booking, 'in_transit');
      await logisticsStore.forceLiveRefresh();

      const okMsg = 'Pickup PIN verified! Loading confirmed & trip is now IN TRANSIT.';
      setStatusFeedback({ text: okMsg });
      showToast(okMsg, 'success');
      setTimeout(() => setStatusFeedback(null), 4000);
    } catch {
      const err = 'Could not verify Pickup PIN right now. Please check connection and retry.';
      setPickupPinError(err);
      setStatusFeedback({ text: err, error: true });
      showToast(err, 'error');
    } finally {
      setVerifyingPickupPin(false);
    }
  };

  // Complete trip via 4-digit Receiver Delivery PIN + Signed POD photo (requires <= 400m geofence or Admin Override)
  const handleSendDeliveryOtpToReceiver = async () => {
    if (!booking || !load || sendingReceiverOtp) return;
    const receiverName = (load.receiverName || booking.delivery.contactName || 'Receiver').trim();
    const receiverPhone = (load.receiverPhone || booking.delivery.contactPhone || '').trim();
    setSendingReceiverOtp(true);
    try {
      const res = await zuggiOpsClient.resendDeliveryPin(load.id, {
        receiverName,
        receiverPhone: receiverPhone || undefined
      });
      if (!res.success) {
        const err = res.message || 'Could not dispatch Delivery OTP to receiver.';
        setStatusFeedback({ text: err, error: true });
        showToast(err, 'error');
        return;
      }
      const msg = receiverPhone
        ? `Delivery OTP sent to receiver ${receiverName} (${receiverPhone}). Ask receiver for the code at handover.`
        : `Delivery OTP dispatched to receiver ${receiverName}. Ask receiver for the code at handover.`;
      setStatusFeedback({ text: msg });
      showToast(msg, 'success');
    } catch {
      const err = 'Failed to send Delivery OTP to receiver. Please retry.';
      setStatusFeedback({ text: err, error: true });
      showToast(err, 'error');
    } finally {
      setSendingReceiverOtp(false);
    }
  };

  const handleVerifyOtpAndComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingPod) return;
    setDeliveryPinError(null);

    if (isGpsLocked) {
      const err = 'Location Off — Turn ON GPS to upload e-POD and mark delivery complete.';
      setDeliveryPinError(err);
      setStatusFeedback({ text: err, error: true });
      showToast(err, 'error');
      return;
    }

    if (deliveryGeofenceBlocked) {
      const err = `Move within 400m of location to unlock (Currently ${formatKmLabel(deliveryDistanceMeters)} km away)`;
      setDeliveryPinError(err);
      setStatusFeedback({ text: err, error: true });
      showToast(err, 'error');
      return;
    }

    if (!podPhotoDataUrl) {
      const err = 'Proof of Delivery (e-POD) photo is mandatory before marking delivery complete.';
      setDeliveryPinError(err);
      setStatusFeedback({ text: err, error: true });
      showToast(err, 'error');
      return;
    }

    const trimmedOtp = deliveryOtpInput.trim();
    if (!/^\d{4,6}$/.test(trimmedOtp)) {
      const err = 'Invalid Delivery PIN — Ask shipper/receiver for the 4-digit Delivery PIN';
      setDeliveryPinError(err);
      setStatusFeedback({ text: err, error: true });
      showToast(err, 'error');
      return;
    }

    setSubmittingPod(true);
    try {
      // Server-authoritative POD + Delivery PIN verification & partner commission lock
      const opsRes = await zuggiOpsClient.completePodAndPin(
        booking.id,
        trimmedOtp,
        podPhotoDataUrl
      );
      if (!opsRes.success) {
        const err = opsRes.message || 'Invalid Delivery PIN — Ask shipper/receiver for the 4-digit Delivery PIN';
        setDeliveryPinError(err);
        setStatusFeedback({ text: err, error: true });
        showToast(err, 'error');
        return;
      }

      const res = logisticsStore.verifyDeliveryOtpAndComplete(
        booking.id,
        deliveryOtpInput.trim(),
        podPhotoDataUrl
      );
      if (!res.success && !opsRes.success) {
        const err = res.message || 'Invalid Delivery PIN — Ask shipper/receiver for the 4-digit Delivery PIN';
        setDeliveryPinError(err);
        setStatusFeedback({ text: err, error: true });
        showToast(err, 'error');
        return;
      }

      setAutoGpsEnabled(false);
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

      const commissionDue = opsRes.commissionDue ?? Math.round((Number(booking.totalAgreedAmountInr) || 0) * 0.05);
      const msg =
        res.success
          ? `POD & Delivery PIN verified! Collect freight directly from shipper. Pending Zuggi commission: ₹${commissionDue.toLocaleString('en-IN')}.`
          : opsRes.message || 'Delivery verified & completed!';
      setStatusFeedback({ text: msg });
      showToast(msg, 'success');
      setTimeout(() => {
        onTripCompleted();
      }, 1500);
    } catch {
      const err = 'Could not verify POD & PIN due to a network error. Please retry.';
      setStatusFeedback({ text: err, error: true });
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

  const isHeadingToPickup =
    booking.status === 'assigned' ||
    booking.status === 'en_route_pickup' ||
    booking.status === 'at_pickup' ||
    booking.status === 'loading';
  const activeNavUrl = isHeadingToPickup ? pickupNavUrl : dropNavUrl;
  const activeNavTargetLabel = isHeadingToPickup
    ? `Pickup: ${booking.pickup.address}, ${booking.pickup.city}`
    : `Drop: ${booking.delivery.address}, ${booking.delivery.city}`;

  return (
    <div className="space-y-4 max-w-4xl mx-auto pb-24">
      {/* MANDATORY IN-TRANSIT GPS LOCK BLOCKING ALERT MODAL */}
      {isGpsLocked && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="gps-lock-title"
          className="fixed inset-0 z-[100] bg-rose-950/95 backdrop-blur-md flex items-center justify-center p-5"
        >
          <div className="w-full max-w-md rounded-3xl bg-white text-[#0B1120] p-6 shadow-2xl border-2 border-rose-500 space-y-5 text-center">
            <div className="w-16 h-16 rounded-2xl bg-rose-100 border border-rose-300 text-rose-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-9 h-9" />
            </div>
            <div className="space-y-2">
              <span className="inline-block px-3 py-1 rounded-full bg-rose-100 text-rose-800 text-[11px] font-extrabold uppercase tracking-wider">
                Mandatory In-Transit GPS Guard
              </span>
              <h2 id="gps-lock-title" className="text-xl font-extrabold text-rose-900">
                Location Off — Turn On GPS to Continue Trip
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {gpsLockReason}
              </p>
              <p className="text-xs text-slate-500">
                Live GPS tracking is strictly required while a Zuggi shipment is in transit so shippers receive live location updates and e-POD verification remains valid.
              </p>
            </div>

            <button
              type="button"
              onClick={handleRetryMandatoryGps}
              disabled={retryingGps}
              className="w-full h-14 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] disabled:opacity-60 text-white font-extrabold text-base flex items-center justify-center gap-2 transition cursor-pointer shadow-lg shadow-rose-600/25"
            >
              <LocateFixed className={`w-5 h-5 ${retryingGps ? 'animate-spin' : ''}`} />
              <span>{retryingGps ? 'Checking GPS Signal...' : 'Turn On GPS & Retry Signal'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Trip / Trip History Switcher */}
      {renderTripSectionSwitcher()}

      {/* Hidden native camera / gallery file inputs */}
      <input
        ref={loadingFileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => handlePhotoSelected(e, 'loading')}
        className="hidden"
      />
      <input
        ref={podFileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={(e) => handlePhotoSelected(e, 'pod')}
        className="hidden"
      />

      {/* Active Trip Control & Prominent Google Maps Navigation Card */}
      {booking.status !== 'completed' && booking.status !== 'cancelled' && (
        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200 shadow-xs space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono tabular-nums text-xs font-extrabold text-[#F97316]">
                  {load.trackingCode || `#${booking.id.slice(-8).toUpperCase()}`}
                </span>
                <span className="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-md bg-[#0B1120] text-white">
                  {booking.status.replace(/_/g, ' ')}
                </span>
              </div>
              <h2 className="text-lg font-extrabold text-[#0B1120] mt-1">
                {booking.pickup.city} <span className="text-[#F97316]">→</span> {booking.delivery.city}
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">{activeNavTargetLabel}</p>
            </div>

            {autoGpsEnabled && (
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200">
                <Radio className="w-3.5 h-3.5 text-[#10B981]" />
                <span>Live GPS On{lastGpsPingTime ? ` · ${lastGpsPingTime}` : ''}</span>
              </span>
            )}
          </div>

          <a
            href={activeNavUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full h-14 px-5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] text-white font-extrabold text-base flex items-center justify-center gap-2.5 shadow-lg shadow-orange-500/25 transition"
          >
            <Navigation className="w-5 h-5 shrink-0" />
            <span>Open Google Maps Navigation</span>
            <ExternalLink className="w-4 h-4 shrink-0 opacity-90" />
          </a>
        </div>
      )}

      {statusFeedback && (
        <div
          className={`p-4 rounded-2xl text-xs font-bold border ${
            statusFeedback.error
              ? 'bg-rose-50 text-rose-800 border-rose-200'
              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
          }`}
        >
          {statusFeedback.text}
        </div>
      )}

      {/* Active 500m Geo-Fence Entry Browser Alert Banner */}
      {proximity500m.lastAlert && (
        <div className="p-4 rounded-2xl bg-emerald-950 text-emerald-100 border border-emerald-700 shadow-lg flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 shrink-0 mt-0.5">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                  {proximity500m.lastAlert.title}
                </span>
                <span className="text-[10px] font-semibold text-emerald-400">
                  • {proximity500m.lastAlert.deliveredViaBrowser ? 'Browser Notification Sent' : 'In-App Geo-Fence Alert'}
                </span>
              </div>
              <p className="text-xs text-emerald-100/90 mt-0.5 leading-snug">
                {proximity500m.lastAlert.body}
              </p>
              <span className="block text-[10px] font-mono tabular-nums text-emerald-400/80 mt-1">
                Triggered at {formatIstDateTime(proximity500m.lastAlert.timestamp)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setProximity500m((prev) => ({ ...prev, lastAlert: undefined }))}
            className="min-h-[36px] px-3 rounded-xl bg-emerald-900 hover:bg-emerald-800 border border-emerald-700 text-[11px] font-bold text-emerald-100 transition cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Live Destination ETA Banner (Google Maps Routes API Route Matrix — Shared Live with Shipper) */}
      {booking.status !== 'completed' && booking.status !== 'cancelled' && (
        <div className="p-4 sm:p-5 rounded-3xl bg-[#171318] border border-gray-800 text-white shadow-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-[#E83E83]/15 border border-[#E83E83]/35 flex items-center justify-center text-[#FF85B7] shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-white">
                    Live Destination ETA
                  </span>
                  <span className="text-[11px] font-semibold text-emerald-400">
                    • Shared Live with Shipper
                  </span>
                </div>
                <p className="text-[11px] text-gray-400">
                  To {booking.delivery.city} ({booking.delivery.address})
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleManualRefreshEta}
              disabled={isCalculatingEta}
              className="min-h-[44px] px-3.5 rounded-xl bg-gray-900 hover:bg-gray-800 border border-gray-700 text-xs font-bold text-gray-100 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isCalculatingEta ? 'animate-spin text-[#E83E83]' : ''}`} />
              <span>{isCalculatingEta ? 'Updating ETA...' : 'Refresh Live ETA'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="p-3 rounded-2xl bg-[#060309] border border-gray-800">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Est. Arrival
              </span>
              <span className="mt-0.5 block text-base sm:text-lg font-black font-mono tabular-nums text-emerald-400">
                {liveEta ? liveEta.formattedArrivalTime : isCalculatingEta ? 'Calculating...' : '--'}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-[#060309] border border-gray-800">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Drive Time Left
              </span>
              <span className="mt-0.5 block text-base sm:text-lg font-black font-mono tabular-nums text-white">
                {liveEta ? liveEta.formattedDuration : isCalculatingEta ? '...' : '--'}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-[#060309] border border-gray-800">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Road Distance
              </span>
              <span className="mt-0.5 block text-base sm:text-lg font-black font-mono tabular-nums text-[#FF85B7]">
                {liveEta ? `${liveEta.distanceKm} km` : '--'}
              </span>
            </div>

            <div className="p-3 rounded-2xl bg-[#060309] border border-gray-800">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Live Traffic
              </span>
              <span
                className={`mt-0.5 block text-sm sm:text-base font-extrabold ${
                  liveEta?.trafficCondition === 'heavy'
                    ? 'text-rose-400'
                    : liveEta?.trafficCondition === 'moderate'
                    ? 'text-amber-300'
                    : 'text-emerald-400'
                }`}
              >
                {liveEta
                  ? liveEta.trafficCondition === 'heavy'
                    ? `Heavy (+${liveEta.trafficDelayMinutes}m)`
                    : liveEta.trafficCondition === 'moderate'
                    ? `Moderate (+${liveEta.trafficDelayMinutes}m)`
                    : 'Clear Highway'
                  : 'Checking...'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400 pt-1 border-t border-gray-800/80">
            <span>
              Source:{' '}
              <strong className="text-gray-200">
                {liveEta?.source === 'osrm_route'
                  ? 'OSRM Road Route Engine'
                  : 'GPS Corridor Estimate'}
              </strong>
            </span>
            <span className="font-mono tabular-nums">
              {liveEta?.calculatedAt
                ? `Updated ${formatIstDateTime(liveEta.calculatedAt)}`
                : 'Awaiting GPS fix'}
            </span>
          </div>
        </div>
      )}

      {/* Main Map Visualizer + Live Auto-GPS Controls */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-extrabold flex items-center gap-1.5 text-[#171318]">
            <Radio className={`w-4 h-4 ${autoGpsEnabled ? 'text-emerald-600' : 'text-[#E83E83]'}`} />
            <span>Live Navigation &amp; GPS Telemetry</span>
            {lastGpsPingTime && (
              <span className="text-[10px] font-mono text-[#77717A] font-normal">
                (Last sent {lastGpsPingTime})
              </span>
            )}
          </span>

          <div className="flex items-center gap-2">
            {booking.status !== 'completed' && booking.status !== 'cancelled' && (
              <button
                type="button"
                disabled={isMandatoryGpsStage}
                onClick={() => {
                  if (isMandatoryGpsStage) {
                    showToast('Live GPS cannot be disabled during active transit.', 'info');
                    return;
                  }
                  setAutoGpsEnabled((prev) => !prev);
                }}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 transition border ${
                  autoGpsEnabled
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                    : 'bg-white text-[#171318] border-gray-300 hover:bg-gray-50'
                } ${isMandatoryGpsStage ? 'cursor-default opacity-95' : 'cursor-pointer'}`}
              >
                <LocateFixed className="w-3.5 h-3.5" />
                <span>
                  {isMandatoryGpsStage ? 'GPS Locked ON (In-Transit)' : autoGpsEnabled ? 'Auto GPS: ON' : 'Start Auto GPS'}
                </span>
              </button>
            )}
            <span className="font-mono text-xs font-bold text-[#171318] bg-white px-2.5 py-1.5 rounded-xl border border-gray-200">
              {logisticsStore.getVehicleById(booking.vehicleId)?.registrationNumber || 'Commercial Truck'}
            </span>
          </div>
        </div>

        <LiveTrackingMap
          bookingId={booking.id}
          pickup={booking.pickup}
          delivery={booking.delivery}
          vehicleRegNumber={logisticsStore.getVehicleById(booking.vehicleId)?.registrationNumber || 'Commercial Truck'}
          driverName={logisticsStore.getVehicleById(booking.vehicleId)?.driverName || 'Assigned Driver'}
          shipmentStatus={booking.status}
          isDriverMode={true}
        />
      </div>

      {/* Large-Button Touch Workflow Action Box */}
      <div className="p-5 sm:p-6 rounded-3xl bg-[#171318] border border-gray-800 shadow-2xl space-y-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-gray-800">
          <h2 className="text-base font-extrabold text-white flex items-center gap-2">
            <Truck className="w-5 h-5 text-[#E83E83]" />
            <span>Driver Trip Actions</span>
          </h2>
          <span className="text-xs text-gray-400 font-mono">
            Net Earnings (95%):{' '}
            <span className="text-emerald-400 font-bold">₹{booking.netDriverPayableInr.toLocaleString('en-IN')}</span>
          </span>
        </div>

        {/* DIRECT SETTLEMENT & 400M GEOFENCE STATUS SUMMARY */}
        <div className="p-3.5 rounded-2xl bg-[#060309] border border-gray-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
            <span className="flex items-center gap-1.5 text-[#FF85B7]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Direct Freight Settlement &amp; 400m Geofence Guard</span>
            </span>
            <span className="text-gray-400 font-mono tabular-nums text-[10px]">
              Freight: ₹{booking.totalAgreedAmountInr.toLocaleString('en-IN')} · Commission: ₹
              {(Number(booking.partnerCommissionAmount ?? booking.platformCommissionInr) || Math.round(booking.totalAgreedAmountInr * 0.05)).toLocaleString('en-IN')}
            </span>
          </div>
          <p className="text-[11px] text-gray-300 leading-relaxed">
            Collect agreed freight directly from the Shipper/Receiver via Cash, UPI, or Bank Transfer upon delivery. After POD + 4-digit PIN verification, settle the Zuggi commission via UPI UTR to unlock your next load.
          </p>
          {isGeofenceOverridden && (
            <div className="p-2.5 rounded-xl bg-amber-950/50 border border-amber-700/70 text-amber-200 text-[11px]">
              <strong>Admin Geofence Override Active:</strong> {booking.geofenceOverrideReason || 'Unlocked by Zuggi Operations'}
            </div>
          )}
        </div>

        {/* ZUGGI PROTECTED TRIP OTP VERIFICATION & DRIVER CANCELLATION ASSISTANCE */}
        <TripOtpPanel
          mode="driver"
          bookingId={booking.id}
          customerId={booking.customerId}
          driverId={booking.driverId}
          ownerId={booking.transporterId}
          vehicleId={booking.vehicleId}
          status={booking.status}
          totalAmount={Number(booking.totalAgreedAmountInr) || 0}
          paymentStatus={booking.paymentStatus}
          onOtpVerified={(otpType) => {
            if (otpType === 'trip_start' && (booking.status === 'at_pickup' || booking.status === 'loading')) {
              handleAdvanceMilestone('in_transit');
            }
          }}
        />

        {/* Dynamic Action according to trip stage */}
        {booking.status === 'assigned' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#060309] border border-gray-800 text-xs text-gray-300 space-y-2.5">
              <span className="text-[#FF85B7] font-bold block">STEP 1: Head to Pickup Location</span>
              <p>
                Proceed to:{' '}
                <strong className="text-white">
                  {booking.pickup.address}, {booking.pickup.city}
                </strong>
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={`tel:${(booking.pickup.contactPhone || '').replace(/\s+/g, '')}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-bold text-xs transition"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call {booking.pickup.contactName}</span>
                </a>
                {booking.pickup.contactPhone && (
                  <a
                    href={`https://wa.me/91${booking.pickup.contactPhone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                      `Namaste ${booking.pickup.contactName}, I am your Zuggi Driver assigned for Booking #${booking.id} (${booking.pickup.city} to ${booking.delivery.city}). Starting towards pickup location now.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-600/20 hover:bg-green-600/30 border border-green-500/30 text-green-300 font-bold text-xs transition"
                  >
                    <span>WhatsApp</span>
                  </a>
                )}
                <a
                  href={pickupNavUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 font-bold text-xs transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Navigate in Google Maps</span>
                </a>
              </div>
            </div>

            <button
              onClick={() => handleAdvanceMilestone('en_route_pickup')}
              className="w-full py-4 rounded-2xl bg-[#E83E83] hover:bg-[#d62e73] active:scale-98 text-white font-black text-sm uppercase tracking-wider shadow-xl shadow-[#E83E83]/25 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Navigation className="w-5 h-5" />
              <span>Start Heading to Pickup</span>
            </button>
          </div>
        )}

        {booking.status === 'en_route_pickup' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#060309] border border-gray-800 text-xs text-gray-300 space-y-2">
              <span className="text-[#FF85B7] font-bold block">STEP 2: Arrived at Pickup</span>
              <p>
                Heading to: <strong className="text-white">{booking.pickup.address}, {booking.pickup.city}</strong>
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={`tel:${booking.pickup.contactPhone}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-xs"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call Consignor</span>
                </a>
                <a
                  href={pickupNavUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-blue-300 font-bold text-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Maps</span>
                </a>
              </div>
            </div>

            {pickupGeofenceBlocked && (
              <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-700/70 text-amber-200 text-xs flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Move within 400m of location to unlock (Currently {formatKmLabel(pickupDistanceMeters)} km away)
                </span>
              </div>
            )}

            <button
              onClick={() => handleAdvanceMilestone('at_pickup')}
              disabled={pickupGeofenceBlocked}
              className="w-full py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-gray-800 disabled:text-gray-500 disabled:cursor-not-allowed active:scale-98 text-slate-950 font-black text-sm uppercase tracking-wider shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <MapPin className="w-5 h-5" />
              <span>Mark Arrived at Pickup</span>
            </button>
          </div>
        )}

        {(booking.status === 'at_pickup' || booking.status === 'loading') && (
          <form onSubmit={handleVerifyPickupPinAndStartTransit} className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#060309] border border-gray-800 text-xs text-gray-300 space-y-3.5">
              <span className="text-[#FF85B7] font-bold block">
                STEP 3: Loading Handover &amp; Mandatory 4-Digit Pickup PIN
              </span>
              <p>
                Verify carton / sack count:{' '}
                <strong className="text-white">
                  {load.packageCount} packages ({load.weightKg} kg)
                </strong>
              </p>

              {/* Real Phone Camera / Gallery Photo Upload for Loading Proof */}
              <div className="space-y-2.5 pt-1">
                {loadingProofDataUrl && (
                  <div className="relative rounded-xl overflow-hidden border border-emerald-700/70 max-w-xs">
                    <img
                      src={loadingProofDataUrl}
                      alt="Loaded truck proof"
                      referrerPolicy="no-referrer"
                      className="w-full h-36 object-cover"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Photo Attached
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={uploadingPhotoType === 'loading'}
                  onClick={() => loadingFileInputRef.current?.click()}
                  className={`px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                    loadingProofDataUrl
                      ? 'bg-emerald-950 text-emerald-300 border border-emerald-800 hover:bg-emerald-900/60'
                      : 'bg-gray-800 hover:bg-gray-700 text-white border border-gray-700'
                  }`}
                >
                  {loadingProofDataUrl ? <RefreshCw className="w-4 h-4" /> : <Camera className="w-4 h-4 text-[#FF85B7]" />}
                  <span>
                    {uploadingPhotoType === 'loading'
                      ? 'Processing Photo...'
                      : loadingProofDataUrl
                      ? 'Retake Loading Photo'
                      : 'Take / Upload Photo of Loaded Truck'}
                  </span>
                </button>
              </div>

              {/* Mandatory 4-Digit Pickup PIN Input Box */}
              <div className="pt-3 border-t border-gray-800 space-y-2">
                <label
                  htmlFor="driver-pickup-pin-input"
                  className="text-sky-300 font-bold text-xs flex items-center gap-1.5"
                >
                  <KeyRound className="w-4 h-4 text-sky-400" />
                  <span>Enter Shipper&apos;s 4-Digit Pickup PIN (Mandatory)</span>
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3.5 top-3.5 text-sky-400" />
                  <input
                    id="driver-pickup-pin-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={pickupOtpInput}
                    onChange={(e) => {
                      setPickupOtpInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                      if (pickupPinError) setPickupPinError(null);
                    }}
                    placeholder="Enter 4-digit Pickup PIN"
                    className="w-full bg-gray-900 border border-sky-500/50 rounded-xl pl-10 pr-3 py-3 text-center text-lg font-mono font-black tracking-[0.35em] text-sky-300 focus:outline-none focus:border-sky-400"
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  Ask the shipper (<strong className="text-white">{booking.pickup.contactName || load.customerName}</strong>) for the 4-digit Pickup PIN at loading to unlock transit.
                </p>
                {pickupPinError && (
                  <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-700/80 text-rose-200 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{pickupPinError}</span>
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={isGpsLocked || verifyingPickupPin || pickupOtpInput.trim().length < 4}
              className="w-full py-4 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed active:scale-98 text-white font-black text-sm uppercase tracking-wider shadow-xl shadow-orange-500/25 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Truck className="w-5 h-5" />
              <span>
                {verifyingPickupPin
                  ? 'Verifying Pickup PIN...'
                  : 'Verify Pickup PIN & Start Transit'}
              </span>
            </button>
          </form>
        )}

        {booking.status === 'in_transit' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#060309] border border-gray-800 text-xs text-gray-300 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-emerald-400 font-bold">STEP 4: En Route in Transit</span>
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-950 text-emerald-300 font-mono border border-emerald-800/60">
                  {autoGpsEnabled ? 'Auto GPS Live' : 'GPS Ready'}
                </span>
              </div>
              <p>
                Destination:{' '}
                <strong className="text-white">
                  {booking.delivery.address}, {booking.delivery.city}
                </strong>
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={`tel:${(booking.delivery.contactPhone || '').replace(/\s+/g, '')}`}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-bold text-xs transition"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Call {booking.delivery.contactName}</span>
                </a>
                {booking.delivery.contactPhone && (
                  <a
                    href={`https://wa.me/91${booking.delivery.contactPhone.replace(/\D/g, '').slice(-10)}?text=${encodeURIComponent(
                      `Namaste ${booking.delivery.contactName}, I am your Zuggi Driver carrying Booking #${booking.id} from ${booking.pickup.city} to ${booking.delivery.city}. Sharing live arrival update.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-600/20 hover:bg-green-600/30 border border-green-500/30 text-green-300 font-bold text-xs transition"
                  >
                    <span>WhatsApp Receiver</span>
                  </a>
                )}
                <a
                  href={dropNavUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-500/30 text-blue-300 font-bold text-xs transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Navigate in Google Maps</span>
                </a>
                <button
                  type="button"
                  onClick={handleSendDeliveryOtpToReceiver}
                  disabled={sendingReceiverOtp}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E83E83]/20 hover:bg-[#E83E83]/30 border border-[#E83E83]/40 text-[#FF85B7] font-bold text-xs transition cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sendingReceiverOtp ? 'Sending OTP...' : 'Send Delivery OTP to Receiver'}</span>
                </button>
              </div>
            </div>

            {deliveryGeofenceBlocked && (
              <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-700/70 text-amber-200 text-xs flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Move within 400m of location to unlock (Currently {formatKmLabel(deliveryDistanceMeters)} km away)
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={() => handleAdvanceMilestone('at_destination')}
                disabled={deliveryGeofenceBlocked || isGpsLocked}
                className="py-4 px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-gray-800 disabled:text-gray-500 disabled:cursor-not-allowed active:scale-98 text-slate-950 font-black text-xs sm:text-sm uppercase tracking-wider shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <MapPin className="w-5 h-5" />
                <span>Mark Arrived / Deliver</span>
              </button>

              <button
                onClick={handleBroadcastGps}
                className="py-4 px-4 rounded-2xl bg-gray-800 hover:bg-gray-700 text-[#FF85B7] font-bold text-xs uppercase tracking-wider border border-gray-700 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <LocateFixed className="w-4 h-4" />
                <span>Send GPS Ping Now</span>
              </button>
            </div>
          </div>
        )}

        {(booking.status === 'at_destination' || booking.status === 'delivered') && (
          <form onSubmit={handleVerifyOtpAndComplete} className="space-y-4">
            <div className="p-4 rounded-2xl bg-[#060309] border border-gray-800 text-xs text-gray-300 space-y-3">
              <span className="text-[#FF85B7] font-bold block">
                FINAL STEP: Signed Proof of Delivery (POD) &amp; Recipient OTP
              </span>
              <p>Unload goods, get the bilty / challan signed by the receiver, and capture a clear photo.</p>

              {/* Real Camera / Gallery POD Photo Upload */}
              <div className="space-y-2.5">
                {podPhotoDataUrl && (
                  <div className="relative rounded-xl overflow-hidden border border-emerald-700/70 max-w-xs">
                    <img
                      src={podPhotoDataUrl}
                      alt="Signed POD document"
                      referrerPolicy="no-referrer"
                      className="w-full h-40 object-cover"
                    />
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold flex items-center gap-1">
                      <ImageIcon className="w-3 h-3" /> Signed POD Ready
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={uploadingPhotoType === 'pod'}
                  onClick={() => podFileInputRef.current?.click()}
                  className={`w-full py-3 px-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                    podPhotoDataUrl
                      ? 'bg-emerald-950 text-emerald-300 border border-emerald-800 hover:bg-emerald-900/60'
                      : 'bg-gray-800 hover:bg-gray-700 text-white border border-gray-700'
                  }`}
                >
                  {podPhotoDataUrl ? <RefreshCw className="w-4 h-4" /> : <Camera className="w-4 h-4 text-[#FF85B7]" />}
                  <span>
                    {uploadingPhotoType === 'pod'
                      ? 'Saving POD Photo...'
                      : podPhotoDataUrl
                      ? 'Retake / Replace Signed POD Photo'
                      : 'Capture Signed POD / Bilty Photo'}
                  </span>
                </button>
              </div>

              {/* Consignee 4 or 6-Digit Delivery OTP Verification */}
              <div className="pt-2 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-gray-200 font-semibold">
                    Enter Receiver&apos;s Delivery Confirmation OTP (4 or 6 digits)
                  </label>
                  <button
                    type="button"
                    onClick={handleSendDeliveryOtpToReceiver}
                    disabled={sendingReceiverOtp}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E83E83]/20 hover:bg-[#E83E83]/30 border border-[#E83E83]/40 text-[#FF85B7] font-bold text-[11px] transition cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{sendingReceiverOtp ? 'Sending OTP...' : 'Send Delivery OTP to Receiver'}</span>
                  </button>
                </div>
                <div className="relative">
                  <KeyRound className="w-4 h-4 absolute left-3.5 top-3.5 text-gray-500" />
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={deliveryOtpInput}
                    onChange={(e) => {
                      setDeliveryOtpInput(e.target.value.replace(/\D/g, '').slice(0, 6));
                      if (deliveryPinError) setDeliveryPinError(null);
                    }}
                    placeholder="Enter 4-digit Delivery PIN"
                    className="w-full bg-gray-900 border border-gray-700 rounded-xl pl-10 pr-3 py-3 text-center text-lg font-mono font-black tracking-widest text-[#FF85B7] focus:outline-none focus:border-[#E83E83]"
                  />
                </div>
                {deliveryPinError && (
                  <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-700/80 text-rose-200 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{deliveryPinError}</span>
                  </div>
                )}
                <p className="text-[11px] text-amber-300/90">
                  Receiver: <strong className="text-white">{load.receiverName || booking.delivery.contactName}</strong>
                  {(load.receiverPhone || booking.delivery.contactPhone) && (
                    <span className="font-mono text-gray-300"> ({load.receiverPhone || booking.delivery.contactPhone})</span>
                  )}
                  . Both the exact 4-digit Delivery PIN and the signed e-POD photo are required to mark this trip Delivered.
                </p>
              </div>
            </div>

            {deliveryGeofenceBlocked && (
              <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-700/70 text-amber-200 text-xs flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Move within 400m of location to unlock (Currently {formatKmLabel(deliveryDistanceMeters)} km away)
                </span>
              </div>
            )}

            <button
              type="submit"
              disabled={deliveryGeofenceBlocked || isGpsLocked || submittingPod || !podPhotoDataUrl || deliveryOtpInput.trim().length < 4}
              className="w-full py-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-gray-800 disabled:text-gray-500 disabled:cursor-not-allowed active:scale-98 text-slate-950 font-black text-sm uppercase tracking-wider shadow-xl shadow-emerald-500/20 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>{submittingPod ? 'Verifying POD & Delivery OTP...' : 'Verify Receiver OTP, Upload POD & Complete Delivery'}</span>
            </button>
          </form>
        )}

        {booking.status === 'completed' && (
          <div className="p-6 rounded-2xl bg-emerald-950/40 border border-emerald-800/80 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-emerald-400 mx-auto" />
            <h3 className="text-lg font-extrabold text-white">Trip Successfully Completed!</h3>
            <p className="text-xs text-emerald-300">
              Net earnings of ₹{booking.netDriverPayableInr.toLocaleString('en-IN')} have been settled to your
              registered bank account.
            </p>
            <button
              onClick={onBack}
              className="mt-2 px-6 py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-white font-bold text-xs cursor-pointer"
            >
              Return to Driver Dashboard
            </button>
          </div>
        )}
      </div>

      {/* 500m Proximity Geo-Fence Browser Notification Utility Bar */}
      {booking.status !== 'completed' && booking.status !== 'cancelled' && (
        <div className="p-4 sm:p-5 rounded-3xl bg-[#171318] border border-gray-800 text-white shadow-xl space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
                {notificationPermission === 'denied' ? (
                  <BellOff className="w-4 h-4 text-rose-400" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-black tracking-tight text-white">
                    500m Arrival Geo-Fence Alerts
                  </h3>
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                      notificationPermission === 'granted'
                        ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/70'
                        : notificationPermission === 'denied'
                        ? 'bg-rose-950/70 text-rose-300 border-rose-700/70'
                        : 'bg-amber-950/70 text-amber-300 border-amber-700/70'
                    }`}
                  >
                    {notificationPermission === 'granted'
                      ? 'Browser Alerts Active'
                      : notificationPermission === 'denied'
                      ? 'Browser Alerts Blocked'
                      : notificationPermission === 'unsupported'
                      ? 'In-App Alerts Only'
                      : 'Permission Needed'}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400">
                  Fires a browser notification automatically when your truck enters within 500 m of Pickup or Delivery coordinates.
                </p>
              </div>
            </div>

            {notificationPermission === 'default' && (
              <button
                type="button"
                onClick={handleEnableBrowserNotifications}
                className="min-h-[44px] px-4 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer shadow-md"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Enable Browser Notifications</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div
              className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                proximity500m.insidePickup
                  ? 'bg-emerald-950/45 border-emerald-700/80'
                  : 'bg-[#060309] border-gray-800'
              }`}
            >
              <div className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Pickup 500m Zone · {booking.pickup.city}
                </span>
                <span className="block font-mono tabular-nums font-black text-sm text-white mt-0.5">
                  {formatMetersOrKm(
                    proximity500m.distanceToPickupMeters ?? geofenceState.distanceToPickupMeters
                  )}{' '}
                  away
                </span>
              </div>
              <span
                className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-lg shrink-0 ${
                  proximity500m.insidePickup
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-gray-900 text-gray-400 border border-gray-800'
                }`}
              >
                {proximity500m.insidePickup ? 'Inside 500m' : 'Monitoring'}
              </span>
            </div>

            <div
              className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                proximity500m.insideDelivery
                  ? 'bg-pink-950/45 border-[#E83E83]/80'
                  : 'bg-[#060309] border-gray-800'
              }`}
            >
              <div className="min-w-0">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Delivery 500m Zone · {booking.delivery.city}
                </span>
                <span className="block font-mono tabular-nums font-black text-sm text-white mt-0.5">
                  {formatMetersOrKm(
                    proximity500m.distanceToDeliveryMeters ?? geofenceState.distanceToDeliveryMeters
                  )}{' '}
                  away
                </span>
              </div>
              <span
                className={`text-[10px] font-black uppercase px-2.5 py-1 rounded-lg shrink-0 ${
                  proximity500m.insideDelivery
                    ? 'bg-[#E83E83] text-white'
                    : 'bg-gray-900 text-gray-400 border border-gray-800'
                }`}
              >
                {proximity500m.insideDelivery ? 'Inside 500m' : 'Monitoring'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-800/80">
            <span className="text-[11px] text-gray-400">
              Verify 500m entry notification:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSimulate500mZoneEntry('pickup')}
                className="min-h-[44px] px-3.5 rounded-xl bg-gray-900 hover:bg-gray-800 border border-gray-700 text-xs font-bold text-emerald-300 transition cursor-pointer"
              >
                Simulate Pickup 500m Entry
              </button>
              <button
                type="button"
                onClick={() => void handleSimulate500mZoneEntry('delivery')}
                className="min-h-[44px] px-3.5 rounded-xl bg-gray-900 hover:bg-gray-800 border border-gray-700 text-xs font-bold text-[#FF85B7] transition cursor-pointer"
              >
                Simulate Delivery 500m Entry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live Auto-Milestone Geo-Fence Monitor */}
      <GeofenceMonitorPanel
        tripId={booking.id}
        pickupCity={booking.pickup.city}
        deliveryCity={booking.delivery.city}
        config={geofenceConfig}
        state={geofenceState}
        events={geofenceEvents}
        canEditConfig={false}
        darkTheme={true}
      />

      {/* Cargo & Shipment Summary Footer */}
      <div className="p-5 rounded-2xl bg-[#171318] border border-gray-800 text-xs space-y-2 text-white">
        <h4 className="font-bold text-gray-400 uppercase tracking-wider">Cargo Particulars</h4>
        <div className="text-white font-semibold">{booking.goodsDescription}</div>
        <div className="text-gray-400 flex flex-wrap items-center gap-2.5 pt-1">
          <span>Weight: {booking.weightKg} kg</span>
          <span>•</span>
          <span>e-Way Bill: {load.specialRequirements?.eWayBillNumber || booking.eWayBillNumber || 'Exempt'}</span>
          <span>•</span>
          <span>Mode: {booking.paymentMode.replace('_', ' ').toUpperCase()}</span>
        </div>
      </div>
    </div>
  );
};
