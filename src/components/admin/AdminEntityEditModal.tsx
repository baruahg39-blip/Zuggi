import React, { useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { logisticsStore } from '../../services/store';
import { showToast } from '../shared/Toast';
import {
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../../utils/vehicleNumber';

export type EditableEntityTable =
  | 'zuggi_users'
  | 'zuggi_vehicles'
  | 'zuggi_loads'
  | 'zuggi_bookings'
  | 'zuggi_bids';

interface AdminEntityEditModalProps {
  table: EditableEntityTable;
  record: Record<string, any>;
  onClose: () => void;
  onSaved: () => void;
}

export const AdminEntityEditModal: React.FC<AdminEntityEditModalProps> = ({
  table,
  record,
  onClose,
  onSaved
}) => {
  const [form, setForm] = useState<Record<string, any>>(() => ({
    ...record,
    ...(table === 'zuggi_vehicles'
      ? {
          registrationNumber: normalizeVehicleNumber(
            record.registrationNumber || record.vehicleNumber || record.registration_number || ''
          )
        }
      : {})
  }));
  const [saving, setSaving] = useState(false);

  const setField = (key: string, value: any) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const setNestedField = (parent: string, key: string, value: any) => {
    setForm((prev) => ({
      ...prev,
      [parent]: {
        ...(prev[parent] || {}),
        [key]: value
      }
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updates: Record<string, any> = {};
      if (table === 'zuggi_users') {
        updates.name = form.name;
        updates.phone = form.phone;
        updates.email = form.email;
        updates.role = form.role;
        updates.businessName = form.businessName;
        updates.city = form.city;
        updates.state = form.state;
        updates.kycStatus = form.kycStatus;
        updates.kycRejectionReason = form.kycRejectionReason || '';
        updates.isVerified = form.kycStatus === 'APPROVED' || Boolean(form.isVerified);
        updates.hasUnpaidCommission = Boolean(form.hasUnpaidCommission);
        updates.pendingCommissionAmount = Number(form.pendingCommissionAmount) || 0;
        updates.isBlocked = Boolean(form.isBlocked);
        updates.blockedReason = form.blockedReason || '';
      } else if (table === 'zuggi_vehicles') {
        const regCheck = validateVehicleNumber(form.registrationNumber, { required: true });
        if (!regCheck.valid) {
          showToast(
            regCheck.error || 'Enter a valid vehicle registration number (e.g., AS01DH3748).',
            'error'
          );
          setSaving(false);
          return;
        }
        const dupCheck = await logisticsStore.checkVehicleDuplicateInSupabase(
          regCheck.normalized,
          record.id
        );
        if (dupCheck.duplicate) {
          showToast(
            dupCheck.message || `Vehicle ${regCheck.normalized} is already registered to another record.`,
            'error'
          );
          setSaving(false);
          return;
        }
        updates.registrationNumber = regCheck.normalized;
        updates.vehicleNumber = regCheck.normalized;
        updates.modelName = form.modelName;
        updates.category = form.category;
        updates.capacityTons = Number(form.capacityTons) || Number((Number(form.capacityKg || 0) / 1000).toFixed(1));
        updates.capacityKg = Number(form.capacityKg) || Math.round((Number(form.capacityTons) || 1) * 1000);
        updates.assignedDriverId = form.assignedDriverId || undefined;
        updates.driverName = form.driverName || undefined;
        updates.driverPhone = form.driverPhone || undefined;
        updates.verificationStatus = form.verificationStatus;
        updates.rejectionReason = form.rejectionReason || '';
        updates.isAvailable = Boolean(form.isAvailable);
        updates.isOnline = Boolean(form.isOnline);
        updates.isBlocked = Boolean(form.isBlocked);
      } else if (table === 'zuggi_loads') {
        updates.goodsDescription = form.goodsDescription;
        updates.weightKg = Number(form.weightKg) || 0;
        updates.targetBudgetInr = Number(form.targetBudgetInr) || 0;
        updates.status = form.status;
        updates.receiverName = form.receiverName || '';
        updates.receiverPhone = form.receiverPhone || '';
        updates.deliveryPodPin = form.deliveryPodPin || form.deliveryOtp || '';
        updates.deliveryOtp = updates.deliveryPodPin;
        updates.referralCode = form.referralCode?.trim().toUpperCase() || null;
        if (form.pickup) updates.pickup = form.pickup;
        if (form.delivery) updates.delivery = form.delivery;
      } else if (table === 'zuggi_bookings') {
        updates.status = form.status;
        updates.totalAgreedAmountInr = Number(form.totalAgreedAmountInr) || 0;
        updates.partnerCommissionAmount = Number(form.partnerCommissionAmount) || 0;
        updates.partnerCommissionSettled = Boolean(form.partnerCommissionSettled);
        updates.commissionUtr = form.commissionUtr || '';
        updates.podVerified = Boolean(form.podVerified);
        updates.deliveryPodPin = form.deliveryPodPin || form.deliveryOtp || '';
        updates.deliveryOtp = updates.deliveryPodPin;
        updates.geofenceOverridden = Boolean(form.geofenceOverridden);
        updates.geofenceOverrideReason = form.geofenceOverrideReason || '';
        updates.referralCode = form.referralCode?.trim().toUpperCase() || null;
      } else if (table === 'zuggi_bids') {
        updates.quoteAmountInr = Number(form.quoteAmountInr) || 0;
        updates.status = form.status || 'submitted';
        updates.estimatedPickupTime = form.estimatedPickupTime || '';
        updates.notes = form.notes || '';
      }

      const res = await zuggiOpsClient.patchAdminEntity(table, record.id, updates);
      if (!res.success) {
        showToast(res.message || 'Failed to update entity.', 'error');
        return;
      }
      await logisticsStore.forceLiveRefresh();
      showToast(`Updated ${table} #${record.id} successfully.`, 'success');
      onSaved();
      onClose();
    } catch {
      showToast('Network error saving entity edits.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-end">
      <form
        onSubmit={handleSave}
        className="bg-white w-full max-w-xl h-full flex flex-col border-l border-[#E6DCE4] shadow-2xl"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#171318] text-white flex items-center justify-between gap-3">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF85B7] block">
              Full Admin Edit · {table}
            </span>
            <h3 className="text-sm font-extrabold font-mono">{record.id}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Fields */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-xs">
          {table === 'zuggi_users' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Full Name</label>
                  <input
                    type="text"
                    value={form.name || ''}
                    onChange={(e) => setField('name', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Mobile Phone</label>
                  <input
                    type="text"
                    value={form.phone || ''}
                    onChange={(e) => setField('phone', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Email</label>
                  <input
                    type="email"
                    value={form.email || ''}
                    onChange={(e) => setField('email', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Role</label>
                  <select
                    value={form.role || 'customer'}
                    onChange={(e) => setField('role', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  >
                    <option value="customer">customer (Shipper)</option>
                    <option value="driver">driver</option>
                    <option value="vehicle_owner">vehicle_owner</option>
                    <option value="transporter">transporter</option>
                    <option value="fleet_partner">fleet_partner</option>
                    <option value="creator">creator</option>
                    <option value="admin">admin</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Business Name</label>
                  <input
                    type="text"
                    value={form.businessName || ''}
                    onChange={(e) => setField('businessName', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">City</label>
                  <input
                    type="text"
                    value={form.city || ''}
                    onChange={(e) => setField('city', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">KYC Status</label>
                  <select
                    value={form.kycStatus || (form.isVerified ? 'APPROVED' : 'PENDING')}
                    onChange={(e) => setField('kycStatus', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  >
                    <option value="PENDING">PENDING</option>
                    <option value="APPROVED">APPROVED</option>
                    <option value="REJECTED">REJECTED</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Pending Commission (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.pendingCommissionAmount ?? 0}
                    onChange={(e) => setField('pendingCommissionAmount', Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-[#171318] block mb-1">KYC Rejection Reason</label>
                <input
                  type="text"
                  value={form.kycRejectionReason || ''}
                  onChange={(e) => setField('kycRejectionReason', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                />
              </div>

              <div className="flex flex-wrap gap-4 pt-2">
                <label className="flex items-center gap-2 font-bold text-[#171318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.hasUnpaidCommission)}
                    onChange={(e) => setField('hasUnpaidCommission', e.target.checked)}
                    className="accent-[#E83E83]"
                  />
                  <span>Has Unpaid Commission Lock</span>
                </label>
                <label className="flex items-center gap-2 font-bold text-rose-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.isBlocked)}
                    onChange={(e) => setField('isBlocked', e.target.checked)}
                    className="accent-rose-600"
                  />
                  <span>Account Blocked</span>
                </label>
              </div>
              {form.isBlocked && (
                <div>
                  <label className="font-bold text-rose-700 block mb-1">Block Reason</label>
                  <input
                    type="text"
                    value={form.blockedReason || ''}
                    onChange={(e) => setField('blockedReason', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-rose-50"
                  />
                </div>
              )}
            </>
          )}

          {table === 'zuggi_vehicles' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Registration Number</label>
                  <input
                    type="text"
                    value={form.registrationNumber || ''}
                    maxLength={12}
                    placeholder="AS01DH3748"
                    onChange={(e) => setField('registrationNumber', normalizeVehicleNumber(e.target.value))}
                    className={`w-full px-3 py-2 rounded-xl border bg-[#F8F6F8] font-mono uppercase ${
                      form.registrationNumber && !validateVehicleNumber(form.registrationNumber).valid
                        ? 'border-rose-500'
                        : 'border-[#E6DCE4]'
                    }`}
                  />
                  {form.registrationNumber && !validateVehicleNumber(form.registrationNumber).valid && (
                    <p className="mt-1 text-[10px] font-medium text-rose-600">
                      {validateVehicleNumber(form.registrationNumber).error}
                    </p>
                  )}
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Model Name</label>
                  <input
                    type="text"
                    value={form.modelName || ''}
                    onChange={(e) => setField('modelName', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Capacity (Tons)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={form.capacityTons ?? Number((Number(form.capacityKg || 0) / 1000).toFixed(1))}
                    onChange={(e) => {
                      const tons = Number(e.target.value);
                      setField('capacityTons', tons);
                      setField('capacityKg', Math.round(tons * 1000));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Verification Status</label>
                  <select
                    value={form.verificationStatus || 'pending'}
                    onChange={(e) => setField('verificationStatus', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  >
                    <option value="pending">pending</option>
                    <option value="verified">verified</option>
                    <option value="rejected">rejected</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Assigned Driver ID</label>
                  <input
                    type="text"
                    value={form.assignedDriverId || ''}
                    onChange={(e) => setField('assignedDriverId', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Driver Name</label>
                  <input
                    type="text"
                    value={form.driverName || ''}
                    onChange={(e) => setField('driverName', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Driver Phone</label>
                  <input
                    type="text"
                    value={form.driverPhone || ''}
                    onChange={(e) => setField('driverPhone', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Rejection Reason</label>
                  <input
                    type="text"
                    value={form.rejectionReason || ''}
                    onChange={(e) => setField('rejectionReason', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-2">
                <label className="flex items-center gap-2 font-bold text-[#171318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.isAvailable)}
                    onChange={(e) => setField('isAvailable', e.target.checked)}
                    className="accent-[#E83E83]"
                  />
                  <span>Is Available</span>
                </label>
                <label className="flex items-center gap-2 font-bold text-[#171318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.isOnline)}
                    onChange={(e) => setField('isOnline', e.target.checked)}
                    className="accent-emerald-600"
                  />
                  <span>Is Online</span>
                </label>
                <label className="flex items-center gap-2 font-bold text-rose-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.isBlocked)}
                    onChange={(e) => setField('isBlocked', e.target.checked)}
                    className="accent-rose-600"
                  />
                  <span>Blocked</span>
                </label>
              </div>
            </>
          )}

          {table === 'zuggi_loads' && (
            <>
              <div>
                <label className="font-bold text-[#171318] block mb-1">Goods Description</label>
                <input
                  type="text"
                  value={form.goodsDescription || ''}
                  onChange={(e) => setField('goodsDescription', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Pickup City</label>
                  <input
                    type="text"
                    value={form.pickup?.city || ''}
                    onChange={(e) => setNestedField('pickup', 'city', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Delivery City</label>
                  <input
                    type="text"
                    value={form.delivery?.city || ''}
                    onChange={(e) => setNestedField('delivery', 'city', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Weight (kg)</label>
                  <input
                    type="number"
                    value={form.weightKg ?? 0}
                    onChange={(e) => setField('weightKg', Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Target Budget (₹)</label>
                  <input
                    type="number"
                    value={form.targetBudgetInr ?? 0}
                    onChange={(e) => setField('targetBudgetInr', Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Status</label>
                  <select
                    value={form.status || 'posted'}
                    onChange={(e) => setField('status', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  >
                    {['posted', 'bidding', 'assigned', 'en_route_pickup', 'at_pickup', 'loading', 'in_transit', 'at_destination', 'delivered', 'completed', 'cancelled'].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Pickup PIN (4 Digits)</label>
                  <input
                    type="text"
                    maxLength={4}
                    value={form.pickupOtp || ''}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 4);
                      setField('pickupOtp', val);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Delivery PIN (4 Digits)</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={form.deliveryPodPin || form.deliveryOtp || ''}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setField('deliveryPodPin', val);
                      setField('deliveryOtp', val);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Receiver Name</label>
                  <input
                    type="text"
                    value={form.receiverName || form.delivery?.contactName || ''}
                    onChange={(e) => setField('receiverName', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Receiver Phone</label>
                  <input
                    type="text"
                    value={form.receiverPhone || form.delivery?.contactPhone || ''}
                    onChange={(e) => setField('receiverPhone', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold text-[#171318] block mb-1">Referral / Creator Code</label>
                  <input
                    type="text"
                    value={form.referralCode || ''}
                    onChange={(e) => setField('referralCode', e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono uppercase"
                  />
                </div>
              </div>
            </>
          )}

          {table === 'zuggi_bookings' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Booking Status</label>
                  <select
                    value={form.status || 'assigned'}
                    onChange={(e) => setField('status', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  >
                    {['assigned', 'en_route_pickup', 'at_pickup', 'loading', 'in_transit', 'at_destination', 'delivered', 'completed', 'cancelled'].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Agreed Freight (₹)</label>
                  <input
                    type="number"
                    value={form.totalAgreedAmountInr ?? 0}
                    onChange={(e) => setField('totalAgreedAmountInr', Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Commission Amount (₹)</label>
                  <input
                    type="number"
                    value={form.partnerCommissionAmount ?? form.platformCommissionInr ?? 0}
                    onChange={(e) => setField('partnerCommissionAmount', Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Commission UTR</label>
                  <input
                    type="text"
                    value={form.commissionUtr || ''}
                    onChange={(e) => setField('commissionUtr', e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Pickup PIN (4 Digits)</label>
                  <input
                    type="text"
                    maxLength={4}
                    value={form.pickupOtp || ''}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 4);
                      setField('pickupOtp', val);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Delivery PIN (4 Digits)</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={form.deliveryPodPin || form.deliveryOtp || ''}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '').slice(0, 6);
                      setField('deliveryPodPin', val);
                      setField('deliveryOtp', val);
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Referral Code</label>
                  <input
                    type="text"
                    value={form.referralCode || ''}
                    onChange={(e) => setField('referralCode', e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono uppercase"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 pt-2">
                <label className="flex items-center gap-2 font-bold text-[#171318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.podVerified)}
                    onChange={(e) => setField('podVerified', e.target.checked)}
                    className="accent-emerald-600"
                  />
                  <span>POD Verified</span>
                </label>
                <label className="flex items-center gap-2 font-bold text-[#171318] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.partnerCommissionSettled)}
                    onChange={(e) => setField('partnerCommissionSettled', e.target.checked)}
                    className="accent-emerald-600"
                  />
                  <span>Commission Settled</span>
                </label>
                <label className="flex items-center gap-2 font-bold text-amber-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.geofenceOverridden)}
                    onChange={(e) => setField('geofenceOverridden', e.target.checked)}
                    className="accent-amber-600"
                  />
                  <span>Geofence Overridden</span>
                </label>
              </div>

              {form.geofenceOverridden && (
                <div>
                  <label className="font-bold text-amber-800 block mb-1">Geofence Override Reason</label>
                  <input
                    type="text"
                    value={form.geofenceOverrideReason || ''}
                    onChange={(e) => setField('geofenceOverrideReason', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-amber-50"
                  />
                </div>
              )}
            </>
          )}

          {table === 'zuggi_bids' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Quoted Amount (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={form.quoteAmountInr ?? 0}
                    onChange={(e) => setField('quoteAmountInr', Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8] font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-[#171318] block mb-1">Bid Status</label>
                  <select
                    value={form.status || 'submitted'}
                    onChange={(e) => setField('status', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  >
                    <option value="submitted">submitted</option>
                    <option value="countered">countered</option>
                    <option value="accepted">accepted</option>
                    <option value="rejected">rejected</option>
                    <option value="withdrawn">withdrawn</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold text-[#171318] block mb-1">Pickup Readiness</label>
                  <input
                    type="text"
                    value={form.estimatedPickupTime || ''}
                    onChange={(e) => setField('estimatedPickupTime', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-bold text-[#171318] block mb-1">Transporter Notes</label>
                  <textarea
                    rows={3}
                    value={form.notes || ''}
                    onChange={(e) => setField('notes', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#E6DCE4] bg-[#F8F6F8]"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-[#E6DCE4] bg-[#F8F6F8] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white border border-[#E6DCE4] text-xs font-bold text-[#171318] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? 'Saving Changes...' : 'Save Entity Changes'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
