import type { Booking, LoadItem } from '../types';

const FOUR_DIGIT_PIN_RE = /^\d{4}$/;

export function isValidFourDigitPin(val: unknown): val is string {
  return typeof val === 'string' && FOUR_DIGIT_PIN_RE.test(val.trim());
}

/**
 * Generates a cryptographically strong or random 4-digit numeric PIN (1000-9999).
 */
export function generateRandomFourDigitPin(excludePin?: string): string {
  const excluded = excludePin ? excludePin.trim() : '';
  for (let i = 0; i < 20; i++) {
    let num: number;
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      num = 1000 + (buf[0] % 9000);
    } else {
      num = 1000 + Math.floor(Math.random() * 9000);
    }
    const candidate = String(num);
    if (candidate !== excluded) {
      return candidate;
    }
  }
  return excluded === '4829' ? '7391' : '4829';
}

/**
 * Produces two guaranteed distinct 4-digit PINs (pickupOtp & deliveryOtp).
 */
export function generateDistinctHandoverPins(
  existingPickup?: unknown,
  existingDelivery?: unknown
): { pickupOtp: string; deliveryOtp: string } {
  const cleanDelivery =
    typeof existingDelivery === 'string' && /^\d{4,6}$/.test(existingDelivery.trim())
      ? existingDelivery.trim().slice(0, 4)
      : generateRandomFourDigitPin();

  const cleanPickupCandidate =
    typeof existingPickup === 'string' && /^\d{4,6}$/.test(existingPickup.trim())
      ? existingPickup.trim().slice(0, 4)
      : '';

  const pickupOtp =
    cleanPickupCandidate && cleanPickupCandidate !== cleanDelivery
      ? cleanPickupCandidate
      : generateRandomFourDigitPin(cleanDelivery);

  return {
    pickupOtp,
    deliveryOtp: cleanDelivery
  };
}

/**
 * Deterministic 4-digit fallback hash for older loads before a backend write completes,
 * guaranteeing every legacy load renders consistent, distinct Pickup & Delivery PINs.
 */
function deterministicFourDigitFromSeed(seed: string, salt: string, exclude?: string): string {
  const raw = `${seed}:${salt}`;
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  let num = 1000 + (Math.abs(hash) % 9000);
  if (exclude && String(num) === exclude) {
    num = num >= 9999 ? 1000 : num + 1;
  }
  return String(num);
}

/**
 * Resolves Pickup PIN and Delivery PIN from load/booking records (including nested `data` fallback).
 * Never returns empty strings for known loads; derives deterministic fallback if legacy fields are missing.
 */
export function resolveLoadHandoverPins(
  load?: Partial<LoadItem> & { data?: Record<string, any> } | null,
  booking?: Partial<Booking> & { data?: Record<string, any> } | null
): { pickupOtp: string; deliveryOtp: string } {
  const rawDelivery = String(
    booking?.deliveryOtp ||
      booking?.deliveryPodPin ||
      load?.deliveryOtp ||
      load?.deliveryPodPin ||
      (load as any)?.data?.deliveryOtp ||
      (load as any)?.data?.deliveryPodPin ||
      (booking as any)?.data?.deliveryOtp ||
      ''
  ).trim();

  const rawPickup = String(
    load?.pickupOtp ||
      booking?.pickupOtp ||
      (load as any)?.data?.pickupOtp ||
      (booking as any)?.data?.pickupOtp ||
      ''
  ).trim();

  const seed = String(load?.id || booking?.loadId || booking?.id || 'ZUGGI');

  const deliveryOtp = /^\d{4,6}$/.test(rawDelivery)
    ? rawDelivery
    : deterministicFourDigitFromSeed(seed, 'delivery');

  const pickupOtp =
    /^\d{4,6}$/.test(rawPickup) && rawPickup !== deliveryOtp
      ? rawPickup
      : deterministicFourDigitFromSeed(seed, 'pickup', deliveryOtp);

  return { pickupOtp, deliveryOtp };
}

/**
 * Builds a clean WhatsApp share URL for Pickup or Delivery Security Handover PINs.
 */
export function buildHandoverPinWhatsAppUrl(params: {
  kind: 'pickup' | 'delivery';
  pin: string;
  trackingCode: string;
  pickupCity: string;
  dropCity: string;
  recipientPhone?: string;
  recipientName?: string;
}): string {
  const digits = String(params.recipientPhone || '').replace(/\D/g, '').slice(-10);
  const waNumber = digits.length === 10 ? `91${digits}` : '';
  const greeting = params.recipientName ? `Namaskar ${params.recipientName},` : 'Namaskar,';

  const message =
    params.kind === 'pickup'
      ? [
          `*ZUGGI PICKUP HANDOVER PIN*`,
          ``,
          greeting,
          `Shipment: *${params.trackingCode}* (${params.pickupCity} → ${params.dropCity})`,
          `*4-Digit Pickup Confirmation PIN:* *${params.pin}*`,
          ``,
          `Share this Pickup PIN with the assigned Zuggi driver at the time of loading to verify handover and start live transit tracking.`
        ].join('\n')
      : [
          `*ZUGGI DELIVERY HANDOVER PIN*`,
          ``,
          greeting,
          `Shipment: *${params.trackingCode}* (${params.pickupCity} → ${params.dropCity})`,
          `*4-Digit Delivery Confirmation PIN:* *${params.pin}*`,
          ``,
          `IMPORTANT: Share this Delivery PIN with the driver ONLY after inspecting goods and completing safe unloading at ${params.dropCity}.`
        ].join('\n');

  return waNumber
    ? `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
}

/**
 * Copies text safely with fallback textarea for iframe/WebView contexts.
 */
export async function copyPinSafely(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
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
