import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Crosshair,
  ExternalLink,
  IndianRupee,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  Phone,
  Route,
  Search,
  ShieldCheck,
  Sparkles,
  Truck,
  UserCheck,
  UserPlus,
  X
} from 'lucide-react';
import { GoodsCategory, LoadItem, User, VehicleCategoryType } from '../../types';
import { VEHICLE_CATEGORIES } from '../../data/mockData';
import { logisticsStore } from '../../services/store';
import { generateIdempotencyKey } from '../../utils/idempotency';
import {
  GUWAHATI_DEFAULT_CENTER,
  OsmPlaceResult,
  fetchOsrmRoute,
  reverseGeocodeNominatim,
  searchPlacesPhoton
} from '../../services/osmMapService';
import { LiveTelemetryFallbackMap } from '../maps/LiveTelemetryFallbackMap';
import { showToast } from '../shared/Toast';
import {
  buildHandoverPinWhatsAppUrl,
  resolveLoadHandoverPins
} from '../../utils/handoverPins';
import {
  CUSTOMER_WHATSAPP_TEMPLATE,
  buildShipperTrackingUrl,
  buildShipperTrackingWhatsAppUrl,
  buildTransporterWhatsAppShareText,
  buildTransporterWhatsAppShareUrl,
  estimateCorridorDistanceKm,
  extractGoogleMapsLinks,
  extractLatLngFromText,
  inferGoodsCategory,
  normalizeIndianPhone10,
  parseWhatsAppLoadMessage,
  resolveHubCoordinates,
  resolveLoadTrackingCode
} from '../../utils/whatsappLoadHelper';

interface AdminWhatsAppLoadModalProps {
  isOpen: boolean;
  existingUsers: User[];
  initialCustomer?: { name: string; phone: string } | null;
  onClose: () => void;
  onLoadCreated: (load: LoadItem, createdCustomer?: User) => void;
}

const DEFAULT_DROP_CENTER = { lat: 24.8333, lng: 92.7789 }; // Silchar fallback

const GOODS_CATEGORY_OPTIONS: Array<{ value: GoodsCategory; label: string }> = [
  { value: 'general_freight', label: 'General Commercial Freight' },
  { value: 'tea_packaged_bulk', label: 'Tea (Packaged / Bulk)' },
  { value: 'building_materials_cement', label: 'Cement, Steel & Building Materials' },
  { value: 'agricultural_produce', label: 'Agricultural Produce & Spices' },
  { value: 'fmcg_groceries', label: 'FMCG & Wholesale Groceries' },
  { value: 'timber_bamboo', label: 'Timber & Bamboo' },
  { value: 'hardware_machinery', label: 'Hardware & Industrial Machinery' },
  { value: 'pharmaceuticals', label: 'Pharmaceuticals & Medical' },
  { value: 'ecommerce_parcels', label: 'E-Commerce Parcels & Cartons' },
  { value: 'textiles_garments', label: 'Textiles & Garments' },
  { value: 'petroleum_chemicals_safe', label: 'Industrial Chemicals / Lubricants' },
  { value: 'household_shifting', label: 'Household & Furniture Shifting' }
];

