export const GDRIVE_UPLOAD_URL =
  import.meta.env.VITE_GDRIVE_UPLOAD_URL ||
  'https://script.google.com/macros/s/AKfycbwId3Xto-Zriry8rdqtQoSul74mPtBOyWC53bg8gtYx158VMSIjlkgtvu6u26TjPLi9/exec';

export type DriveUploadFolder = 'Partner_KYC' | 'Trip_ePOD' | 'Commission_Receipts';

export interface DriveUploadOptions {
  folder: DriveUploadFolder;
  fileName: string;
  maxWidth?: number;
  quality?: number;
  timeoutMs?: number;
}

export interface DriveUploadResult {
  url: string;
  uploadedToDrive: boolean;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  fallbackReason?: string;
}

const DEFAULT_MAX_WIDTH = 1000;
const DEFAULT_JPEG_QUALITY = 0.72;
const DEFAULT_TIMEOUT_MS = 20000;
const FALLBACK_MAX_BYTES = 120 * 1024; // <= 120 KB safe inline fallback
const OVERSIZED_TRIGGER_BYTES = 200 * 1024; // > 200 KB auto-compress threshold
const MAX_INPUT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB safety cap

function sanitizeFileName(raw: string, ext = 'jpg'): string {
  const cleaned = String(raw || `ZUGGI_${Date.now()}`)
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const base = cleaned || `ZUGGI_${Date.now()}`;
  const lower = base.toLowerCase();
  if (lower.endsWith(`.${ext.toLowerCase()}`)) return base;
  return `${base.replace(/\.(jpe?g|png|webp|pdf)$/i, '')}.${ext}`;
}

export function estimateDataUrlBytes(dataUrl: string): number {
  if (!dataUrl || typeof dataUrl !== 'string') return 0;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  if (/;base64$/i.test(header)) {
    const padding = body.endsWith('==') ? 2 : body.endsWith('=') ? 1 : 0;
    return Math.max(0, Math.floor((body.length * 3) / 4) - padding);
  }
  return body.length;
}

function readBlobAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file contents.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
    img.src = src;
  });
}

function drawCompressedJpeg(img: HTMLImageElement, maxWidth: number, quality: number): string {
  const naturalW = img.naturalWidth || img.width || 1;
  const naturalH = img.naturalHeight || img.height || 1;
  const scale = naturalW > maxWidth ? maxWidth / naturalW : 1;
  // Also cap extreme vertical height so tall screenshots stay lightweight
  const maxHeight = Math.round(maxWidth * 1.6);
  const finalScale = Math.min(scale, naturalH > maxHeight ? maxHeight / naturalH : 1);
  const width = Math.max(1, Math.round(naturalW * finalScale));
  const height = Math.max(1, Math.round(naturalH * finalScale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Compresses any File, Blob, or image Data URL into a fast JPEG Data URL using HTML5 Canvas.
 * Default target: maxWidth = 1000px, quality = 0.72 (~80–130 KB).
 */
export async function compressImageToJpegDataUrl(
  input: File | Blob | string,
  options?: { maxWidth?: number; quality?: number; maxTargetBytes?: number }
): Promise<string> {
  if (typeof document === 'undefined') {
    if (typeof input === 'string') return input;
    return readBlobAsDataUrl(input);
  }

  let rawDataUrl: string;
  if (typeof input === 'string') {
    rawDataUrl = input.trim();
  } else {
    const mime = String(input.type || '').toLowerCase();
    if (mime.includes('svg') || mime.includes('html') || mime.includes('xml')) {
      throw new Error('Unsupported image format. Please upload JPG, PNG, or WebP.');
    }
    if (input.size > MAX_INPUT_FILE_BYTES) {
      throw new Error('Image file exceeds the 10 MB limit.');
    }
    rawDataUrl = await readBlobAsDataUrl(input);
  }

  if (!rawDataUrl.startsWith('data:image/') || /^data:image\/svg/i.test(rawDataUrl)) {
    throw new Error('Please select a valid JPG, PNG, or WebP image.');
  }

  const maxWidth = options?.maxWidth ?? DEFAULT_MAX_WIDTH;
  const initialQuality = options?.quality ?? DEFAULT_JPEG_QUALITY;
  const maxTargetBytes = options?.maxTargetBytes;

  const img = await loadImageElement(rawDataUrl);
  let output = drawCompressedJpeg(img, maxWidth, initialQuality);

  if (maxTargetBytes && estimateDataUrlBytes(output) > maxTargetBytes) {
    const attempts: Array<{ width: number; quality: number }> = [
      { width: Math.min(maxWidth, 900), quality: 0.62 },
      { width: Math.min(maxWidth, 780), quality: 0.54 },
      { width: Math.min(maxWidth, 660), quality: 0.46 },
      { width: Math.min(maxWidth, 540), quality: 0.4 },
      { width: Math.min(maxWidth, 440), quality: 0.34 }
    ];
    for (const step of attempts) {
      const candidate = drawCompressedJpeg(img, step.width, step.quality);
      output = candidate;
      if (estimateDataUrlBytes(candidate) <= maxTargetBytes) {
        break;
      }
    }
  }

  return output;
}

function normalizeDriveDirectUrl(rawUrl: unknown, fileId?: unknown): string | null {
  const candidate = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (candidate && /^https?:\/\//i.test(candidate)) {
    // Convert drive.google.com/file/d/<id>/view or open?id=<id> to direct lh3 image URL if returned
    const fileMatch = candidate.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i);
    if (fileMatch?.[1]) {
      return `https://lh3.googleusercontent.com/d/${fileMatch[1]}`;
    }
    const openMatch = candidate.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]+)/i);
    if (openMatch?.[1]) {
      return `https://lh3.googleusercontent.com/d/${openMatch[1]}`;
    }
    return candidate;
  }
  const cleanId = typeof fileId === 'string' ? fileId.trim() : '';
  if (cleanId && /^[A-Za-z0-9_-]{10,}$/.test(cleanId)) {
    return `https://lh3.googleusercontent.com/d/${cleanId}`;
  }
  return null;
}

