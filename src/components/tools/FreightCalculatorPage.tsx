import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Calculator,
  Clock,
  Route,
  Truck,
  Weight
} from 'lucide-react';
import {
  calculateFreightEstimate,
  FREIGHT_CALCULATOR_CITIES,
  FREIGHT_CALCULATOR_FAQS
} from '../../data/seoCatalog';
import { applyClientSeo, CANONICAL_SITE_ORIGIN, navigateSpa } from '../../utils/seo';

interface FreightCalculatorPageProps {
  onOpenAuth: (role: 'customer' | 'driver' | 'admin') => void;
}

const WEIGHT_PRESETS: Array<{ label: string; weight: number; unit: 'kg' | 'tons' }> = [
  { label: '750 kg', weight: 750, unit: 'kg' },
  { label: '1.2 tons', weight: 1.2, unit: 'tons' },
  { label: '3.5 tons', weight: 3.5, unit: 'tons' },
  { label: '6 tons', weight: 6, unit: 'tons' },
  { label: '9.5 tons', weight: 9.5, unit: 'tons' },
  { label: '14 tons', weight: 14, unit: 'tons' }
];

export const FreightCalculatorPage: React.FC<FreightCalculatorPageProps> = ({ onOpenAuth }) => {
  const [originCity, setOriginCity] = useState<string>('Guwahati');
  const [destinationCity, setDestinationCity] = useState<string>('Dibrugarh');
  const [weightInput, setWeightInput] = useState<string>('4.5');
  const [weightUnit, setWeightUnit] = useState<'kg' | 'tons'>('tons');
  const [bodyType, setBodyType] = useState<'open' | 'closed' | 'reefer'>('open');

  useEffect(() => {
    const canonicalUrl = `${CANONICAL_SITE_ORIGIN}/tools/freight-calculator`;
    applyClientSeo({
      title: 'Truck Freight Rate & Load Calculator Northeast India – Instant Fare | Zuggi',
      description:
        'Calculate instant truck freight rates, highway distance, transit time, and ideal vehicle size across Assam & Northeast India. Compare Tata Ace, Bolero, Eicher 14ft/17ft, 20ft & 32ft container fares.',
      canonicalPath: '/tools/freight-calculator',
      ogType: 'website',
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'WebApplication',
            '@id': `${canonicalUrl}#calculator`,
            name: 'Zuggi Truck Load & Freight Cost Calculator — Northeast India',
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'All',
            url: canonicalUrl,
            description:
              'Instant commercial truck load selector and freight rate calculator for Assam and Northeast India covering Tata Ace, Bolero Pickup, Eicher 14ft, Eicher 17ft, 20ft Heavy Truck, and 32ft Container.',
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
              { '@type': 'ListItem', position: 2, name: 'Truck Freight Calculator', item: canonicalUrl }
            ]
          },
          {
            '@type': 'FAQPage',
            '@id': `${canonicalUrl}#faq`,
            mainEntity: FREIGHT_CALCULATOR_FAQS.map((faq) => ({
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

  const numericWeightKg = useMemo(() => {
    const parsed = parseFloat(weightInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return 500;
    return weightUnit === 'tons' ? Math.round(parsed * 1000) : Math.round(parsed);
  }, [weightInput, weightUnit]);

  const estimate = useMemo(
    () => calculateFreightEstimate(originCity, destinationCity, numericWeightKg, bodyType),
    [originCity, destinationCity, numericWeightKg, bodyType]
  );

  const handleSwapCities = () => {
    setOriginCity(destinationCity);
    setDestinationCity(originCity);
  };

  const handleUnitChange = (nextUnit: 'kg' | 'tons') => {
    if (nextUnit === weightUnit) return;
    const parsed = parseFloat(weightInput);
    if (Number.isFinite(parsed) && parsed > 0) {
      if (nextUnit === 'tons') {
        setWeightInput(String(Number((parsed / 1000).toFixed(2))));
      } else {
        setWeightInput(String(Math.round(parsed * 1000)));
      }
    }
    setWeightUnit(nextUnit);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Header & Breadcrumb */}
      <div className="space-y-4">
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
            <span className="text-[#171318] font-semibold">Truck Load &amp; Freight Cost Calculator</span>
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
              href="/tools/gst-freight-invoice"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/gst-freight-invoice');
              }}
              className="font-semibold text-[#E83E83] hover:underline whitespace-nowrap"
            >
              GST Freight Invoice →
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

        <div className="border-b border-gray-200 pb-6 space-y-2 max-w-3xl">
          <p className="text-xs font-semibold text-[#E83E83]">
            Assam &amp; Northeast India · Instant Truck Selector &amp; Fare Estimator
          </p>
          <h1 className="text-2xl sm:text-4xl font-extrabold text-[#171318] tracking-tight text-balance">
            Truck Load &amp; Freight Cost Calculator
          </h1>
          <p className="text-sm sm:text-base text-[#4b454e] leading-relaxed">
            Pick your origin city, destination city, and cargo weight to instantly find the ideal commercial truck size, highway distance, transit time, and indicative fare range at transparent direct transporter rates.
          </p>
        </div>
      </div>

      {/* Main 2-Column Calculator Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Left: Interactive Inputs */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 space-y-5">
          <h2 className="text-base font-extrabold text-[#171318] flex items-center gap-2 border-b border-gray-100 pb-3">
            <Calculator className="w-4 h-4 text-[#E83E83]" /> Route &amp; Load Parameters
          </h2>

          {/* Origin & Destination with Swap */}
          <div className="space-y-3">
            <div className="space-y-1">
              <label htmlFor="calc-origin" className="block text-xs font-semibold text-[#171318]">
                Origin City (Pickup)
              </label>
              <select
                id="calc-origin"
                value={originCity}
                onChange={(e) => setOriginCity(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-semibold text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
              >
                {FREIGHT_CALCULATOR_CITIES.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city}, {c.state}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSwapCities}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F8F6F8] hover:bg-gray-200 text-xs font-semibold text-[#171318] transition cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#E83E83]" /> Swap Origin &amp; Destination
              </button>
            </div>

            <div className="space-y-1">
              <label htmlFor="calc-dest" className="block text-xs font-semibold text-[#171318]">
                Destination City (Delivery)
              </label>
              <select
                id="calc-dest"
                value={destinationCity}
                onChange={(e) => setDestinationCity(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-semibold text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
              >
                {FREIGHT_CALCULATOR_CITIES.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city}, {c.state}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Cargo Weight Input + kg / tons Segmented Toggle */}
          <div className="space-y-2.5 pt-3 border-t border-gray-100">
            <div className="flex items-center justify-between">
              <label htmlFor="calc-weight" className="text-xs font-semibold text-[#171318]">
                Cargo Weight
              </label>
              <div className="inline-flex p-0.5 rounded-lg bg-[#F8F6F8] border border-gray-200">
                <button
                  type="button"
                  onClick={() => handleUnitChange('kg')}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                    weightUnit === 'kg'
                      ? 'bg-white text-[#171318] shadow-xs'
                      : 'text-[#77717A] hover:text-[#171318]'
                  }`}
                >
                  kg
                </button>
                <button
                  type="button"
                  onClick={() => handleUnitChange('tons')}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                    weightUnit === 'tons'
                      ? 'bg-white text-[#171318] shadow-xs'
                      : 'text-[#77717A] hover:text-[#171318]'
                  }`}
                >
                  Tons (MT)
                </button>
              </div>
            </div>

            <input
              id="calc-weight"
              type="number"
              min="0.1"
              step={weightUnit === 'tons' ? '0.1' : '50'}
              value={weightInput}
              onChange={(e) => setWeightInput(e.target.value)}
              placeholder={weightUnit === 'tons' ? 'e.g. 4.5' : 'e.g. 4500'}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-base font-mono font-bold tabular-nums text-[#171318] focus:outline-none focus:border-[#E83E83] focus:ring-2 focus:ring-[#E83E83]/20"
            />

            <div className="flex flex-wrap gap-1.5 pt-1">
              {WEIGHT_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setWeightUnit(preset.unit);
                    setWeightInput(String(preset.weight));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#F8F6F8] hover:bg-[#FFF0F6] hover:text-[#E83E83] border border-gray-200 text-xs font-semibold text-[#4b454e] transition cursor-pointer tabular-nums"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Body Type Preference */}
          <div className="space-y-2 pt-3 border-t border-gray-100">
            <p className="text-xs font-semibold text-[#171318]">Truck Body Preference</p>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F8F6F8] rounded-xl border border-gray-200">
              {(
                [
                  { id: 'open', label: 'Open / Tarp' },
                  { id: 'closed', label: 'Container' },
                  { id: 'reefer', label: 'Reefer' }
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBodyType(opt.id)}
                  className={`py-2 px-2 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    bodyType === opt.id
                      ? 'bg-white text-[#171318] shadow-xs'
                      : 'text-[#77717A] hover:text-[#171318]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Right: Instant Recommendation & Fare Breakdown */}
        <section className="lg:col-span-7 space-y-6">
          {/* Primary Recommendation Card */}
          <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
            <div className="bg-[#171318] text-white p-6 sm:p-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-300">
                <span>Recommended Commercial Vehicle</span>
                <span className="font-mono tabular-nums text-[#f4a7c5]">
                  Load: {estimate.weightKg.toLocaleString('en-IN')} kg ({(estimate.weightKg / 1000).toFixed(2)} MT)
                </span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                    {estimate.isMultiTruckNeeded ? `${estimate.trucksRequiredCount} × ` : ''}
                    {estimate.recommendedVehicle.name}
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-300">
                    Max Payload: {estimate.recommendedVehicle.capacityTonnes} MT ({estimate.recommendedVehicle.capacityKg.toLocaleString('en-IN')} kg) · Deck: {estimate.recommendedVehicle.dimensions}
                  </p>
                </div>

                <div className="sm:text-right shrink-0">
                  <p className="text-[11px] text-gray-400">Indicative Freight Range</p>
                  <p className="text-2xl sm:text-3xl font-black font-mono tabular-nums text-[#f4a7c5]">
                    ₹{estimate.minFareInr.toLocaleString('en-IN')} – ₹{estimate.maxFareInr.toLocaleString('en-IN')}
                  </p>
                </div>
              </div>

              {/* Capacity Utilization Bar */}
              <div className="space-y-1.5 pt-1">
                <div className="flex items-center justify-between text-xs text-gray-300">
                  <span>Payload Utilization</span>
                  <span className="font-mono font-bold tabular-nums text-white">{estimate.utilizationPct}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full bg-[#E83E83] rounded-full transition-all duration-200"
                    style={{ width: `${estimate.utilizationPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="p-6 sm:p-7 space-y-6">
              {/* Route Metrics Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-[#F8F6F8] space-y-1">
                  <p className="text-xs font-semibold text-[#77717A] flex items-center gap-1.5">
                    <Route className="w-3.5 h-3.5 text-[#E83E83]" /> Estimated Distance
                  </p>
                  <p className="text-xl font-black font-mono tabular-nums text-[#171318]">
                    {estimate.distanceKm.toLocaleString('en-IN')} km
                  </p>
                  <p className="text-[11px] text-[#77717A] truncate">{estimate.highwayLabel}</p>
                </div>

                <div className="p-4 rounded-xl bg-[#F8F6F8] space-y-1">
                  <p className="text-xs font-semibold text-[#77717A] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#E83E83]" /> Estimated Transit
                  </p>
                  <p className="text-xl font-black font-mono tabular-nums text-[#171318]">
                    {estimate.transitHours}
                  </p>
                  <p className="text-[11px] text-[#77717A]">
                    {estimate.originCity} → {estimate.destinationCity}
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-[#F8F6F8] space-y-1">
                  <p className="text-xs font-semibold text-[#77717A] flex items-center gap-1.5">
                    <Weight className="w-3.5 h-3.5 text-[#E83E83]" /> Base Benchmark
                  </p>
                  <p className="text-xl font-black font-mono tabular-nums text-[#171318]">
                    ₹{estimate.recommendedVehicle.basePricePerKm}/km
                  </p>
                  <p className="text-[11px] text-[#77717A]">Direct Transporter Rates · Direct POD</p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenAuth('customer')}
                  className="px-6 py-3 rounded-xl bg-[#E83E83] hover:bg-[#D12E70] text-white text-sm font-bold transition inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Truck className="w-4 h-4" /> Book This Truck <ArrowRight className="w-4 h-4" />
                </button>

                <a
                  href="/online-freight-booking"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateSpa('/online-freight-booking');
                  }}
                  className="px-5 py-3 rounded-xl bg-[#171318] hover:bg-black text-white text-sm font-bold transition whitespace-nowrap"
                >
                  Get Live Transporter Quotes
                </a>

                {estimate.matchedCorridorSlug && (
                  <a
                    href={`/corridors/${estimate.matchedCorridorSlug}`}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa(`/corridors/${estimate.matchedCorridorSlug}`);
                    }}
                    className="text-xs font-bold text-[#E83E83] hover:underline whitespace-nowrap"
                  >
                    View Full {estimate.originCity}–{estimate.destinationCity} Route Guide →
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* All Commercial Truck Comparison Table for This Route */}
          <div className="bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <h2 className="text-base sm:text-lg font-extrabold text-[#171318]">
                Compare All Truck Sizes: {estimate.originCity} to {estimate.destinationCity} ({estimate.distanceKm} km)
              </h2>
              <p className="text-xs text-[#77717A]">
                Side-by-side indicative rates across Tata Ace, Bolero Pickup, Eicher 14ft/17ft, 20ft Truck, and 32ft Container.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-[11px] uppercase tracking-wider text-[#77717A]">
                    <th className="py-2.5 pr-3 font-bold">Truck Category</th>
                    <th className="py-2.5 pr-3 font-bold">Payload</th>
                    <th className="py-2.5 pr-3 font-bold">Deck Size</th>
                    <th className="py-2.5 font-bold text-right">Indicative Fare</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {estimate.comparisonRows.map((row) => (
                    <tr
                      key={row.vehicleId}
                      className={row.isRecommended ? 'bg-[#FFF0F6]/60' : 'hover:bg-[#F8F6F8]/70'}
                    >
                      <td className="py-3 pr-3 font-bold text-[#171318]">
                        <a
                          href={`/fleet/${encodeURIComponent(row.vehicleId)}`}
                          onClick={(e) => {
                            e.preventDefault();
                            navigateSpa(`/fleet/${encodeURIComponent(row.vehicleId)}`);
                          }}
                          className="hover:text-[#E83E83] transition-colors"
                        >
                          {row.vehicleName}
                        </a>
                        {row.isRecommended && (
                          <span className="ml-2 text-[11px] font-bold text-[#E83E83]">· Best Match</span>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-[#4b454e] font-mono tabular-nums">{row.capacityLabel}</td>
                      <td className="py-3 pr-3 text-[#4b454e] tabular-nums">{row.dimensions}</td>
                      <td className="py-3 text-right font-mono font-extrabold tabular-nums text-[#E83E83] whitespace-nowrap">
                        ₹{row.minFareInr.toLocaleString('en-IN')} – ₹{row.maxFareInr.toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* FAQs Matching FAQPage Schema */}
      <section className="bg-white rounded-2xl border border-gray-200 p-6 sm:p-8 space-y-5">
        <h2 className="text-xl font-extrabold text-[#171318]">
          Frequently Asked Questions — Northeast India Truck Freight Calculator
        </h2>
        <dl className="divide-y divide-gray-100">
          {FREIGHT_CALCULATOR_FAQS.map((faq, idx) => (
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
