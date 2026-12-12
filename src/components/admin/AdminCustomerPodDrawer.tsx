import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Download,
  Eye,
  FileCheck2,
  Loader2,
  Package,
  Plus,
  Save,
  X
} from 'lucide-react';
import { Booking, LoadItem, User } from '../../types';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { formatIstDateTime } from '../../utils/dateTime';
import { DocumentLightboxModal, type LightboxDocItem } from './DocumentLightboxModal';
import { showToast } from '../shared/Toast';

interface AdminCustomerPodDrawerProps {
  customer: User | null;
  loads: LoadItem[];
  bookings: Booking[];
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
  onPostLoadForCustomer: (customer: { name: string; phone: string }) => void;
  onViewInvoice: (bookingId: string) => void;
}

function triggerFileDownload(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export const AdminCustomerPodDrawer: React.FC<AdminCustomerPodDrawerProps> = ({
  customer,
  loads,
  bookings,
  canEdit,
  onClose,
  onSaved,
  onPostLoadForCustomer,
  onViewInvoice
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'pod_vault'>('profile');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [saving, setSaving] = useState(false);

  const [lightboxState, setLightboxState] = useState<{
    title: string;
    subtitle: string;
    documents: LightboxDocItem[];
  } | null>(null);

  useEffect(() => {
    if (!customer) return;
    setName(customer.name || '');
    setPhone(customer.phone || '');
    const rawEmail = String(customer.email || '').trim();
    setEmail(rawEmail && !rawEmail.toLowerCase().endsWith('@zuggi.in') ? rawEmail : '');
    setGstin(customer.gstin || '');
    setPan(customer.pan || '');
    setBusinessName(customer.businessName || '');
    setBillingAddress(customer.address || '');
    setCity(customer.city || '');
    setStateName(customer.state || '');
    setActiveTab('profile');
  }, [customer]);

  const customerLoads = useMemo(() => {
    if (!customer) return [];
    const custPhone10 = String(customer.phone || '').replace(/\D/g, '').slice(-10);
    return loads
      .filter((l) => {
        if (l.customerId === customer.id) return true;
        const lPhone10 = String(l.customerPhone || '').replace(/\D/g, '').slice(-10);
        return Boolean(custPhone10 && lPhone10 === custPhone10);
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [customer, loads]);

  const bookingByLoadId = useMemo(() => {
    const map = new Map<string, Booking>();
    for (const b of bookings) {
      map.set(b.loadId, b);
    }
    return map;
  }, [bookings]);

  const podEntries = useMemo(() => {
    const items: Array<{
      loadId: string;
      bookingId: string;
      route: string;
      completedAt: string;
      docs: Array<{ key: string; label: string; url: string }>;
    }> = [];
    for (const l of customerLoads) {
      const b = bookingByLoadId.get(l.id);
      if (!b) continue;
      const docs: Array<{ key: string; label: string; url: string }> = [];
      const primaryPod = b.podUrl || b.podPhotoUrl || l.podUrl || l.podPhotoUrl;
      if (primaryPod) docs.push({ key: 'pod_photo', label: 'POD Photo', url: primaryPod });
      if (b.podDocumentUrl && b.podDocumentUrl !== primaryPod) {
        docs.push({ key: 'pod_doc', label: 'Signed POD / LR', url: b.podDocumentUrl });
      }
      if (b.podSignatureUrl) docs.push({ key: 'pod_sig', label: 'Consignee Signature', url: b.podSignatureUrl });
      if (b.loadingProofUrl) docs.push({ key: 'loading_proof', label: 'Loading Proof', url: b.loadingProofUrl });
      if (docs.length > 0) {
        items.push({
          loadId: l.id,
          bookingId: b.id,
          route: `${l.pickup?.city || 'Origin'} → ${l.delivery?.city || 'Drop'}`,
          completedAt: b.completedAt || b.createdAt,
          docs
        });
      }
    }
    return items;
  }, [customerLoads, bookingByLoadId]);

  if (!customer) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    try {
      const updates: Record<string, any> = {
        name: name.trim() || customer.name,
        phone: phone.trim() || customer.phone,
        email:
          email.trim() ||
          (customer.email && !customer.email.trim().toLowerCase().endsWith('@zuggi.in') ? customer.email : ''),
        gstin: gstin.trim().toUpperCase() || undefined,
        pan: pan.trim().toUpperCase() || undefined,
        businessName: businessName.trim() || undefined,
        address: billingAddress.trim() || undefined,
        city: city.trim() || customer.city,
        state: stateName.trim() || customer.state
      };

      const res = await zuggiOpsClient.patchAdminEntity('zuggi_users', customer.id, updates);
      if (!res.success) {
        await logisticsStore.saveUserAndSync({ ...customer, ...updates } as User, { silent: true });
      }
      await logisticsStore.forceLiveRefresh();
      showToast(`Customer ${name || customer.id} profile & tax details saved.`, 'success');
      onSaved();
      onClose();
    } catch (err: any) {
      showToast(err?.message || 'Failed to save customer profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-[2px] flex justify-end">
        <div className="bg-white w-full max-w-2xl h-full flex flex-col border-l border-slate-200 shadow-2xl">
          {/* Header */}
          <div className="px-6 py-4 bg-[#111318] text-white flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] text-slate-400">
                <span>Customer &amp; POD Drawer</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-200">{customer.id}</span>
              </div>
              <h3 className="text-base font-bold text-white truncate mt-0.5">
                {customer.name || 'Unnamed Shipper'} · {customer.phone}
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onPostLoadForCustomer({
                    name: name || customer.name,
                    phone: phone || customer.phone
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Post Load for Customer</span>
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

          {/* Drawer Tabs */}
          <div className="px-6 pt-3 bg-slate-50 border-b border-slate-200 flex items-center gap-4 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`pb-2.5 text-xs font-bold border-b-2 transition cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'profile'
                  ? 'border-[#E83E83] text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Profile &amp; Tax Details</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pod_vault')}
              className={`pb-2.5 text-xs font-bold border-b-2 transition cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'pod_vault'
                  ? 'border-[#E83E83] text-slate-900'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>
                POD Vault &amp; Trips ({customerLoads.length} Loads · {podEntries.length} PODs)
              </span>
            </button>
          </div>

          {!canEdit && activeTab === 'profile' && (
            <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-xs font-medium text-amber-900">
              View-only access: your designation does not include Edit permission for Zuggi Customers.
            </div>
          )}

          {/* Tab Content */}
          <div className="flex-1 overflow-y-auto p-6 text-xs">
            {activeTab === 'profile' ? (
              <form id="customer-profile-form" onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Customer Name</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Phone</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Email</label>
                    <input
                      type="email"
                      disabled={!canEdit}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Company Name</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={businessName}
                      onChange={(e) => setBusinessName(e.target.value)}
                      placeholder="e.g. Brahmaputra Tea Exports Pvt Ltd"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">GSTIN</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      placeholder="18AAAAA0000A1Z5"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono uppercase text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">PAN</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={pan}
                      onChange={(e) => setPan(e.target.value.toUpperCase())}
                      placeholder="AAAAA0000A"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-mono uppercase text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">City</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">State</label>
                    <input
                      type="text"
                      disabled={!canEdit}
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Billing Address</label>
                    <textarea
                      rows={3}
                      disabled={!canEdit}
                      value={billingAddress}
                      onChange={(e) => setBillingAddress(e.target.value)}
                      placeholder="Registered office / factory billing address for GST invoices"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 disabled:bg-slate-100"
                    />
                  </div>
                </div>
              </form>
            ) : (
              <div className="space-y-6">
                {/* POD Vault Gallery */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-slate-900">Attached POD (Proof of Delivery) Vault</h4>
                    <span className="text-[11px] text-slate-500 tabular-nums">{podEntries.length} trip(s) with files</span>
                  </div>
                  {podEntries.length === 0 ? (
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-slate-500">
                      No POD photos or signed delivery receipts uploaded yet for this customer&apos;s trips.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                      {podEntries.map((entry) => (
                        <div key={entry.bookingId} className="p-3.5 bg-white space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="font-mono font-bold text-slate-900">{entry.loadId}</span>
                              <span className="text-slate-400 mx-1.5">·</span>
                              <span className="font-semibold text-slate-700">{entry.route}</span>
                            </div>
                            <span className="text-[11px] text-slate-500 font-mono">
                              {formatIstDateTime(entry.completedAt)}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {entry.docs.map((doc) => {
                              const isImg =
                                !doc.url.startsWith('data:application/pdf') &&
                                !doc.url.toLowerCase().endsWith('.pdf');
                              return (
                                <div
                                  key={`${entry.bookingId}-${doc.key}`}
                                  className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-2"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <div className="w-10 h-10 rounded-md border border-slate-200 bg-white overflow-hidden flex items-center justify-center shrink-0">
                                      {isImg ? (
                                        <img
                                          src={doc.url}
                                          alt={doc.label}
                                          referrerPolicy="no-referrer"
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <FileCheck2 className="w-4 h-4 text-emerald-600" />
                                      )}
                                    </div>
                                    <span className="font-semibold text-slate-800 truncate">{doc.label}</span>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setLightboxState({
                                          title: `${entry.loadId} — ${entry.route}`,
                                          subtitle: `Booking ${entry.bookingId}`,
                                          documents: entry.docs
                                        })
                                      }
                                      className="p-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                                      title="Preview POD"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        triggerFileDownload(doc.url, `Zuggi_${entry.loadId}_${doc.key}`)
                                      }
                                      className="p-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                                      title="Download POD"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* All Loads & Trips History */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-slate-900 flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-slate-500" />
                      <span>All Customer Loads ({customerLoads.length})</span>
                    </h4>
                  </div>
                  {customerLoads.length === 0 ? (
                    <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 text-slate-500">
                      No loads posted by this customer yet.
                    </div>
                  ) : (
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                            <th className="py-2.5 px-3">Load ID</th>
                            <th className="py-2.5 px-3">Route &amp; Cargo</th>
                            <th className="py-2.5 px-3">Status</th>
                            <th className="py-2.5 px-3 text-right">Freight</th>
                            <th className="py-2.5 px-3 text-right">Invoice</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {customerLoads.map((l) => {
                            const b = bookingByLoadId.get(l.id);
                            const amount = b?.totalAgreedAmountInr || l.targetBudgetInr || 0;
                            return (
                              <tr key={l.id} className="hover:bg-slate-50">
                                <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                                  {l.id}
                                  <div className="text-[10px] font-normal text-slate-500">
                                    {formatIstDateTime(l.createdAt)}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-slate-900">
                                    {l.pickup?.city} → {l.delivery?.city}
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                    {l.goodsDescription} · {(l.weightKg / 1000).toFixed(1)}T
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 capitalize font-medium text-slate-700 whitespace-nowrap">
                                  {(b?.status || l.status).replace(/_/g, ' ')}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                                  {amount > 0 ? `₹${amount.toLocaleString('en-IN')}` : '—'}
                                </td>
                                <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                  {b ? (
                                    <button
                                      type="button"
                                      onClick={() => onViewInvoice(b.id)}
                                      className="text-[11px] font-bold text-[#E83E83] hover:underline cursor-pointer"
                                    >
                                      View GST Invoice
                                    </button>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
            {activeTab === 'profile' && (
              <button
                type="submit"
                form="customer-profile-form"
                disabled={!canEdit || saving}
                className="px-5 py-2 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>Save Customer Details</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {lightboxState && (
        <DocumentLightboxModal
          isOpen={true}
          title={lightboxState.title}
          subtitle={lightboxState.subtitle}
          documents={lightboxState.documents}
          onClose={() => setLightboxState(null)}
        />
      )}
    </>
  );
};
