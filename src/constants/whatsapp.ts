export const ZUGGI_ADMIN_WHATSAPP = '919678944132';

export interface CustomerWhatsAppLoadPrefill {
  pickup?: string;
  drop?: string;
  vehicleType?: string;
}

export function buildCustomerWhatsAppLoadTemplate(
  prefill?: CustomerWhatsAppLoadPrefill
): string {
  const pickupVal = prefill?.pickup?.trim() || '';
  const dropVal = prefill?.drop?.trim() || '';
  const truckVal = prefill?.vehicleType?.trim() || '';

  return [
    '*ZUGGI NEW LOAD REQUEST*',
    'Customer Name: ',
    'Customer Phone: ',
    `Pickup Address / Maps Link: ${pickupVal}`,
    `Drop Address / Maps Link: ${dropVal}`,
    'Material: ',
    'Weight (Tons): ',
    `Truck Type: ${truckVal}`,
    'Expected Freight (₹): ',
    '(Tip: You can also share your WhatsApp Location pin or Google Maps link for exact gate pickup/drop)'
  ].join('\n');
}

export function getCustomerWhatsAppLoadUrl(
  prefill?: CustomerWhatsAppLoadPrefill
): string {
  const text = buildCustomerWhatsAppLoadTemplate(prefill);
  return `https://wa.me/${ZUGGI_ADMIN_WHATSAPP}?text=${encodeURIComponent(text)}`;
}
