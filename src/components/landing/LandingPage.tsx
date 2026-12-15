import React, { useState } from 'react';
import {
  Truck,
  ArrowRight,
  ArrowLeftRight,
  CheckCircle2,
  ShieldCheck,
  MapPin,
  Clock,
  Phone,
  Mail,
  Send,
  AlertCircle,
  IndianRupee,
  FileCheck,
  Navigation,
  Smartphone,
  Download,
  Building2,
  Package,
  Copy,
  Check,
  Loader2,
  ExternalLink
} from 'lucide-react';
import { AppPortalMode } from '../../utils/portalMode';
import { VehicleCategoryType } from '../../types';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { navigateSpa } from '../../utils/seo';
import { getCustomerWhatsAppLoadUrl } from '../../constants/whatsapp';
import { ZUGGI_BUSINESS_INFO } from '../../constants/businessRegistration';
import { WhatsAppIcon } from '../shared/FloatingWhatsAppButton';
import { SocialLinks } from '../shared/SocialLinks';
import { generateIdempotencyKey } from '../../utils/idempotency';
import { showToast } from '../shared/Toast';
import { SEO_CORRIDORS, TOP_PRIORITY_CORRIDOR_SLUGS } from '../../data/seoCatalog';
import { SEO_LOCATIONS } from '../../data/seoLocations';
import highwayFleetImg from '../../assets/images/zuggi_highway_fleet_1795160250051.webp';
import operationsHubImg from '../../assets/images/zuggi_operations_hub_1795160248893.webp';

interface LandingPageProps {
  portalMode?: AppPortalMode;
  onOpenAuth: (role: 'customer' | 'driver' | 'admin') => void;
  onOpenPostLoad?: () => void;
  onOpenInstall?: () => void;
  onSwitchPortal?: (mode: AppPortalMode) => void;
  onInstantBookLoad?: (prefill: {
    pickupCity: string;
    deliveryCity: string;
    vehicleCategory: VehicleCategoryType;
  }) => void;
}

const BOOKING_VEHICLE_OPTIONS: {
  id: string;
  label: string;
  category: VehicleCategoryType;
  capacity: string;
}[] = [
  { id: 'tata_ace', label: 'Tata Ace (0.75 – 1 Ton)', category: 'tata_ace', capacity: '0.75 – 1 MT' },
  { id: 'bolero_pickup', label: 'Bolero Pickup (1.5 – 2 Ton)', category: 'bolero_pickup', capacity: '1.5 – 2 MT' },
  { id: '14ft', label: '14ft Eicher / LCV (3.5 – 4 Ton)', category: 'eicher_14ft', capacity: '3.5 – 4 MT' },
  { id: '17ft', label: '17ft Eicher / LCV (5 – 6 Ton)', category: 'eicher_17ft', capacity: '5 – 6 MT' },
  { id: '6_wheeler', label: '6-Wheeler Truck / 20ft (7 – 9 Ton)', category: 'truck_20ft', capacity: '7 – 9 MT' },
  { id: '10_wheeler', label: '10-Wheeler / 32ft Container (15 – 18 Ton)', category: 'container_32ft', capacity: '15 – 18 MT' },
  { id: 'trailer', label: '40ft Multi-Axle Trailer (20 – 35 Ton)', category: 'trailer_40ft', capacity: '20 – 35 MT' }
];

const NORTHEAST_CITY_SUGGESTIONS = [
  'Guwahati',
  'Dibrugarh',
  'Silchar',
  'Agartala',
  'Dimapur',
  'Shillong',
  'Kolkata',
  'Jorhat',
  'Tinsukia',
  'Nagaon',
  'Tezpur',
  'Siliguri'
];

