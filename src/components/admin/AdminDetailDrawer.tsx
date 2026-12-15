import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  IndianRupee,
  KeyRound,
  Loader2,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Truck,
  User as UserIcon,
  X,
  XCircle,
  ZoomIn
} from 'lucide-react';
import { Booking, CommercialVehicle, LoadItem, Quotation, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { formatIstDateTime } from '../../utils/dateTime';
import type { EditableEntityTable } from './AdminEntityEditModal';

export type AdminDetailTarget =
  | { kind: 'load'; id: string }
  | { kind: 'driver'; id: string }
  | { kind: 'customer'; id: string };

interface AdminDetailDrawerProps {
  target: AdminDetailTarget;
  users: User[];
  vehicles: CommercialVehicle[];
  loads: LoadItem[];
  bookings: Booking[];
  quotations: Quotation[];
  reviewingKyc: boolean;
  onClose: () => void;
  onNavigateTarget: (next: AdminDetailTarget) => void;
  onOpenEdit: (table: EditableEntityTable, record: Record<string, any>) => void;
  onReviewDriverKyc: (userId: string, decision: 'APPROVED' | 'REJECTED', reason?: string) => Promise<void>;
  onViewInvoice: (bookingId: string) => void;
}

function formatWaLink(phone?: string, message?: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return null;
  const text = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/91${digits}${text}`;
}

function formatTelLink(phone?: string): string | null {
  const digits = String(phone || '').replace(/\D/g, '').slice(-10);
  if (digits.length !== 10) return null;
  return `tel:+91${digits}`;
}

export const AdminDetailDrawer: React.FC<AdminDetailDrawerProps> = ({
  target,
  users,
  vehicles,
  loads,
  bookings,
  quotations,
  reviewingKyc,
  onClose,
  onNavigateTarget,
  onOpenEdit,
  onReviewDriverKyc,
  onViewInvoice
}) => {
  const [zoomedImage, setZoomedImage] = useState<{ label: string; url: string } | null>(null);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [showRejectBox, setShowRejectBox] = useState<boolean>(false);
  const [onDemandUserDocs, setOnDemandUserDocs] = useState<{
    selfieUrl?: string;
    dlUrl?: string;
    panUrl?: string;
    aadhaarUrl?: string;
  }>({});
  const [onDemandVehicleDocs, setOnDemandVehicleDocs] = useState<
    Record<string, { rcUrl?: string; insuranceUrl?: string; fitnessUrl?: string }>
  >({});
  const [loadingDriverDocs, setLoadingDriverDocs] = useState<boolean>(false);

  useEffect(() => {
    if (target.kind !== 'driver' || !target.id) {
      setOnDemandUserDocs({});
      setOnDemandVehicleDocs({});
      return;
    }
    let cancelled = false;
    setLoadingDriverDocs(true);
    setOnDemandUserDocs({});
    setOnDemandVehicleDocs({});

    const linkedVehicles = vehicles.filter(
      (v) => v.ownerId === target.id || v.assignedDriverId === target.id
    );

    const run = async () => {
      try {
        const [uRes, ...vResults] = await Promise.all([
          zuggiOpsClient.fetchUserKycDocuments(target.id),
          ...linkedVehicles.map((v) =>
            zuggiOpsClient.fetchVehicleKycDocuments(v.id).then((res) => ({ vehicleId: v.id, res }))
          )
        ]);
        if (cancelled) return;
        if (uRes?.success && uRes.documents) {
          setOnDemandUserDocs(uRes.documents);
        }
        const vMap: Record<string, { rcUrl?: string; insuranceUrl?: string; fitnessUrl?: string }> = {};
        for (const item of vResults) {
          if (item.res?.success && item.res.documents) {
            vMap[item.vehicleId] = item.res.documents;
          }
        }
        setOnDemandVehicleDocs(vMap);
      } finally {
        if (!cancelled) setLoadingDriverDocs(false);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [target.kind, target.id]);

  // Resolve entity based on kind + id (also supports clicking a bookingId for load details)
  const resolved = useMemo(() => {
    if (target.kind === 'load') {
      const directLoad = loads.find((l) => l.id === target.id);
      const linkedBooking = directLoad
        ? bookings.find((b) => b.id === directLoad.assignedBookingId || b.loadId === directLoad.id)
        : bookings.find((b) => b.id === target.id);
      const load = directLoad || (linkedBooking ? loads.find((l) => l.id === linkedBooking.loadId) : undefined);
      const bids = load
        ? quotations
            .filter((q) => q.loadId === load.id)
            .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
        : [];
      const shipper = users.find((u) => u.id === (load?.customerId || linkedBooking?.customerId));
      const driverId = linkedBooking?.driverId || linkedBooking?.transporterId;
      const driver = driverId ? users.find((u) => u.id === driverId) : undefined;
      const vehicle = linkedBooking?.vehicleId
        ? vehicles.find((v) => v.id === linkedBooking.vehicleId)
        : undefined;
      return { load, booking: linkedBooking, bids, shipper, driver, vehicle };
    }

    if (target.kind === 'driver') {
      const driver = users.find((u) => u.id === target.id);
      const driverVehicles = vehicles.filter(
        (v) => v.ownerId === target.id || v.assignedDriverId === target.id
      );
      const driverBookings = bookings
        .filter((b) => b.driverId === target.id || b.transporterId === target.id)
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      const driverBids = quotations
        .filter((q) => q.transporterId === target.id)
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      const partnerApp = driver ? logisticsStore.getPartnerApplicationByUserId(driver.id) : undefined;
      return { driver, driverVehicles, driverBookings, driverBids, partnerApp };
    }

    const customer = users.find((u) => u.id === target.id);
    const customerLoads = loads
      .filter((l) => l.customerId === target.id)
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    const customerBookings = bookings
      .filter((b) => b.customerId === target.id)
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    return { customer, customerLoads, customerBookings };
  }, [target, users, vehicles, loads, bookings, quotations]);

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex justify-end"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white w-full max-w-2xl h-full flex flex-col border-l border-[#E6DCE4] shadow-2xl text-[#171318]"
        >
          {/* Drawer Header */}
          <div className="px-6 py-4 bg-[#171318] text-white flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF85B7] block">
                {target.kind === 'load'
                  ? 'One-Click Load & Booking Inspection'
                  : target.kind === 'driver'
                  ? 'One-Click Driver & KYC Profile'
                  : 'One-Click Shipper / Customer Profile'}
              </span>
              <h3 className="text-base font-black truncate">
                {target.kind === 'load'
                  ? resolved.load
                    ? `${resolved.load.pickup.city} → ${resolved.load.delivery.city} (#${resolved.load.id.slice(-8)})`
                    : resolved.booking
                    ? `${resolved.booking.pickup.city} → ${resolved.booking.delivery.city} (#${resolved.booking.id.slice(-8)})`
                    : `Record #${target.id}`
                  : target.kind === 'driver'
                  ? resolved.driver?.name || `Driver #${target.id}`
                  : resolved.customer?.businessName || resolved.customer?.name || `Customer #${target.id}`}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer shrink-0"
              aria-label="Close details"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs">
            {/* ==================== MODE 1: LOAD / BOOKING DETAILS ==================== */}
            {target.kind === 'load' && (() => {
              const { load, booking, bids = [], shipper, driver, vehicle } = resolved as {
                load?: LoadItem;
                booking?: Booking;
                bids: Quotation[];
                shipper?: User;
                driver?: User;
                vehicle?: CommercialVehicle;
              };

              if (!load && !booking) {
                return (
                  <div className="p-8 text-center text-[#6B6470]">
                    Load / Booking record <span className="font-mono">{target.id}</span> was not found.
                  </div>
                );
              }

              const freightAmount = Number(booking?.totalAgreedAmountInr || load?.targetBudgetInr || 0);
              const commissionAmount = Number(
                booking?.partnerCommissionAmount ??
                  booking?.platformCommissionInr ??
                  Math.round(freightAmount * 0.05)
              );
              const deliveryOtp =
                booking?.deliveryPodPin ||
                booking?.deliveryOtp ||
                load?.deliveryPodPin ||
                load?.deliveryOtp ||
                'Not generated';
              const status = booking?.status || load?.status || 'posted';

              return (
                <>
                  {/* Status & Quick Actions Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl bg-[#F8F6F8] border border-[#E6DCE4]">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black text-[#E83E83]">
                          Load #{load?.id || booking?.loadId}
                        </span>
                        {booking && (
                          <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white border border-[#E6DCE4] text-[#171318] font-bold">
                            Booking #{booking.id.slice(-8)}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#6B6470] flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Posted: {formatIstDateTime(load?.createdAt || booking?.createdAt)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2.5 py-1 rounded-lg bg-[#171318] text-white font-mono text-[11px] font-bold uppercase">
                        {status.replace(/_/g, ' ')}
                      </span>
                      {booking && (
                        <button
                          type="button"
                          onClick={() => onViewInvoice(booking.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E6DCE4] hover:bg-gray-100 text-[#171318] font-bold cursor-pointer"
                        >
                          Invoice
                        </button>
                      )}
                      {load && (
                        <button
                          type="button"
                          onClick={() => onOpenEdit('zuggi_loads', load)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] text-white font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" /> Edit Load
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Financials + Delivery OTP Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                      <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                        Freight Amount
                      </span>
                      <span className="text-lg font-black font-mono text-emerald-900 tabular-nums">
                        ₹{freightAmount.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-[#FFF0F6] border border-[#E83E83]/25">
                      <span className="text-[10px] font-bold uppercase text-[#E83E83] block">
                        5% Platform Commission
                      </span>
                      <span className="text-lg font-black font-mono text-[#171318] tabular-nums">
                        ₹{commissionAmount.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
                      <span className="text-[10px] font-bold uppercase text-amber-800 flex items-center gap-1">
                        <KeyRound className="w-3 h-3" /> Delivery OTP
                      </span>
                      <span className="text-lg font-black font-mono tracking-widest text-amber-950">
                        {deliveryOtp}
                      </span>
                    </div>
                  </div>

                  {/* Full Pickup & Drop Route */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-4 rounded-2xl bg-[#F8F6F8] border border-[#E6DCE4] space-y-1">
                      <span className="text-[10px] font-bold uppercase text-emerald-700 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" /> Pickup Origin
                      </span>
                      <div className="font-extrabold text-sm text-[#171318]">
                        {(load?.pickup || booking?.pickup)?.city}, {(load?.pickup || booking?.pickup)?.state}
                      </div>
                      <p className="text-[#6B6470]">{(load?.pickup || booking?.pickup)?.address}</p>
                      <p className="font-mono text-[11px] text-[#171318] pt-1">
                        {(load?.pickup || booking?.pickup)?.contactName} · {(load?.pickup || booking?.pickup)?.contactPhone}
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-[#F8F6F8] border border-[#E6DCE4] space-y-1">
                      <span className="text-[10px] font-bold uppercase text-[#E83E83] flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" /> Delivery Destination
                      </span>
                      <div className="font-extrabold text-sm text-[#171318]">
                        {(load?.delivery || booking?.delivery)?.city}, {(load?.delivery || booking?.delivery)?.state}
                      </div>
                      <p className="text-[#6B6470]">{(load?.delivery || booking?.delivery)?.address}</p>
                      <p className="font-mono text-[11px] text-[#171318] pt-1">
                        {load?.receiverName || (load?.delivery || booking?.delivery)?.contactName} ·{' '}
                        {load?.receiverPhone || (load?.delivery || booking?.delivery)?.contactPhone}
                      </p>
                    </div>
                  </div>

                  {/* Material, Weight, Vehicle Type */}
                  <div className="p-4 rounded-2xl bg-white border border-[#E6DCE4] grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <span className="text-[10px] text-[#6B6470] uppercase font-bold block">Material</span>
                      <span className="font-bold text-[#171318]">
                        {load?.goodsDescription || booking?.goodsDescription || 'Commercial Freight'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#6B6470] uppercase font-bold block">Weight</span>
                      <span className="font-mono font-bold text-[#171318]">
                        {load?.weightKg || booking?.weightKg || 0} kg
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#6B6470] uppercase font-bold block">Vehicle Type</span>
                      <span className="font-bold uppercase text-[#171318]">
                        {(load?.requiredVehicleCategory || vehicle?.category || 'Commercial').replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#6B6470] uppercase font-bold block">Distance</span>
                      <span className="font-mono font-bold text-[#171318]">
                        {load?.estimatedDistanceKm || '—'} km
                      </span>
                    </div>
                  </div>

                  {/* Linked Shipper & Assigned Driver (Clickable!) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-4 rounded-2xl bg-white border border-[#E6DCE4] space-y-2">
                      <span className="text-[10px] font-bold uppercase text-[#6B6470] flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-[#E83E83]" /> Customer / Shipper
                      </span>
                      {shipper ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onNavigateTarget({ kind: 'customer', id: shipper.id })}
                            className="text-left font-black text-sm text-[#171318] hover:text-[#E83E83] underline decoration-dotted cursor-pointer block"
                          >
                            {shipper.businessName || shipper.name}
                          </button>
                          <div className="font-mono text-[11px] text-[#6B6470]">{shipper.phone}</div>
                        </>
                      ) : (
                        <div className="text-[#6B6470]">{load?.customerName || 'Shipper record'}</div>
                      )}
                    </div>

                    <div className="p-4 rounded-2xl bg-white border border-[#E6DCE4] space-y-2">
                      <span className="text-[10px] font-bold uppercase text-[#6B6470] flex items-center gap-1">
                        <Truck className="w-3.5 h-3.5 text-emerald-600" /> Assigned Driver &amp; Truck
                      </span>
                      {driver ? (
                        <div className="flex items-center gap-2.5">
                          {driver.selfieUrl ? (
                            <img
                              src={driver.selfieUrl}
                              alt={driver.name}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-xl object-cover border border-[#E6DCE4]"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-xl bg-[#171318] text-white font-bold flex items-center justify-center">
                              {driver.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <button
                              type="button"
                              onClick={() => onNavigateTarget({ kind: 'driver', id: driver.id })}
                              className="text-left font-black text-sm text-[#171318] hover:text-[#E83E83] underline decoration-dotted cursor-pointer block"
                            >
                              {driver.name}
                            </button>
                            <div className="font-mono text-[11px] text-[#6B6470]">
                              {driver.phone} · {vehicle?.registrationNumber || 'Assigned'}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="text-[#6B6470]">No driver assigned yet</div>
                      )}
                    </div>
                  </div>

                  {/* All Received Bids from zuggi_bids with IST Timestamps */}
                  <div className="rounded-2xl border border-[#E6DCE4] overflow-hidden">
                    <div className="px-4 py-3 bg-[#F8F6F8] border-b border-[#E6DCE4] flex items-center justify-between">
                      <span className="font-extrabold text-[#171318]">
                        Received Driver Bids ({bids.length})
                      </span>
                      <span className="text-[10px] font-mono text-[#6B6470]">zuggi_bids</span>
                    </div>
                    {bids.length === 0 ? (
                      <div className="p-5 text-center text-[#6B6470]">
                        No driver bids submitted for this load yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-[#E6DCE4]">
                        {bids.map((bid) => (
                          <div key={bid.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-0.5">
                              <button
                                type="button"
                                onClick={() => onNavigateTarget({ kind: 'driver', id: bid.transporterId })}
                                className="font-bold text-[#171318] hover:text-[#E83E83] underline decoration-dotted cursor-pointer text-left"
                              >
                                {bid.driverName || bid.transporterName}
                              </button>
                              <div className="text-[11px] text-[#6B6470] font-mono">
                                {bid.vehicleRegNumber} · {bid.transporterPhone}
                              </div>
                              <div className="text-[10px] text-[#6B6470] flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                <span>Bid Submitted: {formatIstDateTime(bid.createdAt)}</span>
                              </div>
                              {bid.notes && (
                                <p className="text-[11px] italic text-[#6B6470]">&quot;{bid.notes}&quot;</p>
                              )}
                            </div>
                            <div className="text-right space-y-1">
                              <div className="font-mono font-black text-sm text-emerald-700">
                                ₹{bid.quoteAmountInr.toLocaleString('en-IN')}
                              </div>
                              <span
                                className={`inline-block px-2 py-0.5 rounded font-mono text-[10px] font-bold uppercase ${
                                  bid.status === 'accepted'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : bid.status === 'rejected'
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {bid.status}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            {/* ==================== MODE 2: DRIVER DETAILS ==================== */}
            {target.kind === 'driver' && (() => {
              const {
                driver,
                driverVehicles = [],
                driverBookings = [],
                partnerApp
              } = resolved as {
                driver?: User;
                driverVehicles: CommercialVehicle[];
                driverBookings: Booking[];
                partnerApp?: ReturnType<typeof logisticsStore.getPartnerApplicationByUserId>;
              };

              if (!driver) {
                return (
                  <div className="p-8 text-center text-[#6B6470]">
                    Driver profile <span className="font-mono">{target.id}</span> was not found.
                  </div>
                );
              }

              const kycStatus = driver.kycStatus || (driver.isVerified ? 'APPROVED' : 'PENDING');
              const selfieUrl = onDemandUserDocs.selfieUrl || driver.selfieUrl || partnerApp?.profilePhotoUrl || null;
              const telHref = formatTelLink(driver.phone);
              const waHref = formatWaLink(
                driver.phone,
                `Namaste ${driver.name}, contacting you from Zuggi Operations Desk.`
              );

              const docItems: Array<{ label: string; url?: string }> = [
                {
                  label: 'Driving License (DL)',
                  url: onDemandUserDocs.dlUrl || driver.dlUrl || partnerApp?.documents?.find((d) => d.category === 'dl')?.fileUrl
                },
                {
                  label: 'PAN Card',
                  url: onDemandUserDocs.panUrl || driver.panUrl || partnerApp?.documents?.find((d) => d.category === 'pan')?.fileUrl
                },
                {
                  label: 'Aadhaar Card',
                  url: onDemandUserDocs.aadhaarUrl || driver.aadhaarUrl || partnerApp?.documents?.find((d) => d.category === 'aadhaar')?.fileUrl
                },
                ...driverVehicles.flatMap((v) => {
                  const vDocs = onDemandVehicleDocs[v.id] || {};
                  const items: Array<{ label: string; url?: string }> = [
                    {
                      label: `Vehicle RC (${v.registrationNumber})`,
                      url: vDocs.rcUrl || v.rcUrl || v.documents?.find((d) => d.type === 'rc')?.documentUrl
                    }
                  ];
                  const insUrl = vDocs.insuranceUrl || v.insuranceUrl;
                  if (insUrl) {
                    items.push({ label: `Insurance (${v.registrationNumber})`, url: insUrl });
                  }
                  const fitUrl = vDocs.fitnessUrl || v.fitnessUrl;
                  if (fitUrl) {
                    items.push({ label: `Fitness (${v.registrationNumber})`, url: fitUrl });
                  }
                  return items;
                })
              ];

              return (
                <>
                  {/* Driver Identity Hero with Selfie + Call & WhatsApp */}
                  <div className="p-4 rounded-2xl bg-[#F8F6F8] border border-[#E6DCE4] flex flex-col sm:flex-row items-start gap-4">
                    <div className="shrink-0">
                      {selfieUrl ? (
                        <button
                          type="button"
                          onClick={() => setZoomedImage({ label: `${driver.name} — Live Selfie`, url: selfieUrl })}
                          className="relative group rounded-2xl overflow-hidden border-2 border-[#E83E83]/40 w-24 h-24 block cursor-pointer"
                          title="Click to zoom selfie"
                        >
                          <img src={selfieUrl} alt={driver.name} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition">
                            <ZoomIn className="w-5 h-5" />
                          </span>
                        </button>
                      ) : (
                        <div className="w-24 h-24 rounded-2xl bg-[#171318] text-white font-black text-2xl flex items-center justify-center">
                          {driver.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>

                    <div className="flex-1 space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-base font-black text-[#171318]">{driver.name}</h4>
                          <p className="text-[11px] text-[#6B6470]">
                            {driver.businessName || 'Independent Driver'} · {driver.role.replace(/_/g, ' ').toUpperCase()} · {driver.city || 'Assam'}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase ${
                            kycStatus === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : kycStatus === 'REJECTED'
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          KYC: {kycStatus}
                        </span>
                      </div>

                      <div className="font-mono text-xs font-bold text-[#171318]">
                        {driver.phone} {driver.email ? `· ${driver.email}` : ''}
                      </div>

                      <div className="text-[11px] text-[#6B6470]">
                        Joined: {formatIstDateTime(driver.createdAt)}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {telHref && (
                          <a
                            href={telHref}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5"
                          >
                            <Phone className="w-3.5 h-3.5" /> Call Driver
                          </a>
                        )}
                        {waHref && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5b] text-white font-bold inline-flex items-center gap-1.5"
                          >
                            <MessageSquare className="w-3.5 h-3.5" /> WhatsApp
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenEdit('zuggi_users', driver)}
                          className="px-3 py-1.5 rounded-xl bg-[#171318] hover:bg-black text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit User
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Quick KYC Approve / Reject with Reason */}
                  <div className="p-4 rounded-2xl bg-white border border-[#E6DCE4] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h5 className="font-extrabold text-[#171318] flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-[#E83E83]" /> KYC Verification Action
                        </h5>
                        {driver.kycRejectionReason && (
                          <p className="text-[11px] text-rose-600 font-semibold mt-0.5">
                            Last rejection reason: {driver.kycRejectionReason}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={reviewingKyc}
                          onClick={() => void onReviewDriverKyc(driver.id, 'APPROVED')}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve KYC
                        </button>
                        <button
                          type="button"
                          disabled={reviewingKyc}
                          onClick={() => setShowRejectBox((v) => !v)}
                          className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    </div>

                    {showRejectBox && (
                      <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-gray-100">
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Enter rejection reason (e.g. Blurry DL photo or mismatched RC)..."
                          className="flex-1 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-xs text-[#171318]"
                        />
                        <button
                          type="button"
                          disabled={reviewingKyc || rejectReason.trim().length < 3}
                          onClick={async () => {
                            await onReviewDriverKyc(driver.id, 'REJECTED', rejectReason.trim());
                            setRejectReason('');
                            setShowRejectBox(false);
                          }}
                          className="px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white font-extrabold cursor-pointer"
                        >
                          Confirm Reject
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Registered Vehicles from zuggi_vehicles */}
                  <div className="rounded-2xl border border-[#E6DCE4] overflow-hidden">
                    <div className="px-4 py-3 bg-[#F8F6F8] border-b border-[#E6DCE4] flex items-center justify-between">
                      <span className="font-extrabold text-[#171318]">
                        Registered Vehicles ({driverVehicles.length})
                      </span>
                      <span className="text-[10px] font-mono text-[#6B6470]">zuggi_vehicles</span>
                    </div>
                    {driverVehicles.length === 0 ? (
                      <div className="p-4 text-center text-[#6B6470]">No vehicles linked to this driver.</div>
                    ) : (
                      <div className="divide-y divide-[#E6DCE4]">
                        {driverVehicles.map((v) => (
                          <div key={v.id} className="p-3.5 flex items-center justify-between gap-2">
                            <div>
                              <span className="font-mono font-black text-sm text-[#171318] block">
                                {v.registrationNumber}
                              </span>
                              <span className="text-[11px] text-[#6B6470]">
                                {v.modelName} · {v.category.replace(/_/g, ' ')} ·{' '}
                                {v.capacityTons ?? (v.capacityKg / 1000).toFixed(1)}T
                              </span>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                v.verificationStatus === 'verified'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {v.verificationStatus}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Uploaded KYC Documents with Zoom Preview */}
                  <div className="rounded-2xl border border-[#E6DCE4] overflow-hidden">
                    <div className="px-4 py-3 bg-[#F8F6F8] border-b border-[#E6DCE4] flex items-center justify-between gap-2">
                      <span className="font-extrabold text-[#171318]">
                        Uploaded KYC Documents (Click to Zoom)
                      </span>
                      {loadingDriverDocs && (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#E83E83]">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Loading Drive docs…
                        </span>
                      )}
                    </div>
                    <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {docItems.map((doc) => (
                        <div
                          key={doc.label}
                          className="rounded-xl border border-[#E6DCE4] overflow-hidden bg-[#F8F6F8] flex flex-col"
                        >
                          <div className="px-2.5 py-1.5 text-[10px] font-bold text-[#171318] border-b border-[#E6DCE4] truncate">
                            {doc.label}
                          </div>
                          {doc.url ? (
                            <button
                              type="button"
                              onClick={() => setZoomedImage({ label: doc.label, url: doc.url! })}
                              className="relative h-24 w-full bg-white group cursor-pointer overflow-hidden"
                            >
                              <img
                                src={doc.url}
                                alt={doc.label}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white text-[10px] font-bold gap-1 transition">
                                <ZoomIn className="w-3.5 h-3.5" /> Zoom
                              </span>
                            </button>
                          ) : (
                            <div className="h-24 flex items-center justify-center text-[10px] text-[#6B6470]">
                              Not uploaded
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Trip History */}
                  <div className="rounded-2xl border border-[#E6DCE4] overflow-hidden">
                    <div className="px-4 py-3 bg-[#F8F6F8] border-b border-[#E6DCE4]">
                      <span className="font-extrabold text-[#171318]">
                        Trip History ({driverBookings.length})
                      </span>
                    </div>
                    {driverBookings.length === 0 ? (
                      <div className="p-4 text-center text-[#6B6470]">No trips assigned to this driver yet.</div>
                    ) : (
                      <div className="divide-y divide-[#E6DCE4]">
                        {driverBookings.map((b) => (
                          <div key={b.id} className="p-3.5 flex items-center justify-between gap-2">
                            <div>
                              <button
                                type="button"
                                onClick={() => onNavigateTarget({ kind: 'load', id: b.loadId || b.id })}
                                className="font-bold text-[#171318] hover:text-[#E83E83] underline decoration-dotted cursor-pointer text-left"
                              >
                                {b.pickup.city} → {b.delivery.city} (#{b.id.slice(-6)})
                              </button>
                              <div className="text-[10px] text-[#6B6470]">
                                {formatIstDateTime(b.createdAt)} · Status: <strong className="uppercase">{b.status}</strong>
                              </div>
                            </div>
                            <span className="font-mono font-bold text-emerald-700">
                              ₹{(Number(b.totalAgreedAmountInr) || 0).toLocaleString('en-IN')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            {/* ==================== MODE 3: CUSTOMER / SHIPPER DETAILS ==================== */}
            {target.kind === 'customer' && (() => {
              const {
                customer,
                customerLoads = [],
                customerBookings = []
              } = resolved as {
                customer?: User;
                customerLoads: LoadItem[];
                customerBookings: Booking[];
              };

              if (!customer) {
                return (
                  <div className="p-8 text-center text-[#6B6470]">
                    Customer profile <span className="font-mono">{target.id}</span> was not found.
                  </div>
                );
              }

              const telHref = formatTelLink(customer.phone);
              const waHref = formatWaLink(
                customer.phone,
                `Namaste ${customer.name}, contacting you from Zuggi Logistics Support.`
              );
              const totalSpend = customerBookings.reduce(
                (sum, b) => sum + (Number(b.totalAgreedAmountInr) || 0),
                0
              );

              return (
                <>
                  {/* Customer Hero Card */}
                  <div className="p-4 rounded-2xl bg-[#F8F6F8] border border-[#E6DCE4] space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-12 rounded-2xl bg-[#E83E83] text-white font-black text-lg flex items-center justify-center shrink-0">
                          {(customer.businessName || customer.name).slice(0, 2).toUpperCase()}
                        </div>
                        <div>
                          <h4 className="text-base font-black text-[#171318]">
                            {customer.businessName || customer.name}
                          </h4>
                          <p className="text-[11px] text-[#6B6470]">
                            Contact: <strong>{customer.name}</strong> · {customer.city || 'Assam'}, {customer.state || 'Assam'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenEdit('zuggi_users', customer)}
                        className="px-3 py-1.5 rounded-xl bg-[#171318] hover:bg-black text-white font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Edit3 className="w-3.5 h-3.5" /> Edit
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] pt-1">
                      <div className="p-2.5 rounded-xl bg-white border border-[#E6DCE4]">
                        <span className="text-[#6B6470] block">Mobile Number</span>
                        <span className="font-mono font-bold text-[#171318]">{customer.phone}</span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-[#E6DCE4]">
                        <span className="text-[#6B6470] block">Email</span>
                        <span className="font-semibold text-[#171318] truncate block">
                          {customer.email && !customer.email.trim().toLowerCase().endsWith('@zuggi.in')
                            ? customer.email
                            : 'No email provided'}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-[#E6DCE4]">
                        <span className="text-[#6B6470] block">GSTIN</span>
                        <span className="font-mono font-bold text-[#171318]">
                          {customer.gstin || 'Not provided'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {telHref && (
                        <a
                          href={telHref}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold inline-flex items-center gap-1.5"
                        >
                          <Phone className="w-3.5 h-3.5" /> Call Customer
                        </a>
                      )}
                      {waHref && (
                        <a
                          href={waHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5b] text-white font-bold inline-flex items-center gap-1.5"
                        >
                          <MessageSquare className="w-3.5 h-3.5" /> WhatsApp
                        </a>
                      )}
                      <span className="text-[11px] text-[#6B6470] ml-auto">
                        Registered: {formatIstDateTime(customer.createdAt)}
                      </span>
                    </div>
                  </div>

                  {/* Summary Stats */}
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="p-3 rounded-2xl bg-white border border-[#E6DCE4]">
                      <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Total Loads</span>
                      <span className="text-lg font-black font-mono text-[#171318]">{customerLoads.length}</span>
                    </div>
                    <div className="p-3 rounded-2xl bg-white border border-[#E6DCE4]">
                      <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Bookings</span>
                      <span className="text-lg font-black font-mono text-[#E83E83]">{customerBookings.length}</span>
                    </div>
                    <div className="p-3 rounded-2xl bg-white border border-[#E6DCE4]">
                      <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Total Freight</span>
                      <span className="text-lg font-black font-mono text-emerald-700">
                        ₹{totalSpend.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  {/* Booking & Load History */}
                  <div className="rounded-2xl border border-[#E6DCE4] overflow-hidden">
                    <div className="px-4 py-3 bg-[#F8F6F8] border-b border-[#E6DCE4]">
                      <span className="font-extrabold text-[#171318]">
                        Loads &amp; Booking History ({customerLoads.length})
                      </span>
                    </div>
                    {customerLoads.length === 0 ? (
                      <div className="p-5 text-center text-[#6B6470]">No loads posted by this shipper yet.</div>
                    ) : (
                      <div className="divide-y divide-[#E6DCE4]">
                        {customerLoads.map((l) => (
                          <div key={l.id} className="p-3.5 flex items-center justify-between gap-2">
                            <div>
                              <button
                                type="button"
                                onClick={() => onNavigateTarget({ kind: 'load', id: l.id })}
                                className="font-bold text-[#171318] hover:text-[#E83E83] underline decoration-dotted cursor-pointer text-left"
                              >
                                {l.pickup.city} → {l.delivery.city} (#{l.id.slice(-6)})
                              </button>
                              <div className="text-[11px] text-[#6B6470]">
                                {l.goodsDescription} · Posted {formatIstDateTime(l.createdAt)}
                              </div>
                            </div>
                            <div className="text-right">
                              <span className="font-mono font-bold text-[#171318] block">
                                ₹{(l.targetBudgetInr || 0).toLocaleString('en-IN')}
                              </span>
                              <span className="text-[10px] font-mono uppercase text-[#6B6470]">{l.status}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      </div>

      {/* Fullscreen Document / Selfie Zoom Preview */}
      {zoomedImage && (
        <div
          onClick={() => setZoomedImage(null)}
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#171318] border border-gray-700 rounded-2xl max-w-3xl w-full overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-gray-800 flex items-center justify-between text-white">
              <span className="text-xs font-extrabold">{zoomedImage.label}</span>
              <div className="flex items-center gap-2">
                <a
                  href={zoomedImage.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-[#FF85B7] hover:underline flex items-center gap-1"
                >
                  Open Original <ExternalLink className="w-3 h-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setZoomedImage(null)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 flex items-center justify-center bg-black max-h-[80vh] overflow-auto">
              <img
                src={zoomedImage.url}
                alt={zoomedImage.label}
                referrerPolicy="no-referrer"
                className="max-h-[72vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
