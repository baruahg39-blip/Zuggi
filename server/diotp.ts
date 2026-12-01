import crypto from 'crypto';

const DIOTP_BASE_URL = 'https://api-diotp.diorbit.com/v1';
const LOCAL_RESEND_COOLDOWN_MS = 30 * 1000;
const DEFAULT_OTP_TTL_MS = 5 * 60 * 1000;
const MAX_MOCK_VERIFY_ATTEMPTS = 5;

interface DiotpRequestBinding {
  phone10: string;
  expiresAtMs: number;
  createdAtMs: number;
  isMock: boolean;
  mockOtpHash?: string;
  mockAttempts: number;
  verified: boolean;
}

// Server-side binding between request_id and the exact 10-digit Indian mobile number
// Prevents cross-account request_id swapping on /verify-otp
const diotpRequestStore = new Map<string, DiotpRequestBinding>();
const localCooldownByPhone = new Map<string, number>();

export function getDiotpApiKey(): string {
  return (process.env.DIOTP_API_KEY || '').trim();
}

export function isDiotpConfigured(): boolean {
  return Boolean(getDiotpApiKey());
}

/**
 * Normalize Indian mobile input to 10 digits (strip +91, 91, leading 0, spaces, hyphens).
 * Returns empty string if not a valid Indian mobile number ([6-9]XXXXXXXXX).
 */
export function normalizeIndianTenDigitPhone(raw: unknown): string {
  let digits = String(raw || '').replace(/\D/g, '');
  while (digits.startsWith('0') && digits.length > 10) {
    digits = digits.slice(1);
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2);
    while (digits.startsWith('0') && digits.length > 10) {
      digits = digits.slice(1);
    }
  }
  return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

function hashMockOtp(requestId: string, code: string): string {
  return crypto.createHash('sha256').update(`${requestId}:${code}`).digest('hex');
}

function pruneExpiredBindings(): void {
  const now = Date.now();
  if (diotpRequestStore.size < 200) return;
  for (const [reqId, rec] of diotpRequestStore.entries()) {
    if (now > rec.expiresAtMs + 10 * 60 * 1000) {
      diotpRequestStore.delete(reqId);
    }
  }
}

export function clearDiotpRequestsForPhone(rawPhone: unknown): void {
  const phone10 = normalizeIndianTenDigitPhone(rawPhone);
  if (!phone10) return;
  localCooldownByPhone.delete(phone10);
  for (const [reqId, rec] of diotpRequestStore.entries()) {
    if (rec.phone10 === phone10) {
      diotpRequestStore.delete(reqId);
    }
  }
}

export interface DiotpSendResult {
  ok: boolean;
  status: number;
  request_id?: string;
  expires_at?: string;
  deliveryMode?: 'sms' | 'preview';
  previewOtp?: string;
  code?: string;
  retryAfterSeconds?: number;
  message: string;
}

export interface DiotpVerifyResult {
  ok: boolean;
  verified: boolean;
  status: number;
  phone10?: string;
  code?: string;
  message: string;
}

function mapDiotpSendRateLimitError(
  rawCode: string,
  rawMessage: string,
  retryAfterSec?: number
): { code: string; message: string; retryAfterSeconds?: number } {
  const normalized = rawCode.toLowerCase();
  if (normalized.includes('resend_cooldown')) {
    const wait = retryAfterSec && retryAfterSec > 0 ? retryAfterSec : 30;
    return {
      code: 'resend_cooldown',
      retryAfterSeconds: wait,
      message: `Please wait ${wait} seconds before requesting another OTP.`
    };
  }
  if (normalized.includes('phone_hourly_limit')) {
    return {
      code: 'phone_hourly_limit',
      retryAfterSeconds: retryAfterSec,
      message: 'Hourly OTP limit reached for this mobile number. Please try again after an hour.'
    };
  }
  if (normalized.includes('phone_daily_limit')) {
    return {
      code: 'phone_daily_limit',
      retryAfterSeconds: retryAfterSec,
      message: 'Daily OTP limit reached for this mobile number. Please try again tomorrow or use your Passcode.'
    };
  }
  return {
    code: rawCode || 'rate_limited',
    retryAfterSeconds: retryAfterSec,
    message: rawMessage || 'Too many OTP requests. Please wait a moment and try again.'
  };
}

