import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  IndianRupee,
  Loader2,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Upload
} from 'lucide-react';
import { ZUGGI_OFFICIAL_UPI_ID, ZUGGI_UPI_PAYEE_NAME } from '../../constants/businessRegistration';
import { uploadToGoogleDrive } from '../../services/driveUpload';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
import { resolveConfiguredMerchantUpi } from '../../utils/partnerCommission';
import { BottomSheet } from '../shared/BottomSheet';
import { showToast } from '../shared/Toast';

export interface CommissionPayItem {
  bookingId?: string;
  loadId?: string;
  trackingCode: string;
  route: string;
  totalFreightInr: number;
  commissionAmountInr: number;
  existingUtr?: string;
  existingReceiptUrl?: string;
  rejectionReason?: string;
}

interface PayCommissionModalProps {
  isOpen: boolean;
  items: CommissionPayItem[];
  fallbackAmountInr?: number;
  onClose: () => void;
  onSubmitted?: () => void;
}

export const PayCommissionModal: React.FC<PayCommissionModalProps> = ({
  isOpen,
  items,
  fallbackAmountInr = 0,
  onClose,
  onSubmitted
}) => {
  const [upiId, setUpiId] = useState<string>(ZUGGI_OFFICIAL_UPI_ID);
  const [payeeName, setPayeeName] = useState<string>(ZUGGI_UPI_PAYEE_NAME);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState<boolean>(false);
  const [utrNumber, setUtrNumber] = useState<string>('');
  const [receiptUrl, setReceiptUrl] = useState<string>('');
  const [uploadingReceipt, setUploadingReceipt] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [syncingTrips, setSyncingTrips] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totalCommissionAmount = useMemo(() => {
    const rowSum = items.reduce(
      (sum, item) => sum + Math.max(0, Math.round(Number(item.commissionAmountInr) || 0)),
      0
    );
    return rowSum > 0 ? rowSum : Math.max(0, Math.round(Number(fallbackAmountInr) || 0));
  }, [items, fallbackAmountInr]);

  const trackingLabel = useMemo(() => {
    if (items.length === 0) return 'ZUG';
    if (items.length === 1) return items[0].trackingCode || 'ZUG-TRIP';
    return `${items[0].trackingCode}_PLUS_${items.length - 1}`;
  }, [items]);

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    setUploadError(null);
    if (items.length === 1) {
      setUtrNumber(items[0].existingUtr || '');
      setReceiptUrl(items[0].existingReceiptUrl || '');
    } else {
      setUtrNumber('');
      setReceiptUrl('');
    }

    const businessPayment = logisticsStore.getBusinessPaymentSettings();
    const initial = resolveConfiguredMerchantUpi(null, businessPayment);
    setUpiId(initial.upiId);
    setPayeeName(initial.payeeName);

    zuggiOpsClient
      .getAppSettings()
      .then((settings) => {
        const resolved = resolveConfiguredMerchantUpi(settings, businessPayment);
        setUpiId(resolved.upiId);
        setPayeeName(resolved.payeeName);
      })
      .catch(() => {
        const fallback = resolveConfiguredMerchantUpi(null, businessPayment);
        setUpiId(fallback.upiId);
        setPayeeName(fallback.payeeName);
      });
  }, [isOpen, items]);

  const hasValidUpi = Boolean(upiId && upiId.trim().length > 0);

  const upiDeepLink = useMemo(() => {
    if (!hasValidUpi) return '';
    const cleanAmt = Math.max(1, Math.round(totalCommissionAmount));
    const tn = `Zuggi_Comm_${trackingLabel}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
    return `upi://pay?pa=${encodeURIComponent(upiId.trim())}&pn=${encodeURIComponent(
      payeeName || ZUGGI_UPI_PAYEE_NAME
    )}&am=${cleanAmt}&cu=INR&tn=${encodeURIComponent(tn)}`;
  }, [hasValidUpi, upiId, payeeName, totalCommissionAmount, trackingLabel]);

  useEffect(() => {
    if (!isOpen || !upiDeepLink) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(upiDeepLink, {
      width: 220,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' }
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [isOpen, upiDeepLink]);

  const canRender = isOpen && (items.length > 0 || fallbackAmountInr > 0);
  if (!canRender) return null;

  const handleCopyUpi = () => {
    if (!hasValidUpi) return;
    navigator.clipboard?.writeText(upiId).catch(() => {});
    setCopiedUpi(true);
    showToast(`Copied UPI ID: ${upiId}`, 'success');
    setTimeout(() => setCopiedUpi(false), 1800);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    setUploadingReceipt(true);
    try {
      const prefix = `ZUG_COMM_${trackingLabel.replace(/[^A-Z0-9_-]/gi, '')}`;
      const result = await uploadToGoogleDrive(file, {
        folder: 'Commission_Receipts',
        fileName: `${prefix}_${Date.now()}.jpg`
      });
      if (result.url) {
        setReceiptUrl(result.url);
        showToast('Payment screenshot attached!', 'success');
      } else {
        const msg = 'Could not upload payment screenshot. You can still submit your UTR number.';
        setUploadError(msg);
        showToast(msg, 'error');
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to upload screenshot. You can still submit your UTR number.';
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingReceipt(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSyncTrips = async () => {
    setSyncingTrips(true);
    try {
      await logisticsStore.forceLiveRefresh();
      showToast('Synced latest trip records.', 'info');
    } finally {
      setSyncingTrips(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanedUtr = utrNumber.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');

    if (items.length === 0) {
      setFormError('Syncing trip details — tap "Sync Trips" first or wait a moment before submitting UTR.');
      return;
    }

    const canUseSingleBookingRoute =
      items.length === 1 && Boolean(items[0].bookingId) && cleanedUtr.length >= 6 && cleanedUtr.length < 10;

    if (!canUseSingleBookingRoute && cleanedUtr.length < 10) {
      setFormError(
        items.length === 1 && items[0].bookingId
          ? 'Please enter a valid UPI UTR / Payment Reference (at least 6 characters, typically 12 digits).'
          : 'Please enter a valid 12-digit UPI UTR / Payment Reference (minimum 10 characters).'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = canUseSingleBookingRoute
        ? await zuggiOpsClient.submitCommissionUtr(
            items[0].bookingId!,
            cleanedUtr,
            receiptUrl || undefined,
            items[0].loadId
          )
        : await zuggiOpsClient.submitCommissionProof({
            items: items.map((it) => ({
              bookingId: it.bookingId,
              loadId: it.loadId
            })),
            utr: cleanedUtr,
            receiptUrl: receiptUrl || undefined
          });

      if (!res.success) {
        setFormError(res.message || 'Could not submit payment reference. Please retry.');
        return;
      }

      const currentPartnerId = logisticsStore.getCurrentUser()?.id || '';
      for (const it of items) {
        if (it.bookingId) {
          logisticsStore.submitDriverCommissionPayment(it.bookingId, currentPartnerId, cleanedUtr);
        }
      }
      await logisticsStore.forceLiveRefresh();
      showToast(
        res.message || `UTR ${cleanedUtr} submitted! Zuggi Admin will verify and unlock your account shortly.`,
        'success'
      );
      onSubmitted?.();
      onClose();
    } catch {
      setFormError('Network error submitting payment reference. Please check your connection and retry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      isOpen={canRender}
      onClose={onClose}
      zIndexClass="z-[9995]"
      maxWidthClass="sm:max-w-xl"
      icon={<QrCode className="w-5 h-5" />}
      title="Pay Zuggi Commission"
      subtitle={
        items.length === 1
          ? `${items[0].trackingCode} · ${items[0].route}`
          : items.length > 1
          ? `${items.length} Completed Trips · Batch UPI Settlement`
          : 'Settle pending platform commission via UPI'
      }
      asForm
      onSubmit={handleSubmitProof}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto h-12 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-[0.98] text-[#0F172A] text-sm font-bold cursor-pointer transition-all"
          >
            Close
          </button>
          <button
            type="submit"
            disabled={submitting || uploadingReceipt || items.length === 0}
            className="w-full sm:w-auto h-12 px-6 rounded-2xl bg-[#F97316] hover:bg-[#EA580C] active:scale-[0.98] disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm shadow-orange-500/20"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span>
              {submitting ? 'Submitting UTR...' : 'I have paid — Submit UTR'}
            </span>
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Rejection Note if resubmitting */}
        {items.length === 1 && items[0].rejectionReason && (
          <div className="p-3.5 rounded-xl bg-rose-50 text-rose-900 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-extrabold block">Previous Proof Rejected by Admin</span>
              <span>{items[0].rejectionReason}</span>
            </div>
          </div>
        )}

        {/* Total Amount + UPI ID + QR Card */}
        <div className="rounded-2xl bg-slate-50 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                Total Payable Commission
              </span>
              <div className="text-3xl font-extrabold text-[#0F172A] tabular-nums flex items-center gap-0.5 mt-0.5">
                <IndianRupee className="w-6 h-6 text-[#F97316]" />
                <span>{totalCommissionAmount.toLocaleString('en-IN')}</span>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-800 text-xs font-bold">
              Pay to {payeeName}
            </span>
          </div>

          {hasValidUpi && (
            <div className="bg-white rounded-2xl p-4 border border-slate-100 flex flex-col sm:flex-row items-center gap-4">
              {qrDataUrl ? (
                <div className="p-2 rounded-xl bg-white border border-slate-100 shrink-0 text-center">
                  <img
                    src={qrDataUrl}
                    alt="Zuggi Merchant UPI QR Code"
                    className="w-36 h-36 object-contain mx-auto"
                  />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block mt-1">
                    Scan with Any UPI App
                  </span>
                </div>
              ) : (
                <div className="w-36 h-36 rounded-xl bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              )}

              <div className="w-full min-w-0 flex-1 space-y-3">
                <div className="p-3 rounded-xl bg-slate-50 space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] block">
                    Zuggi Merchant UPI ID
                  </span>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-extrabold text-[#0F172A] break-all">
                      {upiId}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyUpi}
                      className="min-h-[36px] px-3 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 transition"
                    >
                      {copiedUpi ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#64748B]" />
                      )}
                      <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                <a
                  href={upiDeepLink}
                  className="w-full h-12 px-4 rounded-2xl bg-[#0F172A] hover:bg-slate-800 active:scale-[0.98] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all"
                >
                  <Smartphone className="w-4 h-4 text-[#F97316]" />
                  <span>Open UPI App</span>
                  <ExternalLink className="w-3.5 h-3.5 opacity-80" />
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Trips Included List */}
        {items.length > 0 ? (
          <div className="rounded-2xl bg-slate-50 p-3.5 space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
              Completed Trip{items.length > 1 ? 's' : ''} Covered ({items.length})
            </span>
            <div className="space-y-1.5 max-h-36 overflow-y-auto">
              {items.map((it, idx) => (
                <div
                  key={`${it.bookingId || it.loadId || idx}`}
                  className="bg-white rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-mono font-bold text-[#F97316] mr-2">
                      {it.trackingCode}
                    </span>
                    <span className="text-[#0F172A] font-semibold">{it.route}</span>
                  </div>
                  <span className="font-mono font-extrabold text-[#0F172A] tabular-nums shrink-0">
                    ₹{Math.round(it.commissionAmountInr).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-amber-50 text-amber-900 text-xs flex items-center justify-between gap-2">
            <span>Completed trip details are syncing from server.</span>
            <button
              type="button"
              onClick={handleSyncTrips}
              disabled={syncingTrips}
              className="px-3 py-1.5 rounded-xl bg-white text-[#0F172A] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingTrips ? 'animate-spin' : ''}`} />
              <span>Sync Trips</span>
            </button>
          </div>
        )}

        {/* UTR / Payment Reference Form */}
        <div className="space-y-3 pt-1">
          <div>
            <h4 className="text-sm font-extrabold text-[#0F172A] flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#F97316]" />
              <span>I have paid — Submit UTR / Payment Reference</span>
            </h4>
            <p className="text-xs text-[#64748B] mt-0.5">
              Enter your 12-digit UPI UTR or Bank Reference ID below so Zuggi Admin can verify and unlock your account.
            </p>
          </div>

          <div>
            <label htmlFor="commission-utr-input" className="block text-xs font-bold text-[#0F172A] mb-1.5">
              UTR / UPI Payment Reference Number *
            </label>
            <input
              id="commission-utr-input"
              type="text"
              required
              minLength={6}
              maxLength={32}
              value={utrNumber}
              onChange={(e) => setUtrNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
              placeholder="e.g. 432910847261"
              className="w-full h-12 px-4 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-[#F97316] focus:ring-4 focus:ring-orange-500/10 outline-none text-sm font-mono font-bold tracking-wider text-[#0F172A] uppercase transition"
            />
          </div>

          {/* Optional Screenshot Attachment */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#64748B]">
              Payment Screenshot <span className="text-[#64748B] font-normal">(Optional — speeds up verification)</span>
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={uploadingReceipt}
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0F172A] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60"
              >
                {uploadingReceipt ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#F97316]" />
                    <span>Uploading...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-3.5 h-3.5 text-[#F97316]" />
                    <span>{receiptUrl ? 'Replace Screenshot' : 'Attach Screenshot'}</span>
                  </>
                )}
              </button>

              {receiptUrl ? (
                <div className="flex items-center gap-2 px-3 py-1 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold">
                  <img
                    src={receiptUrl}
                    alt="Attached receipt preview"
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-lg object-cover bg-white"
                  />
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Attached</span>
                </div>
              ) : (
                <span className="text-[11px] text-[#64748B] inline-flex items-center gap-1">
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Optional GPay / PhonePe / Paytm screenshot</span>
                </span>
              )}
            </div>
            {uploadError && (
              <p className="text-xs text-rose-600 font-semibold">{uploadError}</p>
            )}
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{formError}</span>
            </div>
          )}
        </div>
      </div>
    </BottomSheet>
  );
};
