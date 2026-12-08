import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  IndianRupee,
  Loader2,
  Plus,
  Save,
  Search,
  Send,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  UserPlus,
  X
} from 'lucide-react';
import {
  AdminModuleKey,
  AdminPermissionsMap,
  Booking,
  CommercialVehicle,
  LoadItem,
  SupportTicket,
  TicketStatus,
  User,
  ZuggiAppSettings,
  ZuggiCreator,
  ZuggiCreatorEarning
} from '../../types';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient, type AdminCommissionRow } from '../../services/zuggiOpsClient';
import {
  ADMIN_NAV_ITEMS,
  ADMIN_ROLE_PRESETS,
  AdminRolePresetName,
  buildCommissionReminderWhatsAppUrl,
  downloadCsvFile,
  isSuperAdminUser,
  resolveEffectivePermissions
} from '../../utils/adminRbac';
import { normalizeIndianPhone10 } from '../../utils/whatsappLoadHelper';
import { WhatsAppIcon } from '../shared/FloatingWhatsAppButton';
import { formatIstDateTime } from '../../utils/dateTime';
import { showToast } from '../shared/Toast';

// ============================================================================
// MODULE 4 — ZUGGI FINANCE (Commission Ledger & Settlements)
// ============================================================================

interface AdminFinanceModuleProps {
  bookings: Booking[];
  users: User[];
  commissions: AdminCommissionRow[];
  appSettings: ZuggiAppSettings | null;
  canEdit: boolean;
  initialFilter?: 'all' | 'pending' | 'settled';
  onRefresh: () => Promise<void> | void;
}

