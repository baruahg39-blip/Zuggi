import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileCheck2,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Truck,
  Users,
  X,
  XCircle
} from 'lucide-react';
import {
  kycClient,
  syncKycNotificationsToStore,
  GOVT_KYC_PORTAL_URLS,
  PARTNER_DOC_LABELS,
  VEHICLE_DOC_LABELS,
  type AdminKycOverviewResponse,
  type KycDocStatus
} from '../../services/kycClient';
import { showToast } from '../shared/Toast';
import { formatVehicleNumberDisplay } from '../../utils/vehicleNumber';

type AdminKycSubTab = 'applications' | 'vehicles' | 'expiry' | 'audit';

const STATUS_BADGE: Record<KycDocStatus, string> = {
  'Not Submitted': 'bg-slate-100 text-slate-600 border-slate-200',
  Uploaded: 'bg-sky-50 text-sky-700 border-sky-200',
  'Pending Verification': 'bg-amber-50 text-amber-800 border-amber-200',
  'Under Review': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Verified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  Expired: 'bg-rose-100 text-rose-800 border-rose-300',
  'Resubmission Required': 'bg-orange-50 text-orange-800 border-orange-200'
};

export const AdminKycVerificationPanel: React.FC = () => {
  const [subTab, setSubTab] = useState<AdminKycSubTab>('applications');
  const [overview, setOverview] = useState<AdminKycOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [partnerTypeFilter, setPartnerTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Review Remarks Modal
  const [reviewModal, setReviewModal] = useState<{
    kind: 'profile' | 'vehicle' | 'partner_doc' | 'vehicle_doc';
    id: string;
    title: string;
    decision: KycDocStatus;
  } | null>(null);
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Signed Document Viewer & Copy state
  const [viewerModal, setViewerModal] = useState<{ url: string; fileName: string; mimeType: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyNumber = async (key: string, label: string, value?: string | null) => {
    const clean = String(value || '').trim();
    if (!clean) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(clean);
      } else {
        const ta = document.createElement('textarea');
        ta.value = clean;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedId(key);
      showToast(`${label} copied (${clean})`, 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      showToast(`Could not copy ${label}.`, 'error');
    }
  };

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await kycClient.getAdminOverview({
        partnerType: partnerTypeFilter,
        status: statusFilter,
        q: searchQuery.trim() || undefined
      });
      setOverview(res);
      syncKycNotificationsToStore(res.notifications);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Partner KYC & Vehicle Verification queue.');
    } finally {
      setLoading(false);
    }
  }, [partnerTypeFilter, statusFilter, searchQuery]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleOpenDoc = async (scope: 'partner' | 'vehicle', docId: string) => {
    try {
      const res = await kycClient.getSignedViewUrl(scope, docId);
      setViewerModal({
        url: res.signedUrl,
        fileName: res.fileName || 'Document',
        mimeType: res.mimeType || 'image/jpeg'
      });
    } catch (err: any) {
      showToast(err?.message || 'Unable to open secure document.', 'error');
    }
  };

  const handleQuickApprove = async (
    kind: 'profile' | 'vehicle' | 'partner_doc' | 'vehicle_doc',
    id: string
  ) => {
    setSubmitting(true);
    try {
      if (kind === 'profile') await kycClient.adminReviewProfile(id, { status: 'Verified' });
      else if (kind === 'vehicle') await kycClient.adminReviewVehicle(id, { status: 'Verified' });
      else if (kind === 'partner_doc') await kycClient.adminReviewDocument('partner', id, { status: 'Verified' });
      else await kycClient.adminReviewDocument('vehicle', id, { status: 'Verified' });

      showToast('Approved via Admin Manual Review (recorded in audit log).', 'success');
      await loadOverview();
    } catch (err: any) {
      showToast(err?.message || 'Approval failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProviderVerify = async (scope: 'partner' | 'vehicle', docId: string) => {
    setSubmitting(true);
    try {
      const res = await kycClient.adminTriggerProviderVerify(scope, docId);
      showToast(res.result.message, res.result.governmentVerified ? 'success' : 'info');
      await loadOverview();
    } catch (err: any) {
      showToast(err?.message || 'Provider check failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmReviewModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewModal) return;
    setSubmitting(true);
    try {
      const payload = { status: reviewModal.decision, remarks: remarks.trim() };
      if (reviewModal.kind === 'profile') await kycClient.adminReviewProfile(reviewModal.id, payload);
      else if (reviewModal.kind === 'vehicle') await kycClient.adminReviewVehicle(reviewModal.id, payload);
      else if (reviewModal.kind === 'partner_doc')
        await kycClient.adminReviewDocument('partner', reviewModal.id, payload);
      else await kycClient.adminReviewDocument('vehicle', reviewModal.id, payload);

      showToast(`Updated status to ${reviewModal.decision} with audit remark.`, 'success');
      setReviewModal(null);
      setRemarks('');
      await loadOverview();
    } catch (err: any) {
      showToast(err?.message || 'Failed to record decision.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !overview) {
    return (
      <div className="bg-white rounded-3xl border border-gray-200 p-12 flex flex-col items-center justify-center gap-2 text-gray-500">
        <Loader2 className="w-6 h-6 animate-spin text-[#E83E83]" />
        <p className="text-sm font-semibold">Loading Partner KYC &amp; Vehicle Verification...</p>
      </div>
    );
  }

  if (error && !overview) {
    return (
      <div className="bg-white rounded-3xl border border-rose-200 p-6 text-center space-y-3">
        <AlertTriangle className="w-8 h-8 text-rose-500 mx-auto" />
        <p className="text-sm font-bold text-gray-800">{error}</p>
        <button
          type="button"
          onClick={loadOverview}
          className="px-4 py-2 rounded-xl bg-[#E83E83] text-white text-xs font-bold"
        >
          Retry
        </button>
      </div>
    );
  }

  const s = overview!.summary;
  const applications = overview!.applications || [];
  const vehicles = overview!.vehicles || [];
  const expiryReminders = overview!.expiryReminders || [];
  const auditLogs = overview!.auditLogs || [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-[#171318] flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#E83E83]" />
            Partner KYC &amp; Vehicle Verification
          </h2>
          <p className="text-xs text-[#77717A] mt-0.5">
            Verify Drivers, Vehicle Owners, Fleet Partners &amp; independent Vehicles. Manual admin reviews are clearly distinguished from authorised API checks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border ${
              overview!.providerConfigured
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            {overview!.providerConfigured
              ? 'Authorised Provider API: Connected'
              : 'Authorised Provider API: Not Configured (Admin Manual Review Mode)'}
          </span>
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="p-2 rounded-xl border border-gray-200 hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
        <div className="bg-white rounded-2xl border border-gray-200 p-3.5">
          <p className="text-gray-500 font-semibold">Applications</p>
          <p className="text-xl font-black text-[#171318] mt-0.5">{s.totalApplications}</p>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-3.5">
          <p className="text-amber-700 font-semibold">Pending Review</p>
          <p className="text-xl font-black text-amber-800 mt-0.5">{s.pendingReviewCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-3.5">
          <p className="text-emerald-700 font-semibold">Verified Partners</p>
          <p className="text-xl font-black text-emerald-800 mt-0.5">{s.verifiedPartnersCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-rose-200 p-3.5">
          <p className="text-rose-700 font-semibold">Rejected / Resubmit</p>
          <p className="text-xl font-black text-rose-800 mt-0.5">{s.resubmissionOrRejectedCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-amber-200 p-3.5">
          <p className="text-amber-700 font-semibold">Pending Vehicles</p>
          <p className="text-xl font-black text-amber-800 mt-0.5">{s.pendingVehiclesCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-emerald-200 p-3.5">
          <p className="text-emerald-700 font-semibold">Verified Vehicles</p>
          <p className="text-xl font-black text-emerald-800 mt-0.5">{s.verifiedVehiclesCount}</p>
        </div>
        <div className="bg-white rounded-2xl border border-orange-200 p-3.5">
          <p className="text-orange-700 font-semibold">Expiry Alerts</p>
          <p className="text-xl font-black text-orange-800 mt-0.5">{s.expiringOrExpiredDocsCount}</p>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 text-xs font-bold">
        {[
          { id: 'applications' as const, label: `Partner Applications (${applications.length})`, icon: Users },
          { id: 'vehicles' as const, label: `Independent Vehicles (${vehicles.length})`, icon: Truck },
          { id: 'expiry' as const, label: `Expiry Monitor (${expiryReminders.length})`, icon: CalendarClock },
          { id: 'audit' as const, label: `Verification Audit Log (${auditLogs.length})`, icon: History }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-4 py-2 rounded-xl border flex items-center gap-1.5 cursor-pointer ${
              subTab === t.id
                ? 'bg-[#E83E83] text-white border-[#E83E83]'
                : 'bg-white text-[#171318] border-gray-200 hover:bg-gray-50'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: PARTNER APPLICATIONS */}
      {subTab === 'applications' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-gray-200 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <select
              value={partnerTypeFilter}
              onChange={(e) => setPartnerTypeFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 font-semibold"
            >
              <option value="ALL">All Partner Types</option>
              <option value="individual_driver">Individual Driver</option>
              <option value="vehicle_owner">Vehicle Owner</option>
              <option value="fleet_partner">Fleet Partner / Transporter</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 font-semibold"
            >
              <option value="ALL">All Statuses</option>
              <option value="Pending Verification">Pending Verification</option>
              <option value="Under Review">Under Review</option>
              <option value="Verified">Verified</option>
              <option value="Resubmission Required">Resubmission Required</option>
              <option value="Rejected">Rejected</option>
              <option value="Expired">Expired</option>
            </select>
            <input
              type="text"
              placeholder="Search name, phone, PAN, business, vehicle reg..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
            />
          </div>

          {applications.length === 0 ? (
            <div className="bg-white rounded-3xl border border-gray-200 p-10 text-center text-xs text-gray-500">
              No partner KYC applications match the current filters.
            </div>
          ) : (
            applications.map(({ profile, documents, vehicles: partnerVehs }) => (
              <div key={profile.id} className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm space-y-4 text-xs">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 pb-3 border-b border-gray-100">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-black text-[#171318]">{profile.full_legal_name}</h3>
                      <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 font-bold uppercase text-[10px]">
                        {profile.partner_type.replace(/_/g, ' ')}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-md border font-bold ${STATUS_BADGE[profile.overall_status]}`}>
                        {profile.overall_status}
                      </span>
                      {profile.overall_status === 'Verified' && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                          {profile.government_verified ? 'Authorised API Verified' : 'Admin Manual Review'}
                        </span>
                      )}
                    </div>
                    <p className="text-gray-600">
                      Phone: <strong>{profile.mobile_number}</strong>
                      {profile.date_of_birth && ` • DOB: ${profile.date_of_birth}`}
                      {profile.legal_business_name && ` • Business: ${profile.legal_business_name}`}
                      {profile.gst_registered && profile.gstin ? ` • GSTIN: ${profile.gstin}` : profile.partner_type === 'fleet_partner' ? ' • GST: Unregistered / Exempt' : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {profile.pan_number && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-slate-500 font-semibold">PAN:</span>
                          <span className="font-mono font-bold text-[#171318]">{profile.pan_number}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopyNumber(`pan-${profile.id}`, 'PAN', profile.pan_number)}
                            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-0.5 font-semibold cursor-pointer"
                          >
                            {copiedId === `pan-${profile.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedId === `pan-${profile.id}` ? 'Copied' : 'Copy'}</span>
                          </button>
                          <a
                            href={GOVT_KYC_PORTAL_URLS.pan}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-1 text-indigo-700 hover:underline font-bold inline-flex items-center gap-0.5"
                          >
                            <span>Verify on Govt Portal</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                      {profile.driving_licence_number && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200">
                          <span className="text-slate-500 font-semibold">DL:</span>
                          <span className="font-mono font-bold text-[#171318]">{profile.driving_licence_number}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopyNumber(`dl-${profile.id}`, 'DL', profile.driving_licence_number)}
                            className="text-slate-600 hover:text-slate-900 inline-flex items-center gap-0.5 font-semibold cursor-pointer"
                          >
                            {copiedId === `dl-${profile.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedId === `dl-${profile.id}` ? 'Copied' : 'Copy'}</span>
                          </button>
                          <a
                            href={GOVT_KYC_PORTAL_URLS.dl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-1 text-indigo-700 hover:underline font-bold inline-flex items-center gap-0.5"
                          >
                            <span>Verify on Govt Portal</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        </div>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500">
                      Address: {profile.address} • Linked Vehicles: <strong>{partnerVehs.length}</strong> (verified independently)
                    </p>
                    {profile.rejection_remarks && (
                      <p className="text-rose-700 font-semibold">Remarks: {profile.rejection_remarks}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleQuickApprove('profile', profile.id)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve KYC
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewModal({
                          kind: 'profile',
                          id: profile.id,
                          title: `Request Resubmission — ${profile.full_legal_name}`,
                          decision: 'Resubmission Required'
                        });
                        setRemarks('');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Resubmission
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewModal({
                          kind: 'profile',
                          id: profile.id,
                          title: `Reject KYC — ${profile.full_legal_name}`,
                          decision: 'Rejected'
                        });
                        setRemarks('');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
                    </button>
                  </div>
                </div>

                {/* Partner Documents Grid */}
                <div>
                  <p className="font-bold text-gray-700 mb-2">Uploaded Partner Documents ({documents.length})</p>
                  {documents.length === 0 ? (
                    <p className="text-gray-400 italic">No partner documents uploaded yet.</p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {documents.map((doc) => (
                        <div key={doc.id} className="rounded-2xl border border-gray-200 p-3 bg-gray-50/50 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-bold text-[#171318]">
                              {PARTNER_DOC_LABELS[doc.doc_type]?.label || doc.doc_type}
                            </span>
                            <span className={`px-2 py-0.5 rounded border text-[10px] font-bold shrink-0 ${STATUS_BADGE[doc.status]}`}>
                              {doc.status}
                            </span>
                          </div>
                          {doc.document_number && <p className="font-mono text-[11px] text-gray-600">No: {doc.document_number}</p>}
                          {doc.expiry_date && <p className="text-[11px] text-gray-600">Expiry: {doc.expiry_date}</p>}
                          {doc.status === 'Verified' && (
                            <p className="text-[10px] font-bold text-emerald-700">
                              {doc.government_verified ? 'Verified via Authorised API' : 'Verified via Admin Manual Review'}
                            </p>
                          )}
                          {doc.rejection_reason && (
                            <p className="text-[11px] text-rose-700">{doc.rejection_reason}</p>
                          )}

                          <div className="flex items-center gap-1.5 flex-wrap pt-1">
                            {doc.storage_path && (
                              <button
                                type="button"
                                onClick={() => handleOpenDoc('partner', doc.id)}
                                className="px-2 py-1 rounded-lg border border-gray-200 bg-white font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                View
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={() => handleQuickApprove('partner_doc', doc.id)}
                              className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                            >
                              Verify
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReviewModal({
                                  kind: 'partner_doc',
                                  id: doc.id,
                                  title: `Reject Document — ${doc.doc_type}`,
                                  decision: 'Rejected'
                                });
                                setRemarks('');
                              }}
                              className="px-2 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                            {['pan_card', 'driving_licence', 'gst_certificate', 'mca_cin_llpin_proof'].includes(doc.doc_type) && (
                              <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleProviderVerify('partner', doc.id)}
                                className="px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 font-bold flex items-center gap-1 cursor-pointer"
                                title="Run authorised API check (PAN / Sarathi / GST / MCA)"
                              >
                                <Sparkles className="w-3 h-3" />
                                API Check
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 2: INDEPENDENT VEHICLES */}
      {subTab === 'vehicles' && (
        <div className="space-y-4">
          {vehicles.length === 0 ? (
            <div className="bg-white rounded-3xl border border-gray-200 p-10 text-center text-xs text-gray-500">
              No vehicles registered in KYC queue yet.
            </div>
          ) : (
            vehicles.map((veh) => (
              <div key={veh.id} className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-gray-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-black font-mono text-[#171318]">
                        {formatVehicleNumberDisplay(veh.registration_number, veh.registration_number)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyNumber(
                            `rc-${veh.id}`,
                            'RC Number',
                            formatVehicleNumberDisplay(veh.registration_number, veh.registration_number)
                          )
                        }
                        className="px-2 py-0.5 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === `rc-${veh.id}` ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === `rc-${veh.id}` ? 'Copied' : 'Copy'}</span>
                      </button>
                      <a
                        href={GOVT_KYC_PORTAL_URLS.rc}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <span>Verify on Govt Portal</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      <span className={`px-2.5 py-0.5 rounded-md border font-bold ${STATUS_BADGE[veh.approval_status]}`}>
                        {veh.approval_status}
                      </span>
                      {veh.approval_status === 'Verified' && (
                        <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                          {veh.government_verified ? 'VAHAN API Verified' : 'Admin Manual Review'}
                        </span>
                      )}
                    </div>
                    <p className="text-gray-500 mt-0.5">
                      Partner User: <span className="font-mono">{veh.user_id}</span> • Category: {veh.vehicle_category} • Owner on RC: <strong>{veh.owner_name_on_rc || '—'}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleQuickApprove('vehicle', veh.id)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white font-bold cursor-pointer"
                    >
                      Approve Vehicle
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewModal({
                          kind: 'vehicle',
                          id: veh.id,
                          title: `Resubmission Required — ${veh.registration_number}`,
                          decision: 'Resubmission Required'
                        });
                        setRemarks('');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-amber-500 text-white font-bold cursor-pointer"
                    >
                      Resubmission
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewModal({
                          kind: 'vehicle',
                          id: veh.id,
                          title: `Reject Vehicle — ${veh.registration_number}`,
                          decision: 'Rejected'
                        });
                        setRemarks('');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold cursor-pointer"
                    >
                      Reject
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {veh.documents.map((doc) => (
                    <div key={doc.id} className="rounded-2xl border border-gray-200 p-3 bg-gray-50/50 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold">{VEHICLE_DOC_LABELS[doc.doc_type]?.label || doc.doc_type}</span>
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-bold ${STATUS_BADGE[doc.status]}`}>
                          {doc.status}
                        </span>
                      </div>
                      {doc.expiry_date && <p className="text-[11px] text-gray-600">Expiry: {doc.expiry_date}</p>}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {doc.storage_path && (
                          <button
                            type="button"
                            onClick={() => handleOpenDoc('vehicle', doc.id)}
                            className="px-2 py-1 rounded-lg border border-gray-200 bg-white font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            View
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleQuickApprove('vehicle_doc', doc.id)}
                          className="px-2 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReviewModal({
                              kind: 'vehicle_doc',
                              id: doc.id,
                              title: `Reject ${veh.registration_number} ${doc.doc_type.toUpperCase()}`,
                              decision: 'Rejected'
                            });
                            setRemarks('');
                          }}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                        >
                          Reject
                        </button>
                        {doc.doc_type === 'rc' && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => handleProviderVerify('vehicle', doc.id)}
                            className="px-2 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 font-bold flex items-center gap-1 cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            VAHAN Check
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: EXPIRY MONITOR */}
      {subTab === 'expiry' && (
        <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm text-xs">
          <h3 className="text-sm font-black text-[#171318] mb-3">
            Document Expiry Monitor (30d / 15d / 7d / Expired)
          </h3>
          {expiryReminders.length === 0 ? (
            <p className="text-gray-500 py-6 text-center">No documents expiring within the next 30 days.</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {expiryReminders.map((r) => (
                <div key={`${r.docId}-${r.bucket}`} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#171318]">
                      {r.vehicleRegNumber ? `${r.vehicleRegNumber} • ` : ''}{r.docType.replace(/_/g, ' ').toUpperCase()}
                    </p>
                    <p className="text-gray-500">
                      Partner ID: <span className="font-mono">{r.userId}</span> • Expiry Date: <strong>{r.expiryDate}</strong>
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg font-bold ${
                      r.daysRemaining <= 0
                        ? 'bg-rose-100 text-rose-800'
                        : r.daysRemaining <= 7
                          ? 'bg-orange-100 text-orange-800'
                          : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {r.daysRemaining <= 0 ? 'EXPIRED' : `${r.daysRemaining} days left`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: AUDIT LOG */}
      {subTab === 'audit' && (
        <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm text-xs">
          <h3 className="text-sm font-black text-[#171318] mb-3">
            Immutable Partner KYC &amp; Vehicle Verification Audit Log
          </h3>
          {auditLogs.length === 0 ? (
            <p className="text-gray-500 py-6 text-center">No audit events yet.</p>
          ) : (
            <div className="divide-y divide-gray-100 max-h-[500px] overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-[#171318]">
                      [{log.scope.toUpperCase()}] {log.action.replace(/_/g, ' ')}{' '}
                      {log.new_status ? `→ ${log.new_status}` : ''}
                    </p>
                    {log.remarks && <p className="text-gray-600 mt-0.5">{log.remarks}</p>}
                    <p className="text-[11px] text-gray-400">
                      Actor: {log.actor_id} ({log.actor_role}) • Partner: {log.user_id} • Source: {log.verification_source}
                    </p>
                  </div>
                  <span className="text-[11px] text-gray-400 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Review Remarks Modal */}
      {reviewModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmReviewModal}
            className="bg-white rounded-3xl border border-gray-200 w-full max-w-md overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-sm font-black text-[#171318]">{reviewModal.title}</h3>
              <button type="button" onClick={() => setReviewModal(null)}>
                <X className="w-4 h-4 text-gray-400" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-gray-600">
                Provide clear remarks explaining why this item is marked <strong>{reviewModal.decision}</strong> (partner will see this remark so they can upload corrected documents):
              </p>
              <textarea
                rows={4}
                required
                minLength={5}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Driving licence photo is blurry or expired — please upload a clear, valid front & back copy."
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
              />
            </div>
            <div className="px-5 py-3.5 border-t border-gray-100 flex justify-end gap-2">
              <button type="button" onClick={() => setReviewModal(null)} className="px-3.5 py-2 text-xs font-bold text-gray-600">
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || remarks.trim().length < 5}
                className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-black disabled:opacity-50"
              >
                Confirm {reviewModal.decision}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Signed Document Viewer Modal */}
      {viewerModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#171318]">
                <FileCheck2 className="w-4 h-4 text-[#E83E83]" />
                <span>{viewerModal.fileName} (Secure Signed View)</span>
              </div>
              <button type="button" onClick={() => setViewerModal(null)}>
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="p-4 flex-1 overflow-auto bg-gray-100 flex items-center justify-center">
              {viewerModal.mimeType === 'application/pdf' ? (
                <iframe title={viewerModal.fileName} src={viewerModal.url} className="w-full h-[70vh] rounded-xl bg-white" />
              ) : (
                <img src={viewerModal.url} alt={viewerModal.fileName} className="max-h-[70vh] max-w-full rounded-xl object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
