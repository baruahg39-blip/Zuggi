import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Clock,
  CreditCard,
  FileCheck2,
  FileSignature,
  FileText,
  FolderOpen,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Truck,
  Upload,
  UserCheck,
  X
} from 'lucide-react';
import type { CommercialVehicle, KycExtractedDocumentFields, User, VehicleCategoryType } from '../../types';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import {
  compressImageToJpegDataUrl,
  sanitizeOversizedImagesInRecord,
  uploadToGoogleDrive
} from '../../services/driveUpload';
import { kycClient, type KycExtractDocumentResponse, type KycOcrDocumentType } from '../../services/kycClient';
import { showToast } from '../shared/Toast';
import {
  PARTNER_OPERATING_HUBS,
  PARTNER_POPULAR_ROUTES,
  PARTNER_VEHICLE_TYPES,
  extractPartnerKycFields,
  getPartnerSupportWhatsAppUrl,
  isPartnerKycPending,
  isPartnerKycRejected,
  isPartnerKycVerified,
  resolveDisplayPartnerId,
  shouldGatePartnerOnboarding
} from '../../utils/partnerOnboarding';
import {
  type DevicePermissionState,
  getDevicePermissionsSnapshot,
  hasAcknowledgedPartnerPermissions,
  markPartnerPermissionsAcknowledged,
  requestCameraPermission,
  requestLocationPermission,
  requestNotificationPermission
} from '../../utils/devicePermissions';
import { formatIstDateTime } from '../../utils/dateTime';
import {
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../../utils/vehicleNumber';

interface PartnerOnboardingWizardProps {
  currentUser: User;
  onVerifiedUnlocked: (updatedUser: User) => void;
  onOpenSupport?: () => void;
}

const AGREEMENT_VERSION = 'v1.0';

const STEP_META = [
  { num: 1, title: 'Basic & Operating Hub', short: 'Location', desc: 'Name, hub city & routes' },
  { num: 2, title: 'Identity KYC', short: 'Identity', desc: 'PAN, Aadhaar & Driving License' },
  { num: 3, title: 'Vehicle & Documents', short: 'Vehicle', desc: 'Truck specs, RC, Insurance & Fitness' },
  { num: 4, title: 'Live Selfie Verification', short: 'Selfie', desc: 'Clear portrait for driver match' },
  { num: 5, title: 'Bank & Payout Account', short: 'Bank', desc: 'Direct settlement & UPI details' },
  { num: 6, title: 'Partner Agreement & T&C', short: 'Agreement', desc: 'Digital service & commission terms' }
] as const;

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.left = '-9999px';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export const PartnerOnboardingWizard: React.FC<PartnerOnboardingWizardProps> = ({
  currentUser,
  onVerifiedUnlocked,
  onOpenSupport
}) => {
  const [liveUser, setLiveUser] = useState<User>(currentUser);
  const [existingVehicle, setExistingVehicle] = useState<CommercialVehicle | null>(() => {
    const all = logisticsStore.getVehicles();
    return all.find((v) => v.ownerId === currentUser.id || v.assignedDriverId === currentUser.id) || null;
  });

  const partnerCode = useMemo(() => resolveDisplayPartnerId(liveUser), [liveUser]);
  const isRejected = isPartnerKycRejected(liveUser);
  const isPendingReview = isPartnerKycPending(liveUser);

  // Pre-onboarding Swiggy/Shipsy-style Device Permissions Gate (shown before Step 1 if not yet acknowledged)
  const [showPermissionsGate, setShowPermissionsGate] = useState<boolean>(() => {
    const normalizedKyc = String(liveUser.kycStatus || liveUser.kyc_status || '').trim().toUpperCase();
    const isUnverifiedOrNotStarted =
      !liveUser.onboardingCompleted || normalizedKyc === 'UNVERIFIED' || normalizedKyc === 'NOT_STARTED';
    if (isPendingReview && !isUnverifiedOrNotStarted) return false;
    if (liveUser.onboardingCompleted && !isRejected && !isUnverifiedOrNotStarted) return false;
    if (liveUser.devicePermissions?.acknowledged) return false;
    return !hasAcknowledgedPartnerPermissions(liveUser.id);
  });
  const [permLocation, setPermLocation] = useState<DevicePermissionState>(
    liveUser.devicePermissions?.location || 'prompt'
  );
  const [permCamera, setPermCamera] = useState<DevicePermissionState>(
    liveUser.devicePermissions?.camera || 'prompt'
  );
  const [permNotifications, setPermNotifications] = useState<DevicePermissionState>(
    liveUser.devicePermissions?.notifications || 'prompt'
  );
  const [requestingPermissions, setRequestingPermissions] = useState<boolean>(false);
  const [showPermissionStatusPanel, setShowPermissionStatusPanel] = useState<boolean>(false);

  // Allow switching from Pending / Rejected status view into the editable 6-step wizard
  const [isEditingWizard, setIsEditingWizard] = useState<boolean>(() => !liveUser.onboardingCompleted);
  const [step, setStep] = useState<number>(() => {
    const saved = Number(liveUser.onboardingStep || 1);
    return saved >= 1 && saved <= 6 ? saved : 1;
  });

  // Step 1: Basic & Operating Location
  const [fullName, setFullName] = useState<string>(liveUser.name || '');
  const initialIsPresetHub = PARTNER_OPERATING_HUBS.includes(liveUser.city as any);
  const [hubSelection, setHubSelection] = useState<string>(
    initialIsPresetHub ? liveUser.city : liveUser.city ? 'Other' : 'Guwahati'
  );
  const [customCity, setCustomCity] = useState<string>(initialIsPresetHub ? '' : liveUser.city || '');
  const [preferredRoutes, setPreferredRoutes] = useState<string[]>(
    Array.isArray(liveUser.preferredRoutes) && liveUser.preferredRoutes.length > 0
      ? liveUser.preferredRoutes
      : ['Guwahati ↔ Dibrugarh']
  );
  const [customRouteInput, setCustomRouteInput] = useState<string>('');

  // Step 2: Identity KYC (resolved cleanly across canonical & fallback keys)
  const initialKyc = extractPartnerKycFields(liveUser, existingVehicle);
  const [panNumber, setPanNumber] = useState<string>(initialKyc.pan);
  const [panUrl, setPanUrl] = useState<string>(initialKyc.panUrl);
  const [dateOfBirth, setDateOfBirth] = useState<string>(
    liveUser.dateOfBirth ||
      liveUser.kycExtractedData?.pan?.dateOfBirth ||
      liveUser.kycExtractedData?.dl?.dateOfBirth ||
      ''
  );
  const [fatherName, setFatherName] = useState<string>(
    liveUser.fatherName || liveUser.kycExtractedData?.pan?.fatherName || ''
  );
  const [aadhaarNumber, setAadhaarNumber] = useState<string>(initialKyc.aadhaarNumber);
  const [aadhaarLast4, setAadhaarLast4] = useState<string>(
    liveUser.aadhaarLast4 || liveUser.kycExtractedData?.aadhaar?.aadhaarLast4 || ''
  );
  const [aadhaarUrl, setAadhaarUrl] = useState<string>(initialKyc.aadhaarUrl);
  const [dlNumber, setDlNumber] = useState<string>(initialKyc.dlNumber);
  const [dlExpiry, setDlExpiry] = useState<string>(initialKyc.dlExpiry);
  const [dlVehicleClasses, setDlVehicleClasses] = useState<string>(
    liveUser.dlVehicleClasses || liveUser.kycExtractedData?.dl?.vehicleClasses || ''
  );
  const [dlUrl, setDlUrl] = useState<string>(initialKyc.dlUrl);

  // Step 3: Vehicle Details & Documents
  const [vehicleNumber, setVehicleNumber] = useState<string>(
    normalizeVehicleNumber(
      existingVehicle?.vehicleNumber || existingVehicle?.registrationNumber || initialKyc.rcNumber || ''
    )
  );
  const [rcOwnerName, setRcOwnerName] = useState<string>(
    existingVehicle?.ownerNameOnRc || liveUser.kycExtractedData?.rc?.ownerName || ''
  );
  const [vehicleModel, setVehicleModel] = useState<string>(
    existingVehicle?.modelName || liveUser.kycExtractedData?.rc?.vehicleModel || ''
  );
  const [vehicleClass, setVehicleClass] = useState<string>(
    existingVehicle?.vehicleClass || liveUser.kycExtractedData?.rc?.vehicleClass || ''
  );
  const [rcFuelType, setRcFuelType] = useState<string>(
    liveUser.kycExtractedData?.rc?.fuelType || existingVehicle?.fuelType || ''
  );
  const [fitnessValidUpto, setFitnessValidUpto] = useState<string>(
    existingVehicle?.fitnessValidUpto || liveUser.kycExtractedData?.rc?.fitnessValidUpto || ''
  );
  const [insuranceValidUpto, setInsuranceValidUpto] = useState<string>(
    existingVehicle?.insuranceValidUpto || liveUser.kycExtractedData?.rc?.insuranceValidUpto || ''
  );
  const [vehicleTypeLabel, setVehicleTypeLabel] = useState<string>(() => {
    if (existingVehicle?.vehicleTypeLabel) return existingVehicle.vehicleTypeLabel;
    const match = PARTNER_VEHICLE_TYPES.find((t) => t.category === existingVehicle?.category);
    return match?.label || '17ft';
  });
  const [capacityTons, setCapacityTons] = useState<string>(() => {
    if (existingVehicle?.capacityTons) return String(existingVehicle.capacityTons);
    if (existingVehicle?.capacityKg) return String(Number((existingVehicle.capacityKg / 1000).toFixed(1)));
    return '6.5';
  });
  const [rcUrl, setRcUrl] = useState<string>(existingVehicle?.rcUrl || liveUser.rcUrl || '');
  const [insuranceUrl, setInsuranceUrl] = useState<string>(existingVehicle?.insuranceUrl || liveUser.insuranceUrl || '');
  const [fitnessUrl, setFitnessUrl] = useState<string>(existingVehicle?.fitnessUrl || liveUser.fitnessUrl || '');

  // Step 4: Live Selfie Verification
  const [selfieUrl, setSelfieUrl] = useState<string>(liveUser.selfieUrl || '');
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const selfieBase64Ref = useRef<string>('');
  const idPhotoByDocRef = useRef<{ dl?: string; pan?: string; aadhaar?: string }>({});

  // Step 5: Bank Account & Payout Details
  const [bankProofUrl, setBankProofUrl] = useState<string>(liveUser.bankProofUrl || '');
  const [accountHolderName, setAccountHolderName] = useState<string>(
    liveUser.bankDetails?.accountHolderName || liveUser.name || ''
  );
  const [accountNumber, setAccountNumber] = useState<string>(
    liveUser.bankDetails?.accountNumber && !liveUser.bankDetails.accountNumber.includes('*')
      ? liveUser.bankDetails.accountNumber
      : ''
  );
  const [confirmAccountNumber, setConfirmAccountNumber] = useState<string>(
    liveUser.bankDetails?.accountNumber && !liveUser.bankDetails.accountNumber.includes('*')
      ? liveUser.bankDetails.accountNumber
      : ''
  );
  const [ifscCode, setIfscCode] = useState<string>(liveUser.bankDetails?.ifscCode || '');
  const [bankName, setBankName] = useState<string>(liveUser.bankDetails?.bankName || '');
  const [upiId, setUpiId] = useState<string>(liveUser.bankDetails?.upiId || '');

  // Step 6: Partner Service Agreement & T&C Digital Acceptance
  const [acceptedTermsAndPrivacy, setAcceptedTermsAndPrivacy] = useState<boolean>(
    Boolean(liveUser.agreementAccepted)
  );
  const [acceptedCommissionAndPod, setAcceptedCommissionAndPod] = useState<boolean>(
    Boolean(liveUser.agreementAccepted)
  );

  // AI Document OCR Auto-Fill State
  const [kycExtractedData, setKycExtractedData] = useState<KycExtractedDocumentFields>(
    liveUser.kycExtractedData || {}
  );
  const [scanningField, setScanningField] = useState<string | null>(null);
  const [autoFilledDocs, setAutoFilledDocs] = useState<Record<string, boolean>>({});
  const [scanWarnings, setScanWarnings] = useState<Record<string, string>>({});

  // UI & Save States
  const [savingStep, setSavingStep] = useState<boolean>(false);
  const isSavingRef = useRef<boolean>(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<boolean>(false);
  const [stepError, setStepError] = useState<string>('');

  // On-demand fetch of partner's own Google Drive KYC document URLs when opening onboarding
  useEffect(() => {
    if (!liveUser?.id) return;
    let cancelled = false;

    const hydrateOwnKycDocs = async () => {
      const [userRes, vehRes] = await Promise.all([
        zuggiOpsClient.fetchUserKycDocuments(liveUser.id),
        existingVehicle?.id
          ? zuggiOpsClient.fetchVehicleKycDocuments(existingVehicle.id)
          : Promise.resolve(null)
      ]);
      if (cancelled) return;

      if (userRes?.success) {
        const docs = userRes.documents || {};
        const meta = userRes.kycMeta || {};
        if (docs.panUrl) setPanUrl((prev) => prev || docs.panUrl || '');
        if (docs.aadhaarUrl) setAadhaarUrl((prev) => prev || docs.aadhaarUrl || '');
        if (docs.dlUrl) setDlUrl((prev) => prev || docs.dlUrl || '');
        if (docs.selfieUrl) setSelfieUrl((prev) => prev || docs.selfieUrl || '');
        if (docs.bankProofUrl) setBankProofUrl((prev) => prev || docs.bankProofUrl || '');
        if (meta.pan) setPanNumber((prev) => prev || meta.pan || '');
        if (meta.aadhaarNumber) setAadhaarNumber((prev) => prev || meta.aadhaarNumber || '');
        if (meta.aadhaarLast4) setAadhaarLast4((prev) => prev || meta.aadhaarLast4 || '');
        if (meta.dlNumber) setDlNumber((prev) => prev || meta.dlNumber || '');
        if (meta.dlExpiry) setDlExpiry((prev) => prev || meta.dlExpiry || '');
        if (meta.dateOfBirth) setDateOfBirth((prev) => prev || meta.dateOfBirth || '');
        if (meta.fatherName) setFatherName((prev) => prev || meta.fatherName || '');
        if (meta.dlVehicleClasses) setDlVehicleClasses((prev) => prev || meta.dlVehicleClasses || '');
        if (meta.rcNumber) setVehicleNumber((prev) => prev || normalizeVehicleNumber(meta.rcNumber || ''));
        if (meta.bankDetails) {
          if (meta.bankDetails.accountHolderName) {
            setAccountHolderName((prev) => prev || meta.bankDetails?.accountHolderName || '');
          }
          if (meta.bankDetails.bankName) {
            setBankName((prev) => prev || meta.bankDetails?.bankName || '');
          }
          if (meta.bankDetails.ifscCode) {
            setIfscCode((prev) => prev || meta.bankDetails?.ifscCode || '');
          }
          if (meta.bankDetails.upiId) {
            setUpiId((prev) => prev || meta.bankDetails?.upiId || '');
          }
        }
      }

      if (vehRes && vehRes.success) {
        const vDocs = vehRes.documents || {};
        const vMeta = vehRes.vehicleMeta || {};
        if (vDocs.rcUrl) setRcUrl((prev) => prev || vDocs.rcUrl || '');
        if (vDocs.insuranceUrl) setInsuranceUrl((prev) => prev || vDocs.insuranceUrl || '');
        if (vDocs.fitnessUrl) setFitnessUrl((prev) => prev || vDocs.fitnessUrl || '');
        if (vMeta.ownerNameOnRc) setRcOwnerName((prev) => prev || vMeta.ownerNameOnRc || '');
        if (vMeta.modelName) setVehicleModel((prev) => prev || vMeta.modelName || '');
        if (vMeta.fitnessValidUpto) setFitnessValidUpto((prev) => prev || vMeta.fitnessValidUpto || '');
        if (vMeta.insuranceValidUpto) setInsuranceValidUpto((prev) => prev || vMeta.insuranceValidUpto || '');
      }
    };

    void hydrateOwnKycDocs();
    return () => {
      cancelled = true;
    };
  }, [liveUser?.id, existingVehicle?.id]);
  const hydratedOnceRef = useRef<boolean>(false);

  // Read live browser/TWA permission snapshot on mount and when permissions gate opens
  useEffect(() => {
    let mounted = true;
    const refreshPermSnapshot = async () => {
      const snap = await getDevicePermissionsSnapshot();
      if (!mounted) return;
      setPermLocation(snap.location);
      setPermCamera(snap.camera);
      setPermNotifications(snap.notifications);
    };
    void refreshPermSnapshot();
    const onFocus = () => void refreshPermSnapshot();
    window.addEventListener('focus', onFocus);
    return () => {
      mounted = false;
      window.removeEventListener('focus', onFocus);
    };
  }, [showPermissionsGate]);

  // Stop live webcam stream cleanly on unmount or step change
  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  useEffect(() => {
    if (step !== 4) stopCamera();
  }, [step]);

  // Ensure Partner ID (`ZUG-PRT-XXXX`) is persisted immediately on first load if missing
  useEffect(() => {
    if (liveUser.partnerCode) return;
    const assignedCode = resolveDisplayPartnerId(liveUser);
    const updated: User = {
      ...liveUser,
      partnerCode: assignedCode
    };
    setLiveUser(updated);
    logisticsStore.setCurrentUser(updated);
    void logisticsStore.saveUserAndSync(updated, { silent: true });
  }, [liveUser.id, liveUser.partnerCode]);

  // Hydrate latest onboarding + KYC status from server on mount and subscribe to store updates
  useEffect(() => {
    let active = true;
    const syncFromStore = () => {
      if (!active) return;
      const fresh = logisticsStore.getCurrentUser() || logisticsStore.getUserById(currentUser.id) || currentUser;
      setLiveUser(fresh);
      if (!shouldGatePartnerOnboarding(fresh)) {
        onVerifiedUnlocked(fresh);
        return;
      }
      const veh =
        logisticsStore
          .getVehicles()
          .find((v) => v.ownerId === fresh.id || v.assignedDriverId === fresh.id) || null;
      if (veh) setExistingVehicle(veh);
    };

    const hydrateLiveStatus = async () => {
      const status = await logisticsStore.refreshPartnerVerificationStatus(currentUser);
      if (!active) return;
      const fresh = logisticsStore.getCurrentUser() || currentUser;
      setLiveUser(fresh);
      if ((status.isVerified && fresh.onboardingCompleted !== false) || !shouldGatePartnerOnboarding(fresh)) {
        onVerifiedUnlocked(fresh);
        return;
      }

      if (!hydratedOnceRef.current) {
        hydratedOnceRef.current = true;
        if (fresh.name) setFullName((prev) => prev || fresh.name);
        if (fresh.city) {
          if (PARTNER_OPERATING_HUBS.includes(fresh.city as any)) {
            setHubSelection(fresh.city);
          } else {
            setHubSelection('Other');
            setCustomCity(fresh.city);
          }
        }
        if (Array.isArray(fresh.preferredRoutes) && fresh.preferredRoutes.length > 0) {
          setPreferredRoutes(fresh.preferredRoutes);
        }
        const freshKyc = extractPartnerKycFields(fresh);
        if (freshKyc.pan) setPanNumber((prev) => prev || freshKyc.pan);
        if (freshKyc.panUrl) setPanUrl((prev) => prev || freshKyc.panUrl);
        if (freshKyc.aadhaarNumber) setAadhaarNumber((prev) => prev || freshKyc.aadhaarNumber);
        if (freshKyc.aadhaarUrl) setAadhaarUrl((prev) => prev || freshKyc.aadhaarUrl);
        if (freshKyc.dlNumber) setDlNumber((prev) => prev || freshKyc.dlNumber);
        if (freshKyc.dlExpiry) setDlExpiry((prev) => prev || freshKyc.dlExpiry);
        if (freshKyc.dlUrl) setDlUrl((prev) => prev || freshKyc.dlUrl);
        if (freshKyc.selfieUrl) setSelfieUrl((prev) => prev || freshKyc.selfieUrl);
        if (fresh.bankDetails) {
          if (fresh.bankDetails.accountHolderName) {
            setAccountHolderName((prev) => prev || fresh.bankDetails?.accountHolderName || '');
          }
          if (fresh.bankDetails.bankName) setBankName((prev) => prev || fresh.bankDetails?.bankName || '');
          if (fresh.bankDetails.ifscCode) setIfscCode((prev) => prev || fresh.bankDetails?.ifscCode || '');
          if (fresh.bankDetails.upiId) setUpiId((prev) => prev || fresh.bankDetails?.upiId || '');
          if (fresh.bankDetails.accountNumber && !fresh.bankDetails.accountNumber.includes('*')) {
            setAccountNumber((prev) => prev || fresh.bankDetails?.accountNumber || '');
            setConfirmAccountNumber((prev) => prev || fresh.bankDetails?.accountNumber || '');
          }
        }
        const veh =
          logisticsStore
            .getVehicles()
            .find((v) => v.ownerId === fresh.id || v.assignedDriverId === fresh.id) || null;
        if (veh) {
          setExistingVehicle(veh);
          setVehicleNumber((prev) => prev || normalizeVehicleNumber(veh.vehicleNumber || veh.registrationNumber || ''));
          if (veh.vehicleTypeLabel) setVehicleTypeLabel(veh.vehicleTypeLabel);
          if (veh.capacityTons) setCapacityTons(String(veh.capacityTons));
          if (veh.rcUrl) setRcUrl((prev) => prev || veh.rcUrl || '');
          if (veh.insuranceUrl) setInsuranceUrl((prev) => prev || veh.insuranceUrl || '');
          if (veh.fitnessUrl) setFitnessUrl((prev) => prev || veh.fitnessUrl || '');
        }
        if (fresh.devicePermissions?.acknowledged) {
          setShowPermissionsGate(false);
        }
        if (fresh.agreementAccepted) {
          setAcceptedTermsAndPrivacy(true);
          setAcceptedCommissionAndPod(true);
        }
        if (fresh.onboardingCompleted && !isPartnerKycRejected(fresh)) {
          setIsEditingWizard(false);
        } else if (isPartnerKycRejected(fresh)) {
          setIsEditingWizard(false);
        }
      }
    };

    void hydrateLiveStatus();
    const unsub = logisticsStore.subscribe(syncFromStore);
    // Gentle background verification polling when waiting for Admin approval
    const pollInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void logisticsStore.refreshPartnerVerificationStatus(currentUser).then((res) => {
          if (!active) return;
          const updated = logisticsStore.getCurrentUser();
          if (updated && ((res.isVerified && updated.onboardingCompleted !== false) || !shouldGatePartnerOnboarding(updated))) {
            showToast('Your Partner KYC is Verified! Full Load Board access unlocked.', 'success');
            onVerifiedUnlocked(updated);
          }
        });
      }
    }, 20000);

    return () => {
      active = false;
      unsub();
      window.clearInterval(pollInterval);
    };
  }, [currentUser.id]);

  const handleCopyPartnerId = async () => {
    const ok = await copyText(partnerCode);
    if (ok) {
      setCopiedId(true);
      showToast(`Partner ID ${partnerCode} copied.`, 'success');
      setTimeout(() => setCopiedId(false), 2000);
    }
  };

  const persistDevicePermissionsToProfile = async (
    nextLoc: DevicePermissionState,
    nextCam: DevicePermissionState,
    nextNotif: DevicePermissionState,
    acknowledged: boolean
  ) => {
    const nextPermissions = {
      location: nextLoc,
      camera: nextCam,
      notifications: nextNotif,
      acknowledged,
      updatedAt: new Date().toISOString()
    };
    const updated: User = {
      ...liveUser,
      partnerCode,
      devicePermissions: nextPermissions
    };
    setLiveUser(updated);
    logisticsStore.setCurrentUser(updated);
    if (acknowledged) {
      markPartnerPermissionsAcknowledged(liveUser.id);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('zuggi-permissions-updated'));
      }
    }
    await logisticsStore.saveUserAndSync(updated, { silent: true });
  };

  const handleGrantAllPermissionsAndContinue = async () => {
    if (requestingPermissions) return;
    setRequestingPermissions(true);
    try {
      let nextLoc: DevicePermissionState = permLocation;
      let nextCam: DevicePermissionState = permCamera;
      let nextNotif: DevicePermissionState = permNotifications;

      // 1. Trigger Geolocation permission (navigator.geolocation.getCurrentPosition)
      try {
        const locRes = await requestLocationPermission();
        nextLoc = locRes.status;
        setPermLocation(nextLoc);
      } catch {
        nextLoc = permLocation;
      }

      // 2. Trigger Notifications permission (Notification.requestPermission)
      try {
        const notifRes = await requestNotificationPermission();
        nextNotif = notifRes.status;
        setPermNotifications(nextNotif);
      } catch {
        nextNotif = permNotifications;
      }

      // 3. Check/request Camera permission gracefully (never blocks continuation if desktop/iframe blocks it)
      try {
        const camRes = await requestCameraPermission();
        nextCam = camRes.status;
        setPermCamera(nextCam);
      } catch {
        const snap = await getDevicePermissionsSnapshot();
        nextCam = snap.camera;
        setPermCamera(nextCam);
      }

      await persistDevicePermissionsToProfile(nextLoc, nextCam, nextNotif, true);

      const grantedCount = [nextLoc, nextCam, nextNotif].filter((s) => s === 'granted').length;
      if (grantedCount === 3) {
        showToast('All essential permissions granted! Starting onboarding.', 'success');
      } else {
        showToast('Permission preferences recorded. You can update blocked permissions anytime.', 'info');
      }
      setShowPermissionsGate(false);
    } finally {
      setRequestingPermissions(false);
    }
  };

  const handleSinglePermissionRequest = async (type: 'location' | 'camera' | 'notifications') => {
    if (requestingPermissions) return;
    setRequestingPermissions(true);
    try {
      let nextLoc = permLocation;
      let nextCam = permCamera;
      let nextNotif = permNotifications;

      if (type === 'location') {
        const res = await requestLocationPermission();
        nextLoc = res.status;
        setPermLocation(nextLoc);
        showToast(
          res.status === 'granted' ? 'Location access enabled.' : res.error || 'Location permission not granted.',
          res.status === 'granted' ? 'success' : 'info'
        );
      } else if (type === 'camera') {
        const res = await requestCameraPermission();
        nextCam = res.status;
        setPermCamera(nextCam);
        showToast(
          res.status === 'granted' ? 'Camera access enabled.' : res.error || 'Camera permission not granted.',
          res.status === 'granted' ? 'success' : 'info'
        );
      } else {
        const res = await requestNotificationPermission();
        nextNotif = res.status;
        setPermNotifications(nextNotif);
        showToast(
          res.status === 'granted'
            ? 'Notification alerts enabled.'
            : res.error || 'Notification permission not granted.',
          res.status === 'granted' ? 'success' : 'info'
        );
      }

      await persistDevicePermissionsToProfile(
        nextLoc,
        nextCam,
        nextNotif,
        Boolean(liveUser.devicePermissions?.acknowledged || !showPermissionsGate)
      );
    } finally {
      setRequestingPermissions(false);
    }
  };

  const handleContinuePermissionsLater = async () => {
    if (requestingPermissions) return;
    setRequestingPermissions(true);
    try {
      const snap = await getDevicePermissionsSnapshot();
      setPermLocation(snap.location);
      setPermCamera(snap.camera);
      setPermNotifications(snap.notifications);
      await persistDevicePermissionsToProfile(snap.location, snap.camera, snap.notifications, true);
      setShowPermissionsGate(false);
    } finally {
      setRequestingPermissions(false);
    }
  };

  const handleRefreshStatus = async () => {
    if (checkingStatus) return;
    setCheckingStatus(true);
    try {
      await logisticsStore.forceLiveRefresh();
      const status = await logisticsStore.refreshPartnerVerificationStatus(liveUser);
      const fresh = logisticsStore.getCurrentUser() || liveUser;
      setLiveUser(fresh);
      if (status.isVerified || isPartnerKycVerified(fresh)) {
        showToast('Verification approved! Unlocking Partner Load Board.', 'success');
        onVerifiedUnlocked(fresh);
      } else if (isPartnerKycRejected(fresh)) {
        showToast('Your verification needs updates. Review the Admin note below.', 'error');
      } else {
        showToast('Your profile is still under review by Zuggi Operations.', 'info');
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  const DOC_FILENAME_LABEL: Record<string, string> = {
    pan: 'PAN',
    aadhaar: 'Aadhaar',
    dl: 'DL',
    rc: 'RC',
    insurance: 'Insurance',
    fitness: 'Fitness',
    bank: 'BankProof',
    selfie: 'Selfie'
  };

  const OCR_SUPPORTED_FIELDS = new Set<KycOcrDocumentType>(['pan', 'aadhaar', 'dl', 'rc', 'bank']);

  const applyExtractedOcrFields = (
    docType: KycOcrDocumentType,
    data: Record<string, string>,
    confidence?: number
  ) => {
    const scannedAt = new Date().toISOString();
    let populatedCount = 0;

    if (docType === 'pan') {
      if (data.panNumber) {
        setPanNumber(data.panNumber.toUpperCase());
        populatedCount++;
      }
      if (data.fullName) {
        setFullName(data.fullName);
        populatedCount++;
      }
      if (data.dateOfBirth) {
        setDateOfBirth(data.dateOfBirth);
        populatedCount++;
      }
      if (data.fatherName) {
        setFatherName(data.fatherName);
        populatedCount++;
      }
      setKycExtractedData((prev) => ({
        ...prev,
        pan: {
          fullName: data.fullName || prev.pan?.fullName,
          panNumber: data.panNumber || prev.pan?.panNumber,
          dateOfBirth: data.dateOfBirth || prev.pan?.dateOfBirth,
          fatherName: data.fatherName || prev.pan?.fatherName,
          confidence,
          scannedAt
        }
      }));
    } else if (docType === 'dl') {
      if (data.dlNumber) {
        setDlNumber(data.dlNumber.toUpperCase());
        populatedCount++;
      }
      if (data.validUpto) {
        setDlExpiry(data.validUpto);
        populatedCount++;
      }
      if (data.vehicleClasses) {
        setDlVehicleClasses(data.vehicleClasses);
        populatedCount++;
      }
      if (data.dateOfBirth && !dateOfBirth) {
        setDateOfBirth(data.dateOfBirth);
        populatedCount++;
      }
      if (data.fullName && !fullName.trim()) {
        setFullName(data.fullName);
        populatedCount++;
      }
      setKycExtractedData((prev) => ({
        ...prev,
        dl: {
          fullName: data.fullName || prev.dl?.fullName,
          dlNumber: data.dlNumber || prev.dl?.dlNumber,
          dateOfBirth: data.dateOfBirth || prev.dl?.dateOfBirth,
          validUpto: data.validUpto || prev.dl?.validUpto,
          vehicleClasses: data.vehicleClasses || prev.dl?.vehicleClasses,
          confidence,
          scannedAt
        }
      }));
    } else if (docType === 'rc') {
      const normalizedRcReg = data.registrationNumber ? normalizeVehicleNumber(data.registrationNumber) : '';
      if (normalizedRcReg) {
        setVehicleNumber(normalizedRcReg);
        populatedCount++;
      }
      if (data.ownerName) {
        setRcOwnerName(data.ownerName);
        populatedCount++;
      }
      if (data.vehicleModel) {
        setVehicleModel(data.vehicleModel);
        populatedCount++;
      }
      if (data.vehicleClass) {
        setVehicleClass(data.vehicleClass);
        populatedCount++;
      }
      if (data.fuelType) {
        setRcFuelType(data.fuelType);
        populatedCount++;
      }
      if (data.fitnessValidUpto) {
        setFitnessValidUpto(data.fitnessValidUpto);
        populatedCount++;
      }
      if (data.insuranceValidUpto) {
        setInsuranceValidUpto(data.insuranceValidUpto);
        populatedCount++;
      }
      setKycExtractedData((prev) => ({
        ...prev,
        rc: {
          registrationNumber: normalizedRcReg || prev.rc?.registrationNumber,
          ownerName: data.ownerName || prev.rc?.ownerName,
          vehicleModel: data.vehicleModel || prev.rc?.vehicleModel,
          vehicleClass: data.vehicleClass || prev.rc?.vehicleClass,
          fuelType: data.fuelType || prev.rc?.fuelType,
          fitnessValidUpto: data.fitnessValidUpto || prev.rc?.fitnessValidUpto,
          insuranceValidUpto: data.insuranceValidUpto || prev.rc?.insuranceValidUpto,
          confidence,
          scannedAt
        }
      }));
    } else if (docType === 'aadhaar') {
      if (data.aadhaarLast4) {
        setAadhaarLast4(data.aadhaarLast4);
        populatedCount++;
      }
      if (data.fullName && !fullName.trim()) {
        setFullName(data.fullName);
        populatedCount++;
      }
      if (data.dateOfBirth && !dateOfBirth) {
        setDateOfBirth(data.dateOfBirth);
        populatedCount++;
      }
      setKycExtractedData((prev) => ({
        ...prev,
        aadhaar: {
          fullName: data.fullName || prev.aadhaar?.fullName,
          aadhaarLast4: data.aadhaarLast4 || prev.aadhaar?.aadhaarLast4,
          dateOfBirth: data.dateOfBirth || prev.aadhaar?.dateOfBirth,
          address: data.address || prev.aadhaar?.address,
          confidence,
          scannedAt
        }
      }));
    } else if (docType === 'bank') {
      if (data.accountHolderName) {
        setAccountHolderName(data.accountHolderName);
        populatedCount++;
      }
      if (data.accountNumber) {
        setAccountNumber(data.accountNumber);
        setConfirmAccountNumber(data.accountNumber);
        populatedCount++;
      }
      if (data.ifscCode) {
        setIfscCode(data.ifscCode.toUpperCase());
        populatedCount++;
      }
      if (data.bankName) {
        setBankName(data.bankName);
        populatedCount++;
      }
      setKycExtractedData((prev) => ({
        ...prev,
        bank: {
          accountHolderName: data.accountHolderName || prev.bank?.accountHolderName,
          accountNumber: data.accountNumber || prev.bank?.accountNumber,
          ifscCode: data.ifscCode || prev.bank?.ifscCode,
          bankName: data.bankName || prev.bank?.bankName,
          confidence,
          scannedAt
        }
      }));
    }

    if (populatedCount > 0) {
      setAutoFilledDocs((prev) => ({ ...prev, [docType]: true }));
      setScanWarnings((prev) => {
        const next = { ...prev };
        delete next[docType];
        return next;
      });
    }
    return populatedCount;
  };

  const handlePhotoSelect = async (
    fieldKey: string,
    file: File | null,
    setter: (uploadedUrl: string) => void
  ) => {
    if (!file) return;
    setStepError('');
    setUploadingField(fieldKey);
    const shouldScanOcr = OCR_SUPPORTED_FIELDS.has(fieldKey as KycOcrDocumentType);
    if (shouldScanOcr) {
      setScanningField(fieldKey);
      setScanWarnings((prev) => {
        const next = { ...prev };
        delete next[fieldKey];
        return next;
      });
    }

    try {
      if (file.type.startsWith('image/') && !file.type.toLowerCase().includes('svg')) {
        void compressImageToJpegDataUrl(file, {
          maxWidth: fieldKey === 'selfie' ? 1000 : 1200,
          quality: 0.78
        })
          .then((compressedDataUrl) => {
            if (fieldKey === 'selfie') {
              selfieBase64Ref.current = compressedDataUrl;
            } else if (fieldKey === 'dl' || fieldKey === 'pan' || fieldKey === 'aadhaar') {
              idPhotoByDocRef.current[fieldKey] = compressedDataUrl;
            }
          })
          .catch(() => {});
      }

      const docTag = DOC_FILENAME_LABEL[fieldKey] || fieldKey.toUpperCase();
      const fileName = `${partnerCode}_${docTag}.jpg`;

      const uploadPromise = uploadToGoogleDrive(file, {
        folder: 'Partner_KYC',
        fileName
      });

      const ocrPromise: Promise<KycExtractDocumentResponse | null> = shouldScanOcr
        ? kycClient
            .extractDocument(file, fieldKey as KycOcrDocumentType)
            .catch((): KycExtractDocumentResponse => ({
              success: false,
              documentType: fieldKey as KycOcrDocumentType,
              extractedData: {},
              confidence: 0,
              unreadable: true,
              message: 'Could not scan this photo automatically. You can re-upload a clearer photo or enter details manually.'
            }))
        : Promise.resolve(null);

      const [uploadOutcome, ocrOutcome] = await Promise.allSettled([uploadPromise, ocrPromise]);

      if (uploadOutcome.status === 'fulfilled') {
        const result = uploadOutcome.value;
        setter(result.url);
        if (!shouldScanOcr) {
          showToast(`${docTag} uploaded securely to Google Drive.`, 'success');
        }
      } else {
        const msg =
          uploadOutcome.reason?.message ||
          'Document upload to Google Drive failed. Please check your connection and try again.';
        setStepError(msg);
        showToast(msg, 'error');
      }

      if (shouldScanOcr && ocrOutcome.status === 'fulfilled' && ocrOutcome.value) {
        const res = ocrOutcome.value;
        if (res.success && res.extractedData) {
          const filled = applyExtractedOcrFields(
            fieldKey as KycOcrDocumentType,
            res.extractedData,
            res.confidence
          );
          if (filled > 0) {
            showToast(`${docTag} details auto-filled — please verify before continuing.`, 'success');
          } else {
            const msg = `${docTag} uploaded. Could not read text clearly — please fill fields manually or upload a clearer photo.`;
            setScanWarnings((prev) => ({ ...prev, [fieldKey]: msg }));
            showToast(msg, 'info');
          }
        } else {
          const warnMsg =
            res.message ||
            'Photo looks blurry or unreadable. Please re-upload a clearer, well-lit photo or enter details manually.';
          setScanWarnings((prev) => ({ ...prev, [fieldKey]: warnMsg }));
          showToast(warnMsg, 'info');
        }
      }
    } catch (err: any) {
      const msg = err?.message || 'Document upload to Google Drive failed. Please try again.';
      setStepError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingField(null);
      setScanningField(null);
    }
  };

  const startLiveCamera = async () => {
    setCameraError('');
    if (!navigator?.mediaDevices?.getUserMedia) {
      setCameraError('Live camera preview is unavailable here. Use the "Upload / Take Selfie" button below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 720 } },
        audio: false
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError('Camera permission was blocked or unavailable. Use "Upload / Take Selfie" instead.');
    }
  };

  const captureFromCamera = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    const maxDim = 1200;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const captured = canvas.toDataURL('image/jpeg', 0.75);
    selfieBase64Ref.current = captured;
    stopCamera();
    setUploadingField('selfie');
    setStepError('');
    try {
      const result = await uploadToGoogleDrive(captured, {
        folder: 'Partner_KYC',
        fileName: `${partnerCode}_Selfie.jpg`
      });
      setSelfieUrl(result.url);
      showToast('Live selfie uploaded securely to Google Drive.', 'success');
    } catch (err: any) {
      const msg =
        err?.message || 'Live selfie upload to Google Drive failed. Please check your connection and try again.';
      setCameraError(msg);
      setStepError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingField(null);
    }
  };

  const togglePreferredRoute = (route: string) => {
    setPreferredRoutes((prev) =>
      prev.includes(route) ? prev.filter((r) => r !== route) : [...prev, route]
    );
  };

  const handleAddCustomRoute = () => {
    const cleaned = customRouteInput.trim();
    if (!cleaned) return;
    if (!preferredRoutes.includes(cleaned)) {
      setPreferredRoutes((prev) => [...prev, cleaned]);
    }
    setCustomRouteInput('');
  };

  const resolvedCity = hubSelection === 'Other' ? customCity.trim() : hubSelection;

  const validateCurrentStep = (targetStep: number): string | null => {
    if (targetStep === 1) {
      if (!fullName.trim() || fullName.trim().length < 2) {
        return 'Please enter your full name as printed on your PAN / Driving License.';
      }
      if (!resolvedCity) {
        return 'Please select or enter your primary operating city/hub.';
      }
      if (preferredRoutes.length === 0) {
        return 'Select at least one preferred operating route.';
      }
    } else if (targetStep === 2) {
      const cleanPan = panNumber.trim().toUpperCase();
      if (!PAN_REGEX.test(cleanPan)) {
        return 'Enter a valid 10-character PAN number (e.g. ABCDE1234F).';
      }
      if (!panUrl) {
        return 'Please upload a clear photo of your PAN card.';
      }
      const cleanAadhaar = aadhaarNumber.replace(/\D/g, '');
      const hasValidAadhaarLast4 = /^\d{4}$/.test(aadhaarLast4.trim());
      if (cleanAadhaar.length !== 12 && !hasValidAadhaarLast4) {
        return 'Enter your 12-digit Aadhaar number or upload a clear Aadhaar photo to capture the last 4 digits.';
      }
      if (!aadhaarUrl) {
        return 'Please upload a clear photo of your Aadhaar card.';
      }
      if (dlNumber.trim().length < 6) {
        return 'Enter your Driving License (DL) number.';
      }
      if (!dlExpiry.trim()) {
        return 'Select your Driving License expiry date.';
      }
      if (!dlUrl) {
        return 'Please upload a clear photo of your Driving License.';
      }
    } else if (targetStep === 3) {
      const regValidation = validateVehicleNumber(vehicleNumber, { required: true });
      if (!regValidation.valid) {
        return regValidation.error || 'Enter a valid Vehicle Registration Number (e.g. AS01DH3748).';
      }
      const tons = parseFloat(capacityTons);
      if (!Number.isFinite(tons) || tons <= 0 || tons > 60) {
        return 'Enter a valid vehicle load capacity in tons (e.g. 6.5).';
      }
      if (!rcUrl) {
        return 'Please upload your Vehicle Registration Certificate (RC).';
      }
    } else if (targetStep === 4) {
      if (!selfieUrl) {
        return 'Please capture or upload a clear selfie to verify your identity.';
      }
    } else if (targetStep === 5) {
      if (!accountHolderName.trim()) {
        return 'Enter the Bank Account Holder Name.';
      }
      const cleanAcc = accountNumber.replace(/\s+/g, '');
      const cleanConfirm = confirmAccountNumber.replace(/\s+/g, '');
      if (cleanAcc.length < 8 || !/^\d+$/.test(cleanAcc)) {
        return 'Enter a valid numeric Bank Account Number (minimum 8 digits).';
      }
      if (cleanAcc !== cleanConfirm) {
        return 'Bank Account Number and Confirm Account Number do not match.';
      }
      const cleanIfsc = ifscCode.trim().toUpperCase();
      if (!IFSC_REGEX.test(cleanIfsc)) {
        return 'Enter a valid 11-character IFSC Code (e.g. SBIN0001234).';
      }
      if (!bankName.trim()) {
        return 'Enter your Bank Name (e.g. State Bank of India, HDFC Bank).';
      }
    } else if (targetStep === 6) {
      if (!acceptedTermsAndPrivacy || !acceptedCommissionAndPod) {
        return 'Please read and check both Partner Agreement & T&C acceptance boxes before submitting.';
      }
    }
    return null;
  };

  /**
   * Auto-saves the current step's data to `zuggi_users` (and `zuggi_vehicles` on Step 3)
   * using existing store sync methods so partners never lose progress.
   */
  const persistStepProgress = async (
    currentStepNum: number,
    isFinalSubmission: boolean
  ): Promise<boolean> => {
    if (isSavingRef.current) return false;
    setStepError('');

    const validationErr = validateCurrentStep(currentStepNum);
    if (validationErr) {
      setStepError(validationErr);
      showToast(validationErr, 'error');
      return false;
    }

    isSavingRef.current = true;
    setSavingStep(true);

    try {
      const nowIso = new Date().toISOString();
      const nextStepValue = isFinalSubmission ? 6 : Math.min(6, currentStepNum + 1);
      const cleanPan = panNumber.trim().toUpperCase();
      const cleanAadhaar = aadhaarNumber.replace(/\D/g, '');
      const cleanDl = dlNumber.trim().toUpperCase();
      const cleanReg = normalizeVehicleNumber(vehicleNumber);

      if ((currentStepNum === 3 || isFinalSubmission) && cleanReg) {
        const regCheck = validateVehicleNumber(cleanReg, { required: true });
        if (!regCheck.valid) {
          const msg = regCheck.error || 'Invalid vehicle registration number.';
          setStepError(msg);
          showToast(msg, 'error');
          return false;
        }
        const dupCheck = await logisticsStore.checkVehicleDuplicateInSupabase(
          regCheck.normalized,
          existingVehicle?.id
        );
        if (dupCheck.duplicate) {
          const msg =
            dupCheck.message ||
            `Vehicle ${regCheck.normalized} is already registered on Zuggi.`;
          setStepError(msg);
          showToast(msg, 'error');
          return false;
        }
      }
      const selectedTypeObj =
        PARTNER_VEHICLE_TYPES.find((t) => t.label === vehicleTypeLabel) || PARTNER_VEHICLE_TYPES[3];
      const parsedTons = Math.max(0.5, Number(parseFloat(capacityTons) || selectedTypeObj.defaultTons));
      const bothAgreementsChecked = acceptedTermsAndPrivacy && acceptedCommissionAndPod;

      // Build updated user payload for zuggi_users (preserving both extracted structured fields & Google Drive URLs)
      const normalizedFuel: CommercialVehicle['fuelType'] = (() => {
        const f = rcFuelType.trim().toLowerCase();
        if (f.includes('cng')) return 'cng';
        if (f.includes('ev') || f.includes('elec')) return 'ev';
        if (f.includes('petrol')) return 'petrol';
        return 'diesel';
      })();

      type VerifyMatchDecision = 'AUTO_FLAG_CLEAN' | 'MANUAL_REVIEW' | 'REUPLOAD_REQUIRED';
      type VerifyMatchMetadata = {
        decision: VerifyMatchDecision;
        flags: string[];
        hardRejectReasons: string[];
        faceMatch: {
          checked: boolean;
          isSamePerson: boolean | null;
          confidence: number | null;
          reason: string;
        } | null;
        checkedAt: string;
      };

      let verificationMatchMeta: VerifyMatchMetadata | undefined =
        (kycExtractedData as Record<string, any>)?.verificationMatch ||
        (liveUser as Record<string, any>)?.kycVerificationMatch;

      if (isFinalSubmission) {
        const fallbackVerifyMatch: VerifyMatchMetadata = {
          decision: 'MANUAL_REVIEW',
          flags: [],
          hardRejectReasons: [],
          faceMatch: null,
          checkedAt: nowIso
        };

        try {
          const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const timeoutId =
            controller && typeof window !== 'undefined'
              ? window.setTimeout(() => controller.abort(), 15000)
              : null;

          try {
            const verifyResp = await fetch('/api/kyc/verify-match', {
              method: 'POST',
              credentials: 'include',
              headers: {
                ...logisticsStore.buildAuthHeaders(true),
                'Content-Type': 'application/json',
                'X-Requested-With': 'XMLHttpRequest'
              },
              body: JSON.stringify({
                pan: {
                  panNumber: cleanPan || kycExtractedData.pan?.panNumber || '',
                  fullName: kycExtractedData.pan?.fullName || fullName.trim(),
                  dateOfBirth: kycExtractedData.pan?.dateOfBirth || dateOfBirth,
                  fatherName: fatherName.trim() || kycExtractedData.pan?.fatherName || ''
                },
                aadhaar: {
                  fullName: kycExtractedData.aadhaar?.fullName || fullName.trim(),
                  aadhaarLast4:
                    aadhaarLast4.trim() ||
                    (cleanAadhaar.length >= 4 ? cleanAadhaar.slice(-4) : kycExtractedData.aadhaar?.aadhaarLast4 || ''),
                  dateOfBirth: kycExtractedData.aadhaar?.dateOfBirth || dateOfBirth
                },
                dl: {
                  fullName: kycExtractedData.dl?.fullName || fullName.trim(),
                  dlNumber: cleanDl || kycExtractedData.dl?.dlNumber || '',
                  dateOfBirth: kycExtractedData.dl?.dateOfBirth || dateOfBirth,
                  validUpto: dlExpiry || kycExtractedData.dl?.validUpto || '',
                  vehicleClasses: dlVehicleClasses.trim() || kycExtractedData.dl?.vehicleClasses || ''
                },
                rc: {
                  registrationNumber: cleanReg || kycExtractedData.rc?.registrationNumber || '',
                  ownerName: rcOwnerName.trim() || kycExtractedData.rc?.ownerName || '',
                  fitnessValidUpto: fitnessValidUpto || kycExtractedData.rc?.fitnessValidUpto || '',
                  insuranceValidUpto: insuranceValidUpto || kycExtractedData.rc?.insuranceValidUpto || ''
                },
                ...(selfieBase64Ref.current ? { selfieBase64: selfieBase64Ref.current } : {}),
                ...((idPhotoByDocRef.current.dl || idPhotoByDocRef.current.pan || idPhotoByDocRef.current.aadhaar)
                  ? {
                      idPhotoBase64:
                        idPhotoByDocRef.current.dl || idPhotoByDocRef.current.pan || idPhotoByDocRef.current.aadhaar
                    }
                  : {})
              }),
              ...(controller ? { signal: controller.signal } : {})
            });

            const verifyJson = await verifyResp.json().catch(() => null);
            const returnedDecision = verifyJson?.decision;
            if (
              verifyResp.ok &&
              verifyJson?.success &&
              (returnedDecision === 'AUTO_FLAG_CLEAN' ||
                returnedDecision === 'MANUAL_REVIEW' ||
                returnedDecision === 'REUPLOAD_REQUIRED')
            ) {
              verificationMatchMeta = {
                decision: returnedDecision,
                flags: Array.isArray(verifyJson.flags) ? verifyJson.flags : [],
                hardRejectReasons: Array.isArray(verifyJson.hardRejectReasons)
                  ? verifyJson.hardRejectReasons
                  : [],
                faceMatch:
                  verifyJson.faceMatch && typeof verifyJson.faceMatch === 'object'
                    ? verifyJson.faceMatch
                    : null,
                checkedAt: nowIso
              };
            } else {
              verificationMatchMeta = fallbackVerifyMatch;
            }
          } finally {
            if (timeoutId !== null && typeof window !== 'undefined') {
              window.clearTimeout(timeoutId);
            }
          }
        } catch {
          verificationMatchMeta = fallbackVerifyMatch;
        }
      }

      const mergedExtractedData: KycExtractedDocumentFields = {
        ...kycExtractedData,
        pan: {
          ...(kycExtractedData.pan || {}),
          fullName: fullName.trim() || kycExtractedData.pan?.fullName,
          panNumber: cleanPan || kycExtractedData.pan?.panNumber,
          dateOfBirth: dateOfBirth || kycExtractedData.pan?.dateOfBirth,
          fatherName: fatherName.trim() || kycExtractedData.pan?.fatherName
        },
        dl: {
          ...(kycExtractedData.dl || {}),
          fullName: fullName.trim() || kycExtractedData.dl?.fullName,
          dlNumber: cleanDl || kycExtractedData.dl?.dlNumber,
          dateOfBirth: dateOfBirth || kycExtractedData.dl?.dateOfBirth,
          validUpto: dlExpiry || kycExtractedData.dl?.validUpto,
          vehicleClasses: dlVehicleClasses.trim() || kycExtractedData.dl?.vehicleClasses
        },
        rc: {
          ...(kycExtractedData.rc || {}),
          registrationNumber: cleanReg || kycExtractedData.rc?.registrationNumber,
          ownerName: rcOwnerName.trim() || kycExtractedData.rc?.ownerName,
          vehicleModel: vehicleModel.trim() || kycExtractedData.rc?.vehicleModel,
          vehicleClass: vehicleClass.trim() || kycExtractedData.rc?.vehicleClass,
          fuelType: rcFuelType.trim() || kycExtractedData.rc?.fuelType,
          fitnessValidUpto: fitnessValidUpto || kycExtractedData.rc?.fitnessValidUpto,
          insuranceValidUpto: insuranceValidUpto || kycExtractedData.rc?.insuranceValidUpto
        },
        aadhaar: {
          ...(kycExtractedData.aadhaar || {}),
          fullName: fullName.trim() || kycExtractedData.aadhaar?.fullName,
          aadhaarLast4:
            aadhaarLast4.trim() ||
            (cleanAadhaar.length >= 4 ? cleanAadhaar.slice(-4) : kycExtractedData.aadhaar?.aadhaarLast4),
          dateOfBirth: dateOfBirth || kycExtractedData.aadhaar?.dateOfBirth
        },
        bank: {
          ...(kycExtractedData.bank || {}),
          accountHolderName: accountHolderName.trim() || kycExtractedData.bank?.accountHolderName,
          accountNumber: accountNumber.replace(/\s+/g, '') || kycExtractedData.bank?.accountNumber,
          ifscCode: ifscCode.trim().toUpperCase() || kycExtractedData.bank?.ifscCode,
          bankName: bankName.trim() || kycExtractedData.bank?.bankName
        },
        ...(verificationMatchMeta ? ({ verificationMatch: verificationMatchMeta } as Record<string, unknown>) : {})
      };

      const resolvedAadhaarLast4 =
        aadhaarLast4.trim() || (cleanAadhaar.length >= 4 ? cleanAadhaar.slice(-4) : liveUser.aadhaarLast4 || '');

      const updatedUser: User = {
        ...liveUser,
        partnerCode,
        name: fullName.trim() || liveUser.name,
        city: resolvedCity || liveUser.city || 'Guwahati',
        preferredRoutes,
        dateOfBirth: dateOfBirth || liveUser.dateOfBirth,
        fatherName: fatherName.trim() || liveUser.fatherName,
        pan: cleanPan || liveUser.pan,
        panUrl: panUrl || liveUser.panUrl,
        aadhaarNumber: cleanAadhaar || (resolvedAadhaarLast4 ? `XXXX XXXX ${resolvedAadhaarLast4}` : liveUser.aadhaarNumber),
        aadhaarLast4: resolvedAadhaarLast4 || liveUser.aadhaarLast4,
        aadhaarUrl: aadhaarUrl || liveUser.aadhaarUrl,
        dlNumber: cleanDl || liveUser.dlNumber,
        dlExpiry: dlExpiry || liveUser.dlExpiry,
        dlVehicleClasses: dlVehicleClasses.trim() || liveUser.dlVehicleClasses,
        dlUrl: dlUrl || liveUser.dlUrl,
        rcNumber: cleanReg || liveUser.rcNumber,
        rcUrl: rcUrl || liveUser.rcUrl,
        insuranceUrl: insuranceUrl || liveUser.insuranceUrl,
        fitnessUrl: fitnessUrl || liveUser.fitnessUrl,
        bankProofUrl: bankProofUrl || liveUser.bankProofUrl,
        kycExtractedData: mergedExtractedData,
        ...(verificationMatchMeta
          ? ({
              kycVerificationMatch: verificationMatchMeta,
              kycAutoDecision: verificationMatchMeta.decision,
              kycVerificationFlags: verificationMatchMeta.flags,
              kycHardRejectReasons: verificationMatchMeta.hardRejectReasons,
              kycFaceMatch: verificationMatchMeta.faceMatch
            } as Record<string, unknown>)
          : {}),
        selfieUrl: selfieUrl || liveUser.selfieUrl,
        avatarUrl: selfieUrl || liveUser.avatarUrl,
        devicePermissions: {
          location: permLocation,
          camera: permCamera,
          notifications: permNotifications,
          acknowledged: true,
          updatedAt: liveUser.devicePermissions?.updatedAt || nowIso
        },
        agreementAccepted:
          isFinalSubmission || (currentStepNum === 6 && bothAgreementsChecked)
            ? true
            : Boolean(liveUser.agreementAccepted),
        agreementVersion:
          isFinalSubmission || (currentStepNum === 6 && bothAgreementsChecked)
            ? AGREEMENT_VERSION
            : liveUser.agreementVersion,
        agreementAcceptedAt:
          isFinalSubmission || (currentStepNum === 6 && bothAgreementsChecked)
            ? liveUser.agreementAcceptedAt || nowIso
            : liveUser.agreementAcceptedAt,
        onboardingStep: Math.max(Number(liveUser.onboardingStep || 1), nextStepValue),
        onboardingCompleted: isFinalSubmission ? true : Boolean(liveUser.onboardingCompleted),
        kycStatus: isFinalSubmission ? 'PENDING' : liveUser.kycStatus || 'NOT_STARTED',
        kyc_status: isFinalSubmission ? 'pending' : (liveUser.kyc_status || 'not_started'),
        accountStatus: isFinalSubmission ? 'pending' : liveUser.accountStatus || 'pending',
        kycRejectionReason: isFinalSubmission ? '' : liveUser.kycRejectionReason,
        bankDetails:
          currentStepNum === 5 || currentStepNum === 6 || accountNumber || upiId || ifscCode
            ? {
                ...(liveUser.bankDetails || {}),
                accountHolderName: accountHolderName.trim() || fullName.trim() || liveUser.name,
                bankName: bankName.trim() || liveUser.bankDetails?.bankName || '',
                accountNumber:
                  accountNumber.replace(/\s+/g, '') || liveUser.bankDetails?.accountNumber || '',
                ifscCode: ifscCode.trim().toUpperCase() || liveUser.bankDetails?.ifscCode || '',
                upiId: upiId.trim() || liveUser.bankDetails?.upiId || '',
                isVerified: false,
                updatedAt: nowIso
              }
            : liveUser.bankDetails
      };

      // Step 3: Persist Vehicle & RC/Insurance/Fitness docs to zuggi_vehicles
      if (currentStepNum === 3 || (isFinalSubmission && cleanReg)) {
        const vehicleId = existingVehicle?.id || `veh_${liveUser.id}_${cleanReg.replace(/[^A-Z0-9]/g, '').slice(-8) || Date.now()}`;
        const vehicleRecord: CommercialVehicle = {
          ...(existingVehicle || {
            id: vehicleId,
            ownerId: liveUser.id,
            transporterName: updatedUser.businessName || updatedUser.name || 'Zuggi Partner',
            registrationNumber: cleanReg,
            category: selectedTypeObj.category as VehicleCategoryType,
            bodyType: selectedTypeObj.bodyType,
            capacityKg: Math.round(parsedTons * 1000),
            capacityTons: parsedTons,
            modelName: vehicleModel.trim() || selectedTypeObj.label,
            fuelType: normalizedFuel,
            permitType: 'all_northeast',
            currentLocation: {
              lat: 26.1445,
              lng: 91.7362,
              address: resolvedCity || 'Guwahati, Assam',
              city: resolvedCity || 'Guwahati'
            },
            isOnline: false,
            isAvailable: false,
            verificationStatus: 'pending',
            documents: [],
            assignedDriverId: liveUser.id,
            driverName: updatedUser.name,
            driverPhone: liveUser.phone,
            driverRating: 5.0,
            completedTrips: 0,
            photoUrl: rcUrl || ''
          }),
          id: vehicleId,
          ownerId: liveUser.id,
          transporterName: updatedUser.businessName || updatedUser.name || 'Zuggi Partner',
          registrationNumber: cleanReg,
          vehicleNumber: cleanReg,
          vehicleTypeLabel: selectedTypeObj.label,
          category: selectedTypeObj.category,
          bodyType: existingVehicle?.bodyType || selectedTypeObj.bodyType,
          modelName: vehicleModel.trim() || selectedTypeObj.label,
          fuelType: normalizedFuel,
          ownerNameOnRc: rcOwnerName.trim() || existingVehicle?.ownerNameOnRc,
          vehicleClass: vehicleClass.trim() || existingVehicle?.vehicleClass,
          fitnessValidUpto: fitnessValidUpto || existingVehicle?.fitnessValidUpto,
          insuranceValidUpto: insuranceValidUpto || existingVehicle?.insuranceValidUpto,
          capacityTons: parsedTons,
          capacityKg: Math.round(parsedTons * 1000),
          rcUrl: rcUrl || existingVehicle?.rcUrl,
          insuranceUrl: insuranceUrl || existingVehicle?.insuranceUrl,
          fitnessUrl: fitnessUrl || existingVehicle?.fitnessUrl,
          assignedDriverId: existingVehicle?.assignedDriverId || liveUser.id,
          driverName: updatedUser.name,
          driverPhone: liveUser.phone,
          verificationStatus:
            existingVehicle?.verificationStatus === 'verified' ? 'verified' : 'pending'
        };

        const cleanVehicleRecord = await sanitizeOversizedImagesInRecord(vehicleRecord);
        const vehSync = await logisticsStore.saveVehicleAndSync(cleanVehicleRecord, { silent: true });
        if (!vehSync.ok) {
          const msg = vehSync.message || 'Could not save vehicle documents to database.';
          setStepError(msg);
          showToast(msg, 'error');
          return false;
        }
        setExistingVehicle(cleanVehicleRecord);
      }

      // Auto-clean any legacy oversized inline base64 blobs (> 200 KB) before syncing to zuggi_users
      const cleanUpdatedUser = await sanitizeOversizedImagesInRecord(updatedUser);

      // Sync partner profile progress to zuggi_users
      logisticsStore.setCurrentUser(cleanUpdatedUser);
      const userSync = await logisticsStore.saveUserAndSync(cleanUpdatedUser, { silent: true });
      if (!userSync.ok) {
        const msg = userSync.message || 'Could not save progress to database. Please try again.';
        setStepError(msg);
        showToast(msg, 'error');
        return false;
      }

      setLiveUser(cleanUpdatedUser);

      if (isFinalSubmission) {
        setIsEditingWizard(false);
        showToast('Onboarding submitted! Your profile is now under verification.', 'success');
      } else {
        setStep(nextStepValue);
        showToast(`Step ${currentStepNum} saved.`, 'success');
      }
      return true;
    } catch (err: any) {
      const msg = err?.message || 'Unexpected error saving onboarding step.';
      setStepError(msg);
      showToast(msg, 'error');
      return false;
    } finally {
      isSavingRef.current = false;
      setSavingStep(false);
    }
  };

  // Checklist summary for Pending / Rejected status screens
  const verificationChecklist = useMemo(() => {
    const docStatuses = liveUser.kycDocStatuses || {};
    const identityDone = Boolean(
      (liveUser.pan || panNumber) &&
        (liveUser.panUrl || panUrl) &&
        (liveUser.aadhaarNumber || aadhaarNumber) &&
        (liveUser.aadhaarUrl || aadhaarUrl) &&
        (liveUser.dlNumber || dlNumber) &&
        (liveUser.dlUrl || dlUrl)
    );
    const identityRejected =
      docStatuses.pan === 'rejected' || docStatuses.aadhaar === 'rejected' || docStatuses.dl === 'rejected';
    const identityVerified =
      docStatuses.pan === 'verified' && docStatuses.aadhaar === 'verified' && docStatuses.dl === 'verified';

    const vehicleDone = Boolean(
      (existingVehicle?.registrationNumber || liveUser.rcNumber || vehicleNumber) &&
        (existingVehicle?.rcUrl || rcUrl)
    );
    const vehicleRejected =
      docStatuses.rc === 'rejected' || existingVehicle?.verificationStatus === 'rejected';
    const vehicleVerified =
      docStatuses.rc === 'verified' || existingVehicle?.verificationStatus === 'verified';

    const selfieDone = Boolean(liveUser.selfieUrl || selfieUrl);
    const selfieRejected = docStatuses.selfie === 'rejected';
    const selfieVerified = docStatuses.selfie === 'verified';

    const bankDone = Boolean(
      (liveUser.bankDetails?.accountNumber || accountNumber) &&
        (liveUser.bankDetails?.ifscCode || ifscCode)
    );

    return [
      {
        label: 'Identity KYC',
        detail: 'PAN, Aadhaar & Driving License',
        done: identityDone,
        state: identityRejected ? 'rejected' : identityVerified ? 'verified' : identityDone ? 'submitted' : 'missing',
        note: [liveUser.kycDocNotes?.pan, liveUser.kycDocNotes?.aadhaar, liveUser.kycDocNotes?.dl]
          .filter(Boolean)
          .join(' · '),
        step: 2
      },
      {
        label: 'Vehicle & RC',
        detail: `${vehicleNumber || existingVehicle?.registrationNumber || 'Registration'} · RC, Insurance, Fitness`,
        done: vehicleDone,
        state: vehicleRejected ? 'rejected' : vehicleVerified ? 'verified' : vehicleDone ? 'submitted' : 'missing',
        note: liveUser.kycDocNotes?.rc || existingVehicle?.rejectionReason || '',
        step: 3
      },
      {
        label: 'Selfie',
        detail: 'Live partner portrait verification',
        done: selfieDone,
        state: selfieRejected ? 'rejected' : selfieVerified ? 'verified' : selfieDone ? 'submitted' : 'missing',
        note: liveUser.kycDocNotes?.selfie || '',
        step: 4
      },
      {
        label: 'Bank Details',
        detail: liveUser.bankDetails?.bankName
          ? `${liveUser.bankDetails.bankName} · ${liveUser.bankDetails.ifscCode || ''}`
          : 'Payout account & UPI ID',
        done: bankDone,
        state: liveUser.bankDetails?.isVerified ? 'verified' : bankDone ? 'submitted' : 'missing',
        note: '',
        step: 5
      },
      {
        label: `Partner Agreement (${liveUser.agreementVersion || AGREEMENT_VERSION})`,
        detail: liveUser.agreementAcceptedAt
          ? `Digitally accepted on ${formatIstDateTime(liveUser.agreementAcceptedAt)}`
          : 'Zuggi Fleet & Driver Partner T&C, Commission & POD terms',
        done: Boolean(liveUser.agreementAccepted),
        state: liveUser.agreementAccepted ? 'verified' : 'missing',
        note: '',
        step: 6
      }
    ];
  }, [
    liveUser,
    existingVehicle,
    panNumber,
    panUrl,
    aadhaarNumber,
    aadhaarUrl,
    dlNumber,
    dlUrl,
    vehicleNumber,
    rcUrl,
    insuranceUrl,
    fitnessUrl,
    selfieUrl,
    accountNumber,
    ifscCode
  ]);

  const supportWhatsAppUrl = useMemo(() => getPartnerSupportWhatsAppUrl(liveUser), [liveUser]);
  const progressPercent = Math.round((step / 6) * 100);

  const renderPermissionStatusLabel = (state: DevicePermissionState) => {
    if (state === 'granted') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-xs font-bold text-emerald-700 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Allowed</span>
        </span>
      );
    }
    if (state === 'denied') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-xs font-bold text-rose-700 whitespace-nowrap">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>Blocked</span>
        </span>
      );
    }
    if (state === 'unsupported') {
      return (
        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-xs font-semibold text-slate-600 whitespace-nowrap">
          Not Supported
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-xs font-bold text-amber-800 whitespace-nowrap">
        Needs Access
      </span>
    );
  };

  const fieldInputClass =
    'w-full min-w-0 h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-[#0F172A] focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition';

  // ============================================================================
  // VIEW 0: PRE-ONBOARDING REQUIRED DEVICE PERMISSIONS SCREEN
  // ============================================================================
  if (showPermissionsGate) {
    const grantedCount = [permLocation, permCamera, permNotifications].filter((s) => s === 'granted').length;
    const permissionItems = [
      {
        key: 'location' as const,
        icon: Navigation,
        title: 'Location Access (GPS)',
        description:
          'For live trip navigation, pickup/drop verification, and nearby load alerts.',
        state: permLocation
      },
      {
        key: 'camera' as const,
        icon: Camera,
        title: 'Camera & Media Access',
        description:
          'For KYC document capture, live selfie, and Proof of Delivery (POD) photos.',
        state: permCamera
      },
      {
        key: 'notifications' as const,
        icon: Bell,
        title: 'Notifications (Alerts)',
        description:
          'For instant load alerts and admin verification updates.',
        state: permNotifications
      }
    ];

    return (
      <div className="min-h-[100dvh] w-full bg-[#F4F6F9] flex flex-col overflow-x-clip">
        <div className="w-full max-w-xl sm:max-w-3xl mx-auto px-3 sm:px-5 py-4 sm:py-8 flex-1 flex flex-col justify-between gap-4 sm:gap-5">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden flex-1 flex flex-col justify-between">
            <div>
              {/* Clean Light Brand Header */}
              <div className="px-4 sm:px-7 py-5 sm:py-6 border-b border-slate-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2.5 py-1 rounded-full bg-orange-50 text-[#F97316] font-bold whitespace-nowrap">
                      Partner App Setup
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[#0F172A] truncate">{partnerCode}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPermissionStatusPanel((prev) => !prev)}
                    className="min-h-[44px] px-3 rounded-xl bg-slate-50 hover:bg-slate-100 inline-flex items-center gap-1.5 text-xs font-bold text-[#0F172A] cursor-pointer whitespace-nowrap transition"
                  >
                    <ShieldCheck className="w-4 h-4 text-[#F97316]" />
                    <span className="tabular-nums">Status ({grantedCount}/3)</span>
                    {showPermissionStatusPanel ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <h1 className="text-xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">
                  Enable Essential Permissions
                </h1>
                <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed max-w-2xl">
                  To match you with nearby Northeast loads, scan your KYC documents quickly, and send live trip alerts, Zuggi Partner needs access to three device features.
                </p>
              </div>

              {/* Expandable Live Permission Status Summary */}
              {showPermissionStatusPanel && (
                <div className="px-5 sm:px-7 py-4 bg-slate-50 border-b border-slate-100 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[#0F172A]">Live Device Permission Status</div>
                    <div className="text-[11px] text-[#64748B] tabular-nums">
                      {grantedCount} of 3 active on this device
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {permissionItems.map((item) => (
                      <div
                        key={item.key}
                        className="bg-white rounded-xl px-3.5 py-3 flex items-center justify-between gap-2 shadow-[0_1px_4px_rgba(15,23,42,0.04)]"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#0F172A] truncate">{item.title.split(' ')[0]}</div>
                          <div className="mt-1">{renderPermissionStatusLabel(item.state)}</div>
                        </div>
                        {item.state !== 'granted' && item.state !== 'unsupported' && (
                          <button
                            type="button"
                            disabled={requestingPermissions}
                            onClick={() => void handleSinglePermissionRequest(item.key)}
                            className="min-h-[44px] px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-xs font-bold text-[#F97316] cursor-pointer whitespace-nowrap transition"
                          >
                            Allow
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3 Permission Cards */}
              <div className="p-4 sm:p-7 space-y-3">
                {permissionItems.map((item, idx) => {
                  const IconComp = item.icon;
                  return (
                    <div
                      key={item.key}
                      className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 flex items-start gap-3 sm:gap-3.5"
                    >
                      <div className="w-11 h-11 rounded-2xl bg-white text-[#F97316] flex items-center justify-center shrink-0 shadow-xs border border-slate-100">
                        <IconComp className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h2 className="text-sm sm:text-base font-bold text-[#0F172A] tracking-tight">
                            0{idx + 1}. {item.title}
                          </h2>
                          {renderPermissionStatusLabel(item.state)}
                        </div>
                        <p className="text-xs sm:text-sm text-[#64748B] leading-relaxed">
                          {item.description}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Sticky-Style Primary Action Footer */}
            <div className="p-4 sm:p-7 bg-white border-t border-slate-100 space-y-3">
              <button
                type="button"
                disabled={requestingPermissions}
                onClick={() => void handleGrantAllPermissionsAndContinue()}
                className="w-full h-14 px-5 sm:px-6 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:opacity-60 text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-orange-500/20"
              >
                {requestingPermissions ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Requesting Permissions...</span>
                  </>
                ) : (
                  <>
                    <span>Allow Permissions &amp; Start Onboarding</span>
                    <ArrowRight className="w-5 h-5 shrink-0" />
                  </>
                )}
              </button>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#64748B] pt-1">
                <span>We only use GPS during active trips and never share your data with third parties.</span>
                <button
                  type="button"
                  disabled={requestingPermissions}
                  onClick={() => void handleContinuePermissionsLater()}
                  className="min-h-[44px] px-2 font-bold text-[#0F172A] hover:text-[#F97316] cursor-pointer whitespace-nowrap self-start sm:self-auto transition"
                >
                  Continue to Onboarding →
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW A: VERIFICATION PENDING OR REJECTED STATUS SCREEN
  // ============================================================================
  if (!isEditingWizard && (isPendingReview || isRejected)) {
    return (
      <div className="min-h-[100dvh] bg-[#F4F6F9] overflow-x-clip">
        <div className="max-w-4xl mx-auto px-3 sm:px-5 py-4 sm:py-8">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
            {/* Header Strip */}
            <div className="p-4 sm:p-7 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#64748B]">
                  <span>Zuggi Partner Verification</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-bold text-[#0F172A]">{partnerCode}</span>
                  <button
                    type="button"
                    onClick={handleCopyPartnerId}
                    className="min-h-[36px] px-2 rounded-lg bg-orange-50 hover:bg-orange-100 inline-flex items-center gap-1 text-[#F97316] font-bold cursor-pointer transition"
                  >
                    {copiedId ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                    <span>{copiedId ? 'Copied' : 'Copy ID'}</span>
                  </button>
                </div>
                <h1 className="text-xl sm:text-3xl font-extrabold text-[#0F172A] tracking-tight">
                  {isRejected ? 'Verification Update Required' : 'Profile Under Verification'}
                </h1>
                <p className="text-xs sm:text-sm text-[#64748B] max-w-xl leading-relaxed">
                  {isRejected
                    ? 'Our operations team flagged an issue with your submitted details. Update the highlighted items below and re-submit for instant re-review.'
                    : 'Thank you for completing onboarding. Our KYC team is reviewing your documents—Load Board, Bidding, and Trips will unlock automatically once approved.'}
                </p>
              </div>

              <div className="shrink-0 flex items-center gap-2.5 self-start sm:self-center">
                {isRejected ? (
                  <div className="flex items-center gap-2 text-rose-700 bg-rose-50 px-3.5 py-2 rounded-full text-xs font-bold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Action Required</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-amber-800 bg-amber-50 px-3.5 py-2 rounded-full text-xs font-bold">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>Pending Review</span>
                  </div>
                )}
              </div>
            </div>

            <div className="p-4 sm:p-7 space-y-5 sm:space-y-6">
              {/* Admin Rejection Reason Banner */}
              {isRejected && (
                <div className="p-4 sm:p-5 rounded-2xl bg-rose-50 space-y-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-rose-900">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Reason from Zuggi Verification Team</span>
                  </div>
                  <p className="text-xs sm:text-sm text-rose-800 leading-relaxed break-words">
                    {liveUser.kycRejectionReason ||
                      'One or more KYC or vehicle documents were unclear or mismatched. Please upload clear, valid originals and re-submit.'}
                  </p>
                </div>
              )}

              {/* Partner Identity Summary Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 min-w-0">
                  <div className="text-xs text-[#64748B]">Unique Partner ID</div>
                  <div className="mt-1 font-mono tabular-nums text-sm font-extrabold text-[#0F172A] truncate">
                    {partnerCode}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 min-w-0">
                  <div className="text-xs text-[#64748B]">Registered Partner</div>
                  <div className="mt-1 text-sm font-bold text-[#0F172A] tabular-nums truncate">
                    {liveUser.name || 'Partner'} · {liveUser.phone}
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-50 min-w-0">
                  <div className="text-xs text-[#64748B]">Operating Hub</div>
                  <div className="mt-1 text-sm font-bold text-[#0F172A] truncate">
                    {liveUser.city || 'Guwahati'}
                  </div>
                </div>
              </div>

              {/* Verification Checklist */}
              <div>
                <h2 className="text-sm font-extrabold text-[#0F172A] tracking-tight mb-3">
                  Verification Checklist
                </h2>
                <div className="space-y-2.5">
                  {verificationChecklist.map((item) => (
                    <div
                      key={item.label}
                      className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-sm font-bold text-[#0F172A] break-words">{item.label}</div>
                        <div className="text-xs text-[#64748B] tabular-nums break-words">{item.detail}</div>
                        {item.note && (
                          <div className="text-xs text-rose-700 font-semibold pt-0.5 break-words">Note: {item.note}</div>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {item.state === 'verified' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-xs font-bold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Verified</span>
                          </span>
                        ) : item.state === 'rejected' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-xs font-bold text-rose-700">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Re-upload Needed</span>
                          </span>
                        ) : item.state === 'submitted' ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-xs font-bold text-amber-800">
                            <Clock className="w-3.5 h-3.5" />
                            <span>Submitted</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-200/70 text-xs font-bold text-slate-600">
                            <span>Incomplete</span>
                          </span>
                        )}

                        {(isRejected || item.state !== 'verified') && (
                          <button
                            type="button"
                            onClick={() => {
                              setStep(item.step);
                              setIsEditingWizard(true);
                            }}
                            className="min-h-[44px] px-3.5 rounded-xl bg-white hover:bg-orange-50 text-xs font-bold text-[#F97316] cursor-pointer whitespace-nowrap transition shadow-xs border border-slate-100"
                          >
                            {item.state === 'rejected' ? 'Fix now' : 'Edit'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Primary & Support Actions */}
              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 pt-2">
                {isRejected ? (
                  <button
                    type="button"
                    onClick={() => {
                      const flagged = verificationChecklist.find((i) => i.state === 'rejected');
                      setStep(flagged?.step || 2);
                      setIsEditingWizard(true);
                    }}
                    className="h-12 sm:h-14 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shadow-md shadow-orange-500/20"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Fix &amp; Re-Submit</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleRefreshStatus}
                    disabled={checkingStatus}
                    className="h-12 sm:h-14 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shadow-md shadow-orange-500/20"
                  >
                    <RefreshCw className={`w-4 h-4 ${checkingStatus ? 'animate-spin' : ''}`} />
                    <span>{checkingStatus ? 'Checking Status...' : 'Refresh Status'}</span>
                  </button>
                )}

                <a
                  href={supportWhatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-12 sm:h-14 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp Support</span>
                </a>

                {!isRejected && (
                  <button
                    type="button"
                    onClick={() => {
                      setStep(1);
                      setIsEditingWizard(true);
                    }}
                    className="h-12 sm:h-14 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] text-sm font-bold transition-all cursor-pointer whitespace-nowrap"
                  >
                    Edit Submitted Details
                  </button>
                )}

                {onOpenSupport && (
                  <button
                    type="button"
                    onClick={onOpenSupport}
                    className="min-h-[44px] px-4 py-2 rounded-2xl text-[#64748B] hover:text-[#0F172A] text-sm font-semibold transition cursor-pointer whitespace-nowrap sm:ml-auto"
                  >
                    Raise Support Ticket
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // VIEW B: 6-STEP PROGRESSIVE PARTNER ONBOARDING WIZARD
  // ============================================================================
  const renderAutoFilledBadge = (docKey: string) => {
    if (!autoFilledDocs[docKey]) return null;
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-[11px] font-bold text-emerald-700">
        <Sparkles className="w-3 h-3 shrink-0" />
        <span>Auto-filled from document — please verify</span>
      </span>
    );
  };

  const renderDocUploadBox = (
    fieldKey: string,
    label: string,
    hint: string,
    value: string,
    setter: (val: string) => void,
    optional = false
  ) => {
    const busy = uploadingField === fieldKey;
    const isScanning = scanningField === fieldKey;
    const supportsOcr = OCR_SUPPORTED_FIELDS.has(fieldKey as KycOcrDocumentType);
    const scanWarning = scanWarnings[fieldKey];
    const isAutoFilled = Boolean(autoFilledDocs[fieldKey]);

    return (
      <div className="rounded-2xl bg-slate-50 p-3.5 sm:p-4 space-y-3 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white text-[#F97316] flex items-center justify-center shrink-0 shadow-xs border border-slate-100">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-bold text-[#0F172A] leading-snug break-words">
                {label}{' '}
                {!optional && <span className="text-[#F97316]">*</span>}
                {optional && <span className="text-[#64748B] font-normal text-xs">(Optional)</span>}
              </label>
              <p className="text-xs text-[#64748B] mt-0.5 leading-snug">{hint}</p>
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 whitespace-nowrap ${
              isScanning
                ? 'bg-sky-50 text-sky-700'
                : value
                ? 'bg-emerald-50 text-emerald-700'
                : optional
                ? 'bg-slate-200/70 text-[#64748B]'
                : 'bg-amber-50 text-amber-800'
            }`}
          >
            {isScanning ? 'Scanning' : value ? 'Ready' : optional ? 'Optional' : 'Required'}
          </span>
        </div>

        {(isScanning || busy) && (
          <div className="rounded-xl bg-white border border-slate-100 p-3 space-y-2 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F172A]">
              <Loader2 className="w-4 h-4 animate-spin text-[#F97316] shrink-0" />
              <span>{isScanning ? 'Scanning document details with AI OCR...' : 'Uploading securely to Google Drive...'}</span>
            </div>
            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full w-2/3 bg-[#F97316] rounded-full animate-pulse" />
            </div>
          </div>
        )}

        {value && (
          <div className="rounded-xl bg-white border border-slate-100 p-2.5 sm:p-3 flex items-center gap-2.5 sm:gap-3 shadow-xs min-w-0">
            <img
              src={value}
              alt={label}
              referrerPolicy="no-referrer"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover bg-slate-100 shrink-0"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-xs font-bold text-emerald-700 flex items-center gap-1.5 min-w-0">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {isScanning ? 'Scanning document details...' : 'Document photo uploaded'}
                </span>
              </div>
              {isAutoFilled && !isScanning && <div>{renderAutoFilledBadge(fieldKey)}</div>}
            </div>
            <button
              type="button"
              onClick={() => {
                setter('');
                setAutoFilledDocs((prev) => ({ ...prev, [fieldKey]: false }));
                setScanWarnings((prev) => {
                  const next = { ...prev };
                  delete next[fieldKey];
                  return next;
                });
              }}
              className="min-h-[44px] px-2.5 sm:px-3 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer transition shrink-0"
            >
              Remove
            </button>
          </div>
        )}

        {supportsOcr && !isScanning && !value && (
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#64748B]">
            <Sparkles className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
            <span>Auto-fills matching form fields automatically on upload</span>
          </div>
        )}

        {/* Dual Action Buttons: Take Live Photo + Gallery / PDF */}
        <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
          <label
            className={`min-h-[48px] px-2 sm:px-3 py-2.5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer shadow-sm shadow-orange-500/20 whitespace-nowrap ${
              busy || isScanning ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : <Camera className="w-4 h-4 shrink-0" />}
            <span>Take Live Photo</span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              disabled={busy || isScanning}
              className="sr-only"
              onChange={(e) => {
                void handlePhotoSelect(fieldKey, e.target.files?.[0] || null, setter);
                e.target.value = '';
              }}
            />
          </label>

          <label
            className={`min-h-[48px] px-2 sm:px-3 py-2.5 rounded-2xl bg-white hover:bg-slate-100 active:scale-[0.98] text-[#0F172A] text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1.5 sm:gap-2 transition-all cursor-pointer shadow-xs border border-slate-200/70 whitespace-nowrap ${
              busy || isScanning ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            <FolderOpen className="w-4 h-4 text-[#64748B] shrink-0" />
            <span>Gallery / PDF</span>
            <input
              type="file"
              accept="image/*,application/pdf"
              disabled={busy || isScanning}
              className="sr-only"
              onChange={(e) => {
                void handlePhotoSelect(fieldKey, e.target.files?.[0] || null, setter);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        {scanWarning && !isScanning && (
          <div className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>{scanWarning}</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#F4F6F9] flex flex-col overflow-x-clip">
      {/* Sleek Sticky Top Progress Header */}
      <div className="sticky top-14 sm:top-16 z-20 bg-white/95 backdrop-blur-md border-b border-slate-100">
        <div className="max-w-5xl mx-auto px-3 sm:px-5 py-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-[#64748B] min-w-0">
                <span className="px-2 py-0.5 rounded-full bg-orange-50 text-[#F97316] font-extrabold tabular-nums whitespace-nowrap shrink-0">
                  Step {step} of 6
                </span>
                <span className="font-mono tabular-nums font-bold text-[#0F172A] truncate">{partnerCode}</span>
                <button
                  type="button"
                  onClick={handleCopyPartnerId}
                  className="inline-flex items-center gap-1 text-[#64748B] hover:text-[#0F172A] font-semibold cursor-pointer shrink-0"
                >
                  {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                  <span className="hidden xs:inline">{copiedId ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <h1 className="text-sm sm:text-lg font-extrabold text-[#0F172A] tracking-tight truncate mt-0.5">
                {STEP_META[step - 1]?.title || 'Partner Onboarding'}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-xs font-bold text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Auto-saved</span>
              </span>
              <button
                type="button"
                onClick={() => setShowPermissionStatusPanel((prev) => !prev)}
                className="min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition"
              >
                <ShieldCheck className="w-4 h-4 text-[#F97316]" />
                <span className="hidden sm:inline">Permissions</span>
              </button>
              {liveUser.onboardingCompleted && (
                <button
                  type="button"
                  onClick={() => setIsEditingWizard(false)}
                  className="min-h-[40px] sm:min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#0F172A] cursor-pointer whitespace-nowrap transition"
                >
                  Status
                </button>
              )}
            </div>
          </div>

          {/* Slim Safety Orange Progress Bar */}
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#F97316] rounded-full transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      <div className="max-w-5xl w-full mx-auto px-3 sm:px-5 py-4 sm:py-6 flex-1 min-w-0">
      {/* Expandable Permission Status Bar inside Wizard */}
      {showPermissionStatusPanel && (
        <div className="mb-4 p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-100 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#0F172A]">Location:</span>
              {renderPermissionStatusLabel(permLocation)}
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#0F172A]">Camera:</span>
              {renderPermissionStatusLabel(permCamera)}
            </div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#0F172A]">Notifications:</span>
              {renderPermissionStatusLabel(permNotifications)}
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowPermissionsGate(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-bold cursor-pointer whitespace-nowrap transition"
            >
              Manage Permissions
            </button>
            <button
              type="button"
              onClick={() => setShowPermissionStatusPanel(false)}
              className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-[#64748B] hover:text-[#0F172A] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Rejection Notice inside Wizard when editing after Admin rejection */}
      {isRejected && liveUser.kycRejectionReason && (
        <div className="mb-4 p-3.5 sm:p-4 rounded-2xl bg-rose-50 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-rose-900 min-w-0 break-words">
            <span className="font-bold">Admin Rejection Note: </span>
            <span>{liveUser.kycRejectionReason}</span>
          </div>
        </div>
      )}

      {/* Main Responsive Split: Desktop Step Rail + Active Step Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-[270px_1fr] gap-4 sm:gap-5 items-start min-w-0">
        {/* Left Step Rail (Desktop) / Horizontal Step Selector (Mobile) */}
        <aside className="min-w-0 max-w-full bg-white rounded-2xl border border-slate-100 shadow-sm p-2.5 sm:p-4">
          <div className="flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar pb-0.5 lg:pb-0">
            {STEP_META.map((item) => {
              const isActive = step === item.num;
              const isCompleted = Number(liveUser.onboardingStep || 1) > item.num || step > item.num;
              const canJump = item.num <= Math.max(step, Number(liveUser.onboardingStep || 1)) || liveUser.onboardingCompleted;
              return (
                <button
                  key={item.num}
                  type="button"
                  disabled={!canJump}
                  onClick={() => {
                    if (canJump) {
                      setStepError('');
                      setStep(item.num);
                    }
                  }}
                  className={`flex items-center gap-2.5 sm:gap-3 px-3 py-2 rounded-xl text-left transition shrink-0 lg:w-full min-h-[44px] ${
                    isActive
                      ? 'bg-orange-50 text-[#0F172A]'
                      : canJump
                      ? 'hover:bg-slate-50 text-[#0F172A] cursor-pointer'
                      : 'text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 tabular-nums ${
                      isActive
                        ? 'bg-[#F97316] text-white shadow-sm shadow-orange-500/20'
                        : isCompleted
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-[#64748B]'
                    }`}
                  >
                    {isCompleted && !isActive ? <Check className="w-3.5 h-3.5" /> : item.num}
                  </span>
                  <div className="min-w-0">
                    <div className={`text-xs font-bold whitespace-nowrap lg:whitespace-normal ${isActive ? 'text-[#F97316]' : ''}`}>
                      {item.title}
                    </div>
                    <div className="hidden lg:block text-[11px] truncate text-[#64748B]">
                      {item.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="hidden lg:block mt-5 pt-4 border-t border-slate-100 space-y-2 text-xs text-[#64748B]">
            <div className="flex items-center gap-2 font-bold text-[#0F172A]">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Why verification matters</span>
            </div>
            <p className="leading-relaxed">
              Verified partners get priority access to direct shipper loads, faster POD settlements, and direct-to-shipper dispatch across Northeast &amp; East India.
            </p>
          </div>
        </aside>

        {/* Right Active Step Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persistStepProgress(step, step === 6);
          }}
          className="min-w-0 max-w-full bg-white rounded-2xl border border-slate-100 shadow-sm p-3.5 sm:p-6 space-y-5 sm:space-y-6"
        >
          {/* Step Heading */}
          <div className="pb-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#F97316] tabular-nums">
                Step 0{step} · {STEP_META[step - 1].short}
              </div>
              <h2 className="text-base sm:text-xl font-extrabold text-[#0F172A] tracking-tight mt-0.5">
                {STEP_META[step - 1].title}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {STEP_META[step - 1].desc}
              </p>
            </div>
            <div className="w-11 h-11 rounded-2xl bg-orange-50 flex items-center justify-center text-[#F97316] shrink-0">
              {step === 1 && <MapPin className="w-5 h-5" />}
              {step === 2 && <FileText className="w-5 h-5" />}
              {step === 3 && <Truck className="w-5 h-5" />}
              {step === 4 && <Camera className="w-5 h-5" />}
              {step === 5 && <CreditCard className="w-5 h-5" />}
              {step === 6 && <FileSignature className="w-5 h-5" />}
            </div>
          </div>

          {stepError && (
            <div className="p-3.5 rounded-xl bg-rose-50 text-xs sm:text-sm text-rose-800 flex items-start gap-2.5 font-medium">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{stepError}</span>
            </div>
          )}

          {/* STEP 1: BASIC & OPERATING LOCATION */}
          {step === 1 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Full Name <span className="text-[#F97316]">*</span>
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="As per PAN / Driving License"
                    className={fieldInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Verified Mobile Number
                  </label>
                  <div className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums text-[#0F172A] flex items-center justify-between gap-2 min-w-0">
                    <span className="truncate">{liveUser.phone}</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[11px] font-sans font-bold text-emerald-700 shrink-0 whitespace-nowrap">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      OTP Verified
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-2">
                  Primary Operating City / Hub <span className="text-[#F97316]">*</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {PARTNER_OPERATING_HUBS.map((hub) => {
                    const active = hubSelection === hub;
                    return (
                      <button
                        key={hub}
                        type="button"
                        onClick={() => setHubSelection(hub)}
                        className={`min-h-[48px] px-3 py-2 rounded-xl text-xs font-bold transition-all active:scale-[0.98] cursor-pointer ${
                          active
                            ? 'bg-[#F97316] text-white shadow-sm shadow-orange-500/20'
                            : 'bg-slate-50 text-[#0F172A] hover:bg-slate-100'
                        }`}
                      >
                        {hub}
                      </button>
                    );
                  })}
                </div>
                {hubSelection === 'Other' && (
                  <input
                    type="text"
                    value={customCity}
                    onChange={(e) => setCustomCity(e.target.value)}
                    placeholder="Enter your city / town name"
                    className={`mt-3 ${fieldInputClass}`}
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-2">
                  Preferred Operating Routes <span className="text-[#F97316]">*</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PARTNER_POPULAR_ROUTES.map((route) => {
                    const selected = preferredRoutes.includes(route);
                    return (
                      <button
                        key={route}
                        type="button"
                        onClick={() => togglePreferredRoute(route)}
                        className={`min-h-[48px] px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition cursor-pointer ${
                          selected
                            ? 'bg-orange-50 text-[#0F172A] ring-1 ring-[#F97316]'
                            : 'bg-slate-50 text-[#64748B] hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{route}</span>
                        {selected && <Check className="w-4 h-4 text-[#F97316] shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                {/* Custom Routes Display + Adder */}
                {preferredRoutes.filter((r) => !PARTNER_POPULAR_ROUTES.includes(r as any)).length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {preferredRoutes
                      .filter((r) => !PARTNER_POPULAR_ROUTES.includes(r as any))
                      .map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => togglePreferredRoute(r)}
                          className="min-h-[40px] max-w-full px-3 py-1 rounded-full bg-orange-50 text-xs font-bold text-[#F97316] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span className="truncate">{r}</span>
                          <X className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      ))}
                  </div>
                )}

                <div className="mt-3 flex gap-2 min-w-0">
                  <input
                    type="text"
                    value={customRouteInput}
                    onChange={(e) => setCustomRouteInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomRoute();
                      }
                    }}
                    placeholder="Add custom corridor (e.g. Siliguri ↔ Gangtok)"
                    className={`flex-1 min-w-0 ${fieldInputClass}`}
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomRoute}
                    className="h-12 px-3.5 sm:px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-all"
                  >
                    Add Route
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: IDENTITY KYC */}
          {step === 2 && (
            <div className="space-y-6">
              {/* PAN Section */}
              <div className="space-y-3.5 pb-5 border-b border-slate-100">
                {renderDocUploadBox('pan', 'PAN Card Photo', 'Clear front photo — auto-fills PAN, Name & DOB', panUrl, setPanUrl)}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      PAN Card Number <span className="text-[#F97316]">*</span>
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      value={panNumber}
                      onChange={(e) => setPanNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                      placeholder="ABCDE1234F"
                      className={`${fieldInputClass} font-mono uppercase tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className={`${fieldInputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Name as on PAN
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Full legal name"
                      className={fieldInputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Father&apos;s Name
                    </label>
                    <input
                      type="text"
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value)}
                      placeholder="As printed on PAN"
                      className={fieldInputClass}
                    />
                  </div>
                </div>
              </div>

              {/* Aadhaar Section */}
              <div className="space-y-3.5 pb-5 border-b border-slate-100">
                {renderDocUploadBox('aadhaar', 'Aadhaar Card Photo', 'Front side photo — captures only last 4 digits for privacy', aadhaarUrl, setAadhaarUrl)}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Aadhaar Number (12 Digits or Last 4) <span className="text-[#F97316]">*</span>
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={14}
                      value={aadhaarNumber}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                        const grouped = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
                        setAadhaarNumber(grouped);
                        if (digits.length >= 4) {
                          setAadhaarLast4(digits.slice(-4));
                        }
                      }}
                      placeholder={aadhaarLast4 ? `XXXX XXXX ${aadhaarLast4}` : '1234 5678 9012'}
                      className={`${fieldInputClass} font-mono tabular-nums`}
                    />
                  </div>
                  {aadhaarLast4 && (
                    <div className="flex flex-col justify-end">
                      <div className="h-12 px-4 rounded-xl bg-slate-50 flex items-center justify-between text-xs">
                        <span className="text-[#64748B] font-semibold">Captured Last 4</span>
                        <span className="font-mono font-bold text-[#0F172A] tabular-nums">
                          •••• •••• {aadhaarLast4}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Driving License Section */}
              <div className="space-y-3.5">
                {renderDocUploadBox('dl', 'Driving License Photo', 'Commercial / LMV-TR / HMV front photo — auto-fills DL No & Validity', dlUrl, setDlUrl)}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-1">
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Driving License (DL) Number <span className="text-[#F97316]">*</span>
                    </label>
                    <input
                      type="text"
                      value={dlNumber}
                      onChange={(e) => setDlNumber(e.target.value.toUpperCase())}
                      placeholder="AS01 20190012345"
                      className={`${fieldInputClass} font-mono uppercase tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      DL Expiry Date <span className="text-[#F97316]">*</span>
                    </label>
                    <input
                      type="date"
                      value={dlExpiry}
                      onChange={(e) => setDlExpiry(e.target.value)}
                      className={`${fieldInputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                      Vehicle Classes (COV)
                    </label>
                    <input
                      type="text"
                      value={dlVehicleClasses}
                      onChange={(e) => setDlVehicleClasses(e.target.value.toUpperCase())}
                      placeholder="LMV, TRANS, HMV"
                      className={`${fieldInputClass} font-mono uppercase`}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: VEHICLE DETAILS & DOCUMENTS */}
          {step === 3 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3.5">
                {renderDocUploadBox('rc', 'RC Document', 'Registration Certificate — auto-fills Vehicle No & Owner', rcUrl, setRcUrl)}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {renderDocUploadBox('insurance', 'Insurance Policy', 'Optional — active commercial motor insurance can be uploaded later', insuranceUrl, setInsuranceUrl, true)}
                  {renderDocUploadBox('fitness', 'Fitness Certificate', 'Optional — valid RTO fitness copy can be uploaded later', fitnessUrl, setFitnessUrl, true)}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Vehicle Registration Number <span className="text-[#F97316]">*</span>
                  </label>
                  <input
                    type="text"
                    value={vehicleNumber}
                    onChange={(e) => {
                      setVehicleNumber(normalizeVehicleNumber(e.target.value));
                      if (stepError) setStepError('');
                    }}
                    placeholder="AS01DH3748"
                    maxLength={12}
                    className={`w-full h-12 px-4 rounded-xl bg-slate-50 border text-sm font-mono uppercase tabular-nums text-[#0F172A] focus:bg-white focus:ring-4 outline-none transition ${
                      vehicleNumber && !validateVehicleNumber(vehicleNumber).valid
                        ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/10'
                        : 'border-slate-200 focus:border-[#F97316] focus:ring-orange-500/10'
                    }`}
                  />
                  {vehicleNumber && !validateVehicleNumber(vehicleNumber).valid ? (
                    <p className="mt-1 text-[11px] font-medium text-rose-600">
                      {validateVehicleNumber(vehicleNumber).error}
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-[#64748B]">
                      Auto-formatted without spaces or hyphens (e.g., AS01DH3748 or 22BH1234AB)
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Registered Owner Name (as on RC)
                  </label>
                  <input
                    type="text"
                    value={rcOwnerName}
                    onChange={(e) => setRcOwnerName(e.target.value)}
                    placeholder="Auto-filled from RC or enter owner name"
                    className={fieldInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Vehicle Make &amp; Model
                  </label>
                  <input
                    type="text"
                    value={vehicleModel}
                    onChange={(e) => setVehicleModel(e.target.value)}
                    placeholder="e.g. Tata Intra V30 / Eicher Pro 2059"
                    className={fieldInputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Load Capacity (Tons) <span className="text-[#F97316]">*</span>
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.5"
                    max="60"
                    value={capacityTons}
                    onChange={(e) => setCapacityTons(e.target.value)}
                    placeholder="e.g. 6.5"
                    className={`${fieldInputClass} font-mono tabular-nums`}
                  />
                </div>
                {(fitnessValidUpto || insuranceValidUpto) && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                        Fitness Valid Upto
                      </label>
                      <input
                        type="date"
                        value={fitnessValidUpto}
                        onChange={(e) => setFitnessValidUpto(e.target.value)}
                        className={`${fieldInputClass} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                        Insurance Valid Upto
                      </label>
                      <input
                        type="date"
                        value={insuranceValidUpto}
                        onChange={(e) => setInsuranceValidUpto(e.target.value)}
                        className={`${fieldInputClass} font-mono tabular-nums`}
                      />
                    </div>
                  </>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0F172A] mb-2">
                  Vehicle Type <span className="text-[#F97316]">*</span>
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {PARTNER_VEHICLE_TYPES.map((vt) => {
                    const active = vehicleTypeLabel === vt.label;
                    return (
                      <button
                        key={vt.label}
                        type="button"
                        onClick={() => {
                          setVehicleTypeLabel(vt.label);
                          setCapacityTons(String(vt.defaultTons));
                        }}
                        className={`min-h-[52px] px-3.5 py-2.5 rounded-xl text-left transition-all active:scale-[0.98] cursor-pointer ${
                          active
                            ? 'bg-[#F97316] text-white shadow-sm shadow-orange-500/20'
                            : 'bg-slate-50 text-[#0F172A] hover:bg-slate-100'
                        }`}
                      >
                        <div className="text-xs font-bold">{vt.label}</div>
                        <div className={`text-[11px] tabular-nums mt-0.5 ${active ? 'text-orange-100' : 'text-[#64748B]'}`}>
                          ~{vt.defaultTons} Tons
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: LIVE SELFIE VERIFICATION */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-slate-50 space-y-1.5 text-xs text-[#64748B]">
                <div className="font-bold text-[#0F172A] flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#F97316]" />
                  <span>Selfie Guidelines</span>
                </div>
                <p>Face clearly visible in bright lighting. Remove sunglasses, helmet, or cap before capturing.</p>
              </div>

              {cameraActive ? (
                <div className="space-y-4 flex flex-col items-center">
                  <div className="w-full max-w-xs sm:max-w-sm aspect-square rounded-2xl overflow-hidden bg-slate-950">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="w-full h-full object-cover scale-x-[-1]"
                    />
                  </div>
                  <div className="flex items-center gap-2.5 sm:gap-3 w-full max-w-xs sm:max-w-sm">
                    <button
                      type="button"
                      onClick={() => void captureFromCamera()}
                      disabled={uploadingField === 'selfie'}
                      className="flex-1 min-w-0 h-12 px-4 sm:px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:opacity-60 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md shadow-orange-500/20 whitespace-nowrap"
                    >
                      <Camera className="w-4 h-4 shrink-0" />
                      <span>{uploadingField === 'selfie' ? 'Uploading Selfie...' : 'Capture Selfie'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="h-12 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] text-xs sm:text-sm font-bold cursor-pointer transition shrink-0"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : selfieUrl ? (
                <div className="flex flex-col items-center gap-4 py-4 rounded-2xl bg-slate-50 px-3.5 sm:px-4">
                  <img
                    src={selfieUrl}
                    alt="Partner Selfie"
                    referrerPolicy="no-referrer"
                    className="w-36 h-36 sm:w-44 sm:h-44 rounded-2xl object-cover shadow-sm border border-slate-100 bg-white"
                  />
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-xs font-bold text-emerald-700 text-center">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Selfie captured and ready for verification</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 w-full max-w-sm">
                    <button
                      type="button"
                      onClick={() => void startLiveCamera()}
                      className="min-h-[48px] px-4 py-2 rounded-2xl bg-white hover:bg-slate-100 active:scale-[0.98] text-xs font-bold text-[#0F172A] inline-flex items-center justify-center gap-2 cursor-pointer transition shadow-xs border border-slate-200/70 whitespace-nowrap"
                    >
                      <Camera className="w-4 h-4 text-[#F97316] shrink-0" />
                      <span>Retake with Camera</span>
                    </button>
                    <label className="min-h-[48px] px-4 py-2 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-xs font-bold text-white inline-flex items-center justify-center gap-2 cursor-pointer transition whitespace-nowrap">
                      <Upload className="w-4 h-4 shrink-0" />
                      <span>Take Live Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="user"
                        className="sr-only"
                        onChange={(e) => {
                          void handlePhotoSelect('selfie', e.target.files?.[0] || null, setSelfieUrl);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-4 py-7 px-3.5 sm:px-4 rounded-2xl bg-slate-50 text-center">
                  <div className="w-16 h-16 rounded-2xl bg-white flex items-center justify-center text-[#F97316] shadow-xs border border-slate-100">
                    <Camera className="w-7 h-7" />
                  </div>
                  <div className="space-y-1 max-w-sm">
                    <div className="text-sm font-extrabold text-[#0F172A]">Take Partner Selfie</div>
                    <p className="text-xs text-[#64748B] leading-relaxed">
                      Face clearly visible, no sunglasses or helmet. Matched against your Driving License by Zuggi Operations.
                    </p>
                  </div>
                  {cameraError && <p className="text-xs text-amber-800 font-semibold">{cameraError}</p>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-sm">
                    <label className="h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md shadow-orange-500/20 whitespace-nowrap">
                      {uploadingField === 'selfie' ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Camera className="w-4 h-4 shrink-0" />
                      )}
                      <span>Take Live Photo</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="user"
                        className="sr-only"
                        onChange={(e) => {
                          void handlePhotoSelect('selfie', e.target.files?.[0] || null, setSelfieUrl);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void startLiveCamera()}
                      className="h-12 px-5 rounded-2xl bg-white hover:bg-slate-100 active:scale-[0.98] text-[#0F172A] text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all shadow-xs border border-slate-200/70 whitespace-nowrap"
                    >
                      <Camera className="w-4 h-4 text-[#64748B] shrink-0" />
                      <span>Open Camera</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 5: BANK ACCOUNT & PAYOUT DETAILS */}
          {step === 5 && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 text-xs text-[#64748B] flex items-start gap-2.5 leading-relaxed">
                <Building2 className="w-4 h-4 text-[#F97316] shrink-0 mt-0.5" />
                <span>
                  Used by Zuggi Finance for direct freight payouts and settlements. Upload a cancelled cheque or bank passbook photo to auto-fill your account details, then verify before continuing.
                </span>
              </div>

              {renderDocUploadBox(
                'bank',
                'Cancelled Cheque / Bank Passbook Photo',
                'Auto-fills Account Holder, Account Number, IFSC & Bank Name',
                bankProofUrl,
                setBankProofUrl,
                true
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Account Holder Name <span className="text-[#F97316]">*</span>
                  </label>
                  <input
                    type="text"
                    value={accountHolderName}
                    onChange={(e) => setAccountHolderName(e.target.value)}
                    placeholder="Full name as per bank passbook"
                    className={fieldInputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Bank Account Number <span className="text-[#F97316]">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 22))}
                    placeholder="Enter account number"
                    className={`${fieldInputClass} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Confirm Account Number <span className="text-[#F97316]">*</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={confirmAccountNumber}
                    onChange={(e) => setConfirmAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 22))}
                    placeholder="Re-enter account number"
                    className={`w-full h-12 px-4 rounded-xl bg-slate-50 border text-sm font-mono tabular-nums text-[#0F172A] focus:bg-white focus:ring-4 outline-none transition ${
                      confirmAccountNumber && confirmAccountNumber !== accountNumber
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/10'
                        : 'border-slate-200 focus:border-[#F97316] focus:ring-orange-500/10'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    IFSC Code <span className="text-[#F97316]">*</span>
                  </label>
                  <input
                    type="text"
                    maxLength={11}
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                    placeholder="SBIN0001234"
                    className={`${fieldInputClass} font-mono uppercase tabular-nums`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    Bank Name <span className="text-[#F97316]">*</span>
                  </label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    placeholder="e.g. State Bank of India"
                    className={fieldInputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#0F172A] mb-1.5">
                    UPI ID (Optional, for instant payouts)
                  </label>
                  <input
                    type="text"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value.trim())}
                    placeholder="e.g. 9876543210@ybl or name@okaxis"
                    className={`${fieldInputClass} font-mono`}
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 6: PARTNER SERVICE AGREEMENT & TERMS & CONDITIONS */}
          {step === 6 && (
            <div className="space-y-5">
              <div className="rounded-2xl overflow-hidden bg-slate-50 border border-slate-100">
                <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-[#0F172A]">
                    Zuggi Fleet &amp; Driver Partner Agreement (v1.0)
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full bg-white text-[11px] font-mono tabular-nums text-[#64748B] border border-slate-100">
                    Partner ID: {partnerCode}
                  </span>
                </div>

                <div className="max-h-[300px] overflow-y-auto p-4 sm:p-5 space-y-4 text-xs sm:text-sm text-[#64748B] leading-relaxed bg-white">
                  <section className="space-y-1.5">
                    <h4 className="font-bold text-[#0F172A]">
                      1. Independent Partner Status, Cargo Safety &amp; Statutory Compliance
                    </h4>
                    <p>
                      You operate as an independent commercial transport partner on the Zuggi platform and not as an employee or agent of Zuggi. You are solely responsible for safe loading, tarpaulin/weather protection, transit security, and timely delivery of shipper cargo without damage or pilferage. You agree to maintain valid and unexpired Vehicle Registration (RC), Commercial Driving License (DL), Motor Insurance, Fitness Certificate, and applicable state/national permits at all times.
                    </p>
                  </section>

                  <section className="space-y-1.5">
                    <h4 className="font-bold text-[#0F172A]">
                      2. Zuggi Platform Commission, Settlement &amp; Account Hold Policy
                    </h4>
                    <p>
                      Each freight booking accepted through Zuggi carries a transparent platform service commission communicated at booking confirmation. Partners agree to settle payable Zuggi platform commissions on time via verified UPI/bank transfer with UTR reference. Unpaid or overdue platform commissions will trigger an automatic Commission Hold restricting access to new loads and bidding until dues are cleared and reconciled by Zuggi Finance.
                    </p>
                  </section>

                  <section className="space-y-1.5">
                    <h4 className="font-bold text-[#0F172A]">
                      3. Mandatory Proof of Delivery (POD) &amp; Anti-Fraud / No-Show Policy
                    </h4>
                    <p>
                      Upon reaching the unloading point, you must upload a clear, legible Proof of Delivery (POD) / signed Bilty photo inside the Zuggi Partner App before marking a trip delivered. Freight payouts and settlement releases are tied to valid POD submission. Any confirmed-load no-show without prior dispatch notice, GPS spoofing, forged KYC/vehicle papers, unauthorized cargo diversion, or bypassing Zuggi dispatch records will result in immediate account suspension and permanent blacklisting.
                    </p>
                  </section>

                  <section className="space-y-1.5">
                    <h4 className="font-bold text-[#0F172A]">
                      4. Digital Acceptance &amp; Privacy
                    </h4>
                    <p>
                      By checking the boxes below and submitting your profile, you provide legally valid electronic consent under the Information Technology Act, 2000, authorizing Zuggi to verify your KYC, vehicle, and bank payout records and store an audit timestamp of this v1.0 Partner Agreement.
                    </p>
                  </section>
                </div>
              </div>

              {/* Two Mandatory Checkboxes */}
              <div className="space-y-3">
                <label className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 hover:bg-orange-50/40 cursor-pointer min-h-[52px] transition">
                  <input
                    type="checkbox"
                    checked={acceptedTermsAndPrivacy}
                    onChange={(e) => {
                      setAcceptedTermsAndPrivacy(e.target.checked);
                      setStepError('');
                    }}
                    className="mt-0.5 h-5 w-5 rounded accent-[#F97316] shrink-0 cursor-pointer"
                  />
                  <span className="text-xs sm:text-sm font-semibold text-[#0F172A] leading-snug">
                    I have read and agree to the Zuggi Terms &amp; Conditions and Privacy Policy.
                  </span>
                </label>

                <label className="flex items-start gap-3 p-4 rounded-xl bg-slate-50 hover:bg-orange-50/40 cursor-pointer min-h-[52px] transition">
                  <input
                    type="checkbox"
                    checked={acceptedCommissionAndPod}
                    onChange={(e) => {
                      setAcceptedCommissionAndPod(e.target.checked);
                      setStepError('');
                    }}
                    className="mt-0.5 h-5 w-5 rounded accent-[#F97316] shrink-0 cursor-pointer"
                  />
                  <span className="text-xs sm:text-sm font-semibold text-[#0F172A] leading-snug">
                    I accept the Zuggi Partner Commission &amp; POD Service Agreement.
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* Sticky Bottom Navigation Controls */}
          <div className="sticky bottom-0 z-20 -mx-3.5 sm:-mx-6 -mb-3.5 sm:-mb-6 px-3.5 sm:px-6 py-3 bg-white/95 backdrop-blur-md border-t border-slate-100 flex items-center justify-between gap-2.5 sm:gap-3 pb-[max(env(safe-area-inset-bottom,0.75rem),0.75rem)] rounded-b-2xl">
            {step > 1 ? (
              <button
                type="button"
                disabled={savingStep}
                onClick={() => {
                  setStepError('');
                  setStep((prev) => Math.max(1, prev - 1));
                }}
                className="shrink-0 h-14 px-4 sm:px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-sm sm:text-base font-bold text-[#0F172A] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-all"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Back</span>
              </button>
            ) : (
              <a
                href={supportWhatsAppUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 h-14 px-4 rounded-2xl bg-emerald-50 text-xs sm:text-sm font-bold text-emerald-700 hover:bg-emerald-100 active:scale-[0.98] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Help</span>
              </a>
            )}

            <button
              type="submit"
              disabled={
                savingStep ||
                Boolean(uploadingField) ||
                (step === 6 && (!acceptedTermsAndPrivacy || !acceptedCommissionAndPod))
              }
              className="min-w-0 flex-1 h-14 px-4 sm:px-6 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:opacity-50 text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap shadow-md shadow-orange-500/20"
            >
              {savingStep ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span className="truncate">{step === 6 ? 'Submitting...' : 'Saving...'}</span>
                </>
              ) : step === 6 ? (
                <>
                  <FileCheck2 className="w-5 h-5 shrink-0" />
                  <span className="truncate">Submit for Verification</span>
                </>
              ) : (
                <>
                  <span className="truncate">Save &amp; Continue</span>
                  <ArrowRight className="w-5 h-5 shrink-0" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
      </div>
    </div>
  );
};