export const AdminFinanceModule: React.FC<AdminFinanceModuleProps> = ({
  bookings,
  users,
  commissions,
  appSettings,
  canEdit,
  initialFilter = 'all',
  onRefresh
}) => {
  const [filter, setFilter] = useState<'all' | 'pending' | 'settled'>(initialFilter);
  const [search, setSearch] = useState('');
  const [utrInputs, setUtrInputs] = useState<Record<string, string>>({});
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [commissionPercent, setCommissionPercent] = useState(
    String(appSettings?.platform_commission?.percent ?? 5)
  );
  const [upiId, setUpiId] = useState(
    appSettings?.upi_settlement?.upi_id || 'zuggi.logistics@hdfcbank'
  );
  const [savingSettings, setSavingSettings] = useState(false);

  const userById = useMemo(() => {
    const map = new Map<string, User>();
    for (const u of users) map.set(u.id, u);
    return map;
  }, [users]);

  const effectivePercent = Number(appSettings?.platform_commission?.percent ?? 5) || 5;
  const effectiveUpi = appSettings?.upi_settlement?.upi_id || upiId || 'zuggi.logistics@hdfcbank';

  // Combine bookings + server commission rows into unified trip-wise ledger
  const ledgerRows = useMemo(() => {
    const map = new Map<
      string,
      {
        bookingId: string;
        loadId: string;
        route: string;
        partnerId: string;
        partnerName: string;
        partnerPhone: string;
        freightAmountInr: number;
        commissionAmountInr: number;
        status: 'pending' | 'verifying_utr' | 'settled';
        utr: string;
        tripDate: string;
      }
    >();

    for (const b of bookings) {
      if (b.status === 'cancelled') continue;
      const partner = userById.get(b.driverId) || userById.get(b.transporterId);
      const freight = Number(b.totalAgreedAmountInr || 0);
      const comm =
        Number(b.partnerCommissionAmount ?? b.platformCommissionInr ?? b.driverCommissionDueInr ?? 0) ||
        Math.round((freight * effectivePercent) / 100);
      const settled =
        Boolean(b.partnerCommissionSettled) ||
        b.driverCommissionStatus === 'paid' ||
        b.driverCommissionStatus === 'adjusted_in_payout';
      const utr = b.commissionUtr || b.driverCommissionUtr || '';
      const status: 'pending' | 'verifying_utr' | 'settled' = settled
        ? 'settled'
        : utr || b.driverCommissionStatus === 'verifying_utr'
        ? 'verifying_utr'
        : 'pending';

      map.set(b.id, {
        bookingId: b.id,
        loadId: b.loadId,
        route: `${b.pickup?.city || 'Origin'} → ${b.delivery?.city || 'Drop'}`,
        partnerId: b.driverId || b.transporterId,
        partnerName: partner?.name || b.driverId || 'Partner',
        partnerPhone: partner?.phone || '',
        freightAmountInr: freight,
        commissionAmountInr: comm,
        status,
        utr,
        tripDate: b.completedAt || b.createdAt
      });
    }

    for (const c of commissions) {
      const existing = map.get(c.bookingId);
      if (!existing) {
        map.set(c.bookingId, {
          bookingId: c.bookingId,
          loadId: c.loadId,
          route: c.route,
          partnerId: c.partnerId,
          partnerName: c.partnerName,
          partnerPhone: c.partnerPhone,
          freightAmountInr: c.totalAgreedAmountInr,
          commissionAmountInr: c.commissionAmountInr,
          status: c.commissionUtr ? 'verifying_utr' : 'pending',
          utr: c.commissionUtr || '',
          tripDate: c.completedAt
        });
      }
    }

    return Array.from(map.values()).sort(
      (a, b) => new Date(b.tripDate || 0).getTime() - new Date(a.tripDate || 0).getTime()
    );
  }, [bookings, commissions, userById, effectivePercent]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ledgerRows.filter((row) => {
      if (filter === 'pending' && row.status === 'settled') return false;
      if (filter === 'settled' && row.status !== 'settled') return false;
      if (!q) return true;
      return (
        row.bookingId.toLowerCase().includes(q) ||
        row.loadId.toLowerCase().includes(q) ||
        row.partnerName.toLowerCase().includes(q) ||
        row.partnerPhone.toLowerCase().includes(q) ||
        row.route.toLowerCase().includes(q) ||
        row.utr.toLowerCase().includes(q)
      );
    });
  }, [ledgerRows, filter, search]);

  const totals = useMemo(() => {
    const pendingSum = ledgerRows
      .filter((r) => r.status !== 'settled')
      .reduce((acc, r) => acc + r.commissionAmountInr, 0);
    const settledSum = ledgerRows
      .filter((r) => r.status === 'settled')
      .reduce((acc, r) => acc + r.commissionAmountInr, 0);
    return { pendingSum, settledSum };
  }, [ledgerRows]);

  const handleMarkSettled = async (row: (typeof ledgerRows)[number]) => {
    if (!canEdit || settlingId) return;
    const utr = (utrInputs[row.bookingId] ?? row.utr ?? '').trim();
    if (!utr) {
      showToast('Enter a UTR / UPI reference number before marking settled.', 'error');
      return;
    }
    setSettlingId(row.bookingId);
    try {
      const apiRes = await zuggiOpsClient.settleAdminCommission(row.bookingId, utr).catch(() => ({
        success: false
      }));
      if (!apiRes.success) {
        await zuggiOpsClient
          .patchAdminEntity('zuggi_bookings', row.bookingId, {
            partnerCommissionSettled: true,
            driverCommissionStatus: 'paid',
            commissionUtr: utr,
            driverCommissionUtr: utr,
            commissionSettledAt: new Date().toISOString()
          })
          .catch(() => null);
      }
      // Clear partner hold if no other pending commissions remain for that partner
      const remainingPending = ledgerRows.filter(
        (r) =>
          r.partnerId === row.partnerId &&
          r.bookingId !== row.bookingId &&
          r.status !== 'settled'
      );
      if (row.partnerId) {
        const nextPendingAmt = remainingPending.reduce((acc, r) => acc + r.commissionAmountInr, 0);
        await zuggiOpsClient
          .patchAdminEntity('zuggi_users', row.partnerId, {
            hasUnpaidCommission: nextPendingAmt > 0,
            pendingCommissionAmount: nextPendingAmt,
            ...(nextPendingAmt === 0 ? { accountStatus: 'verified' } : {})
          })
          .catch(() => null);
      }
      await logisticsStore.forceLiveRefresh();
      await onRefresh();
      showToast(`Commission for ${row.bookingId} settled (UTR: ${utr}).`, 'success');
    } finally {
      setSettlingId(null);
    }
  };

  const handleSaveFinanceSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || savingSettings) return;
    const pct = Number(commissionPercent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 35) {
      showToast('Enter a valid commission percentage between 0 and 35.', 'error');
      return;
    }
    setSavingSettings(true);
    try {
      const res = await zuggiOpsClient.updateAppSettings({
        platform_commission: { percent: pct },
        upi_settlement: {
          upi_id: upiId.trim(),
          merchant_name: appSettings?.upi_settlement?.merchant_name || 'Zuggi Freight Logistics',
          support_phone: appSettings?.upi_settlement?.support_phone || '+91 96789 44132'
        }
      });
      if (res.success) {
        showToast('Commission rate & UPI settlement ID updated.', 'success');
        await onRefresh();
      } else {
        showToast(res.message || 'Failed to update settings.', 'error');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary & Settings Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <span className="text-[11px] font-medium text-slate-500 block">Pending Collection</span>
            <span className="text-lg font-bold font-mono tabular-nums text-rose-700">
              ₹{Math.round(totals.pendingSum).toLocaleString('en-IN')}
            </span>
          </div>
          <div className="h-8 w-px bg-slate-200 hidden sm:block" />
          <div>
            <span className="text-[11px] font-medium text-slate-500 block">Settled Commission</span>
            <span className="text-lg font-bold font-mono tabular-nums text-emerald-700">
              ₹{Math.round(totals.settledSum).toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        <form onSubmit={handleSaveFinanceSettings} className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-slate-600 font-medium">
            <span>Fee %</span>
            <input
              type="number"
              step="0.5"
              min="0"
              max="35"
              disabled={!canEdit}
              value={commissionPercent}
              onChange={(e) => setCommissionPercent(e.target.value)}
              className="w-16 px-2 py-1.5 rounded-lg border border-slate-300 font-mono tabular-nums text-slate-900 disabled:bg-slate-100"
            />
          </label>
          <label className="flex items-center gap-1.5 text-slate-600 font-medium">
            <span>UPI</span>
            <input
              type="text"
              disabled={!canEdit}
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-52 px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900 disabled:bg-slate-100"
            />
          </label>
          {canEdit && (
            <button
              type="submit"
              disabled={savingSettings}
              className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-black text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingSettings ? 'Saving...' : 'Save Rate'}
            </button>
          )}
        </form>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'pending', 'settled'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition cursor-pointer ${
                  filter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? 'All Trips' : tab === 'pending' ? 'Pending Recovery' : 'Settled'}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search booking, partner, route, UTR..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#E83E83]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Booking ID</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Partner</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Freight Amount</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Zuggi Commission (₹)</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Payment Status</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Collection Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No commission ledger records match the current filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const reminderUrl = buildCommissionReminderWhatsAppUrl({
                    partnerPhone: row.partnerPhone,
                    partnerName: row.partnerName,
                    bookingId: row.bookingId,
                    route: row.route,
                    freightAmountInr: row.freightAmountInr,
                    commissionAmountInr: row.commissionAmountInr,
                    upiId: effectiveUpi
                  });
                  return (
                    <tr key={row.bookingId} className="hover:bg-slate-50/80">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-bold text-slate-900">{row.bookingId}</div>
                        <div className="text-[11px] text-slate-500">{row.route}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{row.partnerName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{row.partnerPhone || '—'}</div>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        ₹{Math.round(row.freightAmountInr).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        ₹{Math.round(row.commissionAmountInr).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {row.status === 'settled' ? (
                          <div>
                            <span className="font-bold text-emerald-700">Settled</span>
                            {row.utr && (
                              <div className="text-[10px] font-mono text-slate-500">UTR: {row.utr}</div>
                            )}
                          </div>
                        ) : row.status === 'verifying_utr' ? (
                          <div>
                            <span className="font-bold text-amber-700">Verifying UTR</span>
                            {row.utr && (
                              <div className="text-[10px] font-mono text-slate-500">{row.utr}</div>
                            )}
                          </div>
                        ) : (
                          <span className="font-bold text-rose-700">Pending</span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap text-right">
                        {row.status === 'settled' ? (
                          <span className="text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Reconciled</span>
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-2 justify-end">
                            <a
                              href={reminderUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2.5 py-1.5 rounded-lg bg-[#25D366] hover:bg-[#1ebe5d] text-white text-[11px] font-bold inline-flex items-center gap-1"
                              title="Send WhatsApp Payment Reminder"
                            >
                              <WhatsAppIcon className="w-3.5 h-3.5" />
                              <span>WhatsApp Reminder</span>
                            </a>
                            <input
                              type="text"
                              disabled={!canEdit}
                              value={utrInputs[row.bookingId] ?? row.utr ?? ''}
                              onChange={(e) =>
                                setUtrInputs((prev) => ({ ...prev, [row.bookingId]: e.target.value }))
                              }
                              placeholder="UTR / UPI Ref"
                              className="w-32 px-2 py-1.5 rounded-lg border border-slate-300 font-mono text-[11px] text-slate-900 disabled:bg-slate-100"
                            />
                            <button
                              type="button"
                              disabled={!canEdit || settlingId === row.bookingId}
                              onClick={() => void handleMarkSettled(row)}
                              className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-black disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              {settlingId === row.bookingId ? 'Settling...' : 'Mark Settled'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// MODULE 5 — ZUGGI INFLUENCER (Referrals & Field Agents)
// ============================================================================

interface AdminInfluencerModuleProps {
  creators: ZuggiCreator[];
  earnings: ZuggiCreatorEarning[];
  loads: LoadItem[];
  bookings: Booking[];
  appSettings: ZuggiAppSettings | null;
  canEdit: boolean;
  onRefresh: () => Promise<void> | void;
}

export const AdminInfluencerModule: React.FC<AdminInfluencerModuleProps> = ({
  creators,
  earnings,
  loads,
  bookings,
  appSettings,
  canEdit,
  onRefresh
}) => {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [upiId, setUpiId] = useState('');
  const [creating, setCreating] = useState(false);
  const [togglingProgram, setTogglingProgram] = useState(false);
  const [utrMap, setUtrMap] = useState<Record<string, string>>({});
  const [payingId, setPayingId] = useState<string | null>(null);

  const programActive = Boolean(appSettings?.referral_program?.active ?? true);

  const creatorStats = useMemo(() => {
    const map = new Map<
      string,
      { referredCustomers: number; totalEarned: number; pendingPayout: number; paidPayout: number }
    >();
    for (const c of creators) {
      const code = String(c.referralCode || '').toUpperCase();
      const refCustIds = new Set<string>();
      for (const l of loads) {
        if (String(l.referralCode || '').toUpperCase() === code) {
          refCustIds.add(l.customerId || l.customerPhone);
        }
      }
      for (const b of bookings) {
        if (String(b.referralCode || '').toUpperCase() === code) {
          refCustIds.add(b.customerId);
        }
      }
      const cEarnings = earnings.filter(
        (e) => e.creatorId === c.id || String(e.referralCode || '').toUpperCase() === code
      );
      const totalEarned = cEarnings.reduce((acc, e) => acc + Number(e.commissionAmount || 0), 0);
      const paidPayout = cEarnings
        .filter((e) => e.payoutStatus === 'PAID')
        .reduce((acc, e) => acc + Number(e.commissionAmount || 0), 0);
      map.set(c.id, {
        referredCustomers: refCustIds.size,
        totalEarned,
        pendingPayout: Math.max(0, totalEarned - paidPayout),
        paidPayout
      });
    }
    return map;
  }, [creators, loads, bookings, earnings]);

  const handleToggleProgram = async () => {
    if (!canEdit || togglingProgram) return;
    setTogglingProgram(true);
    try {
      const res = await zuggiOpsClient.updateAppSettings({
        referral_program: {
          active: !programActive,
          commission_rate: appSettings?.referral_program?.commission_rate ?? 0.01,
          payout_cycle_days: appSettings?.referral_program?.payout_cycle_days ?? 15
        }
      });
      if (res.success) {
        showToast(`Referral program ${!programActive ? 'enabled' : 'paused'}.`, 'success');
        await onRefresh();
      }
    } finally {
      setTogglingProgram(false);
    }
  };

  const handleCreateAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || creating) return;
    if (!fullName.trim() || !phone.trim() || !referralCode.trim()) {
      showToast('Name, Phone, and Referral Code are required.', 'error');
      return;
    }
    setCreating(true);
    try {
      const res = await zuggiOpsClient.createCreator({
        fullName: fullName.trim(),
        phone: phone.trim(),
        referralCode: referralCode.trim().toUpperCase(),
        upiId: upiId.trim() || undefined
      });
      if (res.success) {
        setFullName('');
        setPhone('');
        setReferralCode('');
        setUpiId('');
        showToast('Field agent / influencer added.', 'success');
        await onRefresh();
      } else {
        showToast(res.message || 'Failed to add agent.', 'error');
      }
    } finally {
      setCreating(false);
    }
  };

  const handleToggleCreatorStatus = async (c: ZuggiCreator) => {
    if (!canEdit) return;
    const nextStatus = c.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
    const res = await zuggiOpsClient.updateCreator(c.id, { status: nextStatus });
    if (res.success) {
      showToast(`${c.fullName} set to ${nextStatus}.`, 'success');
      await onRefresh();
    }
  };

  const handlePayEarning = async (earningId: string) => {
    if (!canEdit || payingId) return;
    const utr = (utrMap[earningId] || '').trim();
    if (!utr) {
      showToast('Enter payout UTR reference first.', 'error');
      return;
    }
    setPayingId(earningId);
    try {
      const res = await zuggiOpsClient.markCreatorEarningPaid(earningId, utr);
      if (res.success) {
        showToast('Influencer payout marked PAID.', 'success');
        await onRefresh();
      } else {
        showToast(res.message || 'Failed to mark payout paid.', 'error');
      }
    } finally {
      setPayingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Program Switch & Quick Add Form */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Field Agents &amp; Influencer Referral Program</h3>
            <p className="text-xs text-slate-500">
              Commission rate: {((appSettings?.referral_program?.commission_rate ?? 0.01) * 100).toFixed(1)}% · Payout cycle:{' '}
              {appSettings?.referral_program?.payout_cycle_days ?? 15} days
            </p>
          </div>
          <button
            type="button"
            disabled={!canEdit || togglingProgram}
            onClick={() => void handleToggleProgram()}
            className={`px-3 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
              programActive
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-slate-100 border-slate-300 text-slate-700'
            }`}
          >
            {programActive ? <ToggleRight className="w-4 h-4" /> : <ToggleLeft className="w-4 h-4" />}
            <span>Program {programActive ? 'Active' : 'Paused'}</span>
          </button>
        </div>

        {canEdit && (
          <form onSubmit={handleCreateAgent} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs pt-2 border-t border-slate-100">
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Agent / Influencer Name"
              className="px-3 py-2 rounded-lg border border-slate-300 text-slate-900"
            />
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="10-digit Mobile"
              className="px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
            />
            <input
              type="text"
              required
              value={referralCode}
              onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
              placeholder="Referral Code (e.g. ASSAM10)"
              className="px-3 py-2 rounded-lg border border-slate-300 font-mono uppercase text-slate-900"
            />
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="UPI ID (Optional)"
              className="px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900"
            />
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-50 text-white font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>Add Agent</span>
            </button>
          </form>
        )}
      </div>

      {/* Field Agents & Referral Codes Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-900">
          Registered Field Agents &amp; Influencers ({creators.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Agent / Influencer</th>
                <th className="py-2.5 px-4">Referral Code</th>
                <th className="py-2.5 px-4">UPI ID</th>
                <th className="py-2.5 px-4 text-right">Referred Shippers/Partners</th>
                <th className="py-2.5 px-4 text-right">Commission Earned</th>
                <th className="py-2.5 px-4 text-right">Pending Payout</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {creators.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-500">
                    No field agents or influencers registered yet.
                  </td>
                </tr>
              ) : (
                creators.map((c) => {
                  const st = creatorStats.get(c.id) || {
                    referredCustomers: 0,
                    totalEarned: 0,
                    pendingPayout: 0,
                    paidPayout: 0
                  };
                  return (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{c.fullName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{c.phone}</div>
                      </td>
                      <td className="py-2.5 px-4 font-mono font-bold text-[#E83E83] whitespace-nowrap">
                        {c.referralCode}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {c.upiId || '—'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {st.referredCustomers}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        ₹{Math.round(st.totalEarned).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-amber-700">
                        ₹{Math.round(st.pendingPayout).toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            c.status === 'ACTIVE' ? 'text-emerald-700' : 'text-slate-500'
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => void handleToggleCreatorStatus(c)}
                          className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                        >
                          {c.status === 'ACTIVE' ? 'Pause' : 'Activate'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Payout Earnings Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-900">
          Referral Commission Payout Queue ({earnings.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4">Referral Code</th>
                <th className="py-2.5 px-4">Booking / Route</th>
                <th className="py-2.5 px-4 text-right">Load Freight</th>
                <th className="py-2.5 px-4 text-right">Commission</th>
                <th className="py-2.5 px-4">Payout Status</th>
                <th className="py-2.5 px-4 text-right">Disburse</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {earnings.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No referral commission payouts generated yet.
                  </td>
                </tr>
              ) : (
                earnings.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono font-bold text-slate-900">{e.referralCode}</td>
                    <td className="py-2.5 px-4">
                      <span className="font-mono text-slate-800">{e.bookingId}</span>
                      <span className="text-slate-400 mx-1.5">·</span>
                      <span className="text-slate-600">
                        {e.pickupCity} → {e.deliveryCity}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      ₹{Math.round(e.loadAmount).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                      ₹{Math.round(e.commissionAmount).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2.5 px-4 font-bold">
                      {e.payoutStatus === 'PAID' ? (
                        <span className="text-emerald-700">PAID · {e.payoutUtr}</span>
                      ) : (
                        <span className="text-amber-700">ELIGIBLE</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      {e.payoutStatus === 'PAID' ? (
                        <span className="text-slate-400">Paid</span>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={utrMap[e.id] || ''}
                            onChange={(ev) => setUtrMap((p) => ({ ...p, [e.id]: ev.target.value }))}
                            placeholder="Payout UTR"
                            className="w-28 px-2 py-1 rounded-md border border-slate-300 font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            disabled={!canEdit || payingId === e.id}
                            onClick={() => void handlePayEarning(e.id)}
                            className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-black text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Mark Paid
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// MODULE 6 — ZUGGI SUPPORTS (Synced with zuggi_support_tickets)
// ============================================================================

interface AdminSupportsModuleProps {
  tickets: SupportTicket[];
  staffUsers: User[];
  currentUser: User;
  canEdit: boolean;
  initialStatusFilter?: 'all' | 'open' | 'resolved';
  onRefresh: () => Promise<void> | void;
}

export const AdminSupportsModule: React.FC<AdminSupportsModuleProps> = ({
  tickets,
  staffUsers,
  currentUser,
  canEdit,
  initialStatusFilter = 'all',
  onRefresh
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>(initialStatusFilter);
  const [search, setSearch] = useState('');
  const [activeTicket, setActiveTicket] = useState<SupportTicket | null>(null);
  const [replyText, setReplyText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredTickets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter === 'open' && (t.status === 'resolved' || t.status === 'closed')) return false;
      if (statusFilter === 'resolved' && t.status !== 'resolved' && t.status !== 'closed') return false;
      if (!q) return true;
      return (
        t.ticketNumber.toLowerCase().includes(q) ||
        t.userName.toLowerCase().includes(q) ||
        t.userPhone.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        String(t.relatedLoadId || '').toLowerCase().includes(q)
      );
    });
  }, [tickets, statusFilter, search]);

  const handleAssignStaff = async (ticket: SupportTicket, staffName: string) => {
    if (!canEdit) return;
    setBusyId(ticket.id);
    try {
      logisticsStore.updateTicketStatus(
        ticket.id,
        ticket.status === 'open' ? 'in_progress' : ticket.status,
        `Assigned to ${staffName}`,
        staffName
      );
      await zuggiOpsClient
        .patchAdminEntity('zuggi_support_tickets', ticket.id, {
          assignedAdminName: staffName,
          status: ticket.status === 'open' ? 'in_progress' : ticket.status,
          updatedAt: new Date().toISOString()
        })
        .catch(() => null);
      await onRefresh();
      showToast(`Ticket ${ticket.ticketNumber} assigned to ${staffName}.`, 'success');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveTicket = async (ticket: SupportTicket, note?: string) => {
    if (!canEdit) return;
    setBusyId(ticket.id);
    try {
      const resolveNote = note?.trim() || `Resolved by ${currentUser.name}`;
      logisticsStore.updateTicketStatus(ticket.id, 'resolved', resolveNote, ticket.assignedAdminName || currentUser.name);
      await zuggiOpsClient
        .patchAdminEntity('zuggi_support_tickets', ticket.id, {
          status: 'resolved',
          resolvedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          assignedAdminName: ticket.assignedAdminName || currentUser.name
        })
        .catch(() => null);
      await onRefresh();
      showToast(`Ticket ${ticket.ticketNumber} marked Resolved.`, 'success');
      if (activeTicket?.id === ticket.id) setActiveTicket(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !activeTicket || !replyText.trim()) return;
    const msg = replyText.trim();
    const updated = logisticsStore.addTicketMessage(activeTicket.id, {
      senderId: currentUser.id,
      senderName: `${currentUser.name} (${currentUser.designation || 'Admin'})`,
      senderRole: 'admin',
      message: msg
    });
    if (updated) {
      await zuggiOpsClient
        .patchAdminEntity('zuggi_support_tickets', activeTicket.id, {
          messages: updated.messages,
          updatedAt: updated.updatedAt
        })
        .catch(() => null);
      setActiveTicket(updated);
    }
    setReplyText('');
    showToast('Reply sent to ticket.', 'success');
    await onRefresh();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(['all', 'open', 'resolved'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1 text-xs font-semibold rounded-md transition cursor-pointer ${
                  statusFilter === tab
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab === 'all' ? `All (${tickets.length})` : tab === 'open' ? 'Open & Active' : 'Resolved'}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticket ID, user, load ID, issue..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#E83E83]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">Ticket ID</th>
                <th className="py-2.5 px-4 whitespace-nowrap">User / Role</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Linked Load</th>
                <th className="py-2.5 px-4">Issue</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Assigned Staff</th>
                <th className="py-2.5 px-4 whitespace-nowrap text-right">Resolve</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No support tickets found in zuggi_support_tickets for this filter.
                  </td>
                </tr>
              ) : (
                filteredTickets.map((t) => {
                  const isClosed = t.status === 'resolved' || t.status === 'closed';
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setActiveTicket(t)}
                          className="font-mono font-bold text-[#E83E83] hover:underline cursor-pointer"
                        >
                          {t.ticketNumber}
                        </button>
                        <div className="text-[10px] text-slate-500">{formatIstDateTime(t.createdAt)}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{t.userName}</div>
                        <div className="text-[11px] text-slate-500 capitalize">
                          {t.userRole} · {t.userPhone}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-800 whitespace-nowrap">
                        {t.relatedLoadId || t.relatedBookingId || '—'}
                      </td>
                      <td className="py-2.5 px-4 max-w-xs">
                        <div className="font-semibold text-slate-900 truncate">{t.subject}</div>
                        <div className="text-[11px] text-slate-500 truncate">{t.description}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span
                          className={`font-bold capitalize ${
                            isClosed
                              ? 'text-emerald-700'
                              : t.status === 'in_progress'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {t.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <select
                          disabled={!canEdit || busyId === t.id}
                          value={t.assignedAdminName || ''}
                          onChange={(e) => void handleAssignStaff(t, e.target.value)}
                          className="px-2 py-1 rounded-md border border-slate-300 bg-white text-[11px] text-slate-900 disabled:bg-slate-100"
                        >
                          <option value="">Unassigned</option>
                          {staffUsers.map((s) => (
                            <option key={s.id} value={s.name || s.email}>
                              {s.name || s.email}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveTicket(t)}
                            className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-700 cursor-pointer"
                          >
                            Open
                          </button>
                          {!isClosed && (
                            <button
                              type="button"
                              disabled={!canEdit || busyId === t.id}
                              onClick={() => void handleResolveTicket(t)}
                              className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Resolve
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ticket Detail & Reply Modal/Drawer */}
      {activeTicket && (
        <div className="fixed inset-0 z-[110] bg-slate-950/60 flex justify-end">
          <div className="bg-white w-full max-w-xl h-full flex flex-col border-l border-slate-200 shadow-2xl">
            <div className="px-6 py-4 bg-[#111318] text-white flex items-center justify-between">
              <div>
                <div className="text-[11px] font-mono text-slate-400">
                  {activeTicket.ticketNumber} · {activeTicket.userRole} · {activeTicket.relatedLoadId || 'General'}
                </div>
                <h3 className="text-sm font-bold text-white mt-0.5">{activeTicket.subject}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveTicket(null)}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-semibold text-slate-900">
                  {activeTicket.userName} ({activeTicket.userPhone})
                </div>
                <p className="text-slate-700 mt-1 leading-relaxed">{activeTicket.description}</p>
              </div>
              <div className="space-y-2">
                {(activeTicket.messages || []).map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-xl border ${
                      m.senderRole === 'admin'
                        ? 'bg-[#FFF0F6]/50 border-[#E83E83]/25 ml-6'
                        : 'bg-white border-slate-200 mr-6'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] text-slate-500">
                      <span className="font-bold text-slate-800">{m.senderName}</span>
                      <span>{formatIstDateTime(m.timestamp)}</span>
                    </div>
                    <p className="text-slate-800 mt-1">{m.message}</p>
                  </div>
                ))}
              </div>
            </div>
            {canEdit && (
              <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2.5">
                <form onSubmit={handleSendReply} className="flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder="Type operational reply..."
                    className="flex-1 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Reply</span>
                  </button>
                </form>
                {activeTicket.status !== 'resolved' && activeTicket.status !== 'closed' && (
                  <button
                    type="button"
                    onClick={() => void handleResolveTicket(activeTicket, replyText)}
                    className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    Mark Ticket Resolved
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// MODULE 7 — ZUGGI REPORTS (Date-Range CSV Exports)
// ============================================================================

interface AdminReportsModuleProps {
  loads: LoadItem[];
  bookings: Booking[];
  partners: User[];
  customers: User[];
  vehicles: CommercialVehicle[];
}

export const AdminReportsModule: React.FC<AdminReportsModuleProps> = ({
  loads,
  bookings,
  partners,
  customers,
  vehicles
}) => {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const applyPreset = (days: number | 'all') => {
    if (days === 'all') {
      setFromDate('');
      setToDate('');
      return;
    }
    const end = new Date();
    const start = new Date();
    start.setDate(end.getDate() - days);
    setFromDate(start.toISOString().slice(0, 10));
    setToDate(end.toISOString().slice(0, 10));
  };

  const inRange = (iso?: string) => {
    if (!fromDate && !toDate) return true;
    const ts = new Date(iso || 0).getTime();
    if (!Number.isFinite(ts)) return false;
    if (fromDate && ts < new Date(`${fromDate}T00:00:00`).getTime()) return false;
    if (toDate && ts > new Date(`${toDate}T23:59:59`).getTime()) return false;
    return true;
  };

  const filteredLoads = useMemo(() => loads.filter((l) => inRange(l.createdAt)), [loads, fromDate, toDate]);
  const filteredBookings = useMemo(() => bookings.filter((b) => inRange(b.createdAt)), [bookings, fromDate, toDate]);
  const filteredPartners = useMemo(() => partners.filter((p) => inRange(p.createdAt)), [partners, fromDate, toDate]);

  const dateTag = fromDate || toDate ? `${fromDate || 'start'}_to_${toDate || 'now'}` : 'all_time';

  const exportAllLoads = () => {
    const headers = [
      'Load ID',
      'Posted Date & Time',
      'Status',
      'Shipper Name',
      'Shipper Phone',
      'Pickup City',
      'Pickup Address',
      'Pickup Lat',
      'Pickup Lng',
      'Drop City',
      'Drop Address',
      'Drop Lat',
      'Drop Lng',
      'Material',
      'Weight (Tons)',
      'Vehicle Category',
      'Planned Distance (km)',
      'Freight (INR)',
      'Assigned Partner',
      'Assigned Vehicle'
    ];
    const rows = filteredLoads.map((l) => {
      const b = bookings.find((bk) => bk.loadId === l.id);
      const partner = partners.find((p) => p.id === (b?.driverId || l.assignedPartnerId));
      const veh = vehicles.find((v) => v.id === (b?.vehicleId || l.assignedVehicleId));
      return [
        l.id,
        formatIstDateTime(l.createdAt),
        b?.status || l.status,
        l.customerName,
        l.customerPhone,
        l.pickup?.city || '',
        l.pickup?.address || '',
        l.pickupLat ?? l.pickup?.lat ?? '',
        l.pickupLng ?? l.pickup?.lng ?? '',
        l.delivery?.city || '',
        l.delivery?.address || '',
        l.dropLat ?? l.delivery?.lat ?? '',
        l.dropLng ?? l.delivery?.lng ?? '',
        l.goodsDescription,
        ((l.weightKg || 0) / 1000).toFixed(2),
        l.requiredVehicleCategory,
        l.estimatedDistanceKm,
        b?.totalAgreedAmountInr || l.targetBudgetInr || 0,
        partner?.name || l.assignedPartnerName || '',
        veh?.registrationNumber || l.assignedVehicleReg || ''
      ];
    });
    downloadCsvFile(`zuggi_all_loads_${dateTag}.csv`, headers, rows);
    showToast(`Exported ${rows.length} loads to CSV.`, 'success');
  };

  const exportPartnerKyc = () => {
    const headers = [
      'Partner ID',
      'Partner Name',
      'Mobile No',
      'Role',
      'City',
      'Vehicle No',
      'Vehicle Category',
      'DL Number',
      'PAN',
      'Aadhaar',
      'Bank Account',
      'IFSC',
      'UPI ID',
      'Pending Commission (INR)',
      'Trip Count',
      'Status'
    ];
    const rows = filteredPartners.map((p) => {
      const veh = vehicles.find((v) => v.ownerId === p.id || v.assignedDriverId === p.id);
      const tripCount = bookings.filter((b) => b.driverId === p.id || b.transporterId === p.id).length;
      return [
        p.id,
        p.name,
        p.phone,
        p.role,
        p.city,
        veh?.registrationNumber || p.rcNumber || '',
        veh?.category || '',
        p.dlNumber || '',
        p.pan || '',
        p.aadhaarNumber || '',
        p.bankDetails?.accountNumber || '',
        p.bankDetails?.ifscCode || '',
        p.bankDetails?.upiId || '',
        p.pendingCommissionAmount || 0,
        tripCount,
        p.accountStatus || p.kycStatus || 'PENDING'
      ];
    });
    downloadCsvFile(`zuggi_partner_kyc_fleet_${dateTag}.csv`, headers, rows);
    showToast(`Exported ${rows.length} partner records to CSV.`, 'success');
  };

  const exportCommissionLedger = () => {
    const headers = [
      'Booking ID',
      'Load ID',
      'Date',
      'Route',
      'Partner Name',
      'Partner Phone',
      'Freight Amount (INR)',
      'Zuggi Commission (INR)',
      'Settlement Status',
      'UTR / UPI Ref'
    ];
    const rows = filteredBookings.map((b) => {
      const p = partners.find((u) => u.id === b.driverId || u.id === b.transporterId);
      const comm = Number(b.partnerCommissionAmount ?? b.platformCommissionInr ?? 0);
      const settled = Boolean(b.partnerCommissionSettled) || b.driverCommissionStatus === 'paid';
      return [
        b.id,
        b.loadId,
        formatIstDateTime(b.completedAt || b.createdAt),
        `${b.pickup?.city || ''} -> ${b.delivery?.city || ''}`,
        p?.name || b.driverId,
        p?.phone || '',
        b.totalAgreedAmountInr,
        comm,
        settled ? 'Settled' : 'Pending',
        b.commissionUtr || b.driverCommissionUtr || ''
      ];
    });
    downloadCsvFile(`zuggi_commission_ledger_${dateTag}.csv`, headers, rows);
    showToast(`Exported ${rows.length} commission rows to CSV.`, 'success');
  };

  const exportCustomerSummary = () => {
    const headers = [
      'Customer ID',
      'Customer Name',
      'Phone',
      'Email',
      'Company Name',
      'GSTIN',
      'PAN',
      'Open Loads',
      'Closed Loads',
      'Total Loads (In Range)'
    ];
    const rows = customers.map((c) => {
      const cPhone10 = String(c.phone || '').replace(/\D/g, '').slice(-10);
      const cLoads = filteredLoads.filter(
        (l) =>
          l.customerId === c.id ||
          (cPhone10 && String(l.customerPhone || '').replace(/\D/g, '').slice(-10) === cPhone10)
      );
      const closed = cLoads.filter((l) => l.status === 'delivered' || l.status === 'completed' || l.status === 'cancelled').length;
      const open = cLoads.length - closed;
      return [
        c.id,
        c.name,
        c.phone,
        c.email,
        c.businessName || '',
        c.gstin || '',
        c.pan || '',
        open,
        closed,
        cLoads.length
      ];
    });
    downloadCsvFile(`zuggi_customer_trip_summary_${dateTag}.csv`, headers, rows);
    showToast(`Exported ${rows.length} customer summaries to CSV.`, 'success');
  };

  const reportCards = [
    {
      title: 'All Loads Report',
      description: 'Complete dispatch sheet with pickup/drop coordinates, planned distance, freight rates, and assigned partners.',
      count: `${filteredLoads.length} loads`,
      onDownload: exportAllLoads
    },
    {
      title: 'Partner KYC & Fleet Master',
      description: 'Partner mobile numbers, vehicle registration, RC/DL/PAN/Aadhaar numbers, bank details, and pending commissions.',
      count: `${filteredPartners.length} partners`,
      onDownload: exportPartnerKyc
    },
    {
      title: 'Commission Collection Ledger',
      description: 'Trip-wise freight, Zuggi commission dues, settlement status, and verified UTR / UPI reference numbers.',
      count: `${filteredBookings.length} bookings`,
      onDownload: exportCommissionLedger
    },
    {
      title: 'Customer Trip Summary',
      description: 'Shipper directory with GSTIN, PAN, open load counts, closed load counts, and period activity.',
      count: `${customers.length} customers`,
      onDownload: exportCustomerSummary
    }
  ];

  return (
    <div className="space-y-4">
      {/* Date Range Picker Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 font-semibold text-slate-700">
            <span>From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900"
            />
          </label>
          <label className="flex items-center gap-2 font-semibold text-slate-700">
            <span>To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 font-mono text-slate-900"
            />
          </label>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => applyPreset(0)}
            className="px-2.5 py-1 rounded-md hover:bg-white font-semibold text-slate-700 cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => applyPreset(7)}
            className="px-2.5 py-1 rounded-md hover:bg-white font-semibold text-slate-700 cursor-pointer"
          >
            Last 7 Days
          </button>
          <button
            type="button"
            onClick={() => applyPreset(30)}
            className="px-2.5 py-1 rounded-md hover:bg-white font-semibold text-slate-700 cursor-pointer"
          >
            Last 30 Days
          </button>
          <button
            type="button"
            onClick={() => applyPreset('all')}
            className="px-2.5 py-1 rounded-md hover:bg-white font-semibold text-slate-700 cursor-pointer"
          >
            All Time
          </button>
        </div>
      </div>

      {/* 4 CSV Export Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {reportCards.map((card) => (
          <div
            key={card.title}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#E83E83]" />
                  <span>{card.title}</span>
                </h4>
                <span className="text-xs font-mono tabular-nums text-slate-500">{card.count}</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{card.description}</p>
            </div>
            <div>
              <button
                type="button"
                onClick={card.onDownload}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download CSV</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// MODULE 8 — STAFF & ROLES (Designation-Based RBAC Manager)
// ============================================================================

interface AdminStaffRolesModuleProps {
  users: User[];
  currentUser: User;
  canEdit: boolean;
  onRefresh: () => Promise<void> | void;
}

export const AdminStaffRolesModule: React.FC<AdminStaffRolesModuleProps> = ({
  users,
  currentUser,
  canEdit,
  onRefresh
}) => {
  const adminStaff = useMemo(
    () => users.filter((u) => u.role === 'admin'),
    [users]
  );

  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Staff editor fields
  const [staffName, setStaffName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [designation, setDesignation] = useState<string>('Operations & Dispatch');
  const [permissions, setPermissions] = useState<AdminPermissionsMap>({
    ...ADMIN_ROLE_PRESETS['Operations & Dispatch'].permissions
  });
  const [saving, setSaving] = useState(false);

  const openEditorForStaff = (u: User) => {
    setShowCreateForm(false);
    setSelectedStaffId(u.id);
    setStaffName(u.name || '');
    setStaffPhone(u.phone || '');
    setStaffEmail(u.email || '');
    setDesignation(u.designation || (isSuperAdminUser(u) ? 'Super Admin' : 'Operations & Dispatch'));
    setPermissions(resolveEffectivePermissions(u));
  };

  const openCreateNew = () => {
    setSelectedStaffId(null);
    setShowCreateForm(true);
    setStaffName('');
    setStaffPhone('');
    setStaffEmail('');
    setDesignation('Operations & Dispatch');
    setPermissions({ ...ADMIN_ROLE_PRESETS['Operations & Dispatch'].permissions });
  };

  const applyPreset = (presetName: AdminRolePresetName) => {
    setDesignation(presetName);
    const cloned = {} as AdminPermissionsMap;
    for (const item of ADMIN_NAV_ITEMS) {
      cloned[item.key] = { ...ADMIN_ROLE_PRESETS[presetName].permissions[item.key] };
    }
    setPermissions(cloned);
  };

  const togglePerm = (moduleKey: AdminModuleKey, field: 'view' | 'edit') => {
    if (!canEdit) return;
    setPermissions((prev) => {
      const current = prev[moduleKey] || { view: false, edit: false };
      if (field === 'edit') {
        const nextEdit = !current.edit;
        return {
          ...prev,
          [moduleKey]: { view: nextEdit ? true : current.view, edit: nextEdit }
        };
      }
      const nextView = !current.view;
      return {
        ...prev,
        [moduleKey]: { view: nextView, edit: nextView ? current.edit : false }
      };
    });
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    const phone10 = normalizeIndianPhone10(staffPhone);
    if (!staffName.trim() || (!phone10 && !staffEmail.trim())) {
      showToast('Enter Staff Name and a valid 10-digit Phone or Email.', 'error');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      if (selectedStaffId) {
        const existing = adminStaff.find((u) => u.id === selectedStaffId);
        const updates: Record<string, any> = {
          name: staffName.trim(),
          phone: phone10 ? `+91 ${phone10}` : staffPhone.trim(),
          email: staffEmail.trim() || existing?.email || `${phone10}@zuggi.in`,
          role: 'admin',
          designation: designation.trim() || 'Operations & Dispatch',
          permissions
        };
        const res = await zuggiOpsClient.patchAdminEntity('zuggi_users', selectedStaffId, updates);
        if (!res.success && existing) {
          await logisticsStore.saveUserAndSync({ ...existing, ...updates }, { silent: true });
        }
        showToast(`Updated role & permissions for ${staffName.trim()}.`, 'success');
      } else {
        const newId = `staff_${phone10 || Date.now().toString().slice(-6)}`;
        const newStaff: User = {
          id: newId,
          name: staffName.trim(),
          phone: phone10 ? `+91 ${phone10}` : staffPhone.trim(),
          email: staffEmail.trim() || `${phone10}@zuggi.in`,
          role: 'admin',
          designation: designation.trim() || 'Operations & Dispatch',
          permissions,
          city: 'Guwahati',
          state: 'Assam',
          isVerified: true,
          kycStatus: 'APPROVED',
          kyc_status: 'approved',
          createdAt: nowIso,
          created_at: nowIso
        };
        const sync = await logisticsStore.saveUserAndSync(newStaff, { silent: true });
        if (!sync.ok) {
          showToast(sync.message || 'Failed to save new staff account to zuggi_users.', 'error');
          setSaving(false);
          return;
        }
        setSelectedStaffId(newId);
        setShowCreateForm(false);
        showToast(`Created staff account for ${newStaff.name} (${newStaff.designation}).`, 'success');
      }
      await logisticsStore.forceLiveRefresh();
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Staff Directory Table */}
      <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-900">
            Admin Staff Directory ({adminStaff.length})
          </h3>
          {canEdit && (
            <button
              type="button"
              onClick={openCreateNew}
              className="px-3 py-1.5 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Staff</span>
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100">
          {adminStaff.map((u) => {
            const eff = resolveEffectivePermissions(u);
            const viewCount = ADMIN_NAV_ITEMS.filter((i) => eff[i.key]?.view).length;
            const editCount = ADMIN_NAV_ITEMS.filter((i) => eff[i.key]?.edit).length;
            const active = selectedStaffId === u.id && !showCreateForm;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => openEditorForStaff(u)}
                className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition cursor-pointer flex items-center justify-between gap-3 ${
                  active ? 'bg-[#FFF0F6]/60' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                    <span>{u.name || u.email || u.id}</span>
                    {u.id === currentUser.id && (
                      <span className="text-[10px] font-semibold text-[#E83E83]">(You)</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">
                    {u.designation || (isSuperAdminUser(u) ? 'Super Admin' : 'Admin Staff')} · {u.phone || u.email}
                  </div>
                </div>
                <div className="text-right shrink-0 text-[10px] font-mono tabular-nums text-slate-500">
                  <div>{viewCount}/8 View</div>
                  <div>{editCount}/8 Edit</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Role Preset & Granular Permission Matrix */}
      <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        {!selectedStaffId && !showCreateForm ? (
          <div className="py-12 text-center space-y-2">
            <ShieldCheck className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-700">
              Select a staff member on the left or click &quot;Add Staff&quot; to configure designation-based RBAC permissions.
            </p>
            <p className="text-[11px] text-slate-500">
              Permissions are persisted directly to <span className="font-mono">zuggi_users</span>.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSaveStaff} className="space-y-4 text-xs">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {showCreateForm ? 'Create New Admin Staff Member' : `Edit Permissions · ${staffName}`}
                </h4>
                <p className="text-[11px] text-slate-500">
                  Stored in <span className="font-mono">zuggi_users</span> with role=&quot;admin&quot;
                </p>
              </div>
              {canEdit && (
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-50 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Access</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Staff Full Name</label>
                <input
                  type="text"
                  required
                  disabled={!canEdit}
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="e.g. Ankur Das"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mobile Number</label>
                <input
                  type="tel"
                  disabled={!canEdit}
                  value={staffPhone}
                  onChange={(e) => setStaffPhone(e.target.value)}
                  placeholder="10-digit phone"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Work Email</label>
                <input
                  type="email"
                  disabled={!canEdit}
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="ops@zuggi.in"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Designation</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  placeholder="e.g. Operations & Dispatch"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-slate-900 disabled:bg-slate-100"
                />
              </div>
            </div>

            {/* Quick Role Presets */}
            <div className="space-y-1.5">
              <span className="block text-[11px] font-semibold text-slate-600">Quick Role Presets</span>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(ADMIN_ROLE_PRESETS) as AdminRolePresetName[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => applyPreset(preset)}
                    className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                      designation === preset
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Granular Per-Module View & Edit Toggles */}
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="py-2 px-3">Admin Module</th>
                    <th className="py-2 px-3 text-center">View Access</th>
                    <th className="py-2 px-3 text-center">Edit Access</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ADMIN_NAV_ITEMS.map((mod) => {
                    const p = permissions[mod.key] || { view: false, edit: false };
                    return (
                      <tr key={mod.key} className="hover:bg-slate-50">
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-900">{mod.label}</div>
                          <div className="text-[10px] text-slate-500">{mod.subtitle}</div>
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={p.view}
                            onChange={() => togglePerm(mod.key, 'view')}
                            className="w-4 h-4 accent-[#E83E83] cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-3 text-center">
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={p.edit}
                            onChange={() => togglePerm(mod.key, 'edit')}
                            className="w-4 h-4 accent-[#E83E83] cursor-pointer"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
