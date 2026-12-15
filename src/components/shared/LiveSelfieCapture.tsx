import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, ShieldAlert, Video } from 'lucide-react';
import { uploadToGoogleDrive } from '../../services/driveUpload';
import { showToast } from './Toast';

interface LiveSelfieCaptureProps {
  value?: string | null;
  onChange: (dataUrl: string) => void;
  required?: boolean;
  label?: string;
  helperText?: string;
  darkTheme?: boolean;
}

function compressVideoFrameToDataUrl(video: HTMLVideoElement, maxDim = 640, quality = 0.8): string {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  let width = vw;
  let height = vh;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  // Mirror horizontally for natural front-camera selfie orientation
  ctx.translate(width, 0);
  ctx.scale(-1, 1);
  ctx.drawImage(video, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

async function compressCameraFileToDataUrl(file: File, maxDim = 640, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read camera capture.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid selfie image captured.'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const LiveSelfieCapture: React.FC<LiveSelfieCaptureProps> = ({
  value,
  onChange,
  required = true,
  label = 'Driver Live Selfie (Front Camera Mandatory)',
  helperText = 'Gallery uploads are blocked. Take a live front-camera selfie so shippers and Admin can verify your identity.',
  darkTheme = false
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const handleStartLiveCamera = async () => {
    setCameraError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      // Fallback to strict mobile front-camera capture attribute
      mobileCameraInputRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: 720 },
          height: { ideal: 720 }
        },
        audio: false
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play().catch(() => {});
        }
      });
    } catch {
      setCameraError(
        'Browser camera permission was denied or unavailable. Use the live mobile camera capture button below.'
      );
    }
  };

  const handleSnapFrame = async () => {
    if (!videoRef.current) return;
    setCapturing(true);
    try {
      const dataUrl = compressVideoFrameToDataUrl(videoRef.current, 1200, 0.75);
      if (dataUrl) {
        stopCamera();
        const uploaded = await uploadToGoogleDrive(dataUrl, {
          folder: 'Partner_KYC',
          fileName: `ZUG-PRT_Selfie_${Date.now()}.jpg`
        });
        onChange(uploaded.url);
        showToast('Live selfie uploaded securely to Google Drive.', 'success');
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to upload live selfie to Google Drive. Please retry.';
      setCameraError(msg);
      showToast(msg, 'error');
    } finally {
      setCapturing(false);
    }
  };

  const handleMobileCaptureChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setCameraError('Only live camera photo captures are accepted.');
      return;
    }
    setCapturing(true);
    setCameraError(null);
    try {
      const uploaded = await uploadToGoogleDrive(file, {
        folder: 'Partner_KYC',
        fileName: `ZUG-PRT_Selfie_${Date.now()}.jpg`
      });
      onChange(uploaded.url);
      showToast('Live selfie uploaded securely to Google Drive.', 'success');
    } catch (err: any) {
      const msg = err?.message || 'Failed to upload live selfie to Google Drive. Please retry.';
      setCameraError(msg);
      showToast(msg, 'error');
    } finally {
      setCapturing(false);
    }
  };

  const cardBg = darkTheme
    ? 'bg-slate-950 border-slate-800 text-slate-200'
    : 'bg-white border-[#E6DCE4] text-[#171318]';
  const mutedText = darkTheme ? 'text-slate-400' : 'text-[#6B6470]';

  return (
    <div className={`p-4 rounded-2xl border space-y-3 ${cardBg}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="text-xs font-extrabold flex items-center gap-1.5">
            <Camera className="w-4 h-4 text-[#E83E83]" />
            <span>
              {label}
              {required && <span className="text-rose-500 ml-0.5">*</span>}
            </span>
          </label>
          <p className={`text-[11px] mt-0.5 ${mutedText}`}>{helperText}</p>
        </div>
        {value && (
          <span className="text-[11px] font-bold text-emerald-500 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Live Selfie Captured</span>
          </span>
        )}
      </div>

      {/* Hidden strict front-camera capture fallback (capture="user" forces camera on mobile/TWA) */}
      <input
        ref={mobileCameraInputRef}
        type="file"
        accept="image/*"
        capture="user"
        onChange={handleMobileCaptureChange}
        className="hidden"
      />

      {cameraActive ? (
        <div className="space-y-3">
          <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3] max-w-sm mx-auto border border-[#E83E83]/50">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover -scale-x-100"
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-40 h-48 rounded-full border-2 border-dashed border-white/70" />
            </div>
          </div>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleSnapFrame}
              disabled={capturing}
              className="min-h-[42px] px-5 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] text-white text-xs font-extrabold flex items-center gap-2 transition cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>{capturing ? 'Capturing...' : 'Capture Live Selfie'}</span>
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : value ? (
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <img
            src={value}
            alt="Driver live selfie"
            referrerPolicy="no-referrer"
            className="w-24 h-24 rounded-2xl object-cover border-2 border-emerald-500/60 shrink-0"
          />
          <div className="space-y-2 text-center sm:text-left">
            <p className={`text-xs ${mutedText}`}>
              This live selfie is displayed to shippers on active trips and verified side-by-side with your DL, PAN, and Aadhaar by Zuggi Operations.
            </p>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <button
                type="button"
                onClick={handleStartLiveCamera}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#171318] hover:bg-black text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retake Live Selfie</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleStartLiveCamera}
            disabled={capturing}
            className="min-h-[44px] px-4 rounded-xl bg-[#E83E83] hover:bg-[#d62e73] text-white text-xs font-extrabold flex items-center gap-2 transition cursor-pointer"
          >
            <Video className="w-4 h-4" />
            <span>Open Live Front Camera</span>
          </button>
          <button
            type="button"
            onClick={() => mobileCameraInputRef.current?.click()}
            disabled={capturing}
            className={`min-h-[44px] px-4 rounded-xl border text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
              darkTheme
                ? 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'bg-[#F8F6F8] border-[#E6DCE4] text-[#171318] hover:bg-gray-100'
            }`}
          >
            <Camera className="w-4 h-4 text-[#E83E83]" />
            <span>Mobile Camera Capture</span>
          </button>
        </div>
      )}

      {cameraError && (
        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-500 text-[11px] flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{cameraError}</span>
        </div>
      )}
    </div>
  );
};
