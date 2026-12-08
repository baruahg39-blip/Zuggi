/**
 * Generates a unique RFC-4122 v4 UUID suitable for both `idempotency_key` and canonical Supabase UUID `id`.
 */
export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().toLowerCase();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Deduplicates an array of records strictly by `id` (and reconciles `legacyId` / `idempotencyKey`
 * collisions so a locally staged record and its Supabase-confirmed UUID record never appear twice).
 * Preserves first-seen order (or replaces an earlier entry with the latest copy for the same key).
 */
export function dedupeById<T extends { id: string; legacyId?: string; idempotencyKey?: string }>(
  items: T[]
): T[] {
  if (!Array.isArray(items) || items.length === 0) return [];

  // Build map of legacyIds & idempotencyKeys that have already been promoted to a canonical record
  const legacyToCanonical = new Map<string, string>();
  const idempToCanonical = new Map<string, string>();

  for (const item of items) {
    if (!item || !item.id) continue;
    if (item.legacyId && item.legacyId !== item.id) {
      legacyToCanonical.set(item.legacyId, item.id);
    }
    if (item.idempotencyKey && !idempToCanonical.has(item.idempotencyKey)) {
      idempToCanonical.set(item.idempotencyKey, item.id);
    }
  }

  const byId = new Map<string, T>();
  for (const item of items) {
    if (!item || !item.id) continue;
    // Skip stale legacy record if the promoted canonical UUID record is also present
    if (legacyToCanonical.has(item.id)) {
      continue;
    }
    const canonicalKey =
      (item.idempotencyKey && idempToCanonical.get(item.idempotencyKey)) || item.id;
    const existing = byId.get(canonicalKey);
    if (!existing) {
      byId.set(canonicalKey, item);
    } else {
      // Keep the record with canonical id (preferring newer/server-populated fields)
      byId.set(canonicalKey, { ...existing, ...item, id: existing.id === canonicalKey ? existing.id : item.id });
    }
  }

  return Array.from(byId.values());
}