function mapDiotpVerifyError(
  httpStatus: number,
  rawCode: string,
  rawMessage: string
): { status: number; code: string; message: string } {
  const normalized = rawCode.toLowerCase();
  if (httpStatus === 410 || normalized.includes('expired')) {
    return {
      status: 410,
      code: 'expired',
      message: 'This OTP has expired. Please request a new OTP.'
    };
  }
  if (httpStatus === 409 || normalized.includes('already_verified')) {
    return {
      status: 409,
      code: 'already_verified',
      message: 'This OTP has already been verified. Please request a new OTP.'
    };
  }
  if (httpStatus === 429 || normalized.includes('too_many_attempts')) {
    return {
      status: 429,
      code: 'too_many_attempts',
      message: 'Too many incorrect OTP attempts. Please request a new OTP.'
    };
  }
  if (httpStatus === 400 || normalized.includes('invalid_code')) {
    return {
      status: 400,
      code: 'invalid_code',
      message: 'Incorrect OTP code. Please check the digits and try again.'
    };
  }
  return {
    status: httpStatus >= 400 && httpStatus < 600 ? httpStatus : 400,
    code: rawCode || 'verify_failed',
    message: rawMessage || 'Unable to verify OTP right now. Please try again.'
  };
}

export async function sendDiotpSms(params: {
  phone: unknown;
  correlationId?: string;
}): Promise<DiotpSendResult> {
  const phone10 = normalizeIndianTenDigitPhone(params.phone);
  if (!phone10) {
    return {
      ok: false,
      status: 400,
      code: 'invalid_phone',
      message: 'Please enter a valid 10-digit Indian mobile number.'
    };
  }

  pruneExpiredBindings();
  const apiKey = getDiotpApiKey();
  const isProduction = process.env.NODE_ENV === 'production';

  if (apiKey) {
    try {
      const response = await fetch(`${DIOTP_BASE_URL}/otp/send`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': crypto.randomUUID()
        },
        body: JSON.stringify({
          to: phone10,
          country_code: 91,
          channel: 'sms',
          purpose: 'login'
        }),
        signal: AbortSignal.timeout(10000)
      });

      const data: any = await response.json().catch(() => ({}));

      if (response.ok && data?.request_id) {
        const requestId = String(data.request_id).trim();
        const expiresAtIso =
          typeof data.expires_at === 'string' && data.expires_at
            ? data.expires_at
            : new Date(Date.now() + DEFAULT_OTP_TTL_MS).toISOString();
        const parsedExpiryMs = Date.parse(expiresAtIso);
        const expiresAtMs = Number.isFinite(parsedExpiryMs) ? parsedExpiryMs : Date.now() + DEFAULT_OTP_TTL_MS;

        diotpRequestStore.set(requestId, {
          phone10,
          expiresAtMs,
          createdAtMs: Date.now(),
          isMock: false,
          mockAttempts: 0,
          verified: false
        });

        return {
          ok: true,
          status: 200,
          request_id: requestId,
          expires_at: expiresAtIso,
          deliveryMode: 'sms',
          message: 'OTP sent successfully to your mobile number.'
        };
      }

      const rawCode = String(data?.error?.code || data?.code || data?.error || '').trim();
      const rawMessage = String(data?.error?.message || data?.message || '').trim();
      const retryHeader = Number(response.headers.get('retry-after') || data?.retry_after || 0);
      const retryAfterSeconds = Number.isFinite(retryHeader) && retryHeader > 0 ? Math.ceil(retryHeader) : undefined;

      if (response.status === 429) {
        const mapped = mapDiotpSendRateLimitError(rawCode, rawMessage, retryAfterSeconds);
        return {
          ok: false,
          status: 429,
          code: mapped.code,
          retryAfterSeconds: mapped.retryAfterSeconds,
          message: mapped.message
        };
      }

      console.warn(
        `[DiOTP Send Notice] correlationId=${params.correlationId || 'n/a'} status=${response.status} code=${rawCode || 'unknown'}`
      );
      return {
        ok: false,
        status: response.status >= 400 && response.status < 500 ? response.status : 503,
        code: rawCode || 'diotp_send_failed',
        message: rawMessage || 'Unable to send OTP via SMS right now. Please try again shortly.'
      };
    } catch {
      console.warn(`[DiOTP Send Network Notice] correlationId=${params.correlationId || 'n/a'} gateway unreachable.`);
      return {
        ok: false,
        status: 503,
        code: 'diotp_unreachable',
        message: 'SMS delivery service is temporarily unreachable. Please try again in a moment.'
      };
    }
  }

  // Missing DIOTP_API_KEY
  if (isProduction) {
    console.warn(`[DiOTP Config Notice] correlationId=${params.correlationId || 'n/a'} missing DIOTP_API_KEY in production.`);
    return {
      ok: false,
      status: 503,
      code: 'SMS_GATEWAY_UNAVAILABLE',
      message: 'SMS OTP service is temporarily unavailable. Please try again shortly or sign in with your Passcode.'
    };
  }

  // Clean local-dev fallback/mock OTP behavior when DIOTP_API_KEY is not set
  const now = Date.now();
  const lastSent = localCooldownByPhone.get(phone10) || 0;
  if (now - lastSent < LOCAL_RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((LOCAL_RESEND_COOLDOWN_MS - (now - lastSent)) / 1000);
    return {
      ok: false,
      status: 429,
      code: 'resend_cooldown',
      retryAfterSeconds: waitSec,
      message: `Please wait ${waitSec} seconds before requesting another OTP.`
    };
  }

  const mockOtp = String(crypto.randomInt(100000, 1000000));
  const requestId = `mock_${crypto.randomUUID()}`;
  const expiresAtMs = now + DEFAULT_OTP_TTL_MS;
  const expiresAtIso = new Date(expiresAtMs).toISOString();

  localCooldownByPhone.set(phone10, now);
  diotpRequestStore.set(requestId, {
    phone10,
    expiresAtMs,
    createdAtMs: now,
    isMock: true,
    mockOtpHash: hashMockOtp(requestId, mockOtp),
    mockAttempts: 0,
    verified: false
  });

  return {
    ok: true,
    status: 200,
    request_id: requestId,
    expires_at: expiresAtIso,
    deliveryMode: 'preview',
    previewOtp: mockOtp,
    message: `Local dev OTP generated: ${mockOtp}`
  };
}

