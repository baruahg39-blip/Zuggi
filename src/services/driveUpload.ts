export const GDRIVE_UPLOAD_URL =
  import.meta.env.VITE_GDRIVE_UPLOAD_URL ||
  'https://script.google.com/macros/s/AKfycbz_36KHWoQmY2b7FD8hFxbvrfMDjMyDmHuBGJirvf5H1LfnYZpbvPTDayxkoUwbIWYq/exec';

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
}

const DEFAULT_MAX_WIDTH = 1200;
const DEFAULT_JPEG_QUALITY = 0.75;
const DEFAULT_TIMEOUT_MS = 25000;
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

export function isBase64DataUrl(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim().toLowerCase();
  return (
    trimmed.startsWith('data:image/') ||
    trimmed.startsWith('data:application/pdf') ||
    trimmed.startsWith('data:application/octet-stream')
  );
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
 * Compresses any File, Blob, or image Data URL into a JPEG Data URL using HTML5 Canvas.
 * Default target: maxWidth = 1200px, quality = 0.75.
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
      { width: Math.min(maxWidth, 1000), quality: 0.65 },
      { width: Math.min(maxWidth, 840), quality: 0.56 },
      { width: Math.min(maxWidth, 700), quality: 0.48 }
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
  if (candidate && /^https:\/\//i.test(candidate)) {
    // Convert drive.google.com/file/d/<id>/view or open?id=<id> to direct lh3 image URL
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
 * Compresses an image client-side (maxWidth=1200px, JPEG quality=0.75) and uploads it
 * directly to Google Drive via our deployed Google Apps Script Web App.
 *
 * Uses `Content-Type: text/plain;charset=utf-8` to prevent CORS preflight blocks on Apps Script,
 * with JSON body `{ base64, mimeType, fileName }`.
 *
 * STRICTLY NO BASE64 FALLBACK: Throws a clear error if the Google Drive upload fails so Base64
 * image strings are never stored in Supabase.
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

  if (typeof fetch === 'undefined' || !GDRIVE_UPLOAD_URL) {
    throw new Error('Google Drive upload service is unavailable. Please retry.');
  }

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
        base64: rawBase64,
        mimeType,
        fileName: finalFileName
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

    if (response.ok && driveUrl && parsed?.success !== false && !parsed?.error) {
      return {
        url: driveUrl,
        uploadedToDrive: true,
        fileName: finalFileName,
        mimeType,
        sizeBytes: preparedBytes
      };
    }

    const detail = parsed?.error || parsed?.message || `HTTP ${response.status}`;
    console.error('[Zuggi Drive Upload] Upload rejected:', detail);
    throw new Error(
      'Document upload to Google Drive failed. Please check your internet connection and tap Retry.'
    );
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error('Google Drive upload timed out. Please check your connection and try again.');
    }
    if (err instanceof Error && /Google Drive/i.test(err.message)) {
      throw err;
    }
    console.error('[Zuggi Drive Upload] Network failure:', err?.message || err);
    throw new Error(
      'Document upload to Google Drive failed. Please check your internet connection and tap Retry.'
    );
  } finally {
    if (timeoutId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timeoutId);
    }
  }
}

/**
 * Recursively strips ANY inline `data:image/` or `data:application/pdf` Base64 strings from a record
 * before Supabase persistence so Base64 blobs can NEVER be written into any Supabase column or `data` JSONB.
 */
export function stripBase64ImagesFromRecord<T>(record: T): T {
  if (!record || typeof record !== 'object') {
    return (isBase64DataUrl(record) ? '' : record) as T;
  }

  const visited = new WeakSet<object>();

  const walk = (node: any): any => {
    if (typeof node === 'string') {
      return isBase64DataUrl(node) ? '' : node;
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
        const nextVal = walk(node[i]);
        nextArr[i] = nextVal;
        if (nextVal !== node[i]) changed = true;
      }
      return changed ? nextArr : node;
    }

    let changed = false;
    const nextObj: Record<string, any> = {};
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === 'string' && isBase64DataUrl(v)) {
        changed = true;
        continue;
      }
      const nextVal = walk(v);
      nextObj[k] = nextVal;
      if (nextVal !== v) changed = true;
    }
    return changed ? nextObj : node;
  };

  return walk(record) as T;
}

/**
 * Async wrapper kept for compatibility with existing callers; strictly strips all Base64 data URLs
 * before any Supabase upsert instead of keeping inline images.
 */
export async function sanitizeOversizedImagesInRecord<T>(record: T): Promise<T> {
  return stripBase64ImagesFromRecord(record);
}
