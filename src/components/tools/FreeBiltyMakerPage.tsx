import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  FileText,
  Printer,
  RefreshCw,
  RotateCcw,
  Truck
} from 'lucide-react';
import {
  BILTY_MAKER_FAQS,
  FREIGHT_CALCULATOR_CITIES
} from '../../data/seoCatalog';
import { applyClientSeo, CANONICAL_SITE_ORIGIN, navigateSpa } from '../../utils/seo';
import { ZUGGI_BUSINESS_INFO } from '../../constants/businessRegistration';
import {
  normalizeVehicleNumber,
  validateVehicleNumber
} from '../../utils/vehicleNumber';

interface FreeBiltyMakerPageProps {
  onOpenAuth: (role: 'customer' | 'driver' | 'admin') => void;
}

interface BiltyFormState {
  transporterName: string;
  transporterGstin: string;
  transporterUdyam: string;
  transporterPhone: string;
  transporterAddress: string;
  lrNumber: string;
  dispatchDate: string;
  vehicleNumber: string;
  fromCity: string;
  toCity: string;
  consignorName: string;
  consignorGstin: string;
  consigneeName: string;
  consigneeGstin: string;
  materialDescription: string;
  packages: string;
  weightValue: string;
  weightUnit: 'kg' | 'MT';
  freightAmount: string;
  advanceAmount: string;
  paymentBasis: 'To Pay' | 'Paid' | 'To Be Billed';
  ewayBillNumber: string;
  remarks: string;
}

function getTodayIso(): string {
  const now = new Date();
  return now.toISOString().slice(0, 10);
}

function generateLrNumber(): string {
  const year = new Date().getFullYear();
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `LR-${year}-${suffix}`;
}

const DEFAULT_BILTY: BiltyFormState = {
  transporterName: ZUGGI_BUSINESS_INFO.tradeName,
  transporterGstin: ZUGGI_BUSINESS_INFO.gstin,
  transporterUdyam: ZUGGI_BUSINESS_INFO.udyamNumber,
  transporterPhone: ZUGGI_BUSINESS_INFO.phone,
  transporterAddress: ZUGGI_BUSINESS_INFO.officeAddress,
  lrNumber: 'LR-2026-4821',
  dispatchDate: getTodayIso(),
  vehicleNumber: 'AS01LC4892',
  fromCity: 'Guwahati',
  toCity: 'Dibrugarh',
  consignorName: 'Kamrup Agro & FMCG Distributors Pvt. Ltd.',
  consignorGstin: '18AABCK4821M1Z5',
  consigneeName: 'Upper Assam Retail Mart & Warehousing',
  consigneeGstin: '18AADCU9012P1Z9',
  materialDescription: '140 Corrugated Cartons Packaged Groceries & Edible Oil (Sealed)',
  packages: '140 Boxes',
  weightValue: '4200',
  weightUnit: 'kg',
  freightAmount: '18500',
  advanceAmount: '5000',
  paymentBasis: 'To Pay',
  ewayBillNumber: '',
  remarks: 'Handle with care. Keep covered with waterproof tarpaulin.'
};

const EMPTY_BILTY: BiltyFormState = {
  transporterName: ZUGGI_BUSINESS_INFO.tradeName,
  transporterGstin: ZUGGI_BUSINESS_INFO.gstin,
  transporterUdyam: ZUGGI_BUSINESS_INFO.udyamNumber,
  transporterPhone: ZUGGI_BUSINESS_INFO.phone,
  transporterAddress: ZUGGI_BUSINESS_INFO.officeAddress,
  lrNumber: generateLrNumber(),
  dispatchDate: getTodayIso(),
  vehicleNumber: '',
  fromCity: 'Guwahati',
  toCity: '',
  consignorName: '',
  consignorGstin: '',
  consigneeName: '',
  consigneeGstin: '',
  materialDescription: '',
  packages: '',
  weightValue: '',
  weightUnit: 'kg',
  freightAmount: '',
  advanceAmount: '',
  paymentBasis: 'To Pay',
  ewayBillNumber: '',
  remarks: ''
};

