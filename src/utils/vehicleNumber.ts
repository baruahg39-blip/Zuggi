/**
 * Canonical Indian RTO & Bharat (BH) Series Vehicle Registration Number
 * normalization, validation, and display utilities.
 *
 * Stored & displayed strictly as uppercase alphanumeric with no spaces or hyphens
 * (e.g., "AS01DH3748" or "22BH1234AB").
 */

export const INDIAN_RTO_VEHICLE_REGEX = /^[A-Z]{2}[0-9]{1,2}[A-Z]{1,3}[0-9]{4}$/;
export const BH_SERIES_VEHICLE_REGEX = /^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/;

export const VEHICLE_NUMBER_FORMAT_ERROR =
  'Enter a valid Indian RTO (e.g., AS01DH3748) or Bharat series (e.g., 22BH1234AB) vehicle number without spaces or hyphens.';

/**
 * Strips all spaces, hyphens (-), and special characters and converts to uppercase.
 * Example: "as-01 dh 3748" -> "AS01DH3748"
 */
export function normalizeVehicleNumber(raw?: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw)
    .replace(/[^A-Za-z0-9]/g, '')
    .toUpperCase();
}

/**
 * Validates a vehicle registration number against standard Indian RTO and Bharat (BH) series formats.
 */
export function isValidVehicleNumber(raw?: unknown): boolean {
  const normalized = normalizeVehicleNumber(raw);
  if (!normalized) return false;
  return INDIAN_RTO_VEHICLE_REGEX.test(normalized) || BH_SERIES_VEHICLE_REGEX.test(normalized);
}

/**
 * Normalizes and validates a vehicle registration number, returning a clear user-facing error if invalid.
 */
export function validateVehicleNumber(
  raw?: unknown,
  options?: { required?: boolean }
): { normalized: string; valid: boolean; error: string | null } {
  const normalized = normalizeVehicleNumber(raw);
  const required = options?.required !== false;

  if (!normalized) {
    return {
      normalized: '',
      valid: !required,
      error: required ? 'Vehicle registration number is required (e.g., AS01DH3748).' : null
    };
  }

  if (!isValidVehicleNumber(normalized)) {
    return {
      normalized,
      valid: false,
      error: VEHICLE_NUMBER_FORMAT_ERROR
    };
  }

  return { normalized, valid: true, error: null };
}

/**
 * Formats any vehicle registration number cleanly as uppercase alphanumeric (e.g., "AS01DH3748")
 * for consistent UI display across cards, tables, bookings, and documents.
 */
export function formatVehicleNumberDisplay(raw?: unknown, fallback = ''): string {
  const normalized = normalizeVehicleNumber(raw);
  return normalized || fallback;
}
