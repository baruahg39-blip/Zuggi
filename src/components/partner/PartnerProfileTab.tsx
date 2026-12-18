import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCopy,
  Clock,
  FileCheck2,
  Headphones,
  LifeBuoy,
  LogOut,
  MapPin,
  MessageCircle,
  Send,
  ShieldCheck,
  Truck,
  User as UserIcon,
  Wrench,
  AlertCircle
} from 'lucide-react';
import type { Booking, CommercialVehicle, LoadItem, SupportTicket, TicketCategory, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { authService } from '../../services/authService';
import {
  getPartnerSupportWhatsAppUrl,
  resolveDisplayPartnerId
} from '../../utils/partnerOnboarding';
import { formatIstDateTime } from '../../utils/dateTime';
import { PendingCommissionCard } from '../driver/PendingCommissionCard';
import { showToast } from '../shared/Toast';

interface PartnerProfileTabProps {
  currentUser: User;
  onOpenManageFleet: () => void;
  onOpenPermissions: () => void;
  onOpenAccountSettings: () => void;
}

const PARTNER_TICKET_CATEGORIES: Array<{
  id: TicketCategory;
  label: string;
  placeholder: string;
}> = [
  {
    id: 'payment_billing',
    label: 'Payment / Commission',
    placeholder: 'Describe your payout UTR, pending freight amount, or commission settlement query...'
  },
  {
    id: 'transit_delay',
    label: 'Load / Pickup Issue',
    placeholder: 'Share Load ID, shipper waiting delay, pickup address mismatch, or unloading issue...'
  },
  {
    id: 'app_technical',
    label: 'GPS / App Bug',
    placeholder: 'Tell us what happened with GPS tracking, navigation, or e-POD upload...'
  },
  {
    id: 'kyc_verification',
    label: 'Document Update',
    placeholder: 'Mention which KYC or vehicle document (RC, Insurance, DL, Bank) you want updated...'
  }
];

export const PartnerProfileTab: React.FC<PartnerProfileTabProps> = ({
  currentUser,
  onOpenManageFleet,
  onOpenPermissions,
  onOpenAccountSettings
}) => {
  const [liveUser, setLiveUser] = useState<User>(currentUser);
  const [vehicles, setVehicles] = useState<CommercialVehicle[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loads, setLoads] = useState<LoadItem[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [copiedId, setCopiedId] = useState(false);

  // Support Desk Form State
  const [selectedCategory, setSelectedCategory] = useState<TicketCategory>('payment_billing');
  const [subject, setSubject] = useState('');
  const [queryText, setQueryText] = useState('');
  const [submittingTicket, setSubmittingTicket] = useState(false);
  const isSubmittingRef = useRef(false);
  const [ticketFeedback, setTicketFeedback] = useState<string | null>(null);

  const partnerCode = useMemo(() => resolveDisplayPartnerId(liveUser), [liveUser]);
  const whatsappSupportUrl = useMemo(() => getPartnerSupportWhatsAppUrl(liveUser), [liveUser]);

  useEffect(() => {
    const sync = () => {
      const fresh = logisticsStore.getUserById(currentUser.id) || currentUser;
      setLiveUser(fresh);
      const myVehs = logisticsStore
        .getVehicles()
        .filter((v) => v.ownerId === currentUser.id || v.assignedDriverId === currentUser.id);
      setVehicles(myVehs);
      setBookings(logisticsStore.getBookings());
      setLoads(logisticsStore.getLoads());
      setTickets(logisticsStore.getTickets(fresh.role, fresh.id));
    };
    sync();
    return logisticsStore.subscribe(sync);
  }, [currentUser.id]);

  const primaryVehicle = vehicles[0] || null;
  const activeCategoryConfig =
    PARTNER_TICKET_CATEGORIES.find((c) => c.id === selectedCategory) || PARTNER_TICKET_CATEGORIES[0];

  const handleCopyPartnerId = async () => {
    try {
      await navigator.clipboard?.writeText(partnerCode);
      setCopiedId(true);
      showToast(`Partner ID ${partnerCode} copied.`, 'success');
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      showToast(`Partner ID: ${partnerCode}`, 'info');
    }
  };

  const handleCreateSupportTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || submittingTicket) return;
    const trimmedQuery = queryText.trim();
    if (trimmedQuery.length < 8) {
      showToast('Please enter at least a brief description of your issue.', 'error');
      return;
    }

    isSubmittingRef.current = true;
    setSubmittingTicket(true);
    try {
      const finalSubject =
        subject.trim() || `${activeCategoryConfig.label} — ${partnerCode}`;
      const created = logisticsStore.createTicket({
        userId: liveUser.id,
        userName: liveUser.name || 'Zuggi Partner',
        userPhone: liveUser.phone || '',
        userRole: liveUser.role,
        category: selectedCategory,
        priority: selectedCategory === 'payment_billing' || selectedCategory === 'transit_delay' ? 'high' : 'medium',
        subject: finalSubject,
        description: `[Partner ID: ${partnerCode}] ${trimmedQuery}`,
        initialMessage: trimmedQuery
      });
      setSubject('');
      setQueryText('');
      setTicketFeedback(`Ticket ${created.ticketNumber} submitted! Zuggi Operations will reply shortly.`);
      showToast(`Support Ticket ${created.ticketNumber} raised successfully.`, 'success');
      setTickets(logisticsStore.getTickets(liveUser.role, liveUser.id));
    } finally {
      isSubmittingRef.current = false;
      setSubmittingTicket(false);
    }
  };

  const getTicketStatusClasses = (status: SupportTicket['status']) => {
    if (status === 'resolved' || status === 'closed') {
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    }
    if (status === 'in_progress') {
      return 'bg-amber-50 text-amber-800 border-amber-200';
    }
    return 'bg-sky-50 text-sky-700 border-sky-200';
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-24">
      {/* 1. DIGITAL PARTNER ID CARD */}
      <section className="rounded-3xl bg-[#0B1120] text-white p-5 sm:p-6 shadow-xl border border-slate-800 space-y-5 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-20 -right-20 w-56 h-56 rounded-full bg-[#F97316]/15 blur-3xl"
        />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-slate-800 border-2 border-[#F97316]/60 overflow-hidden flex items-center justify-center shrink-0 shadow-md">
              {liveUser.selfieUrl || liveUser.avatarUrl ? (
                <img
                  src={liveUser.selfieUrl || liveUser.avatarUrl}
                  alt={liveUser.name || 'Partner Selfie'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserIcon className="w-8 h-8 text-slate-300" />
              )}
            </div>

            <div className="min-w-0 space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#10B981]">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Verified Zuggi Partner</span>
              </div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white truncate">
                {liveUser.name || 'Zuggi Partner'}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span className="font-mono tabular-nums">{liveUser.phone}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#F97316]" />
                  <span>{liveUser.city || 'Guwahati'} Hub</span>
                </span>
              </div>
            </div>
          </div>

          <div className="shrink-0 bg-slate-900/90 border border-slate-700/80 rounded-2xl px-4 py-3 space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
              Digital Partner ID
            </span>
            <div className="flex items-center gap-2">
              <span className="font-mono tabular-nums text-lg font-extrabold text-[#F97316]">
                {partnerCode}
              </span>
              <button
                type="button"
                onClick={handleCopyPartnerId}
                className="min-h-[34px] px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1 cursor-pointer transition"
              >
                {copiedId ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                <span>{copiedId ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* KYC & Bank Verification Badges */}
        <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-800/90 text-xs">
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-2.5">
            <span className="text-[10px] uppercase text-slate-400 block">KYC Status</span>
            <span className="mt-0.5 font-bold text-[#10B981] inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>VERIFIED</span>
            </span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-2.5">
            <span className="text-[10px] uppercase text-slate-400 block">PAN / DL</span>
            <span className="mt-0.5 font-mono font-bold text-white truncate block">
              {liveUser.pan || liveUser.dlNumber || 'On File'}
            </span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-2.5">
            <span className="text-[10px] uppercase text-slate-400 block">Payout Mode</span>
            <span className="mt-0.5 font-semibold text-white truncate block">
              {liveUser.bankDetails?.upiId ||
                (liveUser.bankDetails?.accountNumber
                  ? `A/C ••••${liveUser.bankDetails.accountNumber.slice(-4)}`
                  : 'Bank / UPI')}
            </span>
          </div>
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 px-3 py-2.5">
            <span className="text-[10px] uppercase text-slate-400 block">Agreement</span>
            <span className="mt-0.5 font-semibold text-emerald-300 block">
              {liveUser.agreementVersion || 'v1.0'} Accepted
            </span>
          </div>
        </div>
      </section>

      {/* PENDING COMMISSION & PAY COMMISSION CARD */}
      <PendingCommissionCard
        currentUser={liveUser}
        bookings={bookings}
        loads={loads}
        showWhenSettled
      />

      {/* 2. REGISTERED VEHICLE CARD */}
      <section className="rounded-2xl bg-white border border-slate-100 p-5 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-200 text-[#F97316] flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0B1120]">Registered Commercial Vehicle</h2>
              <p className="text-xs text-slate-500">
                {vehicles.length > 0
                  ? `${vehicles.length} vehicle${vehicles.length > 1 ? 's' : ''} attached to ${partnerCode}`
                  : 'Attach your truck details for instant dispatch'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenManageFleet}
            className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1120] text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5 text-[#F97316]" />
            <span>Manage Fleet</span>
          </button>
        </div>

        {primaryVehicle ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Truck Number</span>
                <span className="mt-0.5 font-mono tabular-nums text-sm font-extrabold text-[#0B1120] block">
                  {primaryVehicle.vehicleNumber || primaryVehicle.registrationNumber}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Vehicle Type</span>
                <span className="mt-0.5 text-sm font-bold text-[#0B1120] block">
                  {primaryVehicle.vehicleTypeLabel || primaryVehicle.modelName || primaryVehicle.category.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Payload Capacity</span>
                <span className="mt-0.5 font-mono tabular-nums text-sm font-bold text-[#0B1120] block">
                  {primaryVehicle.capacityTons
                    ? `${primaryVehicle.capacityTons} Tons`
                    : `${(primaryVehicle.capacityKg / 1000).toFixed(1)} Tons`}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-slate-200">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Permit &amp; Status</span>
                <span className="mt-0.5 text-sm font-bold text-emerald-700 block">
                  {primaryVehicle.verificationStatus === 'verified' ? 'Verified Active' : 'Active'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold ${
                  primaryVehicle.rcUrl
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>RC Book: {primaryVehicle.rcUrl ? 'Uploaded' : 'On Record'}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold ${
                  primaryVehicle.insuranceUrl
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>Insurance: {primaryVehicle.insuranceUrl ? 'Active' : 'On Record'}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold ${
                  primaryVehicle.fitnessUrl
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-50 text-slate-600 border-slate-200'
                }`}
              >
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>Fitness: {primaryVehicle.fitnessUrl ? 'Valid' : 'On Record'}</span>
              </span>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-[#F8FAFC] border border-dashed border-slate-300 text-xs text-slate-600 flex items-center justify-between gap-3">
            <span>No truck linked yet. Add your vehicle RC &amp; capacity in Manage Fleet.</span>
            <button
              type="button"
              onClick={onOpenManageFleet}
              className="min-h-[40px] px-3.5 rounded-xl bg-[#F97316] text-white font-bold cursor-pointer shrink-0"
            >
              Add Truck
            </button>
          </div>
        )}
      </section>

      {/* 3. IN-APP SUPPORT & RAISE QUERY DESK */}
      <section className="rounded-2xl bg-white border border-slate-200 p-5 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#0B1120] text-[#F97316] flex items-center justify-center shrink-0">
              <LifeBuoy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[#0B1120]">Help &amp; Raise Support Ticket</h2>
              <p className="text-xs text-slate-500">
                Direct Guwahati Operations Desk · Track every query inside the app
              </p>
            </div>
          </div>

          <a
            href={whatsappSupportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#10B981] hover:bg-emerald-600 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition shadow-sm whitespace-nowrap"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>Chat on WhatsApp (24x7)</span>
          </a>
        </div>

        {ticketFeedback && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
            <span>{ticketFeedback}</span>
          </div>
        )}

        <form onSubmit={handleCreateSupportTicket} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#0B1120]">Select Issue Category</label>
            <div className="grid grid-cols-2 gap-2">
              {PARTNER_TICKET_CATEGORIES.map((cat) => {
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left text-xs sm:text-sm font-bold transition cursor-pointer ${
                      active
                        ? 'bg-[#0B1120] text-white border-[#0B1120] shadow-xs'
                        : 'bg-[#F8FAFC] text-slate-700 border-slate-200 hover:border-[#F97316]'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="partner-ticket-subject" className="block text-xs font-bold text-[#0B1120]">
              Subject (Optional)
            </label>
            <input
              id="partner-ticket-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder={`e.g. ${activeCategoryConfig.label} for Trip ZUG-LD-...`}
              className="w-full h-12 px-3.5 rounded-xl border border-slate-300 bg-white text-base text-[#0B1120] placeholder:text-slate-400 focus:outline-none focus:border-[#F97316]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="partner-ticket-query" className="block text-xs font-bold text-[#0B1120]">
              Describe Your Query <span className="text-[#F97316]">*</span>
            </label>
            <textarea
              id="partner-ticket-query"
              rows={3}
              required
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={activeCategoryConfig.placeholder}
              className="w-full p-3.5 rounded-xl border border-slate-300 bg-white text-base text-[#0B1120] placeholder:text-slate-400 focus:outline-none focus:border-[#F97316]"
            />
          </div>

          <button
            type="submit"
            disabled={submittingTicket}
            className="w-full h-14 px-5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.99] disabled:opacity-60 text-white text-base font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer shadow-md shadow-orange-500/20"
          >
            <Send className="w-4 h-4" />
            <span>{submittingTicket ? 'Submitting Support Ticket...' : 'Submit Support Ticket'}</span>
          </button>
        </form>

        {/* Partner's Submitted Support Tickets List */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Your Raised Support Tickets ({tickets.length})
            </h3>
          </div>

          {tickets.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-slate-200 text-xs text-slate-500 text-center">
              No support tickets raised yet. Any ticket you submit appears here with live Admin resolution status.
            </div>
          ) : (
            <div className="space-y-2.5">
              {tickets.slice(0, 8).map((t) => {
                const lastReply = t.messages[t.messages.length - 1];
                return (
                  <div
                    key={t.id}
                    className="p-3.5 rounded-xl bg-[#F8FAFC] border border-slate-200 space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono tabular-nums text-xs font-extrabold text-[#0B1120]">
                          {t.ticketNumber}
                        </span>
                        <span className="text-xs font-bold text-slate-700 truncate">{t.subject}</span>
                      </div>
                      <span
                        className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md border ${getTicketStatusClasses(
                          t.status
                        )}`}
                      >
                        {t.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                      {lastReply?.message || t.description}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                      <span>{t.category.replace(/_/g, ' ')}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>{formatIstDateTime(t.updatedAt || t.createdAt)}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 4. QUICK ACCOUNT & DEVICE ACTIONS */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={onOpenPermissions}
          className="min-h-[50px] px-4 py-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#0B1120] text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4 text-[#F97316]" />
          <span>Device Permissions</span>
        </button>

        <button
          type="button"
          onClick={onOpenAccountSettings}
          className="min-h-[50px] px-4 py-3 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#0B1120] text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <Headphones className="w-4 h-4 text-slate-600" />
          <span>Account Settings</span>
        </button>

        <button
          type="button"
          onClick={() => authService.logout()}
          className="min-h-[50px] px-4 py-3 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </section>

      <div className="text-[11px] text-slate-400 flex items-center justify-center gap-1.5 pt-1">
        <AlertCircle className="w-3.5 h-3.5" />
        <span>Zuggi Partner App · Guwahati Northeast Logistics Network</span>
      </div>
    </div>
  );
};
