import React, { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  PauseCircle,
  PlayCircle,
  Save,
  ShieldAlert,
  Truck,
  Upload,
  X,
  XCircle
} from 'lucide-react';
import {
  CommercialVehicle,
  KycDocVerificationState,
  User,
  VehicleCategoryType
} from '../../types';
import { VEHICLE_CATEGORIES } from '../../data/mockData';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { GOVT_KYC_PORTAL_URLS } from '../../services/kycClient';
import {
  sanitizeOversizedImagesInRecord,
  uploadToGoogleDrive
} from '../../services/driveUpload';
import { DocumentLightboxModal, type LightboxDocItem } from './DocumentLightboxModal';
import { showToast } from '../shared/Toast';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import { normalizeDocumentUrl, normalizePartner } from '../../utils/adminNormalizer';
import { formatIstDateTime } from '../../utils/dateTime';
import {
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../../utils/vehicleNumber';

type DocKey = 'dl' | 'pan' | 'aadhaar' | 'rc' | 'insurance' | 'selfie';

interface AdminPartnerKycDrawerProps {
  partner: User | null;
  vehicle?: CommercialVehicle | null;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const DOC_META: Array<{ key: DocKey; label: string; numberLabel?: string }> = [
  { key: 'dl', label: 'Driving License (DL)', numberLabel: 'DL Number' },
  { key: 'pan', label: 'PAN Card', numberLabel: 'PAN Number' },
  { key: 'aadhaar', label: 'Aadhaar Card', numberLabel: 'Aadhaar Number' },
  { key: 'rc', label: 'Vehicle RC', numberLabel: 'RC Registration No.' },
  { key: 'insurance', label: 'Vehicle Insurance' },
  { key: 'selfie', label: 'Live Selfie / Profile Photo' }
];

export const AdminPartnerKycDrawer: React.FC<AdminPartnerKycDrawerProps> = ({
  partner,
  vehicle,
  canEdit,
  onClose,
  onSaved
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('');
  const [accountStatus, setAccountStatus] = useState<
    'verified' | 'pending' | 'rejected' | 'blocked' | 'commission_hold'
  >('pending');
  const [pendingCommissionAmount, setPendingCommissionAmount] = useState<string>('0');
  const [statusReason, setStatusReason] = useState<string>('');

  // Document URLs, Numbers, Statuses, Notes (all 6 required KYC documents)
  const [docUrls, setDocUrls] = useState<Record<DocKey, string>>({
    dl: '',
    pan: '',
    aadhaar: '',
    rc: '',
    insurance: '',
    selfie: ''
  });
  const [docNumbers, setDocNumbers] = useState<Record<'rc' | 'dl' | 'pan' | 'aadhaar', string>>({
    rc: '',
    dl: '',
    pan: '',
    aadhaar: ''
  });
  const [docStatuses, setDocStatuses] = useState<Record<DocKey, KycDocVerificationState>>({
    dl: 'pending',
    pan: 'pending',
    aadhaar: 'pending',
    rc: 'pending',
    insurance: 'pending',
    selfie: 'pending'
  });
  const [docNotes, setDocNotes] = useState<Record<DocKey, string>>({
    dl: '',
    pan: '',
    aadhaar: '',
    rc: '',
    insurance: '',
    selfie: ''
  });
  const [brokenThumbs, setBrokenThumbs] = useState<Partial<Record<DocKey, boolean>>>({});

  // Bank Details
  const [accountHolderName, setAccountHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [upiId, setUpiId] = useState('');

  // Vehicle Details
  const [vehicleReg, setVehicleReg] = useState('');
  const [vehicleCategory, setVehicleCategory] = useState<VehicleCategoryType>('eicher_17ft');
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleCapacityTons, setVehicleCapacityTons] = useState('');
  const [vehicleBodyType, setVehicleBodyType] = useState<CommercialVehicle['bodyType']>('open');
  const [vehiclePermit, setVehiclePermit] = useState<CommercialVehicle['permitType']>('all_northeast');

  const [dlExpiry, setDlExpiry] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [fatherName, setFatherName] = useState('');
  const [dlVehicleClasses, setDlVehicleClasses] = useState('');
  const [rcOwnerName, setRcOwnerName] = useState('');
  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [fitnessValidUpto, setFitnessValidUpto] = useState('');
  const [insuranceValidUpto, setInsuranceValidUpto] = useState('');
  const [bankProofDoc, setBankProofDoc] = useState('');
  const [activePreviewKey, setActivePreviewKey] = useState<string>('pan');
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxInitialKey, setLightboxInitialKey] = useState<string | null>(null);
  const [showRejectPrompt, setShowRejectPrompt] = useState(false);
  const [rejectDraftReason, setRejectDraftReason] = useState('');
  const rejectInputRef = useRef<HTMLInputElement | null>(null);
  const [fitnessDocUrl, setFitnessDocUrl] = useState('');
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingMode, setSavingMode] = useState<'save' | 'approve' | 'reject' | 'hold_toggle' | null>(
    null
  );
  const [uploadingDocKey, setUploadingDocKey] = useState<DocKey | null>(null);

  const handleCopyValue = async (key: string, label: string, value: string) => {
    const clean = String(value || '').trim();
    if (!clean) {
      showToast(`No ${label} available to copy.`, 'info');
      return;
    }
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
      setCopiedField(key);
      showToast(`${label} copied (${clean})`, 'success');
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      showToast(`Could not copy ${label}.`, 'error');
    }
  };

  useEffect(() => {
    if (!partner) return;
    const norm = normalizePartner(partner, vehicle ? [vehicle] : []);

    setName(norm.name || '');
    setPhone(norm.mobile || '');
    setEmail(norm.email || '');
    setCity(norm.city || '');
    setAccountStatus(norm.accountStatus);
    setPendingCommissionAmount(String(norm.pendingCommissionAmount || 0));
    const existingReason = norm.blockedReason || norm.kycRejectionReason || '';
    setStatusReason(existingReason);
    setRejectDraftReason(norm.kycRejectionReason || '');
    setShowRejectPrompt(false);
    setBrokenThumbs({});

    setDocUrls({
      dl: norm.dlDoc,
      pan: norm.panDoc,
      aadhaar: norm.aadhaarDoc,
      rc: norm.rcDoc,
      insurance: norm.insuranceDoc,
      selfie: norm.selfieDoc
    });
    setDocNumbers({
      rc: normalizeVehicleNumber(norm.rcNumber || norm.vehicleNumber),
      dl: norm.dlNumber,
      pan: norm.panNumber,
      aadhaar: norm.aadhaarNumber
    });
    setDlExpiry(norm.dlExpiry);
    setDateOfBirth(norm.dateOfBirth);
    setFatherName(norm.fatherName);
    setDlVehicleClasses(norm.dlVehicleClasses);
    setRcOwnerName(norm.rcOwnerName);
    setAadhaarLast4(norm.aadhaarLast4);
    setFitnessValidUpto(norm.fitnessValidUpto);
    setInsuranceValidUpto(norm.insuranceValidUpto);
    setBankProofDoc(norm.bankProofDoc);
    const firstAvailableDoc = (['pan', 'dl', 'rc', 'aadhaar', 'selfie', 'insurance'] as DocKey[]).find((k) =>
      Boolean(
        k === 'pan'
          ? norm.panDoc
          : k === 'dl'
          ? norm.dlDoc
          : k === 'rc'
          ? norm.rcDoc
          : k === 'aadhaar'
          ? norm.aadhaarDoc
          : k === 'selfie'
          ? norm.selfieDoc
          : norm.insuranceDoc
      )
    );
    setActivePreviewKey(firstAvailableDoc || 'pan');
    setDocStatuses({
      dl: norm.docStatuses.dl,
      pan: norm.docStatuses.pan,
      aadhaar: norm.docStatuses.aadhaar,
      rc: norm.docStatuses.rc,
      insurance: norm.docStatuses.insurance,
      selfie: norm.docStatuses.selfie
    });
    setDocNotes({
      dl: norm.docNotes.dl,
      pan: norm.docNotes.pan,
      aadhaar: norm.docNotes.aadhaar,
      rc: norm.docNotes.rc,
      insurance: norm.docNotes.insurance,
      selfie: norm.docNotes.selfie
    });

    setAccountHolderName(norm.accountHolderName || norm.name || '');
    setBankName(norm.bankName || '');
    setAccountNumber(norm.bankAccount || '');
    setIfscCode(norm.ifsc || '');
    setUpiId(norm.upiId || '');

    setVehicleReg(normalizeVehicleNumber(norm.vehicleNumber || norm.rcNumber || ''));
    const matchedCategory = VEHICLE_CATEGORIES.find((c) => c.id === norm.vehicleCategory)?.id;
    setVehicleCategory((matchedCategory as VehicleCategoryType) || vehicle?.category || 'eicher_17ft');
    setVehicleModel(norm.vehicleModel || vehicle?.modelName || '');
    setVehicleCapacityTons(
      norm.vehicleCapacityTons
        ? String(norm.vehicleCapacityTons)
        : vehicle
        ? String(vehicle.capacityTons || Number((vehicle.capacityKg / 1000).toFixed(1)))
        : ''
    );
    setVehicleBodyType(
      (vehicle?.bodyType || norm.vehicleBodyType || 'open') as CommercialVehicle['bodyType']
    );
    setVehiclePermit(vehicle?.permitType || 'all_northeast');
    setFitnessDocUrl(vehicle?.fitnessUrl || '');
  }, [partner, vehicle]);

  // On-demand single-record KYC document fetch (zero document URLs pulled during bulk list loads)
  useEffect(() => {
    if (!partner?.id) return;
    let cancelled = false;
    setLoadingDocs(true);

    const loadOnDemandDocs = async () => {
      try {
        const [userRes, vehRes] = await Promise.all([
          zuggiOpsClient.fetchUserKycDocuments(partner.id),
          vehicle?.id
            ? zuggiOpsClient.fetchVehicleKycDocuments(vehicle.id)
            : Promise.resolve(null)
        ]);
        if (cancelled) return;

        const uDocs = userRes?.success ? userRes.documents || {} : {};
        const uMeta = userRes?.success ? userRes.kycMeta || {} : {};
        const vDocs = vehRes && vehRes.success ? vehRes.documents || {} : {};
        const vMeta = vehRes && vehRes.success ? vehRes.vehicleMeta || {} : {};

        setDocUrls((prev) => {
          const next: Record<DocKey, string> = {
            dl: normalizeDocumentUrl(uDocs.dlUrl || '') || prev.dl,
            pan: normalizeDocumentUrl(uDocs.panUrl || '') || prev.pan,
            aadhaar: normalizeDocumentUrl(uDocs.aadhaarUrl || '') || prev.aadhaar,
            rc: normalizeDocumentUrl(vDocs.rcUrl || '') || prev.rc,
            insurance: normalizeDocumentUrl(vDocs.insuranceUrl || '') || prev.insurance,
            selfie: normalizeDocumentUrl(uDocs.selfieUrl || '') || prev.selfie
          };
          setActivePreviewKey((cur) => {
            if (cur && next[cur as DocKey]) return cur;
            const firstFound = (['pan', 'dl', 'rc', 'aadhaar', 'selfie', 'insurance'] as DocKey[]).find((k) =>
              Boolean(next[k])
            );
            return firstFound || cur || 'pan';
          });
          return next;
        });

        if (uDocs.bankProofUrl) {
          setBankProofDoc((prev) => normalizeDocumentUrl(uDocs.bankProofUrl || '') || prev);
        }
        if (vDocs.fitnessUrl) {
          setFitnessDocUrl((prev) => normalizeDocumentUrl(vDocs.fitnessUrl || '') || prev);
        }

        if (uMeta.email) setEmail((prev) => prev || uMeta.email || '');
        if (uMeta.city) setCity((prev) => prev || uMeta.city || '');
        if (uMeta.dlExpiry) setDlExpiry((prev) => prev || uMeta.dlExpiry || '');
        if (uMeta.dateOfBirth) setDateOfBirth((prev) => prev || uMeta.dateOfBirth || '');
        if (uMeta.fatherName) setFatherName((prev) => prev || uMeta.fatherName || '');
        if (uMeta.dlVehicleClasses) setDlVehicleClasses((prev) => prev || uMeta.dlVehicleClasses || '');
        if (uMeta.aadhaarLast4) setAadhaarLast4((prev) => prev || uMeta.aadhaarLast4 || '');
        if (uMeta.blockedReason) setStatusReason((prev) => prev || uMeta.blockedReason || '');
        setDocNumbers((prev) => ({
          rc: prev.rc || normalizeVehicleNumber(uMeta.rcNumber || ''),
          dl: prev.dl || uMeta.dlNumber || '',
          pan: prev.pan || uMeta.pan || '',
          aadhaar: prev.aadhaar || uMeta.aadhaarNumber || ''
        }));
        if (uMeta.kycDocStatuses) {
          setDocStatuses((prev) => ({
            dl: (uMeta.kycDocStatuses?.dl as KycDocVerificationState) || prev.dl,
            pan: (uMeta.kycDocStatuses?.pan as KycDocVerificationState) || prev.pan,
            aadhaar: (uMeta.kycDocStatuses?.aadhaar as KycDocVerificationState) || prev.aadhaar,
            rc: (uMeta.kycDocStatuses?.rc as KycDocVerificationState) || prev.rc,
            insurance: (uMeta.kycDocStatuses?.insurance as KycDocVerificationState) || prev.insurance,
            selfie: (uMeta.kycDocStatuses?.selfie as KycDocVerificationState) || prev.selfie
          }));
        }
        if (uMeta.kycDocNotes) {
          setDocNotes((prev) => ({
            dl: uMeta.kycDocNotes?.dl || prev.dl,
            pan: uMeta.kycDocNotes?.pan || prev.pan,
            aadhaar: uMeta.kycDocNotes?.aadhaar || prev.aadhaar,
            rc: uMeta.kycDocNotes?.rc || prev.rc,
            insurance: uMeta.kycDocNotes?.insurance || prev.insurance,
            selfie: uMeta.kycDocNotes?.selfie || prev.selfie
          }));
        }
        if (uMeta.bankDetails) {
          const bd = uMeta.bankDetails;
          if (bd.accountHolderName) setAccountHolderName((prev) => prev || bd.accountHolderName || '');
          if (bd.bankName) setBankName((prev) => prev || bd.bankName || '');
          if (bd.accountNumber) setAccountNumber((prev) => prev || bd.accountNumber || '');
          if (bd.ifscCode) setIfscCode((prev) => prev || bd.ifscCode || '');
          if (bd.upiId) setUpiId((prev) => prev || bd.upiId || '');
        }
        if (vMeta.ownerNameOnRc) setRcOwnerName((prev) => prev || vMeta.ownerNameOnRc || '');
        if (vMeta.modelName) setVehicleModel((prev) => prev || vMeta.modelName || '');
        if (vMeta.fitnessValidUpto) setFitnessValidUpto((prev) => prev || vMeta.fitnessValidUpto || '');
        if (vMeta.insuranceValidUpto) setInsuranceValidUpto((prev) => prev || vMeta.insuranceValidUpto || '');
        if (vMeta.bodyType) setVehicleBodyType((prev) => prev || (vMeta.bodyType as CommercialVehicle['bodyType']));
        if (vMeta.permitType) setVehiclePermit((prev) => prev || (vMeta.permitType as CommercialVehicle['permitType']));
      } finally {
        if (!cancelled) setLoadingDocs(false);
      }
    };

    void loadOnDemandDocs();
    return () => {
      cancelled = true;
    };
  }, [partner?.id, vehicle?.id]);

  if (!partner) return null;

  const openLightboxFor = (docKey?: string | null) => {
    setLightboxInitialKey(docKey || null);
    setLightboxOpen(true);
  };

  const handleFileUpload = async (key: DocKey, file: File | null) => {
    if (!file || !canEdit || !partner) return;
    if (file.size > 10 * 1024 * 1024) {
      showToast('File must be smaller than 10 MB.', 'error');
      return;
    }
    setUploadingDocKey(key);
    try {
      const partnerCode = resolveDisplayPartnerId(partner);
      const labelMap: Record<DocKey, string> = {
        rc: 'RC',
        dl: 'DL',
        pan: 'PAN',
        aadhaar: 'Aadhaar',
        insurance: 'Insurance',
        selfie: 'Selfie'
      };
      const result = await uploadToGoogleDrive(file, {
        folder: 'Partner_KYC',
        fileName: `${partnerCode}_${labelMap[key]}.jpg`
      });
      setDocUrls((prev) => ({ ...prev, [key]: normalizeDocumentUrl(result.url) }));
      setBrokenThumbs((prev) => ({ ...prev, [key]: false }));
      showToast(
        `${DOC_META.find((m) => m.key === key)?.label} uploaded to Google Drive. Click Save to sync.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Google Drive upload failed. Please tap Retry.', 'error');
    } finally {
      setUploadingDocKey(null);
    }
  };

  const isCurrentlyHeldOrSuspended =
    accountStatus === 'blocked' || accountStatus === 'commission_hold';

  const persistPartnerKyc = async (
    mode: 'save' | 'approve' | 'reject' | 'hold_toggle',
    explicitRejectionReason?: string
  ) => {
    if (!canEdit || saving) return;

    const finalRejectReason = (
      explicitRejectionReason !== undefined
        ? explicitRejectionReason
        : rejectDraftReason || statusReason
    ).trim();

    if (mode === 'reject' && finalRejectReason.length < 3) {
      setShowRejectPrompt(true);
      showToast('Please enter a clear KYC rejection reason (at least 3 characters).', 'error');
      setTimeout(() => rejectInputRef.current?.focus(), 40);
      return;
    }

    const nextAccountStatus: 'verified' | 'pending' | 'rejected' | 'blocked' | 'commission_hold' =
      mode === 'approve'
        ? 'verified'
        : mode === 'reject'
        ? 'rejected'
        : mode === 'hold_toggle'
        ? isCurrentlyHeldOrSuspended
          ? 'verified'
          : 'blocked'
        : accountStatus;

    const nextDocStatuses: Record<DocKey, KycDocVerificationState> =
      mode === 'approve'
        ? {
            dl: 'verified',
            pan: 'verified',
            aadhaar: 'verified',
            rc: 'verified',
            insurance: 'verified',
            selfie: 'verified'
          }
        : docStatuses;

    const holdReason =
      mode === 'hold_toggle' && nextAccountStatus === 'blocked'
        ? statusReason.trim() || 'Placed on Hold / Suspended by Admin Control Tower'
        : statusReason.trim();

    if (mode === 'approve') {
      setDocStatuses(nextDocStatuses);
      setAccountStatus('verified');
      setStatusReason('');
    } else if (mode === 'reject') {
      setAccountStatus('rejected');
      setStatusReason(finalRejectReason);
    } else if (mode === 'hold_toggle') {
      setAccountStatus(nextAccountStatus);
      setStatusReason(nextAccountStatus === 'blocked' ? holdReason : '');
    }

    setSaving(true);
    setSavingMode(mode);
    try {
      const kycStatusUpper: 'VERIFIED' | 'PENDING' | 'REJECTED' =
        nextAccountStatus === 'verified'
          ? 'VERIFIED'
          : nextAccountStatus === 'rejected'
          ? 'REJECTED'
          : mode === 'hold_toggle' && partner.isVerified
          ? 'VERIFIED'
          : 'PENDING';
      const isBlocked = nextAccountStatus === 'blocked';
      const hasUnpaidCommission =
        nextAccountStatus === 'commission_hold' ||
        (nextAccountStatus !== 'verified' && Number(pendingCommissionAmount) > 0);
      const cleanPendingComm = Math.max(0, Math.round(Number(pendingCommissionAmount) || 0));
      const cleanDl = docNumbers.dl.trim().toUpperCase();
      const cleanPan = docNumbers.pan.trim().toUpperCase();
      const cleanAadhaar = docNumbers.aadhaar.trim();
      const cleanReg = normalizeVehicleNumber(vehicleReg || docNumbers.rc);

      if (cleanReg && mode !== 'reject') {
        const regCheck = validateVehicleNumber(cleanReg, { required: false });
        if (!regCheck.valid) {
          showToast(
            regCheck.error || 'Enter a valid vehicle registration number (e.g., AS01DH3748).',
            'error'
          );
          setSaving(false);
          setSavingMode(null);
          return;
        }
        const dupCheck = await logisticsStore.checkVehicleDuplicateInSupabase(
          regCheck.normalized,
          vehicle?.id
        );
        if (dupCheck.duplicate) {
          showToast(
            dupCheck.message || `Vehicle ${regCheck.normalized} is already registered to another record.`,
            'error'
          );
          setSaving(false);
          setSavingMode(null);
          return;
        }
      }

      const userUpdates: Record<string, any> = {
        partnerCode: resolveDisplayPartnerId(partner),
        name: name.trim() || partner.name,
        phone: phone.trim() || partner.phone,
        email: email.trim() || partner.email,
        city: city.trim() || partner.city,
        pan: cleanPan || undefined,
        panNumber: cleanPan || undefined,
        dlNumber: cleanDl || undefined,
        dlExpiry: dlExpiry.trim() || undefined,
        aadhaarNumber: cleanAadhaar || undefined,
        rcNumber: cleanReg || undefined,
        dlUrl: docUrls.dl.trim() || undefined,
        panUrl: docUrls.pan.trim() || undefined,
        aadhaarUrl: docUrls.aadhaar.trim() || undefined,
        rcUrl: docUrls.rc.trim() || undefined,
        insuranceUrl: docUrls.insurance.trim() || undefined,
        selfieUrl: docUrls.selfie.trim() || undefined,
        avatarUrl: docUrls.selfie.trim() || partner.avatarUrl,
        kycDocStatuses: nextDocStatuses,
        kycDocNotes: docNotes,
        accountStatus: nextAccountStatus,
        kycStatus: kycStatusUpper,
        kyc_status: kycStatusUpper.toLowerCase(),
        isVerified: nextAccountStatus === 'verified',
        onboardingCompleted: nextAccountStatus === 'verified' ? true : partner.onboardingCompleted,
        kycRejectionReason: nextAccountStatus === 'rejected' ? finalRejectReason : '',
        isBlocked,
        blockedReason:
          isBlocked || nextAccountStatus === 'commission_hold' ? holdReason : '',
        hasUnpaidCommission,
        pendingCommissionAmount: cleanPendingComm,
        bankDetails: {
          accountHolderName: accountHolderName.trim() || name.trim(),
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          ifscCode: ifscCode.trim().toUpperCase(),
          upiId: upiId.trim(),
          isVerified: nextAccountStatus === 'verified',
          updatedAt: new Date().toISOString()
        }
      };

      const cleanUserUpdates = await sanitizeOversizedImagesInRecord(userUpdates);
      const userPatch = await zuggiOpsClient.patchAdminEntity('zuggi_users', partner.id, cleanUserUpdates);
      if (!userPatch.success) {
        await logisticsStore.saveUserAndSync({ ...partner, ...cleanUserUpdates } as User, { silent: true });
      }

      // Sync vehicle record in zuggi_vehicles if vehicle exists OR admin entered a registration number
      if (vehicle || cleanReg) {
        const capTons = Number(vehicleCapacityTons) || 5;
        const vehVerStatus: CommercialVehicle['verificationStatus'] =
          nextDocStatuses.rc === 'verified'
            ? 'verified'
            : nextDocStatuses.rc === 'rejected' || nextAccountStatus === 'rejected'
            ? 'rejected'
            : 'pending';

        if (vehicle) {
          const vehicleUpdates: Record<string, any> = {
            registrationNumber: cleanReg || vehicle.registrationNumber,
            vehicleNumber: cleanReg || vehicle.vehicleNumber || vehicle.registrationNumber,
            category: vehicleCategory,
            modelName: vehicleModel.trim() || vehicle.modelName,
            capacityTons: capTons,
            capacityKg: Math.round(capTons * 1000),
            bodyType: vehicleBodyType,
            permitType: vehiclePermit,
            rcUrl: docUrls.rc.trim() || vehicle.rcUrl,
            insuranceUrl: docUrls.insurance.trim() || vehicle.insuranceUrl,
            verificationStatus: vehVerStatus,
            rejectionReason:
              vehVerStatus === 'rejected' ? docNotes.rc || finalRejectReason : '',
            isBlocked: isBlocked || nextAccountStatus === 'commission_hold',
            driverName: name.trim() || vehicle.driverName,
            driverPhone: phone.trim() || vehicle.driverPhone
          };
          const vehPatch = await zuggiOpsClient.patchAdminEntity('zuggi_vehicles', vehicle.id, vehicleUpdates);
          if (!vehPatch.success) {
            const fallbackVehSync = await logisticsStore.saveVehicleAndSync({ ...vehicle, ...vehicleUpdates }, { silent: true });
            if (!fallbackVehSync.ok) {
              throw new Error(vehPatch.message || fallbackVehSync.message || 'Could not update vehicle record.');
            }
          }
        } else if (cleanReg) {
          const newVeh: CommercialVehicle = {
            id: `veh_${partner.id}_${Date.now().toString().slice(-4)}`,
            ownerId: partner.id,
            transporterName: name.trim() || partner.name,
            registrationNumber: cleanReg,
            vehicleNumber: cleanReg,
            category: vehicleCategory,
            bodyType: vehicleBodyType,
            capacityKg: Math.round(capTons * 1000),
            capacityTons: capTons,
            modelName: vehicleModel.trim() || VEHICLE_CATEGORIES.find((v) => v.id === vehicleCategory)?.name || 'Commercial Truck',
            fuelType: 'diesel',
            permitType: vehiclePermit,
            currentLocation: {
              lat: 26.1445,
              lng: 91.7362,
              address: city.trim() || 'Guwahati',
              city: city.trim() || 'Guwahati'
            },
            isOnline: nextAccountStatus === 'verified',
            isAvailable: nextAccountStatus === 'verified',
            verificationStatus: vehVerStatus,
            rcUrl: docUrls.rc.trim() || undefined,
            insuranceUrl: docUrls.insurance.trim() || undefined,
            documents: [],
            assignedDriverId: partner.id,
            driverName: name.trim() || partner.name,
            driverPhone: phone.trim() || partner.phone,
            driverRating: 4.8,
            completedTrips: 0,
            photoUrl: '',
            isBlocked: isBlocked || nextAccountStatus === 'commission_hold'
          };
          const newVehSync = await logisticsStore.saveVehicleAndSync(newVeh, { silent: true });
          if (!newVehSync.ok) {
            throw new Error(newVehSync.message || 'Could not save vehicle record.');
          }
        }
      }

      await logisticsStore.forceLiveRefresh();
      if (mode === 'approve') {
        showToast(
          `${name || partner.id} approved & verified! Live Load Board unlocked immediately.`,
          'success'
        );
      } else if (mode === 'reject') {
        showToast(
          `${name || partner.id} KYC rejected with reason. Partner notified to re-upload.`,
          'info'
        );
      } else if (mode === 'hold_toggle') {
        showToast(
          nextAccountStatus === 'blocked'
            ? `${name || partner.id} placed on Hold / Suspended.`
            : `${name || partner.id} hold lifted — partner reactivated.`,
          'info'
        );
      } else {
        showToast(`Partner ${name || partner.id} KYC & fleet details synced.`, 'success');
      }
      setLightboxOpen(false);
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Failed to save partner KYC updates.', 'error');
    } finally {
      setSaving(false);
      setSavingMode(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistPartnerKyc('save');
  };

  const displayPartnerId = resolveDisplayPartnerId(partner);
  const selectedCategoryMeta = VEHICLE_CATEGORIES.find((c) => c.id === vehicleCategory);
  const lightboxDocs: LightboxDocItem[] = [
    ...DOC_META.map((m) => ({
      key: m.key,
      label: m.label,
      url: docUrls[m.key] ? normalizeDocumentUrl(docUrls[m.key]) : null,
      numberValue:
        m.key === 'selfie' || m.key === 'insurance'
          ? null
          : docNumbers[m.key] || null
    })),
    ...(fitnessDocUrl || vehicle?.fitnessUrl
      ? [
          {
            key: 'fitness',
            label: 'Vehicle Fitness Certificate',
            url: normalizeDocumentUrl(fitnessDocUrl || vehicle?.fitnessUrl || '')
          }
        ]
      : []),
    ...(bankProofDoc
      ? [{ key: 'bank', label: 'Bank Proof / Cancelled Cheque', url: normalizeDocumentUrl(bankProofDoc) }]
      : [])
  ];

  const activePreviewDoc =
    lightboxDocs.find((d) => d.key === activePreviewKey) ||
    lightboxDocs.find((d) => Boolean(d.url)) ||
    lightboxDocs[0];
  const activePreviewUrl = activePreviewDoc?.url || '';
  const activePreviewIsPdf =
    activePreviewUrl.toLowerCase().startsWith('data:application/pdf') ||
    activePreviewUrl.toLowerCase().endsWith('.pdf');
  const resolvedRcNumber = (vehicleReg || docNumbers.rc || '').trim();

  return (
    <>
      <div className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-[2px] flex justify-end">
        <div className="bg-white w-full max-w-3xl h-full flex flex-col border-l border-slate-200 shadow-2xl">
          {/* Header */}
          <div className="px-6 py-4 bg-[#111318] text-white flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span>Partner &amp; KYC Verification Drawer</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-bold text-white tabular-nums">{displayPartnerId}</span>
              </div>
              <h3 className="text-base font-bold text-white truncate mt-0.5">
                {partner.name || 'Unnamed Partner'} · {partner.phone}
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => openLightboxFor(null)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Inspect All Docs</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label="Close drawer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {!canEdit && (
            <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-xs font-medium text-amber-900">
              View-only access: your designation does not include Edit permission for Zuggi Partners.
            </div>
          )}

          <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
            {/* Digital Legal Agreement & Device Permissions Audit Strip */}
            <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-start gap-2.5">
                {partner.agreementAccepted ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border ${
                        partner.agreementAccepted
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {partner.agreementAccepted
                        ? `Legal Agreement ${partner.agreementVersion || 'v1.0'} Accepted`
                        : 'Legal Agreement Pending'}
                    </span>
                    {partner.agreementAccepted && partner.agreementAcceptedAt && (
                      <span className="text-[11px] font-mono tabular-nums text-slate-600">
                        {formatIstDateTime(partner.agreementAcceptedAt)}
                      </span>
                    )}
                  </div>
                  {partner.devicePermissions && (
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>Device Permissions:</span>
                      <span>
                        GPS:{' '}
                        <strong className="text-slate-700 capitalize">
                          {partner.devicePermissions.location || 'prompt'}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Camera:{' '}
                        <strong className="text-slate-700 capitalize">
                          {partner.devicePermissions.camera || 'prompt'}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Alerts:{' '}
                        <strong className="text-slate-700 capitalize">
                          {partner.devicePermissions.notifications || 'prompt'}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Account Status & Commission Hold Control */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-slate-500" />
                  <span>Account Status &amp; Commission Hold</span>
                </h4>
                {canEdit && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void persistPartnerKyc('approve')}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {savingMode === 'approve' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>1-Click Verify All &amp; Activate</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Account Status</label>
                  <select
                    disabled={!canEdit}
                    value={accountStatus}
                    onChange={(e) => setAccountStatus(e.target.value as any)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900 disabled:bg-slate-100"
                  >
                    <option value="verified">Verified (Active)</option>
                    <option value="pending">Pending KYC</option>
                    <option value="rejected">Rejected</option>
                    <option value="commission_hold">Commission Hold</option>
                    <option value="blocked">Blocked</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Pending Commission (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={!canEdit}
                    value={pendingCommissionAmount}
                    onChange={(e) => setPendingCommissionAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono tabular-nums text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">City / Base Hub</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Rejection / Hold / Block Note
                  </label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={statusReason}
                    onChange={(e) => setStatusReason(e.target.value)}
                    placeholder="Reason shown to operations team or partner (if rejected/blocked/on hold)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>

            <hr className="border-slate-200" />

            {/* All 6 KYC Documents */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-slate-500" />
                  <span>KYC Verification (DL, PAN, Aadhaar, RC, Insurance, Live Selfie)</span>
                </h4>
                <span className="text-[11px] font-mono text-slate-500 inline-flex items-center gap-1.5">
                  {loadingDocs && <Loader2 className="w-3 h-3 animate-spin text-[#E83E83]" />}
                  <span>
                    {loadingDocs
                      ? 'Loading Google Drive docs…'
                      : `${DOC_META.filter((m) => Boolean(docUrls[m.key])).length}/6 uploaded`}
                  </span>
                </span>
              </div>

              {/* Side-by-Side Document Preview + Extracted Fields & 1-Click Govt Portal Quick-Verify */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-100/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-800">
                    Side-by-Side KYC Visual &amp; Govt Portal Verification
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {lightboxDocs.map((d) => {
                      const active = activePreviewDoc?.key === d.key;
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => setActivePreviewKey(d.key)}
                          className={`px-2 py-1 rounded-md text-[10px] font-bold transition cursor-pointer ${
                            active
                              ? 'bg-[#111318] text-white'
                              : d.url
                              ? 'bg-white border border-slate-200 text-slate-700 hover:border-slate-400'
                              : 'bg-slate-100 text-slate-400 border border-transparent'
                          }`}
                        >
                          {d.key.toUpperCase()}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3.5 grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                  {/* Left: Uploaded Document Preview */}
                  <div className="md:col-span-5 space-y-2">
                    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden aspect-[4/3] flex items-center justify-center relative">
                      {!activePreviewUrl ? (
                        <div className="text-center p-4 text-[11px] text-slate-400 space-y-1">
                          <FileText className="w-6 h-6 mx-auto opacity-50" />
                          <div>{activePreviewDoc?.label || 'Document'} not uploaded</div>
                        </div>
                      ) : activePreviewIsPdf ? (
                        <div className="text-center p-4 space-y-2">
                          <FileText className="w-8 h-8 mx-auto text-slate-500" />
                          <div className="text-[11px] font-semibold text-slate-700">
                            {activePreviewDoc?.label} (PDF)
                          </div>
                          <button
                            type="button"
                            onClick={() => openLightboxFor(activePreviewDoc?.key || null)}
                            className="px-3 py-1.5 rounded-lg bg-[#111318] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Open Full Preview
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openLightboxFor(activePreviewDoc?.key || null)}
                          className="w-full h-full cursor-zoom-in group relative"
                          title="Click to zoom & rotate"
                        >
                          <img
                            src={activePreviewUrl}
                            alt={activePreviewDoc?.label || 'Uploaded KYC document'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain bg-slate-950/5"
                          />
                          <span className="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-black/75 text-white text-[10px] font-semibold inline-flex items-center gap-1 opacity-90 group-hover:opacity-100">
                            <Eye className="w-3 h-3" />
                            Zoom
                          </span>
                        </button>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600 px-0.5">
                      <span className="font-semibold truncate">{activePreviewDoc?.label}</span>
                      {activePreviewUrl && (
                        <button
                          type="button"
                          onClick={() => openLightboxFor(activePreviewDoc?.key || null)}
                          className="text-[#E83E83] hover:underline font-semibold cursor-pointer shrink-0"
                        >
                          Full View
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Right: Extracted Fields + Copy + Direct Govt Portal Verify Links */}
                  <div className="md:col-span-7 space-y-2.5">
                    {/* Identity Row: Name & DOB */}
                    <div className="grid grid-cols-2 gap-2.5 p-2.5 rounded-lg bg-white border border-slate-200">
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Name
                        </div>
                        <div className="text-xs font-bold text-slate-900 mt-0.5 truncate">
                          {name || <span className="text-slate-400 font-normal">Not entered</span>}
                        </div>
                        {fatherName && (
                          <div className="text-[10px] text-slate-500 truncate">S/O: {fatherName}</div>
                        )}
                      </div>
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          DOB
                        </div>
                        <div className="font-mono text-xs font-bold text-slate-900 mt-0.5">
                          {dateOfBirth || <span className="text-slate-400 font-normal">Not extracted</span>}
                        </div>
                        {aadhaarLast4 && (
                          <div className="text-[10px] font-mono text-slate-500">
                            Aadhaar: •••• {aadhaarLast4}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* PAN Verification Card */}
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          PAN No
                        </div>
                        <div className="font-mono text-xs font-bold text-slate-900 mt-0.5 break-all">
                          {docNumbers.pan || <span className="text-slate-400 font-normal">Not entered</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={!docNumbers.pan}
                          onClick={() => void handleCopyValue('pan', 'PAN Number', docNumbers.pan)}
                          className="px-2 py-1 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedField === 'pan' ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3 text-slate-500" />
                          )}
                          <span>{copiedField === 'pan' ? 'Copied' : 'Copy'}</span>
                        </button>
                        <a
                          href={GOVT_KYC_PORTAL_URLS.pan}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <span>Verify on Govt Portal</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    {/* Driving Licence Verification Card */}
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          DL No
                        </div>
                        <div className="font-mono text-xs font-bold text-slate-900 mt-0.5 break-all">
                          {docNumbers.dl || <span className="text-slate-400 font-normal">Not entered</span>}
                        </div>
                        {(dlExpiry || dlVehicleClasses) && (
                          <div className="text-[10px] font-mono text-slate-500">
                            {dlExpiry ? `Valid upto: ${dlExpiry}` : ''}
                            {dlExpiry && dlVehicleClasses ? ' · ' : ''}
                            {dlVehicleClasses || ''}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={!docNumbers.dl}
                          onClick={() => void handleCopyValue('dl', 'DL Number', docNumbers.dl)}
                          className="px-2 py-1 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedField === 'dl' ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3 text-slate-500" />
                          )}
                          <span>{copiedField === 'dl' ? 'Copied' : 'Copy'}</span>
                        </button>
                        <a
                          href={GOVT_KYC_PORTAL_URLS.dl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <span>Verify on Govt Portal</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    {/* Vehicle RC Verification Card */}
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          RC No &amp; RC Owner Name
                        </div>
                        <div className="font-mono text-xs font-bold text-slate-900 mt-0.5 break-all">
                          {resolvedRcNumber || <span className="text-slate-400 font-normal">Not entered</span>}
                        </div>
                        <div className="text-[10px] text-slate-600 truncate">
                          Owner: <strong>{rcOwnerName || 'Not extracted'}</strong>
                          {vehicleModel ? ` · ${vehicleModel}` : ''}
                        </div>
                        {(fitnessValidUpto || insuranceValidUpto) && (
                          <div className="text-[10px] font-mono text-slate-500">
                            {fitnessValidUpto ? `Fitness: ${fitnessValidUpto}` : ''}
                            {fitnessValidUpto && insuranceValidUpto ? ' · ' : ''}
                            {insuranceValidUpto ? `Ins: ${insuranceValidUpto}` : ''}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={!resolvedRcNumber}
                          onClick={() => void handleCopyValue('rc', 'RC Number', resolvedRcNumber)}
                          className="px-2 py-1 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-40 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedField === 'rc' ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3 text-slate-500" />
                          )}
                          <span>{copiedField === 'rc' ? 'Copied' : 'Copy'}</span>
                        </button>
                        <a
                          href={GOVT_KYC_PORTAL_URLS.rc}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <span>Verify on Govt Portal</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    {/* Bank Summary Row */}
                    <div className="p-2.5 rounded-lg bg-white border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Bank A/C &amp; IFSC
                        </div>
                        <div className="font-mono font-bold text-slate-900 mt-0.5 break-all">
                          {accountNumber ? (
                            <>
                              {accountNumber}
                              {ifscCode ? <span className="text-slate-500 font-semibold"> · {ifscCode}</span> : null}
                            </>
                          ) : (
                            <span className="text-slate-400 font-normal">Not entered</span>
                          )}
                        </div>
                      </div>
                      {bankProofDoc && (
                        <button
                          type="button"
                          onClick={() => openLightboxFor('bank')}
                          className="px-2 py-1 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Eye className="w-3 h-3 text-slate-500" />
                          <span>Bank Proof</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                {DOC_META.map((doc) => {
                  const status = docStatuses[doc.key];
                  const rawUrl = docUrls[doc.key];
                  const url = rawUrl ? normalizeDocumentUrl(rawUrl) : '';
                  const isImage =
                    Boolean(url) &&
                    !brokenThumbs[doc.key] &&
                    !url.startsWith('data:application/pdf') &&
                    !url.toLowerCase().endsWith('.pdf');
                  const hasNumberField =
                    doc.key === 'rc' || doc.key === 'dl' || doc.key === 'pan' || doc.key === 'aadhaar';

                  return (
                    <div key={doc.key} className="p-3.5 bg-white space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            disabled={!url}
                            onClick={() => url && openLightboxFor(doc.key)}
                            className={`w-11 h-11 rounded-lg border border-slate-200 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0 ${
                              url ? 'cursor-pointer hover:ring-2 hover:ring-[#E83E83]' : 'cursor-default'
                            }`}
                            title={url ? `Zoom ${doc.label}` : 'Not Uploaded'}
                          >
                            {isImage ? (
                              <img
                                src={url}
                                alt={doc.label}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setBrokenThumbs((prev) => ({ ...prev, [doc.key]: true }))
                                }
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <FileText className="w-4 h-4 text-slate-400" />
                            )}
                          </button>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-slate-900">{doc.label}</span>
                              {!url && (
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-semibold text-slate-500">
                                  Not Uploaded
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {url
                                ? 'Document uploaded · Click Preview to inspect & zoom'
                                : 'No file uploaded by partner yet'}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {url && (
                            <button
                              type="button"
                              onClick={() => openLightboxFor(doc.key)}
                              className="px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3 text-slate-500" />
                              <span>Preview</span>
                            </button>
                          )}
                          {canEdit && (
                            <label className="px-2.5 py-1 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer">
                              {uploadingDocKey === doc.key ? (
                                <Loader2 className="w-3 h-3 animate-spin text-[#E83E83]" />
                              ) : (
                                <Upload className="w-3 h-3" />
                              )}
                              <span>
                                {uploadingDocKey === doc.key
                                  ? 'Uploading...'
                                  : url
                                  ? 'Replace'
                                  : 'Upload'}
                              </span>
                              <input
                                type="file"
                                accept="image/*,.pdf"
                                disabled={uploadingDocKey === doc.key}
                                className="hidden"
                                onChange={(e) => {
                                  void handleFileUpload(doc.key, e.target.files?.[0] || null);
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          )}
                          <select
                            disabled={!canEdit}
                            value={status}
                            onChange={(e) =>
                              setDocStatuses((prev) => ({
                                ...prev,
                                [doc.key]: e.target.value as KycDocVerificationState
                              }))
                            }
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-bold disabled:opacity-70 ${
                              status === 'verified'
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                : status === 'rejected'
                                ? 'bg-rose-50 border-rose-300 text-rose-800'
                                : 'bg-amber-50 border-amber-300 text-amber-800'
                            }`}
                          >
                            <option value="verified">Verified</option>
                            <option value="pending">Pending</option>
                            <option value="rejected">Rejected</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {hasNumberField && doc.numberLabel && (
                          <input
                            type="text"
                            disabled={!canEdit}
                            value={docNumbers[doc.key as 'rc' | 'dl' | 'pan' | 'aadhaar']}
                            onChange={(e) => {
                              if (doc.key === 'rc') {
                                const normalized = normalizeVehicleNumber(e.target.value);
                                setDocNumbers((prev) => ({ ...prev, rc: normalized }));
                                setVehicleReg(normalized);
                              } else {
                                setDocNumbers((prev) => ({
                                  ...prev,
                                  [doc.key]: e.target.value
                                }));
                              }
                            }}
                            placeholder={doc.key === 'rc' ? 'AS01DH3748' : doc.numberLabel}
                            maxLength={doc.key === 'rc' ? 12 : undefined}
                            className={`px-2.5 py-1.5 rounded-lg border bg-slate-50 font-mono text-[11px] text-slate-900 disabled:opacity-70 ${
                              doc.key === 'rc' &&
                              docNumbers.rc &&
                              !validateVehicleNumber(docNumbers.rc).valid
                                ? 'border-rose-500 uppercase'
                                : doc.key === 'rc'
                                ? 'border-slate-200 uppercase'
                                : 'border-slate-200'
                            }`}
                          />
                        )}
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={docNotes[doc.key]}
                          onChange={(e) =>
                            setDocNotes((prev) => ({ ...prev, [doc.key]: e.target.value }))
                          }
                          placeholder={
                            status === 'rejected'
                              ? 'Rejection reason (required for clarity)...'
                              : 'Verification note (optional)'
                          }
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] text-slate-900 disabled:opacity-70 ${
                            !hasNumberField ? 'sm:col-span-2' : ''
                          } ${
                            status === 'rejected'
                              ? 'border-rose-300 bg-rose-50/50'
                              : 'border-slate-200 bg-slate-50'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <hr className="border-slate-200" />

            {/* Vehicle & Fleet Details */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-slate-500" />
                <span>Vehicle Details (zuggi_vehicles)</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Vehicle No.</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={vehicleReg}
                    maxLength={12}
                    onChange={(e) => {
                      const normalized = normalizeVehicleNumber(e.target.value);
                      setVehicleReg(normalized);
                      setDocNumbers((prev) => ({ ...prev, rc: normalized }));
                    }}
                    placeholder="AS01DH3748"
                    className={`w-full px-3 py-2 rounded-lg border bg-white font-mono uppercase text-slate-900 disabled:bg-slate-100 ${
                      vehicleReg && !validateVehicleNumber(vehicleReg).valid
                        ? 'border-rose-500'
                        : 'border-slate-300'
                    }`}
                  />
                  {vehicleReg && !validateVehicleNumber(vehicleReg).valid && (
                    <p className="mt-1 text-[10px] font-medium text-rose-600">
                      {validateVehicleNumber(vehicleReg).error}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Category</label>
                  <select
                    disabled={!canEdit}
                    value={vehicleCategory}
                    onChange={(e) => setVehicleCategory(e.target.value as VehicleCategoryType)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                  >
                    {VEHICLE_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.capacityTonnes}T)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Capacity (Tons)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    disabled={!canEdit}
                    value={vehicleCapacityTons}
                    onChange={(e) => setVehicleCapacityTons(e.target.value)}
                    placeholder="7"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono tabular-nums text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Model Name</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    placeholder="Eicher Pro 2059"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Body Type</label>
                  <select
                    disabled={!canEdit}
                    value={vehicleBodyType}
                    onChange={(e) => setVehicleBodyType(e.target.value as CommercialVehicle['bodyType'])}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                  >
                    <option value="open">Open Body</option>
                    <option value="closed_container">Closed Container</option>
                    <option value="tarpaulin">Tarpaulin Covered</option>
                    <option value="flatbed">Flatbed</option>
                    <option value="refrigerated">Refrigerated</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Permit</label>
                  <select
                    disabled={!canEdit}
                    value={vehiclePermit}
                    onChange={(e) => setVehiclePermit(e.target.value as CommercialVehicle['permitType'])}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                  >
                    <option value="all_northeast">All Northeast</option>
                    <option value="state">State Permit</option>
                    <option value="national">National Permit</option>
                  </select>
                </div>
              </div>
              {(vehicle?.insuranceUrl || vehicle?.fitnessUrl) && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {vehicle?.insuranceUrl && (
                    <button
                      type="button"
                      onClick={() => openLightboxFor('insurance')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-slate-500" />
                      <span>View Insurance Doc</span>
                    </button>
                  )}
                  {vehicle?.fitnessUrl && (
                    <button
                      type="button"
                      onClick={() => openLightboxFor('fitness')}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-slate-500" />
                      <span>View Fitness Doc</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <hr className="border-slate-200" />

            {/* Bank Account & UPI */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-500" />
                <span>Partner Profile &amp; Bank / UPI Settlement Account</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Partner Name</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Mobile No</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Account Holder Name</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={accountHolderName}
                    onChange={(e) => setAccountHolderName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Bank Name</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="State Bank of India"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">Account Number</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">IFSC Code</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                    placeholder="SBIN0001234"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono uppercase text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">UPI ID</label>
                  <input
                    type="text"
                    disabled={!canEdit}
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    placeholder="partner@okaxis"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>
          </form>

          {/* Overall KYC Decision & Save Footer */}
          <div className="px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 space-y-3 shrink-0">
            {showRejectPrompt && canEdit && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-rose-900">
                    Mandatory KYC Rejection Reason (shown directly to the partner)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowRejectPrompt(false)}
                    className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    ref={rejectInputRef}
                    type="text"
                    value={rejectDraftReason}
                    onChange={(e) => {
                      setRejectDraftReason(e.target.value);
                      setStatusReason(e.target.value);
                    }}
                    placeholder="e.g. Blurry DL photo, Aadhaar number mismatch, or unclear live selfie..."
                    className="flex-1 px-3 py-2 rounded-lg border border-rose-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-rose-500"
                  />
                  <button
                    type="button"
                    disabled={saving || rejectDraftReason.trim().length < 3}
                    onClick={() => void persistPartnerKyc('reject', rejectDraftReason)}
                    className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {savingMode === 'reject' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5" />
                    )}
                    <span>Confirm Reject KYC</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Close
                </button>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void persistPartnerKyc('hold_toggle')}
                      className={`px-3 py-2 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                        isCurrentlyHeldOrSuspended
                          ? 'border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800'
                          : 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800'
                      }`}
                    >
                      {savingMode === 'hold_toggle' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : isCurrentlyHeldOrSuspended ? (
                        <PlayCircle className="w-3.5 h-3.5" />
                      ) : (
                        <PauseCircle className="w-3.5 h-3.5" />
                      )}
                      <span>{isCurrentlyHeldOrSuspended ? 'Lift Hold / Reactivate' : 'Hold / Suspend'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setShowRejectPrompt(true);
                        setTimeout(() => rejectInputRef.current?.focus(), 40);
                      }}
                      className="px-3 py-2 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 disabled:opacity-50 text-rose-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Reject KYC</span>
                    </button>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!canEdit || saving}
                  onClick={(e) => void handleSave(e as any)}
                  className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {savingMode === 'save' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>Save Changes</span>
                </button>
                {canEdit && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void persistPartnerKyc('approve')}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    {savingMode === 'approve' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4" />
                    )}
                    <span>Approve &amp; Verify Partner</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      <DocumentLightboxModal
        isOpen={lightboxOpen}
        title={`${partner.name || displayPartnerId} (${displayPartnerId}) — KYC Documents`}
        subtitle={`${partner.phone}${vehicleReg ? ` · ${vehicleReg}` : ''}`}
        selfieUrl={docUrls.selfie ? normalizeDocumentUrl(docUrls.selfie) : null}
        documents={lightboxDocs}
        initialDocKey={lightboxInitialKey}
        kycNumbers={{
          partnerName: name,
          dateOfBirth,
          fatherName,
          dl: docNumbers.dl,
          dlExpiry,
          dlVehicleClasses,
          pan: docNumbers.pan,
          aadhaar: aadhaarLast4 ? `XXXX XXXX ${aadhaarLast4}` : docNumbers.aadhaar,
          rc: vehicleReg || docNumbers.rc,
          rcOwnerName,
          bankAccount: accountNumber,
          ifsc: ifscCode
        }}
        onClose={() => setLightboxOpen(false)}
        onApprove={canEdit ? () => persistPartnerKyc('approve') : undefined}
        onReject={canEdit ? (reason) => persistPartnerKyc('reject', reason) : undefined}
        busy={saving}
      />
    </>
  );
};
