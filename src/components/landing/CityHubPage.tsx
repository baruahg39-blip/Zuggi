import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  MapPin,
  Route,
  ShieldCheck,
  Truck
} from 'lucide-react';
import {
  findSeoLocation,
  getCityVehicles,
  SEO_LOCATION_BY_SLUG,
  SEO_LOCATIONS,
  type SeoCityHub
} from '../../data/seoLocations';
import { SEO_GUIDES } from '../../data/seoGuides';
import { applyClientSeo, CANONICAL_SITE_ORIGIN, navigateSpa } from '../../utils/seo';
import highwayFleetImg from '../../assets/images/zuggi_highway_fleet_1795160250051.webp';
import { getCustomerWhatsAppLoadUrl } from '../../constants/whatsapp';
import { WhatsAppIcon } from '../shared/FloatingWhatsAppButton';
import { SocialLinks } from '../shared/SocialLinks';

interface CityHubPageProps {
  pathname: string;
  onOpenAuth: (role: 'customer' | 'driver' | 'admin') => void;
  onSwitchToPartner: () => void;
}

function buildCityHubJsonLd(cityHub: SeoCityHub): Record<string, any> {
  const origin = CANONICAL_SITE_ORIGIN;
  const canonicalUrl = `${origin}${cityHub.path}`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: cityHub.seoTitle,
        description: cityHub.metaDescription,
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${origin}/#website` },
        about: { '@id': `${canonicalUrl}#service` },
        breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` }
      },
      {
        '@type': 'Service',
        '@id': `${canonicalUrl}#service`,
        name: cityHub.h1,
        description: cityHub.metaDescription,
        serviceType: cityHub.serviceType,
        url: canonicalUrl,
        provider: {
          '@type': 'Organization',
          '@id': `${origin}/#organization`,
          name: 'Zuggi',
          url: `${origin}/`
        },
        areaServed: cityHub.areaServed.map((place) => ({
          '@type': 'Place',
          name: place
        }))
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
          { '@type': 'ListItem', position: 2, name: `${cityHub.city} Transport Hub`, item: canonicalUrl }
        ]
      },
      {
        '@type': 'FAQPage',
        '@id': `${canonicalUrl}#faq`,
        mainEntity: cityHub.faqs.map((faq) => ({
          '@type': 'Question',
          name: faq.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: faq.answer
          }
        }))
      }
    ]
  };
}

