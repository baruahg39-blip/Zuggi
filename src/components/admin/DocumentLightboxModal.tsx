import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  RotateCcw,
  RotateCw,
  X,
  XCircle,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { normalizeDocumentUrl } from '../../utils/adminNormalizer';
import { GOVT_KYC_PORTAL_URLS } from '../../services/kycClient';

export interface LightboxDocItem {
  key: string;
  label: string;
  url?: string | null;
  numberValue?: string | null;
}

export interface LightboxKycNumbers {
  partnerName?: string;
  dateOfBirth?: string;
  fatherName?: string;
  dl?: string;
  dlExpiry?: string;
  dlVehicleClasses?: string;
  pan?: string;
  aadhaar?: string;
  rc?: string;
  rcOwnerName?: string;
  bankAccount?: string;
  ifsc?: string;
}

interface DocumentLightboxModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  selfieUrl?: string | null;
  documents: LightboxDocItem[];
  initialDocKey?: string | null;
  kycNumbers?: LightboxKycNumbers;
  onClose: () => void;
  onApprove?: () => Promise<void> | void;
  onReject?: (reason: string) => Promise<void> | void;
  busy?: boolean;
}

function dataUrlToBlobUrl(dataUrl: string): string | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const body = dataUrl.slice(commaIdx + 1);
    const mimeMatch = header.match(/^data:([^;]+)/i);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const isBase64 = /;base64$/i.test(header);
    if (isBase64) {
      const binary = atob(body);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      return URL.createObjectURL(new Blob([bytes], { type: mime }));
    }
    return URL.createObjectURL(new Blob([decodeURIComponent(body)], { type: mime }));
  } catch {
    return null;
  }
}

