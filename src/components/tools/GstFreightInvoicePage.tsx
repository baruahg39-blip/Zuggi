import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Printer,
  ReceiptIndianRupee,
  RefreshCw,
  RotateCcw,
  Truck
} from 'lucide-react';
import {
  FREIGHT_CALCULATOR_CITIES,
  GST_INVOICE_FAQS,
  INDIAN_STATE_GST_CODES
} from '../../data/seoCatalog';
import { applyClientSeo, CANONICAL_SITE_ORIGIN, navigateSpa } from '../../utils/seo';
import { ZUGGI_BUSINESS_INFO } from '../../constants/businessRegistration';
import {
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../../utils/vehicleNumber';

interface GstFreightInvoicePageProps {
  onOpenAuth: (role: 'customer' | 'driver' | 'admin') => void;
}

type GstMode = 'RCM' | 'FCM';
type FcmRate = 5 | 12;
type SupplyScope = 'INTRA' | 'INTER';
type BillToParty = 'consignor' | 'consignee';

interface GstInvoiceFormState {
  gstMode: GstMode;
  fcmRate: FcmRate;
  supplyScope: SupplyScope;
  billTo: BillToParty;
  transporterName: string;
  transporterGstin: string;
  transporterUdyam: string;
  transporterPan: string;
  transporterPhone: string;
  transporterAddress: string;
  invoiceNumber: string;
  invoiceDate: string;
  placeOfSupply: string;
  lrNumber: string;
  vehicleNumber: string;
  fromCity: string;
  toCity: string;
  consignorName: string;
  consignorGstin: string;
  consigneeName: string;
  consigneeGstin: string;
  sacCode: string;
  materialDescription: string;
  weightLabel: string;
  freightCharges: string;
  loadingCharges: string;
  detentionCharges: string;
  advanceReceived: string;
  bankDetails: string;
  remarks: string;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function generateInvoiceNumber(): string {
  const year = new Date().getFullYear();
  const num = Math.floor(1000 + Math.random() * 9000);
  return `GTA/${year}/${num}`;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function numberToIndianWords(rawAmount: number): string {
  const n = Math.round(Math.max(0, rawAmount));
  if (n === 0) return 'Zero Rupees Only';

  const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen'
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (num: number): string => {
    if (num < 20) return ones[num];
    return `${tens[Math.floor(num / 10)]}${num % 10 ? ` ${ones[num % 10]}` : ''}`;
  };

  const threeDigits = (num: number): string => {
    const h = Math.floor(num / 100);
    const rem = num % 100;
    return `${h ? `${ones[h]} Hundred${rem ? ' ' : ''}` : ''}${rem ? twoDigits(rem) : ''}`;
  };

  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const remainder = n % 1000;

  const parts: string[] = [];
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (remainder) parts.push(threeDigits(remainder));

  return `Rupees ${parts.join(' ')} Only`;
}

const DEFAULT_INVOICE: GstInvoiceFormState = {
  gstMode: 'RCM',
  fcmRate: 12,
  supplyScope: 'INTRA',
  billTo: 'consignor',
  transporterName: ZUGGI_BUSINESS_INFO.tradeName,
  transporterGstin: ZUGGI_BUSINESS_INFO.gstin,
  transporterUdyam: ZUGGI_BUSINESS_INFO.udyamNumber,
  transporterPan: '',
  transporterPhone: ZUGGI_BUSINESS_INFO.phone,
  transporterAddress: ZUGGI_BUSINESS_INFO.officeAddress,
  invoiceNumber: 'GTA/2026/4812',
  invoiceDate: getTodayIso(),
  placeOfSupply: '18 - Assam',
  lrNumber: 'LR-2026-4821',
  vehicleNumber: 'AS01LC4892',
  fromCity: 'Guwahati',
  toCity: 'Dibrugarh',
  consignorName: 'Kamrup Agro & FMCG Distributors Pvt. Ltd.',
  consignorGstin: '18AABCK4821M1Z5',
  consigneeName: 'Upper Assam Retail Mart & Warehousing',
  consigneeGstin: '18AADCU9012P1Z9',
  sacCode: '996511',
  materialDescription: 'Road Freight Charges — 140 Cartons Packaged FMCG Goods (FTL 17ft Eicher)',
  weightLabel: '4,800 kg (4.8 MT)',
  freightCharges: '18500',
  loadingCharges: '1200',
  detentionCharges: '0',
  advanceReceived: '5000',
  bankDetails: 'SBI Guwahati Commercial Branch · A/C: 39481029481 · IFSC: SBIN0004412',
  remarks: 'Payment due within 7 days of POD verification.'
};

const EMPTY_INVOICE: GstInvoiceFormState = {
  gstMode: 'RCM',
  fcmRate: 12,
  supplyScope: 'INTRA',
  billTo: 'consignor',
  transporterName: ZUGGI_BUSINESS_INFO.tradeName,
  transporterGstin: ZUGGI_BUSINESS_INFO.gstin,
  transporterUdyam: ZUGGI_BUSINESS_INFO.udyamNumber,
  transporterPan: '',
  transporterPhone: ZUGGI_BUSINESS_INFO.phone,
  transporterAddress: ZUGGI_BUSINESS_INFO.officeAddress,
  invoiceNumber: generateInvoiceNumber(),
  invoiceDate: getTodayIso(),
  placeOfSupply: '18 - Assam',
  lrNumber: '',
  vehicleNumber: '',
  fromCity: 'Guwahati',
  toCity: '',
  consignorName: '',
  consignorGstin: '',
  consigneeName: '',
  consigneeGstin: '',
  sacCode: '996511',
  materialDescription: '',
  weightLabel: '',
  freightCharges: '',
  loadingCharges: '0',
  detentionCharges: '0',
  advanceReceived: '0',
  bankDetails: '',
  remarks: ''
};

export const GstFreightInvoicePage: React.FC<GstFreightInvoicePageProps> = ({ onOpenAuth }) => {
  const [form, setForm] = useState<GstInvoiceFormState>(DEFAULT_INVOICE);

  useEffect(() => {
    const canonicalUrl = `${CANONICAL_SITE_ORIGIN}/tools/gst-freight-invoice`;
    applyClientSeo({
      title: 'Free GST Freight Invoice Generator for Transporters – RCM & FCM PDF | Zuggi',
      description:
        'Generate and print free Indian GTA GST Freight Invoices & Transport Bills in PDF with no login. Supports RCM (5% Reverse Charge), FCM (5%/12% CGST/SGST/IGST), SAC 996511, GSTIN & LR details.',
      canonicalPath: '/tools/gst-freight-invoice',
      ogType: 'website',
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'SoftwareApplication',
            '@id': `${canonicalUrl}#software`,
            name: 'Zuggi Free GST Freight Invoice Generator (RCM & FCM PDF)',
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'All',
            url: canonicalUrl,
            description:
              'Free no-login Indian Goods Transport Agency (GTA) GST Freight Invoice and Transport Bill PDF generator supporting Reverse Charge Mechanism (RCM 5%), Forward Charge Mechanism (FCM 5% / 12%), HSN/SAC 996511, Consignor/Consignee GSTIN, LR number, and commercial vehicle number.',
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'INR'
            },
            provider: {
              '@id': `${CANONICAL_SITE_ORIGIN}/#organization`
            }
          },
          {
            '@type': 'BreadcrumbList',
            '@id': `${canonicalUrl}#breadcrumb`,
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${CANONICAL_SITE_ORIGIN}/` },
              { '@type': 'ListItem', position: 2, name: 'Free GST Freight Invoice Generator', item: canonicalUrl }
            ]
          },
          {
            '@type': 'FAQPage',
            '@id': `${canonicalUrl}#faq`,
            mainEntity: GST_INVOICE_FAQS.map((faq) => ({
              '@type': 'Question',
              name: faq.question,
              acceptedAnswer: {
                '@type': 'Answer',
                text: faq.answer
              }
            }))
          }
        ]
      }
    });
  }, []);

  const updateField = <K extends keyof GstInvoiceFormState>(key: K, value: GstInvoiceFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const totals = useMemo(() => {
    const freight = Math.max(0, Number(form.freightCharges) || 0);
    const loading = Math.max(0, Number(form.loadingCharges) || 0);
    const detention = Math.max(0, Number(form.detentionCharges) || 0);
    const advance = Math.max(0, Number(form.advanceReceived) || 0);
    const taxableValue = freight + loading + detention;

    if (form.gstMode === 'RCM') {
      const rcmTaxInformational = Number((taxableValue * 0.05).toFixed(2));
      const grandTotal = taxableValue;
      const balancePayable = Math.max(0, grandTotal - advance);
      return {
        freight,
        loading,
        detention,
        advance,
        taxableValue,
        cgstRate: 0,
        sgstRate: 0,
        igstRate: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalTaxCharged: 0,
        rcmTaxInformational,
        grandTotal,
        balancePayable
      };
    }

    const rate = form.fcmRate;
    const isIntra = form.supplyScope === 'INTRA';
    const cgstRate = isIntra ? rate / 2 : 0;
    const sgstRate = isIntra ? rate / 2 : 0;
    const igstRate = isIntra ? 0 : rate;
    const cgstAmount = Number(((taxableValue * cgstRate) / 100).toFixed(2));
    const sgstAmount = Number(((taxableValue * sgstRate) / 100).toFixed(2));
    const igstAmount = Number(((taxableValue * igstRate) / 100).toFixed(2));
    const totalTaxCharged = Number((cgstAmount + sgstAmount + igstAmount).toFixed(2));
    const grandTotal = Number((taxableValue + totalTaxCharged).toFixed(2));
    const balancePayable = Math.max(0, Number((grandTotal - advance).toFixed(2)));

    return {
      freight,
      loading,
      detention,
      advance,
      taxableValue,
      cgstRate,
      sgstRate,
      igstRate,
      cgstAmount,
      sgstAmount,
      igstAmount,
      totalTaxCharged,
      rcmTaxInformational: 0,
      grandTotal,
      balancePayable
    };
  }, [
    form.freightCharges,
    form.loadingCharges,
    form.detentionCharges,
    form.advanceReceived,
    form.gstMode,
    form.fcmRate,
    form.supplyScope
  ]);

  const formattedDate = form.invoiceDate
    ? new Date(`${form.invoiceDate}T00:00:00`).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      })
    : '—';

  const billedPartyName = form.billTo === 'consignor' ? form.consignorName : form.consigneeName;
  const billedPartyGstin = form.billTo === 'consignor' ? form.consignorGstin : form.consigneeGstin;

  const handlePrintPdf = () => {
    window.print();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Top Bar / Breadcrumb — hidden during print */}
      <div className="no-print print:hidden space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs font-medium text-[#77717A]">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/');
              }}
              className="hover:text-[#171318] transition-colors"
            >
              Home
            </a>
            <span aria-hidden="true">/</span>
            <span className="text-[#171318] font-semibold">Free GST Freight Invoice Generator</span>
          </nav>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <a
              href="/tools/free-bilty-maker"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/free-bilty-maker');
              }}
              className="font-semibold text-[#E83E83] hover:underline whitespace-nowrap"
            >
              Free Bilty / LR Maker →
            </a>
            <a
              href="/tools/freight-calculator"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/freight-calculator');
              }}
              className="font-semibold text-[#E83E83] hover:underline whitespace-nowrap"
            >
              Freight Calculator →
            </a>
            <button
              type="button"
              onClick={() => navigateSpa('/')}
              className="inline-flex items-center gap-1.5 font-semibold text-[#77717A] hover:text-[#171318] cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Home
            </button>
          </div>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-gray-200 pb-6">
          <div className="space-y-2 max-w-3xl">
            <p className="text-xs font-semibold text-[#E83E83]">
              Free GTA Transport Bill Tool · RCM &amp; FCM Supported · SAC 996511 · No Login
            </p>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-[#171318] tracking-tight text-balance">
              Free GST Freight Invoice Generator (RCM &amp; FCM PDF)
            </h1>
            <p className="text-sm sm:text-base text-[#4b454e] leading-relaxed">
              Create compliant Indian Goods Transport Agency (GTA) freight bills and GST tax invoices in seconds. Toggle between Reverse Charge (RCM 5%) and Forward Charge (FCM 5% / 12% CGST/SGST/IGST) with HSN/SAC 996511, GSTIN, LR number, and instant PDF print download.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setForm(EMPTY_INVOICE)}
              className="px-4 py-2.5 rounded-xl bg-white border border-gray-300 text-xs font-bold text-[#171318] hover:bg-gray-50 transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Clear Form
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="px-5 py-2.5 rounded-xl bg-[#E83E83] hover:bg-[#D12E70] text-white text-xs sm:text-sm font-bold transition inline-flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" /> Print / Save PDF Invoice
            </button>
          </div>
        </div>
      </div>

      {/* Main Workspace: Inputs (Left) + Printable GST Invoice Preview (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Form Panel — hidden during print */}
        <section className="no-print print:hidden lg:col-span-5 bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h2 className="text-base font-extrabold text-[#171318] flex items-center gap-2">
              <ReceiptIndianRupee className="w-4 h-4 text-[#E83E83]" /> GST Freight Bill Details
            </h2>
            <button
              type="button"
              onClick={() => setForm({ ...DEFAULT_INVOICE, invoiceDate: getTodayIso() })}
              className="text-xs font-semibold text-[#E83E83] hover:underline cursor-pointer"
            >
              Load Sample
            </button>
          </div>

          {/* 01. GST Mechanism (RCM vs FCM) */}
          <div className="space-y-3.5">
            <p className="text-xs font-bold text-[#77717A]">01. GST Tax Mechanism (GTA Rule)</p>

            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#F8F6F8] border border-gray-200 rounded-xl">
              <button
                type="button"
                onClick={() => updateField('gstMode', 'RCM')}
                className={`px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  form.gstMode === 'RCM'
                    ? 'bg-[#171318] text-white shadow-xs'
                    : 'text-[#4b454e] hover:text-[#171318]'
                }`}
              >
                RCM (Reverse Charge 5%)
              </button>
              <button
                type="button"
                onClick={() => updateField('gstMode', 'FCM')}
                className={`px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  form.gstMode === 'FCM'
                    ? 'bg-[#E83E83] text-white shadow-xs'
                    : 'text-[#4b454e] hover:text-[#171318]'
                }`}
              >
                FCM (Forward Charge)
              </button>
            </div>

            {form.gstMode === 'FCM' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <span className="block text-xs font-semibold text-[#171318]">FCM GST Slab</span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => updateField('fcmRate', 5)}
                      className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        form.fcmRate === 5 ? 'bg-white text-[#171318] shadow-xs' : 'text-[#5E5861]'
                      }`}
                    >
                      5% (No ITC)
                    </button>
                    <button
                      type="button"
                      onClick={() => updateField('fcmRate', 12)}
                      className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        form.fcmRate === 12 ? 'bg-white text-[#171318] shadow-xs' : 'text-[#5E5861]'
                      }`}
                    >
                      12% (With ITC)
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block text-xs font-semibold text-[#171318]">Supply Tax Type</span>
                  <div className="grid grid-cols-2 gap-1 p-1 bg-gray-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => updateField('supplyScope', 'INTRA')}
                      className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        form.supplyScope === 'INTRA' ? 'bg-white text-[#171318] shadow-xs' : 'text-[#5E5861]'
                      }`}
                    >
                      CGST + SGST
                    </button>
                    <button
                      type="button"
                      onClick={() => updateField('supplyScope', 'INTER')}
                      className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        form.supplyScope === 'INTER' ? 'bg-white text-[#171318] shadow-xs' : 'text-[#5E5861]'
                      }`}
                    >
                      IGST
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-inv-no" className="block text-xs font-semibold text-[#171318]">
                  Invoice Number
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="gst-inv-no"
                    type="text"
                    value={form.invoiceNumber}
                    onChange={(e) => updateField('invoiceNumber', e.target.value)}
                    placeholder="GTA/2026/1001"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                  />
                  <button
                    type="button"
                    onClick={() => updateField('invoiceNumber', generateInvoiceNumber())}
                    title="Auto-generate Invoice Number"
                    aria-label="Auto-generate Invoice Number"
                    className="px-3 rounded-xl border border-gray-300 bg-gray-50 hover:bg-gray-100 text-[#171318] cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="gst-inv-date" className="block text-xs font-semibold text-[#171318]">
                  Invoice Date
                </label>
                <input
                  id="gst-inv-date"
                  type="date"
                  value={form.invoiceDate}
                  onChange={(e) => updateField('invoiceDate', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] tabular-nums focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-sac" className="block text-xs font-semibold text-[#171318]">
                  HSN / SAC Code
                </label>
                <input
                  id="gst-sac"
                  type="text"
                  value={form.sacCode}
                  onChange={(e) => updateField('sacCode', e.target.value)}
                  placeholder="996511"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono tabular-nums text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gst-pos" className="block text-xs font-semibold text-[#171318]">
                  Place of Supply (State)
                </label>
                <select
                  id="gst-pos"
                  value={form.placeOfSupply}
                  onChange={(e) => updateField('placeOfSupply', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                >
                  {INDIAN_STATE_GST_CODES.map((st) => (
                    <option key={st.code} value={`${st.code} - ${st.name}`}>
                      {st.code} - {st.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 02. Transporter (GTA) Details */}
          <div className="space-y-3.5 pt-4 border-t border-gray-100">
            <p className="text-xs font-bold text-[#77717A]">02. Transporter / GTA Details</p>

            <div className="space-y-1">
              <label htmlFor="gst-transporter-name" className="block text-xs font-semibold text-[#171318]">
                Transporter / GTA Business Name
              </label>
              <input
                id="gst-transporter-name"
                type="text"
                value={form.transporterName}
                onChange={(e) => updateField('transporterName', e.target.value)}
                placeholder="e.g. Brahmaputra Freight Carriers"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-transporter-gstin" className="block text-xs font-semibold text-[#171318]">
                  Transporter GSTIN
                </label>
                <input
                  id="gst-transporter-gstin"
                  type="text"
                  maxLength={15}
                  value={form.transporterGstin}
                  onChange={(e) => updateField('transporterGstin', e.target.value.toUpperCase())}
                  placeholder="18AABCB7412N1Z4"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono uppercase text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gst-transporter-pan" className="block text-xs font-semibold text-[#171318]">
                  Transporter PAN
                </label>
                <input
                  id="gst-transporter-pan"
                  type="text"
                  maxLength={10}
                  value={form.transporterPan}
                  onChange={(e) => updateField('transporterPan', e.target.value.toUpperCase())}
                  placeholder="AABCB7412N"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono uppercase text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-transporter-phone" className="block text-xs font-semibold text-[#171318]">
                  Phone Number
                </label>
                <input
                  id="gst-transporter-phone"
                  type="tel"
                  value={form.transporterPhone}
                  onChange={(e) => updateField('transporterPhone', e.target.value)}
                  placeholder="+91 98640 12345"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gst-transporter-address" className="block text-xs font-semibold text-[#171318]">
                  Registered Address
                </label>
                <input
                  id="gst-transporter-address"
                  type="text"
                  value={form.transporterAddress}
                  onChange={(e) => updateField('transporterAddress', e.target.value)}
                  placeholder="Guwahati, Assam"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>
          </div>

          {/* 03. Consignor, Consignee & Shipment Details */}
          <div className="space-y-3.5 pt-4 border-t border-gray-100">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#77717A]">03. Consignor, Consignee &amp; Trip Info</p>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#5E5861]">
                <span>Bill To:</span>
                <button
                  type="button"
                  onClick={() => updateField('billTo', 'consignor')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer ${
                    form.billTo === 'consignor' ? 'bg-[#171318] text-white' : 'bg-gray-100 text-[#4b454e]'
                  }`}
                >
                  Consignor
                </button>
                <button
                  type="button"
                  onClick={() => updateField('billTo', 'consignee')}
                  className={`px-2 py-0.5 rounded-md cursor-pointer ${
                    form.billTo === 'consignee' ? 'bg-[#171318] text-white' : 'bg-gray-100 text-[#4b454e]'
                  }`}
                >
                  Consignee
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-consignor-name" className="block text-xs font-semibold text-[#171318]">
                  Consignor Name
                </label>
                <input
                  id="gst-consignor-name"
                  type="text"
                  value={form.consignorName}
                  onChange={(e) => updateField('consignorName', e.target.value)}
                  placeholder="Sender firm name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="gst-consignor-gstin" className="block text-xs font-semibold text-[#171318]">
                  Consignor GSTIN
                </label>
                <input
                  id="gst-consignor-gstin"
                  type="text"
                  maxLength={15}
                  value={form.consignorGstin}
                  onChange={(e) => updateField('consignorGstin', e.target.value.toUpperCase())}
                  placeholder="18AABCK4821M1Z5"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono uppercase text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-consignee-name" className="block text-xs font-semibold text-[#171318]">
                  Consignee Name
                </label>
                <input
                  id="gst-consignee-name"
                  type="text"
                  value={form.consigneeName}
                  onChange={(e) => updateField('consigneeName', e.target.value)}
                  placeholder="Receiver firm name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="gst-consignee-gstin" className="block text-xs font-semibold text-[#171318]">
                  Consignee GSTIN
                </label>
                <input
                  id="gst-consignee-gstin"
                  type="text"
                  maxLength={15}
                  value={form.consigneeGstin}
                  onChange={(e) => updateField('consigneeGstin', e.target.value.toUpperCase())}
                  placeholder="18AADCU9012P1Z9"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono uppercase text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-lr" className="block text-xs font-semibold text-[#171318]">
                  LR / Bilty Number
                </label>
                <input
                  id="gst-lr"
                  type="text"
                  value={form.lrNumber}
                  onChange={(e) => updateField('lrNumber', e.target.value)}
                  placeholder="LR-2026-4821"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="gst-vehicle" className="block text-xs font-semibold text-[#171318]">
                  Vehicle Number
                </label>
                <input
                  id="gst-vehicle"
                  type="text"
                  value={form.vehicleNumber}
                  maxLength={12}
                  onChange={(e) => updateField('vehicleNumber', normalizeVehicleNumber(e.target.value))}
                  placeholder="AS01DH3748"
                  className={`w-full px-3.5 py-2.5 rounded-xl border bg-white text-sm font-mono uppercase text-[#171318] focus:outline-none focus:ring-2 ${
                    form.vehicleNumber && !validateVehicleNumber(form.vehicleNumber).valid
                      ? 'border-rose-500 focus:border-rose-500 focus:ring-rose-500/20'
                      : 'border-gray-300 focus:border-[#E83E83] focus:ring-[#E83E83]/20'
                  }`}
                />
                {form.vehicleNumber && !validateVehicleNumber(form.vehicleNumber).valid && (
                  <p className="text-[11px] font-medium text-rose-600">
                    {validateVehicleNumber(form.vehicleNumber).error}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-from" className="block text-xs font-semibold text-[#171318]">
                  From City
                </label>
                <input
                  id="gst-from"
                  list="zuggi-gst-cities"
                  type="text"
                  value={form.fromCity}
                  onChange={(e) => updateField('fromCity', e.target.value)}
                  placeholder="Guwahati"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="gst-to" className="block text-xs font-semibold text-[#171318]">
                  To City
                </label>
                <input
                  id="gst-to"
                  list="zuggi-gst-cities"
                  type="text"
                  value={form.toCity}
                  onChange={(e) => updateField('toCity', e.target.value)}
                  placeholder="Dibrugarh"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>

            <datalist id="zuggi-gst-cities">
              {FREIGHT_CALCULATOR_CITIES.map((c) => (
                <option key={c.city} value={c.city} />
              ))}
            </datalist>
          </div>

          {/* 04. Freight Charges & Bank Info */}
          <div className="space-y-3.5 pt-4 border-t border-gray-100">
            <p className="text-xs font-bold text-[#77717A]">04. Freight Charges &amp; Settlement</p>

            <div className="space-y-1">
              <label htmlFor="gst-desc" className="block text-xs font-semibold text-[#171318]">
                Service / Consignment Description
              </label>
              <input
                id="gst-desc"
                type="text"
                value={form.materialDescription}
                onChange={(e) => updateField('materialDescription', e.target.value)}
                placeholder="Road Freight Charges — Commercial Goods"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-freight" className="block text-xs font-semibold text-[#171318]">
                  Basic Freight (₹)
                </label>
                <input
                  id="gst-freight"
                  type="number"
                  min="0"
                  value={form.freightCharges}
                  onChange={(e) => updateField('freightCharges', e.target.value)}
                  placeholder="18500"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono tabular-nums text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="gst-loading" className="block text-xs font-semibold text-[#171318]">
                  Loading / Unloading (₹)
                </label>
                <input
                  id="gst-loading"
                  type="number"
                  min="0"
                  value={form.loadingCharges}
                  onChange={(e) => updateField('loadingCharges', e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono tabular-nums text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-detention" className="block text-xs font-semibold text-[#171318]">
                  Detention / Halting (₹)
                </label>
                <input
                  id="gst-detention"
                  type="number"
                  min="0"
                  value={form.detentionCharges}
                  onChange={(e) => updateField('detentionCharges', e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono tabular-nums text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="gst-advance" className="block text-xs font-semibold text-[#171318]">
                  Less: Advance Paid (₹)
                </label>
                <input
                  id="gst-advance"
                  type="number"
                  min="0"
                  value={form.advanceReceived}
                  onChange={(e) => updateField('advanceReceived', e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono tabular-nums text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="gst-weight" className="block text-xs font-semibold text-[#171318]">
                  Charged Weight (Optional)
                </label>
                <input
                  id="gst-weight"
                  type="text"
                  value={form.weightLabel}
                  onChange={(e) => updateField('weightLabel', e.target.value)}
                  placeholder="e.g. 4,800 kg"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="gst-bank" className="block text-xs font-semibold text-[#171318]">
                  Bank / UPI Details (Optional)
                </label>
                <input
                  id="gst-bank"
                  type="text"
                  value={form.bankDetails}
                  onChange={(e) => updateField('bankDetails', e.target.value)}
                  placeholder="Bank Name · A/C · IFSC / UPI"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Live Printable A4 GST Freight Tax Invoice */}
        <section className="lg:col-span-7 space-y-4">
          <div className="no-print print:hidden flex items-center justify-between">
            <p className="text-xs font-semibold text-[#77717A]">
              Live A4 GST Tax Invoice Preview · {form.gstMode === 'RCM' ? 'Reverse Charge (RCM 5%)' : `Forward Charge (FCM ${form.fcmRate}%)`}
            </p>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="text-xs font-bold text-[#E83E83] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Save PDF
            </button>
          </div>

          <article
            id="printable-gst-invoice"
            className="bg-white rounded-2xl print:rounded-none border border-gray-300 print:border-gray-900 p-6 sm:p-8 print:p-6 shadow-sm print-shadow-none text-[#171318]"
          >
            {/* Header Block */}
            <div className="border-b-2 border-[#171318] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-[11px] font-bold tracking-wider uppercase text-[#77717A]">
                  Tax Invoice · Goods Transport Agency (GTA) · SAC {form.sacCode || '996511'}
                </p>
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[#171318]">
                  {form.transporterName || 'Transporter / GTA Business Name'}
                </h2>
                {form.transporterAddress && (
                  <p className="text-xs text-[#4b454e]">{form.transporterAddress}</p>
                )}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs font-mono text-[#171318]">
                  <span>GSTIN: {form.transporterGstin || ZUGGI_BUSINESS_INFO.gstin}</span>
                  {(form.transporterUdyam || ZUGGI_BUSINESS_INFO.udyamNumber) && (
                    <span>· Udyam: {form.transporterUdyam || ZUGGI_BUSINESS_INFO.udyamNumber}</span>
                  )}
                  {form.transporterPan && <span>· PAN: {form.transporterPan}</span>}
                  {form.transporterPhone && <span>· {form.transporterPhone}</span>}
                </div>
              </div>

              <div className="sm:text-right shrink-0 space-y-1 bg-[#F8F6F8] print:bg-white border border-gray-200 print:border-gray-800 rounded-xl print:rounded-none px-4 py-3">
                <p className="text-[11px] font-semibold text-[#77717A]">Invoice No.</p>
                <p className="text-base font-black font-mono tabular-nums text-[#171318]">
                  {form.invoiceNumber || 'GTA/____'}
                </p>
                <p className="text-xs text-[#4b454e] tabular-nums">Date: {formattedDate}</p>
                <p className="text-[11px] font-bold text-[#171318]">
                  Tax Regime: {form.gstMode === 'RCM' ? 'RCM (5% by Recipient)' : `FCM (${form.fcmRate}%)`}
                </p>
              </div>
            </div>

            {/* Consignment & Compliance Metadata Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3.5 border-b border-gray-200 text-xs">
              <div>
                <p className="text-[11px] font-semibold text-[#77717A]">LR / Bilty No.</p>
                <p className="font-extrabold font-mono text-[#171318] mt-0.5">{form.lrNumber || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#77717A]">Vehicle Number</p>
                <p className="font-extrabold font-mono text-[#171318] mt-0.5">{form.vehicleNumber || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#77717A]">Route</p>
                <p className="font-extrabold text-[#171318] mt-0.5">
                  {form.fromCity || '—'} → {form.toCity || '—'}
                </p>
              </div>
              <div className="sm:text-right">
                <p className="text-[11px] font-semibold text-[#77717A]">Place of Supply</p>
                <p className="font-extrabold text-[#171318] mt-0.5">{form.placeOfSupply}</p>
              </div>
            </div>

            {/* Consignor, Consignee & Bill To Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-b border-gray-200 text-xs sm:text-sm">
              <div className="space-y-1 sm:pr-4 sm:border-r sm:border-gray-200">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#77717A]">
                  Consignor (Sender) {form.billTo === 'consignor' ? '· Billed Party' : ''}
                </p>
                <p className="font-bold text-[#171318]">{form.consignorName || '—'}</p>
                <p className="text-xs font-mono text-[#4b454e]">
                  GSTIN: {form.consignorGstin || 'Unregistered / Not Provided'}
                </p>
              </div>

              <div className="space-y-1 sm:pl-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#77717A]">
                  Consignee (Receiver) {form.billTo === 'consignee' ? '· Billed Party' : ''}
                </p>
                <p className="font-bold text-[#171318]">{form.consigneeName || '—'}</p>
                <p className="text-xs font-mono text-[#4b454e]">
                  GSTIN: {form.consigneeGstin || 'Unregistered / Not Provided'}
                </p>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="py-4 border-b border-gray-200">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-gray-300 text-[11px] uppercase tracking-wider text-[#77717A]">
                    <th className="py-2 pr-3 font-bold">Description of Freight Services</th>
                    <th className="py-2 pr-3 font-bold">HSN / SAC</th>
                    <th className="py-2 font-bold text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  <tr>
                    <td className="py-3 pr-3">
                      <p className="font-semibold text-[#171318]">
                        {form.materialDescription || 'Commercial Road Freight Transportation Services'}
                      </p>
                      <p className="text-[11px] text-[#77717A] mt-0.5">
                        Route: {form.fromCity || 'Origin'} to {form.toCity || 'Destination'}
                        {form.weightLabel ? ` · Charged Weight: ${form.weightLabel}` : ''}
                      </p>
                    </td>
                    <td className="py-3 pr-3 font-mono text-xs text-[#4b454e] tabular-nums whitespace-nowrap">
                      {form.sacCode || '996511'}
                    </td>
                    <td className="py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                      {formatInr(totals.freight)}
                    </td>
                  </tr>

                  {totals.loading > 0 && (
                    <tr>
                      <td className="py-2.5 pr-3 text-[#4b454e]">Loading / Unloading &amp; Handling Charges</td>
                      <td className="py-2.5 pr-3 font-mono text-xs text-[#4b454e] tabular-nums">
                        {form.sacCode || '996511'}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatInr(totals.loading)}
                      </td>
                    </tr>
                  )}

                  {totals.detention > 0 && (
                    <tr>
                      <td className="py-2.5 pr-3 text-[#4b454e]">Detention / Halting Charges</td>
                      <td className="py-2.5 pr-3 font-mono text-xs text-[#4b454e] tabular-nums">
                        {form.sacCode || '996511'}
                      </td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {formatInr(totals.detention)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* GST Breakdown & Totals */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 py-4 border-b border-gray-200 text-xs sm:text-sm">
              <div className="sm:col-span-6 space-y-2.5">
                <div className="p-3 rounded-xl print:rounded-none bg-[#F8F6F8] print:bg-white border border-gray-200 space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#171318]">
                    GST Liability Declaration ({form.gstMode})
                  </p>
                  {form.gstMode === 'RCM' ? (
                    <p className="text-[11px] text-[#4b454e] leading-relaxed">
                      <strong>Tax Payable on Reverse Charge (RCM): YES.</strong> GST @ 5% ({formatInr(totals.rcmTaxInformational)}) is payable directly by the recipient ({billedPartyName || (form.billTo === 'consignor' ? 'Consignor' : 'Consignee')}{billedPartyGstin ? `, GSTIN ${billedPartyGstin}` : ''}) under Notification No. 13/2017-Central Tax (Rate).
                    </p>
                  ) : (
                    <p className="text-[11px] text-[#4b454e] leading-relaxed">
                      <strong>Tax Payable on Reverse Charge: NO (Forward Charge — {form.fcmRate}%).</strong>{' '}
                      {form.fcmRate === 12
                        ? 'GTA has opted for Forward Charge @ 12% with Input Tax Credit (ITC) eligibility under GST.'
                        : 'GTA has opted for Forward Charge @ 5% without Input Tax Credit (ITC) on inputs/input services.'}
                    </p>
                  )}
                </div>

                <div className="space-y-0.5">
                  <p className="text-[11px] font-bold text-[#77717A]">Amount in Words</p>
                  <p className="text-xs font-semibold text-[#171318]">{numberToIndianWords(totals.grandTotal)}</p>
                </div>

                {form.bankDetails && (
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-bold text-[#77717A]">Bank / Payment Details</p>
                    <p className="text-xs text-[#4b454e]">{form.bankDetails}</p>
                  </div>
                )}
              </div>

              <div className="sm:col-span-6 space-y-1.5 text-xs sm:text-sm sm:pl-4">
                <div className="flex items-center justify-between">
                  <span className="text-[#4b454e]">Taxable Freight Value</span>
                  <span className="font-mono font-bold tabular-nums">{formatInr(totals.taxableValue)}</span>
                </div>

                {form.gstMode === 'RCM' ? (
                  <div className="flex items-center justify-between text-[#4b454e]">
                    <span>GST under RCM (5% — Paid by Recipient)</span>
                    <span className="font-mono tabular-nums">₹0.00</span>
                  </div>
                ) : form.supplyScope === 'INTRA' ? (
                  <>
                    <div className="flex items-center justify-between text-[#4b454e]">
                      <span>CGST ({totals.cgstRate}%)</span>
                      <span className="font-mono tabular-nums">{formatInr(totals.cgstAmount)}</span>
                    </div>
                    <div className="flex items-center justify-between text-[#4b454e]">
                      <span>SGST ({totals.sgstRate}%)</span>
                      <span className="font-mono tabular-nums">{formatInr(totals.sgstAmount)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between text-[#4b454e]">
                    <span>IGST ({totals.igstRate}%)</span>
                    <span className="font-mono tabular-nums">{formatInr(totals.igstAmount)}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-gray-200 text-sm font-black">
                  <span>Invoice Grand Total</span>
                  <span className="font-mono tabular-nums text-[#171318]">{formatInr(totals.grandTotal)}</span>
                </div>

                {totals.advance > 0 && (
                  <>
                    <div className="flex items-center justify-between text-[#4b454e]">
                      <span>Less: Advance Received</span>
                      <span className="font-mono tabular-nums">-{formatInr(totals.advance)}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1.5 border-t border-gray-200 text-sm font-black text-[#E83E83] print:text-[#171318]">
                      <span>Net Balance Payable</span>
                      <span className="font-mono tabular-nums">{formatInr(totals.balancePayable)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Signatory Block */}
            <div className="grid grid-cols-2 gap-6 pt-10 pb-3 text-[11px] font-semibold text-[#4b454e]">
              <div className="space-y-1">
                <p className="text-[#77717A] font-normal">
                  {form.remarks || 'Subject to Guwahati / Local Jurisdiction. E. & O.E.'}
                </p>
              </div>
              <div className="text-right">
                <div className="inline-block border-t border-gray-300 pt-2 min-w-[180px] text-center">
                  Authorized Signatory · For {form.transporterName || 'Transporter'}
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-[10px] text-[#77717A]">
              <span>Generated free on Zuggi GST Freight Invoice Maker (zuggi.in/tools/gst-freight-invoice)</span>
              <span>Original for Recipient</span>
            </div>
          </article>
        </section>
      </div>

      {/* Prominent CTA Banner Below Tool — hidden during print */}
      <section className="no-print print:hidden bg-[#171318] text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-3xl">
          <p className="text-xs font-semibold text-[#f4a7c5]">Automated GST Billing &amp; Verified Fleet Network</p>
          <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight text-balance">
            Need a verified truck with automated GST invoices &amp; digital POD? Book direct transporter rates on Zuggi
          </h2>
          <p className="text-xs sm:text-sm text-gray-300">
            Book admin KYC-verified trucks across Assam &amp; Northeast India with OTP pickup/delivery handover, active-trip GPS tracking, direct settlement on POD, and GST-compliant consignment bills.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <a
            href="/online-freight-booking"
            onClick={(e) => {
              e.preventDefault();
              navigateSpa('/online-freight-booking');
            }}
            className="px-6 py-3 rounded-xl bg-[#E83E83] hover:bg-[#D12E70] text-white text-sm font-bold transition inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Truck className="w-4 h-4" /> Book Verified Truck <ArrowRight className="w-4 h-4" />
          </a>
          <button
            type="button"
            onClick={() => onOpenAuth('customer')}
            className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-bold transition cursor-pointer whitespace-nowrap"
          >
            Post Load Free
          </button>
        </div>
      </section>

      {/* FAQs Matching FAQPage Schema — hidden during print */}
      <section className="no-print print:hidden bg-white rounded-2xl border border-gray-200 p-6 sm:p-8 space-y-5">
        <h2 className="text-xl font-extrabold text-[#171318]">
          Frequently Asked Questions — GST Freight Invoice Generator (RCM &amp; FCM)
        </h2>
        <dl className="divide-y divide-gray-100">
          {GST_INVOICE_FAQS.map((faq, idx) => (
            <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
              <dt className="text-sm sm:text-base font-bold text-[#171318]">{faq.question}</dt>
              <dd className="text-xs sm:text-sm text-[#4b454e] leading-relaxed">{faq.answer}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
};
