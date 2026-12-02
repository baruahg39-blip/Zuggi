/**
 * Zuggi Freight — Indian Standard Time (IST) Date & Time Formatting Utilities
 * Consistently renders exact Indian Date & Time (`DD MMM YYYY, hh:mm A IST`)
 * across Shipper, Driver, and Admin views.
 */

export function formatIstDateTime(input?: string | number | Date | null, fallback = '—'): string {
  if (input === null || input === undefined || input === '') return fallback;
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return fallback;

  try {
    const parts = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).formatToParts(date);

    const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
    const day = get('day');
    const month = get('month');
    const year = get('year');
    const hour = get('hour');
    const minute = get('minute');
    const dayPeriod = (get('dayPeriod') || '').toUpperCase();

    if (day && month && year && hour && minute) {
      return `${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod} IST`.trim();
    }
  } catch {
    // Fallback below if Intl timeZone data is unavailable
  }

  return `${date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  })} IST`;
}

export function formatIstDate(input?: string | number | Date | null, fallback = '—'): string {
  if (input === null || input === undefined || input === '') return fallback;
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return fallback;

  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).format(date);
  } catch {
    return date.toLocaleDateString('en-IN');
  }
}