export const DocumentLightboxModal: React.FC<DocumentLightboxModalProps> = ({
  isOpen,
  title,
  subtitle,
  selfieUrl,
  documents,
  initialDocKey,
  kycNumbers,
  onClose,
  onApprove,
  onReject,
  busy = false
}) => {
  const normalizedDocs = useMemo(
    () =>
      documents.map((doc) => ({
        ...doc,
        url: doc.url ? normalizeDocumentUrl(doc.url) : null
      })),
    [documents]
  );
  const normalizedSelfieUrl = useMemo(
    () => (selfieUrl ? normalizeDocumentUrl(selfieUrl) : null),
    [selfieUrl]
  );
  const availableDocs = useMemo(
    () => normalizedDocs.filter((d) => Boolean(d.url)),
    [normalizedDocs]
  );
  const [selectedKey, setSelectedKey] = useState<string>(
    initialDocKey || availableDocs[0]?.key || normalizedDocs[0]?.key || ''
  );
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [showRejectBox, setShowRejectBox] = useState<boolean>(false);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [imageLoadError, setImageLoadError] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopyKycField = async (key: string, value?: string) => {
    const clean = String(value || '').trim();
    if (!clean) return;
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
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  // Sync active document whenever modal opens or requested doc key changes
  useEffect(() => {
    if (!isOpen) return;
    const targetDoc =
      (initialDocKey && normalizedDocs.find((d) => d.key === initialDocKey)) ||
      availableDocs[0] ||
      normalizedDocs[0];
    setSelectedKey(targetDoc?.key || '');
    setZoom(1);
    setRotation(0);
    setImageLoadError(false);
    setShowRejectBox(false);
  }, [isOpen, initialDocKey, normalizedDocs, availableDocs]);

  // Escape key closes lightbox cleanly
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const activeDoc =
    normalizedDocs.find((d) => d.key === selectedKey) || availableDocs[0] || normalizedDocs[0];
  const activeUrl = activeDoc?.url || '';
  const lowerUrl = activeUrl.toLowerCase();
  const isPdf =
    lowerUrl.startsWith('data:application/pdf') ||
    lowerUrl.endsWith('.pdf') ||
    lowerUrl.includes('.pdf?');

  // Convert data: URIs into Blob URLs so "Open in New Tab" works across all modern browsers
  const [blobNewTabUrl, setBlobNewTabUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!isOpen || !activeUrl || !activeUrl.startsWith('data:')) {
      setBlobNewTabUrl(null);
      return;
    }
    const created = dataUrlToBlobUrl(activeUrl);
    setBlobNewTabUrl(created);
    return () => {
      if (created) URL.revokeObjectURL(created);
    };
  }, [isOpen, activeUrl]);

  if (!isOpen) return null;

  const openInNewTabHref = activeUrl.startsWith('data:') ? blobNewTabUrl || activeUrl : activeUrl;

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
  };

  const hasAnyKycNumber = Boolean(
    kycNumbers &&
      (kycNumbers.dl ||
        kycNumbers.pan ||
        kycNumbers.aadhaar ||
        kycNumbers.rc ||
        kycNumbers.bankAccount ||
        kycNumbers.ifsc)
  );

  const modalContent = (
    <div
      className="fixed inset-0 z-[9999] bg-black/85 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="bg-[#171318] border border-gray-800 rounded-2xl w-full max-w-6xl max-h-[95vh] flex flex-col overflow-hidden text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-4 sm:px-5 py-3.5 bg-[#0D0A0E] border-b border-gray-800 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-white truncate">{title}</h3>
            {subtitle && <p className="text-xs text-gray-400 font-mono truncate">{subtitle}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              className="p-2 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-gray-200 cursor-pointer"
              title="Zoom Out"
              aria-label="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-mono tabular-nums text-gray-300 min-w-[46px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.25).toFixed(2))))}
              className="p-2 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-gray-200 cursor-pointer"
              title="Zoom In"
              aria-label="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="p-2 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-gray-200 cursor-pointer"
              title="Rotate 90°"
              aria-label="Rotate 90 degrees"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="p-2 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-gray-200 cursor-pointer"
              title="Reset View"
              aria-label="Reset zoom and rotation"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            {activeUrl && (
              <a
                href={openInNewTabHref}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-2 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-gray-200 text-xs font-semibold inline-flex items-center gap-1.5"
                title="Open Original Document"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Open Original</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="ml-1 p-2 rounded-lg bg-gray-900 hover:bg-rose-900/60 border border-gray-700 text-gray-200 cursor-pointer"
              title="Close Viewer"
              aria-label="Close Viewer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Document Selector Strip */}
        <div className="px-4 sm:px-5 py-2.5 bg-[#120E14] border-b border-gray-800 flex items-center gap-2 overflow-x-auto">
          {normalizedDocs.map((doc) => {
            const active = activeDoc?.key === doc.key;
            const hasUrl = Boolean(doc.url);
            return (
              <button
                key={doc.key}
                type="button"
                onClick={() => {
                  setSelectedKey(doc.key);
                  setImageLoadError(false);
                  handleReset();
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 border ${
                  active
                    ? 'bg-[#E83E83] border-[#E83E83] text-white'
                    : hasUrl
                    ? 'bg-gray-900 border-gray-700 text-gray-200 hover:bg-gray-800'
                    : 'bg-gray-950 border-gray-800 text-gray-500'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{doc.label}</span>
                {!hasUrl && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-800 text-gray-400">
                    Not Uploaded
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Main Side-by-Side Comparison Area */}
        <div className="flex-1 overflow-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Driver Live Selfie Reference + Entered KYC Numbers */}
          <div className="lg:col-span-4 bg-[#0D0A0E] border border-gray-800 rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#FF85B7]">
                Live Camera Selfie
              </span>
              <span className="text-[10px] font-mono text-gray-400">
                {normalizedSelfieUrl ? 'Verified Capture' : 'Not Uploaded'}
              </span>
            </div>
            <div className="min-h-[190px] rounded-xl bg-black border border-gray-800 flex items-center justify-center overflow-hidden">
              {normalizedSelfieUrl ? (
                <img
                  src={normalizedSelfieUrl}
                  alt="Driver live selfie"
                  referrerPolicy="no-referrer"
                  className="max-h-[260px] w-full object-contain"
                />
              ) : (
                <div className="text-center p-4 text-xs text-gray-500">
                  Not Uploaded — No live camera selfie attached.
                </div>
              )}
            </div>

            {hasAnyKycNumber && (
              <div className="rounded-xl bg-[#161218] border border-gray-800 p-3 space-y-2.5">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-gray-400">
                  Extracted KYC Fields &amp; Govt Portal Check
                </div>
                <div className="space-y-2 text-xs">
                  {(kycNumbers?.partnerName || kycNumbers?.dateOfBirth) && (
                    <div className="pb-2 border-b border-gray-800 space-y-1">
                      {kycNumbers?.partnerName && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-gray-400">Name</span>
                          <span className="font-bold text-white truncate">{kycNumbers.partnerName}</span>
                        </div>
                      )}
                      {kycNumbers?.dateOfBirth && (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-gray-400">DOB</span>
                          <span className="font-mono text-gray-200">{kycNumbers.dateOfBirth}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* PAN */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-400">PAN No</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-white">{kycNumbers?.pan || '—'}</span>
                        {kycNumbers?.pan && (
                          <button
                            type="button"
                            onClick={() => void handleCopyKycField('pan', kycNumbers.pan)}
                            className="px-1.5 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-[10px] text-gray-200 inline-flex items-center gap-1 cursor-pointer"
                            title="Copy PAN"
                          >
                            {copiedKey === 'pan' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKey === 'pan' ? 'Copied' : 'Copy'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <a
                      href={GOVT_KYC_PORTAL_URLS.pan}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-[#FF85B7] hover:underline"
                    >
                      <span>Verify PAN on Govt Portal</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {/* DL */}
                  <div className="pt-1.5 border-t border-gray-800 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-400">DL No</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-white">{kycNumbers?.dl || '—'}</span>
                        {kycNumbers?.dl && (
                          <button
                            type="button"
                            onClick={() => void handleCopyKycField('dl', kycNumbers.dl)}
                            className="px-1.5 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-[10px] text-gray-200 inline-flex items-center gap-1 cursor-pointer"
                            title="Copy DL"
                          >
                            {copiedKey === 'dl' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKey === 'dl' ? 'Copied' : 'Copy'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    {kycNumbers?.dlExpiry && (
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-gray-400">DL Valid Upto</span>
                        <span className="font-mono text-gray-200">{kycNumbers.dlExpiry}</span>
                      </div>
                    )}
                    <a
                      href={GOVT_KYC_PORTAL_URLS.dl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-[#FF85B7] hover:underline"
                    >
                      <span>Verify DL on Govt Portal (Sarathi)</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {/* RC */}
                  <div className="pt-1.5 border-t border-gray-800 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-400">RC No</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-bold text-white">{kycNumbers?.rc || '—'}</span>
                        {kycNumbers?.rc && (
                          <button
                            type="button"
                            onClick={() => void handleCopyKycField('rc', kycNumbers.rc)}
                            className="px-1.5 py-0.5 rounded bg-gray-800 hover:bg-gray-700 text-[10px] text-gray-200 inline-flex items-center gap-1 cursor-pointer"
                            title="Copy RC"
                          >
                            {copiedKey === 'rc' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            <span>{copiedKey === 'rc' ? 'Copied' : 'Copy'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                    {kycNumbers?.rcOwnerName && (
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-gray-400">RC Owner</span>
                        <span className="font-semibold text-gray-200 truncate">{kycNumbers.rcOwnerName}</span>
                      </div>
                    )}
                    <a
                      href={GOVT_KYC_PORTAL_URLS.rc}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[10px] font-bold text-[#FF85B7] hover:underline"
                    >
                      <span>Verify RC on Govt Portal (Vahan)</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>

                  {/* Aadhaar & Bank */}
                  <div className="pt-1.5 border-t border-gray-800 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-gray-400">Aadhaar</span>
                      <span className="font-mono font-bold text-white">{kycNumbers?.aadhaar || '—'}</span>
                    </div>
                    {kycNumbers?.bankAccount && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-gray-400">Bank A/C</span>
                        <span className="font-mono font-bold text-white">{kycNumbers.bankAccount}</span>
                      </div>
                    )}
                    {kycNumbers?.ifsc && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-gray-400">IFSC</span>
                        <span className="font-mono font-bold text-white">{kycNumbers.ifsc}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <p className="text-[11px] text-gray-400 leading-relaxed">
              Cross-check the partner’s live selfie and extracted KYC fields against the uploaded document and official Govt portals before approving.
            </p>
          </div>

          {/* Right: Zoomable & Rotatable Document Canvas */}
          <div className="lg:col-span-8 bg-[#0D0A0E] border border-gray-800 rounded-xl p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs font-extrabold uppercase tracking-wider text-white">
                  {activeDoc?.label || 'Document Preview'}
                </span>
                {activeDoc?.numberValue && (
                  <span className="px-2 py-0.5 rounded bg-gray-800 border border-gray-700 font-mono text-[11px] font-bold text-[#FF85B7]">
                    {activeDoc.numberValue}
                  </span>
                )}
              </div>
              <span className="text-[11px] text-gray-400 font-mono">
                Zoom {Math.round(zoom * 100)}% · Rotate {rotation}°
              </span>
            </div>

            <div className="flex-1 min-h-[320px] max-h-[60vh] rounded-xl bg-black border border-gray-800 overflow-auto flex items-center justify-center p-4">
              {!activeUrl ? (
                <div className="text-center space-y-2.5 text-gray-400">
                  <FileText className="w-10 h-10 mx-auto opacity-50" />
                  <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-amber-950/70 border border-amber-700/60 text-[11px] font-bold text-amber-300">
                    Not Uploaded
                  </span>
                  <p className="text-xs text-gray-500">
                    Partner has not uploaded {activeDoc?.label || 'this document'} yet.
                  </p>
                </div>
              ) : isPdf ? (
                <div className="w-full h-[52vh] flex flex-col gap-2">
                  <iframe
                    src={openInNewTabHref}
                    title={activeDoc?.label || 'Document PDF'}
                    className="w-full flex-1 rounded-lg bg-white"
                  />
                  <div className="text-center">
                    <a
                      href={openInNewTabHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[#FF85B7] hover:underline inline-flex items-center gap-1 font-semibold"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Open Original PDF</span>
                    </a>
                  </div>
                </div>
              ) : imageLoadError ? (
                <div className="text-center space-y-3 text-gray-400 max-w-sm">
                  <FileText className="w-10 h-10 mx-auto text-gray-500" />
                  <p className="text-xs">
                    Preview could not render inline for this file format or Drive permission.
                  </p>
                  <a
                    href={openInNewTabHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E83E83] hover:bg-[#d62e73] text-white text-xs font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Original</span>
                  </a>
                </div>
              ) : (
                <img
                  src={activeUrl}
                  alt={activeDoc?.label || 'Document'}
                  referrerPolicy="no-referrer"
                  onError={() => setImageLoadError(true)}
                  style={{
                    transform: `scale(${zoom}) rotate(${rotation}deg)`,
                    transformOrigin: 'center center'
                  }}
                  className="max-h-[52vh] max-w-full object-contain transition-transform duration-150 select-none"
                />
              )}
            </div>
          </div>
        </div>

        {/* Footer 1-Click Approve / Reject Controls */}
        {(onApprove || onReject) && (
          <div className="px-4 sm:px-5 py-3.5 bg-[#0D0A0E] border-t border-gray-800 space-y-3">
            {showRejectBox && (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Enter mandatory rejection reason (e.g. Blurry DL photo, selfie mismatch, expired RC)..."
                  className="flex-1 min-h-[40px] px-3 rounded-xl bg-gray-900 border border-rose-700/70 text-xs text-white focus:outline-none focus:border-rose-500"
                />
                <button
                  type="button"
                  disabled={busy || rejectReason.trim().length < 3}
                  onClick={async () => {
                    if (!onReject) return;
                    await onReject(rejectReason.trim());
                    setShowRejectBox(false);
                    setRejectReason('');
                  }}
                  className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
                >
                  Confirm Rejection
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-gray-400">
                1-click verification immediately updates live partner KYC status in Supabase.
              </span>
              <div className="flex items-center gap-2">
                {onReject && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowRejectBox((prev) => !prev)}
                    className="min-h-[40px] px-4 rounded-xl bg-rose-950/60 hover:bg-rose-900/70 border border-rose-700 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Reject KYC</span>
                  </button>
                )}
                {onApprove && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onApprove()}
                    className="min-h-[40px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{busy ? 'Saving...' : 'Approve & Verify Partner'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
