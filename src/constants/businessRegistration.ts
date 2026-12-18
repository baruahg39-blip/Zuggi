/**
 * Official registered commercial entity details for Zuggi.
 * Strictly uses Trade Name "Zuggi" across all public pages, legal notices,
 * invoices, consignment notes (LR/Bilty), and partner statements.
 */
export const ZUGGI_BUSINESS_INFO = {
  tradeName: 'Zuggi',
  gstin: '18DJPPP8976P1ZM',
  udyamNumber: 'UDYAM-AS-03-0106806',
  stateCode: '18',
  headquarters: 'Guwahati, Assam, India',
  shortLocation: 'Guwahati, Assam',
  officeAddress: 'Beltola Wholesale Logistics Hub, GS Road, Guwahati, Assam 781028, India',
  phone: '+91 96789 44132',
  email: 'baruahg39@gmail.com',
  supportHours: '8:00 AM – 9:00 PM IST',
  launchDate: '1 January 2027',
  registeredEntityLine:
    'Zuggi • GSTIN: 18DJPPP8976P1ZM • Udyam: UDYAM-AS-03-0106806 • Guwahati, Assam',
} as const;

export const ZUGGI_OFFICIAL_UPI_ID: string =
  (import.meta as any).env?.VITE_ZUGGI_MERCHANT_UPI ||
  (import.meta as any).env?.VITE_ZUGGI_UPI_ID ||
  '9678944132@upi';

export const ZUGGI_UPI_PAYEE_NAME: string =
  (import.meta as any).env?.VITE_ZUGGI_MERCHANT_NAME || 'Zuggi';