const NORTHEAST_CITY_COORDS: Record<string, { lat: number; lng: number; state: string; pincode: string }> = {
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

const FLAGSHIP_CORRIDORS = [
  {
    from: 'Guwahati',
    to: 'Dibrugarh',
    distance: '445 km',
    transitTime: '10 – 12 hrs',
    highway: 'NH-27 / NH-37',
    cargo: 'Tea chests, FMCG, industrial spares & oilfield supplies'
  },
  {
    from: 'Guwahati',
    to: 'Silchar',
    distance: '330 km',
    transitTime: '9 – 11 hrs',
    highway: 'NH-6 Barak Corridor',
    cargo: 'Cement, wholesale groceries, hardware & agro goods'
  },
  {
    from: 'Guwahati',
    to: 'Agartala',
    distance: '550 km',
    transitTime: '14 – 16 hrs',
    highway: 'NH-8 Tripura Trunk',
    cargo: 'Rubber, bamboo, retail distribution & pharma'
  },
  {
    from: 'Guwahati',
    to: 'Dimapur',
    distance: '290 km',
    transitTime: '7 – 9 hrs',
    highway: 'NH-29 Nagaland Hub',
    cargo: 'Construction steel, consumer goods & wholesale stock'
  },
  {
    from: 'Guwahati',
    to: 'Shillong',
    distance: '100 km',
    transitTime: '3 – 4 hrs',
    highway: 'NH-6 Hill Express',
    cargo: 'Fresh produce, beverages, plywood & building supplies'
  },
  {
    from: 'Guwahati',
    to: 'Kolkata',
    distance: '1,020 km',
    transitTime: '26 – 32 hrs',
    highway: 'NH-27 / NH-12 Trunk',
    cargo: 'Factory full-truckloads, containers & eastern port cargo'
  }
];

const FLEET_SHOWCASE = [
  {
    id: 'tata_ace',
    name: 'Tata Ace & Mini Trucks',
    category: 'tata_ace' as VehicleCategoryType,
    payload: '750 kg – 1 MT',
    dimensions: '7 ft × 4.8 ft × 5 ft',
    body: 'Open / Closed Tarpaulin',
    idealFor: 'Intra-city Guwahati wholesale, hardware & quick retail dispatch'
  },
  {
    id: 'bolero_pickup',
    name: 'Bolero Pickup & Intra',
    category: 'bolero_pickup' as VehicleCategoryType,
    payload: '1.5 – 2 MT',
    dimensions: '8.5 ft × 5.2 ft × 5 ft',
    body: 'High-Deck Pickup',
    idealFor: 'Hill routes to Shillong, mandi produce & district distribution'
  },
  {
    id: 'eicher_14ft',
    name: '14ft & 17ft LCV Trucks',
    category: 'eicher_14ft' as VehicleCategoryType,
    payload: '3.5 – 6 MT',
    dimensions: '14–17 ft × 6.5 ft × 6.5 ft',
    body: 'Open / Closed Container',
    idealFor: 'FMCG distributors, tea gardens, plywood & inter-district loads'
  },
  {
    id: 'truck_20ft',
    name: '6-Wheeler & 10-Wheeler',
    category: 'truck_20ft' as VehicleCategoryType,
    payload: '7 – 16 MT',
    dimensions: '20–24 ft × 7.5 ft × 7.5 ft',
    body: 'Open Body / Tarpaulin',
    idealFor: 'Cement, TMT steel, timber & bulk manufacturing cargo'
  },
  {
    id: 'container_32ft',
    name: '32ft SXL / MXL Container',
    category: 'container_32ft' as VehicleCategoryType,
    payload: '7 – 18 MT',
    dimensions: '32 ft × 8 ft × 8.5 ft',
    body: 'Weather-Sealed Steel Box',
    idealFor: 'E-commerce hubs, electronics, pharma & Guwahati–Kolkata lanes'
  },
  {
    id: 'trailer_40ft',
    name: '40ft Multi-Axle Trailer',
    category: 'trailer_40ft' as VehicleCategoryType,
    payload: '20 – 35 MT',
    dimensions: '40 ft × 8 ft Flatbed',
    body: 'High-Bed / Semi Low-Bed',
    idealFor: 'Heavy machinery, project steel & industrial infrastructure'
  }
];

const HOW_ZUGGI_WORKS = [
  {
    step: '01',
    title: 'Enter Route & Truck Type',
    description:
      'Pick your pickup hub, destination city, and commercial vehicle size—or send your load directly on WhatsApp in 15 seconds.'
  },
  {
    step: '02',
    title: 'Direct Quotes from Verified Transporters',
    description:
      'KYC-verified drivers and fleet owners near your loading point quote directly at transparent market rates.'
  },
  {
    step: '03',
    title: 'Live GPS Tracking, OTP Delivery Confirmation & Safe Direct Payment',
    description:
      'Track your truck live on highway routes, confirm unloading with instant photo and OTP proof of delivery, and pay directly into the transporter’s bank account with transparent pricing.'
  }
];

const SHIPPER_BENEFITS = [
  {
    icon: ShieldCheck,
    title: 'Verified KYC Fleet',
    description:
      'Every partner truck undergoes RC, commercial permit, driving licence, PAN/Aadhaar, and live selfie verification before accessing loads.'
  },
  {
    icon: Navigation,
    title: 'Instant Photo and OTP Proof of Delivery',
    description:
      'Live GPS tracking, OTP delivery confirmation, and safe direct payment — follow every pickup and highway milestone until the receiver confirms with photo and 4-digit OTP.'
  },
  {
    icon: IndianRupee,
    title: 'Direct Shipper-to-Transporter Pricing',
    description:
      'Upfront market freight rates directly from verified fleet owners across Assam and Northeast corridors with direct bank settlement and clean GST invoices.'
  }
];

const TRUST_PROOF_BADGES = [
  {
    icon: Building2,
    title: 'Guwahati, Assam Operations Hub',
    subtitle: 'Beltola Logistics Hub, GS Road'
  },
  {
    icon: FileCheck,
    title: 'GST & Udyam Registered',
    subtitle: 'Verified Indian commercial freight platform'
  },
  {
    icon: IndianRupee,
    title: 'Direct Shipper-to-Transporter Payment',
    subtitle: 'Transparent pricing directly from verified fleet owners'
  },
  {
    icon: Navigation,
    title: 'Live Tracking & OTP Verified Delivery',
    subtitle: 'Instant photo and OTP proof of delivery'
  }
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onOpenAuth,
  onOpenPostLoad,
  onOpenInstall,
  onSwitchPortal,
  onInstantBookLoad
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();

  // Instant Truck Booking Card State
  const [pickupCity, setPickupCity] = useState('Guwahati');
  const [dropCity, setDropCity] = useState('Dibrugarh');
  const [selectedVehicleId, setSelectedVehicleId] = useState('14ft');
  const [shipperMobile, setShipperMobile] = useState('');
  const [materialDesc, setMaterialDesc] = useState('');
  const [weightTons, setWeightTons] = useState('3.5');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [copiedTracking, setCopiedTracking] = useState(false);
  const [confirmedBooking, setConfirmedBooking] = useState<{
    trackingCode: string;
    mobile10: string;
    pickupCity: string;
    dropCity: string;
    vehicleLabel: string;
    material: string;
    weightTons: string;
    deliveryOtp: string;
  } | null>(null);
  const bookingSubmittingRef = React.useRef(false);

  // Image fallbacks
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [hubImgFailed, setHubImgFailed] = useState(false);

  // Contact Desk Form State
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactTopic, setContactTopic] = useState('Book a Commercial Vehicle');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactStatus, setContactStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeVehicle =
    BOOKING_VEHICLE_OPTIONS.find((v) => v.id === selectedVehicleId) || BOOKING_VEHICLE_OPTIONS[2];

  const submitPublicBooking = async (openWhatsAppAfter: boolean) => {
    if (bookingSubmittingRef.current) return;
    setBookingError(null);

    const cleanPickup = pickupCity.trim();
    const cleanDrop = dropCity.trim();
    const mobile10 = shipperMobile.replace(/\D/g, '').slice(-10);
    const cleanMaterial = materialDesc.trim() || 'Commercial Cargo';
    const parsedTons = Number(weightTons);
    const weightKg = Number.isFinite(parsedTons) && parsedTons > 0 ? Math.round(parsedTons * 1000) : 3500;

    if (!cleanPickup || !cleanDrop) {
      setBookingError('Please enter both Pickup City and Drop City.');
      return;
    }
    if (mobile10.length !== 10) {
      setBookingError('Please enter a valid 10-digit Indian mobile number so we can send your Tracking ID.');
      return;
    }

    bookingSubmittingRef.current = true;
    setBookingSubmitting(true);

    try {
      const pickMeta = NORTHEAST_CITY_COORDS[cleanPickup] || {
        lat: 26.1445,
        lng: 91.7362,
        state: 'Assam',
        pincode: '781001'
      };
      const dropMeta = NORTHEAST_CITY_COORDS[cleanDrop] || {
        lat: 27.4728,
        lng: 94.912,
        state: 'Assam',
        pincode: '786001'
      };
      const idempotencyKey = generateIdempotencyKey();

      const res = await fetch('/api/loads', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          'X-Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify({
          idempotencyKey,
          load: {
            idempotencyKey,
            customerName: `Shipper (${mobile10.slice(-4)})`,
            customerPhone: `+91${mobile10}`,
            pickup: {
              city: cleanPickup,
              address: `${cleanPickup}, ${pickMeta.state}`,
              state: pickMeta.state,
              pincode: pickMeta.pincode,
              lat: pickMeta.lat,
              lng: pickMeta.lng,
              contactName: 'Shipper Contact',
              contactPhone: `+91${mobile10}`
            },
            delivery: {
              city: cleanDrop,
              address: `${cleanDrop}, ${dropMeta.state}`,
              state: dropMeta.state,
              pincode: dropMeta.pincode,
              lat: dropMeta.lat,
              lng: dropMeta.lng,
              contactName: 'Consignee',
              contactPhone: `+91${mobile10}`
            },
            pickupLat: pickMeta.lat,
            pickupLng: pickMeta.lng,
            dropLat: dropMeta.lat,
            dropLng: dropMeta.lng,
            pickupDateTime: new Date(Date.now() + 3600 * 1000).toISOString(),
            expectedDeliveryDateTime: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
            goodsCategory: 'general_freight',
            goodsDescription: cleanMaterial,
            weightKg,
            packageCount: 1,
            declaredValueInr: 50000,
            requiredVehicleCategory: activeVehicle.category,
            requiredBodyType: 'open',
            loadType: 'full_load',
            specialRequirements: {
              fragile: false,
              coveredTruck: false,
              refrigerationNeeded: false,
              loadingHelpersNeeded: 0,
              unloadingHelpersNeeded: 0,
              eWayBillAvailable: false
            },
            pricingMode: 'bidding'
          }
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || 'Could not confirm your truck booking. Please try again.');
      }

      const trackingCode = String(data.trackingCode || data.load?.trackingCode || 'ZUG-LD-1001');
      const deliveryOtp = String(data.load?.deliveryOtp || '');

      setConfirmedBooking({
        trackingCode,
        mobile10,
        pickupCity: cleanPickup,
        dropCity: cleanDrop,
        vehicleLabel: activeVehicle.label,
        material: cleanMaterial,
        weightTons: (weightKg / 1000).toFixed(1),
        deliveryOtp
      });

      showToast(`Booking confirmed! Tracking ID: ${trackingCode}`, 'success');

      if (openWhatsAppAfter) {
        const waUrl = getCustomerWhatsAppLoadUrl({
          pickup: cleanPickup,
          drop: cleanDrop,
          vehicleType: `${activeVehicle.label} | ${cleanMaterial} (${(weightKg / 1000).toFixed(1)}T) | Tracking ID: ${trackingCode}`
        });
        const link = document.createElement('a');
        link.href = waUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } catch (err) {
      setBookingError(err instanceof Error ? err.message : 'Unable to create booking right now.');
    } finally {
      bookingSubmittingRef.current = false;
      setBookingSubmitting(false);
    }
  };

  const handleInstantBook = (e: React.FormEvent) => {
    e.preventDefault();
    void submitPublicBooking(false);
  };

  const handleCopyTrackingLink = async () => {
    if (!confirmedBooking) return;
    const url = `${window.location.origin}/track?id=${encodeURIComponent(confirmedBooking.trackingCode)}&mobile=${encodeURIComponent(confirmedBooking.mobile10)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedTracking(true);
      showToast('Live tracking link copied to clipboard.', 'success');
      setTimeout(() => setCopiedTracking(false), 2500);
    } catch {
      showToast('Copy failed — use Open Live Tracking below.', 'info');
    }
  };

  const handleSelectCorridor = (from: string, to: string) => {
    setPickupCity(from);
    setDropCity(to);
    const heroEl = document.getElementById('book-truck');
    if (heroEl) {
      heroEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleSelectFleetCategory = (vehicleId: string) => {
    const matched = BOOKING_VEHICLE_OPTIONS.find(
      (opt) => opt.id === vehicleId || opt.category === vehicleId
    );
    if (matched) {
      setSelectedVehicleId(matched.id);
    }
    const heroEl = document.getElementById('book-truck');
    if (heroEl) {
      heroEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactStatus(null);
    if (!contactName.trim() || !contactPhone.trim() || !contactMessage.trim()) {
      setContactStatus({
        type: 'error',
        text: 'Please enter your name, phone number, and shipment inquiry.'
      });
      return;
    }

    setContactSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName.trim(),
          phone: contactPhone.trim(),
          email: contactEmail.trim(),
          topic: contactTopic,
          message: contactMessage.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit inquiry. Please call or WhatsApp our desk.');
      }
      setContactStatus({
        type: 'success',
        text: 'Inquiry received. Our Guwahati freight desk will reach out shortly.'
      });
      setContactName('');
      setContactPhone('');
      setContactEmail('');
      setContactMessage('');
    } catch (err) {
      setContactStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send message right now.'
      });
    } finally {
      setContactSubmitting(false);
    }
  };

  const whatsappBookingHref = getCustomerWhatsAppLoadUrl({
    pickup: pickupCity.trim() || 'Guwahati',
    drop: dropCity.trim() || 'Dibrugarh',
    vehicleType: activeVehicle.label
  });

  return (
    <div className="bg-[#F8FAFC] text-[#0B1120] overflow-x-hidden">
      {/* ===================================================================== */}
      {/* 1. HERO SECTION + INSTANT TRUCK BOOKING CARD                          */}
      {/* ===================================================================== */}
      <section
        id="book-truck"
        className="relative bg-[#0B1120] text-white overflow-hidden border-b border-slate-800"
      >
        {/* Subtle Editorial Highway Backdrop */}
        {!heroImgFailed && (
          <div className="absolute inset-0 pointer-events-none">
            <img
              src={highwayFleetImg}
              alt=""
              aria-hidden="true"
              width={1024}
              height={571}
              loading="lazy"
              decoding="async"
              fetchPriority="low"
              onError={() => setHeroImgFailed(true)}
              className="w-full h-full object-cover opacity-20"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0B1120] via-[#0B1120]/95 to-[#0B1120]/80" />
          </div>
        )}

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left Copy Column */}
            <div className="lg:col-span-7 space-y-6">
              <p className="text-xs sm:text-sm font-semibold text-[#F97316] tracking-wide">
                Guwahati <span aria-hidden="true">·</span> Assam <span aria-hidden="true">·</span> Meghalaya <span aria-hidden="true">·</span> Tripura <span aria-hidden="true">·</span> Nagaland <span aria-hidden="true">·</span> Arunachal <span aria-hidden="true">·</span> Manipur <span aria-hidden="true">·</span> Mizoram
              </p>

              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-[1.12] text-balance">
                Commercial Truck Booking Across Guwahati &amp; Northeast India
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
                Book verified trucks directly from transporters across Assam and Northeast India at direct transporter rates with no middleman markup. Live GPS tracking, OTP delivery confirmation, and safe direct payment.
              </p>

              {/* Two Prominent Side-by-Side Hero CTAs */}
              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    onOpenPostLoad
                      ? onOpenPostLoad()
                      : onOpenAuth('customer')
                  }
                  className="min-h-[52px] px-7 py-3.5 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-base font-extrabold shadow-lg shadow-orange-500/25 inline-flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Post a Load</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSwitchPortal ? onSwitchPortal('partner') : navigateSpa('/partner')
                  }
                  className="min-h-[52px] px-7 py-3.5 rounded-xl bg-white hover:bg-slate-100 text-[#0B1120] text-base font-extrabold shadow-lg inline-flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Truck className="w-5 h-5 text-[#F97316]" />
                  <span>Attach Truck</span>
                </button>
              </div>

              <div className="pt-1">
                <a
                  href="/tools/freight-calculator"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateSpa('/tools/freight-calculator');
                  }}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-300 hover:text-white transition"
                >
                  <span>Estimate Northeast Truck Freight Rate</span>
                  <ArrowRight className="w-4 h-4" />
                </a>
              </div>
            </div>

            {/* Right Elevated Instant Truck Booking Card */}
            <div className="lg:col-span-5">
              {confirmedBooking ? (
                <div className="bg-white text-[#0B1120] rounded-2xl border-2 border-emerald-500 shadow-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                          Booking Confirmed
                        </p>
                        <h2 className="text-lg font-extrabold text-[#0B1120]">
                          Track Your Shipment
                        </h2>
                      </div>
                    </div>
                  </div>

                  {/* Tracking ID Highlight Box */}
                  <div className="rounded-xl bg-[#0B1120] text-white p-4 space-y-2">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Your Tracking ID</span>
                      <span className="text-emerald-400 font-semibold">Auto-Linked to +91 {confirmedBooking.mobile10}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-2xl font-black tracking-wider font-mono text-[#F97316]">
                        {confirmedBooking.trackingCode}
                      </span>
                      {confirmedBooking.deliveryOtp && (
                        <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-white/10 text-slate-200 font-mono">
                          Delivery OTP: {confirmedBooking.deliveryOtp}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Route & Cargo Summary */}
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-sm space-y-1.5">
                    <div className="flex items-center gap-2 font-extrabold text-[#0B1120]">
                      <span>{confirmedBooking.pickupCity}</span>
                      <ArrowRight className="w-4 h-4 text-[#F97316] shrink-0" />
                      <span>{confirmedBooking.dropCity}</span>
                    </div>
                    <div className="text-xs text-slate-600">
                      {confirmedBooking.vehicleLabel} · {confirmedBooking.material} ({confirmedBooking.weightTons} MT)
                    </div>
                  </div>

                  {/* Primary Action Buttons */}
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        navigateSpa(
                          `/track?id=${encodeURIComponent(confirmedBooking.trackingCode)}&mobile=${encodeURIComponent(confirmedBooking.mobile10)}`
                        )
                      }
                      className="w-full h-14 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-base font-extrabold shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Navigation className="w-5 h-5" />
                      <span>Open Live Tracking</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={handleCopyTrackingLink}
                        className="h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-[#0B1120] text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        {copiedTracking ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-600" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            <span>Copy Tracking Link</span>
                          </>
                        )}
                      </button>

                      <a
                        href={getCustomerWhatsAppLoadUrl({
                          pickup: confirmedBooking.pickupCity,
                          drop: confirmedBooking.dropCity,
                          vehicleType: `${confirmedBooking.vehicleLabel} (ID: ${confirmedBooking.trackingCode})`
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-12 rounded-xl border border-emerald-600 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white text-sm font-bold flex items-center justify-center gap-1.5 transition"
                      >
                        <WhatsAppIcon className="w-4 h-4 shrink-0" />
                        <span>WhatsApp Desk</span>
                      </a>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setConfirmedBooking(null);
                        setMaterialDesc('');
                      }}
                      className="w-full py-2 text-xs font-bold text-slate-500 hover:text-[#0B1120] transition cursor-pointer"
                    >
                      + Book Another Commercial Truck
                    </button>
                  </div>
                </div>
              ) : (
                <div className="bg-white text-[#0B1120] rounded-2xl border border-slate-200 shadow-2xl p-5 sm:p-6">
                  <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
                    <div>
                      <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1120]">
                        Instant Truck Booking
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Get instant Tracking ID &amp; verified truck dispatch
                      </p>
                    </div>
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap">
                      No Login Needed
                    </span>
                  </div>

                  <form onSubmit={handleInstantBook} className="mt-4 space-y-3.5">
                    <datalist id="zuggi-ne-cities">
                      {NORTHEAST_CITY_SUGGESTIONS.map((city) => (
                        <option key={city} value={city} />
                      ))}
                    </datalist>

                    {/* Pickup & Drop Cities */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="hero-pickup-city"
                          className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                        >
                          Pickup City *
                        </label>
                        <div className="relative">
                          <MapPin className="w-4 h-4 text-[#10B981] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="hero-pickup-city"
                            type="text"
                            list="zuggi-ne-cities"
                            value={pickupCity}
                            onChange={(e) => setPickupCity(e.target.value)}
                            placeholder="Guwahati"
                            required
                            className="w-full h-12 pl-9 pr-3 rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white focus:border-[#0B1120] outline-none text-base font-semibold text-[#0B1120] transition"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="hero-drop-city"
                          className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                        >
                          Drop City *
                        </label>
                        <div className="relative">
                          <MapPin className="w-4 h-4 text-[#F97316] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="hero-drop-city"
                            type="text"
                            list="zuggi-ne-cities"
                            value={dropCity}
                            onChange={(e) => setDropCity(e.target.value)}
                            placeholder="Dibrugarh"
                            required
                            className="w-full h-12 pl-9 pr-3 rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white focus:border-[#0B1120] outline-none text-base font-semibold text-[#0B1120] transition"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Shipper Mobile Number (+91) */}
                    <div>
                      <label
                        htmlFor="hero-shipper-mobile"
                        className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                      >
                        Shipper Mobile Number *
                      </label>
                      <div className="flex items-center rounded-xl border border-slate-300 bg-slate-50/70 focus-within:bg-white focus-within:border-[#0B1120] overflow-hidden transition">
                        <span className="px-3 h-12 flex items-center bg-slate-100 border-r border-slate-200 text-sm font-extrabold text-slate-700 select-none">
                          +91
                        </span>
                        <input
                          id="hero-shipper-mobile"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={shipperMobile}
                          onChange={(e) =>
                            setShipperMobile(e.target.value.replace(/\D/g, '').slice(0, 10))
                          }
                          placeholder="10-digit mobile number"
                          required
                          className="w-full h-12 px-3 bg-transparent outline-none text-base font-semibold text-[#0B1120] tracking-wide"
                        />
                      </div>
                    </div>

                    {/* Vehicle Type */}
                    <div>
                      <label
                        htmlFor="hero-vehicle-type"
                        className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                      >
                        Vehicle Type *
                      </label>
                      <div className="relative">
                        <Truck className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <select
                          id="hero-vehicle-type"
                          value={selectedVehicleId}
                          onChange={(e) => setSelectedVehicleId(e.target.value)}
                          className="w-full h-12 pl-9 pr-8 rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white focus:border-[#0B1120] outline-none text-base font-semibold text-[#0B1120] transition cursor-pointer"
                        >
                          {BOOKING_VEHICLE_OPTIONS.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Material & Weight */}
                    <div className="grid grid-cols-12 gap-3">
                      <div className="col-span-8">
                        <label
                          htmlFor="hero-material"
                          className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                        >
                          Material / Cargo
                        </label>
                        <input
                          id="hero-material"
                          type="text"
                          value={materialDesc}
                          onChange={(e) => setMaterialDesc(e.target.value)}
                          placeholder="e.g. FMCG, Tea, Cement, Steel"
                          className="w-full h-12 px-3 rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white focus:border-[#0B1120] outline-none text-base font-medium text-[#0B1120] transition"
                        />
                      </div>
                      <div className="col-span-4">
                        <label
                          htmlFor="hero-weight-tons"
                          className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1"
                        >
                          Weight (MT)
                        </label>
                        <input
                          id="hero-weight-tons"
                          type="number"
                          step="0.5"
                          min="0.5"
                          max="40"
                          inputMode="decimal"
                          value={weightTons}
                          onChange={(e) => setWeightTons(e.target.value)}
                          className="w-full h-12 px-3 rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white focus:border-[#0B1120] outline-none text-base font-semibold text-[#0B1120] tabular-nums transition"
                        />
                      </div>
                    </div>

                    {bookingError && (
                      <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{bookingError}</span>
                      </div>
                    )}

                    {/* Primary & WhatsApp CTAs */}
                    <div className="pt-1 space-y-2.5">
                      <button
                        type="submit"
                        disabled={bookingSubmitting}
                        className="w-full h-14 rounded-xl bg-[#F97316] hover:bg-orange-600 active:scale-[0.99] text-white text-base font-extrabold shadow-lg shadow-orange-500/25 flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                      >
                        {bookingSubmitting ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            <span>Confirming Booking...</span>
                          </>
                        ) : (
                          <>
                            <span>Book Now &amp; Get Tracking ID</span>
                            <ArrowRight className="w-5 h-5" />
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={bookingSubmitting}
                        onClick={() => void submitPublicBooking(true)}
                        className="w-full h-12 rounded-xl border-2 border-emerald-600 bg-emerald-50/70 hover:bg-emerald-600 text-emerald-800 hover:text-white text-base font-bold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                      >
                        <WhatsAppIcon className="w-5 h-5 shrink-0" />
                        <span>Post via WhatsApp</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
                      <span>Auto-linked to your mobile number</span>
                      <a
                        href="/track"
                        onClick={(e) => {
                          e.preventDefault();
                          navigateSpa('/track');
                        }}
                        className="font-bold text-[#0B1120] hover:text-[#F97316] inline-flex items-center gap-1"
                      >
                        <span>Track Existing Load</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 1B. HONEST OPERATIONAL TRUST PROOF STRIP                              */}
      {/* ===================================================================== */}
      <section aria-label="Platform Trust Guarantees" className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {TRUST_PROOF_BADGES.map((badge) => {
              const Icon = badge.icon;
              return (
                <div
                  key={badge.title}
                  className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200"
                >
                  <div className="w-9 h-9 rounded-lg bg-[#0B1120] text-[#F97316] flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-[#0B1120] leading-snug">
                      {badge.title}
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5 leading-snug">
                      {badge.subtitle}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 2. NORTHEAST FREIGHT CORRIDORS SHOWCASE                               */}
      {/* ===================================================================== */}
      <section id="corridors" className="py-14 sm:py-20 bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-widest text-[#F97316]">
                Daily Scheduled &amp; On-Demand Lanes
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-[#0B1120] tracking-tight">
                Northeast Freight Corridors
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600">
                Dedicated highway fleets running daily between Guwahati and Assam, Meghalaya, Nagaland, Tripura, and West Bengal commercial hubs.
              </p>
            </div>
            <a
              href="/corridors"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/corridors');
              }}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0B1120] hover:text-[#F97316] transition whitespace-nowrap"
            >
              <span>View All {SEO_CORRIDORS.length} Corridors</span>
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FLAGSHIP_CORRIDORS.map((lane) => (
              <div
                key={`${lane.from}-${lane.to}`}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md hover:border-slate-300 transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {lane.highway}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg tabular-nums">
                      <Clock className="w-3 h-3" />
                      {lane.transitTime}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-lg font-extrabold text-[#0B1120]">
                    <span>{lane.from}</span>
                    <ArrowLeftRight className="w-4 h-4 text-[#F97316] shrink-0" />
                    <span>{lane.to}</span>
                  </div>

                  <div className="mt-2 text-xs font-semibold text-slate-500 tabular-nums">
                    Approx. Distance: <span className="text-[#0B1120] font-bold">{lane.distance}</span>
                  </div>

                  <p className="mt-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {lane.cargo}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectCorridor(lane.from, lane.to)}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-[#F97316] hover:text-orange-700 transition cursor-pointer"
                  >
                    <span>Book This Lane</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <a
                    href={getCustomerWhatsAppLoadUrl({
                      pickup: lane.from,
                      drop: lane.to,
                      vehicleType: '14ft / 17ft / Truck'
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    WhatsApp Rate
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. VERIFIED FLEET SHOWCASE                                            */}
      {/* ===================================================================== */}
      <section id="fleet" className="py-14 sm:py-20 bg-white border-y border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-widest text-[#F97316]">
                Commercial Fleet Categories
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-[#0B1120] tracking-tight">
                Verified Trucks for Every Payload Size
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600">
                From nimble 750 kg pickups for urban wholesale markets to 35-tonne multi-axle trailers for factory cargo.
              </p>
            </div>
            <a
              href="/fleet"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/fleet');
              }}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0B1120] hover:text-[#F97316] transition whitespace-nowrap"
            >
              <span>Full Fleet Specifications</span>
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FLEET_SHOWCASE.map((truck) => (
              <div
                key={truck.id}
                className="bg-[#F8FAFC] rounded-2xl border border-slate-200 p-5 flex flex-col justify-between hover:border-[#0B1120]/40 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="w-11 h-11 rounded-xl bg-[#0B1120] text-white flex items-center justify-center shrink-0">
                      <Truck className="w-5 h-5 text-[#F97316]" />
                    </div>
                    <span className="text-xs font-extrabold px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[#0B1120] tabular-nums">
                      {truck.payload}
                    </span>
                  </div>

                  <h3 className="mt-4 text-lg font-extrabold text-[#0B1120]">{truck.name}</h3>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs bg-white rounded-xl border border-slate-200/80 p-3">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Dimensions (L×W×H)
                      </div>
                      <div className="font-bold text-[#0B1120] mt-0.5 tabular-nums">
                        {truck.dimensions}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Body Type
                      </div>
                      <div className="font-bold text-[#0B1120] mt-0.5">{truck.body}</div>
                    </div>
                  </div>

                  <p className="mt-3 text-xs sm:text-sm text-slate-600 leading-relaxed">
                    {truck.idealFor}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectFleetCategory(truck.category)}
                  className="mt-5 w-full min-h-[44px] rounded-xl bg-white hover:bg-[#0B1120] text-[#0B1120] hover:text-white border border-slate-300 hover:border-[#0B1120] text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <span>Select &amp; Book</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 4. ENTERPRISE TRUST: HOW ZUGGI WORKS + SHIPPER BENEFITS               */}
      {/* ===================================================================== */}
      <section className="py-14 sm:py-20 bg-[#F8FAFC]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
          {/* 3-Step How Zuggi Works */}
          <div>
            <div className="text-center max-w-2xl mx-auto mb-10">
              <p className="text-xs font-bold uppercase tracking-widest text-[#F97316]">
                Simple 3-Step Dispatch
              </p>
              <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-[#0B1120] tracking-tight">
                How Zuggi Works
              </h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {HOW_ZUGGI_WORKS.map((item) => (
                <div
                  key={item.step}
                  className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs"
                >
                  <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 text-[#F97316] font-extrabold text-sm flex items-center justify-center tabular-nums">
                    {item.step}
                  </div>
                  <h3 className="mt-4 text-lg font-extrabold text-[#0B1120]">{item.title}</h3>
                  <p className="mt-2 text-sm text-slate-600 leading-relaxed">{item.description}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Shipper Benefits + Control Tower Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#F97316]">
                  Built for Commercial Shippers
                </p>
                <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-[#0B1120] tracking-tight">
                  Direct Transporter Rates. Full Dispatch Accountability.
                </h2>
              </div>

              <div className="space-y-4">
                {SHIPPER_BENEFITS.map((benefit) => {
                  const Icon = benefit.icon;
                  return (
                    <div
                      key={benefit.title}
                      className="bg-white rounded-2xl border border-slate-200 p-5 flex items-start gap-4"
                    >
                      <div className="w-11 h-11 rounded-xl bg-[#0B1120] text-[#10B981] flex items-center justify-center shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-extrabold text-[#0B1120]">{benefit.title}</h3>
                        <p className="mt-1 text-sm text-slate-600 leading-relaxed">
                          {benefit.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Visual + Partner App Callout */}
            <div className="lg:col-span-5 space-y-5">
              <div className="rounded-2xl overflow-hidden border border-slate-200 bg-[#0B1120] shadow-lg">
                {!hubImgFailed ? (
                  <img
                    src={operationsHubImg}
                    alt="Zuggi Guwahati Commercial Freight Control Desk"
                    width={800}
                    height={597}
                    loading="lazy"
                    decoding="async"
                    onError={() => setHubImgFailed(true)}
                    className="w-full h-56 sm:h-64 object-cover"
                  />
                ) : (
                  <div className="h-56 bg-[#0B1120] flex flex-col items-center justify-center text-white p-6 text-center">
                    <Building2 className="w-10 h-10 text-[#F97316] mb-2" />
                    <p className="font-bold text-base">Guwahati 24×7 Freight Control Desk</p>
                  </div>
                )}
                <div className="p-5 text-white space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-emerald-400">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Active Across Assam &amp; 7 Sister States
                    </span>
                  </div>
                  <h3 className="text-lg font-extrabold text-white">
                    Own Commercial Trucks or a Transport Fleet?
                  </h3>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Join Zuggi Partner to receive direct verified loads across Guwahati, Dibrugarh, Silchar, Agartala, and Dimapur with fast UPI/Bank payouts.
                  </p>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        onSwitchPortal ? onSwitchPortal('partner') : navigateSpa('/partner')
                      }
                      className="flex-1 min-h-[46px] px-4 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                    >
                      <span>Open Partner App</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    {!isInstalled && (
                      <button
                        type="button"
                        onClick={() => (isInstallable ? void install() : onOpenInstall?.())}
                        className="min-h-[46px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                      >
                        <Download className="w-4 h-4" />
                        <span>Install App</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 5. FREE LOGISTICS TOOLS + CONTACT DESK                                */}
      {/* ===================================================================== */}
      <section id="contact" className="py-14 sm:py-20 bg-white border-t border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Free B2B Tools Strip */}
          <div className="mb-14 grid grid-cols-1 md:grid-cols-3 gap-4">
            <a
              href="/tools/free-bilty-maker"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/free-bilty-maker');
              }}
              className="p-5 rounded-2xl bg-[#F8FAFC] border border-slate-200 hover:border-[#F97316] transition group"
            >
              <FileCheck className="w-6 h-6 text-[#F97316]" />
              <h3 className="mt-3 text-base font-extrabold text-[#0B1120] group-hover:text-[#F97316] transition">
                Free Bilty Generator
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-600">
                Generate printable GST Lorry Receipts in PDF for Assam &amp; Northeast shipments.
              </p>
            </a>
            <a
              href="/tools/freight-calculator"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/freight-calculator');
              }}
              className="p-5 rounded-2xl bg-[#F8FAFC] border border-slate-200 hover:border-[#F97316] transition group"
            >
              <Package className="w-6 h-6 text-[#F97316]" />
              <h3 className="mt-3 text-base font-extrabold text-[#0B1120] group-hover:text-[#F97316] transition">
                Freight Calculator
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-600">
                Estimate the right truck size and route fare across Guwahati, Assam &amp; Northeast towns.
              </p>
            </a>
            <a
              href="/tools/gst-freight-invoice"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/gst-freight-invoice');
              }}
              className="p-5 rounded-2xl bg-[#F8FAFC] border border-slate-200 hover:border-[#F97316] transition group"
            >
              <IndianRupee className="w-6 h-6 text-[#F97316]" />
              <h3 className="mt-3 text-base font-extrabold text-[#0B1120] group-hover:text-[#F97316] transition">
                GST Invoice Tool
              </h3>
              <p className="mt-1 text-xs sm:text-sm text-slate-600">
                Create RCM 5% or FCM 5%/12% GTA transport tax invoices instantly.
              </p>
            </a>
          </div>

          {/* Contact & Dispatch Desk */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#F97316]">
                  24×7 Guwahati Dispatch HQ
                </p>
                <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold text-[#0B1120] tracking-tight">
                  Talk to Our Commercial Freight Desk
                </h2>
                <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
                  Need dedicated monthly trucks, factory contract lanes, or urgent same-day dispatch? Reach our operations team directly.
                </p>
              </div>

              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-3 p-4 rounded-xl bg-[#F8FAFC] border border-slate-200">
                  <MapPin className="w-5 h-5 text-[#F97316] shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold text-[#0B1120]">Guwahati Headquarters</div>
                    <div className="text-slate-600 text-xs sm:text-sm mt-0.5">
                      Beltola Wholesale Logistics Hub, GS Road, Guwahati, Assam 781028
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 rounded-xl bg-[#F8FAFC] border border-slate-200">
                  <Phone className="w-5 h-5 text-[#10B981] shrink-0" />
                  <div>
                    <div className="font-bold text-[#0B1120]">24×7 Booking &amp; Partner Helpline</div>
                    <a
                      href="tel:+919678944132"
                      className="text-slate-700 font-semibold hover:text-[#F97316] tabular-nums"
                    >
                      +91 96789 44132
                    </a>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-4 rounded-xl bg-[#F8FAFC] border border-slate-200">
                  <Mail className="w-5 h-5 text-[#0B1120] shrink-0" />
                  <div>
                    <div className="font-bold text-[#0B1120]">Enterprise &amp; Billing Desk</div>
                    <a
                      href="mailto:support@zuggi.in"
                      className="text-slate-700 font-semibold hover:text-[#F97316]"
                    >
                      support@zuggi.in
                    </a>
                  </div>
                </div>
                <div className="flex items-start gap-3 p-4 rounded-xl bg-slate-900 text-slate-200 border border-slate-800">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                      Registered Commercial Entity
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-white">
                      Trade Name: {ZUGGI_BUSINESS_INFO.tradeName}
                    </div>
                    <div className="text-xs font-mono text-slate-300">
                      GSTIN: {ZUGGI_BUSINESS_INFO.gstin}
                    </div>
                    <div className="text-xs font-mono text-slate-300">
                      MSME / Udyam: {ZUGGI_BUSINESS_INFO.udyamNumber}
                    </div>
                    <div className="text-xs text-slate-400">
                      Registered HQ: {ZUGGI_BUSINESS_INFO.headquarters}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#F8FAFC] rounded-2xl border border-slate-200 p-5 sm:p-7">
              <h3 className="text-lg font-extrabold text-[#0B1120]">Send a Dispatch Inquiry</h3>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Our Guwahati team responds promptly during business and night-dispatch hours.
              </p>

              <form onSubmit={handleContactSubmit} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="Your name or business"
                      required
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 bg-white text-base text-[#0B1120] outline-none focus:border-[#0B1120]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Mobile Number *
                    </label>
                    <input
                      type="tel"
                      inputMode="tel"
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                      placeholder="+91 98XXX XXXXX"
                      required
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 bg-white text-base text-[#0B1120] outline-none focus:border-[#0B1120]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Email (Optional)
                    </label>
                    <input
                      type="email"
                      value={contactEmail}
                      onChange={(e) => setContactEmail(e.target.value)}
                      placeholder="company@example.com"
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 bg-white text-base text-[#0B1120] outline-none focus:border-[#0B1120]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                      Inquiry Type
                    </label>
                    <select
                      value={contactTopic}
                      onChange={(e) => setContactTopic(e.target.value)}
                      className="w-full h-12 px-3.5 rounded-xl border border-slate-300 bg-white text-base text-[#0B1120] outline-none focus:border-[#0B1120] cursor-pointer"
                    >
                      <option>Book a Commercial Vehicle</option>
                      <option>Enterprise / Monthly Contract Fleet</option>
                      <option>Attach Truck / Fleet Partner</option>
                      <option>Billing, GST &amp; POD Support</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Route, Material &amp; Truck Requirement *
                  </label>
                  <textarea
                    rows={3}
                    value={contactMessage}
                    onChange={(e) => setContactMessage(e.target.value)}
                    placeholder="Example: Need 17ft truck from Guwahati Beltola to Dibrugarh tomorrow morning, 5 MT FMCG boxes."
                    required
                    className="w-full p-3.5 rounded-xl border border-slate-300 bg-white text-base text-[#0B1120] outline-none focus:border-[#0B1120]"
                  />
                </div>

                {contactStatus && (
                  <div
                    className={`p-3.5 rounded-xl text-sm font-semibold flex items-center gap-2 ${
                      contactStatus.type === 'success'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : 'bg-red-50 text-red-800 border border-red-200'
                    }`}
                  >
                    {contactStatus.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" />
                    )}
                    <span>{contactStatus.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={contactSubmitting}
                  className="w-full sm:w-auto min-h-[48px] px-7 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-base font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>{contactSubmitting ? 'Sending Inquiry...' : 'Submit Inquiry'}</span>
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 6. COMMERCIAL FOOTER (GUWAHATI HQ, CORRIDORS, FLEET & LEGAL)          */}
      {/* ===================================================================== */}
      <footer className="bg-[#0B1120] text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
          {/* Top Columns */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#060309] border border-white/15 overflow-hidden flex items-center justify-center shrink-0 shadow-sm">
                  <img
                    src="/zuggi-logo.png"
                    alt="Zuggi Logo"
                    width={40}
                    height={40}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-contain p-0.5"
                  />
                </div>
                <div>
                  <div className="text-lg font-extrabold text-white leading-none">Zuggi</div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Northeast Freight Network
                  </div>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Commercial truck booking, KYC-verified fleet dispatch, and live freight visibility built for Assam and Northeast India.
              </p>
              <div className="text-xs text-slate-400 space-y-1 pt-1">
                <p className="text-slate-200 font-semibold">Guwahati HQ</p>
                <p>Beltola Wholesale Logistics Hub, GS Road, Guwahati, Assam 781028</p>
                <p>+91 96789 44132 · support@zuggi.in</p>
              </div>
              <SocialLinks className="pt-2" />
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-white mb-3">
                Platform &amp; Portals
              </h4>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-400">
                <li>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('customer')}
                    className="hover:text-white transition cursor-pointer"
                  >
                    Shipper Sign In / Post Load
                  </button>
                </li>
                <li>
                  <a
                    href="/partner"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/partner');
                    }}
                    className="hover:text-white transition"
                  >
                    Zuggi Partner App (Drivers &amp; Fleet)
                  </a>
                </li>
                <li>
                  <a
                    href="/corridors"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/corridors');
                    }}
                    className="hover:text-white transition"
                  >
                    Northeast Freight Corridors
                  </a>
                </li>
                <li>
                  <a
                    href="/fleet"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/fleet');
                    }}
                    className="hover:text-white transition"
                  >
                    Commercial Fleet Directory
                  </a>
                </li>
                <li>
                  <a
                    href="/truck-loads"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/truck-loads');
                    }}
                    className="hover:text-white transition"
                  >
                    Daily Truck Loads Board
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-white mb-3">
                Free Logistics Tools
              </h4>
              <ul className="space-y-2 text-xs sm:text-sm text-slate-400">
                <li>
                  <a
                    href="/tools/free-bilty-maker"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/tools/free-bilty-maker');
                    }}
                    className="hover:text-white transition"
                  >
                    Free Bilty Generator
                  </a>
                </li>
                <li>
                  <a
                    href="/tools/freight-calculator"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/tools/freight-calculator');
                    }}
                    className="hover:text-white transition"
                  >
                    Freight Calculator
                  </a>
                </li>
                <li>
                  <a
                    href="/tools/gst-freight-invoice"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/tools/gst-freight-invoice');
                    }}
                    className="hover:text-white transition"
                  >
                    GST Invoice Tool
                  </a>
                </li>
                <li>
                  <a
                    href="/guides"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/guides');
                    }}
                    className="hover:text-white transition"
                  >
                    Logistics Guides &amp; Knowledge Hub
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-white mb-3">
                Northeast City Hubs
              </h4>
              <ul className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs text-slate-400">
                <li>
                  <a
                    href="/truck-booking-guwahati"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/truck-booking-guwahati');
                    }}
                    className="text-orange-300 hover:text-white transition font-semibold"
                  >
                    Guwahati
                  </a>
                </li>
                {SEO_LOCATIONS.slice(0, 7).map((hub) => (
                  <li key={hub.slug}>
                    <a
                      href={hub.path}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateSpa(hub.path);
                      }}
                      className="hover:text-white transition"
                    >
                      {hub.city}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Focused Top 10 Northeast Corridors + View All Corridors Link */}
          <div className="pt-8 border-t border-slate-800/90 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Top Northeast Freight Corridors
              </p>
              <a
                href="/corridors"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/corridors');
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#F97316] hover:text-orange-300 transition whitespace-nowrap"
              >
                <span>View All Corridors</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-400">
              {TOP_PRIORITY_CORRIDOR_SLUGS.map((slug) => {
                const corridor = SEO_CORRIDORS.find((c) => c.slug === slug);
                if (!corridor) return null;
                return (
                  <a
                    key={corridor.slug}
                    href={`/corridors/${corridor.slug}`}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa(`/corridors/${corridor.slug}`);
                    }}
                    className="hover:text-white transition whitespace-nowrap"
                  >
                    {corridor.originCity}–{corridor.destinationCity}
                  </a>
                );
              })}
            </div>
          </div>

          {/* Registered Commercial Entity Trust Strip */}
          <div className="pt-6 border-t border-slate-800/90">
            <div className="rounded-xl bg-slate-900/90 border border-slate-800 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-400 shrink-0">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Registered Commercial Entity</span>
              </div>
              <p className="text-xs sm:text-[13px] font-mono text-slate-200 tracking-tight">
                {ZUGGI_BUSINESS_INFO.registeredEntityLine}
              </p>
            </div>
          </div>

          {/* Bottom Copyright & Legal Bar */}
          <div className="pt-5 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <p>© {new Date().getFullYear()} {ZUGGI_BUSINESS_INFO.tradeName}. All rights reserved.</p>
            <div className="flex flex-wrap items-center justify-center gap-4 text-slate-400">
              <a
                href="/privacy-policy"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/privacy-policy');
                }}
                className="hover:text-white transition"
              >
                Privacy Policy
              </a>
              <a
                href="/account-deletion"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/account-deletion');
                }}
                className="hover:text-white transition"
              >
                Account Deletion
              </a>
              <a
                href="/terms"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/terms');
                }}
                className="hover:text-white transition"
              >
                Terms &amp; Conditions
              </a>
              <a
                href="/refund-policy"
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa('/refund-policy');
                }}
                className="hover:text-white transition"
              >
                Cancellation &amp; Refund Policy
              </a>
            </div>
            <p>Verified KYC Fleet · Delivery OTP · GST Compliant</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
