import React, { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  IndianRupee,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  ShieldCheck,
  Sparkles,
  Truck,
  UserCheck,
  UserPlus,
  X
} from 'lucide-react';
import { GoodsCategory, LoadItem, User, VehicleCategoryType } from '../../types';
import { VEHICLE_CATEGORIES } from '../../data/mockData';
import { logisticsStore } from '../../services/store';
import { triggerNewLoadPushNotification } from '../../services/fcmClient';
import { showToast } from '../shared/Toast';
import {
  CUSTOMER_WHATSAPP_TEMPLATE,
  buildTransporterWhatsAppShareText,
  buildTransporterWhatsAppShareUrl,
  estimateCorridorDistanceKm,
  inferGoodsCategory,
  normalizeIndianPhone10,
  parseWhatsAppLoadMessage,
  resolveHubCoordinates
} from '../../utils/whatsappLoadHelper';

interface AdminWhatsAppLoadModalProps {
  isOpen: boolean;
  existingUsers: User[];
  onClose: () => void;
  onLoadCreated: (load: LoadItem, createdCustomer?: User) => void;
}

const GOODS_CATEGORY_OPTIONS: Array<{ value: GoodsCategory; label: string }> = [
  { value: 'general_freight', label: 'General Commercial Freight' },
  { value: 'tea_packaged_bulk', label: 'Tea (Packaged / Bulk)' },
  { value: 'building_materials_cement', label: 'Cement, Steel & Building Materials' },
  { value: 'agricultural_produce', label: 'Agricultural Produce & Spices' },
  { value: 'fmcg_groceries', label: 'FMCG & Wholesale Groceries' },
  { value: 'timber_bamboo', label: 'Timber & Bamboo' },
  { value: 'hardware_machinery', label: 'Hardware & Industrial Machinery' },
  { value: 'pharmaceuticals', label: 'Pharmaceuticals & Medical' },
  { value: 'ecommerce_parcels', label: 'E-Commerce Parcels & Cartons' },
  { value: 'textiles_garments', label: 'Textiles & Garments' },
  { value: 'petroleum_chemicals_safe', label: 'Industrial Chemicals / Lubricants' },
  { value: 'household_shifting', label: 'Household & Furniture Shifting' }
];

const PAYMENT_TERM_PRESETS = [
  '80% Advance / 20% on POD',
  '70% Advance / 30% on POD',
  '50% Advance / 50% on POD',
  '100% on Delivery (To-Pay)',
  '100% Advance before Loading',
  '15 Days Credit (Verified Shipper)'
];

