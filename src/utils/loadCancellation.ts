import { Booking, LoadItem } from '../types';

export const MASKED_CANCELLED_CONTACT_TEXT = 'Contact Disabled — Shipment Cancelled';

export function isLoadCancelledStatus(status?: string | null): boolean {
  const s = String(status || '').trim().toLowerCase();
  return s === 'cancelled' || s === 'canceled';
}

export function isLoadOrBookingCancelled(
  load?: Partial<LoadItem> | Record<string, any> | null,
  booking?: Partial<Booking> | Record<string, any> | null
): boolean {
  if (!load && !booking) return false;
  const nested: Record<string, any> =
    load && typeof (load as any).data === 'object' && (load as any).data !== null
      ? (load as any).data
      : {};

  if (
    isLoadCancelledStatus(load?.status) ||
    isLoadCancelledStatus(nested.status) ||
    isLoadCancelledStatus(booking?.status)
  ) {
    return true;
  }

  return Boolean(
    load?.cancelledAt ||
      nested.cancelledAt ||
      (booking as any)?.cancelledAt
  );
}

export interface CancellationMetadata {
  isCancelled: boolean;
  cancelledAt: string | null;
  cancellationReason: string;
  cancelledBy: string;
}

export function extractCancellationMetadata(
  load?: Partial<LoadItem> | Record<string, any> | null,
  booking?: Partial<Booking> | Record<string, any> | null
): CancellationMetadata {
  const nested: Record<string, any> =
    load && typeof (load as any).data === 'object' && (load as any).data !== null
      ? (load as any).data
      : {};

  const isCancelled = isLoadOrBookingCancelled(load, booking);
  const cancelledAt =
    String(
      load?.cancelledAt ||
        nested.cancelledAt ||
        (booking as any)?.cancelledAt ||
        ''
    ).trim() || null;

  const cancellationReason =
    String(
      load?.cancellationReason ||
        nested.cancellationReason ||
        (booking as any)?.cancellationReason ||
        ''
    ).trim() || 'Cancelled by Admin / Shipper';

  const rawBy = String(
    (load as any)?.cancelledBy ||
      nested.cancelledBy ||
      (booking as any)?.cancelledBy ||
      ''
  )
    .trim()
    .toUpperCase();

  const cancelledBy =
    rawBy === 'ADMIN'
      ? 'Admin'
      : rawBy === 'SHIPPER'
      ? 'Shipper'
      : rawBy || 'Admin / Shipper';

  return {
    isCancelled,
    cancelledAt,
    cancellationReason,
    cancelledBy
  };
}
