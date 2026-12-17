import React, { useState, useEffect } from 'react';
import {
  Truck,
  ArrowLeft,
  Plus,
  FileText,
  CheckCircle2,
  Layers,
  Loader2,
  Search,
  UserCheck,
  AlertTriangle,
  Upload,
  ShieldCheck
} from 'lucide-react';
import { CommercialVehicle, User, VehicleCategoryType, VehicleDocument } from '../../types';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { uploadToGoogleDrive } from '../../services/driveUpload';
import { resolveDisplayPartnerId } from '../../utils/partnerOnboarding';
import { showToast } from '../shared/Toast';
import {
  formatVehicleNumberDisplay,
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../../utils/vehicleNumber';
import { BottomSheet } from '../shared/BottomSheet';

interface DriverFleetManagementProps {
  currentUser: User;
  onBack: () => void;
}

const ALLOWED_DOC_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf']);

export const DriverFleetManagement: React.FC<DriverFleetManagementProps> = ({
  currentUser,
  onBack
}) => {
  const [vehicles, setVehicles] = useState<CommercialVehicle[]>([]);
  const [showAddVehicleModal, setShowAddVehicleModal] = useState(false);
  const vehicleCategories = logisticsStore.getVehicleCategories();

  // Add Vehicle Form State
  const [regNumber, setRegNumber] = useState('');
  const [category, setCategory] = useState<VehicleCategoryType>('bolero_pickup');
  const [bodyType, setBodyType] = useState<CommercialVehicle['bodyType']>('tarpaulin');
  const [modelName, setModelName] = useState('Mahindra Bolero Maxi Truck Plus');
  const [capacityTons, setCapacityTons] = useState<string>('1.5');
  const [fuelType] = useState<CommercialVehicle['fuelType']>('diesel');
  const [permitType, setPermitType] = useState<CommercialVehicle['permitType']>('all_northeast');

  // Mandatory Vehicle Document Data URLs (rc_url, insurance_url, fitness_url)
  const [rcUrl, setRcUrl] = useState<string>('');
  const [insuranceUrl, setInsuranceUrl] = useState<string>('');
  const [fitnessUrl, setFitnessUrl] = useState<string>('');

  // Driver Phone Lookup State (for new vehicle or assigning existing vehicle)
  const [driverLookupPhone, setDriverLookupPhone] = useState<string>('');
  const [lookingUpDriver, setLookingUpDriver] = useState<boolean>(false);
  const [foundDriver, setFoundDriver] = useState<{
    id: string;
    name: string;
    phone: string;
    selfieUrl: string | null;
    kycStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
    isVerified: boolean;
    city: string;
  } | null>(null);
  const [driverLookupError, setDriverLookupError] = useState<string | null>(null);

  // Quick Assign Driver Modal for an existing vehicle
  const [assignModalVehicle, setAssignModalVehicle] = useState<CommercialVehicle | null>(null);
  const [assignPhone, setAssignPhone] = useState<string>('');
  const [assignSearching, setAssignSearching] = useState<boolean>(false);
  const [assignDriverResult, setAssignDriverResult] = useState<{
    id: string;
    name: string;
    phone: string;
    selfieUrl: string | null;
    kycStatus: 'PENDING' | 'APPROVED' | 'REJECTED';
    isVerified: boolean;
  } | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const update = () => {
      setVehicles(
        logisticsStore.getVehicles().filter(
          (v) =>
            v.ownerId === currentUser.id ||
            v.assignedDriverId === currentUser.id ||
            (currentUser.businessName && v.transporterName === currentUser.businessName)
        )
      );
    };
    update();
    const unsub = logisticsStore.subscribe(update);
    return unsub;
  }, [currentUser.id, currentUser.businessName]);

  const handleCategoryChange = (nextCat: VehicleCategoryType) => {
    setCategory(nextCat);
    const chosen = vehicleCategories.find((c) => c.id === nextCat);
    if (chosen) {
      setCapacityTons(String(chosen.capacityTonnes));
      setModelName(chosen.name);
    }
  };

  const handleUploadVehicleDoc = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'rc' | 'insurance' | 'fitness'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ALLOWED_DOC_TYPES.has((file.type || '').toLowerCase())) {
      showToast('Only JPG, PNG, WebP, or PDF documents are supported.', 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast('Document file must be under 10 MB.', 'error');
      return;
    }
    try {
      const partnerCode = resolveDisplayPartnerId(currentUser);
      const cleanReg = regNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      const docTag = kind === 'rc' ? 'RC' : kind === 'insurance' ? 'Insurance' : 'Fitness';
      const fileName = cleanReg ? `${partnerCode}_${cleanReg}_${docTag}.jpg` : `${partnerCode}_${docTag}.jpg`;
      const result = await uploadToGoogleDrive(file, {
        folder: 'Partner_KYC',
        fileName
      });
      if (kind === 'rc') setRcUrl(result.url);
      if (kind === 'insurance') setInsuranceUrl(result.url);
      if (kind === 'fitness') setFitnessUrl(result.url);
      showToast(`${docTag} uploaded securely to Google Drive.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Document upload to Google Drive failed. Please retry.', 'error');
    }
  };

  const handleLookupDriverForNewTruck = async () => {
    const digits = driverLookupPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setDriverLookupError('Enter a valid 10-digit Driver mobile number.');
      return;
    }
    setLookingUpDriver(true);
    setDriverLookupError(null);
    setFoundDriver(null);
    try {
      const res = await zuggiOpsClient.lookupDriverByPhone(digits.slice(-10));
      if (res.success && res.driver) {
        setFoundDriver(res.driver);
      } else {
        setDriverLookupError(res.message || 'No registered driver found with this phone number.');
      }
    } catch {
      setDriverLookupError('Could not query driver directory. Please retry.');
    } finally {
      setLookingUpDriver(false);
    }
  };

  const handleLookupDriverForExistingTruck = async () => {
    const digits = assignPhone.replace(/\D/g, '');
    if (digits.length < 10) {
      setAssignError('Enter a valid 10-digit Driver mobile number.');
      return;
    }
    setAssignSearching(true);
    setAssignError(null);
    setAssignDriverResult(null);
    try {
      const res = await zuggiOpsClient.lookupDriverByPhone(digits.slice(-10));
      if (res.success && res.driver) {
        setAssignDriverResult(res.driver);
      } else {
        setAssignError(res.message || 'No registered driver found with this phone number.');
      }
    } catch {
      setAssignError('Lookup failed. Please retry.');
    } finally {
      setAssignSearching(false);
    }
  };

  const handleConfirmAssignDriver = () => {
    if (!assignModalVehicle || !assignDriverResult) return;
    const isDriverApproved =
      assignDriverResult.kycStatus === 'APPROVED' || assignDriverResult.isVerified;
    const updated: CommercialVehicle = {
      ...assignModalVehicle,
      assignedDriverId: assignDriverResult.id,
      driverName: assignDriverResult.name,
      driverPhone: assignDriverResult.phone,
      isAvailable: isDriverApproved
    };
    logisticsStore.saveVehicle(updated);
    showToast(
      isDriverApproved
        ? `Verified driver ${assignDriverResult.name} assigned to ${updated.registrationNumber}.`
        : `Driver ${assignDriverResult.name} linked (truck stays unavailable until driver KYC is approved).`,
      isDriverApproved ? 'success' : 'info'
    );
    setAssignModalVehicle(null);
    setAssignPhone('');
    setAssignDriverResult(null);
    setAssignError(null);
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const regCheck = validateVehicleNumber(regNumber, { required: true });
    if (!regCheck.valid) {
      showToast(regCheck.error || 'Enter a valid vehicle registration number (e.g., AS01DH3748).', 'error');
      return;
    }

    if (!rcUrl) {
      showToast('Please upload the Vehicle RC document.', 'error');
      return;
    }
    setIsSaving(true);

    const parsedTons = Math.max(0.5, Number(capacityTons) || 1.5);
    const capacityKg = Math.round(parsedTons * 1000);
    const normalizedReg = regCheck.normalized;

    const dupCheck = await logisticsStore.checkVehicleDuplicateInSupabase(normalizedReg);
    if (dupCheck.duplicate) {
      showToast(
        dupCheck.message || `Vehicle ${normalizedReg} is already registered on Zuggi.`,
        'error'
      );
      setIsSaving(false);
      return;
    }

    const isSelfDriver = currentUser.role === 'driver';
    const assignedDriverId = foundDriver?.id || (isSelfDriver ? currentUser.id : undefined);
    const assignedDriverVerified = foundDriver
      ? foundDriver.kycStatus === 'APPROVED' || foundDriver.isVerified
      : isSelfDriver && (currentUser.kycStatus === 'APPROVED' || Boolean(currentUser.isVerified));

    const initialDocs: VehicleDocument[] = [
      {
        id: `doc_rc_${Date.now()}`,
        type: 'rc',
        documentNumber: normalizedReg.replace(/[^A-Za-z0-9]/g, ''),
        documentUrl: rcUrl,
        expiryDate: '2035-05-15',
        verificationStatus: 'pending'
      },
      ...(insuranceUrl
        ? [
            {
              id: `doc_ins_${Date.now()}`,
              type: 'insurance' as const,
              documentNumber: `POL-${Date.now().toString().slice(-6)}`,
              documentUrl: insuranceUrl,
              expiryDate: '2027-06-30',
              verificationStatus: 'pending' as const
            }
          ]
        : []),
      ...(fitnessUrl
        ? [
            {
              id: `doc_fit_${Date.now()}`,
              type: 'fitness' as const,
              documentNumber: `FIT-${Date.now().toString().slice(-4)}`,
              documentUrl: fitnessUrl,
              expiryDate: '2027-12-15',
              verificationStatus: 'pending' as const
            }
          ]
        : [])
    ];

    const newVehicle: CommercialVehicle = {
      id: `veh_${Date.now()}`,
      ownerId: currentUser.id,
      assignedDriverId,
      transporterName: currentUser.businessName || currentUser.name,
      registrationNumber: normalizedReg,
      category,
      bodyType,
      capacityKg,
      capacityTons: parsedTons,
      modelName: modelName.trim() || 'Commercial Truck',
      fuelType,
      permitType,
      currentLocation: {
        lat: 26.1445,
        lng: 91.7362,
        address: currentUser.city || 'Guwahati',
        city: currentUser.city || 'Guwahati'
      },
      isOnline: Boolean(assignedDriverId && assignedDriverVerified),
      // Unassigned trucks strictly stay isAvailable = false until a verified driver is assigned
      isAvailable: Boolean(assignedDriverId && assignedDriverVerified),
      verificationStatus: 'pending',
      photoUrl: rcUrl || '',
      rcUrl,
      insuranceUrl: insuranceUrl || undefined,
      fitnessUrl: fitnessUrl || undefined,
      documents: initialDocs,
      driverName: foundDriver?.name || (isSelfDriver ? currentUser.name : undefined),
      driverPhone: foundDriver?.phone || (isSelfDriver ? currentUser.phone : undefined),
      driverRating: 5.0,
      completedTrips: 0
    };

    try {
      const syncResult = await logisticsStore.saveVehicleAndSync(newVehicle, { silent: true });
      if (!syncResult.ok) {
        showToast(syncResult.message || 'Could not save vehicle to database.', 'error');
        return;
      }
      showToast(
        assignedDriverId
          ? `Truck ${formatVehicleNumberDisplay(newVehicle.registrationNumber)} added and queued for Admin RC verification.`
          : `Truck ${formatVehicleNumberDisplay(newVehicle.registrationNumber)} saved as Unavailable — assign a verified driver to unlock bidding.`,
        'success'
      );
      setShowAddVehicleModal(false);
      setRegNumber('');
      setRcUrl('');
      setInsuranceUrl('');
      setFitnessUrl('');
      setDriverLookupPhone('');
      setFoundDriver(null);
      setDriverLookupError(null);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="min-h-[44px] flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#0F172A] hover:bg-slate-50 transition cursor-pointer active:scale-[0.98]"
        >
          <ArrowLeft className="w-4 h-4 text-[#64748B]" />
          <span>Back to Desk</span>
        </button>

        <button
          onClick={() => setShowAddVehicleModal(true)}
          className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold text-xs shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          <span>Add Commercial Truck</span>
        </button>
      </div>

      <div>
        <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#0F172A] flex items-center gap-2">
          <Layers className="w-5 h-5 text-[#F97316]" />
          <span>Fleet Vehicles, Documents &amp; Driver Assignment</span>
        </h2>
        <p className="text-xs text-[#64748B] mt-1">
          Add multiple trucks with RC, Insurance, and Fitness documents. Every truck must have a verified Driver assigned via Phone Lookup before it can view or bid on loads.
        </p>
      </div>

      {vehicles.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-orange-50 text-[#F97316] flex items-center justify-center mx-auto">
            <Truck className="w-7 h-7" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold tracking-tight text-[#0F172A]">No Commercial Vehicles Registered</h3>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              Add your commercial trucks with RC, Insurance, and Fitness photos and assign a verified Driver by phone number.
            </p>
          </div>
          <button
            onClick={() => setShowAddVehicleModal(true)}
            className="h-12 px-6 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] text-white font-bold text-xs transition-all cursor-pointer inline-flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Register Your First Truck</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {vehicles.map((v) => {
            const hasDriver = Boolean(v.assignedDriverId);
            const tons = v.capacityTons ?? Number((v.capacityKg / 1000).toFixed(1));
            return (
              <div
                key={v.id}
                className="p-5 rounded-2xl bg-white border border-slate-100 shadow-[0_2px_12px_rgba(15,23,42,0.05)] space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-orange-50 text-[#F97316] flex items-center justify-center shrink-0">
                      <Truck className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-sm sm:text-base text-[#0F172A] font-mono tabular-nums">
                          {v.registrationNumber}
                        </span>
                        <span
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                            v.verificationStatus === 'verified'
                              ? 'bg-emerald-50 text-emerald-700'
                              : v.verificationStatus === 'rejected'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {v.verificationStatus === 'verified' ? 'RC Verified' : v.verificationStatus === 'rejected' ? 'Rejected' : 'Pending KYC'}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-[#0F172A] truncate mt-0.5">{v.modelName}</div>
                      <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
                        {tons} Tons ({v.capacityKg} kg) • {v.bodyType.replace('_', ' ')}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-1">
                    <span
                      className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        v.isAvailable && hasDriver ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {v.isAvailable && hasDriver ? 'Available' : 'Unassigned'}
                    </span>
                    <span className="block text-[11px] text-[#64748B] font-mono tabular-nums">
                      {v.completedTrips} Trips
                    </span>
                  </div>
                </div>

                {v.rejectionReason && v.verificationStatus === 'rejected' && (
                  <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700">
                    <strong>Rejection Reason:</strong> {v.rejectionReason}
                  </div>
                )}

                {/* Assigned Driver Enforcement Box */}
                <div
                  className={`p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs ${
                    hasDriver
                      ? 'bg-emerald-50/80'
                      : 'bg-amber-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {hasDriver ? (
                      <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <span className="font-bold text-[#0F172A] block truncate">
                        {hasDriver
                          ? `Assigned Driver: ${v.driverName || 'Verified Driver'}`
                          : 'No Driver Assigned (Cannot Bid on Loads)'}
                      </span>
                      <span className="text-[11px] text-[#64748B] font-mono tabular-nums block truncate">
                        {hasDriver
                          ? v.driverPhone || v.assignedDriverId
                          : 'Assign a verified driver by phone to unlock bidding.'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setAssignModalVehicle(v);
                      setAssignPhone(v.driverPhone || '');
                      setAssignDriverResult(null);
                      setAssignError(null);
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs font-bold transition cursor-pointer shrink-0"
                  >
                    {hasDriver ? 'Change Driver' : 'Assign Driver'}
                  </button>
                </div>

                {/* Vehicle Docs Status */}
                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  {[
                    { label: 'RC Book', hasDoc: Boolean(v.rcUrl || v.documents.some((d) => d.type === 'rc')) },
                    { label: 'Insurance', hasDoc: Boolean(v.insuranceUrl || v.documents.some((d) => d.type === 'insurance')) },
                    { label: 'Fitness', hasDoc: Boolean(v.fitnessUrl || v.documents.some((d) => d.type === 'fitness')) }
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="p-2.5 rounded-xl bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                    >
                      <span className="font-semibold text-[#0F172A] flex items-center gap-1">
                        <FileText className="w-3 h-3 text-[#F97316] shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className={item.hasDoc ? 'text-emerald-700 font-bold' : 'text-amber-700 font-semibold'}>
                        {item.hasDoc ? 'Uploaded' : 'Missing'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Assign Verified Driver Modal (Driver Phone Lookup) */}
      <BottomSheet
        isOpen={!!assignModalVehicle}
        onClose={() => setAssignModalVehicle(null)}
        title="Assign Verified Driver"
        subtitle={assignModalVehicle ? `Truck: ${assignModalVehicle.registrationNumber}` : undefined}
        icon={<UserCheck className="w-5 h-5" />}
        maxWidthClass="sm:max-w-md"
        footer={
          <div className="flex gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setAssignModalVehicle(null)}
              className="w-1/3 h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold cursor-pointer transition"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!assignDriverResult}
              onClick={handleConfirmAssignDriver}
              className="w-2/3 h-13 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition-all"
            >
              Confirm Driver Assignment
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-bold text-[#0F172A] block">
              Driver Registered Mobile Number (10 Digits)
            </label>
            <div className="flex gap-2">
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={assignPhone}
                onChange={(e) => setAssignPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="Enter 10-digit phone"
                className="flex-1 h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-sm font-mono tabular-nums font-bold text-[#0F172A] transition"
              />
              <button
                type="button"
                onClick={handleLookupDriverForExistingTruck}
                disabled={assignSearching}
                className="h-12 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition"
              >
                {assignSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Lookup</span>
              </button>
            </div>
          </div>

          {assignError && (
            <div className="p-3 rounded-xl bg-rose-50 text-xs text-rose-700 font-medium">
              {assignError}
            </div>
          )}

          {assignDriverResult && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 flex items-center gap-3">
              {assignDriverResult.selfieUrl ? (
                <img
                  src={assignDriverResult.selfieUrl}
                  alt={assignDriverResult.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-emerald-700 text-white font-black flex items-center justify-center shrink-0">
                  {assignDriverResult.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1 text-xs">
                <p className="font-extrabold text-[#0F172A] truncate">{assignDriverResult.name}</p>
                <p className="font-mono tabular-nums text-[#64748B]">{assignDriverResult.phone}</p>
                <span
                  className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    assignDriverResult.kycStatus === 'APPROVED' || assignDriverResult.isVerified
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  KYC: {assignDriverResult.kycStatus}
                </span>
              </div>
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Add Commercial Truck Modal */}
      <BottomSheet
        isOpen={showAddVehicleModal}
        onClose={() => setShowAddVehicleModal(false)}
        title="Add Commercial Truck"
        subtitle="Upload RC, Insurance, Fitness and link a verified Driver via phone lookup."
        icon={<Truck className="w-5 h-5" />}
        maxWidthClass="sm:max-w-xl"
        asForm={true}
        onSubmit={handleAddVehicle}
        footer={
          <div className="flex items-center gap-2.5 w-full">
            <button
              type="button"
              onClick={() => setShowAddVehicleModal(false)}
              disabled={isSaving}
              className="w-1/3 h-12 rounded-2xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold cursor-pointer transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="w-2/3 h-13 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-all"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving Truck...</span>
                </>
              ) : (
                <>
                  <Truck className="w-4 h-4" />
                  <span>Save &amp; Submit for Verification</span>
                </>
              )}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">
                Registration Number *
              </label>
              <input
                type="text"
                required
                value={regNumber}
                maxLength={12}
                onChange={(e) => setRegNumber(normalizeVehicleNumber(e.target.value))}
                placeholder="AS01DH3748"
                className={`w-full h-12 px-4 rounded-xl bg-slate-50 border text-xs font-mono tabular-nums font-bold text-[#0F172A] uppercase outline-none focus:bg-white transition ${
                  regNumber && !validateVehicleNumber(regNumber).valid
                    ? 'border-rose-500 focus:border-rose-500 focus:ring-4 focus:ring-rose-500/10'
                    : 'border-slate-200 focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10'
                }`}
              />
              {regNumber && !validateVehicleNumber(regNumber).valid && (
                <p className="mt-1 text-[11px] font-medium text-rose-600">
                  {validateVehicleNumber(regNumber).error}
                </p>
              )}
            </div>

            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">
                Capacity (Tons) *
              </label>
              <input
                type="number"
                step="0.1"
                min="0.5"
                required
                value={capacityTons}
                onChange={(e) => setCapacityTons(e.target.value)}
                className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs font-mono tabular-nums font-bold text-[#0F172A] transition"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">Vehicle Type</label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as VehicleCategoryType)}
                className="w-full h-12 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-medium transition"
              >
                {vehicleCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.capacityTonnes}T)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">Body Type</label>
              <select
                value={bodyType}
                onChange={(e) => setBodyType(e.target.value as CommercialVehicle['bodyType'])}
                className="w-full h-12 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-medium transition"
              >
                <option value="open">Open Body</option>
                <option value="tarpaulin">Tarpaulin Covered</option>
                <option value="closed_container">Closed Container</option>
                <option value="refrigerated">Refrigerated</option>
                <option value="flatbed">Flatbed</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-bold text-[#0F172A] block mb-1.5">Permit</label>
              <select
                value={permitType}
                onChange={(e) => setPermitType(e.target.value as CommercialVehicle['permitType'])}
                className="w-full h-12 px-3 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] font-medium transition"
              >
                <option value="all_northeast">All-Northeast</option>
                <option value="state">State Permit</option>
                <option value="national">National Permit</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[#0F172A] block mb-1.5">Model Name *</label>
            <input
              type="text"
              required
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              placeholder="e.g. Eicher Pro 2049"
              className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs text-[#0F172A] transition"
            />
          </div>

          {/* Real File Uploads: RC, Insurance, Fitness */}
          <div className="space-y-2 pt-1">
            <span className="text-xs font-extrabold text-[#0F172A] block">
              Truck Compliance Documents (JPG, PNG, or PDF)
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                { key: 'rc' as const, label: 'RC Book *', uploaded: Boolean(rcUrl) },
                { key: 'insurance' as const, label: 'Insurance', uploaded: Boolean(insuranceUrl) },
                { key: 'fitness' as const, label: 'Fitness Cert', uploaded: Boolean(fitnessUrl) }
              ].map((item) => (
                <label
                  key={item.key}
                  className={`min-h-[84px] p-3 rounded-2xl border text-xs font-bold flex flex-col items-center justify-center gap-1.5 cursor-pointer transition text-center ${
                    item.uploaded
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-slate-50 border-slate-200 text-[#0F172A] hover:border-[#F97316]'
                  }`}
                >
                  {item.uploaded ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <Upload className="w-4 h-4 text-[#F97316]" />
                  )}
                  <span>{item.label}</span>
                  <span className="text-[11px] font-normal text-[#64748B]">
                    {item.uploaded ? 'Attached' : 'Tap to Upload'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    className="hidden"
                    onChange={(e) => handleUploadVehicleDoc(e, item.key)}
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Assign Verified Driver by Phone Lookup */}
          <div className="p-4 rounded-2xl bg-slate-50 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-[#0F172A] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#F97316]" />
                <span>Assign Verified Driver (Phone Lookup)</span>
              </label>
              {currentUser.role === 'driver' && (
                <span className="text-[11px] text-[#64748B]">Leave blank to self-assign</span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={driverLookupPhone}
                onChange={(e) => setDriverLookupPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                placeholder="Driver's 10-digit mobile number"
                className="flex-1 h-12 px-4 rounded-xl bg-white border border-slate-200 focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-xs font-mono tabular-nums font-bold text-[#0F172A] transition"
              />
              <button
                type="button"
                onClick={handleLookupDriverForNewTruck}
                disabled={lookingUpDriver}
                className="h-12 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition"
              >
                {lookingUpDriver ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                <span>Find Driver</span>
              </button>
            </div>
            {driverLookupError && <p className="text-[11px] text-rose-600 font-medium">{driverLookupError}</p>}
            {foundDriver && (
              <div className="p-3 rounded-xl bg-emerald-50 flex items-center gap-2.5 text-xs">
                {foundDriver.selfieUrl ? (
                  <img
                    src={foundDriver.selfieUrl}
                    alt={foundDriver.name}
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-xl object-cover shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white font-bold flex items-center justify-center text-[11px] shrink-0">
                    {foundDriver.name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <span className="font-bold text-[#0F172A] block truncate">{foundDriver.name}</span>
                  <span className="text-[11px] text-[#64748B] font-mono tabular-nums">
                    {foundDriver.phone} • KYC: {foundDriver.kycStatus}
                  </span>
                </div>
              </div>
            )}
            {!foundDriver && currentUser.role !== 'driver' && (
              <p className="text-[11px] text-amber-700">
                Note: Trucks added without a verified assigned driver stay unavailable and cannot bid on loads until assigned.
              </p>
            )}
          </div>
        </div>
      </BottomSheet>
    </div>
  );
};