export async function verifyDiotpSms(params: {
  phone: unknown;
  requestId: unknown;
  code: unknown;
  correlationId?: string;
}): Promise<DiotpVerifyResult> {
  const phone10 = normalizeIndianTenDigitPhone(params.phone);
  if (!phone10) {
    return {
      ok: false,
      verified: false,
      status: 400,
      code: 'invalid_phone',
      message: 'Please enter a valid 10-digit Indian mobile number.'
    };
  }

  const requestId = String(params.requestId || '').trim();
  const code = String(params.code || '').replace(/\D/g, '').trim();

  if (!requestId || requestId.length > 160) {
    return {
      ok: false,
      verified: false,
      status: 400,
      code: 'missing_request_id',
      message: 'OTP session expired or missing. Please request a fresh OTP.'
    };
  }

  if (!/^\d{4,8}$/.test(code)) {
    return {
      ok: false,
      verified: false,
      status: 400,
      code: 'invalid_code',
      message: 'Please enter a valid numeric OTP code.'
    };
  }

  const binding = diotpRequestStore.get(requestId);
  if (!binding) {
    return {
      ok: false,
      verified: false,
      status: 410,
      code: 'expired',
      message: 'This OTP session has expired or is invalid. Please request a new OTP.'
    };
  }

  if (binding.phone10 !== phone10) {
    return {
      ok: false,
      verified: false,
      status: 400,
      code: 'phone_mismatch',
      message: 'OTP request does not match this mobile number. Please request a new OTP.'
    };
  }

  if (binding.verified) {
    return {
      ok: false,
      verified: false,
      status: 409,
      code: 'already_verified',
      message: 'This OTP has already been verified. Please request a new OTP.'
    };
  }

  if (Date.now() > binding.expiresAtMs) {
    diotpRequestStore.delete(requestId);
    return {
      ok: false,
      verified: false,
      status: 410,
      code: 'expired',
      message: 'This OTP has expired. Please request a new OTP.'
    };
  }

  // Local dev mock verification path
  if (binding.isMock) {
    if (binding.mockAttempts >= MAX_MOCK_VERIFY_ATTEMPTS) {
      diotpRequestStore.delete(requestId);
      return {
        ok: false,
        verified: false,
        status: 429,
        code: 'too_many_attempts',
        message: 'Too many incorrect OTP attempts. Please request a new OTP.'
      };
    }

    const expectedHex = binding.mockOtpHash || '';
    const providedHex = hashMockOtp(requestId, code);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    const providedBuf = Buffer.from(providedHex, 'hex');

    if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
      binding.mockAttempts += 1;
      if (binding.mockAttempts >= MAX_MOCK_VERIFY_ATTEMPTS) {
        diotpRequestStore.delete(requestId);
        return {
          ok: false,
          verified: false,
          status: 429,
          code: 'too_many_attempts',
          message: 'Too many incorrect OTP attempts. Please request a new OTP.'
        };
      }
      return {
        ok: false,
        verified: false,
        status: 400,
        code: 'invalid_code',
        message: 'Incorrect OTP code. Please check the digits and try again.'
      };
    }

    binding.verified = true;
    diotpRequestStore.delete(requestId);
    return {
      ok: true,
      verified: true,
      status: 200,
      phone10,
      message: 'OTP verified successfully.'
    };
  }

  // Live DiOTP Verification API
  const apiKey = getDiotpApiKey();
  if (!apiKey) {
    return {
      ok: false,
      verified: false,
      status: 503,
      code: 'SMS_GATEWAY_UNAVAILABLE',
      message: 'SMS OTP verification service is temporarily unavailable.'
    };
  }

  try {
    const response = await fetch(`${DIOTP_BASE_URL}/otp/verify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        request_id: requestId,
        code
      }),
      signal: AbortSignal.timeout(10000)
    });

    const data: any = await response.json().catch(() => ({}));

    if (response.ok && data?.verified === true) {
      binding.verified = true;
      diotpRequestStore.delete(requestId);
      return {
        ok: true,
        verified: true,
        status: 200,
        phone10,
        message: 'OTP verified successfully.'
      };
    }

    const rawCode = String(data?.error?.code || data?.code || data?.error || '').trim();
    const rawMessage = String(data?.error?.message || data?.message || '').trim();
    const mapped = mapDiotpVerifyError(response.status, rawCode, rawMessage);

    if (mapped.status === 410 || mapped.status === 409 || mapped.status === 429) {
      diotpRequestStore.delete(requestId);
    }

    return {
      ok: false,
      verified: false,
      status: mapped.status,
      code: mapped.code,
      message: mapped.message
    };
  } catch {
    console.warn(`[DiOTP Verify Network Notice] correlationId=${params.correlationId || 'n/a'} gateway unreachable.`);
    return {
      ok: false,
      verified: false,
      status: 503,
      code: 'diotp_unreachable',
      message: 'Unable to reach OTP verification service. Please try again shortly.'
    };
  }
}
