import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  MapPin,
  Navigation,
  Save,
  ShieldCheck,
  Truck,
  X
} from 'lucide-react';
import {
  Booking,
  CommercialVehicle,
  LoadItem,
  LoadStatus,
  User
} from '../../types';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { LiveTelemetryFallbackMap } from '../maps/LiveTelemetryFallbackMap';
import { reverseGeocodeNominatim } from '../../services/osmMapService';
import { buildDriverTripDispatchWhatsAppUrl } from '../../utils/adminRbac';
import {
  buildTransporterWhatsAppShareUrl,
  resolveLoadTrackingCode
} from '../../utils/whatsappLoadHelper';
import {
  buildHandoverPinWhatsAppUrl,
  copyPinSafely,
  resolveLoadHandoverPins
} from '../../utils/handoverPins';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import { extractAuthoritativePartnerFields } from '../../utils/partnerAssignment';
import { WhatsAppIcon } from '../shared/FloatingWhatsAppButton';
import { showToast } from '../shared/Toast';

export type ControlTowerLoadStatus =
  | 'open'
  | 'assigned'
  | 'picked_up'
  | 'in_transit'
  | 'delivered'
  | 'cancelled';

export function mapLoadStatusToControlStatus(status?: string): ControlTowerLoadStatus {
  const s = String(status || '').toLowerCase();
  if (s === 'cancelled' || s === 'blocked') return 'cancelled';
  if (s === 'delivered' || s === 'completed') return 'delivered';
  if (s === 'in_transit' || s === 'at_destination') return 'in_transit';
  if (s === 'loading' || s === 'at_pickup' || s === 'picked_up') return 'picked_up';
  if (s === 'assigned' || s === 'booked' || s === 'en_route_pickup') return 'assigned';
  return 'open';
}

export function mapControlStatusToCanonical(status: ControlTowerLoadStatus): LoadStatus {
  switch (status) {
    case 'open':
      return 'posted';
    case 'assigned':
      return 'assigned';
    case 'picked_up':
      return 'loading';
    case 'in_transit':
      return 'in_transit';
    case 'delivered':
      return 'delivered';
    case 'cancelled':
      return 'cancelled';
  }
}

