import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  PackagePlus,
  Truck,
  Clock,
  FileText,
  Radio,
  ShieldCheck,
  Navigation,
  CheckCircle2,
  Download,
  Eye,
  KeyRound,
  RefreshCw,
  FileSpreadsheet,
  LifeBuoy,
  ArrowRight,
  MapPin,
  ExternalLink,
  X,
  RotateCcw,
  Package,
  Copy,
  Check,
  Ban
} from 'lucide-react';
import { LoadItem, User, Booking } from '../../types';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { exportCustomerBookingsToCsv } from '../../utils/csvExport';
import { LiveTelemetryFallbackMap } from '../maps/LiveTelemetryFallbackMap';
import { CustomerTrustHub } from '../trust/CustomerTrustHub';
import type { RebookTripPrefill } from '../../services/businessClient';
import { formatIstDateTime } from '../../utils/dateTime';
import { dedupeById } from '../../utils/idempotency';
import { navigateSpa } from '../../utils/seo';
import { getCustomerWhatsAppLoadUrl } from '../../constants/whatsapp';
import { WhatsAppIcon } from '../shared/FloatingWhatsAppButton';
import { showToast } from '../shared/Toast';
import {
  buildHandoverPinWhatsAppUrl,
  copyPinSafely,
  resolveLoadHandoverPins
} from '../../utils/handoverPins';
import { resolveLoadPartnerDisplay } from '../../utils/partnerAssignment';
import {
  extractCancellationMetadata,
  isLoadOrBookingCancelled,
  MASKED_CANCELLED_CONTACT_TEXT
} from '../../utils/loadCancellation';

interface CustomerHomeProps {
  currentUser: User;
  onCreateLoadClick: () => void;
  onSelectLoad: (loadId: string) => void;
  onViewInvoice: (bookingId: string) => void;
  onOpenSupport?: (loadId?: string) => void;
  onOpenBusinessDashboard?: () => void;
  onRebookTrip?: (prefill: RebookTripPrefill) => void;
}

function normalizeTenDigit(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) return digits.slice(2, 12);
  return digits.slice(-10);
}

