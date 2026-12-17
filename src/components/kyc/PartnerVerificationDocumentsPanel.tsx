import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Building2,
  CalendarClock,
  Camera,
  CheckCircle2,
  Eye,
  FileCheck2,
  FileText,
  FolderOpen,
  History,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Upload,
  UserCheck
} from 'lucide-react';
import {
  kycClient,
  syncKycNotificationsToStore,
  fileToDataUrl,
  PARTNER_DOC_LABELS,
  VEHICLE_DOC_LABELS,
  type KycDocStatus,
  type KycPartnerType,
  type PartnerDocType,
  type PartnerKycMeResponse,
  type VehicleDocType
} from '../../services/kycClient';
import { showToast } from '../shared/Toast';
import { BottomSheet } from '../shared/BottomSheet';
import type { User } from '../../types';
import { logisticsStore } from '../../services/store';
import {
  formatVehicleNumberDisplay,
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../../utils/vehicleNumber';

interface PartnerVerificationDocumentsPanelProps {
  currentUser: User;
  defaultPartnerType: KycPartnerType;
}

const STATUS_STYLE: Record<KycDocStatus, string> = {
  'Not Submitted': 'bg-slate-100 text-slate-600',
  Uploaded: 'bg-sky-50 text-sky-700',
  'Pending Verification': 'bg-amber-50 text-amber-800',
  'Under Review': 'bg-indigo-50 text-indigo-700',
  Verified: 'bg-emerald-50 text-emerald-700',
  Rejected: 'bg-rose-50 text-rose-700',
  Expired: 'bg-rose-100 text-rose-800',
  'Resubmission Required': 'bg-orange-50 text-orange-800'
};

function verificationSourceBadge(status: KycDocStatus, govVerified: boolean, source: string): string | null {
  if (status !== 'Verified') return null;
  if (govVerified && source === 'authorised_provider_api') return 'Authorised API Verified';
  return 'Admin Manual Review';
}

export const PartnerVerificationDocumentsPanel: React.FC<PartnerVerificationDocumentsPanelProps> = ({
  currentUser,
  defaultPartnerType
}) => {
  const [data, setData] = useState<PartnerKycMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [activeSection, setActiveSection] = useState<'profile' | 'documents' | 'vehicles' | 'history'>('profile');

  // Profile Form State
  const [partnerType, setPartnerType] = useState<KycPartnerType>(defaultPartnerType);
  const [fullLegalName, setFullLegalName] = useState(currentUser.name || '');
  const [dob, setDob] = useState('');
  const [mobileNumber, setMobileNumber] = useState(currentUser.phone || '');
  const [address, setAddress] = useState(currentUser.city || '');
  const [panNumber, setPanNumber] = useState('');
  const [dlNumber, setDlNumber] = useState('');
  const [dlClass, setDlClass] = useState('HMV / TRANS');
  const [dlValidUpto, setDlValidUpto] = useState('');
  const [bankHolder, setBankHolder] = useState(currentUser.bankDetails?.accountHolderName || currentUser.name || '');
  const [bankName, setBankName] = useState(currentUser.bankDetails?.bankName || '');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankIfsc, setBankIfsc] = useState(currentUser.bankDetails?.ifscCode || '');
  const [ownershipType, setOwnershipType] = useState('self_owned');

  // Fleet Partner Fields
  const [legalBusinessName, setLegalBusinessName] = useState(currentUser.businessName || '');
  const [tradeName, setTradeName] = useState(currentUser.businessName || '');
  const [businessType, setBusinessType] = useState('proprietorship');
  const [gstRegistered, setGstRegistered] = useState(false);
  const [gstin, setGstin] = useState(currentUser.gstin || '');
  const [cinOrLlpin, setCinOrLlpin] = useState('');
  const [businessAddress, setBusinessAddress] = useState(currentUser.city || '');
  const [authRepName, setAuthRepName] = useState(currentUser.name || '');
  const [authRepPhone, setAuthRepPhone] = useState(currentUser.phone || '');
  const [authRepDesignation, setAuthRepDesignation] = useState('Managing Partner / Director');

  // Document Upload Modal State
  const [uploadTarget, setUploadTarget] = useState<
    | { scope: 'partner'; docType: PartnerDocType; label: string }
    | { scope: 'vehicle'; vehicleId: string; regNo: string; docType: VehicleDocType; label: string }
    | null
  >(null);
  const [uploadDocNumber, setUploadDocNumber] = useState('');
  const [uploadExpiryDate, setUploadExpiryDate] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Add Vehicle Modal State
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [vehRegNo, setVehRegNo] = useState('');
  const [vehCategory, setVehCategory] = useState('truck_14ft');
  const [vehModel, setVehModel] = useState('');
  const [vehCapacity, setVehCapacity] = useState('5000');
  const [vehPermitType, setVehPermitType] = useState('all_northeast');
  const [vehOwnership, setVehOwnership] = useState('self_owned');
  const [vehOwnerOnRc, setVehOwnerOnRc] = useState(currentUser.name || '');
  const [vehFitnessApp, setVehFitnessApp] = useState(true);
  const [vehPermitApp, setVehPermitApp] = useState(true);
  const [vehPucApp, setVehPucApp] = useState(true);
  const [addingVehicle, setAddingVehicle] = useState(false);

  // Signed Preview Modal
  const [viewerModal, setViewerModal] = useState<{ url: string; fileName: string; mimeType: string } | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await kycClient.getMe();
      setData(res);
      syncKycNotificationsToStore(res.notifications);
      if (res.profile) {
        const p = res.profile;
        setPartnerType(p.partner_type);
        setFullLegalName(p.full_legal_name || '');
        setDob(p.date_of_birth || '');
        setMobileNumber(p.mobile_number || '');
        setAddress(p.address || '');
        setPanNumber(p.pan_number || '');
        setDlNumber(p.driving_licence_number || '');
        setDlClass(p.driving_licence_class || 'HMV / TRANS');
        setDlValidUpto(p.driving_licence_valid_upto || '');
        setBankHolder(p.bank_account_holder || '');
        setBankName(p.bank_name || '');
        setBankIfsc(p.bank_ifsc || '');
        setOwnershipType(p.ownership_or_authorisation_type || 'self_owned');
        setLegalBusinessName(p.legal_business_name || '');
        setTradeName(p.trade_name || '');
        setBusinessType(p.business_type || 'proprietorship');
        setGstRegistered(Boolean(p.gst_registered));
        setGstin(p.gstin || '');
        setCinOrLlpin(p.cin_or_llpin || '');
        setBusinessAddress(p.business_address || '');
        setAuthRepName(p.authorised_rep_name || '');
        setAuthRepPhone(p.authorised_rep_phone || '');
        setAuthRepDesignation(p.authorised_rep_designation || '');
      }
    } catch (err: any) {
      showToast(err?.message || 'Unable to load KYC details.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await kycClient.saveProfile({
        partner_type: partnerType,
        full_legal_name: fullLegalName.trim(),
        date_of_birth: dob || undefined,
        mobile_number: mobileNumber.trim(),
        address: address.trim(),
        pan_number: panNumber.trim().toUpperCase() || undefined,
        driving_licence_number: dlNumber.trim().toUpperCase() || undefined,
        driving_licence_class: dlClass.trim() || undefined,
        driving_licence_valid_upto: dlValidUpto || undefined,
        bank_account_holder: bankHolder.trim() || undefined,
        bank_name: bankName.trim() || undefined,
        bank_account_number: bankAccountNumber.trim() || undefined,
        bank_ifsc: bankIfsc.trim().toUpperCase() || undefined,
        ownership_or_authorisation_type: ownershipType,
        legal_business_name: legalBusinessName.trim() || undefined,
        trade_name: tradeName.trim() || undefined,
        business_type: businessType,
        gst_registered: gstRegistered,
        gstin: gstRegistered ? gstin.trim().toUpperCase() : undefined,
        cin_or_llpin: cinOrLlpin.trim().toUpperCase() || undefined,
        business_address: businessAddress.trim() || undefined,
        authorised_rep_name: authRepName.trim() || undefined,
        authorised_rep_phone: authRepPhone.trim() || undefined,
        authorised_rep_designation: authRepDesignation.trim() || undefined
      });
      setBankAccountNumber('');
      showToast('Partner KYC profile saved! Now upload required documents.', 'success');
      await loadData();
      setActiveSection('documents');
    } catch (err: any) {
      showToast(err?.message || 'Could not save KYC profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTarget || !uploadFile) return;
    if (uploadFile.size > 5 * 1024 * 1024) {
      showToast('Document must be under 5 MB.', 'error');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await fileToDataUrl(uploadFile);
      if (uploadTarget.scope === 'partner') {
        await kycClient.uploadPartnerDocument({
          doc_type: uploadTarget.docType,
          file_base64: dataUrl,
          file_name: uploadFile.name || `${uploadTarget.docType}_${Date.now()}.jpg`,
          mime_type: uploadFile.type || 'image/jpeg',
          document_number: uploadDocNumber.trim() || undefined,
          expiry_date: uploadExpiryDate || undefined
        });
      } else {
        await kycClient.uploadVehicleDocument(uploadTarget.vehicleId, {
          doc_type: uploadTarget.docType,
          file_base64: dataUrl,
          file_name: uploadFile.name || `${uploadTarget.docType}_${Date.now()}.jpg`,
          mime_type: uploadFile.type || 'image/jpeg',
          document_number: uploadDocNumber.trim() || undefined,
          expiry_date: uploadExpiryDate || undefined
        });
      }
      showToast(`${uploadTarget.label} uploaded to Google Drive for verification.`, 'success');
      setUploadTarget(null);
      setUploadFile(null);
      setUploadDocNumber('');
      setUploadExpiryDate('');
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Document upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleRegisterVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    const regCheck = validateVehicleNumber(vehRegNo, { required: true });
    if (!regCheck.valid) {
      showToast(regCheck.error || 'Enter a valid vehicle registration number (e.g., AS01DH3748).', 'error');
      return;
    }

    setAddingVehicle(true);
    try {
      const dupCheck = await logisticsStore.checkVehicleDuplicateInSupabase(regCheck.normalized);
      if (dupCheck.duplicate) {
        showToast(
          dupCheck.message || `Vehicle ${regCheck.normalized} is already registered on Zuggi.`,
          'error'
        );
        setAddingVehicle(false);
        return;
      }

      await kycClient.registerVehicle({
        registration_number: regCheck.normalized,
        vehicle_category: vehCategory,
        model_name: vehModel.trim() || undefined,
        capacity_kg: Number(vehCapacity) || 0,
        permit_type: vehPermitType,
        ownership_type: vehOwnership,
        owner_name_on_rc: vehOwnerOnRc.trim() || undefined,
        fitness_applicable: vehFitnessApp,
        permit_applicable: vehPermitApp,
        puc_applicable: vehPucApp
      });
      showToast('Vehicle registered! Upload RC, Insurance & applicable documents for independent verification.', 'success');
      setShowAddVehicle(false);
      setVehRegNo('');
      setVehModel('');
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Could not register vehicle.', 'error');
    } finally {
      setAddingVehicle(false);
    }
  };

  const handleImportLegacyVehicle = async (lv: PartnerKycMeResponse['legacyVehiclesAvailableToImport'][number]) => {
    try {
      const normalizedReg = normalizeVehicleNumber(lv.registrationNumber);
      await kycClient.registerVehicle({
        registration_number: normalizedReg,
        vehicle_category: lv.category,
        model_name: lv.modelName,
        capacity_kg: lv.capacityKg,
        permit_type: lv.permitType,
        legacy_vehicle_id: lv.id,
        owner_name_on_rc: currentUser.name
      });
      showToast(`Imported ${formatVehicleNumberDisplay(normalizedReg)} into Vehicle Verification.`, 'success');
      await loadData();
    } catch (err: any) {
      showToast(err?.message || 'Vehicle already added or invalid registration number.', 'error');
    }
  };

  const handleSecureViewDoc = async (scope: 'partner' | 'vehicle', docId: string) => {
    try {
      const res = await kycClient.getSignedViewUrl(scope, docId);
      setViewerModal({
        url: res.signedUrl,
        fileName: res.fileName || 'Document',
        mimeType: res.mimeType || 'image/jpeg'
      });
    } catch (err: any) {
      showToast(err?.message || 'Unable to generate secure viewing link.', 'error');
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-[#F4F6F9] rounded-2xl p-3 sm:p-4 space-y-4">
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-4 animate-pulse">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-2 flex-1">
              <div className="h-5 w-48 bg-slate-200 rounded-lg" />
              <div className="h-3.5 w-72 max-w-full bg-slate-100 rounded-lg" />
            </div>
            <div className="h-12 w-32 bg-slate-100 rounded-2xl" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="rounded-xl bg-slate-50 p-3.5 space-y-2">
                <div className="h-3 w-20 bg-slate-200 rounded" />
                <div className="h-5 w-24 bg-slate-200 rounded-full" />
              </div>
            ))}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 space-y-3 animate-pulse">
          <div className="h-4 w-44 bg-slate-200 rounded" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-xl bg-slate-50" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const profile = data?.profile || null;
  const documents = data?.documents || [];
  const vehicles = data?.vehicles || [];
  const eligibility = data?.eligibility;
  const expiryReminders = data?.expiryReminders || [];
  const missingPartnerDocs = data?.missingPartnerDocs || [];
  const requiredPartnerDocs = data?.requiredPartnerDocs || [];
  const rejectedPartnerDocs = documents.filter((d) => d.status === 'Rejected' || d.status === 'Resubmission Required');
  const history = data?.history || [];

  const verifiedVehCount = vehicles.filter((v) => v.approval_status === 'Verified').length;
  const isSelfieTarget = uploadTarget?.scope === 'partner' && uploadTarget.docType === 'profile_photo';

  const inputClass =
    'w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-[#0F172A] focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition';
  const labelClass = 'block text-xs font-bold text-[#0F172A] mb-1.5';

  return (
    <div className="bg-[#F4F6F9] rounded-2xl p-3 sm:p-4 space-y-4 sm:space-y-5 min-w-0">
      {/* Header Summary Card */}
      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-[#0F172A] tracking-tight flex items-center gap-2">
              <span className="w-9 h-9 rounded-xl bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </span>
              <span className="truncate">Verification &amp; Documents</span>
            </h2>
            <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
              Manage Partner KYC &amp; independent Vehicle Document Verification under your Zuggi account.
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="h-12 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-xs font-bold text-[#0F172A] flex items-center justify-center gap-1.5 self-start sm:self-auto cursor-pointer transition-all shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#F97316]' : ''}`} />
            <span>Refresh Status</span>
          </button>
        </div>

        {/* 4 Status Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-xl p-3.5 bg-slate-50">
            <p className="text-[11px] font-semibold text-[#64748B]">Overall KYC Status</p>
            <div className="mt-2 flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  STATUS_STYLE[profile?.overall_status || 'Not Submitted']
                }`}
              >
                {profile?.overall_status || 'Not Submitted'}
              </span>
              {profile && verificationSourceBadge(profile.overall_status, profile.government_verified, profile.verification_source) && (
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                  {verificationSourceBadge(profile.overall_status, profile.government_verified, profile.verification_source)}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl p-3.5 bg-slate-50">
            <p className="text-[11px] font-semibold text-[#64748B]">Personal KYC</p>
            <div className="mt-2">
              <span
                className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  STATUS_STYLE[profile?.personal_kyc_status || 'Not Submitted']
                }`}
              >
                {profile?.personal_kyc_status || 'Not Submitted'}
              </span>
            </div>
          </div>

          <div className="rounded-xl p-3.5 bg-slate-50">
            <p className="text-[11px] font-semibold text-[#64748B]">
              {partnerType === 'fleet_partner' ? 'Business KYC' : 'Missing Docs'}
            </p>
            {partnerType === 'fleet_partner' ? (
              <div className="mt-2">
                <span
                  className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold ${
                    STATUS_STYLE[profile?.business_kyc_status || 'Not Submitted']
                  }`}
                >
                  {profile?.business_kyc_status || 'Not Submitted'}
                </span>
              </div>
            ) : (
              <p className="text-xl font-extrabold text-[#0F172A] tabular-nums tracking-tight mt-1">
                {missingPartnerDocs.length}
              </p>
            )}
          </div>

          <div className="rounded-xl p-3.5 bg-slate-50">
            <p className="text-[11px] font-semibold text-[#64748B]">Verified Vehicles</p>
            <p className="text-xl font-extrabold text-[#0F172A] tabular-nums tracking-tight mt-1">
              {verifiedVehCount} / {vehicles.length}
            </p>
            <p className="text-[10px] text-[#64748B] mt-0.5">Verified independently</p>
          </div>
        </div>

        {/* Expiry Alerts Banner */}
        {expiryReminders.length > 0 && (
          <div className="rounded-xl bg-amber-50 p-3.5 space-y-1.5 text-xs text-amber-900">
            <p className="font-bold flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Document Expiry Reminders ({expiryReminders.length})</span>
            </p>
            <ul className="space-y-1 pl-5 list-disc">
              {expiryReminders.slice(0, 5).map((r) => (
                <li key={`${r.docId}-${r.bucket}`} className="tabular-nums">
                  <strong>{r.vehicleRegNumber ? `${r.vehicleRegNumber} • ` : ''}{r.docType.replace(/_/g, ' ').toUpperCase()}</strong>:{' '}
                  {r.daysRemaining <= 0
                    ? `EXPIRED on ${r.expiryDate} — renew & resubmit to restore new load eligibility.`
                    : `Expires in ${r.daysRemaining} day(s) (${r.expiryDate}).`}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Rejected / Resubmission Remarks Banner */}
        {(profile?.rejection_remarks || rejectedPartnerDocs.length > 0) && (
          <div className="rounded-xl bg-rose-50 p-3.5 space-y-1 text-xs text-rose-900">
            <p className="font-bold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Action Required — Review Remarks</span>
            </p>
            {profile?.rejection_remarks && <p>Profile remark: {profile.rejection_remarks}</p>}
            {rejectedPartnerDocs.map((d) => (
              <p key={d.id}>
                <strong>{PARTNER_DOC_LABELS[d.doc_type]?.label || d.doc_type}:</strong>{' '}
                {d.rejection_reason || 'Please upload a clear, valid document.'}
              </p>
            ))}
          </div>
        )}

        {/* KYC Load-Acceptance Eligibility Notice */}
        {eligibility && !eligibility.partnerEligibleForNewLoads && (
          <div className="rounded-xl bg-sky-50 p-3.5 text-xs text-sky-900 space-y-1">
            <p className="font-bold">KYC Load-Acceptance Eligibility (Separate from Commission Status)</p>
            <ul className="list-disc pl-5 space-y-0.5">
              {eligibility.blockingReasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
            <p className="text-[11px] text-sky-700 pt-1">
              Your existing active bookings, POD uploads, commission payments, document resubmission, and support remain fully accessible.
            </p>
          </div>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 text-xs font-bold">
        {[
          { id: 'profile' as const, label: 'KYC Profile', count: '', icon: UserCheck },
          {
            id: 'documents' as const,
            label: 'Documents',
            count: `${documents.length}/${requiredPartnerDocs.length || 4}`,
            icon: FileText
          },
          { id: 'vehicles' as const, label: 'Vehicles', count: `${vehicles.length}`, icon: Truck },
          { id: 'history' as const, label: 'History', count: `${history.length}`, icon: History }
        ].map((tab) => {
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`h-12 px-3.5 rounded-2xl flex items-center justify-center sm:justify-start gap-2 transition-all active:scale-[0.98] cursor-pointer ${
                active
                  ? 'bg-[#F97316] text-white shadow-sm shadow-orange-500/20'
                  : 'bg-white text-[#0F172A] border border-slate-100 hover:bg-slate-50 shadow-sm'
              }`}
            >
              <tab.icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{tab.label}</span>
              {tab.count && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-[#64748B]'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* SECTION 1: PROFILE FORM */}
      {activeSection === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-5 text-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="text-base font-extrabold text-[#0F172A] tracking-tight">
                Partner Identity &amp; Compliance Profile
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5">
                Existing Zuggi account linked automatically — no duplicate registration required.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[#64748B]">Partner Category:</span>
              <select
                value={partnerType}
                onChange={(e) => setPartnerType(e.target.value as KycPartnerType)}
                className="h-12 px-3.5 rounded-xl bg-slate-50 border border-slate-200 font-bold text-xs text-[#0F172A] focus:bg-white focus:border-[#F97316] outline-none"
              >
                <option value="individual_driver">Individual Driver</option>
                <option value="vehicle_owner">Vehicle Owner</option>
                <option value="fleet_partner">Fleet Partner / Transporter</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Full Legal Name *</label>
              <input
                type="text"
                required
                value={fullLegalName}
                onChange={(e) => setFullLegalName(e.target.value)}
                className={inputClass}
              />
            </div>
            {partnerType === 'individual_driver' && (
              <div>
                <label className={labelClass}>Date of Birth *</label>
                <input
                  type="date"
                  required
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className={`${inputClass} tabular-nums`}
                />
              </div>
            )}
            <div>
              <label className={labelClass}>Mobile Number *</label>
              <input
                type="tel"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>PAN Number *</label>
              <input
                type="text"
                maxLength={10}
                required
                placeholder="ABCDE1234F"
                value={panNumber}
                onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                className={`${inputClass} font-mono uppercase tabular-nums`}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Residential / Registered Address *</label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          {partnerType === 'individual_driver' && (
            <div className="p-4 rounded-xl bg-slate-50 space-y-3.5">
              <h4 className="text-sm font-extrabold text-[#0F172A] tracking-tight">
                Driving Licence Details (Required for Individual Driver)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className={labelClass}>Driving Licence Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="AS0120200012345"
                    value={dlNumber}
                    onChange={(e) => setDlNumber(e.target.value.toUpperCase())}
                    className={`${inputClass} bg-white font-mono uppercase tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Applicable Licence Class *</label>
                  <input
                    type="text"
                    required
                    placeholder="LMV-TR / TRANS / HMV"
                    value={dlClass}
                    onChange={(e) => setDlClass(e.target.value)}
                    className={`${inputClass} bg-white`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Licence Valid Upto *</label>
                  <input
                    type="date"
                    required
                    value={dlValidUpto}
                    onChange={(e) => setDlValidUpto(e.target.value)}
                    className={`${inputClass} bg-white tabular-nums`}
                  />
                </div>
              </div>
            </div>
          )}

          {partnerType === 'vehicle_owner' && (
            <div className="p-4 rounded-xl bg-slate-50 space-y-3">
              <h4 className="text-sm font-extrabold text-[#0F172A] tracking-tight">
                Vehicle Ownership / Operator Authorisation
              </h4>
              <div className="max-w-sm">
                <label className={labelClass}>Ownership Type</label>
                <select
                  value={ownershipType}
                  onChange={(e) => setOwnershipType(e.target.value)}
                  className={`${inputClass} bg-white`}
                >
                  <option value="self_owned">Self-Owned Commercial Vehicle(s)</option>
                  <option value="leased">Leased Commercial Vehicle(s)</option>
                  <option value="authorised_operator">Authorised Fleet Operator</option>
                </select>
              </div>
            </div>
          )}

          {partnerType === 'fleet_partner' && (
            <div className="p-4 rounded-xl bg-slate-50 space-y-3.5">
              <h4 className="text-sm font-extrabold text-[#0F172A] tracking-tight flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#F97316]" />
                <span>Business &amp; Authorised Representative Details</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className={labelClass}>Legal Business Name *</label>
                  <input
                    type="text"
                    required
                    value={legalBusinessName}
                    onChange={(e) => setLegalBusinessName(e.target.value)}
                    className={`${inputClass} bg-white`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Trade Name</label>
                  <input
                    type="text"
                    value={tradeName}
                    onChange={(e) => setTradeName(e.target.value)}
                    className={`${inputClass} bg-white`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Business Type *</label>
                  <select
                    value={businessType}
                    onChange={(e) => setBusinessType(e.target.value)}
                    className={`${inputClass} bg-white`}
                  >
                    <option value="proprietorship">Sole Proprietorship</option>
                    <option value="partnership">Partnership Firm</option>
                    <option value="llp">LLP</option>
                    <option value="private_limited">Private Limited Company</option>
                    <option value="public_limited">Public Limited Company</option>
                    <option value="huf">HUF / Other</option>
                  </select>
                </div>

                <div className="sm:col-span-3 flex items-center gap-2.5 pt-1">
                  <input
                    id="kyc-gst-reg"
                    type="checkbox"
                    checked={gstRegistered}
                    onChange={(e) => setGstRegistered(e.target.checked)}
                    className="h-5 w-5 rounded accent-[#F97316] cursor-pointer"
                  />
                  <label htmlFor="kyc-gst-reg" className="font-semibold text-[#0F172A] cursor-pointer">
                    My business is GST registered (Leave unchecked if legally exempt — GST is NOT compulsory)
                  </label>
                </div>

                {gstRegistered && (
                  <div>
                    <label className={labelClass}>GSTIN (15 characters)</label>
                    <input
                      type="text"
                      maxLength={15}
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      placeholder="18ABCDE1234F1Z5"
                      className={`${inputClass} bg-white font-mono uppercase tabular-nums`}
                    />
                  </div>
                )}

                {(businessType === 'private_limited' || businessType === 'public_limited' || businessType === 'llp') && (
                  <div>
                    <label className={labelClass}>CIN / LLPIN</label>
                    <input
                      type="text"
                      value={cinOrLlpin}
                      onChange={(e) => setCinOrLlpin(e.target.value.toUpperCase())}
                      className={`${inputClass} bg-white font-mono uppercase tabular-nums`}
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className={labelClass}>Business Office Address *</label>
                  <input
                    type="text"
                    required
                    value={businessAddress}
                    onChange={(e) => setBusinessAddress(e.target.value)}
                    className={`${inputClass} bg-white`}
                  />
                </div>

                <div>
                  <label className={labelClass}>Authorised Representative Name</label>
                  <input
                    type="text"
                    value={authRepName}
                    onChange={(e) => setAuthRepName(e.target.value)}
                    className={`${inputClass} bg-white`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Representative Phone</label>
                  <input
                    type="tel"
                    value={authRepPhone}
                    onChange={(e) => setAuthRepPhone(e.target.value)}
                    className={`${inputClass} bg-white font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Designation</label>
                  <input
                    type="text"
                    value={authRepDesignation}
                    onChange={(e) => setAuthRepDesignation(e.target.value)}
                    className={`${inputClass} bg-white`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Bank Account Details */}
          <div className="p-4 rounded-xl bg-slate-50 space-y-3.5">
            <h4 className="text-sm font-extrabold text-[#0F172A] tracking-tight">
              Bank Account Details (Stored Securely Masked)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div>
                <label className={labelClass}>Account Holder Name</label>
                <input
                  type="text"
                  value={bankHolder}
                  onChange={(e) => setBankHolder(e.target.value)}
                  className={`${inputClass} bg-white`}
                />
              </div>
              <div>
                <label className={labelClass}>Bank Name</label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className={`${inputClass} bg-white`}
                />
              </div>
              <div>
                <label className={labelClass}>
                  Account No {profile?.bank_account_last4 ? `(••••${profile.bank_account_last4})` : ''}
                </label>
                <input
                  type="text"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  placeholder={profile?.bank_account_last4 ? `••••${profile.bank_account_last4}` : 'Enter account number'}
                  className={`${inputClass} bg-white font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>IFSC Code</label>
                <input
                  type="text"
                  maxLength={11}
                  value={bankIfsc}
                  onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                  placeholder="SBIN0001234"
                  className={`${inputClass} bg-white font-mono uppercase tabular-nums`}
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingProfile}
              className="w-full sm:w-auto h-12 px-6 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:opacity-50 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-orange-500/20 transition-all"
            >
              {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Save KYC Profile &amp; Continue</span>
            </button>
          </div>
        </form>
      )}

      {/* SECTION 2: PARTNER DOCUMENTS */}
      {activeSection === 'documents' && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4">
          <div>
            <h3 className="text-base font-extrabold text-[#0F172A] tracking-tight">
              Required &amp; Uploaded Partner Documents
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Snap a live photo with your camera or upload a file (JPEG, PNG, WebP, or PDF up to 5 MB).
            </p>
          </div>

          {!profile ? (
            <div className="p-5 rounded-xl bg-amber-50 text-xs text-amber-900">
              Please save your <strong>KYC Profile Details</strong> in the Profile tab before uploading documents.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {(requiredPartnerDocs.length > 0 ? requiredPartnerDocs : (['pan_card', 'bank_account_proof'] as PartnerDocType[])).map(
                (docType) => {
                  const uploaded = documents.find((d) => d.doc_type === docType);
                  const meta = PARTNER_DOC_LABELS[docType];
                  const status: KycDocStatus = uploaded?.status || 'Not Submitted';
                  const srcBadge = uploaded
                    ? verificationSourceBadge(uploaded.status, uploaded.government_verified, uploaded.verification_source)
                    : null;

                  return (
                    <div
                      key={docType}
                      className="rounded-xl p-4 flex flex-col justify-between gap-3.5 bg-slate-50"
                    >
                      <div className="space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-9 h-9 rounded-xl bg-white text-[#F97316] flex items-center justify-center shrink-0 shadow-[0_1px_4px_rgba(15,23,42,0.06)]">
                              <FileText className="w-4 h-4" />
                            </span>
                            <p className="font-bold text-[#0F172A] leading-snug">{meta?.label || docType}</p>
                          </div>
                          <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${STATUS_STYLE[status]}`}>
                            {status}
                          </span>
                        </div>
                        {srcBadge && (
                          <p className="text-[11px] font-semibold text-emerald-700 pl-11">{srcBadge}</p>
                        )}
                        {uploaded?.document_number && (
                          <p className="text-[11px] text-[#64748B] font-mono tabular-nums pl-11">
                            No: {uploaded.document_number}
                          </p>
                        )}
                        {uploaded?.expiry_date && (
                          <p className="text-[11px] text-[#64748B] tabular-nums pl-11">
                            Expiry: {uploaded.expiry_date}
                          </p>
                        )}
                        {uploaded?.rejection_reason && (
                          <p className="text-[11px] text-rose-700 font-semibold pl-11">
                            Remark: {uploaded.rejection_reason}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {uploaded?.storage_path && (
                          <button
                            type="button"
                            onClick={() => handleSecureViewDoc('partner', uploaded.id)}
                            className="h-12 px-4 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 active:scale-[0.98] text-[#0F172A] text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-all"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setUploadTarget({ scope: 'partner', docType, label: meta?.label || docType });
                            setUploadDocNumber(uploaded?.document_number || '');
                            setUploadExpiryDate(uploaded?.expiry_date || '');
                            setUploadFile(null);
                          }}
                          className="h-12 flex-1 px-4 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          <span>{uploaded ? 'Re-upload / Snap' : 'Snap or Upload'}</span>
                        </button>
                      </div>
                    </div>
                  );
                }
              )}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: MULTI-VEHICLE INDEPENDENT VERIFICATION */}
      {activeSection === 'vehicles' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-[#0F172A] tracking-tight">
                Registered Vehicles &amp; Independent Verification
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                Every commercial vehicle requires independent RC, Insurance, Fitness, Permit &amp; PUC verification.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddVehicle(true)}
              className="h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-1.5 self-start sm:self-auto cursor-pointer transition-all shrink-0 shadow-sm shadow-orange-500/20"
            >
              <Plus className="w-4 h-4" />
              <span>Add Vehicle</span>
            </button>
          </div>

          {data?.legacyVehiclesAvailableToImport &&
            data.legacyVehiclesAvailableToImport.some(
              (lv) => !vehicles.some((v) => v.registration_number === lv.registrationNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase())
            ) && (
              <div className="bg-sky-50 rounded-2xl p-4 space-y-2.5 text-xs">
                <p className="font-bold text-sky-900">Existing Vehicles Ready to Link for KYC:</p>
                <div className="flex flex-wrap gap-2">
                  {data.legacyVehiclesAvailableToImport
                    .filter(
                      (lv) =>
                        lv.registrationNumber &&
                        !vehicles.some((v) => v.registration_number === lv.registrationNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase())
                    )
                    .map((lv) => (
                      <button
                        key={lv.id}
                        type="button"
                        onClick={() => handleImportLegacyVehicle(lv)}
                        className="h-12 px-4 rounded-2xl bg-white border border-sky-200/70 text-sky-800 font-bold hover:bg-sky-100 active:scale-[0.98] cursor-pointer tabular-nums transition-all"
                      >
                        + Link {formatVehicleNumberDisplay(lv.registrationNumber, lv.registrationNumber)} ({lv.modelName || lv.category})
                      </button>
                    ))}
                </div>
              </div>
            )}

          {vehicles.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-8 text-center text-xs text-[#64748B]">
              No vehicles registered for KYC verification yet. Tap &quot;Add Vehicle&quot; to register one or multiple commercial vehicles.
            </div>
          ) : (
            vehicles.map((veh) => {
              const reqVehDocs = veh.requiredDocuments || (['rc', 'insurance', 'fitness', 'permit', 'puc'] as VehicleDocType[]);
              const vehSrcBadge = verificationSourceBadge(
                veh.approval_status,
                veh.government_verified,
                veh.verification_source
              );
              return (
                <div
                  key={veh.id}
                  className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-extrabold font-mono tabular-nums text-[#0F172A]">
                          {formatVehicleNumberDisplay(veh.registration_number, veh.registration_number)}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            STATUS_STYLE[veh.approval_status]
                          }`}
                        >
                          {veh.approval_status}
                        </span>
                        {vehSrcBadge && (
                          <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded-full">
                            {vehSrcBadge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#64748B] mt-1 tabular-nums">
                        {veh.model_name || veh.vehicle_category} • {veh.capacity_kg} kg • Permit: {veh.permit_type} • Ownership: {veh.ownership_type.replace(/_/g, ' ')}
                      </p>
                      {veh.rejection_remarks && (
                        <p className="text-xs text-rose-700 font-semibold mt-1">
                          Admin Remark: {veh.rejection_remarks}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {reqVehDocs.map((dt) => {
                      const doc = veh.documents.find((d) => d.doc_type === dt);
                      const status: KycDocStatus = doc?.status || 'Not Submitted';
                      const meta = VEHICLE_DOC_LABELS[dt];
                      const dBadge = doc
                        ? verificationSourceBadge(doc.status, doc.government_verified, doc.verification_source)
                        : null;
                      return (
                        <div
                          key={dt}
                          className="rounded-xl p-3.5 bg-slate-50 flex flex-col justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="font-bold text-[#0F172A]">{meta?.label || dt.toUpperCase()}</span>
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${STATUS_STYLE[status]}`}>
                                {status}
                              </span>
                            </div>
                            {dBadge && <p className="text-[10px] font-semibold text-emerald-700">{dBadge}</p>}
                            {doc?.expiry_date && (
                              <p className="text-[11px] text-[#64748B] tabular-nums">Valid upto: {doc.expiry_date}</p>
                            )}
                            {doc?.rejection_reason && (
                              <p className="text-[11px] text-rose-700 font-semibold">{doc.rejection_reason}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {doc?.storage_path && (
                              <button
                                type="button"
                                onClick={() => handleSecureViewDoc('vehicle', doc.id)}
                                className="h-12 px-3.5 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 active:scale-[0.98] text-[#0F172A] text-xs font-bold flex items-center gap-1 cursor-pointer transition-all"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setUploadTarget({
                                  scope: 'vehicle',
                                  vehicleId: veh.id,
                                  regNo: veh.registration_number,
                                  docType: dt,
                                  label: `${veh.registration_number} — ${meta?.label || dt}`
                                });
                                setUploadDocNumber(doc?.document_number || (dt === 'rc' ? veh.registration_number : ''));
                                setUploadExpiryDate(doc?.expiry_date || '');
                                setUploadFile(null);
                              }}
                              className="h-12 flex-1 px-4 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all"
                            >
                              <Camera className="w-3.5 h-3.5" />
                              <span>{doc ? 'Re-upload' : 'Snap / Upload'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SECTION 4: VERIFICATION HISTORY */}
      {activeSection === 'history' && (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5">
          <h3 className="text-base font-extrabold text-[#0F172A] tracking-tight mb-3">
            Verification Audit History
          </h3>
          {history.length === 0 ? (
            <p className="text-xs text-[#64748B] py-8 text-center">No verification events recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.map((h) => (
                <div key={h.id} className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-[#0F172A]">
                      {h.action.replace(/_/g, ' ')} {h.new_status ? `→ ${h.new_status}` : ''}
                    </p>
                    {h.remarks && <p className="text-[#64748B] mt-0.5">{h.remarks}</p>}
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      By {h.actor_role} • Source: {h.verification_source.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#64748B] whitespace-nowrap tabular-nums">
                    {new Date(h.created_at).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Upload Document BottomSheet (with Live Camera + Gallery/PDF Picker) */}
      <BottomSheet
        isOpen={Boolean(uploadTarget)}
        onClose={() => setUploadTarget(null)}
        asForm
        onSubmit={handleUploadSubmit}
        icon={<Camera className="w-5 h-5" />}
        title={uploadTarget ? `Upload ${uploadTarget.label}` : 'Upload Document'}
        subtitle="Snap a live camera photo or choose a clear image/PDF (max 5 MB)."
        preventBackdropClose={uploading}
        footer={
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setUploadTarget(null)}
              disabled={uploading}
              className="h-12 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-xs font-bold text-[#0F172A] cursor-pointer transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading || !uploadFile}
              className="flex-1 h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md shadow-orange-500/20"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{uploading ? 'Uploading to Drive...' : 'Upload to Google Drive'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div>
            <label className={labelClass}>Document / Policy / Registration Number</label>
            <input
              type="text"
              value={uploadDocNumber}
              onChange={(e) => setUploadDocNumber(e.target.value)}
              placeholder="Enter document number"
              className={`${inputClass} font-mono uppercase tabular-nums`}
            />
          </div>
          <div>
            <label className={labelClass}>
              Expiry Date <span className="font-normal text-[#64748B]">(Required for DL, RC, Insurance, Fitness, Permit, PUC)</span>
            </label>
            <input
              type="date"
              value={uploadExpiryDate}
              onChange={(e) => setUploadExpiryDate(e.target.value)}
              className={`${inputClass} tabular-nums`}
            />
          </div>
          <div>
            <label className={labelClass}>Capture Live Photo or Choose File *</label>

            {/* Hidden direct camera input */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture={isSelfieTarget ? 'user' : 'environment'}
              onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
              className="hidden"
            />

            {/* Hidden gallery/PDF file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
              className="hidden"
            />

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="h-12 px-3 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-all shadow-sm shadow-orange-500/20"
              >
                <Camera className="w-4 h-4 shrink-0" />
                <span>Take Live Photo</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-12 px-3 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-all"
              >
                <FolderOpen className="w-4 h-4 shrink-0" />
                <span>Gallery / PDF</span>
              </button>
            </div>

            {uploadFile && (
              <div className="mt-3 text-xs font-semibold text-emerald-700 bg-emerald-50 rounded-xl px-3.5 py-2.5 flex items-center gap-2 tabular-nums">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Selected: {uploadFile.name} ({(uploadFile.size / 1024).toFixed(0)} KB)
                </span>
              </div>
            )}
          </div>
        </div>
      </BottomSheet>

      {/* Add Vehicle BottomSheet */}
      <BottomSheet
        isOpen={showAddVehicle}
        onClose={() => setShowAddVehicle(false)}
        asForm
        onSubmit={handleRegisterVehicle}
        maxWidthClass="sm:max-w-xl"
        icon={<Truck className="w-5 h-5" />}
        title="Register Vehicle for KYC"
        subtitle="Each commercial vehicle is verified independently with RC, Insurance, Fitness & Permit."
        preventBackdropClose={addingVehicle}
        footer={
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowAddVehicle(false)}
              disabled={addingVehicle}
              className="h-12 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-xs font-bold text-[#0F172A] cursor-pointer transition-all"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={addingVehicle}
              className="flex-1 h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md shadow-orange-500/20"
            >
              {addingVehicle && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{addingVehicle ? 'Registering...' : 'Register Vehicle'}</span>
            </button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className={labelClass}>Registration Number *</label>
              <input
                type="text"
                required
                placeholder="AS01DH3748"
                maxLength={12}
                value={vehRegNo}
                onChange={(e) => setVehRegNo(normalizeVehicleNumber(e.target.value))}
                className={`w-full h-12 px-4 rounded-xl bg-slate-50 border font-mono uppercase tabular-nums text-sm text-[#0F172A] focus:bg-white focus:ring-4 outline-none transition ${
                  vehRegNo && !validateVehicleNumber(vehRegNo).valid
                    ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/10'
                    : 'border-slate-200 focus:border-[#F97316] focus:ring-orange-500/10'
                }`}
              />
              {vehRegNo && !validateVehicleNumber(vehRegNo).valid && (
                <p className="mt-1 text-[11px] font-medium text-rose-600">
                  {validateVehicleNumber(vehRegNo).error}
                </p>
              )}
            </div>
            <div>
              <label className={labelClass}>Vehicle Category</label>
              <select
                value={vehCategory}
                onChange={(e) => setVehCategory(e.target.value)}
                className={inputClass}
              >
                <option value="tata_ace">Mini Truck / Tata Ace</option>
                <option value="pickup_8ft">Pickup 8ft / Bolero</option>
                <option value="truck_14ft">14ft Eicher / LCV</option>
                <option value="truck_17ft">17ft Commercial Truck</option>
                <option value="truck_20ft">20ft / 22ft Closed Container</option>
                <option value="trailer_32ft">32ft Multi-Axle / Trailer</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Model Name</label>
              <input
                type="text"
                placeholder="Tata 407 / Eicher Pro 2049"
                value={vehModel}
                onChange={(e) => setVehModel(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Capacity (kg)</label>
              <input
                type="number"
                value={vehCapacity}
                onChange={(e) => setVehCapacity(e.target.value)}
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Owner Name on RC</label>
              <input
                type="text"
                value={vehOwnerOnRc}
                onChange={(e) => setVehOwnerOnRc(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Ownership Type</label>
              <select
                value={vehOwnership}
                onChange={(e) => setVehOwnership(e.target.value)}
                className={inputClass}
              >
                <option value="self_owned">Self Owned</option>
                <option value="leased">Leased</option>
                <option value="attached_partner">Attached Partner Vehicle</option>
              </select>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 flex flex-wrap gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={vehFitnessApp}
                onChange={(e) => setVehFitnessApp(e.target.checked)}
                className="w-4 h-4 rounded accent-[#F97316]"
              />
              <span className="font-semibold text-[#0F172A]">Fitness Certificate</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={vehPermitApp}
                onChange={(e) => setVehPermitApp(e.target.checked)}
                className="w-4 h-4 rounded accent-[#F97316]"
              />
              <span className="font-semibold text-[#0F172A]">Goods Permit</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={vehPucApp}
                onChange={(e) => setVehPucApp(e.target.checked)}
                className="w-4 h-4 rounded accent-[#F97316]"
              />
              <span className="font-semibold text-[#0F172A]">PUC Certificate</span>
            </label>
          </div>
        </div>
      </BottomSheet>

      {/* Secure Signed-URL Document Viewer BottomSheet */}
      <BottomSheet
        isOpen={Boolean(viewerModal)}
        onClose={() => setViewerModal(null)}
        maxWidthClass="sm:max-w-3xl"
        icon={<FileCheck2 className="w-5 h-5" />}
        title={viewerModal?.fileName || 'Document Viewer'}
        subtitle="Google Drive Encrypted Verification Copy"
        noBodyPadding
      >
        {viewerModal && (
          <div className="p-4 bg-slate-50 flex items-center justify-center min-h-[50vh]">
            {viewerModal.mimeType === 'application/pdf' ? (
              <iframe
                title={viewerModal.fileName}
                src={viewerModal.url}
                className="w-full h-[68dvh] rounded-xl bg-white"
              />
            ) : (
              <img
                src={viewerModal.url}
                alt={viewerModal.fileName}
                referrerPolicy="no-referrer"
                className="max-h-[68dvh] max-w-full rounded-xl object-contain"
              />
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
};