interface AdminLoadControlDrawerProps {
  load: LoadItem | null;
  booking?: Booking | null;
  partners: User[];
  vehicles: CommercialVehicle[];
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const STATUS_OPTIONS: Array<{ value: ControlTowerLoadStatus; label: string }> = [
  { value: 'open', label: 'Open (Unassigned)' },
  { value: 'assigned', label: 'Assigned' },
  { value: 'picked_up', label: 'Picked Up / Loading' },
  { value: 'in_transit', label: 'In Transit' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' }
];

export const AdminLoadControlDrawer: React.FC<AdminLoadControlDrawerProps> = ({
  load,
  booking,
  partners,
  vehicles,
  canEdit,
  onClose,
  onSaved
}) => {
  const [controlStatus, setControlStatus] = useState<ControlTowerLoadStatus>('open');
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const [pickupCity, setPickupCity] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupLat, setPickupLat] = useState<number>(26.1445);
  const [pickupLng, setPickupLng] = useState<number>(91.7362);
  const [dropCity, setDropCity] = useState('');
  const [dropAddress, setDropAddress] = useState('');
  const [dropLat, setDropLat] = useState<number>(24.8333);
  const [dropLng, setDropLng] = useState<number>(92.7789);
  const [plannedDistanceKm, setPlannedDistanceKm] = useState<string>('');
  const [etaText, setEtaText] = useState<string>('');
  const [freightRateInr, setFreightRateInr] = useState<string>('');
  const [goodsDescription, setGoodsDescription] = useState<string>('');
  const [cancellationReason, setCancellationReason] = useState<string>('');
  const [showCancelConfirm, setShowCancelConfirm] = useState<boolean>(false);
  const [showMapPicker, setShowMapPicker] = useState<boolean>(false);
  const [activePinMode, setActivePinMode] = useState<'pickup' | 'drop' | 'preview'>('pickup');
  const [saving, setSaving] = useState<boolean>(false);
  const [cancelling, setCancelling] = useState<boolean>(false);
  const [copiedPinKey, setCopiedPinKey] = useState<'pickup' | 'delivery' | null>(null);

  const handoverPins = useMemo(() => resolveLoadHandoverPins(load, booking), [load, booking]);
  const trackingCode = useMemo(() => (load ? resolveLoadTrackingCode(load) : ''), [load]);

  const handleCopyHandoverPin = async (kind: 'pickup' | 'delivery', pin: string) => {
    const ok = await copyPinSafely(pin);
    if (ok) {
      setCopiedPinKey(kind);
      showToast(`${kind === 'pickup' ? 'Pickup' : 'Delivery'} PIN (${pin}) copied!`, 'success');
      window.setTimeout(() => {
        setCopiedPinKey((prev) => (prev === kind ? null : prev));
      }, 2000);
    } else {
      showToast('Failed to copy PIN.', 'error');
    }
  };

  useEffect(() => {
    if (!load) return;
    const effectiveStatus = load.reassignedAt
      ? load.status || booking?.status
      : booking?.status || load.status;
    const currentPartner = extractAuthoritativePartnerFields(load, booking);
    setControlStatus(mapLoadStatusToControlStatus(effectiveStatus));
    setSelectedPartnerId(currentPartner.partnerId || '');
    setSelectedVehicleId(currentPartner.vehicleId || '');
    setPickupCity(load.pickup?.city || '');
    setPickupAddress(load.pickup?.address || '');
    setPickupLat(Number(load.pickupLat ?? load.pickup?.lat ?? 26.1445));
    setPickupLng(Number(load.pickupLng ?? load.pickup?.lng ?? 91.7362));
    setDropCity(load.delivery?.city || '');
    setDropAddress(load.delivery?.address || '');
    setDropLat(Number(load.dropLat ?? load.delivery?.lat ?? 24.8333));
    setDropLng(Number(load.dropLng ?? load.delivery?.lng ?? 92.7789));
    setPlannedDistanceKm(String(load.estimatedDistanceKm || ''));
    setEtaText(
      load.etaText ||
        booking?.liveEta?.formattedDuration ||
        (load.estimatedDurationHours ? `~${load.estimatedDurationHours} hrs` : '')
    );
    setFreightRateInr(String(booking?.totalAgreedAmountInr || load.targetBudgetInr || ''));
    setGoodsDescription(load.goodsDescription || '');
    setCancellationReason(load.cancellationReason || '');
    setShowCancelConfirm(false);
  }, [load, booking]);

  const sortedPartners = useMemo(() => {
    return [...partners].sort((a, b) => {
      const aVer = a.kycStatus === 'APPROVED' || a.isVerified ? 0 : 1;
      const bVer = b.kycStatus === 'APPROVED' || b.isVerified ? 0 : 1;
      if (aVer !== bVer) return aVer - bVer;
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [partners]);

  const partnerVehicles = useMemo(() => {
    if (!selectedPartnerId) return vehicles;
    const owned = vehicles.filter(
      (v) => v.ownerId === selectedPartnerId || v.assignedDriverId === selectedPartnerId
    );
    return owned.length > 0 ? owned : vehicles;
  }, [vehicles, selectedPartnerId]);

  const selectedPartner = useMemo(
    () => partners.find((p) => p.id === selectedPartnerId) || null,
    [partners, selectedPartnerId]
  );

  const selectedVehicle = useMemo(
    () => vehicles.find((v) => v.id === selectedVehicleId) || null,
    [vehicles, selectedVehicleId]
  );

  if (!load) return null;

  const driverWhatsAppUrl = selectedPartner
    ? buildDriverTripDispatchWhatsAppUrl({
        driverPhone: selectedPartner.phone,
        driverName: selectedPartner.name,
        loadId: load.id,
        vehicleReg: selectedVehicle?.registrationNumber || load.assignedVehicleReg || 'Assigned Truck',
        pickupAddress: pickupAddress || pickupCity,
        pickupLat,
        pickupLng,
        dropAddress: dropAddress || dropCity,
        dropLat,
        dropLng,
        material: goodsDescription || load.goodsDescription,
        weightTons: ((load.weightKg || 0) / 1000).toFixed(2).replace(/\.00$/, ''),
        freightAmountInr: Number(freightRateInr) || load.targetBudgetInr || 0,
        shipperContactName: load.pickup?.contactName || load.customerName,
        shipperContactPhone: load.pickup?.contactPhone || load.customerPhone,
        deliveryOtp: load.deliveryPodPin || load.deliveryOtp
      })
    : '';

  const handlePinMove = async (target: 'pickup' | 'drop', lat: number, lng: number) => {
    const cleanLat = Number(lat.toFixed(6));
    const cleanLng = Number(lng.toFixed(6));
    if (target === 'pickup') {
      setPickupLat(cleanLat);
      setPickupLng(cleanLng);
    } else {
      setDropLat(cleanLat);
      setDropLng(cleanLng);
    }
    try {
      const rev = await reverseGeocodeNominatim(cleanLat, cleanLng);
      if (target === 'pickup') {
        if (rev.formatted_address) setPickupAddress(rev.formatted_address);
        if (rev.city) setPickupCity(rev.city);
      } else {
        if (rev.formatted_address) setDropAddress(rev.formatted_address);
        if (rev.city) setDropCity(rev.city);
      }
    } catch {
      // Keep updated coordinates even if reverse geocode fails
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;

    if (controlStatus === 'cancelled' && cancellationReason.trim().length < 3) {
      showToast('Enter a mandatory cancellation reason before setting status to Cancelled.', 'error');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const prevPartner = extractAuthoritativePartnerFields(load, booking);
      const partnerChanged = Boolean(
        selectedPartnerId && selectedPartnerId !== prevPartner.partnerId
      );
      const partnerUnassigned = !selectedPartnerId && Boolean(prevPartner.partnerId);

      // Cleanly reset status to 'assigned' when reassigning an open/assigned/reached-pickup load
      const effectiveControlStatus: ControlTowerLoadStatus =
        partnerChanged &&
        (controlStatus === 'open' || controlStatus === 'assigned' || controlStatus === 'picked_up')
          ? 'assigned'
          : controlStatus;

      const canonicalStatus = mapControlStatusToCanonical(effectiveControlStatus);
      const parsedDistance = Math.max(1, Math.round(Number(plannedDistanceKm) || load.estimatedDistanceKm || 50));
      const parsedFreight = Math.max(0, Math.round(Number(freightRateInr) || 0));

      const updatedPickup = {
        ...load.pickup,
        city: pickupCity.trim() || load.pickup.city,
        address: pickupAddress.trim() || pickupCity.trim() || load.pickup.address,
        lat: Number(pickupLat) || load.pickup.lat,
        lng: Number(pickupLng) || load.pickup.lng
      };
      const updatedDelivery = {
        ...load.delivery,
        city: dropCity.trim() || load.delivery.city,
        address: dropAddress.trim() || dropCity.trim() || load.delivery.address,
        lat: Number(dropLat) || load.delivery.lat,
        lng: Number(dropLng) || load.delivery.lng
      };

      // Strictly resolve the new partner's own vehicle (never inherit old partner's vehicle!)
      const ownedByNewPartner = selectedPartnerId
        ? vehicles.filter(
            (v) => v.ownerId === selectedPartnerId || v.assignedDriverId === selectedPartnerId
          )
        : [];
      const newPartnerVehicle =
        selectedVehicle &&
        (!partnerChanged ||
          selectedVehicle.ownerId === selectedPartnerId ||
          selectedVehicle.assignedDriverId === selectedPartnerId ||
          ownedByNewPartner.length === 0)
          ? selectedVehicle
          : ownedByNewPartner[0] || null;

      const newPartnerMobile = selectedPartner?.phone || '';
      const newPartnerCode = selectedPartner ? resolveDisplayPartnerId(selectedPartner) : '';
      const newVehicleNumber = selectedPartner
        ? newPartnerVehicle?.registrationNumber ||
          (selectedPartner as any)?.vehicleNumber ||
          selectedPartner?.rcNumber ||
          ''
        : '';
      const newVehicleType = selectedPartner
        ? newPartnerVehicle?.category ||
          (selectedPartner as any)?.vehicleType ||
          load.vehicleType ||
          load.requiredVehicleCategory ||
          ''
        : load.vehicleType || load.requiredVehicleCategory || '';
      const newVehicleId = selectedPartner ? newPartnerVehicle?.id || '' : '';

      // If admin selected a partner & there is no booking yet, create one in store first
      let activeBookingId = booking?.id || load.assignedBookingId || '';

      if (selectedPartnerId && selectedPartner && !activeBookingId && effectiveControlStatus !== 'cancelled') {
        const instant = logisticsStore.instantAcceptLoad(
          load.id,
          selectedPartner,
          newVehicleId || undefined
        );
        if (instant.success && instant.bookingId) {
          activeBookingId = instant.bookingId;
        }
      } else if (activeBookingId && (partnerChanged || selectedVehicleId !== prevPartner.vehicleId) && selectedPartnerId && selectedPartner) {
        logisticsStore.assignDriverAndVehicleToBooking(
          activeBookingId,
          newVehicleId,
          selectedPartner.name,
          newPartnerMobile,
          selectedPartnerId
        );
      }

      const prevNestedData: Record<string, any> =
        load.data && typeof load.data === 'object' ? { ...load.data } : {};
      delete prevNestedData.data;

      const atomicPartnerFields: Record<string, any> = selectedPartnerId && selectedPartner
        ? {
            partnerId: selectedPartner.id,
            assignedPartnerId: selectedPartner.id,
            driverId: selectedPartner.id,
            partnerName: selectedPartner.name,
            assignedPartnerName: selectedPartner.name,
            driverName: selectedPartner.name,
            assignedDriverName: selectedPartner.name,
            partnerMobile: newPartnerMobile,
            driverMobile: newPartnerMobile,
            partnerPhone: newPartnerMobile,
            assignedDriverPhone: newPartnerMobile,
            partnerCode: newPartnerCode,
            assignedVehicleId: newVehicleId,
            vehicleNumber: newVehicleNumber,
            assignedVehicleReg: newVehicleNumber,
            vehicleType: newVehicleType,
            acceptedBid: null,
            previousDriver: null,
            ...(partnerChanged ? { reassignedAt: nowIso, driverLocation: null } : {})
          }
        : partnerUnassigned
        ? {
            partnerId: '',
            assignedPartnerId: '',
            driverId: '',
            partnerName: '',
            assignedPartnerName: '',
            driverName: '',
            assignedDriverName: '',
            partnerMobile: '',
            driverMobile: '',
            partnerPhone: '',
            assignedDriverPhone: '',
            partnerCode: '',
            assignedVehicleId: '',
            vehicleNumber: '',
            assignedVehicleReg: '',
            acceptedBid: null,
            previousDriver: null,
            reassignedAt: nowIso,
            driverLocation: null
          }
        : {};

      const isCancelling = effectiveControlStatus === 'cancelled';
      const cancelReason = cancellationReason.trim() || 'Cancelled by Admin / Shipper';

      const loadUpdates: Record<string, any> = {
        status: isCancelling ? 'CANCELLED' : canonicalStatus,
        pickup: updatedPickup,
        delivery: updatedDelivery,
        pickupLat: updatedPickup.lat,
        pickupLng: updatedPickup.lng,
        dropLat: updatedDelivery.lat,
        dropLng: updatedDelivery.lng,
        estimatedDistanceKm: parsedDistance,
        etaText: etaText.trim() || undefined,
        goodsDescription: goodsDescription.trim() || load.goodsDescription,
        targetBudgetInr: parsedFreight > 0 ? parsedFreight : load.targetBudgetInr,
        assignedBookingId: activeBookingId || load.assignedBookingId,
        ...atomicPartnerFields,
        ...(isCancelling
          ? {
              cancellationReason: cancelReason,
              cancelledAt: nowIso,
              cancelledBy: 'ADMIN',
              driverLocation: null
            }
          : {}),
        data: {
          ...prevNestedData,
          ...atomicPartnerFields,
          status: isCancelling ? 'CANCELLED' : canonicalStatus === 'assigned' ? 'ASSIGNED' : canonicalStatus,
          ...(isCancelling
            ? {
                cancellationReason: cancelReason,
                cancelledAt: nowIso,
                cancelledBy: 'ADMIN',
                driverLocation: null
              }
            : {})
        }
      };

      // 1. Persist atomic load update immediately to zuggi_loads in Supabase
      const loadRes = await zuggiOpsClient.patchAdminEntity('zuggi_loads', load.id, loadUpdates);
      if (!loadRes.success) {
        // Fallback sync directly to zuggi_loads if record wasn't found remotely yet
        const synced = await logisticsStore.syncLoadToCloud({ ...load, ...loadUpdates } as LoadItem);
        if (!synced.ok) {
          showToast(loadRes.message || synced.message || 'Failed to sync load updates.', 'error');
          setSaving(false);
          return;
        }
      }

      // 2. Sync linked booking in zuggi_bookings atomically so old driver immediately loses access
      if (activeBookingId) {
        const bookingUpdates: Record<string, any> = {
          status: isCancelling ? 'CANCELLED' : canonicalStatus,
          pickup: updatedPickup,
          delivery: updatedDelivery,
          pickupLat: updatedPickup.lat,
          pickupLng: updatedPickup.lng,
          dropLat: updatedDelivery.lat,
          dropLng: updatedDelivery.lng,
          acceptedBid: null,
          previousDriver: null,
          ...(isCancelling
            ? {
                cancellationReason: cancelReason,
                cancelledAt: nowIso,
                cancelledBy: 'ADMIN'
              }
            : {})
        };
        if (parsedFreight > 0) bookingUpdates.totalAgreedAmountInr = parsedFreight;
        if (selectedPartnerId && selectedPartner) {
          bookingUpdates.partnerId = selectedPartner.id;
          bookingUpdates.assignedPartnerId = selectedPartner.id;
          bookingUpdates.driverId = selectedPartner.id;
          bookingUpdates.transporterId = selectedPartner.id;
          bookingUpdates.partnerName = selectedPartner.name;
          bookingUpdates.driverName = selectedPartner.name;
          bookingUpdates.partnerMobile = newPartnerMobile;
          bookingUpdates.driverMobile = newPartnerMobile;
          bookingUpdates.partnerPhone = newPartnerMobile;
          bookingUpdates.partnerCode = newPartnerCode;
          bookingUpdates.vehicleId = newVehicleId;
          bookingUpdates.vehicleNumber = newVehicleNumber;
          bookingUpdates.vehicleType = newVehicleType;
          if (partnerChanged) {
            bookingUpdates.quotationId = '';
            bookingUpdates.reassignedAt = nowIso;
          }
        } else if (partnerUnassigned) {
          bookingUpdates.partnerId = '';
          bookingUpdates.assignedPartnerId = '';
          bookingUpdates.driverId = '';
          bookingUpdates.transporterId = '';
          bookingUpdates.partnerName = '';
          bookingUpdates.driverName = '';
          bookingUpdates.partnerMobile = '';
          bookingUpdates.driverMobile = '';
          bookingUpdates.partnerPhone = '';
          bookingUpdates.partnerCode = '';
          bookingUpdates.vehicleId = '';
          bookingUpdates.vehicleNumber = '';
          bookingUpdates.quotationId = '';
          bookingUpdates.reassignedAt = nowIso;
        }
        await zuggiOpsClient.patchAdminEntity('zuggi_bookings', activeBookingId, bookingUpdates).catch(() => null);
        if (isCancelling) {
          logisticsStore.cancelLoad(load.id, cancelReason, 'ADMIN');
        } else {
          logisticsStore.adminOverrideBookingStatus(
            activeBookingId,
            canonicalStatus,
            partnerChanged && selectedPartner
              ? `Reassigned to ${selectedPartner.name}`
              : `Updated via Zuggi Control Tower`
          );
        }
      } else if (isCancelling) {
        logisticsStore.cancelLoad(load.id, cancelReason, 'ADMIN');
      }

      await logisticsStore.forceLiveRefresh();
      if (partnerChanged && selectedPartner) {
        showToast(`Load reassigned to ${selectedPartner.name} — Synced`, 'success');
      } else if (selectedPartner && !prevPartner.partnerId) {
        showToast(`Load assigned to ${selectedPartner.name} — Synced`, 'success');
      } else {
        showToast(`Load ${trackingCode || load.id} updated and synced to Supabase.`, 'success');
      }
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Network error while saving load changes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelLoad = async () => {
    if (!canEdit || cancelling) return;
    const reason = cancellationReason.trim() || 'Cancelled by Admin / Shipper';
    if (reason.length < 3) {
      showToast('A mandatory cancellation reason (min 3 characters) is required.', 'error');
      return;
    }
    setCancelling(true);
    try {
      const nowIso = new Date().toISOString();
      logisticsStore.cancelLoad(load.id, reason, 'ADMIN');

      const prevNested: Record<string, any> =
        load.data && typeof load.data === 'object' ? { ...load.data } : {};
      delete prevNested.data;

      const cancelPatch = {
        status: 'CANCELLED',
        cancellationReason: reason,
        cancelledAt: nowIso,
        cancelledBy: 'ADMIN',
        driverLocation: null,
        data: {
          ...prevNested,
          status: 'CANCELLED',
          cancellationReason: reason,
          cancelledAt: nowIso,
          cancelledBy: 'ADMIN',
          driverLocation: null
        }
      };

      const patchRes = await zuggiOpsClient
        .patchAdminEntity('zuggi_loads', load.id, cancelPatch)
        .catch(() => ({ success: false }));

      if (!patchRes?.success) {
        await logisticsStore.syncLoadToCloud({ ...load, ...cancelPatch } as LoadItem).catch(() => null);
      }

      const bookingIdToCancel = booking?.id || load.assignedBookingId;
      if (bookingIdToCancel) {
        await zuggiOpsClient
          .patchAdminEntity('zuggi_bookings', bookingIdToCancel, {
            status: 'CANCELLED',
            cancellationReason: reason,
            cancelledAt: nowIso,
            cancelledBy: 'ADMIN'
          })
          .catch(() => null);
      }

      await logisticsStore.forceLiveRefresh();
      showToast(`Load ${trackingCode || load.id} cancelled — Synced across Shipper & Partner Apps.`, 'success');
      onSaved();
      onClose();
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-[2px] flex justify-end">
      <div className="bg-white w-full max-w-2xl h-full flex flex-col border-l border-slate-200 shadow-2xl">
        {/* Drawer Header */}
        <div className="px-6 py-4 bg-[#111318] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] text-slate-400">
              <span>Load Control Drawer</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-200">{load.id}</span>
              {booking?.id && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-emerald-300">{booking.id}</span>
                </>
              )}
            </div>
            <h3 className="text-base font-bold text-white truncate mt-0.5">
              {load.pickup?.city || 'Origin'} → {load.delivery?.city || 'Destination'} · {load.customerName}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={buildTransporterWhatsAppShareUrl(load)}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <WhatsAppIcon className="w-3.5 h-3.5" />
              <span>Share Load</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              aria-label="Close drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {!canEdit && (
          <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-xs font-medium text-amber-900">
            View-only access: your designation does not include Edit permission for Zuggi Dashboard.
          </div>
        )}

        {/* Drawer Form Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          {/* Security Handover PINs (Operations Support) */}
          <div className="rounded-xl bg-[#0B1120] text-white p-4 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-orange-500/20 border border-orange-400/30 flex items-center justify-center text-[#F97316]">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-extrabold tracking-tight text-white">
                    Security Handover PINs (Operations Support)
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    Share directly with verified shipper or receiver for driver handover verification
                  </p>
                </div>
              </div>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-white/10 text-orange-300 border border-white/10">
                {trackingCode}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Pickup PIN */}
              <div className="rounded-xl bg-white/5 border border-sky-400/30 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                    Pickup PIN
                  </span>
                  {load.pickedUpAt || booking?.pickedUpAt ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                      <ShieldCheck className="w-3 h-3" />
                      Verified
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200">
                      Loading Handover
                    </span>
                  )}
                </div>
                <div className="font-mono text-2xl font-black tracking-[0.25em] text-white tabular-nums">
                  {handoverPins.pickupOtp}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyHandoverPin('pickup', handoverPins.pickupOtp)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    {copiedPinKey === 'pickup' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy PIN</span>
                      </>
                    )}
                  </button>
                  <a
                    href={buildHandoverPinWhatsAppUrl({
                      kind: 'pickup',
                      pin: handoverPins.pickupOtp,
                      trackingCode,
                      pickupCity: load.pickup?.city || pickupCity || 'Pickup',
                      dropCity: load.delivery?.city || dropCity || 'Drop',
                      recipientPhone: load.customerPhone || load.pickup?.contactPhone,
                      recipientName: load.customerName || load.pickup?.contactName
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>Share PIN on WhatsApp</span>
                  </a>
                </div>
              </div>

              {/* Delivery PIN */}
              <div className="rounded-xl bg-white/5 border border-orange-400/30 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-orange-300">
                    Delivery PIN
                  </span>
                  {booking?.podVerified ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                      <ShieldCheck className="w-3 h-3" />
                      POD Verified
                    </span>
                  ) : (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-200">
                      Unloading Handover
                    </span>
                  )}
                </div>
                <div className="font-mono text-2xl font-black tracking-[0.25em] text-white tabular-nums">
                  {handoverPins.deliveryOtp}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyHandoverPin('delivery', handoverPins.deliveryOtp)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    {copiedPinKey === 'delivery' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy PIN</span>
                      </>
                    )}
                  </button>
                  <a
                    href={buildHandoverPinWhatsAppUrl({
                      kind: 'delivery',
                      pin: handoverPins.deliveryOtp,
                      trackingCode,
                      pickupCity: load.pickup?.city || pickupCity || 'Pickup',
                      dropCity: load.delivery?.city || dropCity || 'Drop',
                      recipientPhone:
                        load.receiverPhone || load.delivery?.contactPhone || load.customerPhone,
                      recipientName:
                        load.receiverName || load.delivery?.contactName || load.customerName
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold transition"
                  >
                    <WhatsAppIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>Share PIN on WhatsApp</span>
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* Section 1: Live Trip Status & Metrics */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold text-slate-900">Trip Status &amp; Dispatch Details</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Live Trip Status</label>
                <select
                  disabled={!canEdit}
                  value={controlStatus}
                  onChange={(e) => setControlStatus(e.target.value as ControlTowerLoadStatus)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold focus:outline-none focus:border-[#E83E83] disabled:bg-slate-100"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">ETA / Transit Estimate</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={etaText}
                  onChange={(e) => setEtaText(e.target.value)}
                  placeholder="e.g. Today 6:30 PM or ~6.5 hrs"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#E83E83] disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Planned Distance (km)</label>
                <input
                  type="number"
                  min={1}
                  disabled={!canEdit}
                  value={plannedDistanceKm}
                  onChange={(e) => setPlannedDistanceKm(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono tabular-nums focus:outline-none focus:border-[#E83E83] disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Freight Amount (₹)</label>
                <input
                  type="number"
                  min={0}
                  disabled={!canEdit}
                  value={freightRateInr}
                  onChange={(e) => setFreightRateInr(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono tabular-nums focus:outline-none focus:border-[#E83E83] disabled:bg-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Material / Cargo Description</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={goodsDescription}
                  onChange={(e) => setGoodsDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#E83E83] disabled:bg-slate-100"
                />
              </div>
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* Section 2: Assign / Reassign Verified Partner & Vehicle */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-slate-500" />
                <span>Assign / Reassign Verified Partner &amp; Vehicle</span>
              </h4>
              {selectedPartner && (
                <a
                  href={driverWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <WhatsAppIcon className="w-3.5 h-3.5" />
                  <span>Send Trip Details on WhatsApp</span>
                  <ExternalLink className="w-3 h-3 opacity-85" />
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Partner / Driver</label>
                <select
                  disabled={!canEdit}
                  value={selectedPartnerId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setSelectedPartnerId(nextId);
                    const autoVeh = vehicles.find(
                      (v) => v.ownerId === nextId || v.assignedDriverId === nextId
                    );
                    // Always reset vehicle selection to the new partner's vehicle (or blank) so old partner's vehicle never leaks
                    setSelectedVehicleId(autoVeh ? autoVeh.id : '');
                    if (
                      nextId &&
                      (controlStatus === 'open' || controlStatus === 'picked_up' || controlStatus === 'assigned')
                    ) {
                      setControlStatus('assigned');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#E83E83] disabled:bg-slate-100"
                >
                  <option value="">-- Unassigned --</option>
                  {sortedPartners.map((p) => {
                    const verifiedLabel =
                      p.kycStatus === 'APPROVED' || p.isVerified ? 'Verified' : p.kycStatus || 'Pending';
                    const holdWarn = p.hasUnpaidCommission ? ' [Comm. Hold]' : '';
                    return (
                      <option key={p.id} value={p.id}>
                        {p.name || p.id} ({p.phone}) · {verifiedLabel}
                        {holdWarn}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Assigned Vehicle</label>
                <select
                  disabled={!canEdit}
                  value={selectedVehicleId}
                  onChange={(e) => setSelectedVehicleId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-mono focus:outline-none focus:border-[#E83E83] disabled:bg-slate-100"
                >
                  <option value="">-- Select Vehicle --</option>
                  {partnerVehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.registrationNumber} · {v.modelName || v.category} ({v.verificationStatus})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <hr className="border-slate-200" />

          {/* Section 3: Pickup & Drop Addresses & Exact Coordinates */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-slate-500" />
                <span>Pickup (Start) &amp; Drop (Destination) Locations</span>
              </h4>
              <button
                type="button"
                onClick={() => setShowMapPicker((v) => !v)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
              >
                <Navigation className="w-3 h-3 text-[#E83E83]" />
                <span>{showMapPicker ? 'Hide Map Pin Picker' : 'Adjust Pins on Map'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pickup City</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={pickupCity}
                  onChange={(e) => setPickupCity(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Drop City</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={dropCity}
                  onChange={(e) => setDropCity(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pickup Full Address</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={pickupAddress}
                  onChange={(e) => setPickupAddress(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Drop Full Address</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={dropAddress}
                  onChange={(e) => setDropAddress(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Pickup Lat</label>
                  <input
                    type="number"
                    step="0.000001"
                    disabled={!canEdit}
                    value={pickupLat}
                    onChange={(e) => setPickupLat(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-[11px] tabular-nums disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Pickup Lng</label>
                  <input
                    type="number"
                    step="0.000001"
                    disabled={!canEdit}
                    value={pickupLng}
                    onChange={(e) => setPickupLng(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-[11px] tabular-nums disabled:bg-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Drop Lat</label>
                  <input
                    type="number"
                    step="0.000001"
                    disabled={!canEdit}
                    value={dropLat}
                    onChange={(e) => setDropLat(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-[11px] tabular-nums disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-slate-500 mb-1">Drop Lng</label>
                  <input
                    type="number"
                    step="0.000001"
                    disabled={!canEdit}
                    value={dropLng}
                    onChange={(e) => setDropLng(Number(e.target.value))}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-mono text-[11px] tabular-nums disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>

            {showMapPicker && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActivePinMode('pickup')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      activePinMode === 'pickup'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Move Pickup Pin
                  </button>
                  <button
                    type="button"
                    onClick={() => setActivePinMode('drop')}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      activePinMode === 'drop'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    Move Drop Pin
                  </button>
                </div>
                <div className="h-[240px] w-full rounded-xl overflow-hidden border border-slate-200">
                  <LiveTelemetryFallbackMap
                    pickup={{ lat: pickupLat, lng: pickupLng, city: pickupCity, address: pickupAddress }}
                    drop={{ lat: dropLat, lng: dropLng, city: dropCity, address: dropAddress }}
                    currentLocation={null}
                    pickerMode={activePinMode}
                    draggablePins={canEdit}
                    onMapClick={(lat, lng) => {
                      if (!canEdit) return;
                      void handlePinMove(activePinMode === 'drop' ? 'drop' : 'pickup', lat, lng);
                    }}
                    onPickupDragEnd={(lat, lng) => {
                      if (!canEdit) return;
                      void handlePinMove('pickup', lat, lng);
                    }}
                    onDropDragEnd={(lat, lng) => {
                      if (!canEdit) return;
                      void handlePinMove('drop', lat, lng);
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <hr className="border-slate-200" />

          {/* Section 4: Cancel Load (Mandatory Reason) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-rose-700 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Cancel Load &amp; Linked Booking</span>
              </h4>
              {canEdit && !showCancelConfirm && controlStatus !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => setShowCancelConfirm(true)}
                  className="px-3 py-1.5 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer"
                >
                  Cancel This Load
                </button>
              )}
            </div>

            {(showCancelConfirm || controlStatus === 'cancelled') && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5">
                <label className="block text-[11px] font-bold text-rose-900">
                  Mandatory Cancellation Reason <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  value={cancellationReason}
                  onChange={(e) => setCancellationReason(e.target.value)}
                  placeholder="e.g. Shipper postponed dispatch / Duplicate WhatsApp load / Truck rate mismatch"
                  className="w-full px-3 py-2 rounded-lg border border-rose-300 bg-white text-slate-900 focus:outline-none focus:border-rose-500"
                />
                {showCancelConfirm && canEdit && (
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCancelConfirm(false)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                    >
                      Keep Active
                    </button>
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={() => void handleCancelLoad()}
                      className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      {cancelling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
                      <span>Confirm Cancellation</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </form>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={!canEdit || saving}
            onClick={(e) => void handleSave(e as any)}
            className="px-5 py-2 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Save &amp; Sync Load</span>
          </button>
        </div>
      </div>
    </div>
  );
};
