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
  Send,
  ShieldCheck,
  Smartphone,
  Upload,
  X
} from 'lucide-react';
import { ZUGGI_OFFICIAL_UPI_ID, ZUGGI_UPI_PAYEE_NAME } from '../../constants/businessRegistration';
import { uploadToGoogleDrive } from '../../services/driveUpload';
import { logisticsStore } from '../../services/store';
import { zuggiOpsClient } from '../../services/zuggiOpsClient';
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
  onClose: () => void;
  onSubmitted?: () => void;
}

export const PayCommissionModal: React.FC<PayCommissionModalProps> = ({
  isOpen,
  items,
  onClose,
  onSubmitted
}) => {
  const [upiId, setUpiId] = useState<string>(ZUGGI_OFFICIAL_UPI_ID);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState<boolean>(false);
  const [utrNumber, setUtrNumber] = useState<string>('');
  const [receiptUrl, setReceiptUrl] = useState<string>('');
  const [uploadingReceipt, setUploadingReceipt] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const totalCommissionAmount = useMemo(
    () =>
      items.reduce((sum, item) => sum + Math.max(0, Math.round(Number(item.commissionAmountInr) || 0)), 0),
    [items]
  );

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
    zuggiOpsClient
      .getAppSettings()
      .then((settings) => {
        const configured = settings?.upi_settlement?.upi_id?.trim();
        // Use env/official Zuggi UPI ID unless admin explicitly updated away from legacy placeholder
        if (configured && configured !== 'zuggi.logistics@hdfcbank') {
          setUpiId(configured);
        } else {
          setUpiId(ZUGGI_OFFICIAL_UPI_ID);
        }
      })
      .catch(() => {
        setUpiId(ZUGGI_OFFICIAL_UPI_ID);
      });
  }, [isOpen, items]);

  const upiDeepLink = useMemo(() => {
    const cleanAmt = Math.max(1, Math.round(totalCommissionAmount));
    const tn = `Zuggi_Comm_${trackingLabel}`.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
    return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
      ZUGGI_UPI_PAYEE_NAME
    )}&am=${cleanAmt}&cu=INR&tn=${encodeURIComponent(tn)}`;
  }, [upiId, totalCommissionAmount, trackingLabel]);

  useEffect(() => {
    if (!isOpen || !upiDeepLink) return;
    let active = true;
    QRCode.toDataURL(upiDeepLink, {
      width: 240,
      margin: 2,
      color: { dark: '#0B1120', light: '#FFFFFF' }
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

  if (!isOpen || items.length === 0) return null;

  const handleCopyUpi = () => {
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
        showToast('Payment screenshot uploaded to Google Drive!', 'success');
      } else {
        const msg = 'Could not upload payment screenshot to Google Drive. Please retry.';
        setUploadError(msg);
        showToast(msg, 'error');
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to upload screenshot to Google Drive. Please retry.';
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingReceipt(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanedUtr = utrNumber.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanedUtr.length < 10) {
      setFormError('Please enter a valid 12-digit UPI Reference / UTR Number (minimum 10 characters).');
      return;
    }
    if (!receiptUrl) {
      setFormError('Please upload your UPI payment screenshot before submitting proof.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await zuggiOpsClient.submitCommissionProof({
        items: items.map((it) => ({
          bookingId: it.bookingId,
          loadId: it.loadId
        })),
        utr: cleanedUtr,
        receiptUrl
      });

      if (!res.success) {
        setFormError(res.message || 'Could not submit payment proof. Please retry.');
        return;
      }

      // Also update local store optimistically for immediate UI refresh
      for (const it of items) {
        if (it.bookingId) {
          logisticsStore.submitDriverCommissionPayment(
            it.bookingId,
            logisticsStore.getCurrentUser()?.id || '',
            cleanedUtr
          );
        }
      }
      await logisticsStore.forceLiveRefresh();
      showToast(
        res.message || `Payment proof submitted (UTR ${cleanedUtr}). Awaiting Zuggi Admin verification.`,
        'success'
      );
      onSubmitted?.();
      onClose();
    } catch {
      setFormError('Network error submitting payment proof. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9995] bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white text-[#0B1120] rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-auto border border-slate-200 flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-[#0B1120] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#F97316] text-white flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold tracking-tight">
                Pay Zuggi Commission via UPI
              </h3>
              <p className="text-xs text-slate-300">
                {items.length === 1
                  ? `${items[0].trackingCode} · ${items[0].route}`
                  : `Batch Settlement for ${items.length} Completed Trips`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          {/* Rejection Note if resubmitting */}
          {items.length === 1 && items[0].rejectionReason && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-extrabold block">Previous Proof Rejected by Admin:</span>
                <span>{items[0].rejectionReason}</span>
              </div>
            </div>
          )}

          {/* Step 1: Dynamic UPI QR & Direct UPI Intent */}
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
            <div className="sm:col-span-5 flex flex-col items-center justify-center bg-white rounded-xl border border-slate-200 p-3 shadow-xs">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="Zuggi Official UPI QR Code"
                  className="w-44 h-44 object-contain"
                />
              ) : (
                <div className="w-44 h-44 flex items-center justify-center text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              )}
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mt-1.5">
                Scan with GPay / PhonePe / Paytm
              </span>
            </div>

            <div className="sm:col-span-7 space-y-3">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Amount Payable to {ZUGGI_UPI_PAYEE_NAME}
                </span>
                <div className="text-3xl font-black text-[#0B1120] font-mono tabular-nums flex items-center gap-0.5 mt-0.5">
                  <IndianRupee className="w-6 h-6 text-[#F97316]" />
                  <span>{totalCommissionAmount.toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 font-semibold">Payee Name</span>
                  <span className="font-extrabold text-[#0B1120]">{ZUGGI_UPI_PAYEE_NAME}</span>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500 font-semibold">Official UPI ID</span>
                  <span className="font-mono font-extrabold text-[#F97316] break-all">{upiId}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyUpi}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition"
                >
                  {copiedUpi ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUpi ? 'Copied UPI ID' : 'Copy UPI ID'}</span>
                </button>
                <a
                  href={upiDeepLink}
                  className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-[#F97316] hover:bg-[#EA580C] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition shadow-xs"
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Open UPI App (GPay / PhonePe / Paytm)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>

          {/* Included Trips Breakdown (if batch) */}
          {items.length > 1 && (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Trips Included in This Settlement ({items.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-32 overflow-y-auto text-xs">
                {items.map((it, idx) => (
                  <div key={`${it.bookingId || it.loadId || idx}`} className="px-3.5 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0 truncate">
                      <span className="font-mono font-bold text-[#F97316] mr-2">{it.trackingCode}</span>
                      <span className="text-slate-700 font-semibold">{it.route}</span>
                    </div>
                    <span className="font-mono font-bold text-[#0B1120] shrink-0">
                      ₹{Math.round(it.commissionAmountInr).toLocaleString('en-IN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Step 2: Mandatory Payment Proof Submission Form */}
          <form onSubmit={handleSubmitProof} className="space-y-4">
            <div className="border-t border-slate-200 pt-4">
              <h4 className="text-sm font-extrabold text-[#0B1120] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Submit Mandatory UPI Payment Proof</span>
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                After paying ₹{totalCommissionAmount.toLocaleString('en-IN')} to <strong>{upiId}</strong>, enter your 12-digit UTR number and upload the payment screenshot below.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B1120] mb-1.5">
                12-Digit UPI Reference / UTR Number *
              </label>
              <input
                type="text"
                required
                minLength={10}
                maxLength={32}
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="e.g. 432910847261"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-slate-300 text-sm font-mono font-bold tracking-wider text-[#0B1120] uppercase focus:outline-none focus:border-[#F97316]"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0B1120] mb-1.5">
                UPI Payment Screenshot (Compressed &amp; Saved Securely) *
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={uploadingReceipt}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-[#0B1120] text-xs font-bold inline-flex items-center gap-2 cursor-pointer transition disabled:opacity-60"
                >
                  {uploadingReceipt ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-[#F97316]" />
                      <span>Compressing &amp; Uploading...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4 text-[#F97316]" />
                      <span>{receiptUrl ? 'Replace Payment Screenshot' : 'Upload Payment Screenshot'}</span>
                    </>
                  )}
                </button>

                {receiptUrl && (
                  <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                    <img
                      src={receiptUrl}
                      alt="Uploaded payment receipt preview"
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-lg object-cover border border-emerald-300 bg-white"
                    />
                    <div className="flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span>Screenshot Ready</span>
                    </div>
                  </div>
                )}

                {!receiptUrl && !uploadingReceipt && (
                  <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>JPG / PNG screenshot of GPay, PhonePe, or Paytm receipt</span>
                  </span>
                )}
              </div>
              {uploadError && (
                <p className="text-xs text-rose-600 font-semibold mt-1.5">{uploadError}</p>
              )}
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{formError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || uploadingReceipt}
                className="min-h-[44px] px-6 rounded-xl bg-[#0B1120] hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer transition shadow-sm"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 text-[#F97316]" />}
                <span>{submitting ? 'Submitting Proof...' : 'Submit Payment Proof for Verification'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