async function copyTextSafely(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below for restricted iframe contexts
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const AdminWhatsAppLoadModal: React.FC<AdminWhatsAppLoadModalProps> = ({
  isOpen,
  existingUsers,
  onClose,
  onLoadCreated
}) => {
  const [rawWhatsAppText, setRawWhatsAppText] = useState('');
  const [parsedBadges, setParsedBadges] = useState<string[]>([]);
  const [copiedTemplate, setCopiedTemplate] = useState(false);
  const [copiedShareText, setCopiedShareText] = useState(false);

  // Editable Customer & Load Fields
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [pickupCity, setPickupCity] = useState('');
  const [pickupAddress, setPickupAddress] = useState('');
  const [dropCity, setDropCity] = useState('');
  const [dropAddress, setDropAddress] = useState('');
  const [material, setMaterial] = useState('');
  const [goodsCategory, setGoodsCategory] = useState<GoodsCategory>('general_freight');
  const [weightTons, setWeightTons] = useState('');
  const [vehicleCategory, setVehicleCategory] = useState<VehicleCategoryType>('eicher_17ft');
  const [freightRateInr, setFreightRateInr] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('80% Advance / 20% on POD');
  const [notifyDrivers, setNotifyDrivers] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [createdResult, setCreatedResult] = useState<{
    load: LoadItem;
    customer: User;
    wasNewCustomer: boolean;
  } | null>(null);

  const cleanPhone10 = useMemo(() => normalizeIndianPhone10(customerPhone), [customerPhone]);

  const matchedExistingCustomer = useMemo(() => {
    if (!cleanPhone10) return null;
    const allUsers = [...existingUsers, ...logisticsStore.getUsers()];
    return (
      allUsers.find((u) => {
        const u10 = normalizeIndianPhone10(u.phone);
        return u10 === cleanPhone10;
      }) || null
    );
  }, [cleanPhone10, existingUsers]);

  if (!isOpen) return null;

  const resetForm = () => {
    setRawWhatsAppText('');
    setParsedBadges([]);
    setCustomerName('');
    setCustomerPhone('');
    setPickupCity('');
    setPickupAddress('');
    setDropCity('');
    setDropAddress('');
    setMaterial('');
    setGoodsCategory('general_freight');
    setWeightTons('');
    setVehicleCategory('eicher_17ft');
    setFreightRateInr('');
    setPaymentTerms('80% Advance / 20% on POD');
    setNotifyDrivers(true);
    setFormError('');
    setCreatedResult(null);
    setCopiedShareText(false);
  };

  const handleCopyCustomerTemplate = async () => {
    const ok = await copyTextSafely(CUSTOMER_WHATSAPP_TEMPLATE);
    if (ok) {
      setCopiedTemplate(true);
      showToast('Customer WhatsApp inquiry format copied!', 'success');
      setTimeout(() => setCopiedTemplate(false), 2500);
    } else {
      showToast('Could not access clipboard. Please copy manually.', 'error');
    }
  };

  const handleAutoFill = () => {
    if (!rawWhatsAppText.trim()) {
      showToast('Paste a WhatsApp message first to auto-fill the form.', 'info');
      return;
    }
    const parsed = parseWhatsAppLoadMessage(rawWhatsAppText);
    if (parsed.customerName) setCustomerName(parsed.customerName);
    if (parsed.customerPhone) setCustomerPhone(parsed.customerPhone);
    if (parsed.pickupCity) setPickupCity(parsed.pickupCity);
    if (parsed.pickupAddress) setPickupAddress(parsed.pickupAddress);
    if (parsed.dropCity) setDropCity(parsed.dropCity);
    if (parsed.dropAddress) setDropAddress(parsed.dropAddress);
    if (parsed.material) setMaterial(parsed.material);
    setGoodsCategory(parsed.goodsCategory);
    if (parsed.weightTons) setWeightTons(parsed.weightTons);
    if (parsed.vehicleCategory) setVehicleCategory(parsed.vehicleCategory);
    if (parsed.freightRateInr) setFreightRateInr(parsed.freightRateInr);
    if (parsed.paymentTerms) setPaymentTerms(parsed.paymentTerms);

    setParsedBadges(parsed.matchedFields);
    setFormError('');

    if (parsed.matchedFields.length > 0) {
      showToast(`Auto-filled ${parsed.matchedFields.length} field(s) from WhatsApp message.`, 'success');
    } else {
      showToast('Could not detect structured fields. Please fill the editable fields below.', 'info');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError('');

    const phone10 = normalizeIndianPhone10(customerPhone);
    if (!phone10) {
      setFormError('Please enter a valid 10-digit Indian mobile number for the customer.');
      return;
    }
    const cleanPickupCity = pickupCity.trim();
    const cleanDropCity = dropCity.trim();
    if (!cleanPickupCity || !cleanDropCity) {
      setFormError('Both Pickup City and Drop City are required.');
      return;
    }
    const cleanMaterial = material.trim();
    if (!cleanMaterial) {
      setFormError('Please specify the material / cargo description.');
      return;
    }
    const parsedTons = parseFloat(weightTons);
    if (!Number.isFinite(parsedTons) || parsedTons <= 0) {
      setFormError('Please enter a valid cargo weight in tons (e.g. 6.5).');
      return;
    }

    const parsedRate = freightRateInr.trim() ? Math.round(parseFloat(freightRateInr.replace(/,/g, ''))) : 0;
    const validRate = Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : undefined;

    setSubmitting(true);
    try {
      const pickupHub = resolveHubCoordinates(pickupAddress || cleanPickupCity);
      const dropHub = resolveHubCoordinates(dropAddress || cleanDropCity);
      const nowIso = new Date().toISOString();

      // 1. Reuse existing customer by 10-digit phone OR auto-create & sync new customer to zuggi_users
      let customerRecord: User | null = matchedExistingCustomer;
      let wasNewCustomer = false;

      if (!customerRecord) {
        wasNewCustomer = true;
        const resolvedName = customerName.trim() || `Customer ${phone10.slice(-4)}`;
        customerRecord = {
          id: `usr_${phone10}`,
          name: resolvedName,
          phone: `+91 ${phone10}`,
          email: `${phone10}@zuggi.in`,
          role: 'customer',
          city: cleanPickupCity || pickupHub.city,
          state: pickupHub.state,
          isVerified: true,
          kycStatus: 'APPROVED',
          kyc_status: 'approved',
          createdAt: nowIso,
          created_at: nowIso
        };

        const userSync = await logisticsStore.saveUserAndSync(customerRecord, { silent: true });
        if (!userSync.ok) {
          const msg = userSync.message || 'Failed to sync auto-created customer to zuggi_users.';
          console.error('[AdminWhatsAppLoad] Failed to create customer in Supabase:', userSync);
          setFormError(`Customer creation failed: ${msg}`);
          showToast(`Customer sync error: ${msg}`, 'error');
          setSubmitting(false);
          return;
        }
      }

      const effectiveCustomerName = customerName.trim() || customerRecord.name || `Customer ${phone10.slice(-4)}`;
      const distanceKm = estimateCorridorDistanceKm(pickupHub, dropHub);
      const estimatedHours = Math.max(2, Math.round((distanceKm / 42) * 10) / 10);
      const weightKg = Math.round(parsedTons * 1000);
      const pickupDateTime = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 16);
      const expectedDeliveryDateTime = new Date(
        Date.now() + (estimatedHours + 6) * 60 * 60 * 1000
      )
        .toISOString()
        .slice(0, 16);

      // 2. Create load linked to the customer with postedByAdmin: true and sync to zuggi_loads
      const newLoad = logisticsStore.createLoad(
        {
          customerId: customerRecord.id,
          customerName: effectiveCustomerName,
          customerPhone: customerRecord.phone || `+91 ${phone10}`,
          customerCompany: customerRecord.businessName || '',
          customerGstin: customerRecord.gstin || '',
          pickup: {
            address: pickupAddress.trim() || `${cleanPickupCity}, ${pickupHub.state}`,
            city: cleanPickupCity,
            district: cleanPickupCity,
            state: pickupHub.state,
            pincode: pickupHub.pincode,
            lat: pickupHub.lat,
            lng: pickupHub.lng,
            contactName: effectiveCustomerName,
            contactPhone: `+91 ${phone10}`
          },
          delivery: {
            address: dropAddress.trim() || `${cleanDropCity}, ${dropHub.state}`,
            city: cleanDropCity,
            district: cleanDropCity,
            state: dropHub.state,
            pincode: dropHub.pincode,
            lat: dropHub.lat,
            lng: dropHub.lng,
            contactName: effectiveCustomerName,
            contactPhone: `+91 ${phone10}`
          },
          receiverName: effectiveCustomerName,
          receiverPhone: `+91 ${phone10}`,
          pickupDateTime,
          expectedDeliveryDateTime,
          goodsCategory,
          goodsDescription: cleanMaterial,
          weightKg,
          packageCount: Math.max(1, Math.round(parsedTons)),
          declaredValueInr: Math.max(25000, Math.round(parsedTons * 15000)),
          requiredVehicleCategory: vehicleCategory,
          requiredBodyType:
            vehicleCategory === 'container_32ft'
              ? 'closed_container'
              : vehicleCategory === 'reefer_cold_chain'
              ? 'refrigerated'
              : 'open',
          loadType: 'full_load',
          specialRequirements: {
            fragile: false,
            coveredTruck: vehicleCategory === 'container_32ft',
            refrigerationNeeded: vehicleCategory === 'reefer_cold_chain',
            loadingHelpersNeeded: 0,
            unloadingHelpersNeeded: 0,
            eWayBillAvailable: false
          },
          pricingMode: validRate ? 'shipper_budget' : 'bidding',
          targetBudgetInr: validRate,
          estimatedDistanceKm: distanceKm,
          estimatedDurationHours: estimatedHours,
          postedByAdmin: true,
          paymentTerms: paymentTerms.trim() || '80% Advance / 20% on POD'
        },
        { skipImmediateSync: true }
      );

      const loadSync = await logisticsStore.syncLoadToCloud(newLoad);
      if (!loadSync.ok) {
        const msg = loadSync.message || 'Failed to sync load to zuggi_loads.';
        console.error('[AdminWhatsAppLoad] Failed to sync load to Supabase:', loadSync);
        setFormError(`Load database sync failed: ${msg}`);
        showToast(`Load sync error: ${msg}`, 'error');
        setSubmitting(false);
        return;
      }

      // 3. Trigger FCM push notification for drivers/transporters if enabled
      if (notifyDrivers) {
        const vehicleMeta = VEHICLE_CATEGORIES.find((v) => v.id === vehicleCategory);
        triggerNewLoadPushNotification(
          {
            loadId: newLoad.id,
            pickupCity: newLoad.pickup.city,
            dropCity: newLoad.delivery.city,
            vehicleType: vehicleMeta?.name || vehicleCategory,
            freightAmount: newLoad.targetBudgetInr || 0
          },
          (includeJson) => logisticsStore.buildAuthHeaders(includeJson)
        );
      }

      showToast(
        wasNewCustomer
          ? `Customer created & Load #${newLoad.id} synced to Supabase!`
          : `Load #${newLoad.id} linked to ${effectiveCustomerName} & synced!`,
        'success'
      );

      setCreatedResult({
        load: newLoad,
        customer: customerRecord,
        wasNewCustomer
      });
      onLoadCreated(newLoad, wasNewCustomer ? customerRecord : undefined);
    } catch (err: any) {
      const msg = err?.message || 'Unexpected error creating load.';
      console.error('[AdminWhatsAppLoad] Error:', err);
      setFormError(msg);
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const shareText = createdResult ? buildTransporterWhatsAppShareText(createdResult.load) : '';
  const shareUrl = createdResult ? buildTransporterWhatsAppShareUrl(createdResult.load) : '#';

  const handleCopyShareMessage = async () => {
    if (!shareText) return;
    const ok = await copyTextSafely(shareText);
    if (ok) {
      setCopiedShareText(true);
      showToast('Transporter WhatsApp group message copied!', 'success');
      setTimeout(() => setCopiedShareText(false), 2500);
    } else {
      showToast('Failed to copy message.', 'error');
    }
  };

  return (
    <div className="fixed inset-0 z-[105] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-[#E6DCE4] shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden my-auto">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-[#171318] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-300 block">
                Admin Concierge Dispatch · WhatsApp Desk
              </span>
              <h2 className="text-base font-black tracking-tight">
                {createdResult ? 'Load Published — Share to WhatsApp Groups' : 'Post Load from WhatsApp (On Behalf of Customer)'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              resetForm();
              onClose();
            }}
            className="p-2 rounded-xl text-gray-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="overflow-y-auto p-5 space-y-5 text-xs">
          {createdResult ? (
            /* STEP 2: ONE-CLICK WHATSAPP SHARE CARD */
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-black text-emerald-950">
                      Load Created &amp; Synced to Live Marketplace
                    </h3>
                    <p className="text-xs text-emerald-800 mt-0.5">
                      Load <span className="font-mono font-bold">{createdResult.load.id}</span> is now live on{' '}
                      <strong>zuggi.in</strong>
                      {notifyDrivers ? ' and driver push alerts have been triggered.' : '.'}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 ${
                    createdResult.wasNewCustomer
                      ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                      : 'bg-white text-[#171318] border border-emerald-200'
                  }`}
                >
                  {createdResult.wasNewCustomer ? (
                    <>
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>New Customer Created ({createdResult.customer.name})</span>
                    </>
                  ) : (
                    <>
                      <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Linked to {createdResult.customer.name}</span>
                    </>
                  )}
                </span>
              </div>

              {/* Structured Summary Card */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 rounded-2xl bg-[#F8F6F8] border border-[#E6DCE4]">
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Route</span>
                  <span className="font-extrabold text-[#171318] block mt-0.5">
                    {createdResult.load.pickup.city} → {createdResult.load.delivery.city}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Material &amp; Weight</span>
                  <span className="font-extrabold text-[#171318] block mt-0.5">
                    {createdResult.load.goodsDescription} ·{' '}
                    {(createdResult.load.weightKg / 1000).toFixed(2).replace(/\.00$/, '')}T
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Truck Type</span>
                  <span className="font-extrabold text-[#171318] block mt-0.5">
                    {VEHICLE_CATEGORIES.find((v) => v.id === createdResult.load.requiredVehicleCategory)?.name ||
                      createdResult.load.requiredVehicleCategory}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-[#6B6470] block">Freight Offer</span>
                  <span className="font-mono font-black text-emerald-700 block mt-0.5">
                    {createdResult.load.targetBudgetInr
                      ? `₹${createdResult.load.targetBudgetInr.toLocaleString('en-IN')}`
                      : 'Open for Bids'}
                  </span>
                </div>
              </div>

              {/* WhatsApp Group Broadcast Preview */}
              <div className="rounded-2xl border border-emerald-200 bg-[#F2FBF5] p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                    <MessageCircle className="w-4 h-4 text-emerald-600" />
                    <span>Transporter Group Broadcast Preview</span>
                  </span>
                  <span className="text-[10px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-200 px-2 py-0.5 rounded-md flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Customer personal phone hidden</span>
                  </span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-xs text-[#171318] bg-white border border-emerald-200/80 rounded-xl p-3.5 leading-relaxed">
                  {shareText}
                </pre>
              </div>

              {/* Share Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E6DCE4]">
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs inline-flex items-center gap-2 shadow-sm transition"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Share on WhatsApp</span>
                    <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyShareMessage()}
                    className="min-h-[42px] px-4 rounded-xl bg-[#F8F6F8] hover:bg-gray-200 border border-[#E6DCE4] text-[#171318] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedShareText ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-600" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-4 h-4 text-[#6B6470]" />
                        <span>Copy Group Message</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetForm}
                    className="min-h-[42px] px-4 rounded-xl bg-[#FFF0F6] hover:bg-[#ffe2ee] border border-[#E83E83]/30 text-[#E83E83] font-bold text-xs cursor-pointer"
                  >
                    Post Another Load
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetForm();
                      onClose();
                    }}
                    className="min-h-[42px] px-4 rounded-xl bg-[#171318] hover:bg-black text-white font-bold text-xs cursor-pointer"
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* STEP 1: WHATSAPP PARSER + EDITABLE FORM */
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* Section A: Copy Template + Paste WhatsApp Message Parser */}
              <div className="rounded-2xl bg-[#F8F6F8] border border-[#E6DCE4] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-extrabold text-[#171318] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-[#E83E83]" />
                      <span>Quick WhatsApp Message Parser</span>
                    </h3>
                    <p className="text-[11px] text-[#6B6470] mt-0.5">
                      Send the inquiry template to shippers on WhatsApp, then paste their reply here to auto-fill.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyCustomerTemplate()}
                    className="min-h-[36px] px-3.5 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-800 font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    {copiedTemplate ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Format Copied!</span>
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copy Customer WhatsApp Format</span>
                      </>
                    )}
                  </button>
                </div>

                <textarea
                  rows={4}
                  value={rawWhatsAppText}
                  onChange={(e) => setRawWhatsAppText(e.target.value)}
                  placeholder={`Paste WhatsApp message here, e.g.:\nCustomer Name: Ramesh Sharma\nCustomer Phone: 9864012345\nPickup Location: Guwahati, Amingaon ICD\nDrop Location: Silchar, Ramnagar\nMaterial: CTC Tea Bags\nWeight (Tons): 6.5\nVehicle Type: Eicher 17ft\nFreight Offer (₹): 18500`}
                  className="w-full p-3 rounded-xl bg-white border border-[#E6DCE4] text-xs text-[#171318] placeholder:text-[#6B6470]/60 focus:outline-none focus:border-[#E83E83] font-mono leading-relaxed"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {parsedBadges.length > 0 ? (
                      <>
                        <span className="text-[10px] font-bold text-emerald-700 uppercase">Extracted:</span>
                        {parsedBadges.map((b) => (
                          <span
                            key={b}
                            className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold"
                          >
                            {b}
                          </span>
                        ))}
                      </>
                    ) : (
                      <span className="text-[11px] text-[#6B6470]">
                        Supports both key-value templates and natural messages (phone, cities, tons, truck, rate).
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleAutoFill}
                    className="min-h-[36px] px-4 rounded-xl bg-[#171318] hover:bg-black text-white font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FF85B7]" />
                    <span>Auto-Fill Form</span>
                  </button>
                </div>
              </div>

              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold text-xs">
                  {formError}
                </div>
              )}

              {/* Section B: Customer Details */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-extrabold text-[#171318] uppercase tracking-wider flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-[#E83E83]" />
                    <span>Customer Details</span>
                  </h3>
                  {cleanPhone10 && (
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 ${
                        matchedExistingCustomer
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                      }`}
                    >
                      {matchedExistingCustomer ? (
                        <>
                          <UserCheck className="w-3 h-3" />
                          <span>
                            Existing Customer Found: {matchedExistingCustomer.name || matchedExistingCustomer.id}
                          </span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3 h-3" />
                          <span>New Customer Account will be auto-created &amp; synced</span>
                        </>
                      )}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Customer Name <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="e.g. Ramesh Sharma / Brahmaputra Traders"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Customer 10-Digit Phone <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="e.g. 9864012345"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] font-mono focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                </div>
              </div>

              {/* Section C: Route Details */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold text-[#171318] uppercase tracking-wider flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#E83E83]" />
                  <span>Pickup &amp; Drop Route</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Pickup City <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={pickupCity}
                      onChange={(e) => setPickupCity(e.target.value)}
                      placeholder="e.g. Guwahati"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Pickup Address / Hub
                    </label>
                    <input
                      type="text"
                      value={pickupAddress}
                      onChange={(e) => setPickupAddress(e.target.value)}
                      placeholder="e.g. Amingaon ICD, Guwahati"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Drop City <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={dropCity}
                      onChange={(e) => setDropCity(e.target.value)}
                      placeholder="e.g. Silchar"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Drop Address / Hub
                    </label>
                    <input
                      type="text"
                      value={dropAddress}
                      onChange={(e) => setDropAddress(e.target.value)}
                      placeholder="e.g. Ramnagar Industrial Yard, Silchar"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                </div>
              </div>

              {/* Section D: Cargo, Truck & Pricing */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold text-[#171318] uppercase tracking-wider flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-[#E83E83]" />
                  <span>Cargo, Vehicle &amp; Rate</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Material Description <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={material}
                      onChange={(e) => {
                        setMaterial(e.target.value);
                        setGoodsCategory(inferGoodsCategory(e.target.value));
                      }}
                      placeholder="e.g. CTC Tea Bags / Cement"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Material Category
                    </label>
                    <select
                      value={goodsCategory}
                      onChange={(e) => setGoodsCategory(e.target.value as GoodsCategory)}
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    >
                      {GOODS_CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Weight (Tons) <span className="text-[#E83E83]">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.05"
                      min="0.1"
                      required
                      value={weightTons}
                      onChange={(e) => setWeightTons(e.target.value)}
                      placeholder="e.g. 6.5"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] font-mono focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1 flex items-center gap-1">
                      <Truck className="w-3 h-3 text-[#6B6470]" />
                      <span>Vehicle Type</span>
                    </label>
                    <select
                      value={vehicleCategory}
                      onChange={(e) => setVehicleCategory(e.target.value as VehicleCategoryType)}
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    >
                      {VEHICLE_CATEGORIES.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.capacityTonnes}T)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1 flex items-center gap-1">
                      <IndianRupee className="w-3 h-3 text-[#6B6470]" />
                      <span>Freight Rate (₹)</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="50"
                      value={freightRateInr}
                      onChange={(e) => setFreightRateInr(e.target.value)}
                      placeholder="Leave blank for Open Bids"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] font-mono focus:outline-none focus:border-[#E83E83]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#171318] mb-1">
                      Payment Terms
                    </label>
                    <input
                      type="text"
                      list="zuggi-payment-terms-list"
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      placeholder="e.g. 80% Advance / 20% on POD"
                      className="w-full px-3 py-2 rounded-xl bg-[#F8F6F8] border border-[#E6DCE4] text-[#171318] focus:outline-none focus:border-[#E83E83]"
                    />
                    <datalist id="zuggi-payment-terms-list">
                      {PAYMENT_TERM_PRESETS.map((preset) => (
                        <option key={preset} value={preset} />
                      ))}
                    </datalist>
                  </div>
                </div>
              </div>

              {/* Push Notification Toggle */}
              <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FFF0F6]/70 border border-[#E83E83]/20 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyDrivers}
                  onChange={(e) => setNotifyDrivers(e.target.checked)}
                  className="w-4 h-4 accent-[#E83E83] rounded cursor-pointer"
                />
                <Bell className="w-4 h-4 text-[#E83E83] shrink-0" />
                <span className="text-xs font-semibold text-[#171318]">
                  Trigger instant FCM Push Notification to drivers &amp; fleet partners upon posting
                </span>
              </label>

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[#E6DCE4]">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    onClose();
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[#F8F6F8] hover:bg-gray-200 text-[#171318] font-bold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[42px] px-5 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-60 text-white font-extrabold text-xs inline-flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Creating &amp; Syncing to Supabase...</span>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="w-4 h-4" />
                      <span>Publish Load &amp; Generate WhatsApp Card</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