export const CityHubPage: React.FC<CityHubPageProps> = ({
  pathname,
  onOpenAuth,
  onSwitchToPartner
}) => {
  const cityHub: SeoCityHub | null = findSeoLocation(pathname);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    setOpenFaqIndex(0);
    setHeroImgFailed(false);
    if (!cityHub) return;
    applyClientSeo({
      title: cityHub.seoTitle,
      description: cityHub.metaDescription,
      canonicalPath: cityHub.path,
      ogType: 'website',
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      jsonLd: buildCityHubJsonLd(cityHub)
    });
  }, [cityHub]);

  if (!cityHub) return null;

  const vehicles = getCityVehicles(cityHub.fleetIds);
  const relatedCities = cityHub.relatedCitySlugs
    .map((slug) => SEO_LOCATION_BY_SLUG[slug])
    .filter((c): c is SeoCityHub => Boolean(c));

  return (
    <div className="w-full bg-[#F8F6F8] text-[#171318]">
      {/* Hero Section */}
      <section className="bg-[#171318] text-white border-b border-gray-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-8">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/');
              }}
              className="hover:text-white transition-colors"
            >
              Home
            </a>
            <span aria-hidden="true">/</span>
            <a
              href="/corridors"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/corridors');
              }}
              className="hover:text-white transition-colors"
            >
              Northeast City Hubs
            </a>
            <span aria-hidden="true">/</span>
            <span className="text-gray-200 font-medium">{cityHub.city}</span>
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-7 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <p className="text-xs sm:text-sm font-semibold text-[#FF85B7] tracking-tight">
                  {cityHub.eyebrow}
                </p>
                <h1
                  className="font-black text-white tracking-tight leading-[1.1] text-balance"
                  style={{ fontSize: 'clamp(2rem, 4vw, 3.25rem)' }}
                >
                  {cityHub.h1}
                </h1>
                <p className="text-sm sm:text-base text-gray-300 leading-relaxed max-w-2xl">
                  {cityHub.heroLead}
                </p>
              </div>

              <div className="space-y-5">
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenAuth('customer')}
                    className="px-6 py-3.5 rounded-xl bg-[#E83E83] hover:bg-[#D62D72] active:scale-[0.99] text-white text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
                  >
                    <span>{cityHub.primaryCtaLabel}</span>
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </button>
                  <a
                    href={getCustomerWhatsAppLoadUrl({ pickup: cityHub.city })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-3.5 rounded-xl bg-[#25D366] hover:bg-[#1ebe5d] active:scale-[0.99] text-white text-sm font-extrabold inline-flex items-center gap-2 transition whitespace-nowrap shadow-sm"
                  >
                    <WhatsAppIcon className="w-4 h-4 shrink-0" />
                    <span>Send Load on WhatsApp</span>
                  </a>
                  <a
                    href="/tools/freight-calculator"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/tools/freight-calculator');
                    }}
                    className="px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-semibold inline-flex items-center gap-2 transition whitespace-nowrap"
                  >
                    <span>Calculate {cityHub.city} Freight Rate</span>
                  </a>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-gray-400">
                  <span>Direct Transporter Rates</span>
                  <span aria-hidden="true">·</span>
                  <span>Direct Driver Payment on POD</span>
                  <span aria-hidden="true">·</span>
                  <span>Parivahan-Verified Trucks</span>
                  <span aria-hidden="true">·</span>
                  <span>Live GPS &amp; GST Billing</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col">
              <div className="relative flex-1 min-h-[240px] sm:min-h-[300px] rounded-3xl overflow-hidden border border-white/10 bg-[#231B25]">
                {!heroImgFailed ? (
                  <img
                    src={highwayFleetImg}
                    alt={`Commercial trucks and goods transport operating in ${cityHub.city}, ${cityHub.state}`}
                    width={960}
                    height={540}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center">
                    <Truck className="w-10 h-10 text-[#E83E83] mb-3" />
                    <p className="text-sm font-bold text-white">
                      {cityHub.city}, {cityHub.state}
                    </p>
                    <p className="text-xs text-gray-400 mt-1">{cityHub.regionLabel}</p>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-5">
                  <p className="text-xs font-mono text-gray-300">
                    Coverage: {cityHub.areaServed.slice(0, 5).join(' · ')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-16">
        {/* Local Advantages Strip */}
        <section aria-label={`Why shippers book trucks in ${cityHub.city}`}>
          <div className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8 divide-y sm:divide-y-0 sm:divide-x divide-gray-100">
              {cityHub.localHighlights.map((item, idx) => (
                <div
                  key={item.label}
                  className={`${idx > 0 ? 'pt-5 sm:pt-0 sm:pl-6 lg:pl-8' : ''} space-y-1.5`}
                >
                  <p className="text-sm font-extrabold text-[#171318]">{item.label}</p>
                  <p className="text-xs sm:text-sm text-[#5E5861] leading-relaxed">{item.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Key Industrial & Commercial Pickup Zones */}
        <section className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-mono font-semibold text-[#E83E83]">01. Local Dispatch Zones</p>
            <h2 className="text-2xl sm:text-3xl font-black text-[#171318] tracking-tight text-balance">
              Key Industrial &amp; Commercial Pickup Zones in {cityHub.city}
            </h2>
            <p className="text-sm sm:text-base text-[#5E5861]">
              On-demand vehicle reporting across major industrial estates, wholesale markets, railway yards, and highway staging hubs in and around {cityHub.city}.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {cityHub.pickupZones.map((zone, idx) => (
              <article
                key={zone.name}
                className="bg-white rounded-2xl border border-gray-200 p-6 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#5E5861]">
                    <span className="font-semibold text-[#E83E83]">{zone.focus}</span>
                    <span className="font-mono text-gray-400 tabular-nums">0{idx + 1}</span>
                  </div>
                  <h3 className="text-base font-extrabold text-[#171318] leading-snug">{zone.name}</h3>
                  <p className="text-xs sm:text-sm text-[#5E5861] leading-relaxed">{zone.typicalCargo}</p>
                </div>
                <div className="pt-3 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => onOpenAuth('customer')}
                    className="text-xs font-bold text-[#171318] hover:text-[#E83E83] inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Schedule Pickup Here</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Top Outbound Corridors Linking to /corridors/* */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-mono font-semibold text-[#E83E83]">02. Intercity Connectivity</p>
              <h2 className="text-2xl sm:text-3xl font-black text-[#171318] tracking-tight text-balance">
                Top Outbound Truck Routes from {cityHub.city}
              </h2>
              <p className="text-sm sm:text-base text-[#5E5861]">
                Daily full-truckload (FTL) and return-load corridors connecting {cityHub.city} with Guwahati, Upper Assam, Northeast capitals, and Kolkata.
              </p>
            </div>
            <a
              href="/corridors"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/corridors');
              }}
              className="text-sm font-bold text-[#E83E83] hover:underline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>All 32 Freight Corridors</span>
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {cityHub.outboundRoutes.map((route) => {
              const corridorHref = `/corridors/${route.corridorSlug}`;
              return (
                <article
                  key={`${cityHub.city}-${route.destination}`}
                  className="bg-white rounded-2xl border border-gray-200 p-6 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-3 text-xs text-[#5E5861]">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#171318]">
                        <Route className="w-3.5 h-3.5 text-[#E83E83]" />
                        {route.highway}
                      </span>
                      <span className="font-mono font-bold text-[#171318] tabular-nums shrink-0">
                        ~{route.distanceKm} km · {route.transitHours}
                      </span>
                    </div>

                    <h3 className="text-lg font-extrabold text-[#171318]">
                      {cityHub.city} to {route.destination}
                    </h3>

                    <p className="text-xs sm:text-sm text-[#5E5861] leading-relaxed">
                      <strong className="text-[#171318]">Common cargo:</strong> {route.typicalCargo}
                    </p>

                    <p className="text-xs font-mono font-semibold text-[#171318] tabular-nums">
                      Indicative starting fare: ₹{route.startingFareInr.toLocaleString('en-IN')}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2.5">
                    <a
                      href={corridorHref}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateSpa(corridorHref);
                      }}
                      className="text-xs font-bold text-[#E83E83] hover:underline inline-flex items-center gap-1"
                    >
                      <span>View Corridor Rates &amp; Specs</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </a>
                    <div className="flex items-center gap-3">
                      <a
                        href={getCustomerWhatsAppLoadUrl({
                          pickup: cityHub.city,
                          drop: route.destination
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-extrabold text-[#15803d] hover:text-[#166534] inline-flex items-center gap-1 transition-colors"
                      >
                        <WhatsAppIcon className="w-3.5 h-3.5 text-[#25D366] shrink-0" />
                        <span>Send Load on WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => onOpenAuth('customer')}
                        className="text-xs font-bold text-[#171318] hover:text-[#E83E83] transition-colors cursor-pointer"
                      >
                        Get Live Quotes
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Available Local Fleet Linking to /fleet/* */}
        <section className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-mono font-semibold text-[#E83E83]">03. Verified Local Fleet</p>
              <h2 className="text-2xl sm:text-3xl font-black text-[#171318] tracking-tight text-balance">
                Available Commercial Trucks in {cityHub.city}
              </h2>
              <p className="text-sm sm:text-base text-[#5E5861]">
                Choose from Parivahan-verified pickups, LCVs, and multi-axle containers stationed across {cityHub.city}. Compare dimensions and payload limits below.
              </p>
            </div>
            <a
              href="/fleet"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/fleet');
              }}
              className="text-sm font-bold text-[#E83E83] hover:underline inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <span>Inspect All 10 Fleet Types</span>
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>

          <div className="bg-white rounded-3xl border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 bg-[#F8F6F8] text-xs font-bold text-[#5E5861]">
                    <th className="py-3.5 px-5">Vehicle Category</th>
                    <th className="py-3.5 px-5">Payload Capacity</th>
                    <th className="py-3.5 px-5">Deck Dimensions</th>
                    <th className="py-3.5 px-5">Body Options</th>
                    <th className="py-3.5 px-5">Best For in {cityHub.city}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm">
                  {vehicles.map((v) => (
                    <tr key={v.id} className="hover:bg-[#F8F6F8]/60 transition-colors">
                      <td className="py-4 px-5 font-bold text-[#171318] whitespace-nowrap">
                        <a
                          href={`/fleet/${v.id}`}
                          onClick={(e) => {
                            e.preventDefault();
                            navigateSpa(`/fleet/${v.id}`);
                          }}
                          className="hover:text-[#E83E83] transition-colors"
                        >
                          {v.name}
                        </a>
                      </td>
                      <td className="py-4 px-5 font-mono text-xs sm:text-sm font-semibold text-[#171318] tabular-nums whitespace-nowrap">
                        {v.capacityKg.toLocaleString('en-IN')} kg ({v.capacityTonnes} MT)
                      </td>
                      <td className="py-4 px-5 font-mono text-xs text-[#5E5861] tabular-nums whitespace-nowrap">
                        {v.dimensions}
                      </td>
                      <td className="py-4 px-5 text-xs text-[#5E5861]">{v.bodyTypes.join(' · ')}</td>
                      <td className="py-4 px-5 text-xs sm:text-sm text-[#5E5861]">{v.idealFor}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* Free Tools & Compliance Resources Strip */}
        <section className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-mono font-semibold text-[#E83E83]">Free Dispatch Paperwork &amp; Guides</p>
            <h2 className="text-xl font-black text-[#171318]">
              Preparing a Commercial Load in {cityHub.city}?
            </h2>
            <p className="text-sm text-[#5E5861]">
              Generate free PDF Lorry Receipts (Bilty), GST Freight Invoices (RCM/FCM), or check 2026 Northeast E-Way Bill limits before dispatch.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0 text-xs font-bold">
            <a
              href="/tools/free-bilty-maker"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/free-bilty-maker');
              }}
              className="px-4 py-2.5 rounded-xl bg-[#F8F6F8] hover:bg-gray-200 text-[#171318] transition whitespace-nowrap"
            >
              Free Bilty / LR Maker
            </a>
            <a
              href="/tools/gst-freight-invoice"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/tools/gst-freight-invoice');
              }}
              className="px-4 py-2.5 rounded-xl bg-[#F8F6F8] hover:bg-gray-200 text-[#171318] transition whitespace-nowrap"
            >
              GST Freight Invoice
            </a>
            <a
              href="/guides/eway-bill-rules-northeast-india"
              onClick={(e) => {
                e.preventDefault();
                navigateSpa('/guides/eway-bill-rules-northeast-india');
              }}
              className="px-4 py-2.5 rounded-xl bg-[#F8F6F8] hover:bg-gray-200 text-[#171318] transition whitespace-nowrap"
            >
              E-Way Bill Rules (2026)
            </a>
          </div>
        </section>

        {/* City-Specific FAQs (Matches FAQPage JSON-LD 1-to-1) */}
        <section className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-black text-[#171318] tracking-tight text-balance">
              Frequently Asked Questions — {cityHub.city} Truck Booking
            </h2>
            <p className="text-sm sm:text-base text-[#5E5861]">
              Answers on vehicle availability, transit times, and direct booking rates in {cityHub.city}, {cityHub.state}.
            </p>
          </div>

          <div className="bg-white rounded-3xl border border-gray-200 divide-y divide-gray-200 overflow-hidden">
            {cityHub.faqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div key={faq.question} className="p-5 sm:p-6">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <h3 className="text-sm sm:text-base font-extrabold text-[#171318]">
                      {faq.question}
                    </h3>
                    <ChevronDown
                      className={`w-5 h-5 text-[#5E5861] shrink-0 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#E83E83]' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-3 text-sm text-[#5E5861] leading-relaxed pr-6">{faq.answer}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Primary Conversion Banner */}
        <section className="bg-[#171318] text-white rounded-3xl p-8 sm:p-10 border border-gray-800 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FF85B7]">
              <ShieldCheck className="w-4 h-4" />
              <span>Zuggi {cityHub.city} Dispatch Desk</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-balance">
              Ready to dispatch your next load from {cityHub.city}?
            </h2>
            <p className="text-sm text-gray-300 leading-relaxed">
              Post your load in 60 seconds, compare direct quotes from Parivahan-verified {cityHub.city} transporters with transparent pricing, track live GPS, and settle directly on POD.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('customer')}
              className="px-6 py-3.5 rounded-xl bg-[#E83E83] hover:bg-[#D62D72] text-white text-sm font-bold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
            >
              <span>{cityHub.primaryCtaLabel}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
            <button
              type="button"
              onClick={onSwitchToPartner}
              className="px-5 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-semibold transition cursor-pointer whitespace-nowrap"
            >
              Attach Truck in {cityHub.city}
            </button>
          </div>
        </section>

        {/* Nearby Northeast City Hubs */}
        <section className="space-y-5">
          <h2 className="text-xl font-black text-[#171318]">Other Northeast City Transport Hubs</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {relatedCities.map((rel) => (
              <a
                key={rel.slug}
                href={rel.path}
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa(rel.path);
                }}
                className="bg-white rounded-2xl border border-gray-200 hover:border-[#E83E83] p-5 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#E83E83]">
                    {rel.city}, {rel.state}
                  </p>
                  <h3 className="text-sm font-extrabold text-[#171318] leading-snug">{rel.regionLabel}</h3>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#171318]">
                  <span>Explore {rel.city} Hub</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#E83E83]" />
                </span>
              </a>
            ))}
          </div>
        </section>
      </div>

      {/* Consistent Site Footer */}
      <footer className="bg-[#171318] text-gray-300 border-t border-gray-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#060309] border border-white/15 overflow-hidden flex items-center justify-center shrink-0">
                  <img
                    src="/zuggi-logo.png"
                    alt="Zuggi Logo"
                    width={36}
                    height={36}
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-contain p-0.5"
                  />
                </div>
                <p className="text-base font-extrabold text-white">Zuggi</p>
              </div>
              <p className="text-gray-400 leading-relaxed">
                Commercial truck booking and goods transport marketplace serving Guwahati, Assam, and all 7 Northeast states with direct transporter quotes and live GPS.
              </p>
              <p className="text-gray-400 inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#E83E83] shrink-0" />
                <span>Guwahati, Assam, India</span>
              </p>
              <SocialLinks className="pt-1" />
            </div>

            <div className="space-y-2.5">
              <p className="font-bold text-white">Northeast City Hubs</p>
              <ul className="space-y-2 text-gray-400">
                {SEO_LOCATIONS.map((loc) => (
                  <li key={loc.slug}>
                    <a
                      href={loc.path}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateSpa(loc.path);
                      }}
                      className="hover:text-white transition-colors"
                    >
                      {loc.city}, {loc.state}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <p className="font-bold text-white">Logistics Guides</p>
              <ul className="space-y-2 text-gray-400">
                <li>
                  <a
                    href="/guides"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/guides');
                    }}
                    className="text-[#f4a7c5] hover:text-white font-semibold transition-colors"
                  >
                    All Logistics Guides
                  </a>
                </li>
                {SEO_GUIDES.map((g) => (
                  <li key={g.slug}>
                    <a
                      href={g.path}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateSpa(g.path);
                      }}
                      className="hover:text-white transition-colors"
                    >
                      {g.shortTitle}
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <p className="font-bold text-white">Free Tools &amp; Links</p>
              <ul className="space-y-2 text-gray-400">
                <li>
                  <a
                    href="/tools/free-bilty-maker"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/tools/free-bilty-maker');
                    }}
                    className="hover:text-white transition-colors"
                  >
                    Free Bilty / LR Maker (PDF)
                  </a>
                </li>
                <li>
                  <a
                    href="/tools/gst-freight-invoice"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/tools/gst-freight-invoice');
                    }}
                    className="hover:text-white transition-colors"
                  >
                    GST Freight Invoice Generator
                  </a>
                </li>
                <li>
                  <a
                    href="/tools/freight-calculator"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/tools/freight-calculator');
                    }}
                    className="hover:text-white transition-colors"
                  >
                    Truck Freight Calculator
                  </a>
                </li>
                <li>
                  <a
                    href="/corridors"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/corridors');
                    }}
                    className="hover:text-white transition-colors"
                  >
                    All 32 Freight Corridors
                  </a>
                </li>
                <li>
                  <a
                    href="/fleet"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateSpa('/fleet');
                    }}
                    className="hover:text-white transition-colors"
                  >
                    Commercial Fleet Categories
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 border-t border-gray-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-gray-500">
            <p>© {new Date().getFullYear()} Zuggi Commercial Goods Transportation. All rights reserved.</p>
            <p>connect@zuggi.in · +91 96789 44132</p>
          </div>
        </div>
      </footer>
    </div>
  );
};
