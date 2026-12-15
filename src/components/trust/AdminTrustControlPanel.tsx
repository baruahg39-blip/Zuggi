import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Award,
  Gift,
  Users,
  Flag,
  KeyRound,
  AlertTriangle,
  History,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Save
} from 'lucide-react';
import {
  trustClient,
  COMPLAINT_STATUSES,
  type TrustProgramSettingsClient,
  type PartnerPerformanceData,
  type BookingComplaintItem,
  type OtpStatusSummary,
  type ProtectionIncidentItem,
  type ComplaintStatus
} from '../../services/trustClient';
import { VerifiedPartnerBadge } from './VerifiedPartnerBadge';
import {
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../../utils/vehicleNumber';

type SubTab =
  | 'partners'
  | 'settings'
  | 'complaints'
  | 'otp_logs'
  | 'protection'
  | 'referrals'
  | 'ledger';

export const AdminTrustControlPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<SubTab>('partners');
  const [loading, setLoading] = useState(true);
  const [nativeTablesActive, setNativeTablesActive] = useState(false);
  const [settings, setSettings] = useState<TrustProgramSettingsClient | null>(null);
  const [partners, setPartners] = useState<PartnerPerformanceData[]>([]);
  const [complaints, setComplaints] = useState<BookingComplaintItem[]>([]);
  const [otpLogs, setOtpLogs] = useState<OtpStatusSummary[]>([]);
  const [incidents, setIncidents] = useState<ProtectionIncidentItem[]>([]);
  const [referrals, setReferrals] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Complaint filters
  const [filterBooking, setFilterBooking] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [editingComplaint, setEditingComplaint] = useState<Record<string, { status: ComplaintStatus; internalNotes: string; resolutionDetails: string }>>({});

  // Replacement form per protection incident
  const [replacementDraft, setReplacementDraft] = useState<Record<string, { driverName: string; driverPhone: string; vehicleNumber: string; notes: string }>>({});

  const loadOverview = async () => {
    setLoading(true);
    try {
      const data = await trustClient.getAdminOverview();
      setNativeTablesActive(Boolean(data.nativeTablesActive));
      setSettings(data.settings);
      setPartners(data.partners || []);
      setComplaints(data.complaints || []);
      setOtpLogs(data.otpLogs || []);
      setIncidents(data.protectionIncidents || []);
      setReferrals(data.referralEvents || []);
      setTransactions(data.rewardTransactions || []);
      setAuditLogs(data.auditLogs || []);
    } catch (err: any) {
      setNotice({ kind: 'error', text: err?.message || 'Unable to load Trust & Retention overview.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, []);

  const handlePartnerAction = async (
    partner: PartnerPerformanceData,
    action: 'approve' | 'reject' | 'request_documents' | 'suspend' | 'reinstate'
  ) => {
    setNotice(null);
    try {
      await trustClient.updatePartnerVerification(partner.partnerUserId, {
        action,
        partnerName: partner.partnerName,
        partnerRole: partner.partnerRole,
        vehicleDocsSubmitted: action === 'approve' ? true : partner.verification?.vehicle_docs_submitted,
        identityVerified: action === 'approve' ? true : partner.verification?.identity_verified,
        vehicleInfoVerified: action === 'approve' ? true : partner.verification?.vehicle_info_verified,
        notes: `Admin triggered ${action} via Trust & Retention panel`,
        requestedDocuments:
          action === 'request_documents'
            ? 'Please upload valid RC, Insurance, Fitness Permit & Owner ID proof.'
            : undefined
      });
      setNotice({ kind: 'success', text: `Partner ${partner.partnerName}: ${action} completed and logged.` });
      await loadOverview();
    } catch (err: any) {
      setNotice({ kind: 'error', text: err?.message || 'Partner action failed.' });
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setSavingSettings(true);
    setNotice(null);
    try {
      const res = await trustClient.updateAdminSettings(settings);
      setSettings(res.settings);
      setNotice({ kind: 'success', text: 'Trust, Loyalty, Referral & Partner Tier settings saved.' });
      await loadOverview();
    } catch (err: any) {
      setNotice({ kind: 'error', text: err?.message || 'Failed to save settings.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdateComplaint = async (c: BookingComplaintItem) => {
    const draft = editingComplaint[c.id] || {
      status: c.status,
      internalNotes: c.internal_notes || '',
      resolutionDetails: c.resolution_details || ''
    };
    setNotice(null);
    try {
      await trustClient.updateAdminComplaint(c.id, draft);
      setNotice({ kind: 'success', text: `Complaint ${c.complaint_code} updated to ${draft.status}.` });
      await loadOverview();
    } catch (err: any) {
      setNotice({ kind: 'error', text: err?.message || 'Failed to update complaint.' });
    }
  };

  const handleProtectionAction = async (
    inc: ProtectionIncidentItem,
    action: 'seeking_replacement' | 'replacement_assigned' | 'fallback_policy_applied' | 'closed'
  ) => {
    const draft = replacementDraft[inc.id] || { driverName: '', driverPhone: '', vehicleNumber: '', notes: '' };
    const normalizedVeh = normalizeVehicleNumber(draft.vehicleNumber);
    if (action === 'replacement_assigned' || normalizedVeh) {
      const regCheck = validateVehicleNumber(normalizedVeh, {
        required: action === 'replacement_assigned'
      });
      if (!regCheck.valid) {
        setNotice({
          kind: 'error',
          text: regCheck.error || 'Enter a valid replacement vehicle registration number (e.g., AS01DH3748).'
        });
        return;
      }
    }
    setNotice(null);
    try {
      await trustClient.resolveProtectionIncident(inc.id, {
        action,
        replacementDriverName: draft.driverName,
        replacementDriverPhone: draft.driverPhone,
        replacementVehicleNumber: normalizedVeh,
        adminNotes: draft.notes
      });
      setNotice({ kind: 'success', text: `Protection incident updated -> ${action}.` });
      await loadOverview();
    } catch (err: any) {
      setNotice({ kind: 'error', text: err?.message || 'Failed to update protection incident.' });
    }
  };

  const handleReverseReferral = async (refId: string) => {
    setNotice(null);
    try {
      await trustClient.reverseReferralReward(refId, 'Admin fraud review reversal');
      setNotice({ kind: 'success', text: 'Referral reward reversed and logged.' });
      await loadOverview();
    } catch (err: any) {
      setNotice({ kind: 'error', text: err?.message || 'Unable to reverse referral.' });
    }
  };

  const filteredComplaints = complaints.filter((c) => {
    if (filterStatus !== 'ALL' && c.status !== filterStatus) return false;
    if (filterBooking.trim()) {
      const q = filterBooking.trim().toLowerCase();
      return (
        c.booking_id.toLowerCase().includes(q) ||
        String(c.booking_reference || '').toLowerCase().includes(q) ||
        c.complaint_code.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-[#E6DCE4] p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[#171318] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#E83E83]" />
            Trust, Retention & Anti-Disintermediation Control Center
          </h2>
          <p className="text-xs text-[#665C66] mt-0.5">
            Manage Verified Partners, Performance Tiers, Customer Loyalty, Referrals, Complaints, Trip OTP Logs, and Driver Cancellation Assistance.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
              nativeTablesActive
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-800 border border-amber-200'
            }`}
          >
            {nativeTablesActive ? 'Supabase Native Tables Active' : 'Run trust_retention_schema.sql in Supabase'}
          </span>
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#171318] text-white text-xs font-bold"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-2xl text-xs font-semibold flex items-center gap-2 ${
            notice.kind === 'success'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border border-rose-200 text-rose-800'
          }`}
        >
          {notice.kind === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
          {notice.text}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'partners' as SubTab, label: `Verified Partners & Performance (${partners.length})`, icon: ShieldCheck },
          { id: 'settings' as SubTab, label: 'Loyalty, Referral & Tier Settings', icon: Gift },
          { id: 'complaints' as SubTab, label: `Complaints (${complaints.length})`, icon: Flag },
          { id: 'otp_logs' as SubTab, label: `Trip OTP Logs (${otpLogs.length})`, icon: KeyRound },
          { id: 'protection' as SubTab, label: `Protection Incidents (${incidents.length})`, icon: AlertTriangle },
          { id: 'referrals' as SubTab, label: `Referrals & Fraud (${referrals.length})`, icon: Users },
          { id: 'ledger' as SubTab, label: `Rewards & Audit Logs (${transactions.length + auditLogs.length})`, icon: History }
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-bold transition-colors ${
                subTab === t.id
                  ? 'bg-[#171318] text-white'
                  : 'bg-white border border-[#E6DCE4] text-[#4B434B] hover:bg-[#FCF9FB]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* 1. Verified Partners & Performance */}
      {subTab === 'partners' && (
        <div className="bg-white rounded-3xl border border-[#E6DCE4] p-5 space-y-4">
          <div className="text-xs text-[#665C66]">
            Existing partners are never auto-verified. Approving requires vehicle docs, identity, and vehicle info confirmation. Suspending a partner automatically revokes their Verified Partner badge.
          </div>
          {partners.length === 0 ? (
            <div className="text-xs text-[#665C66] py-6 text-center">No partner accounts found yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EFE7ED] text-[11px] uppercase text-[#665C66]">
                    <th className="py-2.5 pr-3">Partner</th>
                    <th className="py-2.5 pr-3">Badge & Tier</th>
                    <th className="py-2.5 pr-3">Trips (Comp / Acc / Canc)</th>
                    <th className="py-2.5 pr-3">Rating / Rate</th>
                    <th className="py-2.5">Admin Verification Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7ED]">
                  {partners.map((p) => (
                    <tr key={p.partnerUserId}>
                      <td className="py-3 pr-3">
                        <div className="font-bold text-[#171318]">{p.partnerName}</div>
                        <div className="text-[10px] text-[#665C66] font-mono">
                          {p.partnerUserId} • {p.partnerRole}
                        </div>
                      </td>
                      <td className="py-3 pr-3 space-y-1">
                        <div>
                          <VerifiedPartnerBadge badgeActive={p.badgeActive} tier={p.tier} compact />
                        </div>
                        <div className="text-[10px] font-bold uppercase text-[#665C66]">
                          {p.verificationStatus.replace(/_/g, ' ')}
                        </div>
                      </td>
                      <td className="py-3 pr-3 font-semibold text-[#171318]">
                        {p.completedTrips} / {p.acceptedBookings} / {p.cancelledTrips}
                      </td>
                      <td className="py-3 pr-3 font-semibold text-[#171318]">
                        {p.averageRating || '—'} ★ • {p.completionRate}%
                      </td>
                      <td className="py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handlePartnerAction(p, 'approve')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold"
                          >
                            Approve Verified
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePartnerAction(p, 'request_documents')}
                            className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-bold"
                          >
                            Request Docs
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePartnerAction(p, 'reject')}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold"
                          >
                            Reject
                          </button>
                          {p.verificationStatus === 'suspended' ? (
                            <button
                              type="button"
                              onClick={() => handlePartnerAction(p, 'reinstate')}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[11px] font-bold"
                            >
                              Reinstate
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handlePartnerAction(p, 'suspend')}
                              className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold"
                            >
                              Suspend & Revoke
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. Loyalty, Referral & Partner Tier Settings */}
      {subTab === 'settings' && settings && (
        <form onSubmit={handleSaveSettings} className="bg-white rounded-3xl border border-[#E6DCE4] p-5 space-y-6">
          {/* Loyalty Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-[#EFE7ED] pb-2">
              <h3 className="text-sm font-extrabold text-[#171318] flex items-center gap-2">
                <Gift className="w-4 h-4 text-[#E83E83]" /> Customer Loyalty Programme
              </h3>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#171318] cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.loyalty_enabled}
                  onChange={(e) => setSettings({ ...settings, loyalty_enabled: e.target.checked })}
                />
                Enable Loyalty Program
              </label>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">2nd Booking Credit (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.loyalty_milestone_2_credit_inr}
                  onChange={(e) =>
                    setSettings({ ...settings, loyalty_milestone_2_credit_inr: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">5th Booking Credit (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.loyalty_milestone_5_credit_inr}
                  onChange={(e) =>
                    setSettings({ ...settings, loyalty_milestone_5_credit_inr: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">10th Booking Credit (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.loyalty_milestone_10_credit_inr}
                  onChange={(e) =>
                    setSettings({ ...settings, loyalty_milestone_10_credit_inr: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Min Eligible Booking Value (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.loyalty_min_booking_value_inr}
                  onChange={(e) =>
                    setSettings({ ...settings, loyalty_min_booking_value_inr: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Max Redemption / Booking (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.loyalty_max_redemption_per_booking_inr}
                  onChange={(e) =>
                    setSettings({ ...settings, loyalty_max_redemption_per_booking_inr: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">10th Milestone Label</span>
                <input
                  type="text"
                  value={settings.loyalty_milestone_10_label}
                  onChange={(e) => setSettings({ ...settings, loyalty_milestone_10_label: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
            </div>
          </div>

          {/* Referral Section */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE7ED] pb-2">
              <h3 className="text-sm font-extrabold text-[#171318] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#E83E83]" /> Customer & Partner Referral Controls
              </h3>
              <div className="flex items-center gap-4 text-xs font-bold">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.customer_referral_enabled}
                    onChange={(e) => setSettings({ ...settings, customer_referral_enabled: e.target.checked })}
                  />
                  Customer Referrals
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.partner_referral_enabled}
                    onChange={(e) => setSettings({ ...settings, partner_referral_enabled: e.target.checked })}
                  />
                  Partner Referrals
                </label>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Customer Referral Reward (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.customer_referral_reward_inr}
                  onChange={(e) =>
                    setSettings({ ...settings, customer_referral_reward_inr: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Customer Min Booking Value (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.customer_referral_min_booking_inr}
                  onChange={(e) =>
                    setSettings({ ...settings, customer_referral_min_booking_inr: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Customer Max Reward Cap (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.customer_referral_max_reward_cap_inr}
                  onChange={(e) =>
                    setSettings({ ...settings, customer_referral_max_reward_cap_inr: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Partner Required Verified Trips</span>
                <input
                  type="number"
                  min={1}
                  value={settings.partner_referral_required_trips}
                  onChange={(e) =>
                    setSettings({ ...settings, partner_referral_required_trips: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Partner Referral Credit (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.partner_referral_credit_inr}
                  onChange={(e) =>
                    setSettings({ ...settings, partner_referral_credit_inr: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Partner Max Cap (₹)</span>
                <input
                  type="number"
                  min={0}
                  value={settings.partner_referral_max_reward_cap_inr}
                  onChange={(e) =>
                    setSettings({ ...settings, partner_referral_max_reward_cap_inr: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
            </div>
          </div>

          {/* Partner Tier Thresholds */}
          <div className="space-y-3">
            <h3 className="text-sm font-extrabold text-[#171318] flex items-center gap-2 border-b border-[#EFE7ED] pb-2">
              <Award className="w-4 h-4 text-[#E83E83]" /> Partner Performance Tier Thresholds
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Trusted Min Trips</span>
                <input
                  type="number"
                  min={1}
                  value={settings.trusted_min_completed_trips}
                  onChange={(e) =>
                    setSettings({ ...settings, trusted_min_completed_trips: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Trusted Min Rating</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={5}
                  value={settings.trusted_min_rating}
                  onChange={(e) => setSettings({ ...settings, trusted_min_rating: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Trusted Min Completion %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={settings.trusted_min_completion_rate}
                  onChange={(e) =>
                    setSettings({ ...settings, trusted_min_completion_rate: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Premium Min Trips (Requires Verified)</span>
                <input
                  type="number"
                  min={1}
                  value={settings.premium_min_completed_trips}
                  onChange={(e) =>
                    setSettings({ ...settings, premium_min_completed_trips: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Premium Min Rating</span>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={5}
                  value={settings.premium_min_rating}
                  onChange={(e) => setSettings({ ...settings, premium_min_rating: Number(e.target.value) })}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold text-[#665C66]">Premium Min Completion %</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={settings.premium_min_completion_rate}
                  onChange={(e) =>
                    setSettings({ ...settings, premium_min_completion_rate: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CBD5]"
                />
              </label>
            </div>
          </div>

          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#E83E83] hover:bg-[#d12d71] text-white text-xs font-extrabold disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {savingSettings ? 'Saving Settings...' : 'Save Trust & Retention Configuration'}
          </button>
        </form>
      )}

      {/* 3. Complaints & Disputes */}
      {subTab === 'complaints' && (
        <div className="bg-white rounded-3xl border border-[#E6DCE4] p-5 space-y-4">
          <div className="flex flex-wrap gap-3 items-center justify-between">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={filterBooking}
                onChange={(e) => setFilterBooking(e.target.value)}
                placeholder="Filter by Booking ID, ZUG-Ref, or CMP code..."
                className="px-3 py-2 rounded-xl border border-[#D8CBD5] text-xs w-64"
              />
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#D8CBD5] text-xs font-semibold"
              >
                <option value="ALL">All Statuses</option>
                {COMPLAINT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <span className="text-[11px] text-[#665C66]">
              Complaints never trigger automatic refunds or alter settlement calculations.
            </span>
          </div>

          {filteredComplaints.length === 0 ? (
            <div className="text-xs text-[#665C66] py-6 text-center">No complaints match the current filter.</div>
          ) : (
            <div className="space-y-3">
              {filteredComplaints.map((c) => {
                const draft = editingComplaint[c.id] || {
                  status: c.status,
                  internalNotes: c.internal_notes || '',
                  resolutionDetails: c.resolution_details || ''
                };
                return (
                  <div key={c.id} className="rounded-2xl border border-[#E6DCE4] p-4 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-black text-[#171318]">{c.complaint_code}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[#F8F6F8] font-mono font-bold">
                          {c.booking_reference || c.booking_id}
                        </span>
                        <span className="font-bold text-[#E83E83]">{c.category}</span>
                        <span className="text-[#665C66]">Customer: {c.customer_name || c.customer_id}</span>
                      </div>
                      <span className="text-[10px] text-[#665C66]">
                        {new Date(c.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[#171318] bg-[#FCF9FB] p-3 rounded-xl border border-[#EFE7ED]">
                      {c.description}
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                      <select
                        value={draft.status}
                        onChange={(e) =>
                          setEditingComplaint({
                            ...editingComplaint,
                            [c.id]: { ...draft, status: e.target.value as ComplaintStatus }
                          })
                        }
                        className="px-3 py-2 rounded-xl border border-[#D8CBD5] font-bold"
                      >
                        {COMPLAINT_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={draft.internalNotes}
                        onChange={(e) =>
                          setEditingComplaint({
                            ...editingComplaint,
                            [c.id]: { ...draft, internalNotes: e.target.value }
                          })
                        }
                        placeholder="Internal admin notes (hidden from customer)"
                        className="px-3 py-2 rounded-xl border border-[#D8CBD5]"
                      />
                      <input
                        type="text"
                        value={draft.resolutionDetails}
                        onChange={(e) =>
                          setEditingComplaint({
                            ...editingComplaint,
                            [c.id]: { ...draft, resolutionDetails: e.target.value }
                          })
                        }
                        placeholder="Customer-visible resolution summary"
                        className="px-3 py-2 rounded-xl border border-[#D8CBD5]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUpdateComplaint(c)}
                      className="px-4 py-1.5 rounded-xl bg-[#171318] text-white text-xs font-bold"
                    >
                      Update Complaint & Log Audit
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4. Trip OTP Verification Logs */}
      {subTab === 'otp_logs' && (
        <div className="bg-white rounded-3xl border border-[#E6DCE4] p-5">
          <p className="text-xs text-[#665C66] mb-3">
            Raw OTP codes are never stored in plaintext (salted SHA-256 hashes only). Audit trail below shows verification timestamps, attempts, and delivery channels.
          </p>
          {otpLogs.length === 0 ? (
            <div className="text-xs text-[#665C66] py-6 text-center">No Trip Start or Delivery OTP events yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EFE7ED] text-[11px] uppercase text-[#665C66]">
                    <th className="py-2 pr-3">Booking Ref</th>
                    <th className="py-2 pr-3">OTP Stage</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Attempts</th>
                    <th className="py-2 pr-3">Channel</th>
                    <th className="py-2">Verified At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7ED]">
                  {otpLogs.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 pr-3 font-mono font-bold text-[#171318]">{o.bookingReference}</td>
                      <td className="py-2.5 pr-3 font-semibold capitalize">{o.otpType.replace('_', ' ')}</td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            o.status === 'verified'
                              ? 'bg-emerald-100 text-emerald-800'
                              : o.status === 'locked'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {o.status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        {o.attempts} / {o.maxAttempts}
                      </td>
                      <td className="py-2.5 pr-3">{o.smsDispatched ? 'httpSMS' : 'In-App Authenticated'}</td>
                      <td className="py-2.5 text-[#665C66]">
                        {o.verifiedAt ? new Date(o.verifiedAt).toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 5. Booking Protection & Driver Cancellation Assistance */}
      {subTab === 'protection' && (
        <div className="bg-white rounded-3xl border border-[#E6DCE4] p-5 space-y-3">
          {incidents.length === 0 ? (
            <div className="text-xs text-[#665C66] py-6 text-center">No driver cancellation assistance incidents recorded.</div>
          ) : (
            incidents.map((inc) => {
              const draft = replacementDraft[inc.id] || {
                driverName: inc.replacement_driver_name || '',
                driverPhone: inc.replacement_driver_phone || '',
                vehicleNumber: inc.replacement_vehicle_number || '',
                notes: inc.admin_notes || ''
              };
              return (
                <div key={inc.id} className="rounded-2xl border border-[#E6DCE4] p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-black text-[#171318]">
                        {inc.booking_reference || inc.booking_id}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px]">
                        {inc.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <span className="text-[10px] text-[#665C66]">
                      Notified: {new Date(inc.customer_notified_at).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-[#171318]">
                    <strong>Cancellation Reason:</strong> {inc.cancellation_reason}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                    <input
                      type="text"
                      value={draft.driverName}
                      onChange={(e) =>
                        setReplacementDraft({ ...replacementDraft, [inc.id]: { ...draft, driverName: e.target.value } })
                      }
                      placeholder="Replacement Driver Name"
                      className="px-3 py-2 rounded-xl border border-[#D8CBD5]"
                    />
                    <input
                      type="text"
                      value={draft.driverPhone}
                      onChange={(e) =>
                        setReplacementDraft({ ...replacementDraft, [inc.id]: { ...draft, driverPhone: e.target.value } })
                      }
                      placeholder="Replacement Driver Phone"
                      className="px-3 py-2 rounded-xl border border-[#D8CBD5]"
                    />
                    <div>
                      <input
                        type="text"
                        value={draft.vehicleNumber}
                        maxLength={12}
                        onChange={(e) =>
                          setReplacementDraft({
                            ...replacementDraft,
                            [inc.id]: { ...draft, vehicleNumber: normalizeVehicleNumber(e.target.value) }
                          })
                        }
                        placeholder="Vehicle No. (AS01DH3748)"
                        className={`w-full px-3 py-2 rounded-xl border font-mono uppercase ${
                          draft.vehicleNumber && !validateVehicleNumber(draft.vehicleNumber).valid
                            ? 'border-rose-500'
                            : 'border-[#D8CBD5]'
                        }`}
                      />
                      {draft.vehicleNumber && !validateVehicleNumber(draft.vehicleNumber).valid && (
                        <p className="mt-1 text-[10px] font-medium text-rose-600">
                          {validateVehicleNumber(draft.vehicleNumber).error}
                        </p>
                      )}
                    </div>
                    <input
                      type="text"
                      value={draft.notes}
                      onChange={(e) =>
                        setReplacementDraft({ ...replacementDraft, [inc.id]: { ...draft, notes: e.target.value } })
                      }
                      placeholder="Dispatch notes"
                      className="px-3 py-2 rounded-xl border border-[#D8CBD5]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleProtectionAction(inc, 'replacement_assigned')}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold"
                    >
                      Assign Replacement & Notify
                    </button>
                    <button
                      type="button"
                      onClick={() => handleProtectionAction(inc, 'fallback_policy_applied')}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 text-white font-bold"
                    >
                      Apply Existing Refund/Cancel Policy
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 6. Referrals & Fraud Review */}
      {subTab === 'referrals' && (
        <div className="bg-white rounded-3xl border border-[#E6DCE4] p-5">
          {referrals.length === 0 ? (
            <div className="text-xs text-[#665C66] py-6 text-center">No referral events recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#EFE7ED] text-[11px] uppercase text-[#665C66]">
                    <th className="py-2 pr-3">Code / Type</th>
                    <th className="py-2 pr-3">Referrer → Referred</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Reward</th>
                    <th className="py-2">Fraud Control</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7ED]">
                  {referrals.map((r: any) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono font-bold text-[#171318]">{r.referral_code}</div>
                        <div className="text-[10px] uppercase text-[#665C66]">{r.referral_type}</div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px]">
                        {r.referrer_user_id} → {r.referred_user_id}
                      </td>
                      <td className="py-2.5 pr-3 font-bold capitalize">{r.status}</td>
                      <td className="py-2.5 pr-3 font-bold">₹{Number(r.reward_amount_inr || 0)}</td>
                      <td className="py-2.5">
                        {r.status !== 'reversed' && (
                          <button
                            type="button"
                            onClick={() => handleReverseReferral(r.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                          >
                            Reverse Reward
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 7. Reward Transaction Ledger & Admin Audit Logs */}
      {subTab === 'ledger' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-3xl border border-[#E6DCE4] p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#171318]">Reward & Loyalty Transaction History</h3>
            {transactions.length === 0 ? (
              <div className="text-xs text-[#665C66] py-4">No reward transactions recorded yet.</div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {transactions.map((tx: any) => (
                  <div key={tx.id} className="rounded-xl bg-[#FCF9FB] border border-[#EFE7ED] p-3 text-xs flex justify-between gap-2">
                    <div>
                      <div className="font-bold text-[#171318]">{tx.description}</div>
                      <div className="text-[10px] text-[#665C66]">
                        User: {tx.user_id} • {new Date(tx.created_at).toLocaleString()}
                      </div>
                    </div>
                    <span className={`font-black shrink-0 ${Number(tx.amount_inr) >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {Number(tx.amount_inr) >= 0 ? `+₹${tx.amount_inr}` : `-₹${Math.abs(tx.amount_inr)}`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white rounded-3xl border border-[#E6DCE4] p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#171318]">Admin Trust Audit Log</h3>
            {auditLogs.length === 0 ? (
              <div className="text-xs text-[#665C66] py-4">No admin audit events logged yet.</div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {auditLogs.map((a: any) => (
                  <div key={a.id} className="rounded-xl bg-[#FCF9FB] border border-[#EFE7ED] p-3 text-xs">
                    <div className="font-bold text-[#171318]">{a.summary}</div>
                    <div className="text-[10px] text-[#665C66]">
                      {a.action} • {a.admin_actor} • {new Date(a.created_at).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
