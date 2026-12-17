import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Truck,
  UserCheck,
  Building2,
  FileText,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Plus,
  Trash2,
  Scale,
  RefreshCw,
  Eye,
  Loader2,
  Sparkles,
  Camera,
  FolderOpen
} from 'lucide-react';
import {
  PartnerAgreementType,
  PartnerApplication,
  PartnerType,
  PartnerUploadedDoc,
  User,
  VehicleCategoryType
} from '../../types';
import { logisticsStore } from '../../services/store';
import { uploadToGoogleDrive } from '../../services/driveUpload';
import { kycClient, type KycOcrDocumentType } from '../../services/kycClient';
import { showToast } from '../shared/Toast';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import { CURRENT_AGREEMENT_VERSION, PARTNER_AGREEMENTS } from '../../data/agreementsData';
import { PartnerAgreementModal } from './PartnerAgreementModal';
import { LiveSelfieCapture } from '../shared/LiveSelfieCapture';
import { BottomSheet } from '../shared/BottomSheet';
import {
  formatVehicleNumberDisplay,
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../../utils/vehicleNumber';

interface PartnerOnboardingModalProps {
  currentUser: User;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const PartnerOnboardingModal: React.FC<PartnerOnboardingModalProps> = ({
  currentUser,
  isOpen,
  onClose,
  onSuccess
}) => {
  // Existing Application
  const [existingApp, setExistingApp] = useState<PartnerApplication | null>(null);

  // Wizard Step (1: Type & Profile, 2: Bank, 3: Fleet/Vehicles, 4: Documents, 5: Agreements & Submit)
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Form State
  const [partnerType, setPartnerType] = useState<PartnerType>('individual_owner');
  const [fullName, setFullName] = useState<string>(currentUser.name || '');
  const [phone, setPhone] = useState<string>(currentUser.phone || '');
  const [email, setEmail] = useState<string>(currentUser.email || '');
  const [address, setAddress] = useState<string>(currentUser.address || '');
  const [city, setCity] = useState<string>(currentUser.city || 'Dibrugarh');
  const [state, setState] = useState<string>(currentUser.state || 'Assam');
  const [pincode, setPincode] = useState<string>('786001');

  // Emergency contact
  const [emergencyName, setEmergencyName] = useState<string>('');
  const [emergencyPhone, setEmergencyPhone] = useState<string>('');
  const [emergencyRelation, setEmergencyRelation] = useState<string>('Brother');

  // Statutory
  const [panNumber, setPanNumber] = useState<string>(currentUser.pan || '');
  const [aadhaarNumber, setAadhaarNumber] = useState<string>('');
  const [gstin, setGstin] = useState<string>(currentUser.gstin || '');

  // Fleet Specific
  const [companyName, setCompanyName] = useState<string>(currentUser.businessName || '');
  const [repName, setRepName] = useState<string>(currentUser.name || '');
  const [repDesignation, setRepDesignation] = useState<string>('Managing Director');
  const [repPhone, setRepPhone] = useState<string>(currentUser.phone || '');

  // Bank & Settlement (Use partner's real saved bank details, never fake placeholders)
  const [accountHolder, setAccountHolder] = useState<string>(currentUser.bankDetails?.accountHolderName || currentUser.name || '');
  const [accountNumber, setAccountNumber] = useState<string>(currentUser.bankDetails?.accountNumber || '');
  const [ifscCode, setIfscCode] = useState<string>(currentUser.bankDetails?.ifscCode || '');
  const [bankName, setBankName] = useState<string>(currentUser.bankDetails?.bankName || '');
  const [upiId, setUpiId] = useState<string>(currentUser.bankDetails?.upiId || '');

  // Vehicles list
  const [registeredVehicles, setRegisteredVehicles] = useState<Array<{
    id: string;
    registrationNumber: string;
    category: VehicleCategoryType;
    modelName: string;
    capacityKg: number;
    permitType: 'state' | 'national' | 'all_northeast';
    insuranceExpiry?: string;
    fitnessExpiry?: string;
    pucExpiry?: string;
    rcDocNumber?: string;
  }>>([
    {
      id: 'v_init_1',
      registrationNumber: 'AS03CC8822',
      category: 'eicher_14ft',
      modelName: 'Eicher Pro 2049 (14ft)',
      capacityKg: 4500,
      permitType: 'all_northeast',
      insuranceExpiry: '2026-12-31',
      fitnessExpiry: '2026-10-31',
      pucExpiry: '2026-08-31'
    }
  ]);

  // Drivers list (for fleet partner)
  const [registeredDrivers, setRegisteredDrivers] = useState<Array<{
    id: string;
    fullName: string;
    phone: string;
    dlNumber: string;
    dlExpiryDate: string;
    vehicleClass: string;
    emergencyPhone?: string;
  }>>([
    {
      id: 'd_init_1',
      fullName: 'Manash Gogoi',
      phone: '9854019281',
      dlNumber: 'AS-01-20160019281',
      dlExpiryDate: '2028-11-14',
      vehicleClass: 'HGV, TRANS',
      emergencyPhone: '9854099881'
    }
  ]);

  // Live Selfie (Mandatory front camera capture for drivers & owner-drivers)
  const [selfieUrl, setSelfieUrl] = useState<string>(currentUser.selfieUrl || '');

  // Documents
  const [documents, setDocuments] = useState<PartnerUploadedDoc[]>([]);

  // Digital Acceptance (Must NOT be pre-checked)
  const [agreedToMainTerms, setAgreedToMainTerms] = useState<boolean>(false);
  const [agreedToPrivacy, setAgreedToPrivacy] = useState<boolean>(false);
  const [agreedToGpsTracking, setAgreedToGpsTracking] = useState<boolean>(false);
  const [electronicSignatureName, setElectronicSignatureName] = useState<string>('');

  // Agreement Viewer Modal
  const [activeViewingAgreement, setActiveViewingAgreement] = useState<PartnerAgreementType | null>(null);

  // Submission & OCR state
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submissionFeedback, setSubmissionFeedback] = useState<string | null>(null);
  const [scanningDocKey, setScanningDocKey] = useState<string | null>(null);
  const [autoFilledDocKeys, setAutoFilledDocKeys] = useState<Record<string, boolean>>({});
  const [ocrNoticeByKey, setOcrNoticeByKey] = useState<Record<string, string>>({});

  useEffect(() => {
    const existing = logisticsStore.getPartnerApplicationByUserId(currentUser.id);
    if (existing) {
      setExistingApp(existing);
      setPartnerType(existing.partnerType);
      setFullName(existing.fullName);
      setPhone(existing.phone);
      setEmail(existing.email || '');
      setAddress(existing.address);
      setCity(existing.city);
      setState(existing.state);
      setPincode(existing.pincode);
      if (existing.pan) setPanNumber(existing.pan);
      if (existing.aadhaarNumber) setAadhaarNumber(existing.aadhaarNumber);
      if (existing.gstin) setGstin(existing.gstin);
      if (existing.bankDetails) {
        setAccountHolder(existing.bankDetails.accountHolderName);
        setAccountNumber(existing.bankDetails.accountNumber);
        setIfscCode(existing.bankDetails.ifscCode);
        setBankName(existing.bankDetails.bankName);
        if (existing.bankDetails.upiId) setUpiId(existing.bankDetails.upiId);
      }
      if (existing.registeredVehicles && existing.registeredVehicles.length > 0) {
        setRegisteredVehicles(
          existing.registeredVehicles.map((v) => ({
            ...v,
            registrationNumber: normalizeVehicleNumber(v.registrationNumber)
          }))
        );
      }
      if (existing.registeredDrivers && existing.registeredDrivers.length > 0) {
        setRegisteredDrivers(existing.registeredDrivers);
      }
      if (existing.documents && existing.documents.length > 0) {
        setDocuments(existing.documents);
      }
      if (existing.acceptance) {
        setAgreedToMainTerms(existing.acceptance.agreedToMainTerms);
        setAgreedToPrivacy(existing.acceptance.agreedToPrivacy);
        setAgreedToGpsTracking(existing.acceptance.agreedToGpsTracking);
        setElectronicSignatureName(existing.acceptance.legalFullName);
      }
    } else {
      // Initialize default required documents based on partnerType
      initDefaultDocuments(partnerType);
    }
  }, [currentUser.id, partnerType]);

  const initDefaultDocuments = (type: PartnerType) => {
    const baseDocs: PartnerUploadedDoc[] = [
      {
        id: 'doc_pan',
        name: 'PAN Card (Income Tax Dept)',
        category: 'pan',
        documentNumber: panNumber || '',
        fileUrl: currentUser.panUrl || '',
        status: 'pending',
        uploadedAt: new Date().toISOString()
      },
      {
        id: 'doc_aadhaar',
        name: 'Aadhaar Card (UIDAI)',
        category: 'aadhaar',
        documentNumber: aadhaarNumber || '',
        fileUrl: currentUser.aadhaarUrl || '',
        status: 'pending',
        uploadedAt: new Date().toISOString()
      }
    ];

    if (type === 'individual_owner' || type === 'driver') {
      baseDocs.unshift({
        id: 'doc_dl',
        name: 'Commercial / Transport Driving License (DL)',
        category: 'dl',
        documentNumber: '',
        expiryDate: '2029-06-30',
        vehicleClass: 'LMV-TR, HGV, TRANS',
        fileUrl: currentUser.dlUrl || '',
        status: 'pending',
        uploadedAt: new Date().toISOString()
      });
    }

    if (type === 'individual_owner') {
      baseDocs.push(
        {
          id: 'doc_rc',
          name: 'Vehicle Registration Certificate (RC)',
          category: 'rc',
          documentNumber: '',
          expiryDate: '2035-04-18',
          fileUrl: '',
          status: 'pending',
          uploadedAt: new Date().toISOString()
        },
        {
          id: 'doc_insurance',
          name: 'Commercial Vehicle Insurance Policy',
          category: 'insurance',
          documentNumber: '',
          expiryDate: '2027-12-15',
          fileUrl: '',
          status: 'pending',
          uploadedAt: new Date().toISOString()
        },
        {
          id: 'doc_fitness',
          name: 'Certificate of Fitness (Form 38)',
          category: 'fitness',
          documentNumber: '',
          expiryDate: '2027-10-20',
          fileUrl: '',
          status: 'pending',
          uploadedAt: new Date().toISOString()
        }
      );
    } else if (type === 'fleet_partner') {
      baseDocs.push({
        id: 'doc_gst',
        name: 'GST Registration Certificate',
        category: 'gst',
        documentNumber: gstin || '',
        fileUrl: '',
        status: 'pending',
        uploadedAt: new Date().toISOString()
      });
    }

    setDocuments(baseDocs);
  };

  const handlePartnerTypeChange = (newType: PartnerType) => {
    setPartnerType(newType);
    initDefaultDocuments(newType);
  };

  const handleAddVehicle = () => {
    setRegisteredVehicles([
      ...registeredVehicles,
      {
        id: `v_add_${Date.now()}`,
        registrationNumber: '',
        category: 'truck_20ft',
        modelName: 'Tata Ultra 20ft',
        capacityKg: 10000,
        permitType: 'national',
        insuranceExpiry: '2027-01-15',
        fitnessExpiry: '2026-11-20',
        pucExpiry: '2026-09-10'
      }
    ]);
  };

  const handleRemoveVehicle = (id: string) => {
    if (registeredVehicles.length > 1) {
      setRegisteredVehicles(registeredVehicles.filter((v) => v.id !== id));
    }
  };

  const handleAddDriver = () => {
    setRegisteredDrivers([
      ...registeredDrivers,
      {
        id: `d_add_${Date.now()}`,
        fullName: 'New Commercial Driver',
        phone: '9864000111',
        dlNumber: 'AS-01-2020001928',
        dlExpiryDate: '2030-01-01',
        vehicleClass: 'HGV, TRANS'
      }
    ]);
  };

  const handleRemoveDriver = (id: string) => {
    if (registeredDrivers.length > 1) {
      setRegisteredDrivers(registeredDrivers.filter((d) => d.id !== id));
    }
  };

  const handleSubmitOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();

    if ((partnerType === 'driver' || partnerType === 'individual_owner') && !selfieUrl) {
      setSubmissionFeedback('A live front-camera selfie is mandatory for Driver KYC. Complete Step 4 (KYC Vault) first.');
      setCurrentStep(4);
      return;
    }

    const normalizedVehicles = registeredVehicles.map((v) => ({
      ...v,
      registrationNumber: normalizeVehicleNumber(v.registrationNumber)
    }));

    if (partnerType !== 'driver') {
      const seenRegs = new Set<string>();
      for (const veh of normalizedVehicles) {
        const regCheck = validateVehicleNumber(veh.registrationNumber, { required: true });
        if (!regCheck.valid) {
          setSubmissionFeedback(regCheck.error || 'Please enter a valid vehicle registration number (e.g., AS01DH3748).');
          setCurrentStep(3);
          return;
        }
        if (seenRegs.has(regCheck.normalized)) {
          setSubmissionFeedback(`Duplicate vehicle number ${regCheck.normalized} found in your fleet list.`);
          setCurrentStep(3);
          return;
        }
        seenRegs.add(regCheck.normalized);
      }
    }

    if (!agreedToMainTerms || !agreedToPrivacy || !agreedToGpsTracking) {
      setSubmissionFeedback('Please review and check all three mandatory legal agreement consents to proceed.');
      return;
    }

    if (!electronicSignatureName.trim() || electronicSignatureName.trim().length < 3) {
      setSubmissionFeedback('Please enter your full legal name as your electronic signature acknowledgement.');
      return;
    }

    setIsSubmitting(true);
    setSubmissionFeedback(null);

    try {
      if (partnerType !== 'driver') {
        for (const veh of normalizedVehicles) {
          const dupCheck = await logisticsStore.checkVehicleDuplicateInSupabase(
            veh.registrationNumber,
            veh.id
          );
          if (dupCheck.duplicate) {
            setIsSubmitting(false);
            setSubmissionFeedback(
              dupCheck.message || `Vehicle ${veh.registrationNumber} is already registered on Zuggi.`
            );
            setCurrentStep(3);
            return;
          }
        }
      }
      const agreementsList: Array<{ type: PartnerAgreementType; version: string; title: string }> = [
        {
          type: partnerType === 'fleet_partner' ? 'fleet_partner_agreement' :
                partnerType === 'driver' ? 'driver_terms_conditions' : 'vehicle_owner_agreement',
          version: CURRENT_AGREEMENT_VERSION,
          title: PARTNER_AGREEMENTS[partnerType === 'fleet_partner' ? 'fleet_partner_agreement' : partnerType === 'driver' ? 'driver_terms_conditions' : 'vehicle_owner_agreement'].title
        },
        {
          type: 'privacy_policy',
          version: CURRENT_AGREEMENT_VERSION,
          title: PARTNER_AGREEMENTS.privacy_policy.title
        },
        {
          type: 'gps_tracking_consent',
          version: CURRENT_AGREEMENT_VERSION,
          title: PARTNER_AGREEMENTS.gps_tracking_consent.title
        },
        {
          type: 'load_booking_transport_terms',
          version: CURRENT_AGREEMENT_VERSION,
          title: PARTNER_AGREEMENTS.load_booking_transport_terms.title
        }
      ];

      const submitted = logisticsStore.submitPartnerApplication({
        userId: currentUser.id,
        partnerType,
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        pincode: pincode.trim(),
        profilePhotoUrl: selfieUrl || undefined,
        emergencyContact: partnerType !== 'fleet_partner' ? {
          name: emergencyName || 'Family Member',
          phone: emergencyPhone || phone,
          relationship: emergencyRelation
        } : undefined,
        pan: panNumber.trim().toUpperCase(),
        aadhaarNumber: aadhaarNumber.trim(),
        gstin: gstin.trim().toUpperCase(),
        companyDetails: partnerType === 'fleet_partner' ? {
          companyName: companyName.trim(),
          authorizedRepName: repName.trim(),
          authorizedRepDesignation: repDesignation.trim(),
          authorizedRepPhone: repPhone.trim(),
          businessAddress: `${address}, ${city}, ${state} - ${pincode}`,
          pan: panNumber.trim().toUpperCase(),
          gstin: gstin.trim().toUpperCase()
        } : undefined,
        bankDetails: {
          accountHolderName: accountHolder.trim(),
          accountNumber: accountNumber.trim(),
          ifscCode: ifscCode.trim().toUpperCase(),
          bankName: bankName.trim(),
          upiId: upiId.trim(),
          isVerified: false
        },
        registeredVehicles: partnerType !== 'driver' ? normalizedVehicles : [],
        registeredDrivers: partnerType === 'fleet_partner' ? registeredDrivers : undefined,
        documents,
        acceptance: {
          userId: currentUser.id,
          partnerType,
          legalFullName: electronicSignatureName.trim(),
          agreedToMainTerms,
          agreedToPrivacy,
          agreedToGpsTracking,
          timestamp: new Date().toISOString(),
          agreements: agreementsList
        }
      });

      // Persist structured KYC photo URLs directly onto zuggi_users for Admin Lightbox & Shipper Trip Card
      const dlDoc = documents.find((d) => d.category === 'dl');
      const panDoc = documents.find((d) => d.category === 'pan');
      const aadhaarDoc = documents.find((d) => d.category === 'aadhaar');
      logisticsStore.saveUser({
        ...currentUser,
        name: fullName.trim() || currentUser.name,
        city: city.trim() || currentUser.city,
        state: state.trim() || currentUser.state,
        pan: panNumber.trim().toUpperCase() || currentUser.pan,
        gstin: gstin.trim().toUpperCase() || currentUser.gstin,
        selfieUrl: selfieUrl || currentUser.selfieUrl,
        dlUrl: dlDoc?.fileUrl || currentUser.dlUrl,
        panUrl: panDoc?.fileUrl || currentUser.panUrl,
        aadhaarUrl: aadhaarDoc?.fileUrl || currentUser.aadhaarUrl,
        kycStatus: currentUser.kycStatus === 'APPROVED' ? 'APPROVED' : 'PENDING'
      });

      if (accountNumber.trim() || upiId.trim() || ifscCode.trim()) {
        logisticsStore.updateUserBankDetails(
          currentUser.id,
          {
            accountHolderName: accountHolder.trim(),
            bankName: bankName.trim(),
            accountNumber: accountNumber.trim(),
            ifscCode: ifscCode.trim().toUpperCase(),
            upiId: upiId.trim()
          },
          panNumber.trim().toUpperCase()
        );
      }

      setExistingApp(submitted);
      setIsSubmitting(false);
      setSubmissionFeedback('Partner application submitted successfully! Your documents are now in the compliance verification queue.');
      if (onSuccess) onSuccess();
    } catch (err: any) {
      setIsSubmitting(false);
      setSubmissionFeedback(err?.message || 'Failed to submit application. Please check all fields.');
    }
  };

  const handleDocUploadFile = async (doc: PartnerUploadedDoc, idx: number, file?: File | null) => {
    if (!file) return;
    const allowedTypes = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf']);
    if (!allowedTypes.has((file.type || '').toLowerCase()) || file.size > 10 * 1024 * 1024) {
      showToast('Please select a JPG, PNG, WebP image or PDF under 10 MB.', 'error');
      return;
    }
    const ocrTypeMap: Partial<Record<string, KycOcrDocumentType>> = {
      pan: 'pan',
      dl: 'dl',
      rc: 'rc',
      aadhaar: 'aadhaar',
      bank: 'bank'
    };
    const ocrType = ocrTypeMap[doc.category];
    if (ocrType) {
      setScanningDocKey(doc.id);
      setOcrNoticeByKey((prev) => {
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
    }
    try {
      const partnerCode = resolveDisplayPartnerId(currentUser);
      const docTag = String(doc.category || 'DOC').toUpperCase();
      const uploadP = uploadToGoogleDrive(file, {
        folder: 'Partner_KYC',
        fileName: `${partnerCode}_${docTag}.jpg`
      });
      const ocrP = ocrType
        ? kycClient.extractDocument(file, ocrType).catch(() => null)
        : Promise.resolve(null);
      const [uploadRes, ocrRes] = await Promise.all([uploadP, ocrP]);

      const updated = [...documents];
      updated[idx].fileUrl = uploadRes.url;
      updated[idx].status = 'pending';
      updated[idx].rejectionReason = undefined;

      if (ocrType && ocrRes) {
        if (ocrRes.success && ocrRes.extractedData) {
          const d = ocrRes.extractedData;
          if (ocrType === 'pan') {
            if (d.panNumber) {
              updated[idx].documentNumber = d.panNumber.toUpperCase();
              setPanNumber(d.panNumber.toUpperCase());
            }
            if (d.fullName && !fullName.trim()) setFullName(d.fullName);
          } else if (ocrType === 'dl') {
            if (d.dlNumber) updated[idx].documentNumber = d.dlNumber.toUpperCase();
            if (d.validUpto) updated[idx].expiryDate = d.validUpto;
            if (d.vehicleClasses) updated[idx].vehicleClass = d.vehicleClasses;
          } else if (ocrType === 'rc') {
            if (d.registrationNumber) {
              const normalizedOcrReg = normalizeVehicleNumber(d.registrationNumber);
              updated[idx].documentNumber = normalizedOcrReg;
              setRegisteredVehicles((prev) =>
                prev.map((v, vIdx) =>
                  vIdx === 0
                    ? {
                        ...v,
                        registrationNumber: normalizedOcrReg,
                        modelName: d.vehicleModel || v.modelName,
                        fitnessExpiry: d.fitnessValidUpto || v.fitnessExpiry,
                        insuranceExpiry: d.insuranceValidUpto || v.insuranceExpiry
                      }
                    : v
                )
              );
            }
            if (d.fitnessValidUpto) updated[idx].expiryDate = d.fitnessValidUpto;
          } else if (ocrType === 'aadhaar') {
            if (d.aadhaarLast4) {
              updated[idx].documentNumber = `XXXX XXXX ${d.aadhaarLast4}`;
              setAadhaarNumber(`XXXX XXXX ${d.aadhaarLast4}`);
            }
            if (d.address && !address.trim()) setAddress(d.address);
          }
          setAutoFilledDocKeys((prev) => ({ ...prev, [doc.id]: true }));
        } else {
          setOcrNoticeByKey((prev) => ({
            ...prev,
            [doc.id]:
              ocrRes.message ||
              'Image appears blurry. Please re-upload a clearer photo or enter details manually.'
          }));
        }
      }
      setDocuments(updated);
      showToast(`${docTag} uploaded securely to Google Drive.`, 'success');
    } catch (err: any) {
      showToast(
        err?.message ||
          'Document upload to Google Drive failed. Please check your connection and try again.',
        'error'
      );
    } finally {
      setScanningDocKey(null);
    }
  };

  if (!isOpen) return null;

  const inputClass =
    'w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-[#0F172A] placeholder:text-slate-400 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition';

  const statusPillClass =
    existingApp?.status === 'APPROVED'
      ? 'bg-emerald-50 text-emerald-700'
      : existingApp?.status === 'DOCUMENTS_REQUIRED'
      ? 'bg-amber-50 text-amber-800'
      : existingApp?.status === 'REJECTED' || existingApp?.status === 'SUSPENDED'
      ? 'bg-rose-50 text-rose-700'
      : 'bg-sky-50 text-sky-700';

  const onboardingSteps = [
    { num: 1, title: 'Profile' },
    { num: 2, title: 'Bank' },
    { num: 3, title: partnerType === 'fleet_partner' ? 'Fleet' : partnerType === 'driver' ? 'License' : 'Vehicle' },
    { num: 4, title: 'KYC Docs' },
    { num: 5, title: 'Submit' }
  ];

  return (
    <>
      <BottomSheet
        isOpen={isOpen}
        onClose={onClose}
        maxWidthClass="sm:max-w-3xl"
        noBodyPadding
        bodyClassName="bg-[#F4F6F9]"
        preventBackdropClose={isSubmitting}
        title="Partner Onboarding & KYC"
        subtitle="RC, Commercial DL, Partner KYC & Legal Sign-off"
        icon={<Truck className="w-5 h-5" />}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2.5 py-0.5 rounded-full bg-orange-50 text-[#F97316] text-[10px] font-bold tabular-nums">
              Step {currentStep} of 5
            </span>
            {existingApp && (
              <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase ${statusPillClass}`}>
                {existingApp.status.replace('_', ' ')}
              </span>
            )}
          </div>
        }
        footer={
          <div className="flex items-center justify-between gap-2.5">
            {currentStep > 1 ? (
              <button
                type="button"
                onClick={() => setCurrentStep(currentStep - 1)}
                className="h-12 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] text-sm font-bold flex items-center gap-1.5 whitespace-nowrap transition-all cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="h-12 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#64748B] hover:text-[#0F172A] text-sm font-bold whitespace-nowrap transition-all cursor-pointer shrink-0"
              >
                Close
              </button>
            )}

            {currentStep < 5 ? (
              <button
                type="button"
                onClick={() => setCurrentStep(currentStep + 1)}
                className="flex-1 h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold shadow-md shadow-orange-500/20 flex items-center justify-center gap-2 whitespace-nowrap transition-all cursor-pointer"
              >
                <span>Save &amp; Continue</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmitOnboarding}
                disabled={isSubmitting}
                className="flex-1 h-12 px-5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-sm font-bold shadow-md shadow-orange-500/20 flex items-center justify-center gap-2 whitespace-nowrap transition-all disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>Submit Application</span>
              </button>
            )}
          </div>
        }
      >
        {/* Slim Progress Bar & Stepper Tabs */}
        <div className="bg-white border-b border-slate-100 sticky top-0 z-10">
          <div className="w-full h-1.5 bg-slate-200/80">
            <div
              className="h-full bg-[#F97316] transition-all duration-300"
              style={{ width: `${(currentStep / 5) * 100}%` }}
            />
          </div>
          <div className="flex items-center overflow-x-auto no-scrollbar px-3.5 sm:px-6 py-2.5 gap-2">
            {onboardingSteps.map((step) => {
              const active = currentStep === step.num;
              const completed = currentStep > step.num;
              return (
                <button
                  key={step.num}
                  type="button"
                  onClick={() => setCurrentStep(step.num)}
                  className={`min-h-[44px] flex items-center gap-2 px-3.5 py-2 rounded-2xl whitespace-nowrap text-xs font-bold transition-all active:scale-[0.98] cursor-pointer shrink-0 ${
                    active
                      ? 'bg-[#F97316] text-white shadow-sm shadow-orange-500/20'
                      : completed
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-slate-50 text-[#64748B] hover:text-[#0F172A] border border-slate-200/70'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold tabular-nums ${
                      active
                        ? 'bg-white text-[#F97316]'
                        : completed
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white text-[#64748B]'
                    }`}
                  >
                    {completed ? '✓' : step.num}
                  </span>
                  <span>{step.title}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Existing Status Banner if under review or documents required */}
        {existingApp && existingApp.status !== 'APPROVED' && (
          <div
            className={`mx-3.5 sm:mx-6 mt-4 p-4 rounded-2xl border text-xs flex items-start gap-3 ${
              existingApp.status === 'DOCUMENTS_REQUIRED'
                ? 'bg-amber-50 border-amber-200/70 text-amber-900'
                : existingApp.status === 'REJECTED'
                ? 'bg-rose-50 border-rose-200/70 text-rose-800'
                : 'bg-sky-50 border-sky-200/70 text-sky-900'
            }`}
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <span className="font-bold block">
                Application Status: {existingApp.status.replace('_', ' ')}
              </span>
              <p className="text-xs leading-relaxed opacity-90">
                {existingApp.status === 'DOCUMENTS_REQUIRED'
                  ? existingApp.requestedChangesNotes ||
                    'The compliance desk requested updated or clearer copies of your documents. Review Step 4 and re-submit.'
                  : existingApp.status === 'SUBMITTED' || existingApp.status === 'UNDER_REVIEW'
                  ? 'Your application and uploaded documents are currently being checked. Bidding will unlock immediately upon approval.'
                  : existingApp.status === 'REJECTED'
                  ? `Application rejected: ${existingApp.rejectionReason || 'Documents did not meet statutory compliance requirements.'}`
                  : 'Your partner account is pending administrative verification.'}
              </p>
            </div>
          </div>
        )}

        {/* Modal Content Scroll Area */}
        <div className="p-3.5 sm:p-6 space-y-4 sm:space-y-5 text-[#0F172A] min-w-0 max-w-full">
          {/* STEP 1: PARTNER TYPE & PERSONAL / BUSINESS PROFILE */}
          {currentStep === 1 && (
            <div className="space-y-4 sm:space-y-5">
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-3">
                <label className="text-xs font-bold text-[#64748B] uppercase tracking-wider block">
                  Select Partner Registration Category
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {[
                    {
                      type: 'individual_owner',
                      title: 'Individual Owner',
                      desc: 'Own 1-2 trucks or pickups. Drive yourself or hire a driver.',
                      icon: Truck
                    },
                    {
                      type: 'driver',
                      title: 'Commercial Driver',
                      desc: 'Hold a commercial DL. Seek driving jobs with fleet trucks.',
                      icon: UserCheck
                    },
                    {
                      type: 'fleet_partner',
                      title: 'Fleet Transporter',
                      desc: 'Transport company with multiple vehicles and drivers.',
                      icon: Building2
                    }
                  ].map((opt) => {
                    const Icon = opt.icon;
                    const isSel = partnerType === opt.type;
                    return (
                      <button
                        key={opt.type}
                        type="button"
                        onClick={() => handlePartnerTypeChange(opt.type as PartnerType)}
                        className={`text-left p-4 rounded-2xl border transition-all active:scale-[0.98] cursor-pointer flex flex-col justify-between ${
                          isSel
                            ? 'bg-orange-50/70 border-[#F97316] ring-2 ring-orange-500/15'
                            : 'bg-slate-50 border-slate-200/70 hover:bg-white hover:border-slate-300'
                        }`}
                      >
                        <div className="space-y-2 w-full">
                          <div className="flex items-center justify-between">
                            <div
                              className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                                isSel ? 'bg-[#F97316] text-white' : 'bg-white text-[#0F172A] shadow-xs'
                              }`}
                            >
                              <Icon className="w-5 h-5" />
                            </div>
                            <span
                              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                                isSel ? 'border-[#F97316] bg-[#F97316]' : 'border-slate-300 bg-white'
                              }`}
                            >
                              {isSel && <span className="w-2 h-2 rounded-full bg-white" />}
                            </span>
                          </div>
                          <span className="font-bold text-[#0F172A] text-sm block tracking-tight">
                            {opt.title}
                          </span>
                          <p className="text-xs text-[#64748B] leading-relaxed">{opt.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Corporate Details if Fleet Partner */}
              {partnerType === 'fleet_partner' && (
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4">
                  <span className="text-xs font-bold text-[#F97316] uppercase tracking-wider block">
                    Enterprise Transport Company Info
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                        Company / Fleet Legal Name *
                      </label>
                      <input
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="e.g. Brahmaputra Logistics Pvt Ltd"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                        Company PAN *
                      </label>
                      <input
                        type="text"
                        value={panNumber}
                        onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                        placeholder="e.g. AABCB9182F"
                        className={`${inputClass} font-semibold uppercase tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                        GSTIN Number (If Applicable)
                      </label>
                      <input
                        type="text"
                        value={gstin}
                        onChange={(e) => setGstin(e.target.value.toUpperCase())}
                        placeholder="e.g. 18AABCB9182F1Z8"
                        className={`${inputClass} font-semibold uppercase tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                        Authorised Signatory Name *
                      </label>
                      <input
                        type="text"
                        value={repName}
                        onChange={(e) => setRepName(e.target.value)}
                        placeholder="e.g. Pranjal Baruah"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Personal Profile Details */}
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4">
                <span className="text-xs font-bold text-[#0F172A] uppercase tracking-wider block">
                  {partnerType === 'fleet_partner'
                    ? 'Authorised Representative Profile'
                    : 'Partner Profile Details'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                      Full Name (As on Gov ID) *
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Full Legal Name"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                      Mobile Phone *
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile"
                      className={`${inputClass} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@transport.in"
                      className={inputClass}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                      Physical / Business Address *
                    </label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Street, Landmark, Ward"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">City *</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="City"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                      PIN Code *
                    </label>
                    <input
                      type="text"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      placeholder="786001"
                      className={`${inputClass} tabular-nums`}
                    />
                  </div>
                </div>

                {partnerType !== 'fleet_partner' && (
                  <div className="pt-3 border-t border-slate-200/80 space-y-3">
                    <span className="text-xs font-bold text-[#0F172A] block">
                      Emergency Contact Information
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                      <div>
                        <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                          Contact Name *
                        </label>
                        <input
                          type="text"
                          value={emergencyName}
                          onChange={(e) => setEmergencyName(e.target.value)}
                          placeholder="Relative name"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                          Contact Phone *
                        </label>
                        <input
                          type="tel"
                          value={emergencyPhone}
                          onChange={(e) => setEmergencyPhone(e.target.value)}
                          placeholder="Emergency phone"
                          className={`${inputClass} tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                          Relationship
                        </label>
                        <select
                          value={emergencyRelation}
                          onChange={(e) => setEmergencyRelation(e.target.value)}
                          className={inputClass}
                        >
                          <option value="Brother">Brother</option>
                          <option value="Father">Father</option>
                          <option value="Spouse">Spouse</option>
                          <option value="Friend / Co-Driver">Friend / Co-Driver</option>
                          <option value="Manager">Manager</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: BANK & SETTLEMENT DETAILS */}
          {currentStep === 2 && (
            <div className="space-y-4 sm:space-y-5">
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex items-start gap-3 text-xs">
                <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="font-bold text-[#0F172A] block">
                    Direct Partner Settlement Account
                  </span>
                  <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                    Used for direct freight remittances, GST commission receipts, and partner billing records. Platform commission is settled via official Zuggi UPI after trip completion.
                  </p>
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4">
                <span className="text-xs font-bold text-[#0F172A] uppercase tracking-wider block">
                  Beneficiary Bank Account Details
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                      Account Holder Legal Name *
                    </label>
                    <input
                      type="text"
                      value={accountHolder}
                      onChange={(e) => setAccountHolder(e.target.value)}
                      placeholder="Must match PAN / Passbook"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                      Bank Account Number *
                    </label>
                    <input
                      type="text"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="Account Number"
                      className={`${inputClass} tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                      Bank IFSC Code *
                    </label>
                    <input
                      type="text"
                      value={ifscCode}
                      onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                      placeholder="e.g. HDFC0000128"
                      className={`${inputClass} font-semibold uppercase tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                      Bank Name &amp; Branch *
                    </label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="Bank Name"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                      Instant Payout UPI ID (VPA)
                    </label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="e.g. phone@upi or transporter@okaxis"
                      className={`${inputClass} font-semibold`}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: FLEET & VEHICLE SPECIFICATIONS */}
          {currentStep === 3 && (
            <div className="space-y-4 sm:space-y-5">
              {partnerType !== 'driver' ? (
                <div className="space-y-4">
                  <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <h4 className="text-sm font-bold text-[#0F172A] tracking-tight tabular-nums">
                        Registered Vehicles ({registeredVehicles.length})
                      </h4>
                      <p className="text-xs text-[#64748B]">
                        {partnerType === 'fleet_partner'
                          ? 'Add all vehicles in your commercial fleet.'
                          : 'Your primary commercial vehicle registration.'}
                      </p>
                    </div>
                    {partnerType === 'fleet_partner' && (
                      <button
                        type="button"
                        onClick={handleAddVehicle}
                        className="h-12 flex items-center gap-1.5 px-4 rounded-2xl bg-orange-50 hover:bg-orange-100 active:scale-[0.98] text-[#F97316] text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add Vehicle</span>
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    {registeredVehicles.map((veh, idx) => (
                      <div key={veh.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4">
                        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                          <span className="font-bold text-sm text-[#0F172A] flex items-center gap-2 tabular-nums min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
                              <Truck className="w-4 h-4" />
                            </span>
                            <span className="truncate">
                              Vehicle #{idx + 1}: {formatVehicleNumberDisplay(veh.registrationNumber, 'NEW')}
                            </span>
                          </span>
                          {registeredVehicles.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveVehicle(veh.id)}
                              className="min-h-[44px] min-w-[44px] text-rose-600 hover:bg-rose-50 active:scale-[0.98] rounded-xl flex items-center justify-center transition cursor-pointer shrink-0"
                              aria-label="Remove vehicle"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                          <div>
                            <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                              Registration Number *
                            </label>
                            <input
                              type="text"
                              value={veh.registrationNumber}
                              placeholder="AS01DH3748"
                              maxLength={12}
                              onChange={(e) => {
                                const updated = [...registeredVehicles];
                                updated[idx].registrationNumber = normalizeVehicleNumber(e.target.value);
                                setRegisteredVehicles(updated);
                              }}
                              className={`w-full h-12 px-4 rounded-xl bg-slate-50 border font-bold uppercase tabular-nums text-sm text-[#0F172A] focus:bg-white outline-none transition ${
                                veh.registrationNumber && !validateVehicleNumber(veh.registrationNumber).valid
                                  ? 'border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                                  : 'border-slate-200 focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10'
                              }`}
                            />
                            {veh.registrationNumber && !validateVehicleNumber(veh.registrationNumber).valid && (
                              <p className="mt-1 text-[11px] font-medium text-rose-600">
                                {validateVehicleNumber(veh.registrationNumber).error}
                              </p>
                            )}
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                              Model &amp; Make *
                            </label>
                            <input
                              type="text"
                              value={veh.modelName}
                              onChange={(e) => {
                                const updated = [...registeredVehicles];
                                updated[idx].modelName = e.target.value;
                                setRegisteredVehicles(updated);
                              }}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                              Payload Capacity (Kg) *
                            </label>
                            <input
                              type="number"
                              value={veh.capacityKg}
                              onChange={(e) => {
                                const updated = [...registeredVehicles];
                                updated[idx].capacityKg = Number(e.target.value);
                                setRegisteredVehicles(updated);
                              }}
                              className={`${inputClass} tabular-nums`}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                          <div>
                            <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                              Commercial Permit Type
                            </label>
                            <select
                              value={veh.permitType}
                              onChange={(e) => {
                                const updated = [...registeredVehicles];
                                updated[idx].permitType = e.target.value as any;
                                setRegisteredVehicles(updated);
                              }}
                              className={inputClass}
                            >
                              <option value="state">Intra-State (Assam Commercial)</option>
                              <option value="all_northeast">All North-East Corridor (7 Sisters)</option>
                              <option value="national">National Permit (All India Commercial)</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                              Fitness Expiry Date
                            </label>
                            <input
                              type="date"
                              value={veh.fitnessExpiry || '2026-10-31'}
                              onChange={(e) => {
                                const updated = [...registeredVehicles];
                                updated[idx].fitnessExpiry = e.target.value;
                                setRegisteredVehicles(updated);
                              }}
                              className={`${inputClass} tabular-nums`}
                            />
                          </div>
                          <div>
                            <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                              PUC Expiry Date
                            </label>
                            <input
                              type="date"
                              value={veh.pucExpiry || '2026-08-31'}
                              onChange={(e) => {
                                const updated = [...registeredVehicles];
                                updated[idx].pucExpiry = e.target.value;
                                setRegisteredVehicles(updated);
                              }}
                              className={`${inputClass} tabular-nums`}
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Fleet Drivers if Fleet Partner */}
                  {partnerType === 'fleet_partner' && (
                    <div className="space-y-4 pt-2">
                      <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex items-center justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <h4 className="text-sm font-bold text-[#0F172A] tracking-tight tabular-nums">
                            Employed Fleet Drivers ({registeredDrivers.length})
                          </h4>
                          <p className="text-xs text-[#64748B]">
                            Drivers authorized to operate trucks under your fleet account.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleAddDriver}
                          className="h-12 flex items-center gap-1.5 px-4 rounded-2xl bg-orange-50 hover:bg-orange-100 active:scale-[0.98] text-[#F97316] text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Add Driver</span>
                        </button>
                      </div>

                      <div className="space-y-3">
                        {registeredDrivers.map((drv, idx) => (
                          <div key={drv.id} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4">
                            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                              <span className="font-bold text-sm text-[#0F172A] flex items-center gap-2 min-w-0">
                                <span className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                                  <UserCheck className="w-4 h-4" />
                                </span>
                                <span className="truncate">
                                  Driver #{idx + 1}: {drv.fullName}
                                </span>
                              </span>
                              {registeredDrivers.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDriver(drv.id)}
                                  className="min-h-[44px] min-w-[44px] text-rose-600 hover:bg-rose-50 active:scale-[0.98] rounded-xl flex items-center justify-center transition cursor-pointer shrink-0"
                                  aria-label="Remove driver"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                              <div>
                                <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                                  Driver Full Name *
                                </label>
                                <input
                                  type="text"
                                  value={drv.fullName}
                                  onChange={(e) => {
                                    const updated = [...registeredDrivers];
                                    updated[idx].fullName = e.target.value;
                                    setRegisteredDrivers(updated);
                                  }}
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                                  Mobile Phone *
                                </label>
                                <input
                                  type="tel"
                                  value={drv.phone}
                                  onChange={(e) => {
                                    const updated = [...registeredDrivers];
                                    updated[idx].phone = e.target.value;
                                    setRegisteredDrivers(updated);
                                  }}
                                  className={`${inputClass} tabular-nums`}
                                />
                              </div>
                              <div>
                                <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                                  Commercial DL Number *
                                </label>
                                <input
                                  type="text"
                                  value={drv.dlNumber}
                                  onChange={(e) => {
                                    const updated = [...registeredDrivers];
                                    updated[idx].dlNumber = e.target.value.toUpperCase();
                                    setRegisteredDrivers(updated);
                                  }}
                                  className={`${inputClass} font-semibold uppercase tabular-nums`}
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Commercial Driver Profile */
                <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 sm:p-5 space-y-4">
                  <span className="text-xs font-bold text-[#F97316] uppercase tracking-wider block">
                    Commercial Driving License Endorsement
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                        Driving License Number *
                      </label>
                      <input
                        type="text"
                        defaultValue="AS-03-20150029182"
                        className={`${inputClass} font-semibold uppercase tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                        Authorized Vehicle Classes *
                      </label>
                      <input
                        type="text"
                        defaultValue="LMV-TR, HGV, TRANS"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-[#64748B] block mb-1.5">
                        DL Expiry Date *
                      </label>
                      <input
                        type="date"
                        defaultValue="2029-06-30"
                        className={`${inputClass} tabular-nums`}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 4: KYC & DOCUMENT VAULT */}
          {currentStep === 4 && (
            <div className="space-y-4">
              {/* Mandatory Live Selfie Capture (Front Camera, Blocks Gallery Upload) */}
              <LiveSelfieCapture
                value={selfieUrl}
                onChange={(dataUrl) => setSelfieUrl(dataUrl)}
                required={partnerType !== 'fleet_partner'}
                darkTheme={false}
              />

              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 flex items-start gap-3 text-xs">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="font-bold text-[#0F172A] block">
                    Statutory Document Uploads (DL, PAN, Aadhaar &amp; Truck Docs)
                  </span>
                  <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                    Capture a live photo or pick a clear file from gallery/PDF. OCR automatically reads PAN, DL, RC, and Aadhaar details.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {documents.map((doc, idx) => {
                  const isScanning = scanningDocKey === doc.id;
                  const docBadge =
                    doc.status === 'verified'
                      ? 'bg-emerald-50 text-emerald-700'
                      : doc.status === 'rejected'
                      ? 'bg-rose-50 text-rose-700'
                      : doc.fileUrl
                      ? 'bg-sky-50 text-sky-700'
                      : 'bg-amber-50 text-amber-800';
                  return (
                    <div
                      key={doc.id}
                      className={`p-4 rounded-2xl bg-white border shadow-sm space-y-3.5 transition min-w-0 ${
                        doc.status === 'rejected'
                          ? 'border-rose-200'
                          : doc.fileUrl
                          ? 'border-emerald-200/80'
                          : 'border-slate-100'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <span className="font-bold text-[#0F172A] text-xs sm:text-sm block truncate">
                              {doc.name}
                            </span>
                            <span className="text-[11px] text-[#64748B] tabular-nums block truncate">
                              No: {doc.documentNumber || 'Pending upload / entry'}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold uppercase shrink-0 ${docBadge}`}
                        >
                          {doc.fileUrl && doc.status === 'pending' ? 'Attached' : doc.status}
                        </span>
                      </div>

                      {doc.rejectionReason && (
                        <div className="p-2.5 rounded-xl bg-rose-50 text-xs text-rose-700">
                          <strong>Admin Feedback:</strong> {doc.rejectionReason}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="text-[11px] font-semibold text-[#64748B] block mb-1">
                            Certificate Number
                          </label>
                          <input
                            type="text"
                            value={doc.documentNumber}
                            onChange={(e) => {
                              const updated = [...documents];
                              updated[idx].documentNumber = e.target.value.toUpperCase();
                              setDocuments(updated);
                            }}
                            placeholder="Enter number"
                            className="w-full h-12 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0F172A] uppercase tabular-nums focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition"
                          />
                        </div>
                        {doc.expiryDate !== undefined && (
                          <div>
                            <label className="text-[11px] font-semibold text-[#64748B] block mb-1">
                              Expiry Date
                            </label>
                            <input
                              type="date"
                              value={doc.expiryDate}
                              onChange={(e) => {
                                const updated = [...documents];
                                updated[idx].expiryDate = e.target.value;
                                setDocuments(updated);
                              }}
                              className="w-full h-12 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-[#0F172A] tabular-nums focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none transition"
                            />
                          </div>
                        )}
                      </div>

                      {isScanning && (
                        <div className="p-2.5 rounded-xl bg-orange-50 text-[#F97316] space-y-1.5">
                          <div className="text-xs font-bold flex items-center gap-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span>Scanning document with OCR...</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-orange-100 overflow-hidden">
                            <div className="h-full w-2/3 rounded-full bg-[#F97316] animate-pulse" />
                          </div>
                        </div>
                      )}

                      {autoFilledDocKeys[doc.id] && !isScanning && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-[11px] font-semibold text-emerald-700">
                          <Sparkles className="w-3 h-3" />
                          <span>Auto-filled — please verify</span>
                        </div>
                      )}

                      {ocrNoticeByKey[doc.id] && !isScanning && (
                        <div className="px-3 py-2 rounded-xl bg-amber-50 text-amber-800 text-[11px]">
                          {ocrNoticeByKey[doc.id]}
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <label
                          className={`h-12 px-2.5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                            isScanning ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        >
                          <Camera className="w-3.5 h-3.5 shrink-0" />
                          <span>Take Live Photo</span>
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            disabled={isScanning}
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              handleDocUploadFile(doc, idx, f);
                            }}
                          />
                        </label>

                        <label
                          className={`h-12 px-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition-all cursor-pointer ${
                            isScanning ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        >
                          <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
                          <span>Gallery / PDF</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            disabled={isScanning}
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              e.target.value = '';
                              handleDocUploadFile(doc, idx, f);
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 5: DIGITAL AGREEMENT ACCEPTANCE & LEGAL ACKNOWLEDGEMENT */}
          {currentStep === 5 && (
            <div className="space-y-4 sm:space-y-5">
              <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 space-y-1.5 text-xs">
                <div className="flex items-center gap-2 font-bold text-[#F97316]">
                  <Scale className="w-4 h-4 shrink-0" />
                  <span>Statutory Digital Consent &amp; Electronic Signature (IT Act 2000)</span>
                </div>
                <p className="text-xs leading-relaxed text-[#64748B]">
                  Pursuant to the Indian Carriage by Road Act 2007 and Information Technology Act 2000, review and accept the commercial transport agreement, privacy notice, and continuous GPS telematics consent before submitting.
                </p>
              </div>

              {/* Agreement Review Cards */}
              <div className="space-y-2.5">
                <span className="text-xs font-bold text-[#64748B] uppercase tracking-wider block px-1">
                  Mandatory Statutory Agreements
                </span>

                {[
                  {
                    id:
                      partnerType === 'fleet_partner'
                        ? 'fleet_partner_agreement'
                        : partnerType === 'driver'
                        ? 'driver_terms_conditions'
                        : 'vehicle_owner_agreement',
                    doc:
                      PARTNER_AGREEMENTS[
                        partnerType === 'fleet_partner'
                          ? 'fleet_partner_agreement'
                          : partnerType === 'driver'
                          ? 'driver_terms_conditions'
                          : 'vehicle_owner_agreement'
                      ],
                    label: 'Primary Partner Agreement'
                  },
                  {
                    id: 'privacy_policy',
                    doc: PARTNER_AGREEMENTS.privacy_policy,
                    label: 'DPDP Act 2023 Privacy & Document Retention'
                  },
                  {
                    id: 'gps_tracking_consent',
                    doc: PARTNER_AGREEMENTS.gps_tracking_consent,
                    label: 'Continuous Highway Telematics & Tracking'
                  },
                  {
                    id: 'load_booking_transport_terms',
                    doc: PARTNER_AGREEMENTS.load_booking_transport_terms,
                    label: 'Carriage by Road & Demurrage Terms'
                  }
                ].map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 sm:p-4 rounded-2xl bg-white border border-slate-100 shadow-sm flex items-center justify-between gap-3 text-xs min-w-0"
                  >
                    <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                      <div className="w-9 h-9 rounded-xl bg-orange-50 flex items-center justify-center text-[#F97316] shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-[#0F172A] leading-snug break-words">{item.doc.title}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-[#64748B] font-semibold tabular-nums shrink-0">
                            {item.doc.version}
                          </span>
                        </div>
                        <span className="text-[11px] text-[#64748B] block truncate mt-0.5">{item.label}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveViewingAgreement(item.id as PartnerAgreementType)}
                      className="h-12 px-3.5 rounded-2xl bg-slate-50 hover:bg-orange-50 active:scale-[0.98] text-[#F97316] border border-slate-200/80 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0 whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Read</span>
                    </button>
                  </div>
                ))}
              </div>

              {/* Explicit Consent Checkboxes (NOT Pre-Checked!) */}
              <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-100 shadow-sm space-y-4 text-xs">
                <span className="text-xs font-bold text-[#0F172A] uppercase tracking-wider block">
                  Mandatory Declarations
                </span>

                <label className="flex items-start gap-3 cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={agreedToMainTerms}
                    onChange={(e) => setAgreedToMainTerms(e.target.checked)}
                    className="w-5 h-5 rounded mt-0.5 accent-[#F97316] cursor-pointer shrink-0"
                  />
                  <span className="text-[#64748B] leading-relaxed">
                    I have opened, thoroughly read, and explicitly agree to be bound by the{' '}
                    <strong className="text-[#0F172A]">
                      {
                        PARTNER_AGREEMENTS[
                          partnerType === 'fleet_partner'
                            ? 'fleet_partner_agreement'
                            : partnerType === 'driver'
                            ? 'driver_terms_conditions'
                            : 'vehicle_owner_agreement'
                        ].title
                      }{' '}
                      ({CURRENT_AGREEMENT_VERSION})
                    </strong>{' '}
                    and the Commercial Carriage by Road Terms, including vehicle roadworthiness, 5% platform commission, and cargo shortage liability.
                  </span>
                </label>

                <label className="flex items-start gap-3 cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={agreedToPrivacy}
                    onChange={(e) => setAgreedToPrivacy(e.target.checked)}
                    className="w-5 h-5 rounded mt-0.5 accent-[#F97316] cursor-pointer shrink-0"
                  />
                  <span className="text-[#64748B] leading-relaxed">
                    I explicitly consent to the processing and verification of my personal identity, PAN, Aadhaar, Commercial DL, and Bank account details under the{' '}
                    <strong className="text-[#0F172A]">Partner Data Privacy Policy &amp; DPDP Act, 2023</strong>.
                  </span>
                </label>

                <label className="flex items-start gap-3 cursor-pointer min-h-[44px]">
                  <input
                    type="checkbox"
                    checked={agreedToGpsTracking}
                    onChange={(e) => setAgreedToGpsTracking(e.target.checked)}
                    className="w-5 h-5 rounded mt-0.5 accent-[#F97316] cursor-pointer shrink-0"
                  />
                  <span className="text-[#64748B] leading-relaxed">
                    I explicitly grant consent for continuous smartphone GPS telematics and vehicle location transmission during all active consignment transit milestones to consignors, consignees, and emergency highway support.
                  </span>
                </label>

                {/* Electronic Name Signature */}
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <label className="text-xs font-bold text-[#0F172A] block">
                    Type Your Full Legal Name as Electronic Signature *
                  </label>
                  <input
                    type="text"
                    value={electronicSignatureName}
                    onChange={(e) => setElectronicSignatureName(e.target.value)}
                    placeholder="e.g. Bikash Kalita or Pranjal Baruah"
                    className={`${inputClass} font-semibold`}
                  />
                  <span className="text-[11px] text-[#64748B] block tabular-nums break-words">
                    Timestamp: {new Date().toLocaleString('en-IN')} • Compliance vault record
                  </span>
                </div>
              </div>

              {submissionFeedback && (
                <div
                  className={`p-4 rounded-2xl text-xs font-medium flex items-start gap-2.5 ${
                    submissionFeedback.includes('successfully')
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-rose-50 text-rose-800'
                  }`}
                >
                  {submissionFeedback.includes('successfully') ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  )}
                  <span>{submissionFeedback}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Individual Legal Agreement Viewer Drawer */}
      {activeViewingAgreement && (
        <PartnerAgreementModal
          agreementType={activeViewingAgreement}
          isOpen={true}
          zIndexClass="z-[60]"
          onClose={() => setActiveViewingAgreement(null)}
          onAccept={() => {
            if (activeViewingAgreement === 'privacy_policy') {
              setAgreedToPrivacy(true);
            } else if (activeViewingAgreement === 'gps_tracking_consent') {
              setAgreedToGpsTracking(true);
            } else {
              setAgreedToMainTerms(true);
            }
          }}
          isAlreadyAccepted={
            (activeViewingAgreement === 'privacy_policy' && agreedToPrivacy) ||
            (activeViewingAgreement === 'gps_tracking_consent' && agreedToGpsTracking) ||
            agreedToMainTerms
          }
        />
      )}
    </>
  );
};
