/**
 * Formatting helpers for User Activity Tracking (Last Login in IST & Last Seen presence).
 */

export const ONLINE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes
export const HEARTBEAT_INTERVAL_MS = 3 * 60 * 1000; // 3 minutes

const IST_PARTS_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true
});

export function pickLatestActivityTimestamp(...candidates: unknown[]): string | undefined {
  let latestMs = -Infinity;
  let latestIso: string | undefined;
  for (const val of candidates) {
    if (typeof val !== 'string') continue;
    const trimmed = val.trim();
    if (!trimmed) continue;
    const ms = Date.parse(trimmed);
    if (!Number.isFinite(ms)) continue;
    if (ms > latestMs) {
      latestMs = ms;
      latestIso = new Date(ms).toISOString();
    }
  }
  return latestIso;
}

export function resolveUserActivityTimestamps(user: any): {
  lastLoginAt?: string;
  lastSeenAt?: string;
} {
  if (!user || typeof user !== 'object') return {};
  const nested = user.data && typeof user.data === 'object' ? user.data : {};
  const lastLoginAt = pickLatestActivityTimestamp(
    user.lastLoginAt,
    user.last_login_at,
    nested.lastLoginAt,
    nested.last_login_at
  );
  const lastSeenAt = pickLatestActivityTimestamp(
    user.lastSeenAt,
    user.last_seen_at,
    nested.lastSeenAt,
    nested.last_seen_at
  );
  return { lastLoginAt, lastSeenAt };
}

/**
 * Formats an ISO timestamp in IST like "14 Dec 2026, 01:30 PM".
 */
export function formatLastLoginIST(iso?: string | null): string {
  if (!iso || typeof iso !== 'string') return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';

  const parts = IST_PARTS_FORMATTER.formatToParts(new Date(ms));
  const day = parts.find((p) => p.type === 'day')?.value || '';
  const month = parts.find((p) => p.type === 'month')?.value || '';
  const year = parts.find((p) => p.type === 'year')?.value || '';
  const hour = parts.find((p) => p.type === 'hour')?.value || '';
  const minute = parts.find((p) => p.type === 'minute')?.value || '';
  const dayPeriod = (parts.find((p) => p.type === 'dayPeriod')?.value || '').toUpperCase();

  if (!day || !month || !year || !hour || !minute) return '—';
  return `${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod}`.trim();
}

export interface LastSeenDisplay {
  isOnline: boolean;
  label: string;
  exactIST: string;
}

/**
 * Returns a green-badge Online status if last_seen_at is within the last 5 minutes,
 * otherwise a human-friendly relative time like "2 hours ago" or "3 days ago".
 */
export function getLastSeenDisplay(iso?: string | null, nowMs = Date.now()): LastSeenDisplay {
  if (!iso || typeof iso !== 'string') {
    return { isOnline: false, label: '—', exactIST: '' };
  }
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) {
    return { isOnline: false, label: '—', exactIST: '' };
  }

  const exactIST = formatLastLoginIST(iso);
  const diffMs = nowMs - ts;

  // Treat timestamps within the last 5 minutes (including slight clock skew) as Online
  if (diffMs <= ONLINE_THRESHOLD_MS) {
    return { isOnline: true, label: 'Online', exactIST };
  }

  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) {
    return {
      isOnline: false,
      label: `${mins} ${mins === 1 ? 'min' : 'mins'} ago`,
      exactIST
    };
  }

  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    return {
      isOnline: false,
      label: `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`,
      exactIST
    };
  }

  const days = Math.floor(hours / 24);
  if (days < 30) {
    return {
      isOnline: false,
      label: `${days} ${days === 1 ? 'day' : 'days'} ago`,
      exactIST
    };
  }

  const months = Math.floor(days / 30);
  if (months < 12) {
    return {
      isOnline: false,
      label: `${months} ${months === 1 ? 'month' : 'months'} ago`,
      exactIST
    };
  }

  const years = Math.floor(days / 365);
  return {
    isOnline: false,
    label: `${years} ${years === 1 ? 'year' : 'years'} ago`,
    exactIST
  };
}