export const FreeBiltyMakerPage: React.FC<FreeBiltyMakerPageProps> = ({ onOpenAuth }) => {
  const [form, setForm] = useState<BiltyFormState>(DEFAULT_BILTY);

  useEffect(() => {
    const canonicalUrl = `${CANONICAL_SITE_ORIGIN}/tools/free-bilty-maker`;
    applyClientSeo({
      title: 'Free Online Bilty / LR Maker PDF – Instant Lorry Receipt Generator | Zuggi',
      description:
        'Create, preview, and download clean PDF Bilty / Lorry Receipts (LR) online for free with no login. Built for Indian transporters, truck owners & shippers with GSTIN fields.',
      canonicalPath: '/tools/free-bilty-maker',
      ogType: 'website',
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'SoftwareApplication',
            '@id': `${canonicalUrl}#software`,
            name: 'Zuggi Free Online Bilty / Lorry Receipt (LR) Generator',
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'All',
            url: canonicalUrl,
            description:
              'Free no-login online Lorry Receipt (LR) and Bilty PDF generator for Indian commercial shippers, fleet owners, and transporters with GSTIN, vehicle, weight, and freight calculation fields.',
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
              { '@type': 'ListItem', position: 2, name: 'Free Bilty / LR Maker', item: canonicalUrl }
            ]
          },
          {
            '@type': 'FAQPage',
            '@id': `${canonicalUrl}#faq`,
            mainEntity: BILTY_MAKER_FAQS.map((faq) => ({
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

  const updateField = <K extends keyof BiltyFormState>(key: K, value: BiltyFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const freightNum = Math.max(0, Number(form.freightAmount) || 0);
  const advanceNum = Math.max(0, Number(form.advanceAmount) || 0);
  const balanceNum = Math.max(0, freightNum - advanceNum);

  const formattedDate = form.dispatchDate
    ? new Date(`${form.dispatchDate}T00:00:00`).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      })
    : '—';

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
            <span className="text-[#171318] font-semibold">Free Online Bilty / LR Maker</span>
          </nav>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <a
              href="/tools/gst-freight-invoice"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/gst-freight-invoice');
              }}
              className="font-semibold text-[#E83E83] hover:underline whitespace-nowrap"
            >
              GST Freight Invoice →
            </a>
            <a
              href="/tools/freight-calculator"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/freight-calculator');
              }}
              className="font-semibold text-[#E83E83] hover:underline whitespace-nowrap"
            >
              Truck Freight Calculator →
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
            <p className="text-xs font-semibold text-[#E83E83]">Free Logistics Tool · No Login Required · Instant PDF</p>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-[#171318] tracking-tight text-balance">
              Free Online Bilty / LR Maker (Lorry Receipt PDF)
            </h1>
            <p className="text-sm sm:text-base text-[#4b454e] leading-relaxed">
              Generate clean, GST-ready Lorry Receipts (Consignment Notes) in seconds. Fill in your transporter, consignor, consignee, vehicle, and freight details below to preview and print or save directly as a crisp PDF Bilty.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setForm(EMPTY_BILTY)}
              className="px-4 py-2.5 rounded-xl bg-white border border-gray-300 text-xs font-bold text-[#171318] hover:bg-gray-50 transition inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Clear Form
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="px-5 py-2.5 rounded-xl bg-[#E83E83] hover:bg-[#D12E70] text-white text-xs sm:text-sm font-bold transition inline-flex items-center gap-2 shadow-sm cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-4 h-4" /> Print / Save PDF Bilty
            </button>
          </div>
        </div>
      </div>

      {/* Main Workspace: Form (Left) + Live Printable LR Preview (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Form Panel — hidden during print */}
        <section className="no-print print:hidden lg:col-span-5 bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 space-y-6">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h2 className="text-base font-extrabold text-[#171318] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#E83E83]" /> Consignment Details
            </h2>
            <button
              type="button"
              onClick={() => setForm({ ...DEFAULT_BILTY, dispatchDate: getTodayIso() })}
              className="text-xs font-semibold text-[#E83E83] hover:underline cursor-pointer"
            >
              Load Sample
            </button>
          </div>

          {/* 1. Transporter & LR Header */}
          <div className="space-y-3.5">
            <p className="text-xs font-bold text-[#77717A]">01. Transporter &amp; LR Details</p>

            <div className="space-y-1">
              <label htmlFor="bilty-transporter" className="block text-xs font-semibold text-[#171318]">
                Transporter / Fleet Name
              </label>
              <input
                id="bilty-transporter"
                type="text"
                value={form.transporterName}
                onChange={(e) => updateField('transporterName', e.target.value)}
                placeholder="e.g. Brahmaputra Commercial Roadlines"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="bilty-phone" className="block text-xs font-semibold text-[#171318]">
                  Transporter Phone
                </label>
                <input
                  id="bilty-phone"
                  type="tel"
                  value={form.transporterPhone}
                  onChange={(e) => updateField('transporterPhone', e.target.value)}
                  placeholder="+91 98640 00000"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] font-mono focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="bilty-date" className="block text-xs font-semibold text-[#171318]">
                  LR / Dispatch Date
                </label>
                <input
                  id="bilty-date"
                  type="date"
                  value={form.dispatchDate}
                  onChange={(e) => updateField('dispatchDate', e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] tabular-nums focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="bilty-address" className="block text-xs font-semibold text-[#171318]">
                Transporter Office Address (Optional)
              </label>
              <input
                id="bilty-address"
                type="text"
                value={form.transporterAddress}
                onChange={(e) => updateField('transporterAddress', e.target.value)}
                placeholder="Transport Nagar, City, State"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="bilty-lr" className="block text-xs font-semibold text-[#171318]">
                  LR / Bilty Number
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="bilty-lr"
                    type="text"
                    value={form.lrNumber}
                    onChange={(e) => updateField('lrNumber', e.target.value)}
                    placeholder="LR-2026-1001"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                  />
                  <button
                    type="button"
                    onClick={() => updateField('lrNumber', generateLrNumber())}
                    title="Auto-generate LR Number"
                    aria-label="Auto-generate LR Number"
                    className="px-3 rounded-xl border border-gray-300 bg-gray-50 hover:bg-gray-100 text-[#171318] cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="bilty-vehicle" className="block text-xs font-semibold text-[#171318]">
                  Vehicle Number
                </label>
                <input
                  id="bilty-vehicle"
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
                <label htmlFor="bilty-from" className="block text-xs font-semibold text-[#171318]">
                  From City (Origin)
                </label>
                <input
                  id="bilty-from"
                  list="zuggi-ne-cities"
                  type="text"
                  value={form.fromCity}
                  onChange={(e) => updateField('fromCity', e.target.value)}
                  placeholder="Guwahati"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="bilty-to" className="block text-xs font-semibold text-[#171318]">
                  To City (Destination)
                </label>
                <input
                  id="bilty-to"
                  list="zuggi-ne-cities"
                  type="text"
                  value={form.toCity}
                  onChange={(e) => updateField('toCity', e.target.value)}
                  placeholder="Dibrugarh"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>

            <datalist id="zuggi-ne-cities">
              {FREIGHT_CALCULATOR_CITIES.map((c) => (
                <option key={c.city} value={c.city} />
              ))}
            </datalist>
          </div>

          {/* 2. Consignor & Consignee */}
          <div className="space-y-3.5 pt-4 border-t border-gray-100">
            <p className="text-xs font-bold text-[#77717A]">02. Consignor &amp; Consignee (GSTIN)</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="bilty-consignor-name" className="block text-xs font-semibold text-[#171318]">
                  Consignor Name (Sender)
                </label>
                <input
                  id="bilty-consignor-name"
                  type="text"
                  value={form.consignorName}
                  onChange={(e) => updateField('consignorName', e.target.value)}
                  placeholder="Sender firm name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="bilty-consignor-gst" className="block text-xs font-semibold text-[#171318]">
                  Consignor GSTIN
                </label>
                <input
                  id="bilty-consignor-gst"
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
                <label htmlFor="bilty-consignee-name" className="block text-xs font-semibold text-[#171318]">
                  Consignee Name (Receiver)
                </label>
                <input
                  id="bilty-consignee-name"
                  type="text"
                  value={form.consigneeName}
                  onChange={(e) => updateField('consigneeName', e.target.value)}
                  placeholder="Receiver firm name"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="bilty-consignee-gst" className="block text-xs font-semibold text-[#171318]">
                  Consignee GSTIN
                </label>
                <input
                  id="bilty-consignee-gst"
                  type="text"
                  maxLength={15}
                  value={form.consigneeGstin}
                  onChange={(e) => updateField('consigneeGstin', e.target.value.toUpperCase())}
                  placeholder="18AADCU9012P1Z9"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono uppercase text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>
          </div>

          {/* 3. Material, Weight & Freight */}
          <div className="space-y-3.5 pt-4 border-t border-gray-100">
            <p className="text-xs font-bold text-[#77717A]">03. Cargo &amp; Freight Charges</p>

            <div className="space-y-1">
              <label htmlFor="bilty-material" className="block text-xs font-semibold text-[#171318]">
                Material Description
              </label>
              <textarea
                id="bilty-material"
                rows={2}
                value={form.materialDescription}
                onChange={(e) => updateField('materialDescription', e.target.value)}
                placeholder="Describe goods, cartons, or industrial material..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20 resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="bilty-packages" className="block text-xs font-semibold text-[#171318]">
                  Packages / Quantity
                </label>
                <input
                  id="bilty-packages"
                  type="text"
                  value={form.packages}
                  onChange={(e) => updateField('packages', e.target.value)}
                  placeholder="e.g. 120 Bags"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="bilty-weight" className="block text-xs font-semibold text-[#171318]">
                  Actual / Charged Weight
                </label>
                <div className="flex gap-1.5">
                  <input
                    id="bilty-weight"
                    type="number"
                    min="0"
                    step="any"
                    value={form.weightValue}
                    onChange={(e) => updateField('weightValue', e.target.value)}
                    placeholder="4200"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono tabular-nums text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                  />
                  <select
                    aria-label="Weight Unit"
                    value={form.weightUnit}
                    onChange={(e) => updateField('weightUnit', e.target.value as 'kg' | 'MT')}
                    className="px-2.5 rounded-xl border border-gray-300 bg-gray-50 text-xs font-bold text-[#171318] focus:outline-none focus:border-[#E83E83]"
                  >
                    <option value="kg">kg</option>
                    <option value="MT">MT</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label htmlFor="bilty-freight" className="block text-xs font-semibold text-[#171318]">
                  Freight Amount (₹)
                </label>
                <input
                  id="bilty-freight"
                  type="number"
                  min="0"
                  value={form.freightAmount}
                  onChange={(e) => updateField('freightAmount', e.target.value)}
                  placeholder="18500"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono tabular-nums text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="bilty-advance" className="block text-xs font-semibold text-[#171318]">
                  Advance Paid (₹)
                </label>
                <input
                  id="bilty-advance"
                  type="number"
                  min="0"
                  value={form.advanceAmount}
                  onChange={(e) => updateField('advanceAmount', e.target.value)}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono tabular-nums text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="bilty-basis" className="block text-xs font-semibold text-[#171318]">
                  Payment Basis
                </label>
                <select
                  id="bilty-basis"
                  value={form.paymentBasis}
                  onChange={(e) =>
                    updateField('paymentBasis', e.target.value as 'To Pay' | 'Paid' | 'To Be Billed')
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                >
                  <option value="To Pay">To Pay</option>
                  <option value="Paid">Paid</option>
                  <option value="To Be Billed">To Be Billed (TBB)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="bilty-eway" className="block text-xs font-semibold text-[#171318]">
                  E-Way Bill No. (Optional)
                </label>
                <input
                  id="bilty-eway"
                  type="text"
                  value={form.ewayBillNumber}
                  onChange={(e) => updateField('ewayBillNumber', e.target.value)}
                  placeholder="12-digit E-Way Bill No."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-mono text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="bilty-remarks" className="block text-xs font-semibold text-[#171318]">
                  Special Instructions
                </label>
                <input
                  id="bilty-remarks"
                  type="text"
                  value={form.remarks}
                  onChange={(e) => updateField('remarks', e.target.value)}
                  placeholder="e.g. Keep dry / Tarpaulin required"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Live Printable A4 Lorry Receipt (Bilty) Document Preview */}
        <section className="lg:col-span-7 space-y-4">
          <div className="no-print print:hidden flex items-center justify-between">
            <p className="text-xs font-semibold text-[#77717A]">
              Live A4 Document Preview · Ready for Print or Save as PDF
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
            id="printable-bilty-sheet"
            className="bg-white rounded-2xl print:rounded-none border border-gray-300 print:border-gray-900 p-6 sm:p-8 print:p-6 shadow-sm print-shadow-none text-[#171318]"
          >
            {/* Header Block */}
            <div className="border-b-2 border-[#171318] pb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-[11px] font-bold tracking-wider uppercase text-[#77717A]">
                  Consignment Note / Lorry Receipt (Bilty)
                </p>
                <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[#171318]">
                  {form.transporterName || 'Transporter / Fleet Name'}
                </h2>
                {form.transporterAddress && (
                  <p className="text-xs text-[#4b454e]">{form.transporterAddress}</p>
                )}
                {(form.transporterGstin || form.transporterUdyam) && (
                  <p className="text-xs font-mono font-semibold text-[#171318]">
                    {form.transporterGstin ? `GSTIN: ${form.transporterGstin}` : ''}
                    {form.transporterGstin && form.transporterUdyam ? ' · ' : ''}
                    {form.transporterUdyam ? `Udyam: ${form.transporterUdyam}` : ''}
                  </p>
                )}
                {form.transporterPhone && (
                  <p className="text-xs font-mono text-[#171318]">Contact: {form.transporterPhone}</p>
                )}
              </div>

              <div className="sm:text-right shrink-0 space-y-1 bg-[#F8F6F8] print:bg-white border border-gray-200 print:border-gray-800 rounded-xl print:rounded-none px-4 py-3">
                <p className="text-[11px] font-semibold text-[#77717A]">LR / Bilty No.</p>
                <p className="text-base font-black font-mono tabular-nums text-[#171318]">
                  {form.lrNumber || 'LR-____'}
                </p>
                <p className="text-xs text-[#4b454e] tabular-nums">Date: {formattedDate}</p>
              </div>
            </div>

            {/* Route & Vehicle Strip */}
            <div className="grid grid-cols-3 gap-4 py-4 border-b border-gray-200 text-xs sm:text-sm">
              <div>
                <p className="text-[11px] font-semibold text-[#77717A]">From (Origin)</p>
                <p className="font-extrabold text-[#171318] mt-0.5">{form.fromCity || '—'}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold text-[#77717A]">To (Destination)</p>
                <p className="font-extrabold text-[#171318] mt-0.5">{form.toCity || '—'}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-semibold text-[#77717A]">Vehicle Number</p>
                <p className="font-extrabold font-mono text-[#171318] mt-0.5">
                  {form.vehicleNumber || '—'}
                </p>
              </div>
            </div>

            {/* Consignor & Consignee Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-b border-gray-200 text-xs sm:text-sm">
              <div className="space-y-1 sm:pr-4 sm:border-r sm:border-gray-200">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#77717A]">Consignor (Sender)</p>
                <p className="font-bold text-[#171318]">{form.consignorName || '—'}</p>
                <p className="text-xs font-mono text-[#4b454e]">
                  GSTIN: {form.consignorGstin || 'Unregistered / Not Provided'}
                </p>
              </div>

              <div className="space-y-1 sm:pl-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#77717A]">Consignee (Receiver)</p>
                <p className="font-bold text-[#171318]">{form.consigneeName || '—'}</p>
                <p className="text-xs font-mono text-[#4b454e]">
                  GSTIN: {form.consigneeGstin || 'Unregistered / Not Provided'}
                </p>
              </div>
            </div>

            {/* Goods & Charges Table */}
            <div className="py-4 border-b border-gray-200">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-gray-300 text-[11px] uppercase tracking-wider text-[#77717A]">
                    <th className="py-2 pr-3 font-bold">Packages</th>
                    <th className="py-2 pr-3 font-bold">Material Description</th>
                    <th className="py-2 pr-3 font-bold text-right">Weight</th>
                    <th className="py-2 font-bold text-right">Freight (₹)</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="align-top">
                    <td className="py-3 pr-3 font-semibold text-[#171318] whitespace-nowrap">
                      {form.packages || '—'}
                    </td>
                    <td className="py-3 pr-3 text-[#171318] leading-relaxed">
                      <p className="font-medium">{form.materialDescription || 'Commercial Goods Consignment'}</p>
                      {form.ewayBillNumber && (
                        <p className="text-xs font-mono text-[#4b454e] mt-1">
                          E-Way Bill: {form.ewayBillNumber}
                        </p>
                      )}
                      {form.remarks && (
                        <p className="text-xs text-[#77717A] mt-1">Remarks: {form.remarks}</p>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                      {form.weightValue ? `${Number(form.weightValue).toLocaleString('en-IN')} ${form.weightUnit}` : '—'}
                    </td>
                    <td className="py-3 text-right font-mono font-extrabold tabular-nums whitespace-nowrap">
                      ₹{freightNum.toLocaleString('en-IN')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Financial Settlement Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-b border-gray-200 text-xs sm:text-sm">
              <div className="space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#77717A]">Freight Payment Basis</p>
                <p className="font-extrabold text-[#171318]">{form.paymentBasis}</p>
                <p className="text-[11px] text-[#77717A] leading-relaxed">
                  Subject to standard Indian commercial carriage terms. Goods carried at owner&apos;s risk unless transit insurance is separately declared.
                </p>
              </div>

              <div className="space-y-1.5 text-xs sm:text-sm sm:pl-6">
                <div className="flex items-center justify-between">
                  <span className="text-[#4b454e]">Total Freight</span>
                  <span className="font-mono font-bold tabular-nums">₹{freightNum.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#4b454e]">Advance Paid</span>
                  <span className="font-mono font-semibold tabular-nums">₹{advanceNum.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-gray-200 text-sm font-black">
                  <span>Balance Payable</span>
                  <span className="font-mono tabular-nums text-[#171318]">
                    ₹{balanceNum.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>

            {/* Signatures Block */}
            <div className="grid grid-cols-3 gap-4 pt-10 pb-3 text-center text-[11px] font-semibold text-[#4b454e]">
              <div className="border-t border-gray-300 pt-2">Consignor Signature</div>
              <div className="border-t border-gray-300 pt-2">Driver / Receiver Signature</div>
              <div className="border-t border-gray-300 pt-2">For {form.transporterName || 'Transporter'}</div>
            </div>

            <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-[10px] text-[#77717A]">
              <span>Generated with Zuggi Free Online Bilty Maker (zuggi.in/tools/free-bilty-maker)</span>
              <span>Original · Consignor / Consignee Copy</span>
            </div>
          </article>
        </section>
      </div>

      {/* Prominent CTA Banner Below Tool — hidden during print */}
      <section className="no-print print:hidden bg-[#171318] text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-3xl">
          <p className="text-xs font-semibold text-[#f4a7c5]">Direct Commercial Freight Marketplace</p>
          <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight text-balance">
            Need a verified truck for this load? Book direct transporter rates with transparent pricing &amp; direct driver payment on POD
          </h2>
          <p className="text-xs sm:text-sm text-gray-300">
            Post your route in 60 seconds, compare direct quotes from KYC-verified Assam &amp; Northeast transporters, track live GPS, and unlock OTP-verified Proof of Delivery.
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
          Frequently Asked Questions — Online Bilty / LR Generator
        </h2>
        <dl className="divide-y divide-gray-100">
          {BILTY_MAKER_FAQS.map((faq, idx) => (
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