const PAYMENT_TERM_PRESETS = [
  '80% Advance / 20% on POD',
  'Direct Settlement / To-Pay on Delivery',
  '50% Advance / 50% on POD',
  '100% on Delivery (To-Pay)',
  '100% Advance before Loading',
  '15 Days Credit (Verified Shipper)'
];

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted iframe contexts
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const AdminWhatsAppLoadModal: React.FC<AdminWhatsAppLoadModalProps> = ({
  isOpen,
  existingUsers,
  initialCustomer = null,
  onClose,
  onLoadCreated
}) => {
  const [rawWhatsAppText, setRawWhatsAppText] = useState('');
  const [parsedBadges, setParsedBadges] = useState<string[]>([]);
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const [copiedShareText, setCopiedShareText] = useState(false);
  const [copiedTrackingId, setCopiedTrackingId] = useState(false);
  const [copiedTrackUrl, setCopiedTrackUrl] = useState(false);

  // Editable Customer & Load Fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [pickupCity, setPickupCity] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [pickupState, setPickupState] = useState('Assam');
  const [pickupPincode, setPickupPincode] = useState('781001');
  const [pickupMapsLink, setPickupMapsLink] = useState('');
  const [pickupLat, setPickupLat] = useState<number>(GUWAHATI_DEFAULT_CENTER.lat);
  const [pickupLng, setPickupLng] = useState<number>(GUWAHATI_DEFAULT_CENTER.lng);
  const [pickupPinSet, setPickupPinSet] = useState(false);

  const [dropCity, setDropCity] = useState('');
  const [dropAddress, setDropAddress] = useState('');
  const [dropState, setDropState] = useState('Assam');
  const [dropPincode, setDropPincode] = useState('788001');
  const [dropMapsLink, setDropMapsLink] = useState('');
  const [dropLat, setDropLat] = useState<number>(DEFAULT_DROP_CENTER.lat);
  const [dropLng, setDropLng] = useState<number>(DEFAULT_DROP_CENTER.lng);
  const [dropPinSet, setDropPinSet] = useState(false);

  const [material, setMaterial] = useState('');
  const [goodsCategory, setGoodsCategory] = useState<GoodsCategory>('general_freight');
  const [weightTons, setWeightTons] = useState('');
  const [vehicleCategory, setVehicleCategory] = useState<VehicleCategoryType>('eicher_17ft');
  const [freightRateInr, setFreightRateInr] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('80% Advance / 20% on POD');
  const [notifyDrivers, setNotifyDrivers] = useState(true);

  // Interactive Map Pin Picker State
  const [activeMapPin, setActiveMapPin] = useState<'pickup' | 'drop' | 'preview'>('pickup');
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [mapSearchResults, setMapSearchResults] = useState<OsmPlaceResult[]>([]);
  const [isSearchingPlaces, setIsSearchingPlaces] = useState(false);
  const [isReverseGeocoding, setIsReverseGeocoding] = useState(false);
  const [flyToTarget, setFlyToTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);
  const [fitBoundsSeq, setFitBoundsSeq] = useState(0);
  const [routeCoords, setRouteCoords] = useState<Array<[number, number]>>([]);
  const [routeDistanceKm, setRouteDistanceKm] = useState<number | null>(null);
  const [routeDurationMins, setRouteDurationMins] = useState<number | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const [formError, setFormError] = useState('');
  const [createdResult, setCreatedResult] = useState<{
    load: LoadItem;
    customer: User;
    wasNewCustomer: boolean;
  } | null>(null);

  const cleanPhone10 = useMemo(() => normalizeIndianPhone10(customerPhone), [customerPhone]);

  useEffect(() => {
    if (isOpen) {
      isSubmittingRef.current = false;
      setSubmitting(false);
      idempotencyKeyRef.current = generateIdempotencyKey();
      if (initialCustomer) {
        if (initialCustomer.name) setCustomerName(initialCustomer.name);
        if (initialCustomer.phone) setCustomerPhone(initialCustomer.phone);
      }
    }
  }, [isOpen, initialCustomer]);

  const matchedExistingCustomer = useMemo(() => {
    if (!cleanPhone10) return null;
    const allUsers = [...existingUsers, ...logisticsStore.getUsers()];
    return (
      allUsers.find((u) => {
        const u10 = normalizeIndianPhone10(u.phone);
        return u10 === cleanPhone10;
      }) || null
    );
  }, [cleanPhone10, existingUsers]);

  // Debounced Photon autocomplete search for the map picker
  useEffect(() => {
    if (!isOpen) return;
    const q = mapSearchQuery.trim();
    if (q.length < 2) {
      setMapSearchResults([]);
      setIsSearchingPlaces(false);
      return;
    }

    // If admin pasted raw "lat, lng" or a Google Maps URL with coordinates, skip Photon text search
    const directCoord = extractLatLngFromText(q);
    if (directCoord) {
      setMapSearchResults([]);
      setIsSearchingPlaces(false);
      return;
    }

    const timer = window.setTimeout(async () => {
      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      setIsSearchingPlaces(true);
      try {
        const bias =
          activeMapPin === 'drop'
            ? { lat: dropLat, lon: dropLng }
            : { lat: pickupLat, lon: pickupLng };
        const hits = await searchPlacesPhoton(q, {
          lat: bias.lat,
          lon: bias.lon,
          limit: 6,
          signal: ctrl.signal
        });
        if (!ctrl.signal.aborted) {
          setMapSearchResults(hits);
        }
      } catch {
        if (!ctrl.signal.aborted) setMapSearchResults([]);
      } finally {
        if (!ctrl.signal.aborted) setIsSearchingPlaces(false);
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isOpen, mapSearchQuery, activeMapPin, pickupLat, pickupLng, dropLat, dropLng]);

  // Compute live OSRM road route whenever both pins are placed or moved
  useEffect(() => {
    if (!isOpen || createdResult) return;
    if (!pickupPinSet && !dropPinSet) {
      setRouteCoords([]);
      setRouteDistanceKm(null);
      setRouteDurationMins(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetchOsrmRoute(
          { lat: pickupLat, lng: pickupLng },
          { lat: dropLat, lng: dropLng }
        );
        if (!cancelled) {
          setRouteCoords(res.coordinates);
          setRouteDistanceKm(res.distanceKm);
          setRouteDurationMins(res.durationMins);
        }
      } catch {
        if (!cancelled) {
          setRouteCoords([]);
          setRouteDistanceKm(
            estimateCorridorDistanceKm(
              { lat: pickupLat, lng: pickupLng },
              { lat: dropLat, lng: dropLng }
            )
          );
          setRouteDurationMins(null);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [isOpen, createdResult, pickupLat, pickupLng, dropLat, dropLng, pickupPinSet, dropPinSet]);

  if (!isOpen) return null;

  const triggerFlyTo = (lat: number, lng: number, zoom = 14) => {
    setFlyToTarget({ lat, lng, zoom, seq: Date.now() + Math.random() });
  };

  const applyPinCoordinates = async (
    target: 'pickup' | 'drop',
    lat: number,
    lng: number,
    options?: { shouldReverseGeocode?: boolean; zoom?: number; overwriteAddress?: boolean }
  ) => {
    const cleanLat = Number(lat.toFixed(6));
    const cleanLng = Number(lng.toFixed(6));

    if (target === 'pickup') {
      setPickupLat(cleanLat);
      setPickupLng(cleanLng);
      setPickupPinSet(true);
    } else {
      setDropLat(cleanLat);
      setDropLng(cleanLng);
      setDropPinSet(true);
    }

    if (options?.zoom) {
      triggerFlyTo(cleanLat, cleanLng, options.zoom);
    }

    if (options?.shouldReverseGeocode) {
      setIsReverseGeocoding(true);
      try {
        const rev = await reverseGeocodeNominatim(cleanLat, cleanLng);
        if (target === 'pickup') {
          if (rev.city) setPickupCity((prev) => (options.overwriteAddress || !prev.trim() ? rev.city : prev));
          if (rev.formatted_address) {
            setPickupAddress((prev) =>
              options.overwriteAddress || !prev.trim() ? rev.formatted_address : prev
            );
          }
          if (rev.state) setPickupState(rev.state);
          if (rev.pincode) setPickupPincode(rev.pincode);
        } else {
          if (rev.city) setDropCity((prev) => (options.overwriteAddress || !prev.trim() ? rev.city : prev));
          if (rev.formatted_address) {
            setDropAddress((prev) =>
              options.overwriteAddress || !prev.trim() ? rev.formatted_address : prev
            );
          }
          if (rev.state) setDropState(rev.state);
          if (rev.pincode) setDropPincode(rev.pincode);
        }
      } catch {
        // Keep coordinates even if reverse geocode fails
      } finally {
        setIsReverseGeocoding(false);
      }
    }
  };

  const handleSelectPlaceSuggestion = (place: OsmPlaceResult) => {
    const target = activeMapPin === 'drop' ? 'drop' : 'pickup';
    if (target === 'pickup') {
      setPickupLat(place.lat);
      setPickupLng(place.lng);
      setPickupPinSet(true);
      setPickupCity(place.city || place.label.split(',')[0] || pickupCity);
      setPickupAddress(place.address || place.label);
      if (place.state) setPickupState(place.state);
      if (place.pincode) setPickupPincode(place.pincode);
    } else {
      setDropLat(place.lat);
      setDropLng(place.lng);
      setDropPinSet(true);
      setDropCity(place.city || place.label.split(',')[0] || dropCity);
      setDropAddress(place.address || place.label);
      if (place.state) setDropState(place.state);
      if (place.pincode) setDropPincode(place.pincode);
    }
    setMapSearchQuery('');
    setMapSearchResults([]);
    triggerFlyTo(place.lat, place.lng, 15);
    showToast(
      `${target === 'pickup' ? 'Pickup' : 'Drop'} pin set to ${place.label}`,
      'success'
    );
  };

  const handleApplyDirectCoordOrLink = async () => {
    const raw = mapSearchQuery.trim();
    if (!raw) return;
    const target = activeMapPin === 'drop' ? 'drop' : 'pickup';
    const links = extractGoogleMapsLinks(raw);
    if (links[0]) {
      if (target === 'pickup') setPickupMapsLink(links[0]);
      else setDropMapsLink(links[0]);
    }

    const coord = extractLatLngFromText(raw);
    if (coord) {
      setMapSearchQuery('');
      setMapSearchResults([]);
      await applyPinCoordinates(target, coord.lat, coord.lng, {
        shouldReverseGeocode: true,
        zoom: 15,
        overwriteAddress: true
      });
      showToast(
        `${target === 'pickup' ? 'Pickup' : 'Drop'} GPS pin locked (${coord.lat.toFixed(5)}, ${coord.lng.toFixed(5)})`,
        'success'
      );
      return;
    }

    // Otherwise run an immediate Photon search & pick top hit
    setIsSearchingPlaces(true);
    try {
      const hits = await searchPlacesPhoton(raw, { limit: 4 });
      if (hits.length > 0) {
        setMapSearchResults(hits);
        handleSelectPlaceSuggestion(hits[0]);
      } else {
        showToast('Location not found. Try a nearby landmark or click directly on the map.', 'info');
      }
    } finally {
      setIsSearchingPlaces(false);
    }
  };

  const handleLocateAddressOnMap = async (target: 'pickup' | 'drop') => {
    const rawAddr = target === 'pickup' ? pickupAddress : dropAddress;
    const rawCity = target === 'pickup' ? pickupCity : dropCity;
    const rawLink = target === 'pickup' ? pickupMapsLink : dropMapsLink;
    const combined = `${rawAddr} ${rawLink}`.trim();

    const coord = extractLatLngFromText(combined);
    if (coord) {
      setActiveMapPin(target);
      await applyPinCoordinates(target, coord.lat, coord.lng, {
        shouldReverseGeocode: !rawAddr.trim(),
        zoom: 15,
        overwriteAddress: false
      });
      showToast(
        `Extracted ${target} GPS pin (${coord.lat.toFixed(5)}, ${coord.lng.toFixed(5)})`,
        'success'
      );
      return;
    }

    const query = rawAddr.trim() || rawCity.trim();
    if (!query) {
      showToast(`Enter a ${target} city or address first.`, 'info');
      return;
    }

    setActiveMapPin(target);
    setIsSearchingPlaces(true);
    try {
      const hits = await searchPlacesPhoton(query, { limit: 1 });
      if (hits[0]) {
        const hit = hits[0];
        if (target === 'pickup') {
          setPickupLat(hit.lat);
          setPickupLng(hit.lng);
          setPickupPinSet(true);
          if (!pickupCity.trim()) setPickupCity(hit.city);
          if (hit.state) setPickupState(hit.state);
          if (hit.pincode) setPickupPincode(hit.pincode);
        } else {
          setDropLat(hit.lat);
          setDropLng(hit.lng);
          setDropPinSet(true);
          if (!dropCity.trim()) setDropCity(hit.city);
          if (hit.state) setDropState(hit.state);
          if (hit.pincode) setDropPincode(hit.pincode);
        }
        triggerFlyTo(hit.lat, hit.lng, 14);
        showToast(`${target === 'pickup' ? 'Pickup' : 'Drop'} pin moved to ${hit.label}`, 'success');
      } else {
        const hub = resolveHubCoordinates(query);
        await applyPinCoordinates(target, hub.lat, hub.lng, { zoom: 12 });
        showToast(`Centered ${target} pin near ${hub.city}. Drag the pin to refine.`, 'info');
      }
    } finally {
      setIsSearchingPlaces(false);
    }
  };

  const resetForm = () => {
    setRawWhatsAppText('');
    setParsedBadges([]);
    setCustomerName('');
    setCustomerPhone('');
    setPickupCity('');
    setPickupAddress('');
    setPickupState('Assam');
    setPickupPincode('781001');
    setPickupMapsLink('');
    setPickupLat(GUWAHATI_DEFAULT_CENTER.lat);
    setPickupLng(GUWAHATI_DEFAULT_CENTER.lng);
    setPickupPinSet(false);
    setDropCity('');
    setDropAddress('');
    setDropState('Assam');
    setDropPincode('788001');
    setDropMapsLink('');
    setDropLat(DEFAULT_DROP_CENTER.lat);
    setDropLng(DEFAULT_DROP_CENTER.lng);
    setDropPinSet(false);
    setActiveMapPin('pickup');
    setMapSearchQuery('');
    setMapSearchResults([]);
    setRouteCoords([]);
    setRouteDistanceKm(null);
    setRouteDurationMins(null);
    setMaterial('');
    setGoodsCategory('general_freight');
    setWeightTons('');
    setVehicleCategory('eicher_17ft');
    setFreightRateInr('');
    setPaymentTerms('80% Advance / 20% on POD');
    setNotifyDrivers(true);
    setFormError('');
    setCreatedResult(null);
    setCopiedShareText(false);
    setCopiedTrackingId(false);
    setCopiedTrackUrl(false);
    isSubmittingRef.current = false;
    setSubmitting(false);
    idempotencyKeyRef.current = generateIdempotencyKey();
  };

  const handleCopyCustomerTemplate = async () => {
    const ok = await copyTextSafely(CUSTOMER_WHATSAPP_TEMPLATE);
    if (ok) {
      setCopiedTemplate(true);
      showToast('Customer WhatsApp load template copied!', 'success');
      setTimeout(() => setCopiedTemplate(false), 2500);
    } else {
      showToast('Could not access clipboard. Please copy manually.', 'error');
    }
  };

  const handleAutoFill = async () => {
    if (!rawWhatsAppText.trim()) {
      showToast('Paste a WhatsApp message first to auto-fill the form.', 'info');
      return;
    }
    const parsed = parseWhatsAppLoadMessage(rawWhatsAppText);
    if (parsed.customerName) setCustomerName(parsed.customerName);
    if (parsed.customerPhone) setCustomerPhone(parsed.customerPhone);
    if (parsed.pickupCity) setPickupCity(parsed.pickupCity);
    if (parsed.pickupAddress) setPickupAddress(parsed.pickupAddress);
    if (parsed.pickupMapsLink) setPickupMapsLink(parsed.pickupMapsLink);
    if (parsed.dropCity) setDropCity(parsed.dropCity);
    if (parsed.dropAddress) setDropAddress(parsed.dropAddress);
    if (parsed.dropMapsLink) setDropMapsLink(parsed.dropMapsLink);
    if (parsed.material) setMaterial(parsed.material);
    setGoodsCategory(parsed.goodsCategory);
    if (parsed.weightTons) setWeightTons(parsed.weightTons);
    if (parsed.vehicleCategory) setVehicleCategory(parsed.vehicleCategory);
    if (parsed.freightRateInr) setFreightRateInr(parsed.freightRateInr);
    if (parsed.paymentTerms) setPaymentTerms(parsed.paymentTerms);

    setParsedBadges(parsed.matchedFields);
    setFormError('');

    // Auto-pin pickup & drop coordinates on the interactive map
    let pinnedAny = false;
    if (parsed.pickupLat !== undefined && parsed.pickupLng !== undefined) {
      pinnedAny = true;
      await applyPinCoordinates('pickup', parsed.pickupLat, parsed.pickupLng, {
        shouldReverseGeocode: !parsed.pickupAddress,
        overwriteAddress: !parsed.pickupAddress
      });
    } else if (parsed.pickupAddress || parsed.pickupCity) {
      const q = parsed.pickupAddress || parsed.pickupCity;
      try {
        const hits = await searchPlacesPhoton(q, { limit: 1 });
        if (hits[0]) {
          pinnedAny = true;
          setPickupLat(hits[0].lat);
          setPickupLng(hits[0].lng);
          setPickupPinSet(true);
          if (hits[0].state) setPickupState(hits[0].state);
          if (hits[0].pincode) setPickupPincode(hits[0].pincode);
        } else {
          const hub = resolveHubCoordinates(q);
          pinnedAny = true;
          setPickupLat(hub.lat);
          setPickupLng(hub.lng);
          setPickupState(hub.state);
          setPickupPincode(hub.pincode);
          setPickupPinSet(true);
        }
      } catch {
        const hub = resolveHubCoordinates(q);
        pinnedAny = true;
        setPickupLat(hub.lat);
        setPickupLng(hub.lng);
        setPickupState(hub.state);
        setPickupPincode(hub.pincode);
        setPickupPinSet(true);
      }
    }

    if (parsed.dropLat !== undefined && parsed.dropLng !== undefined) {
      pinnedAny = true;
      await applyPinCoordinates('drop', parsed.dropLat, parsed.dropLng, {
        shouldReverseGeocode: !parsed.dropAddress,
        overwriteAddress: !parsed.dropAddress
      });
    } else if (parsed.dropAddress || parsed.dropCity) {
      const q = parsed.dropAddress || parsed.dropCity;
      try {
        const hits = await searchPlacesPhoton(q, { limit: 1 });
        if (hits[0]) {
          pinnedAny = true;
          setDropLat(hits[0].lat);
          setDropLng(hits[0].lng);
          setDropPinSet(true);
          if (hits[0].state) setDropState(hits[0].state);
          if (hits[0].pincode) setDropPincode(hits[0].pincode);
        } else {
          const hub = resolveHubCoordinates(q);
          pinnedAny = true;
          setDropLat(hub.lat);
          setDropLng(hub.lng);
          setDropState(hub.state);
          setDropPincode(hub.pincode);
          setDropPinSet(true);
        }
      } catch {
        const hub = resolveHubCoordinates(q);
        pinnedAny = true;
        setDropLat(hub.lat);
        setDropLng(hub.lng);
        setDropState(hub.state);
        setDropPincode(hub.pincode);
        setDropPinSet(true);
      }
    }

    if (pinnedAny) {
      setFitBoundsSeq((prev) => prev + 1);
    }

    if (parsed.matchedFields.length > 0) {
      showToast(
        `Auto-filled ${parsed.matchedFields.length} field(s) & updated map pins. Drag pins to fine-tune.`,
        'success'
      );
    } else {
      showToast('Could not detect structured fields. Please fill the editable fields below.', 'info');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || submitting) return;
    setFormError('');

    const phone10 = normalizeIndianPhone10(customerPhone);
    if (!phone10) {
      setFormError('Please enter a valid 10-digit Indian mobile number for the customer.');
      return;
    }
    const cleanPickupCity = pickupCity.trim();
    const cleanDropCity = dropCity.trim();
    if (!cleanPickupCity || !cleanDropCity) {
      setFormError('Both Pickup City and Drop City are required.');
      return;
    }
    const cleanMaterial = material.trim();
    if (!cleanMaterial) {
      setFormError('Please specify the material / cargo description.');
      return;
    }
    const parsedTons = parseFloat(weightTons);
    if (!Number.isFinite(parsedTons) || parsedTons <= 0) {
      setFormError('Please enter a valid cargo weight in tons (e.g. 6.5).');
      return;
    }

    const parsedRate = freightRateInr.trim() ? Math.round(parseFloat(freightRateInr.replace(/,/g, ''))) : 0;
    const validRate = Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : undefined;

    // Synchronous ref lock prevents double-clicks, Enter-key repeats, and re-render races
    isSubmittingRef.current = true;
    setSubmitting(true);
    try {
      const pickupHubFallback = resolveHubCoordinates(pickupAddress || cleanPickupCity);
      const dropHubFallback = resolveHubCoordinates(dropAddress || cleanDropCity);

      // Use exact confirmed map pin coordinates when placed, else fallback hub coordinates
      const finalPickupLat = Number((pickupPinSet ? pickupLat : pickupHubFallback.lat).toFixed(6));
      const finalPickupLng = Number((pickupPinSet ? pickupLng : pickupHubFallback.lng).toFixed(6));
      const finalDropLat = Number((dropPinSet ? dropLat : dropHubFallback.lat).toFixed(6));
      const finalDropLng = Number((dropPinSet ? dropLng : dropHubFallback.lng).toFixed(6));
      const finalPickupState = pickupState.trim() || pickupHubFallback.state;
      const finalDropState = dropState.trim() || dropHubFallback.state;
      const finalPickupPincode = pickupPincode.trim() || pickupHubFallback.pincode;
      const finalDropPincode = dropPincode.trim() || dropHubFallback.pincode;
      const fullPickupAddress = pickupAddress.trim() || `${cleanPickupCity}, ${finalPickupState}`;
      const fullDropAddress = dropAddress.trim() || `${cleanDropCity}, ${finalDropState}`;
      const nowIso = new Date().toISOString();

      // 1. Reuse existing customer by 10-digit phone OR auto-create & sync new customer to zuggi_users
      let customerRecord: User | null = matchedExistingCustomer;
      let wasNewCustomer = false;

      if (!customerRecord) {
        wasNewCustomer = true;
        const resolvedName = customerName.trim() || `Customer ${phone10.slice(-4)}`;
        customerRecord = {
          id: `usr_${phone10}`,
          name: resolvedName,
          phone: `+91 ${phone10}`,
          email: `${phone10}@zuggi.in`,
          role: 'customer',
          city: cleanPickupCity || pickupHubFallback.city,
          state: finalPickupState,
          isVerified: true,
          kycStatus: 'APPROVED',
          kyc_status: 'approved',
          createdAt: nowIso,
          created_at: nowIso
        };

        const userSync = await logisticsStore.saveUserAndSync(customerRecord, { silent: true });
        if (!userSync.ok) {
          const msg = userSync.message || 'Failed to sync auto-created customer to zuggi_users.';
          console.error('[AdminWhatsAppLoad] Failed to create customer in Supabase:', userSync);
          setFormError(`Customer creation failed: ${msg}`);
          showToast(`Customer sync error: ${msg}`, 'error');
          setSubmitting(false);
          return;
        }
      }

      const effectiveCustomerName = customerName.trim() || customerRecord.name || `Customer ${phone10.slice(-4)}`;
      const distanceKm =
        routeDistanceKm && routeDistanceKm > 0
          ? Math.round(routeDistanceKm)
          : estimateCorridorDistanceKm(
              { lat: finalPickupLat, lng: finalPickupLng },
              { lat: finalDropLat, lng: finalDropLng }
            );
      const estimatedHours =
        routeDurationMins && routeDurationMins > 0
          ? Math.max(1, Math.round((routeDurationMins / 60) * 10) / 10)
          : Math.max(2, Math.round((distanceKm / 42) * 10) / 10);
      const weightKg = Math.round(parsedTons * 1000);
      const pickupDateTime = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 16);
      const expectedDeliveryDateTime = new Date(
        Date.now() + (estimatedHours + 6) * 60 * 60 * 1000
      )
        .toISOString()
        .slice(0, 16);

      // 2. Single source of truth: create load exclusively via idempotent POST /api/loads
      const loadSync = await logisticsStore.createLoadViaApi(
        {
          customerId: customerRecord.id,
          customerName: effectiveCustomerName,
          customerPhone: customerRecord.phone || `+91 ${phone10}`,
          customerCompany: customerRecord.businessName || '',
          customerGstin: customerRecord.gstin || '',
          pickup: {
            address: fullPickupAddress,
            city: cleanPickupCity,
            district: cleanPickupCity,
            state: finalPickupState,
            pincode: finalPickupPincode,
            lat: finalPickupLat,
            lng: finalPickupLng,
            contactName: effectiveCustomerName,
            contactPhone: `+91 ${phone10}`
          },
          delivery: {
            address: fullDropAddress,
            city: cleanDropCity,
            district: cleanDropCity,
            state: finalDropState,
            pincode: finalDropPincode,
            lat: finalDropLat,
            lng: finalDropLng,
            contactName: effectiveCustomerName,
            contactPhone: `+91 ${phone10}`
          },
          pickupLat: finalPickupLat,
          pickupLng: finalPickupLng,
          dropLat: finalDropLat,
          dropLng: finalDropLng,
          pickupMapsLink:
            pickupMapsLink.trim() ||
            `https://www.google.com/maps/search/?api=1&query=${finalPickupLat},${finalPickupLng}`,
          dropMapsLink:
            dropMapsLink.trim() ||
            `https://www.google.com/maps/search/?api=1&query=${finalDropLat},${finalDropLng}`,
          receiverName: effectiveCustomerName,
          receiverPhone: `+91 ${phone10}`,
          pickupDateTime,
          expectedDeliveryDateTime,
          goodsCategory,
          goodsDescription: cleanMaterial,
          weightKg,
          packageCount: Math.max(1, Math.round(parsedTons)),
          declaredValueInr: Math.max(25000, Math.round(parsedTons * 15000)),
          requiredVehicleCategory: vehicleCategory,
          requiredBodyType:
            vehicleCategory === 'container_32ft'
              ? 'closed_container'
              : vehicleCategory === 'reefer_cold_chain'
              ? 'refrigerated'
              : 'open',
          loadType: 'full_load',
          specialRequirements: {
            fragile: false,
            coveredTruck: vehicleCategory === 'container_32ft',
            refrigerationNeeded: vehicleCategory === 'reefer_cold_chain',
            loadingHelpersNeeded: 0,
            unloadingHelpersNeeded: 0,
            eWayBillAvailable: false
          },
          pricingMode: validRate ? 'shipper_budget' : 'bidding',
          targetBudgetInr: validRate,
          estimatedDistanceKm: distanceKm,
          estimatedDurationHours: estimatedHours,
          postedByAdmin: true,
          paymentTerms: paymentTerms.trim() || '80% Advance / 20% on POD'
        },
        {
          idempotencyKey: idempotencyKeyRef.current,
          skipDriverPush: !notifyDrivers
        }
      );

      if (!loadSync.ok || !loadSync.load) {
        const msg = loadSync.message || 'Failed to sync load to zuggi_loads.';
        console.error('[AdminWhatsAppLoad] Failed to create load via POST /api/loads:', loadSync);
        setFormError(`Load database sync failed: ${msg}`);
        showToast(`Load sync error: ${msg}`, 'error');
        return;
      }

      const newLoad: LoadItem = {
        ...loadSync.load,
        trackingCode: resolveLoadTrackingCode(loadSync.load)
      };

      showToast(
        wasNewCustomer
          ? `Customer created & Load ${newLoad.trackingCode} synced with exact GPS pins!`
          : `Load ${newLoad.trackingCode} linked to ${effectiveCustomerName} with exact GPS pins!`,
        'success'
      );

      setCreatedResult({
        load: newLoad,
        customer: customerRecord,
        wasNewCustomer
      });
      onLoadCreated(newLoad, wasNewCustomer ? customerRecord : undefined);
    } catch (err: any) {
      const msg = err?.message || 'Unexpected error creating load.';
      console.error('[AdminWhatsAppLoad] Error:', err);
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      isSubmittingRef.current = false;
      setSubmitting(false);
    }
  };

  const createdTrackingCode = createdResult ? resolveLoadTrackingCode(createdResult.load) : '';
  const createdHandoverPins = createdResult ? resolveLoadHandoverPins(createdResult.load) : null;
  const shipperTrackUrl = createdResult ? buildShipperTrackingUrl(createdResult.load) : '';
  const shipperWhatsAppTrackUrl = createdResult ? buildShipperTrackingWhatsAppUrl(createdResult.load) : '#';
  const shareText = createdResult ? buildTransporterWhatsAppShareText(createdResult.load) : '';
  const shareUrl = createdResult ? buildTransporterWhatsAppShareUrl(createdResult.load) : '#';

  const handleCopyTrackingId = async () => {
    if (!createdTrackingCode) return;
    const ok = await copyTextSafely(createdTrackingCode);
    if (ok) {
      setCopiedTrackingId(true);
      showToast(`Tracking ID ${createdTrackingCode} copied!`, 'success');
      setTimeout(() => setCopiedTrackingId(false), 2500);
    } else {
      showToast('Failed to copy Tracking ID.', 'error');
    }
  };

  const handleCopyTrackLink = async () => {
    if (!shipperTrackUrl) return;
    const ok = await copyTextSafely(shipperTrackUrl);
    if (ok) {
      setCopiedTrackUrl(true);
      showToast('Direct shipper tracking link copied!', 'success');
      setTimeout(() => setCopiedTrackUrl(false), 2500);
    } else {
      showToast('Failed to copy tracking link.', 'error');
    }
  };

  const handleCopyShareMessage = async () => {
    if (!shareText) return;
    const ok = await copyTextSafely(shareText);
    if (ok) {
      setCopiedShareText(true);
      showToast('Transporter WhatsApp group message copied!', 'success');
      setTimeout(() => setCopiedShareText(false), 2500);
    } else {
      showToast('Failed to copy message.', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-[105] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-[#E6DCE4] shadow-2xl w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-[#171318] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-300 block">
                Admin Concierge Dispatch · WhatsApp Desk + Exact GPS Pin
              </span>
              <h2 className="text-base font-black tracking-tight">
                {createdResult
                  ? 'Load Published — Share to WhatsApp Groups'
                  : 'Post Load from WhatsApp (On Behalf of Customer)'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForm();
              onClose();
            }}
            className="p-2 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="overflow-y-auto p-5 space-y-5 text-xs">
          {createdResult ? (
            /* STEP 2: LOAD CREATED CONFIRMATION + 1-CLICK SHIPPER WHATSAPP TRACKING & TRANSPORTER SHARE */
            <div className="space-y-4">
              <div className="p-4 sm:p-5 rounded-2xl bg-[#0B1120] text-white border border-slate-800 space-y-4 shadow-md">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
                        Load Created Confirmation · Linked to {createdResult.customer.phone}
                      </span>
                      <h3 className="text-base sm:text-lg font-black text-white mt-0.5">
                        Tracking ID:{' '}
                        <span className="font-mono text-[#F97316]">{createdTrackingCode}</span>
                      </h3>
                      <p className="text-xs text-slate-300 mt-0.5">
                        Synced to <span className="font-mono">zuggi_loads</span>
                        {notifyDrivers ? ' and live driver push alerts triggered.' : '.'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                      createdResult.wasNewCustomer
                        ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/40'
                        : 'bg-white/10 text-white border border-white/15'
                    }`}
                  >
                    {createdResult.wasNewCustomer ? (
                      <>
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>New Customer Created ({createdResult.customer.name})</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Linked to {createdResult.customer.name}</span>
                      </>
                    )}
                  </span>
                </div>

                {/* Auto-Generated Pickup & Delivery Security Handover PINs */}
                {createdHandoverPins && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-3 rounded-xl bg-white/5 border border-sky-400/30 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300 block">
                          Pickup PIN (Loading)
                        </span>
                        <span className="font-mono text-xl font-black tracking-[0.22em] text-white">
                          {createdHandoverPins.pickupOtp}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyTextSafely(createdHandoverPins.pickupOtp);
                            if (ok) showToast(`Pickup PIN (${createdHandoverPins.pickupOtp}) copied!`, 'success');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Copy
                        </button>
                        <a
                          href={buildHandoverPinWhatsAppUrl({
                            kind: 'pickup',
                            pin: createdHandoverPins.pickupOtp,
                            trackingCode: createdTrackingCode,
                            pickupCity: createdResult.load.pickup?.city || 'Pickup',
                            dropCity: createdResult.load.delivery?.city || 'Drop',
                            recipientPhone: createdResult.customer.phone,
                            recipientName: createdResult.customer.name
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                        >
                          WhatsApp
                        </a>
                      </div>
                    </div>

                    <div className="p-3 rounded-xl bg-white/5 border border-orange-400/30 flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-orange-300 block">
                          Delivery PIN (Unloading)
                        </span>
                        <span className="font-mono text-xl font-black tracking-[0.22em] text-white">
                          {createdHandoverPins.deliveryOtp}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await copyTextSafely(createdHandoverPins.deliveryOtp);
                            if (ok) showToast(`Delivery PIN (${createdHandoverPins.deliveryOtp}) copied!`, 'success');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Copy
                        </button>
                        <a
                          href={buildHandoverPinWhatsAppUrl({
                            kind: 'delivery',
                            pin: createdHandoverPins.deliveryOtp,
                            trackingCode: createdTrackingCode,
                            pickupCity: createdResult.load.pickup?.city || 'Pickup',
                            dropCity: createdResult.load.delivery?.city || 'Drop',
                            recipientPhone:
                              createdResult.load.receiverPhone || createdResult.customer.phone,
                            recipientName:
                              createdResult.load.receiverName || createdResult.customer.name
                          })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold"
                        >
                          WhatsApp
                        </a>
                      </div>
                    </div>
                  </div>
                )}

                {/* Direct Tracking URL Strip */}
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Shipper Direct Live Tracking Link
                    </span>
                    <span className="font-mono text-xs text-emerald-300 break-all">
                      {shipperTrackUrl}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyTrackLink()}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedTrackUrl ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Link Copied</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Primary Shipper Tracking Actions */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <a
                    href={shipperWhatsAppTrackUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-xs sm:text-sm inline-flex items-center gap-2 shadow-md shadow-emerald-950/40 transition"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Send Tracking Link on WhatsApp</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-85" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyTrackingId()}
                    className="min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white font-bold text-xs sm:text-sm inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    {copiedTrackingId ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span>Copied {createdTrackingCode}</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4 text-slate-300" />
                        <span>Copy Tracking ID</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Structured Summary Card */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-[#F8F6F8] border border-[#E6DCE4]">
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Route</span>
                  <span className="font-extrabold text-[#171318] block mt-0.5">
                    {createdResult.load.pickup.city} → {createdResult.load.delivery.city}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Material &amp; Weight</span>
                  <span className="font-extrabold text-[#171318] block mt-0.5">
                    {createdResult.load.goodsDescription} ·{' '}
                    {(createdResult.load.weightKg / 1000).toFixed(2).replace(/\.00$/, '')}T
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Truck Type</span>
                  <span className="font-extrabold text-[#171318] block mt-0.5">
                    {VEHICLE_CATEGORIES.find((v) => v.id === createdResult.load.requiredVehicleCategory)?.name ||
                      createdResult.load.requiredVehicleCategory}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Freight Offer</span>
                  <span className="font-mono font-black text-emerald-700 block mt-0.5">
                    {createdResult.load.targetBudgetInr
                      ? `₹${createdResult.load.targetBudgetInr.toLocaleString('en-IN')}`
                      : 'Open for Bids'}
                  </span>
                </div>
              </div>

              {/* Saved GPS Coordinates Confirmation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-emerald-800 block">
                      Pickup GPS Saved for Driver Navigation
                    </span>
                    <span className="font-mono text-[11px] font-bold text-[#171318]">
                      {(createdResult.load.pickupLat ?? createdResult.load.pickup.lat).toFixed(5)},{' '}
                      {(createdResult.load.pickupLng ?? createdResult.load.pickup.lng).toFixed(5)}
                    </span>
                  </div>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${
                      createdResult.load.pickupLat ?? createdResult.load.pickup.lat
                    },${createdResult.load.pickupLng ?? createdResult.load.pickup.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-emerald-100"
                  >
                    <Navigation className="w-3 h-3" />
                    <span>Maps</span>
                  </a>
                </div>
                <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase text-rose-800 block">
                      Drop GPS Saved for Driver Navigation
                    </span>
                    <span className="font-mono text-[11px] font-bold text-[#171318]">
                      {(createdResult.load.dropLat ?? createdResult.load.delivery.lat).toFixed(5)},{' '}
                      {(createdResult.load.dropLng ?? createdResult.load.delivery.lng).toFixed(5)}
                    </span>
                  </div>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${
                      createdResult.load.dropLat ?? createdResult.load.delivery.lat
                    },${createdResult.load.dropLng ?? createdResult.load.delivery.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-rose-300 text-rose-800 text-[11px] font-bold inline-flex items-center gap-1 hover:bg-rose-100"
                  >
                    <Navigation className="w-3 h-3" />
                    <span>Maps</span>
                  </a>
                </div>
              </div>

              {/* WhatsApp Group Broadcast Preview */}
              <div className="rounded-2xl border border-emerald-200 bg-[#F2FBF5] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4 text-emerald-600" />
                    <span>Transporter Group Broadcast Preview</span>
                  </span>
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-200 px-2 py-0.5 rounded-md flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Customer personal phone hidden</span>
                  </span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-[#171318] bg-white border border-emerald-200/80 rounded-xl p-3.5 leading-relaxed">
                  {shareText}
                </pre>
              </div>

              {/* Share Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E6DCE4]">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs inline-flex items-center gap-2 shadow-sm transition"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Share on WhatsApp</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyShareMessage()}
                    className="min-h-[42px] px-4 rounded-xl bg-[#F8F6F8] hover:bg-gray-200 border border-[#E6DCE4] text-[#171318] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedShareText ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4 text-[#6B6470]" />
                        <span>Copy Group Message</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="min-h-[42px] px-4 rounded-xl bg-[#FFF0F6] hover:bg-[#ffe2ee] border border-[#E83E83]/30 text-[#E83E83] font-bold text-xs cursor-pointer"
                  >
                    Post Another Load
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      onClose();
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-[#171318] hover:bg-black text-white font-bold text-xs cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* STEP 1: WHATSAPP PARSER + EDITABLE FORM + EXACT MAP PIN PICKER */
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Section A: Copy Template + Paste WhatsApp Message Parser */}
              <div className="rounded-2xl bg-[#F8F6F8] border border-[#E6DCE4] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-[#171318] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#E83E83]" />
                      <span>Quick WhatsApp Message Parser (Addresses, Maps Links &amp; GPS)</span>
                    </h3>
                    <p className="text-[11px] text-[#6B6470] mt-0.5">
                      Copy the exact customer WhatsApp template, paste their reply (including Google Maps links or lat, lng pins), and auto-fill.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCustomerTemplate()}
                    className="min-h-[36px] px-3.5 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-800 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    {copiedTemplate ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Format Copied!</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copy Customer WhatsApp Format</span>
                      </>
                    )}
                  </button>
                </div>

                <textarea
                  rows={5}
                  value={rawWhatsAppText}
                  onChange={(e) => setRawWhatsAppText(e.target.value)}
                  placeholder={`Paste customer WhatsApp message here, e.g.:\n*ZUGGI NEW LOAD REQUEST*\nCustomer Name: Ramesh Sharma\nCustomer Phone: 9864012345\nPickup Address / Maps Link: Amingaon ICD Gate 2, Guwahati https://maps.google.com/?q=26.1856,91.6812\nDrop Address / Maps Link: Ramnagar Industrial Yard, Silchar 24.8333, 92.7789\nMaterial: CTC Tea Bags\nWeight (Tons): 6.5\nTruck Type: Eicher 17ft\nExpected Freight (₹): 18500`}
                  className="w-full p-3 rounded-xl bg-white border border-[#E6DCE4] text-xs text-[#171318] placeholder:text-[#6B6470]/60 focus:outline-none focus:border-[#E83E83] font-mono leading-relaxed"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {parsedBadges.length > 0 ? (
                      <>
                        <span className="text-[10px] font-bold text-emerald-700 uppercase">Extracted:</span>
                        {parsedBadges.map((b) => (
                          <span
                            key={b}
                            className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold"
                          >
                            {b}
                          </span>
                        ))}
                      </>
                    ) : (
                      <span className="text-[11px] text-[#6B6470]">
                        Extracts phone, full addresses, landmarks, Google Maps links, raw lat/lng, weight, truck &amp; rate.
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAutoFill()}
                    className="min-h-[36px] px-4 rounded-xl bg-[#171318] hover:bg-black text-white font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FF85B7]" />
                    <span>Auto-Fill Form &amp; Map Pins</span>
                  </button>
                </div>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold text-xs">
                  {formError}
                </div>
              )}

              {/* Section B: Customer Details */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-[#171318] uppercase tracking-wider flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#E83E83]" />
                    <span>Customer Details</span>
                  </h3>
                  {cleanPhone10 && (
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 ${
                        matchedExistingCustomer
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                      }`}
                    >
                      {matchedExistingCustomer ? (
                        <>
                          <UserCheck className="w-3 h-3" />
                          <span>
                            Existing Customer Found: {matchedExistingCustomer.name || matchedExistingCustomer.id}
                          </span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3 h-3" />
                          <span>New Customer Account will be auto-created &amp; synced</span>
                        </>
                      )}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Customer Name <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Ramesh Sharma / Brahmaputra Traders"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Customer 10-Digit Phone <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="e.g. 9864012345"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] font-mono focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                </div>
              </div>

              {/* Section C: Route Details + Interactive Pickup & Drop Map Pin Picker */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-[#171318] uppercase tracking-wider flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#E83E83]" />
                    <span>Pickup &amp; Drop Exact Location + GPS Pin Picker</span>
                  </h3>
                  {routeDistanceKm !== null && (
                    <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold inline-flex items-center gap-1">
                      <Route className="w-3 h-3" />
                      <span>
                        Road Distance: {Math.round(routeDistanceKm)} km
                        {routeDurationMins
                          ? ` · ~${Math.max(1, Math.round((routeDurationMins / 60) * 10) / 10)} hrs`
                          : ''}
                      </span>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Pickup City <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={pickupCity}
                      onChange={(e) => setPickupCity(e.target.value)}
                      placeholder="e.g. Guwahati"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-bold text-[#171318]">
                        Full Pickup Address / Gate / Landmark
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleLocateAddressOnMap('pickup')}
                        className="text-[10px] font-bold text-emerald-700 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <Crosshair className="w-3 h-3" />
                        <span>Pin on Map</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={pickupAddress}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPickupAddress(val);
                        const coord = extractLatLngFromText(val);
                        if (coord) {
                          void applyPinCoordinates('pickup', coord.lat, coord.lng, { zoom: 15 });
                        }
                      }}
                      placeholder="e.g. Gate 2, Amingaon ICD, Guwahati, Assam"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Drop City <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={dropCity}
                      onChange={(e) => setDropCity(e.target.value)}
                      placeholder="e.g. Silchar"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[11px] font-bold text-[#171318]">
                        Full Drop Address / Godown / Landmark
                      </label>
                      <button
                        type="button"
                        onClick={() => void handleLocateAddressOnMap('drop')}
                        className="text-[10px] font-bold text-rose-700 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <Crosshair className="w-3 h-3" />
                        <span>Pin on Map</span>
                      </button>
                    </div>
                    <input
                      type="text"
                      value={dropAddress}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDropAddress(val);
                        const coord = extractLatLngFromText(val);
                        if (coord) {
                          void applyPinCoordinates('drop', coord.lat, coord.lng, { zoom: 15 });
                        }
                      }}
                      placeholder="e.g. Ramnagar Industrial Yard, Silchar, Assam"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                </div>

                {/* Interactive OpenStreetMap / Leaflet Pickup & Drop Pin Picker */}
                <div className="rounded-2xl border border-[#E6DCE4] bg-[#F8F6F8] p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveMapPin('pickup');
                          triggerFlyTo(pickupLat, pickupLng, 14);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                          activeMapPin === 'pickup'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-white text-[#171318] border border-[#E6DCE4] hover:border-emerald-400'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full bg-current" />
                        <span>1. Pin Pickup (Green)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveMapPin('drop');
                          triggerFlyTo(dropLat, dropLng, 14);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                          activeMapPin === 'drop'
                            ? 'bg-rose-600 text-white shadow-xs'
                            : 'bg-white text-[#171318] border border-[#E6DCE4] hover:border-rose-400'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full bg-current" />
                        <span>2. Pin Drop (Red)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveMapPin('preview');
                          setFitBoundsSeq((prev) => prev + 1);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          activeMapPin === 'preview'
                            ? 'bg-[#171318] text-white'
                            : 'bg-white text-[#6B6470] border border-[#E6DCE4] hover:text-[#171318]'
                        }`}
                      >
                        Fit Route
                      </button>
                    </div>

                    <span className="text-[10px] font-semibold text-[#6B6470]">
                      Click map or drag <strong className="text-emerald-700">P</strong> /{' '}
                      <strong className="text-rose-700">D</strong> pins to verify exact gate
                    </span>
                  </div>

                  {/* Photon Search / Google Maps Link / Raw Lat,Lng Bar */}
                  <div className="relative">
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-[#6B6470] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={mapSearchQuery}
                          onChange={(e) => setMapSearchQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleApplyDirectCoordOrLink();
                            }
                          }}
                          placeholder={
                            activeMapPin === 'drop'
                              ? 'Search Drop address/landmark OR paste Google Maps link / "24.8333, 92.7789"...'
                              : 'Search Pickup address/landmark OR paste Google Maps link / "26.1445, 91.7362"...'
                          }
                          className="w-full pl-8 pr-8 py-2 rounded-xl bg-white border border-[#E6DCE4] text-xs text-[#171318] focus:outline-none focus:border-[#E83E83]"
                        />
                        {(isSearchingPlaces || isReverseGeocoding) && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E83E83] absolute right-2.5 top-1/2 -translate-y-1/2" />
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleApplyDirectCoordOrLink()}
                        className="px-3.5 py-2 rounded-xl bg-[#171318] hover:bg-black text-white font-bold text-[11px] shrink-0 cursor-pointer"
                      >
                        Set {activeMapPin === 'drop' ? 'Drop' : 'Pickup'} Pin
                      </button>
                    </div>

                    {mapSearchResults.length > 0 && (
                      <div className="absolute z-[450] left-0 right-0 mt-1 bg-white border border-[#E6DCE4] rounded-xl shadow-xl overflow-hidden max-h-48 overflow-y-auto">
                        {mapSearchResults.map((hit, idx) => (
                          <button
                            key={`${hit.lat}-${hit.lng}-${idx}`}
                            type="button"
                            onClick={() => handleSelectPlaceSuggestion(hit)}
                            className="w-full text-left px-3 py-2 hover:bg-[#FFF0F6] border-b last:border-b-0 border-gray-100 flex items-start gap-2 cursor-pointer"
                          >
                            <MapPin
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                activeMapPin === 'drop' ? 'text-rose-600' : 'text-emerald-600'
                              }`}
                            />
                            <div className="min-w-0">
                              <span className="font-bold text-[#171318] block truncate">{hit.label}</span>
                              <span className="text-[10px] text-[#6B6470] block truncate">{hit.address}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Interactive Leaflet OSM Map */}
                  <div className="h-[270px] sm:h-[310px] w-full rounded-xl overflow-hidden border border-[#E6DCE4] bg-slate-900 relative">
                    <LiveTelemetryFallbackMap
                      pickup={{
                        lat: pickupLat,
                        lng: pickupLng,
                        city: pickupCity || 'Pickup',
                        address: pickupAddress || 'Pickup Gate'
                      }}
                      drop={{
                        lat: dropLat,
                        lng: dropLng,
                        city: dropCity || 'Drop',
                        address: dropAddress || 'Drop Yard'
                      }}
                      currentLocation={null}
                      routeCoordinates={routeCoords}
                      pickerMode={activeMapPin}
                      draggablePins={true}
                      flyToTarget={flyToTarget}
                      fitBoundsSeq={fitBoundsSeq}
                      onMapClick={(lat, lng) => {
                        const target = activeMapPin === 'drop' ? 'drop' : 'pickup';
                        void applyPinCoordinates(target, lat, lng, {
                          shouldReverseGeocode: true,
                          overwriteAddress: true
                        });
                      }}
                      onPickupDragEnd={(lat, lng) => {
                        setActiveMapPin('pickup');
                        void applyPinCoordinates('pickup', lat, lng, {
                          shouldReverseGeocode: true,
                          overwriteAddress: true
                        });
                      }}
                      onDropDragEnd={(lat, lng) => {
                        setActiveMapPin('drop');
                        void applyPinCoordinates('drop', lat, lng, {
                          shouldReverseGeocode: true,
                          overwriteAddress: true
                        });
                      }}
                    />
                  </div>

                  {/* Exact Coordinates Readout & Quick Verification Links */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
                    <div className="px-3 py-2 rounded-xl bg-white border border-emerald-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold uppercase text-emerald-700 flex items-center gap-1">
                          <span>Pickup Pin GPS</span>
                          {pickupPinSet && (
                            <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-800 rounded text-[9px]">
                              Verified
                            </span>
                          )}
                        </span>
                        <span className="font-mono font-bold text-[#171318] block truncate">
                          {pickupLat.toFixed(5)}, {pickupLng.toFixed(5)}
                        </span>
                      </div>
                      <a
                        href={
                          pickupMapsLink ||
                          `https://www.google.com/maps/search/?api=1&query=${pickupLat},${pickupLng}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-emerald-700 hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Open Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <div className="px-3 py-2 rounded-xl bg-white border border-rose-200 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold uppercase text-rose-700 flex items-center gap-1">
                          <span>Drop Pin GPS</span>
                          {dropPinSet && (
                            <span className="px-1.5 py-0.2 bg-rose-100 text-rose-800 rounded text-[9px]">
                              Verified
                            </span>
                          )}
                        </span>
                        <span className="font-mono font-bold text-[#171318] block truncate">
                          {dropLat.toFixed(5)}, {dropLng.toFixed(5)}
                        </span>
                      </div>
                      <a
                        href={
                          dropMapsLink ||
                          `https://www.google.com/maps/search/?api=1&query=${dropLat},${dropLng}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] font-bold text-rose-700 hover:underline inline-flex items-center gap-1 shrink-0"
                      >
                        <span>Open Maps</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              {/* Section D: Cargo, Truck & Pricing */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold text-[#171318] uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-[#E83E83]" />
                  <span>Cargo, Vehicle &amp; Rate</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Material Description <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={material}
                      onChange={(e) => {
                        setMaterial(e.target.value);
                        setGoodsCategory(inferGoodsCategory(e.target.value));
                      }}
                      placeholder="e.g. CTC Tea Bags / Cement"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Material Category
                    </label>
                    <select
                      value={goodsCategory}
                      onChange={(e) => setGoodsCategory(e.target.value as GoodsCategory)}
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    >
                      {GOODS_CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Weight (Tons) <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      required
                      value={weightTons}
                      onChange={(e) => setWeightTons(e.target.value)}
                      placeholder="e.g. 6.5"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] font-mono focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1 flex items-center gap-1">
                      <Truck className="w-3 h-3 text-[#6B6470]" />
                      <span>Vehicle Type</span>
                    </label>
                    <select
                      value={vehicleCategory}
                      onChange={(e) => setVehicleCategory(e.target.value as VehicleCategoryType)}
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    >
                      {VEHICLE_CATEGORIES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.capacityTonnes}T)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1 flex items-center gap-1">
                      <IndianRupee className="w-3 h-3 text-[#6B6470]" />
                      <span>Freight Rate (₹)</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={freightRateInr}
                      onChange={(e) => setFreightRateInr(e.target.value)}
                      placeholder="Leave blank for Open Bids"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] font-mono focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Payment Terms
                    </label>
                    <input
                      type="text"
                      list="zuggi-payment-terms-list"
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      placeholder="e.g. 80% Advance / 20% on POD"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                    <datalist id="zuggi-payment-terms-list">
                      {PAYMENT_TERM_PRESETS.map((preset) => (
                        <option key={preset} value={preset} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>

              {/* Push Notification Toggle */}
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FFF0F6]/70 border border-[#E83E83]/20 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyDrivers}
                  onChange={(e) => setNotifyDrivers(e.target.checked)}
                  className="w-4 h-4 accent-[#E83E83] rounded cursor-pointer"
                />
                <Bell className="w-4 h-4 text-[#E83E83] shrink-0" />
                <span className="text-xs font-semibold text-[#171318]">
                  Trigger instant FCM Push Notification to drivers &amp; fleet partners upon posting
                </span>
              </label>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#E6DCE4]">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    onClose();
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[#F8F6F8] hover:bg-gray-200 text-[#171318] font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-60 text-white font-extrabold text-xs inline-flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating &amp; Syncing to Supabase...</span>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="w-4 h-4" />
                      <span>Publish Load &amp; Generate WhatsApp Card</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