/**
 * Compresses an image client-side (maxWidth=1000px, JPEG quality=0.72 -> ~80-130 KB)
 * and uploads it directly to Google Drive via our deployed Google Apps Script Web App.
 *
 * Uses `Content-Type: text/plain;charset=utf-8` to avoid CORS preflight failures on Apps Script.
 * Gracefully falls back to a strictly compressed JPEG (<= 120 KB) if the network temporarily fails.
 */
export async function uploadToGoogleDrive(
  input: File | Blob | string,
  options: DriveUploadOptions
): Promise<DriveUploadResult> {
  const isPdfFile =
    typeof input !== 'string' && String(input.type || '').toLowerCase() === 'application/pdf';
  const isPdfDataUrl =
    typeof input === 'string' && input.trim().toLowerCase().startsWith('data:application/pdf');

  let preparedDataUrl: string;
  let mimeType: string;
  let finalFileName: string;

  if (isPdfFile || isPdfDataUrl) {
    if (typeof input !== 'string' && input.size > 4 * 1024 * 1024) {
      throw new Error('PDF file must be smaller than 4 MB.');
    }
    preparedDataUrl = typeof input === 'string' ? input.trim() : await readBlobAsDataUrl(input);
    mimeType = 'application/pdf';
    finalFileName = sanitizeFileName(options.fileName, 'pdf');
  } else {
    preparedDataUrl = await compressImageToJpegDataUrl(input, {
      maxWidth: options.maxWidth ?? DEFAULT_MAX_WIDTH,
      quality: options.quality ?? DEFAULT_JPEG_QUALITY
    });
    mimeType = 'image/jpeg';
    finalFileName = sanitizeFileName(options.fileName, 'jpg');
  }

  const commaIdx = preparedDataUrl.indexOf(',');
  const rawBase64 = commaIdx >= 0 ? preparedDataUrl.slice(commaIdx + 1) : preparedDataUrl;
  const preparedBytes = estimateDataUrlBytes(preparedDataUrl);

  if (typeof fetch !== 'undefined' && GDRIVE_UPLOAD_URL) {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timeoutId =
      controller && typeof window !== 'undefined'
        ? window.setTimeout(() => controller.abort(), options.timeoutMs ?? DEFAULT_TIMEOUT_MS)
        : null;

    try {
      const response = await fetch(GDRIVE_UPLOAD_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          folder: options.folder,
          fileName: finalFileName,
          mimeType,
          base64: rawBase64
        }),
        ...(controller ? { signal: controller.signal } : {})
      });

      const rawText = await response.text();
      let parsed: any = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }

      const driveUrl = normalizeDriveDirectUrl(
        parsed?.url || parsed?.directUrl || parsed?.imageUrl,
        parsed?.fileId || parsed?.id
      );

      if (response.ok && parsed?.success === true && driveUrl) {
        return {
          url: driveUrl,
          uploadedToDrive: true,
          fileName: finalFileName,
          mimeType,
          sizeBytes: preparedBytes
        };
      }

      const reason = parsed?.error || parsed?.message || `HTTP ${response.status}`;
      console.warn('[Zuggi Drive Upload] Non-success response, falling back to lightweight JPEG:', reason);
      return await buildFallbackResult(preparedDataUrl, finalFileName, mimeType, isPdfFile || isPdfDataUrl, reason);
    } catch (err: any) {
      const reason = err?.name === 'AbortError' ? 'Upload timeout' : err?.message || 'Network error';
      console.warn('[Zuggi Drive Upload] Network fallback activated:', reason);
      return await buildFallbackResult(preparedDataUrl, finalFileName, mimeType, isPdfFile || isPdfDataUrl, reason);
    } finally {
      if (timeoutId !== null && typeof window !== 'undefined') {
        window.clearTimeout(timeoutId);
      }
    }
  }

  return await buildFallbackResult(
    preparedDataUrl,
    finalFileName,
    mimeType,
    isPdfFile || isPdfDataUrl,
    'Uploader unavailable'
  );
}