function isSafePodUrl(raw?: string | null): boolean {
  if (!raw) return false;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(raw)) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const CustomerHome: React.FC<CustomerHomeProps> = ({
  currentUser,
  onCreateLoadClick,
  onSelectLoad,
  onViewInvoice,
  onOpenSupport,
  onOpenBusinessDashboard,
  onRebookTrip
}) => {
  const [activeTab, setActiveTab] = useState<'active' | 'completed' | 'cancelled' | 'trust'>('active');
  const [storeLoads, setStoreLoads] = useState<LoadItem[]>([]);
  const [storeBookings, setStoreBookings] = useState<Booking[]>([]);
  const [serverLoads, setServerLoads] = useState<LoadItem[]>([]);
  const [serverBookings, setServerBookings] = useState<Booking[]>([]);
  const [syncingServer, setSyncingServer] = useState(false);
  const [liveMapModalLoad, setLiveMapModalLoad] = useState<LoadItem | null>(null);
  const [podPreviewModal, setPodPreviewModal] = useState<{
    trackingCode: string;
    route: string;
    url: string;
    completedAt?: string;
  } | null>(null);
  const [copiedPinKey, setCopiedPinKey] = useState<string | null>(null);

  const handleCopyHandoverPin = async (key: string, pin: string, label: string) => {
    const ok = await copyPinSafely(pin);
    if (ok) {
      setCopiedPinKey(key);
      showToast(`${label} ${pin} copied!`, 'success');
      window.setTimeout(() => setCopiedPinKey((prev) => (prev === key ? null : prev)), 2000);
    } else {
      showToast('Could not copy automatically. Please copy manually.', 'error');
    }
  };

  const userPhone10 = useMemo(() => normalizeTenDigit(currentUser.phone), [currentUser.phone]);

  // Subscribe to local store filtered by userId OR normalized 10-digit phone
  useEffect(() => {
    const update = () => {
      const allLoads = dedupeById(logisticsStore.getLoads());
      const allBookings = dedupeById(logisticsStore.getBookings());

      const matchedLoads = allLoads.filter((l) => {
        if (l.customerId === currentUser.id) return true;
        if (currentUser.isTestAccount && (l.isTestLoad || l.customerId === 'user_cust_01')) {
          return true;
        }
        if (userPhone10.length === 10) {
          const phones = [
            normalizeTenDigit(l.customerPhone),
            normalizeTenDigit(l.pickup?.contactPhone),
            normalizeTenDigit(l.receiverPhone)
          ];
          if (phones.includes(userPhone10)) return true;
        }
        return false;
      });

      const matchedLoadIds = new Set(matchedLoads.map((l) => l.id));
      const matchedBookings = allBookings.filter((b) => {
        if (b.customerId === currentUser.id) return true;
        if (matchedLoadIds.has(b.loadId)) return true;
        if (currentUser.isTestAccount && (b.isTestBooking || b.customerId === 'user_cust_01')) {
          return true;
        }
        return false;
      });

      setStoreLoads(dedupeById(matchedLoads));
      setStoreBookings(dedupeById(matchedBookings));
    };
    update();
    const unsub = logisticsStore.subscribe(update);
    return unsub;
  }, [currentUser.id, currentUser.isTestAccount, userPhone10]);

  // Fetch all auto-linked shipments from backend by authenticated userId & mobile number
  const refreshServerShipments = useCallback(async () => {
    setSyncingServer(true);
    try {
      const res = await zuggiOpsClient.getShipperShipments();
      if (res.success) {
        if (Array.isArray(res.loads)) setServerLoads(res.loads as LoadItem[]);
        if (Array.isArray(res.bookings)) setServerBookings(res.bookings as Booking[]);
      }
    } catch {
      // keep local store data
    } finally {
      setSyncingServer(false);
    }
  }, []);

  useEffect(() => {
    void refreshServerShipments();
    const runLivePoll = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void refreshServerShipments();
      void logisticsStore.forceLiveRefresh().catch(() => {});
    };
    const intervalId = window.setInterval(runLivePoll, 12_000);
    const onFocus = () => runLivePoll();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') runLivePoll();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [currentUser.id, userPhone10, refreshServerShipments]);

  // Merge server-linked loads & local store loads (preferring freshest server data)
  const mergedLoads = useMemo(() => {
    const byId = new Map<string, LoadItem>();
    for (const l of storeLoads) {
      byId.set(l.id, l);
    }
    for (const sl of serverLoads) {
      const existing = byId.get(sl.id);
      byId.set(sl.id, existing ? { ...existing, ...sl } : sl);
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
  }, [storeLoads, serverLoads]);

  const mergedBookings = useMemo(() => {
    const byId = new Map<string, Booking>();
    for (const b of storeBookings) byId.set(b.id, b);
    for (const sb of serverBookings) {
      const existing = byId.get(sb.id);
      byId.set(sb.id, existing ? { ...existing, ...sb } : sb);
    }
    return Array.from(byId.values());
  }, [storeBookings, serverBookings]);

  const bookingByLoadId = useMemo(() => {
    const map = new Map<string, Booking>();
    for (const b of mergedBookings) {
      if (b.loadId) map.set(b.loadId, b);
    }
    return map;
  }, [mergedBookings]);

  const activeLoads = useMemo(
    () =>
      mergedLoads.filter((l) => {
        const b = bookingByLoadId.get(l.id);
        if (isLoadOrBookingCancelled(l, b)) return false;
        const st = String(l.reassignedAt ? l.status || b?.status || '' : b?.status || l.status || '').toLowerCase();
        return st !== 'completed' && st !== 'delivered' && st !== 'cancelled';
      }),
    [mergedLoads, bookingByLoadId]
  );

  const completedLoads = useMemo(
    () =>
      mergedLoads.filter((l) => {
        const b = bookingByLoadId.get(l.id);
        if (isLoadOrBookingCancelled(l, b)) return false;
        const st = String(b?.status || l.status || '').toLowerCase();
        return st === 'completed' || st === 'delivered';
      }),
    [mergedLoads, bookingByLoadId]
  );

  const cancelledLoads = useMemo(
    () =>
      mergedLoads.filter((l) => {
        const b = bookingByLoadId.get(l.id);
        return isLoadOrBookingCancelled(l, b);
      }),
    [mergedLoads, bookingByLoadId]
  );

  const handleOpenLiveTrackingRoute = (load: LoadItem) => {
    const trackingCode = load.trackingCode || load.id;
    const mob = normalizeTenDigit(load.customerPhone || currentUser.phone);
    if (trackingCode && mob.length === 10) {
      navigateSpa(`/track?id=${encodeURIComponent(trackingCode)}&mobile=${encodeURIComponent(mob)}`);
    } else {
      setLiveMapModalLoad(load);
    }
  };

  return (
    <div className="space-y-5 pb-20 max-w-6xl mx-auto">
      {/* DEEP NAVY SHIPPER CONTROL HEADER */}
      <div className="bg-[#0B1120] text-white rounded-2xl p-5 sm:p-6 shadow-lg border border-slate-800 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#F97316]">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Shipper Operations Dashboard · +91 {userPhone10 || currentUser.phone}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
              Welcome, {currentUser.name || 'Shipper'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-300">
              All bookings linked to your mobile number—including web instant bookings and WhatsApp loads—sync here automatically.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={getCustomerWhatsAppLoadUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 sm:flex-none min-h-[46px] px-4 rounded-xl border border-emerald-400/50 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition whitespace-nowrap"
            >
              <WhatsAppIcon className="w-4 h-4 shrink-0" />
              <span>WhatsApp Dispatch Desk (8 AM–9 PM)</span>
            </a>

            <button
              type="button"
              onClick={onCreateLoadClick}
              className="flex-1 sm:flex-none min-h-[46px] px-5 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-xs sm:text-sm font-extrabold shadow-md shadow-orange-500/25 inline-flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
            >
              <PackagePlus className="w-4 h-4" />
              <span>Post New Load</span>
            </button>
          </div>
        </div>

        {/* Clean Mobile-First Tabs */}
        <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setActiveTab('active')}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer inline-flex items-center gap-2 ${
                activeTab === 'active'
                  ? 'bg-[#F97316] text-white shadow-sm'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Radio className="w-4 h-4" />
              <span>Active Shipments ({activeLoads.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('completed')}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer inline-flex items-center gap-2 ${
                activeTab === 'completed'
                  ? 'bg-[#F97316] text-white shadow-sm'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Completed &amp; e-PODs ({completedLoads.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('cancelled')}
              className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold transition whitespace-nowrap cursor-pointer inline-flex items-center gap-2 ${
                activeTab === 'cancelled'
                  ? 'bg-rose-600 text-white shadow-sm'
                  : cancelledLoads.length > 0
                  ? 'bg-rose-500/15 text-rose-200 border border-rose-500/30 hover:bg-rose-500/25'
                  : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Ban className="w-4 h-4" />
              <span>Cancelled ({cancelledLoads.length})</span>
            </button>

            <button
              type="button"
              onClick={onCreateLoadClick}
              className="min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-bold bg-white/5 text-orange-300 hover:bg-white/10 transition whitespace-nowrap cursor-pointer inline-flex items-center gap-2"
            >
              <PackagePlus className="w-4 h-4" />
              <span>Post New Load</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refreshServerShipments()}
              disabled={syncingServer}
              className="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              title="Sync shipments from server"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingServer ? 'animate-spin' : ''}`} />
              <span>{syncingServer ? 'Syncing...' : 'Sync'}</span>
            </button>

            {onOpenBusinessDashboard && (
              <button
                type="button"
                onClick={onOpenBusinessDashboard}
                className="min-h-[38px] px-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#F97316]" />
                <span className="hidden sm:inline">GST &amp; Billing</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('trust')}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === 'trust'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white/5 hover:bg-white/10 text-slate-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Rewards</span>
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: ACTIVE SHIPMENTS */}
      {activeTab === 'active' && (
        <div className="space-y-4">
          {cancelledLoads.length > 0 && (
            <div className="rounded-2xl bg-rose-50 border border-rose-300 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-rose-900">
                <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                <span>
                  {cancelledLoads.length} {cancelledLoads.length === 1 ? 'shipment has' : 'shipments have'} been cancelled. Driver contact &amp; handover PINs are disabled on cancelled loads.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('cancelled')}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer transition"
              >
                View Cancelled ({cancelledLoads.length})
              </button>
            </div>
          )}
          {activeLoads.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-10 text-center space-y-4 shadow-xs">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 text-[#F97316] flex items-center justify-center mx-auto">
                <Truck className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-extrabold text-[#0B1120]">No Active Shipments Right Now</h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Post a new commercial load to receive verified truck quotes and live GPS tracking, or send your load directly on WhatsApp.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={onCreateLoadClick}
                  className="min-h-[48px] px-6 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>Post New Load</span>
                </button>
                <a
                  href={getCustomerWhatsAppLoadUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[48px] px-5 rounded-xl border border-emerald-600 bg-emerald-50 text-emerald-800 hover:bg-emerald-600 hover:text-white text-sm font-bold inline-flex items-center gap-2 transition"
                >
                  <WhatsAppIcon className="w-4 h-4" />
                  <span>Post via WhatsApp</span>
                </a>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {activeLoads.map((load) => {
                const booking = bookingByLoadId.get(load.id);
                const statusStr = load.reassignedAt
                  ? String(load.status || booking?.status || 'assigned')
                  : String(booking?.status || load.status || 'posted');
                const trackingCode = load.trackingCode || `ZUG-LD-${load.id.slice(0, 4).toUpperCase()}`;
                const hasLivePing = Boolean(load.driverLocation?.lat && load.driverLocation?.lng);
                const { pickupOtp, deliveryOtp } = resolveLoadHandoverPins(load, booking);
                const pickupVerified = Boolean(
                  booking?.pickedUpAt ||
                    load.pickedUpAt ||
                    ['in_transit', 'at_destination', 'delivered', 'completed'].includes(statusStr.toLowerCase())
                );
                const partnerInfo = resolveLoadPartnerDisplay(
                  load,
                  booking,
                  logisticsStore.getUsers(),
                  logisticsStore.getVehicles()
                );

                return (
                  <div
                    key={load.id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:shadow-md transition flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-black font-mono text-[#0B1120] bg-slate-100 px-2.5 py-1 rounded-lg">
                            {trackingCode}
                          </span>
                          <span className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-orange-50 text-[#F97316] border border-orange-200">
                            {statusStr.replace(/_/g, ' ')}
                          </span>
                        </div>
                        {hasLivePing && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                            <Radio className="w-3 h-3" />
                            Live GPS
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-base sm:text-lg font-extrabold text-[#0B1120]">
                        <span className="truncate">{load.pickup?.city || 'Pickup'}</span>
                        <ArrowRight className="w-4 h-4 text-[#F97316] shrink-0" />
                        <span className="truncate">{load.delivery?.city || 'Drop'}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-xl border border-slate-100 p-3">
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate font-semibold">
                            {load.goodsDescription || 'Commercial Cargo'} ({((load.weightKg || 0) / 1000).toFixed(1)} MT)
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate font-semibold font-mono">
                            {partnerInfo.vehicleNumber ||
                              partnerInfo.vehicleType?.replace(/_/g, ' ') ||
                              load.requiredVehicleCategory?.replace(/_/g, ' ') ||
                              'Truck'}
                          </span>
                        </div>
                        {partnerInfo.isAssigned && partnerInfo.partnerName && (
                          <div className="col-span-2 flex items-center justify-between gap-2 text-[11px] text-emerald-800 bg-emerald-50/80 border border-emerald-200/80 rounded-lg px-2.5 py-1.5">
                            <span className="font-bold truncate">
                              Partner: {partnerInfo.partnerName}
                              {partnerInfo.partnerCode ? ` (${partnerInfo.partnerCode})` : ''}
                            </span>
                            {partnerInfo.partnerMobile && (
                              <span className="font-mono font-semibold shrink-0">{partnerInfo.partnerMobile}</span>
                            )}
                          </div>
                        )}
                        <div className="col-span-2 flex items-center gap-1.5 text-slate-600">
                          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{formatIstDateTime(load.createdAt)}</span>
                        </div>
                      </div>

                      {/* Security Handover PINs Card */}
                      <div className="rounded-xl bg-[#0B1120] text-white p-3.5 space-y-2.5 border border-slate-800">
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                            <KeyRound className="w-3.5 h-3.5 text-[#F97316]" />
                            <span>Security Handover PINs</span>
                          </div>
                          <span className="text-[10px] font-semibold text-emerald-300">OTP Protected</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {/* Pickup Confirmation PIN */}
                          <div className="rounded-lg bg-slate-900/90 border border-slate-700/80 p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                                Pickup PIN
                              </span>
                              {pickupVerified && (
                                <span className="text-[10px] font-bold text-emerald-400">Verified</span>
                              )}
                            </div>
                            <div className="text-xl font-black font-mono tracking-[0.22em] text-sky-400">
                              {pickupOtp}
                            </div>
                            <div className="text-[10px] font-medium text-sky-200/90 leading-snug">
                              Share with driver at loading
                            </div>
                            <div className="flex items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleCopyHandoverPin(`p-${load.id}`, pickupOtp, 'Pickup PIN')}
                                className="flex-1 min-h-[32px] px-2 rounded-md bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition"
                              >
                                {copiedPinKey === `p-${load.id}` ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                              <a
                                href={buildHandoverPinWhatsAppUrl({
                                  kind: 'pickup',
                                  pin: pickupOtp,
                                  trackingCode,
                                  pickupCity: load.pickup?.city || 'Pickup',
                                  dropCity: load.delivery?.city || 'Drop'
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 min-h-[32px] px-2 rounded-md bg-[#25D366] hover:bg-[#1ebe5d] text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 transition"
                              >
                                <WhatsAppIcon className="w-3 h-3" />
                                <span>Share</span>
                              </a>
                            </div>
                          </div>

                          {/* Delivery Confirmation PIN */}
                          <div className="rounded-lg bg-slate-900/90 border border-slate-700/80 p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-orange-300">
                                Delivery PIN
                              </span>
                            </div>
                            <div className="text-xl font-black font-mono tracking-[0.22em] text-[#F97316]">
                              {deliveryOtp}
                            </div>
                            <div className="text-[10px] font-medium text-orange-200/90 leading-snug">
                              Share with driver only after unloading
                            </div>
                            <div className="flex items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleCopyHandoverPin(`d-${load.id}`, deliveryOtp, 'Delivery PIN')}
                                className="flex-1 min-h-[32px] px-2 rounded-md bg-white/10 hover:bg-white/20 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition"
                              >
                                {copiedPinKey === `d-${load.id}` ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400" />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                              <a
                                href={buildHandoverPinWhatsAppUrl({
                                  kind: 'delivery',
                                  pin: deliveryOtp,
                                  trackingCode,
                                  pickupCity: load.pickup?.city || 'Pickup',
                                  dropCity: load.delivery?.city || 'Drop',
                                  recipientPhone: load.receiverPhone || load.delivery?.contactPhone,
                                  recipientName: load.receiverName || load.delivery?.contactName
                                })}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 min-h-[32px] px-2 rounded-md bg-[#25D366] hover:bg-[#1ebe5d] text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 transition"
                              >
                                <WhatsAppIcon className="w-3 h-3" />
                                <span>Share</span>
                              </a>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => handleOpenLiveTrackingRoute(load)}
                        className="min-h-[46px] px-3 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Navigation className="w-4 h-4 text-[#10B981]" />
                        <span>Open Live Map</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectLoad(load.id)}
                        className="min-h-[46px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1120] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <FileText className="w-4 h-4" />
                        <span>Details &amp; Quotes</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CANCELLED SHIPMENTS */}
      {activeTab === 'cancelled' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#0B1120]">
              Cancelled Shipments
            </h2>
          </div>

          {cancelledLoads.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2 shadow-xs">
              <Ban className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-base font-extrabold text-[#0B1120]">No Cancelled Shipments</p>
              <p className="text-sm text-slate-500">
                Any shipment cancelled by you or Zuggi Operations will appear here with cancellation details.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {cancelledLoads.map((load) => {
                const booking = bookingByLoadId.get(load.id);
                const cancelMeta = extractCancellationMetadata(load, booking);
                const trackingCode = load.trackingCode || `ZUG-LD-${load.id.slice(0, 4).toUpperCase()}`;
                const partnerInfo = resolveLoadPartnerDisplay(
                  load,
                  booking,
                  logisticsStore.getUsers(),
                  logisticsStore.getVehicles()
                );

                return (
                  <div
                    key={load.id}
                    className="bg-white rounded-2xl border-2 border-rose-200 overflow-hidden shadow-xs flex flex-col justify-between"
                  >
                    {/* Prominent Red Shipment Cancelled Banner */}
                    <div className="bg-rose-600 text-white px-4 py-3 flex items-start gap-2.5">
                      <Ban className="w-4 h-4 text-white shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-xs font-black uppercase tracking-wider">
                            Shipment Cancelled
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/20">
                            By {cancelMeta.cancelledBy}
                          </span>
                        </div>
                        <p className="text-xs text-rose-50 font-medium mt-0.5">
                          Reason: {cancelMeta.cancellationReason}
                        </p>
                        {cancelMeta.cancelledAt && (
                          <p className="text-[11px] font-mono text-rose-100 mt-0.5">
                            {formatIstDateTime(cancelMeta.cancelledAt)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-black font-mono text-[#0B1120] bg-slate-100 px-2.5 py-1 rounded-lg">
                          {trackingCode}
                        </span>
                        <span className="text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 border border-rose-300">
                          CANCELLED
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-base font-extrabold text-[#0B1120]">
                        <span className="truncate">{load.pickup?.city || 'Pickup'}</span>
                        <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                        <span className="truncate">{load.delivery?.city || 'Drop'}</span>
                      </div>

                      <div className="grid grid-cols-1 gap-2 text-xs bg-slate-50 rounded-xl border border-slate-200 p-3">
                        <div className="flex items-center gap-1.5 text-slate-700">
                          <Package className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate font-semibold">
                            {load.goodsDescription || 'Commercial Cargo'} ({((load.weightKg || 0) / 1000).toFixed(1)} MT)
                          </span>
                        </div>
                        {partnerInfo.partnerName && (
                          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                            <span className="font-bold text-slate-700 truncate">
                              Driver: {partnerInfo.partnerName}
                            </span>
                            <span className="font-bold text-rose-700">
                              {MASKED_CANCELLED_CONTACT_TEXT}
                            </span>
                          </div>
                        )}
                        <div className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span>Pickup &amp; Delivery PINs disabled after cancellation</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          disabled
                          aria-disabled="true"
                          className="min-h-[42px] px-3 rounded-xl bg-slate-100 border border-slate-200 text-slate-400 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-not-allowed"
                        >
                          <Ban className="w-3.5 h-3.5 text-rose-400" />
                          <span>Call Driver Disabled</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectLoad(load.id)}
                          className="min-h-[42px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1120] text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>View Details</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: COMPLETED & e-PODs */}
      {activeTab === 'completed' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-[#0B1120]">
              Completed Shipments &amp; Signed e-POD Vault
            </h2>
            {mergedLoads.length > 0 && (
              <button
                type="button"
                onClick={() => exportCustomerBookingsToCsv(mergedLoads, mergedBookings)}
                className="min-h-[38px] px-3.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-xs font-bold text-[#0B1120] inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
          </div>

          {completedLoads.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2 shadow-xs">
              <CheckCircle2 className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-base font-extrabold text-[#0B1120]">No Completed Trips Yet</p>
              <p className="text-sm text-slate-500">
                Once a trip is delivered with OTP verification and signed Proof of Delivery (e-POD), your photo POD and invoice will be stored here permanently.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {completedLoads.map((load) => {
                const booking = bookingByLoadId.get(load.id);
                const trackingCode = load.trackingCode || `ZUG-LD-${load.id.slice(0, 4).toUpperCase()}`;
                const rawPod =
                  booking?.podUrl ||
                  booking?.podDocumentUrl ||
                  booking?.podPhotoUrl ||
                  load.podUrl ||
                  load.podDocumentUrl ||
                  load.podPhotoUrl ||
                  null;
                const podUrl = isSafePodUrl(rawPod) ? rawPod : null;
                const completedAt = booking?.completedAt || load.completedAt || load.createdAt;

                return (
                  <div
                    key={load.id}
                    className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-black font-mono text-[#0B1120]">
                            {trackingCode}
                          </span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Delivered
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-base font-extrabold text-[#0B1120]">
                          <span>{load.pickup?.city}</span>
                          <ArrowRight className="w-4 h-4 text-slate-400" />
                          <span>{load.delivery?.city}</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {load.goodsDescription} · Completed {formatIstDateTime(completedAt)}
                        </p>
                      </div>

                      {booking?.totalAgreedAmountInr ? (
                        <div className="text-right">
                          <div className="text-[10px] font-bold uppercase text-slate-400">Freight</div>
                          <div className="text-base font-extrabold text-[#0B1120] tabular-nums">
                            ₹{Number(booking.totalAgreedAmountInr).toLocaleString('en-IN')}
                          </div>
                        </div>
                      ) : null}
                    </div>

                    {/* e-POD Preview Strip */}
                    {podUrl ? (
                      <div className="flex items-center gap-3 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                        <img
                          src={podUrl}
                          alt={`e-POD ${trackingCode}`}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-lg object-cover border border-emerald-200 shrink-0 cursor-pointer"
                          onClick={() =>
                            setPodPreviewModal({
                              trackingCode,
                              route: `${load.pickup?.city} → ${load.delivery?.city}`,
                              url: podUrl,
                              completedAt
                            })
                          }
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-extrabold text-emerald-900">
                            Signed Digital e-POD Available
                          </div>
                          <p className="text-[11px] text-emerald-700">
                            Verified with Delivery OTP
                          </p>
                          <div className="flex flex-wrap items-center gap-2 mt-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPodPreviewModal({
                                  trackingCode,
                                  route: `${load.pickup?.city} → ${load.delivery?.city}`,
                                  url: podUrl,
                                  completedAt
                                })
                              }
                              className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer hover:bg-emerald-100"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View POD</span>
                            </button>
                            <a
                              href={podUrl}
                              download={`Zuggi-POD-${trackingCode}.jpg`}
                              className="px-3 py-1.5 rounded-lg bg-[#0B1120] text-white text-xs font-bold inline-flex items-center gap-1 hover:bg-slate-800"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download</span>
                            </a>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-500">
                        Trip marked completed · e-POD photo archived with dispatch desk.
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      {booking && (
                        <button
                          type="button"
                          onClick={() => onViewInvoice(booking.id)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1120] text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>GST Invoice / LR</span>
                        </button>
                      )}
                      {onRebookTrip && (
                        <button
                          type="button"
                          onClick={() =>
                            onRebookTrip({
                              sourceTripId: booking?.id || load.id,
                              pickup: load.pickup,
                              delivery: load.delivery,
                              requiredVehicleCategory: load.requiredVehicleCategory,
                              goodsCategory: load.goodsCategory,
                              goodsDescription: load.goodsDescription,
                              weightKg: load.weightKg,
                              packageCount: load.packageCount || 1
                            })
                          }
                          className="min-h-[40px] px-3.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-[#F97316] border border-orange-200 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Rebook Lane</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenLiveTrackingRoute(load)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-white border border-slate-200 hover:border-slate-300 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer ml-auto"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Track Page</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TRUST, LOYALTY & SUPPORT */}
      {activeTab === 'trust' && (
        <div className="space-y-4">
          <CustomerTrustHub
            user={currentUser}
            bookings={mergedBookings}
          />
          {onOpenSupport && (
            <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B1120]">Need Dedicated Dispatch Support?</h3>
                <p className="text-xs text-slate-500">Raise a ticket or chat directly with our Guwahati operations desk.</p>
              </div>
              <button
                type="button"
                onClick={() => onOpenSupport()}
                className="min-h-[44px] px-4 rounded-xl bg-[#0B1120] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <LifeBuoy className="w-4 h-4 text-[#F97316]" />
                <span>Open Support Desk</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* INLINE LIVE MAP MODAL FALLBACK */}
      {liveMapModalLoad && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setLiveMapModalLoad(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#0B1120] text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#F97316]" />
                <span className="text-sm font-extrabold">
                  {liveMapModalLoad.trackingCode || 'Live Vehicle Map'} · {liveMapModalLoad.pickup?.city} → {liveMapModalLoad.delivery?.city}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLiveMapModalLoad(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="h-[360px] w-full">
              <LiveTelemetryFallbackMap
                pickup={{
                  lat: liveMapModalLoad.pickupLat ?? liveMapModalLoad.pickup?.lat ?? 26.1445,
                  lng: liveMapModalLoad.pickupLng ?? liveMapModalLoad.pickup?.lng ?? 91.7362,
                  city: liveMapModalLoad.pickup?.city
                }}
                drop={{
                  lat: liveMapModalLoad.dropLat ?? liveMapModalLoad.delivery?.lat ?? 27.4728,
                  lng: liveMapModalLoad.dropLng ?? liveMapModalLoad.delivery?.lng ?? 94.912,
                  city: liveMapModalLoad.delivery?.city
                }}
                currentLocation={
                  liveMapModalLoad.driverLocation
                    ? { lat: liveMapModalLoad.driverLocation.lat, lng: liveMapModalLoad.driverLocation.lng }
                    : {
                        lat: liveMapModalLoad.pickupLat ?? liveMapModalLoad.pickup?.lat ?? 26.1445,
                        lng: liveMapModalLoad.pickupLng ?? liveMapModalLoad.pickup?.lng ?? 91.7362
                      }
                }
                vehicleNumber={liveMapModalLoad.assignedVehicleReg || liveMapModalLoad.trackingCode || 'Assigned Truck'}
                heading={liveMapModalLoad.driverLocation?.heading || 0}
              />
            </div>
          </div>
        </div>
      )}

      {/* e-POD LIGHTBOX MODAL */}
      {podPreviewModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPodPreviewModal(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#0B1120] text-white flex items-center justify-between">
              <div>
                <div className="text-sm font-extrabold font-mono">{podPreviewModal.trackingCode} · Digital e-POD</div>
                <div className="text-[11px] text-slate-400">{podPreviewModal.route}</div>
              </div>
              <button
                type="button"
                onClick={() => setPodPreviewModal(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-slate-950 p-3 flex items-center justify-center max-h-[70vh] overflow-auto">
              <img
                src={podPreviewModal.url}
                alt={`e-POD ${podPreviewModal.trackingCode}`}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[65vh] object-contain rounded-lg"
              />
            </div>
            <div className="p-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
              <span className="text-xs text-slate-600">
                {podPreviewModal.completedAt ? `Delivered ${formatIstDateTime(podPreviewModal.completedAt)}` : 'Verified Delivery Proof'}
              </span>
              <a
                href={podPreviewModal.url}
                download={`Zuggi-POD-${podPreviewModal.trackingCode}.jpg`}
                className="min-h-[42px] px-4 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-4 h-4" />
                <span>Download e-POD</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
