import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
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
  UserCheck,
  X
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
  'Not Submitted': 'bg-slate-100 text-slate-600 border-slate-200',
  Uploaded: 'bg-sky-50 text-sky-700 border-sky-200',
  'Pending Verification': 'bg-amber-50 text-amber-800 border-amber-200',
  'Under Review': 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Verified: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Rejected: 'bg-rose-50 text-rose-700 border-rose-200',
  Expired: 'bg-rose-100 text-rose-800 border-rose-300',
  'Resubmission Required': 'bg-orange-50 text-orange-800 border-orange-200'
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
      <div className="bg-white rounded-3xl border border-gray-200 p-10 flex flex-col items-center justify-center gap-2 text-gray-500">
        <Loader2 className="w-6 h-6 animate-spin text-[#E83E83]" />
        <p className="text-xs font-semibold">Loading Verification &amp; Documents...</p>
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

  return (
    <div className="space-y-5">
      {/* Header Summary Card */}
      <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-[#171318] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#E83E83]" />
              Verification &amp; Documents
            </h2>
            <p className="text-xs text-[#77717A] mt-0.5">
              Complete Partner KYC &amp; independent Vehicle Document Verification under your existing Zuggi account.
            </p>
          </div>
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold text-[#171318] hover:bg-gray-50 flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Status
          </button>
        </div>

        {/* 4 Status Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="rounded-2xl border border-gray-200 p-3.5 bg-gray-50/70">
            <p className="text-[11px] font-semibold text-gray-500">Overall KYC Status</p>
            <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
              <span
                className={`px-2.5 py-0.5 rounded-lg border font-bold ${
                  STATUS_STYLE[profile?.overall_status || 'Not Submitted']
                }`}
              >
                {profile?.overall_status || 'Not Submitted'}
              </span>
              {profile && verificationSourceBadge(profile.overall_status, profile.government_verified, profile.verification_source) && (
                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                  {verificationSourceBadge(profile.overall_status, profile.government_verified, profile.verification_source)}
                </span>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 p-3.5 bg-gray-50/70">
            <p className="text-[11px] font-semibold text-gray-500">Personal KYC Status</p>
            <p className="mt-1.5">
              <span
                className={`px-2.5 py-0.5 rounded-lg border font-bold ${
                  STATUS_STYLE[profile?.personal_kyc_status || 'Not Submitted']
                }`}
              >
                {profile?.personal_kyc_status || 'Not Submitted'}
              </span>
            </p>
          </div>

          <div className="rounded-2xl border border-gray-200 p-3.5 bg-gray-50/70">
            <p className="text-[11px] font-semibold text-gray-500">
              {partnerType === 'fleet_partner' ? 'Business Verification' : 'Missing Documents'}
            </p>
            {partnerType === 'fleet_partner' ? (
              <p className="mt-1.5">
                <span
                  className={`px-2.5 py-0.5 rounded-lg border font-bold ${
                    STATUS_STYLE[profile?.business_kyc_status || 'Not Submitted']
                  }`}
                >
                  {profile?.business_kyc_status || 'Not Submitted'}
                </span>
              </p>
            ) : (
              <p className="text-lg font-black text-[#171318] mt-1">{missingPartnerDocs.length}</p>
            )}
          </div>

          <div className="rounded-2xl border border-gray-200 p-3.5 bg-gray-50/70">
            <p className="text-[11px] font-semibold text-gray-500">Verified Vehicles</p>
            <p className="text-lg font-black text-[#171318] mt-1">
              {verifiedVehCount} / {vehicles.length}
            </p>
            <p className="text-[10px] text-gray-500">Each vehicle verified independently</p>
          </div>
        </div>

        {/* Expiry Alerts Banner */}
        {expiryReminders.length > 0 && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 space-y-1.5 text-xs text-amber-950">
            <p className="font-bold flex items-center gap-1.5">
              <CalendarClock className="w-4 h-4 text-amber-700" />
              Document Expiry Reminders ({expiryReminders.length})
            </p>
            <ul className="space-y-1 pl-5 list-disc">
              {expiryReminders.slice(0, 5).map((r) => (
                <li key={`${r.docId}-${r.bucket}`}>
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
          <div className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5 space-y-1 text-xs text-rose-900">
            <p className="font-bold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              Action Required — Review Remarks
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
          <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 text-xs text-indigo-950 space-y-1">
            <p className="font-bold">KYC Load-Acceptance Eligibility (Separate from Commission Status)</p>
            <ul className="list-disc pl-5 space-y-0.5">
              {eligibility.blockingReasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
            <p className="text-[11px] text-indigo-800 pt-1">
              Your existing active bookings, POD uploads, commission payments, document resubmission, and support remain fully accessible.
            </p>
          </div>
        )}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2 text-xs font-bold">
        {[
          { id: 'profile' as const, label: '1. KYC Profile Details', icon: UserCheck },
          {
            id: 'documents' as const,
            label: `2. Partner Documents (${documents.length}/${requiredPartnerDocs.length || 4})`,
            icon: FileText
          },
          { id: 'vehicles' as const, label: `3. Multi-Vehicle Verification (${vehicles.length})`, icon: Truck },
          { id: 'history' as const, label: `4. Verification History (${history.length})`, icon: History }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSection(tab.id)}
            className={`px-4 py-2.5 rounded-2xl border flex items-center gap-2 transition cursor-pointer ${
              activeSection === tab.id
                ? 'bg-[#E83E83] text-white border-[#E83E83] shadow-sm'
                : 'bg-white text-[#171318] border-gray-200 hover:bg-[#FFF0F6]'
            }`}
          >
            <tab.icon className="w-4 h-4" />
            <span>{tab.label}</span>
          </button>
        ))}
      </div>

      {/* SECTION 1: PROFILE FORM */}
      {activeSection === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm space-y-5 text-xs"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100">
            <div>
              <h3 className="text-sm font-black text-[#171318]">Partner Identity &amp; Compliance Profile</h3>
              <p className="text-[#77717A] mt-0.5">
                Existing Zuggi account linked automatically — no duplicate registration required.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold text-gray-500">Partner Category:</span>
              <select
                value={partnerType}
                onChange={(e) => setPartnerType(e.target.value as KycPartnerType)}
                className="px-3 py-1.5 rounded-xl border border-gray-200 bg-gray-50 font-bold text-[#171318]"
              >
                <option value="individual_driver">Individual Driver</option>
                <option value="vehicle_owner">Vehicle Owner</option>
                <option value="fleet_partner">Fleet Partner / Transporter</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block font-bold text-[#171318] mb-1">Full Legal Name *</label>
              <input
                type="text"
                required
                value={fullLegalName}
                onChange={(e) => setFullLegalName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
              />
            </div>
            {partnerType === 'individual_driver' && (
              <div>
                <label className="block font-bold text-[#171318] mb-1">Date of Birth *</label>
                <input
                  type="date"
                  required
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                />
              </div>
            )}
            <div>
              <label className="block font-bold text-[#171318] mb-1">Mobile Number *</label>
              <input
                type="tel"
                required
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
              />
            </div>
            <div>
              <label className="block font-bold text-[#171318] mb-1">PAN Number *</label>
              <input
                type="text"
                maxLength={10}
                required
                placeholder="ABCDE1234F"
                value={panNumber}
                onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 font-mono uppercase"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-bold text-[#171318] mb-1">Residential / Registered Address *</label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
              />
            </div>
          </div>

          {partnerType === 'individual_driver' && (
            <div className="pt-3 border-t border-gray-100 space-y-3">
              <h4 className="font-black text-[#171318]">Driving Licence Details (Required for Individual Driver)</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-bold mb-1">Driving Licence Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="AS0120200012345"
                    value={dlNumber}
                    onChange={(e) => setDlNumber(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Applicable Licence Class *</label>
                  <input
                    type="text"
                    required
                    placeholder="LMV-TR / TRANS / HMV"
                    value={dlClass}
                    onChange={(e) => setDlClass(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Licence Valid Upto *</label>
                  <input
                    type="date"
                    required
                    value={dlValidUpto}
                    onChange={(e) => setDlValidUpto(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>
              </div>
            </div>
          )}

          {partnerType === 'vehicle_owner' && (
            <div className="pt-3 border-t border-gray-100 space-y-3">
              <h4 className="font-black text-[#171318]">Vehicle Ownership / Operator Authorisation</h4>
              <div className="max-w-sm">
                <label className="block font-bold mb-1">Ownership Type</label>
                <select
                  value={ownershipType}
                  onChange={(e) => setOwnershipType(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                >
                  <option value="self_owned">Self-Owned Commercial Vehicle(s)</option>
                  <option value="leased">Leased Commercial Vehicle(s)</option>
                  <option value="authorised_operator">Authorised Fleet Operator</option>
                </select>
              </div>
            </div>
          )}

          {partnerType === 'fleet_partner' && (
            <div className="pt-3 border-t border-gray-100 space-y-3">
              <h4 className="font-black text-[#171318] flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-[#E83E83]" />
                Business &amp; Authorised Representative Details
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-bold mb-1">Legal Business Name *</label>
                  <input
                    type="text"
                    required
                    value={legalBusinessName}
                    onChange={(e) => setLegalBusinessName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Trade Name</label>
                  <input
                    type="text"
                    value={tradeName}
                    onChange={(e) => setTradeName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Business Type *</label>
                  <select
                    value={businessType}
                    onChange={(e) => setBusinessType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  >
                    <option value="proprietorship">Sole Proprietorship</option>
                    <option value="partnership">Partnership Firm</option>
                    <option value="llp">LLP</option>
                    <option value="private_limited">Private Limited Company</option>
                    <option value="public_limited">Public Limited Company</option>
                    <option value="huf">HUF / Other</option>
                  </select>
                </div>

                <div className="sm:col-span-3 flex items-center gap-2 pt-1">
                  <input
                    id="kyc-gst-reg"
                    type="checkbox"
                    checked={gstRegistered}
                    onChange={(e) => setGstRegistered(e.target.checked)}
                    className="h-4 w-4 rounded"
                  />
                  <label htmlFor="kyc-gst-reg" className="font-semibold text-[#171318]">
                    My business is GST registered (Leave unchecked if legally exempt / unregistered — GST is NOT compulsory)
                  </label>
                </div>

                {gstRegistered && (
                  <div>
                    <label className="block font-bold mb-1">GSTIN (15 characters)</label>
                    <input
                      type="text"
                      maxLength={15}
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      placeholder="18ABCDE1234F1Z5"
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 font-mono uppercase"
                    />
                  </div>
                )}

                {(businessType === 'private_limited' || businessType === 'public_limited' || businessType === 'llp') && (
                  <div>
                    <label className="block font-bold mb-1">CIN / LLPIN</label>
                    <input
                      type="text"
                      value={cinOrLlpin}
                      onChange={(e) => setCinOrLlpin(e.target.value.toUpperCase())}
                      className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 font-mono uppercase"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="block font-bold mb-1">Business Office Address *</label>
                  <input
                    type="text"
                    required
                    value={businessAddress}
                    onChange={(e) => setBusinessAddress(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">Authorised Representative Name</label>
                  <input
                    type="text"
                    value={authRepName}
                    onChange={(e) => setAuthRepName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Representative Phone</label>
                  <input
                    type="tel"
                    value={authRepPhone}
                    onChange={(e) => setAuthRepPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Designation</label>
                  <input
                    type="text"
                    value={authRepDesignation}
                    onChange={(e) => setAuthRepDesignation(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Bank Account Details */}
          <div className="pt-3 border-t border-gray-100 space-y-3">
            <h4 className="font-black text-[#171318]">
              Bank Account Details (Where Required — Stored Securely Masked)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block font-bold mb-1">Account Holder Name</label>
                <input
                  type="text"
                  value={bankHolder}
                  onChange={(e) => setBankHolder(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Bank Name</label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">
                  Account Number {profile?.bank_account_last4 ? `(Saved: ••••${profile.bank_account_last4})` : ''}
                </label>
                <input
                  type="text"
                  value={bankAccountNumber}
                  onChange={(e) => setBankAccountNumber(e.target.value)}
                  placeholder={profile?.bank_account_last4 ? `••••${profile.bank_account_last4}` : 'Enter account number'}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 font-mono"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">IFSC Code</label>
                <input
                  type="text"
                  maxLength={11}
                  value={bankIfsc}
                  onChange={(e) => setBankIfsc(e.target.value.toUpperCase())}
                  placeholder="SBIN0001234"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 font-mono uppercase"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-5 py-2.5 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-50 text-white font-black flex items-center gap-2 cursor-pointer"
            >
              {savingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
              Save KYC Profile &amp; Continue to Documents
            </button>
          </div>
        </form>
      )}

      {/* SECTION 2: PARTNER DOCUMENTS */}
      {activeSection === 'documents' && (
        <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm space-y-4">
          <div>
            <h3 className="text-sm font-black text-[#171318]">Required &amp; Uploaded Partner Documents</h3>
            <p className="text-xs text-[#77717A] mt-0.5">
              Snap a live photo with your camera or upload a file (JPEG, PNG, WebP, or PDF up to 5 MB).
            </p>
          </div>

          {!profile ? (
            <div className="p-6 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Please save your <strong>KYC Profile Details</strong> in Step 1 before uploading documents.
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
                      className="rounded-2xl border border-gray-200 p-4 flex flex-col justify-between gap-3 bg-gray-50/40"
                    >
                      <div className="space-y-1.5 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-bold text-[#171318]">{meta?.label || docType}</p>
                          <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0 ${STATUS_STYLE[status]}`}>
                            {status}
                          </span>
                        </div>
                        {srcBadge && (
                          <p className="text-[11px] font-semibold text-emerald-700">{srcBadge}</p>
                        )}
                        {uploaded?.document_number && (
                          <p className="text-[11px] text-gray-600 font-mono">No: {uploaded.document_number}</p>
                        )}
                        {uploaded?.expiry_date && (
                          <p className="text-[11px] text-gray-600">Expiry: {uploaded.expiry_date}</p>
                        )}
                        {uploaded?.rejection_reason && (
                          <p className="text-[11px] text-rose-700 font-semibold">
                            Remark: {uploaded.rejection_reason}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {uploaded?.storage_path && (
                          <button
                            type="button"
                            onClick={() => handleSecureViewDoc('partner', uploaded.id)}
                            className="px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-[#171318] text-xs font-bold flex items-center gap-1 hover:bg-gray-100 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View Securely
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
                          className="px-3 py-1.5 rounded-xl bg-[#171318] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          {uploaded ? 'Re-upload / Snap' : 'Snap or Upload'}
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
          <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-[#171318]">
                Registered Vehicles &amp; Independent Document Verification
              </h3>
              <p className="text-xs text-[#77717A] mt-0.5">
                Partner KYC verification does NOT auto-approve vehicles. Every vehicle requires independent RC, Insurance, Fitness, Permit &amp; PUC verification.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddVehicle(true)}
              className="px-4 py-2 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] text-white text-xs font-black flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Vehicle for Verification
            </button>
          </div>

          {data?.legacyVehiclesAvailableToImport &&
            data.legacyVehiclesAvailableToImport.some(
              (lv) => !vehicles.some((v) => v.registration_number === lv.registrationNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase())
            ) && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 space-y-2 text-xs">
                <p className="font-bold text-indigo-950">Existing Vehicles Under Your Account Ready to Link for KYC:</p>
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
                        className="px-3 py-1.5 rounded-xl bg-white border border-indigo-300 text-indigo-800 font-bold hover:bg-indigo-100 cursor-pointer"
                      >
                        + Link {formatVehicleNumberDisplay(lv.registrationNumber, lv.registrationNumber)} ({lv.modelName || lv.category})
                      </button>
                    ))}
                </div>
              </div>
            )}

          {vehicles.length === 0 ? (
            <div className="bg-white rounded-3xl border border-gray-200 p-8 text-center text-xs text-gray-500">
              No vehicles registered for KYC verification yet. Click &quot;Add Vehicle for Verification&quot; to register one or multiple commercial vehicles.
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
                <div key={veh.id} className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-gray-100">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-base font-black font-mono text-[#171318]">
                          {formatVehicleNumberDisplay(veh.registration_number, veh.registration_number)}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-bold ${
                            STATUS_STYLE[veh.approval_status]
                          }`}
                        >
                          {veh.approval_status}
                        </span>
                        {vehSrcBadge && (
                          <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-700 px-2 py-0.5 rounded">
                            {vehSrcBadge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">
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
                          className="rounded-2xl border border-gray-200 p-3.5 bg-gray-50/50 flex flex-col justify-between gap-2.5 text-xs"
                        >
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="font-bold text-[#171318]">{meta?.label || dt.toUpperCase()}</span>
                              <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${STATUS_STYLE[status]}`}>
                                {status}
                              </span>
                            </div>
                            {dBadge && <p className="text-[10px] font-semibold text-emerald-700">{dBadge}</p>}
                            {doc?.expiry_date && (
                              <p className="text-[11px] text-gray-600">Valid upto: {doc.expiry_date}</p>
                            )}
                            {doc?.rejection_reason && (
                              <p className="text-[11px] text-rose-700 font-semibold">{doc.rejection_reason}</p>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            {doc?.storage_path && (
                              <button
                                type="button"
                                onClick={() => handleSecureViewDoc('vehicle', doc.id)}
                                className="px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-[11px] font-bold hover:bg-gray-100 flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3 h-3" />
                                View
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
                              className="px-2.5 py-1 rounded-lg bg-[#171318] text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Camera className="w-3 h-3" />
                              {doc ? 'Re-upload' : 'Snap / Upload'}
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
        <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm">
          <h3 className="text-sm font-black text-[#171318] mb-3">Verification Audit History</h3>
          {history.length === 0 ? (
            <p className="text-xs text-gray-500 py-6 text-center">No verification events recorded yet.</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {history.map((h) => (
                <div key={h.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-[#171318]">
                      {h.action.replace(/_/g, ' ')} {h.new_status ? `→ ${h.new_status}` : ''}
                    </p>
                    {h.remarks && <p className="text-gray-600 mt-0.5">{h.remarks}</p>}
                    <p className="text-[11px] text-gray-400">
                      By {h.actor_role} • Source: {h.verification_source.replace(/_/g, ' ')}
                    </p>
                  </div>
                  <span className="text-[11px] text-gray-400 whitespace-nowrap">
                    {new Date(h.created_at).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Upload Document Modal (with Live Camera + File Picker) */}
      {uploadTarget && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleUploadSubmit}
            className="bg-white rounded-3xl border border-gray-200 shadow-2xl w-full max-w-md overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-sm font-black text-[#171318]">Upload: {uploadTarget.label}</h3>
              <button type="button" onClick={() => setUploadTarget(null)}>
                <X className="w-4 h-4 text-gray-400" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold mb-1">Document / Policy / Registration Number</label>
                <input
                  type="text"
                  value={uploadDocNumber}
                  onChange={(e) => setUploadDocNumber(e.target.value)}
                  placeholder="Enter document number"
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50 font-mono uppercase"
                />
              </div>
              <div>
                <label className="block font-bold mb-1">Expiry Date (Required for DL, RC, Insurance, Fitness, Permit, PUC)</label>
                <input
                  type="date"
                  value={uploadExpiryDate}
                  onChange={(e) => setUploadExpiryDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                />
              </div>
              <div>
                <label className="block font-bold mb-1.5">Capture Live Photo or Choose File (Max 5 MB) *</label>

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

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="px-3 py-2.5 rounded-xl bg-[#FFF0F6] border border-[#E83E83]/40 text-[#E83E83] font-black flex items-center justify-center gap-1.5 hover:bg-[#ffe3ef] cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    Take Live Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-2.5 rounded-xl bg-gray-100 border border-gray-300 text-[#171318] font-bold flex items-center justify-center gap-1.5 hover:bg-gray-200 cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4" />
                    Gallery / PDF
                  </button>
                </div>

                {uploadFile && (
                  <p className="mt-2 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                    Selected: {uploadFile.name} ({(uploadFile.size / 1024).toFixed(0)} KB)
                  </p>
                )}
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-gray-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUploadTarget(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-bold text-gray-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploading || !uploadFile}
                className="px-4 py-2 rounded-xl bg-[#E83E83] text-white text-xs font-black disabled:opacity-50 flex items-center gap-1.5"
              >
                {uploading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Upload to Google Drive
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Vehicle Modal */}
      {showAddVehicle && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleRegisterVehicle}
            className="bg-white rounded-3xl border border-gray-200 shadow-2xl w-full max-w-lg overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-sm font-black text-[#171318]">Register Vehicle for Independent KYC</h3>
              <button type="button" onClick={() => setShowAddVehicle(false)}>
                <X className="w-4 h-4 text-gray-400" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Registration Number *</label>
                  <input
                    type="text"
                    required
                    placeholder="AS01DH3748"
                    maxLength={12}
                    value={vehRegNo}
                    onChange={(e) => setVehRegNo(normalizeVehicleNumber(e.target.value))}
                    className={`w-full px-3 py-2 rounded-xl border bg-gray-50 font-mono uppercase focus:outline-none ${
                      vehRegNo && !validateVehicleNumber(vehRegNo).valid
                        ? 'border-rose-500'
                        : 'border-gray-200'
                    }`}
                  />
                  {vehRegNo && !validateVehicleNumber(vehRegNo).valid && (
                    <p className="mt-1 text-[10px] font-medium text-rose-600">
                      {validateVehicleNumber(vehRegNo).error}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block font-bold mb-1">Vehicle Category</label>
                  <select
                    value={vehCategory}
                    onChange={(e) => setVehCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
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
                  <label className="block font-bold mb-1">Model Name</label>
                  <input
                    type="text"
                    placeholder="Tata 407 / Eicher Pro 2049"
                    value={vehModel}
                    onChange={(e) => setVehModel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Capacity (kg)</label>
                  <input
                    type="number"
                    value={vehCapacity}
                    onChange={(e) => setVehCapacity(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Owner Name on RC</label>
                  <input
                    type="text"
                    value={vehOwnerOnRc}
                    onChange={(e) => setVehOwnerOnRc(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Ownership Type</label>
                  <select
                    value={vehOwnership}
                    onChange={(e) => setVehOwnership(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-gray-50"
                  >
                    <option value="self_owned">Self Owned</option>
                    <option value="leased">Leased</option>
                    <option value="attached_partner">Attached Partner Vehicle</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap gap-4">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={vehFitnessApp} onChange={(e) => setVehFitnessApp(e.target.checked)} />
                  <span>Fitness Certificate Applicable</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={vehPermitApp} onChange={(e) => setVehPermitApp(e.target.checked)} />
                  <span>Goods Permit Applicable</span>
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={vehPucApp} onChange={(e) => setVehPucApp(e.target.checked)} />
                  <span>PUC Certificate Applicable</span>
                </label>
              </div>
            </div>
            <div className="px-5 py-3.5 border-t border-gray-100 flex justify-end gap-2">
              <button type="button" onClick={() => setShowAddVehicle(false)} className="px-3.5 py-2 text-xs font-bold text-gray-600">
                Cancel
              </button>
              <button
                type="submit"
                disabled={addingVehicle}
                className="px-4 py-2 rounded-xl bg-[#E83E83] text-white text-xs font-black disabled:opacity-50 flex items-center gap-1.5"
              >
                {addingVehicle && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Register Vehicle
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Secure Signed-URL Document Viewer Modal */}
      {viewerModal && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#171318]">
                <FileCheck2 className="w-4 h-4 text-[#E83E83]" />
                <span>{viewerModal.fileName} (Google Drive Document)</span>
              </div>
              <button type="button" onClick={() => setViewerModal(null)}>
                <X className="w-5 h-5 text-gray-500" />
              </button>
            </div>
            <div className="p-4 flex-1 overflow-auto bg-gray-100 flex items-center justify-center">
              {viewerModal.mimeType === 'application/pdf' ? (
                <iframe
                  title={viewerModal.fileName}
                  src={viewerModal.url}
                  className="w-full h-[70vh] rounded-xl bg-white"
                />
              ) : (
                <img
                  src={viewerModal.url}
                  alt={viewerModal.fileName}
                  className="max-h-[70vh] max-w-full rounded-xl object-contain"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