async function buildFallbackResult(
  preparedDataUrl: string,
  fileName: string,
  mimeType: string,
  isPdf: boolean,
  fallbackReason: string
): Promise<DriveUploadResult> {
  if (isPdf) {
    return {
      url: preparedDataUrl,
      uploadedToDrive: false,
      fileName,
      mimeType,
      sizeBytes: estimateDataUrlBytes(preparedDataUrl),
      fallbackReason
    };
  }

  let lightweightUrl = preparedDataUrl;
  if (estimateDataUrlBytes(lightweightUrl) > FALLBACK_MAX_BYTES) {
    try {
      lightweightUrl = await compressImageToJpegDataUrl(lightweightUrl, {
        maxWidth: 820,
        quality: 0.62,
        maxTargetBytes: FALLBACK_MAX_BYTES
      });
    } catch {
      // Keep preparedDataUrl if secondary compression fails
    }
  }

  return {
    url: lightweightUrl,
    uploadedToDrive: false,
    fileName,
    mimeType: 'image/jpeg',
    sizeBytes: estimateDataUrlBytes(lightweightUrl),
    fallbackReason
  };
}

/**
 * Recursively inspects any record (e.g. `zuggi_users`, `zuggi_loads`, `zuggi_vehicles`, `zuggi_bookings`)
 * before Supabase upsert. Any inline `data:image/` field exceeding 200 KB is automatically
 * compressed down to <= 120 KB via HTML5 Canvas so legacy oversized blobs never trigger
 * PostgreSQL statement timeout (57014).
 */
export async function sanitizeOversizedImagesInRecord<T>(
  record: T,
  triggerBytes = OVERSIZED_TRIGGER_BYTES,
  targetBytes = FALLBACK_MAX_BYTES
): Promise<T> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return record;
  }
  if (!record || typeof record !== 'object') {
    return record;
  }

  const visited = new WeakSet<object>();

  const walk = async (node: any): Promise<any> => {
    if (typeof node === 'string') {
      if (
        node.startsWith('data:image/') &&
        !/^data:image\/svg/i.test(node) &&
        estimateDataUrlBytes(node) > triggerBytes
      ) {
        try {
          return await compressImageToJpegDataUrl(node, {
            maxWidth: 860,
            quality: 0.64,
            maxTargetBytes: targetBytes
          });
        } catch {
          return node;
        }
      }
      return node;
    }

    if (!node || typeof node !== 'object') {
      return node;
    }

    if (visited.has(node)) {
      return node;
    }
    visited.add(node);

    if (Array.isArray(node)) {
      let changed = false;
      const nextArr = new Array(node.length);
      for (let i = 0; i < node.length; i++) {
        const nextVal = await walk(node[i]);
        nextArr[i] = nextVal;
        if (nextVal !== node[i]) changed = true;
      }
      return changed ? nextArr : node;
    }

    let changed = false;
    const nextObj: Record<string, any> = {};
    for (const [k, v] of Object.entries(node)) {
      const nextVal = await walk(v);
      nextObj[k] = nextVal;
      if (nextVal !== v) changed = true;
    }
    return changed ? nextObj : node;
  };

  return (await walk(record)) as T;
}
