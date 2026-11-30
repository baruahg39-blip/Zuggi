import React, { useState } from 'react';
import {
  CheckCircle2,
  FileText,
  RotateCw,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
  RotateCcw
} from 'lucide-react';

export interface LightboxDocItem {
  key: string;
  label: string;
  url?: string | null;
}

interface DocumentLightboxModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  selfieUrl?: string | null;
  documents: LightboxDocItem[];
  onClose: () => void;
  onApprove?: () => Promise<void> | void;
  onReject?: (reason: string) => Promise<void> | void;
  busy?: boolean;
}

export const DocumentLightboxModal: React.FC<DocumentLightboxModalProps> = ({
  isOpen,
  title,
  subtitle,
  selfieUrl,
  documents,
  onClose,
  onApprove,
  onReject,
  busy = false
}) => {
  const availableDocs = documents.filter((d) => Boolean(d.url));
  const [selectedKey, setSelectedKey] = useState<string>(availableDocs[0]?.key || documents[0]?.key || '');
  const [zoom, setZoom] = useState<number>(1);
  const [rotation, setRotation] = useState<number>(0);
  const [showRejectBox, setShowRejectBox] = useState<boolean>(false);
  const [rejectReason, setRejectReason] = useState<string>('');

  if (!isOpen) return null;

  const activeDoc = documents.find((d) => d.key === selectedKey) || availableDocs[0] || documents[0];
  const activeUrl = activeDoc?.url || '';
  const isPdf = activeUrl.startsWith('data:application/pdf') || activeUrl.toLowerCase().endsWith('.pdf');

  const handleReset = () => {
    setZoom(1);
    setRotation(0);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-[#171318] border border-gray-800 rounded-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden text-white shadow-2xl">
        {/* Top Bar */}
        <div className="px-5 py-3.5 bg-[#0D0A0E] border-b border-gray-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-white">{title}</h3>
            {subtitle && <p className="text-xs text-gray-400 font-mono">{subtitle}</p>}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
              className="p-2 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-gray-200 cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-mono tabular-nums text-gray-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
              className="p-2 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-gray-200 cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              className="p-2 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-gray-200 cursor-pointer"
              title="Rotate 90°"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="p-2 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-gray-200 cursor-pointer"
              title="Reset View"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="ml-2 p-2 rounded-lg bg-gray-900 hover:bg-rose-900/60 border border-gray-700 text-gray-200 cursor-pointer"
              title="Close Viewer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Document Selector Strip */}
        <div className="px-5 py-2.5 bg-[#120E14] border-b border-gray-800 flex items-center gap-2 overflow-x-auto">
          {documents.map((doc) => {
            const active = activeDoc?.key === doc.key;
            const hasUrl = Boolean(doc.url);
            return (
              <button
                key={doc.key}
                type="button"
                onClick={() => {
                  setSelectedKey(doc.key);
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
                {!hasUrl && <span className="text-[10px] opacity-75">(Missing)</span>}
              </button>
            );
          })}
        </div>

        {/* Main Side-by-Side Comparison Area */}
        <div className="flex-1 overflow-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Driver Live Selfie Reference */}
          <div className="lg:col-span-4 bg-[#0D0A0E] border border-gray-800 rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-[#FF85B7]">
                Live Camera Selfie
              </span>
              <span className="text-[10px] font-mono text-gray-400">
                {selfieUrl ? 'Verified Capture' : 'Not Uploaded'}
              </span>
            </div>
            <div className="flex-1 min-h-[220px] rounded-xl bg-black border border-gray-800 flex items-center justify-center overflow-hidden">
              {selfieUrl ? (
                <img
                  src={selfieUrl}
                  alt="Driver live selfie"
                  className="max-h-[340px] w-full object-contain"
                />
              ) : (
                <div className="text-center p-4 text-xs text-gray-500">
                  No live camera selfie uploaded for this record.
                </div>
              )}
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">
              Match the driver’s face in the live selfie against the photograph printed on the Driving License, PAN, and Aadhaar.
            </p>
          </div>

          {/* Right: Zoomable & Rotatable Document Canvas */}
          <div className="lg:col-span-8 bg-[#0D0A0E] border border-gray-800 rounded-xl p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-white">
                {activeDoc?.label || 'Document Preview'}
              </span>
              <span className="text-[11px] text-gray-400 font-mono">
                Zoom {Math.round(zoom * 100)}% · Rotate {rotation}°
              </span>
            </div>

            <div className="flex-1 min-h-[320px] max-h-[54vh] rounded-xl bg-black border border-gray-800 overflow-auto flex items-center justify-center p-4">
              {!activeUrl ? (
                <div className="text-center space-y-2 text-gray-500">
                  <FileText className="w-10 h-10 mx-auto opacity-50" />
                  <p className="text-xs">No file uploaded for {activeDoc?.label}.</p>
                </div>
              ) : isPdf ? (
                <iframe
                  src={activeUrl}
                  title={activeDoc?.label || 'Document PDF'}
                  className="w-full h-[46vh] rounded-lg bg-white"
                />
              ) : (
                <img
                  src={activeUrl}
                  alt={activeDoc?.label || 'Document'}
                  style={{
                    transform: `scale(${zoom}) rotate(${rotation}deg)`,
                    transformOrigin: 'center center'
                  }}
                  className="max-h-[46vh] max-w-full object-contain transition-transform duration-150"
                />
              )}
            </div>
          </div>
        </div>

        {/* Footer 1-Click Approve / Reject Controls */}
        {(onApprove || onReject) && (
          <div className="px-5 py-3.5 bg-[#0D0A0E] border-t border-gray-800 space-y-3">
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
                1-click verification immediately updates live partner/vehicle status in Supabase.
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
                    <span>Reject with Reason</span>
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
                    <span>{busy ? 'Saving...' : 'Approve Verification'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
