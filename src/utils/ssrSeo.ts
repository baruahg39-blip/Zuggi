/**
 * Zuggi Freight — Zero-Node Shared Route SEO Resolver
 * Consumed by BOTH:
 * - Cloudflare Pages Middleware (`functions/_middleware.ts`) using native HTMLRewriter
 * - Express Server (`server/seo.ts`) for local dev / Node runtime SSR & XML sitemaps
 *
 * IMPORTANT: Keep this file 100% free of Node built-ins (`fs`, `path`, `process`)
 * and Supabase/server dependencies so Cloudflare Workers/Pages bundles it cleanly.
 */

import {
  SEO_LANDING_PAGES,
  REGIONAL_SEO_LANDING_PAGES,
  INDUSTRY_SEO_LANDING_PAGES,
  SUPPLY_SEO_LANDING_PAGES,
  SEO_LANDING_PAGE_BY_SLUG,
  findSeoLandingPage,
  getFactualVehiclesByIds,
  type SeoLandingPageConfig
} from '../data/seoLandingPages.js';
import {
  SEO_VEHICLE_CATEGORIES,
  SEO_CORRIDORS,
  BILTY_MAKER_FAQS,
  FREIGHT_CALCULATOR_FAQS,
  GST_INVOICE_FAQS,
  buildCorridorVehicleFares,
  buildCorridorFaqs,
  type SeoVehicleCategory,
  type SeoCorridor
} from '../data/seoCatalog.js';
import {
  SEO_LOCATIONS,
  SEO_LOCATION_BY_SLUG,
  findSeoLocation,
  getCityVehicles,
  type SeoCityHub
} from '../data/seoLocations.js';
import {
  SEO_GUIDES,
  SEO_GUIDE_BY_SLUG,
  findSeoGuide,
  type SeoGuideArticle
} from '../data/seoGuides.js';

export { SEO_VEHICLE_CATEGORIES, SEO_CORRIDORS, SEO_LOCATIONS, SEO_GUIDES, type SeoVehicleCategory, type SeoCorridor };

export interface PublicFreightListing {
  id: string;
  pickupCity: string;
  pickupDistrict: string;
  pickupState: string;
  pickupPincode: string;
  deliveryCity: string;
  deliveryDistrict: string;
  deliveryState: string;
  deliveryPincode: string;
  goodsCategory: string;
  goodsCategoryLabel: string;
  goodsDescription: string;
  weightKg: number;
  packageCount: number;
  requiredVehicleCategory: string;
  requiredVehicleName: string;
  requiredBodyType: string;
  loadType: 'full_load' | 'part_load';
  pricingMode: string;
  targetBudgetInr: number;
  estimatedDistanceKm: number;
  estimatedDurationHours: number;
  pickupDateTime: string;
  expectedDeliveryDateTime: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  matchedVehicleCount: number;
  coveredTruck: boolean;
  refrigerationNeeded: boolean;
  fragile: boolean;
  isSampleEstimate?: boolean;
}

export interface ResolvedRouteSeo {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: 'website' | 'product';
  ogImage: string;
  robots: string;
  jsonLd: Record<string, any> | null;
  prerenderHtml: string | null;
  httpStatus?: number;
}

const GOODS_CATEGORY_LABELS: Record<string, string> = {
  agriculture_produce: 'Agricultural Produce',
  tea_packaged_bulk: 'Tea (Packaged & Bulk)',
  building_materials_cement: 'Building Materials & Steel',
  fmcg_groceries: 'FMCG & Groceries',
  furniture_household: 'Furniture & Household',
  electronics_appliances: 'Electronics & Appliances',
  industrial_machinery: 'Industrial Machinery',
  pharmaceuticals_medical: 'Pharmaceuticals & Medical',
  textiles_garments: 'Textiles & Garments',
  automobiles_spares: 'Automobiles & Spares',
  plastics_packaging: 'Plastics & Packaging',
  general_commercial: 'General Commercial Freight'
};

export const PUBLIC_SEED_FREIGHT_LISTINGS: PublicFreightListing[] = [
  {
    id: 'load_active_01',
    pickupCity: 'Dibrugarh',
    pickupDistrict: 'Dibrugarh',
    pickupState: 'Assam',
    pickupPincode: '786001',
    deliveryCity: 'Guwahati',
    deliveryDistrict: 'Kamrup Metro',
    deliveryState: 'Assam',
    deliveryPincode: '781031',
    goodsCategory: 'tea_packaged_bulk',
    goodsCategoryLabel: 'Tea (Packaged & Bulk)',
    goodsDescription: '120 Bags Premium CTC Orthodox Black Tea in moisture-proof vacuum sacks',
    weightKg: 4800,
    packageCount: 120,
    requiredVehicleCategory: 'eicher_17ft',
    requiredVehicleName: 'Eicher Pro 17ft Medium Truck',
    requiredBodyType: 'closed_container',
    loadType: 'full_load',
    pricingMode: 'bidding',
    targetBudgetInr: 26000,
    estimatedDistanceKm: 442,
    estimatedDurationHours: 9.5,
    pickupDateTime: '2026-10-29T08:00',
    expectedDeliveryDateTime: '2026-10-30T14:00',
    status: 'in_transit',
    createdAt: '2026-10-28T09:15:00Z',
    updatedAt: '2026-10-28T09:15:00Z',
    matchedVehicleCount: 5,
    coveredTruck: true,
    refrigerationNeeded: false,
    fragile: false,
    isSampleEstimate: true
  },
  {
    id: 'load_pending_02',
    pickupCity: 'Guwahati',
    pickupDistrict: 'Kamrup Metro',
    pickupState: 'Assam',
    pickupPincode: '781028',
    deliveryCity: 'Shillong',
    deliveryDistrict: 'East Khasi Hills',
    deliveryState: 'Meghalaya',
    deliveryPincode: '793001',
    goodsCategory: 'fmcg_groceries',
    goodsCategoryLabel: 'FMCG & Groceries',
    goodsDescription: 'Packaged spices, cooking mustard oil tins & pulses',
    weightKg: 1100,
    packageCount: 65,
    requiredVehicleCategory: 'bolero_pickup',
    requiredVehicleName: 'Mahindra Bolero Maxi Truck',
    requiredBodyType: 'tarpaulin',
    loadType: 'full_load',
    pricingMode: 'bidding',
    targetBudgetInr: 5800,
    estimatedDistanceKm: 98,
    estimatedDurationHours: 3.5,
    pickupDateTime: '2026-10-30T09:00',
    expectedDeliveryDateTime: '2026-10-30T16:00',
    status: 'bidding',
    createdAt: '2026-10-28T11:40:00Z',
    updatedAt: '2026-10-28T11:40:00Z',
    matchedVehicleCount: 8,
    coveredTruck: true,
    refrigerationNeeded: false,
    fragile: false,
    isSampleEstimate: true
  },
  {
    id: 'load_available_03',
    pickupCity: 'Tezpur',
    pickupDistrict: 'Sonitpur',
    pickupState: 'Assam',
    pickupPincode: '784001',
    deliveryCity: 'Dimapur',
    deliveryDistrict: 'Dimapur',
    deliveryState: 'Nagaland',
    deliveryPincode: '797112',
    goodsCategory: 'building_materials_cement',
    goodsCategoryLabel: 'Building Materials & Steel',
    goodsDescription: 'TMT Steel rebars (Fe 550D) & GI Galvanized Roofing Sheets',
    weightKg: 7800,
    packageCount: 18,
    requiredVehicleCategory: 'truck_20ft',
    requiredVehicleName: 'BharatBenz 20ft / 24ft Heavy Truck',
    requiredBodyType: 'open',
    loadType: 'full_load',
    pricingMode: 'bidding',
    targetBudgetInr: 21500,
    estimatedDistanceKm: 215,
    estimatedDurationHours: 6.0,
    pickupDateTime: '2026-10-31T07:30',
    expectedDeliveryDateTime: '2026-10-31T18:00',
    status: 'posted',
    createdAt: '2026-10-28T12:10:00Z',
    updatedAt: '2026-10-28T12:10:00Z',
    matchedVehicleCount: 4,
    coveredTruck: false,
    refrigerationNeeded: false,
    fragile: false,
    isSampleEstimate: true
  }
];

function getVehicleName(categoryId: string): string {
  const found = SEO_VEHICLE_CATEGORIES.find((v) => v.id === categoryId);
  return found ? found.name : categoryId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function getGoodsLabel(category: string): string {
  return (
    GOODS_CATEGORY_LABELS[category] ||
    String(category || 'Commercial Freight')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/**
 * Strips all PII / confidential operational fields (phones, OTPs, GSTIN, e-Way bill numbers)
 * before publishing freight listings to public SEO pages, JSON-LD, or /api/public/freight.
 */
export function sanitizePublicFreightListing(raw: any, updatedAt?: string): PublicFreightListing | null {
  if (!raw || !raw.id) return null;
  const pickupCity = String(raw.pickup?.city || raw.pickupCity || '').trim();
  const deliveryCity = String(raw.delivery?.city || raw.deliveryCity || '').trim();
  if (!pickupCity || !deliveryCity) return null;

  const goodsCategory = String(raw.goodsCategory || 'general_commercial');
  const requiredVehicleCategory = String(raw.requiredVehicleCategory || 'eicher_17ft');

  return {
    id: String(raw.id),
    pickupCity,
    pickupDistrict: String(raw.pickup?.district || raw.pickupDistrict || pickupCity),
    pickupState: String(raw.pickup?.state || raw.pickupState || 'Assam'),
    pickupPincode: String(raw.pickup?.pincode || raw.pickupPincode || ''),
    deliveryCity,
    deliveryDistrict: String(raw.delivery?.district || raw.deliveryDistrict || deliveryCity),
    deliveryState: String(raw.delivery?.state || raw.deliveryState || 'Assam'),
    deliveryPincode: String(raw.delivery?.pincode || raw.deliveryPincode || ''),
    goodsCategory,
    goodsCategoryLabel: getGoodsLabel(goodsCategory),
    goodsDescription: String(raw.goodsDescription || `${getGoodsLabel(goodsCategory)} commercial consignment`).slice(0, 220),
    weightKg: Math.max(0, Number(raw.weightKg || 0)),
    packageCount: Math.max(0, Number(raw.packageCount || 0)),
    requiredVehicleCategory,
    requiredVehicleName: getVehicleName(requiredVehicleCategory),
    requiredBodyType: String(raw.requiredBodyType || 'open'),
    loadType: raw.loadType === 'part_load' ? 'part_load' : 'full_load',
    pricingMode: String(raw.pricingMode || 'bidding'),
    targetBudgetInr: Math.max(0, Number(raw.targetBudgetInr || 0)),
    estimatedDistanceKm: Math.max(0, Number(raw.estimatedDistanceKm || 0)),
    estimatedDurationHours: Math.max(0, Number(raw.estimatedDurationHours || 0)),
    pickupDateTime: String(raw.pickupDateTime || raw.createdAt || new Date().toISOString()),
    expectedDeliveryDateTime: String(raw.expectedDeliveryDateTime || raw.pickupDateTime || new Date().toISOString()),
    status: String(raw.status || 'posted'),
    createdAt: String(raw.createdAt || new Date().toISOString()),
    updatedAt: String(updatedAt || raw.updatedAt || raw.createdAt || new Date().toISOString()),
    matchedVehicleCount: Math.max(0, Number(raw.matchedVehicleCount || 0)),
    coveredTruck: Boolean(raw.specialRequirements?.coveredTruck ?? raw.coveredTruck),
    refrigerationNeeded: Boolean(raw.specialRequirements?.refrigerationNeeded ?? raw.refrigerationNeeded),
    fragile: Boolean(raw.specialRequirements?.fragile ?? raw.fragile)
  };
}

const PUBLIC_SEED_IDS = new Set(PUBLIC_SEED_FREIGHT_LISTINGS.map((s) => s.id));

export function splitPublicFreightListings(
  dbRows: Array<{ data: any; updated_at?: string }>
): { liveLoads: PublicFreightListing[]; sampleEstimates: PublicFreightListing[] } {
  const liveById = new Map<string, PublicFreightListing>();
  for (const row of dbRows) {
    const raw = row?.data;
    if (!raw || !raw.id) continue;
    const id = String(raw.id);
    if (
      PUBLIC_SEED_IDS.has(id) ||
      /^load_(e2e|test|demo|mock)_/i.test(id) ||
      /^(e2e|test|demo|mock)_/i.test(id) ||
      raw.isBlocked === true
    ) {
      continue;
    }
    const sanitized = sanitizePublicFreightListing(raw, row.updated_at);
    if (!sanitized) continue;
    const status = sanitized.status.toLowerCase();
    if (status === 'cancelled' || status === 'blocked') continue;
    liveById.set(sanitized.id, { ...sanitized, isSampleEstimate: false });
  }

  const liveLoads = Array.from(liveById.values()).sort((a, b) => {
    const openWeight = (s: string) => (s === 'posted' || s === 'bidding' || s === 'open' ? 0 : 1);
    const diff = openWeight(a.status.toLowerCase()) - openWeight(b.status.toLowerCase());
    if (diff !== 0) return diff;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });

  const sampleEstimates = PUBLIC_SEED_FREIGHT_LISTINGS.map((seed) => ({
    ...seed,
    isSampleEstimate: true
  }));

  return { liveLoads, sampleEstimates };
}

export function mergePublicFreightListings(
  dbRows: Array<{ data: any; updated_at?: string }>
): PublicFreightListing[] {
  const { liveLoads, sampleEstimates } = splitPublicFreightListings(dbRows);
  return [...liveLoads, ...sampleEstimates];
}

export function escapeXml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function escapeHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function formatStatusLabel(status: string): string {
  switch (status) {
    case 'posted':
      return 'Open for Bids';
    case 'bidding':
      return 'Receiving Quotes';
    case 'assigned':
      return 'Vehicle Assigned';
    case 'in_transit':
      return 'In Transit (Live GPS)';
    case 'delivered':
    case 'completed':
      return 'Completed';
    default:
      return status.replace(/_/g, ' ');
  }
}

const EVERGREEN_LASTMOD = {
  homeAndSeoLanding: '2026-12-01',
  freightFallback: '2026-12-01',
  corridors: '2026-12-01',
  fleet: '2026-12-01',
  partner: '2026-12-01',
  company: '2026-12-01',
  legal: '2026-11-20',
  deleteAccount: '2026-11-21'
} as const;

export interface SitemapUrlEntry {
  loc: string;
  lastmod: string;
  changefreq: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly';
  priority: string;
}

export function buildSitemapEntries(
  baseUrl: string,
  _genuineListings: PublicFreightListing[] = []
): SitemapUrlEntry[] {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const seen = new Set<string>();
  const entries: SitemapUrlEntry[] = [];

  const push = (entry: SitemapUrlEntry) => {
    if (seen.has(entry.loc)) return;
    seen.add(entry.loc);
    entries.push(entry);
  };

  // 1. Homepage
  push({ loc: `${cleanBase}/`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'daily', priority: '1.0' });

  // 2. Freight Corridors Index + all /corridors/* pages
  push({ loc: `${cleanBase}/corridors`, lastmod: EVERGREEN_LASTMOD.corridors, changefreq: 'weekly', priority: '0.9' });
  for (const corridor of SEO_CORRIDORS) {
    push({
      loc: `${cleanBase}/corridors/${encodeURIComponent(corridor.slug)}`,
      lastmod: EVERGREEN_LASTMOD.corridors,
      changefreq: 'weekly',
      priority: '0.85'
    });
  }

  // 3. Fleet Index + all /fleet/* vehicle pages
  push({ loc: `${cleanBase}/fleet`, lastmod: EVERGREEN_LASTMOD.fleet, changefreq: 'weekly', priority: '0.9' });
  for (const vehicle of SEO_VEHICLE_CATEGORIES) {
    push({
      loc: `${cleanBase}/fleet/${encodeURIComponent(vehicle.id)}`,
      lastmod: EVERGREEN_LASTMOD.fleet,
      changefreq: 'weekly',
      priority: '0.8'
    });
  }

  // 4. Free Logistics Tools (3 high-intent utility pages)
  push({ loc: `${cleanBase}/tools/free-bilty-maker`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.9' });
  push({ loc: `${cleanBase}/tools/freight-calculator`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.9' });
  push({ loc: `${cleanBase}/tools/gst-freight-invoice`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.9' });

  // 5. B2B Industry Logistics Landing Pages
  for (const industryPage of INDUSTRY_SEO_LANDING_PAGES) {
    push({
      loc: `${cleanBase}${industryPage.slug}`,
      lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding,
      changefreq: 'weekly',
      priority: '0.9'
    });
  }

  // 5b. Northeast City Transport Hub Pages (/locations/* pages)
  for (const cityHub of SEO_LOCATIONS) {
    push({
      loc: `${cleanBase}${cityHub.path}`,
      lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding,
      changefreq: 'weekly',
      priority: '0.9'
    });
  }

  // 5c. Logistics Knowledge Hub (/guides, /guide) + B2B Guides (/guides/*)
  push({ loc: `${cleanBase}/guide`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.85' });
  push({ loc: `${cleanBase}/guides`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.85' });
  for (const guide of SEO_GUIDES) {
    push({
      loc: `${cleanBase}${guide.path}`,
      lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding,
      changefreq: 'monthly',
      priority: '0.85'
    });
  }

  // 6. Core Commercial, Regional & Supply-Side SEO Landing Pages
  push({ loc: `${cleanBase}/book/guwahati`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.95' });
  push({ loc: `${cleanBase}/attach-truck-guwahati`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.9' });
  push({ loc: `${cleanBase}/online-freight-booking`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.9' });
  push({ loc: `${cleanBase}/partner`, lastmod: EVERGREEN_LASTMOD.partner, changefreq: 'weekly', priority: '0.85' });
  push({ loc: `${cleanBase}/truck-booking-guwahati`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.9' });
  push({ loc: `${cleanBase}/truck-transport-assam`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.9' });
  push({ loc: `${cleanBase}/truck-loads`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.9' });
  push({ loc: `${cleanBase}/logistics-companies-assam`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.9' });
  push({ loc: `${cleanBase}/northeast-india-transport`, lastmod: EVERGREEN_LASTMOD.homeAndSeoLanding, changefreq: 'weekly', priority: '0.9' });

  // 7. Company Pages
  push({ loc: `${cleanBase}/about`, lastmod: EVERGREEN_LASTMOD.company, changefreq: 'monthly', priority: '0.75' });
  push({ loc: `${cleanBase}/contact`, lastmod: EVERGREEN_LASTMOD.company, changefreq: 'monthly', priority: '0.7' });

  return entries;
}

/**
 * Returns every public static route path to pre-render at build time into `dist/<route>/index.html`.
 * Keeps exact router parity across `/guide`, `/guides`, `/book/guwahati`, `/corridors/*`,
 * `/fleet/*`, `/tools/*`, `/locations/*`, SEO landing pages, and public legal/info routes.
 */
export function getStaticPrerenderRoutes(): string[] {
  const seen = new Set<string>();
  const routes: string[] = [];

  const add = (routePath: string) => {
    const clean = routePath === '/' ? '/' : `/${routePath.replace(/^\/+|\/+$/g, '')}`;
    if (seen.has(clean)) return;
    seen.add(clean);
    routes.push(clean);
  };

  add('/');
  add('/guide');
  add('/guides');
  for (const guide of SEO_GUIDES) {
    add(`/guide/${guide.slug}`);
    add(`/guides/${guide.slug}`);
  }

  add('/book/guwahati');
  add('/corridors');
  for (const corridor of SEO_CORRIDORS) {
    add(`/corridors/${corridor.slug}`);
  }

  add('/fleet');
  for (const vehicle of SEO_VEHICLE_CATEGORIES) {
    add(`/fleet/${vehicle.id}`);
  }

  add('/tools/free-bilty-maker');
  add('/tools/freight-calculator');
  add('/tools/gst-freight-invoice');

  for (const cityHub of SEO_LOCATIONS) {
    add(cityHub.path);
  }

  for (const landingPage of SEO_LANDING_PAGES) {
    add(landingPage.slug);
  }

  add('/freight');
  add('/partner');
  add('/about');
  add('/contact');
  add('/privacy');
  add('/privacy-policy');
  add('/terms');
  add('/refund-policy');
  add('/account-deletion');
  add('/delete-account');

  return routes;
}

export function renderUrlsetXml(entries: SitemapUrlEntry[]): string {
  if (entries.length === 0) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
</urlset>`;
  }

  const urlsXml = entries
    .map(
      (entry) => `  <url>
    <loc>${escapeXml(entry.loc)}</loc>
    <lastmod>${escapeXml(entry.lastmod)}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>`;
}

export function generateSiteSitemapXml(
  baseUrl: string,
  genuineListings: PublicFreightListing[] = []
): string {
  return renderUrlsetXml(buildSitemapEntries(baseUrl, genuineListings));
}

export function generateFreightOnlySitemapXml(
  _baseUrl?: string,
  _listings?: PublicFreightListing[]
): string {
  return renderUrlsetXml([]);
}

export function buildFreightListingJsonLd(baseUrl: string, listing: PublicFreightListing): Record<string, any> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const canonicalUrl = `${cleanBase}/freight/${encodeURIComponent(listing.id)}`;
  const isOpen = listing.status === 'posted' || listing.status === 'bidding';
  const weightTonnes = (listing.weightKg / 1000).toFixed(listing.weightKg >= 1000 ? 1 : 2);
  const title = `${listing.pickupCity} to ${listing.deliveryCity} Freight Load — ${listing.weightKg.toLocaleString('en-IN')} kg ${listing.goodsCategoryLabel}`;

  const offerNode: Record<string, any> = {
    '@type': 'Offer',
    url: canonicalUrl,
    priceCurrency: 'INR',
    availability: isOpen ? 'https://schema.org/InStock' : 'https://schema.org/SoldOut',
    validFrom: listing.createdAt,
    itemCondition: 'https://schema.org/NewCondition',
    seller: {
      '@type': 'Organization',
      name: 'Zuggi Freight',
      url: `${cleanBase}/`
    }
  };

  if (listing.targetBudgetInr > 0) {
    offerNode.price = String(Math.round(listing.targetBudgetInr));
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': ['Service', 'Product'],
        '@id': `${canonicalUrl}#freight-listing`,
        sku: listing.id,
        identifier: listing.id,
        name: title,
        description: `${listing.goodsDescription}. ${listing.loadType === 'part_load' ? 'Part-load' : 'Full truckload'} commercial freight from ${listing.pickupCity}, ${listing.pickupState} to ${listing.deliveryCity}, ${listing.deliveryState} (${listing.estimatedDistanceKm} km). Required truck: ${listing.requiredVehicleName}. Weight: ${listing.weightKg} kg (${weightTonnes} MT).`,
        serviceType: 'Commercial Goods Transportation & Freight Listing',
        category: `${listing.goodsCategoryLabel} / ${listing.requiredVehicleName}`,
        image: `${cleanBase}/og-zuggi.jpg`,
        url: canonicalUrl,
        brand: {
          '@type': 'Brand',
          name: 'Zuggi Freight'
        },
        provider: {
          '@type': 'Organization',
          '@id': `${cleanBase}/#organization`,
          name: 'Zuggi Freight',
          url: `${cleanBase}/`
        },
        areaServed: [
          {
            '@type': 'City',
            name: listing.pickupCity,
            containedInPlace: {
              '@type': 'State',
              name: listing.pickupState
            }
          },
          {
            '@type': 'City',
            name: listing.deliveryCity,
            containedInPlace: {
              '@type': 'State',
              name: listing.deliveryState
            }
          }
        ],
        offers: offerNode,
        additionalProperty: [
          { '@type': 'PropertyValue', name: 'Origin City', value: `${listing.pickupCity}, ${listing.pickupState}` },
          { '@type': 'PropertyValue', name: 'Destination City', value: `${listing.deliveryCity}, ${listing.deliveryState}` },
          { '@type': 'PropertyValue', name: 'Cargo Weight', value: `${listing.weightKg} kg (${weightTonnes} MT)` },
          { '@type': 'PropertyValue', name: 'Estimated Distance', value: `${listing.estimatedDistanceKm} km` },
          { '@type': 'PropertyValue', name: 'Required Vehicle', value: listing.requiredVehicleName },
          { '@type': 'PropertyValue', name: 'Body Type', value: listing.requiredBodyType.replace(/_/g, ' ') },
          { '@type': 'PropertyValue', name: 'Load Type', value: listing.loadType === 'part_load' ? 'Part Truck Load (PTL)' : 'Full Truck Load (FTL)' },
          { '@type': 'PropertyValue', name: 'Listing Status', value: formatStatusLabel(listing.status) }
        ]
      },
      {
        '@type': 'ParcelDelivery',
        '@id': `${canonicalUrl}#delivery-route`,
        provider: {
          '@type': 'Organization',
          '@id': `${cleanBase}/#organization`,
          name: 'Zuggi Freight'
        },
        originAddress: {
          '@type': 'PostalAddress',
          addressLocality: listing.pickupCity,
          addressRegion: listing.pickupState,
          ...(listing.pickupPincode ? { postalCode: listing.pickupPincode } : {}),
          addressCountry: 'IN'
        },
        deliveryAddress: {
          '@type': 'PostalAddress',
          addressLocality: listing.deliveryCity,
          addressRegion: listing.deliveryState,
          ...(listing.deliveryPincode ? { postalCode: listing.deliveryPincode } : {}),
          addressCountry: 'IN'
        },
        expectedArrivalFrom: listing.pickupDateTime,
        expectedArrivalUntil: listing.expectedDeliveryDateTime,
        itemShipped: {
          '@type': 'Product',
          name: listing.goodsDescription
        }
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
          { '@type': 'ListItem', position: 2, name: 'Live Freight Listings', item: `${cleanBase}/freight` },
          {
            '@type': 'ListItem',
            position: 3,
            name: `${listing.pickupCity} to ${listing.deliveryCity} (${listing.goodsCategoryLabel})`,
            item: canonicalUrl
          }
        ]
      }
    ]
  };
}

export function buildFreightDirectoryJsonLd(baseUrl: string, listings: PublicFreightListing[]): Record<string, any> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const directoryUrl = `${cleanBase}/freight`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${directoryUrl}#collection`,
        url: directoryUrl,
        name: 'Live Freight Listings & Truck Loads in Assam & India | Zuggi',
        description:
          'Browse active commercial freight loads across Guwahati, Dibrugarh, Shillong, Dimapur, Tezpur, Silchar & Kolkata. Direct quotes for verified trucks.',
        isPartOf: { '@id': `${cleanBase}/#website` },
        mainEntity: { '@id': `${directoryUrl}#itemlist` }
      },
      {
        '@type': 'ItemList',
        '@id': `${directoryUrl}#itemlist`,
        name: 'Active Freight Listings on Zuggi',
        numberOfItems: listings.length,
        itemListElement: listings.slice(0, 50).map((listing, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          url: `${cleanBase}/freight/${encodeURIComponent(listing.id)}`,
          name: `${listing.pickupCity} to ${listing.deliveryCity} — ${listing.weightKg} kg ${listing.goodsCategoryLabel}`,
          item: {
            '@type': 'Service',
            name: `${listing.pickupCity} to ${listing.deliveryCity} Freight (${listing.requiredVehicleName})`,
            description: listing.goodsDescription,
            url: `${cleanBase}/freight/${encodeURIComponent(listing.id)}`,
            provider: { '@id': `${cleanBase}/#organization` },
            ...(listing.targetBudgetInr > 0
              ? {
                  offers: {
                    '@type': 'Offer',
                    price: String(Math.round(listing.targetBudgetInr)),
                    priceCurrency: 'INR',
                    availability:
                      listing.status === 'posted' || listing.status === 'bidding'
                        ? 'https://schema.org/InStock'
                        : 'https://schema.org/SoldOut'
                  }
                }
              : {})
          }
        }))
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
          { '@type': 'ListItem', position: 2, name: 'Live Freight Listings', item: directoryUrl }
        ]
      }
    ]
  };
}

export function buildCorridorJsonLd(baseUrl: string, corridor: SeoCorridor): Record<string, any> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const canonicalUrl = `${cleanBase}/corridors/${encodeURIComponent(corridor.slug)}`;
  const faqs = buildCorridorFaqs(corridor);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        '@id': `${canonicalUrl}#corridor-service`,
        name: `${corridor.originCity} to ${corridor.destinationCity} Truck Booking & Freight Transport`,
        description: `Book Parivahan-verified trucks from ${corridor.originCity}, ${corridor.originState} to ${corridor.destinationCity}, ${corridor.destinationState} (${corridor.distanceKm} km via ${corridor.highway}). Estimated transit ${corridor.transitHours} with live GPS tracking, direct driver POD payment, and GST invoicing.`,
        serviceType: 'Interstate Commercial Freight Transport',
        url: canonicalUrl,
        provider: { '@id': `${cleanBase}/#organization` },
        areaServed: [
          { '@type': 'City', name: corridor.originCity },
          { '@type': 'City', name: corridor.destinationCity }
        ],
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: 'INR',
          price: String(corridor.startingFareInr),
          availability: 'https://schema.org/InStock'
        }
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
          { '@type': 'ListItem', position: 2, name: 'Freight Corridors', item: `${cleanBase}/corridors` },
          {
            '@type': 'ListItem',
            position: 3,
            name: `${corridor.originCity} to ${corridor.destinationCity}`,
            item: canonicalUrl
          }
        ]
      },
      {
        '@type': 'FAQPage',
        '@id': `${canonicalUrl}#faq`,
        mainEntity: faqs.map((faq) => ({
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

export function buildVehicleCategoryJsonLd(baseUrl: string, vehicle: SeoVehicleCategory): Record<string, any> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const canonicalUrl = `${cleanBase}/fleet/${encodeURIComponent(vehicle.id)}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Service',
        '@id': `${canonicalUrl}#vehicle-service`,
        name: `Hire ${vehicle.name} (${vehicle.capacityTonnes} MT) — Zuggi Freight`,
        description: `Book Parivahan-verified ${vehicle.name} with ${vehicle.capacityKg.toLocaleString('en-IN')} kg payload (${vehicle.dimensions}). Ideal for ${vehicle.idealFor}. Direct transporter rates starting at ₹${vehicle.basePricePerKm}/km.`,
        serviceType: 'Commercial Truck Rental & Freight Booking',
        url: canonicalUrl,
        provider: { '@id': `${cleanBase}/#organization` },
        offers: {
          '@type': 'Offer',
          url: canonicalUrl,
          priceCurrency: 'INR',
          price: String(vehicle.minBasePrice),
          availability: 'https://schema.org/InStock'
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
          { '@type': 'ListItem', position: 2, name: 'Commercial Fleet Network', item: `${cleanBase}/fleet` },
          { '@type': 'ListItem', position: 3, name: vehicle.name, item: canonicalUrl }
        ]
      }
    ]
  };
}

export function buildSeoLandingPageJsonLd(
  baseUrl: string,
  page: SeoLandingPageConfig,
  canonicalPathOverride?: string
): Record<string, any> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const targetPath = canonicalPathOverride || page.slug;
  const canonicalUrl = `${cleanBase}${targetPath}`;

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${canonicalUrl}#webpage`,
        url: canonicalUrl,
        name: page.seoTitle,
        description: page.metaDescription,
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${cleanBase}/#website` },
        about: { '@id': `${canonicalUrl}#service` },
        breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` }
      },
      {
        '@type': 'Service',
        '@id': `${canonicalUrl}#service`,
        name: page.h1,
        description: page.metaDescription,
        serviceType: page.serviceType,
        url: canonicalUrl,
        provider: {
          '@type': 'Organization',
          '@id': `${cleanBase}/#organization`,
          name: 'Zuggi',
          url: `${cleanBase}/`
        },
        areaServed: page.areaServed.map((place) => ({
          '@type': 'AdministrativeArea',
          name: place
        }))
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
          { '@type': 'ListItem', position: 2, name: page.shortLabel, item: canonicalUrl }
        ]
      },
      ...(page.faqs.length > 0
        ? [
            {
              '@type': 'FAQPage',
              '@id': `${canonicalUrl}#faq`,
              mainEntity: page.faqs.map((faq) => ({
                '@type': 'Question',
                name: faq.question,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: faq.answer
                }
              }))
            }
          ]
        : [])
    ]
  };
}

function renderSeoLandingPrerenderHtml(baseUrl: string, page: SeoLandingPageConfig): string {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const vehicles = getFactualVehiclesByIds(page.featuredVehicleIds);
  const relatedPages = page.relatedSlugs
    .map((slug) => SEO_LANDING_PAGE_BY_SLUG[slug])
    .filter((p): p is SeoLandingPageConfig => Boolean(p));

  const sectionsHtml = page.sections
    .map(
      (sec) => `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
        <h2 style="font-size:22px;font-weight:800;margin:0 0 10px;color:#171318;">${escapeHtml(sec.heading)}</h2>
        <p style="font-size:15px;line-height:1.65;color:#4b5563;margin:0 0 16px;">${escapeHtml(sec.intro)}</p>
        ${sec.subsections
          .map(
            (sub) => `<div style="margin-bottom:14px;">
              <h3 style="font-size:16px;font-weight:700;margin:0 0 6px;color:#171318;">${escapeHtml(sub.subheading)}</h3>
              <p style="font-size:14px;line-height:1.6;color:#4b5563;margin:0;">${escapeHtml(sub.body)}</p>
            </div>`
          )
          .join('\n')}
      </section>`
    )
    .join('\n');

  const workflowHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
    <h2 style="font-size:22px;font-weight:800;margin:0 0 14px;color:#171318;">How It Works on Zuggi</h2>
    <ol style="padding-left:20px;margin:0;line-height:1.65;color:#4b5563;">
      ${page.workflowSteps
        .map(
          (w) => `<li style="margin-bottom:10px;"><strong style="color:#171318;">${escapeHtml(w.title)}:</strong> ${escapeHtml(w.detail)}</li>`
        )
        .join('\n')}
    </ol>
  </section>`;

  const vehiclesHtml = vehicles.length
    ? `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
      <h2 style="font-size:22px;font-weight:800;margin:0 0 14px;color:#171318;">Supported Commercial Vehicle Categories</h2>
      <ul style="list-style:none;padding:0;margin:0;">
        ${vehicles
          .map(
            (v) => `<li style="border-bottom:1px solid #f1f5f9;padding:10px 0;">
              <a href="${cleanBase}/fleet/${encodeURIComponent(v.id)}" style="font-weight:700;color:#171318;text-decoration:none;">${escapeHtml(v.name)} (${v.capacityTonnes} MT · ${escapeHtml(v.dimensions)})</a>
              <p style="margin:4px 0 0;font-size:13px;color:#4b5563;">Body options: ${escapeHtml(v.bodyTypes.join(', '))}. Ideal for: ${escapeHtml(v.idealFor)}</p>
            </li>`
          )
          .join('\n')}
      </ul>
    </section>`
    : '';

  const routesHtml = page.featuredRoutes.length
    ? `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
      <h2 style="font-size:22px;font-weight:800;margin:0 0 14px;color:#171318;">Key Commercial Highway Corridors</h2>
      <ul style="list-style:none;padding:0;margin:0;">
        ${page.featuredRoutes
          .map((r) => {
            const routeHref = r.corridorSlug ? `${cleanBase}/corridors/${encodeURIComponent(r.corridorSlug)}` : `${cleanBase}/corridors`;
            return `<li style="border-bottom:1px solid #f1f5f9;padding:10px 0;">
              <a href="${routeHref}" style="font-weight:700;color:#171318;text-decoration:none;">${escapeHtml(r.origin)} to ${escapeHtml(r.destination)} (${r.distanceKm} km via ${escapeHtml(r.highway)})</a>
              <p style="margin:4px 0 0;font-size:13px;color:#4b5563;">Typical cargo: ${escapeHtml(r.typicalCargo)}. Suitable trucks: ${escapeHtml(r.suitableVehicles.join(', '))}.</p>
            </li>`;
          })
          .join('\n')}
      </ul>
    </section>`
    : '';

  const faqsHtml = page.faqs.length
    ? `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
      <h2 style="font-size:22px;font-weight:800;margin:0 0 14px;color:#171318;">Frequently Asked Questions</h2>
      <dl style="margin:0;">
        ${page.faqs
          .map(
            (faq) => `<div style="border-bottom:1px solid #f1f5f9;padding:12px 0;">
              <dt style="font-weight:700;color:#171318;margin-bottom:6px;">${escapeHtml(faq.question)}</dt>
              <dd style="margin:0;font-size:14px;line-height:1.6;color:#4b5563;">${escapeHtml(faq.answer)}</dd>
            </div>`
          )
          .join('\n')}
      </dl>
    </section>`
    : '';

  const relatedHtml = relatedPages.length
    ? `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
      <h2 style="font-size:18px;font-weight:800;margin:0 0 12px;color:#171318;">Related Zuggi Freight &amp; Transport Guides</h2>
      <div style="display:flex;flex-wrap:wrap;gap:12px;">
        ${relatedPages
          .map(
            (rel) => `<a href="${cleanBase}${rel.slug}" style="color:#E83E83;font-weight:700;text-decoration:none;">${escapeHtml(rel.shortLabel)} →</a>`
          )
          .join('\n')}
      </div>
    </section>`
    : '';

  const primaryHref =
    page.audience === 'transporter'
      ? '/partner'
      : page.category === 'industry'
        ? '/online-freight-booking'
        : '/freight';

  const ctaHtml = `<p style="margin:0 0 24px;display:flex;flex-wrap:wrap;gap:14px;">
    <a href="${cleanBase}${primaryHref}" style="background:#E83E83;color:#ffffff;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none;">${escapeHtml(page.primaryCtaLabel)}</a>
    <a href="${cleanBase}${page.secondaryCtaPath}" style="background:#171318;color:#ffffff;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none;">${escapeHtml(page.secondaryCtaLabel)}</a>
  </p>`;

  return renderPrerenderShell(
    page.h1,
    page.heroLead,
    `${ctaHtml}${sectionsHtml}${workflowHtml}${vehiclesHtml}${routesHtml}${faqsHtml}${relatedHtml}`,
    cleanBase
  );
}

function renderNotFoundPrerenderHtml(baseUrl: string, pathname: string): string {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const landingLinks = SEO_LANDING_PAGES.map(
    (p) => `<li style="margin-bottom:8px;"><a href="${cleanBase}${p.slug}" style="color:#E83E83;font-weight:700;text-decoration:none;">${escapeHtml(p.shortLabel)}</a></li>`
  ).join('\n');

  const bodyHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
    <p style="margin:0 0 16px;font-size:15px;color:#4b5563;">The requested path <code>${escapeHtml(pathname)}</code> does not exist on Zuggi.in. Use the verified commercial freight pages below:</p>
    <p style="margin:0 0 20px;display:flex;gap:14px;flex-wrap:wrap;">
      <a href="${cleanBase}/" style="background:#E83E83;color:#ffffff;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none;">Go to Zuggi Home</a>
      <a href="${cleanBase}/freight" style="background:#171318;color:#ffffff;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none;">Browse Live Freight</a>
    </p>
    <h2 style="font-size:18px;font-weight:800;margin:0 0 10px;color:#171318;">Commercial Transport &amp; Freight Guides</h2>
    <ul style="list-style:none;padding:0;margin:0;">${landingLinks}</ul>
  </section>`;

  return renderPrerenderShell(
    'Page Not Found (404)',
    'The page you requested could not be found on Zuggi Commercial Freight.',
    bodyHtml,
    cleanBase
  );
}

export function buildCityHubJsonLd(baseUrl: string, cityHub: SeoCityHub): Record<string, any> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const canonicalUrl = `${cleanBase}${cityHub.path}`;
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
        isPartOf: { '@id': `${cleanBase}/#website` },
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
          '@id': `${cleanBase}/#organization`,
          name: 'Zuggi',
          url: `${cleanBase}/`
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
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
          { '@type': 'ListItem', position: 2, name: `${cityHub.city} Truck Booking`, item: canonicalUrl }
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

function renderCityHubPrerenderHtml(baseUrl: string, cityHub: SeoCityHub): string {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const vehicles = getCityVehicles(cityHub.fleetIds);
  const relatedCities = cityHub.relatedCitySlugs
    .map((slug) => SEO_LOCATION_BY_SLUG[slug])
    .filter((c): c is SeoCityHub => Boolean(c));

  const ctaHtml = `<p style="margin:0 0 24px;display:flex;flex-wrap:wrap;gap:14px;">
    <a href="${cleanBase}/online-freight-booking" style="background:#E83E83;color:#ffffff;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none;">${escapeHtml(cityHub.primaryCtaLabel)}</a>
    <a href="${cleanBase}/tools/freight-calculator" style="background:#171318;color:#ffffff;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none;">Check Live Freight Rates</a>
  </p>`;

  const pickupZonesHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
    <h2 style="font-size:22px;font-weight:800;margin:0 0 12px;color:#171318;">Key Industrial &amp; Commercial Pickup Zones in ${escapeHtml(cityHub.city)}</h2>
    <ul style="list-style:none;padding:0;margin:0;">
      ${cityHub.pickupZones
        .map(
          (z) => `<li style="border-bottom:1px solid #f1f5f9;padding:10px 0;">
            <strong style="color:#171318;">${escapeHtml(z.name)}</strong> <span style="color:#E83E83;font-size:12px;font-weight:700;">(${escapeHtml(z.focus)})</span>
            <p style="margin:4px 0 0;font-size:13px;color:#4b5563;">Typical cargo: ${escapeHtml(z.typicalCargo)}</p>
          </li>`
        )
        .join('\n')}
    </ul>
  </section>`;

  const outboundRoutesHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
    <h2 style="font-size:22px;font-weight:800;margin:0 0 12px;color:#171318;">Top Outbound Highway Corridors from ${escapeHtml(cityHub.city)}</h2>
    <ul style="list-style:none;padding:0;margin:0;">
      ${cityHub.outboundRoutes
        .map(
          (r) => `<li style="border-bottom:1px solid #f1f5f9;padding:10px 0;">
            <a href="${cleanBase}/corridors/${encodeURIComponent(r.corridorSlug)}" style="font-weight:700;color:#171318;text-decoration:none;">${escapeHtml(cityHub.city)} to ${escapeHtml(r.destination)} (${r.distanceKm} km via ${escapeHtml(r.highway)})</a>
            <p style="margin:4px 0 0;font-size:13px;color:#4b5563;">Transit: ${escapeHtml(r.transitHours)} · Starting from ${escapeHtml(formatInr(r.startingFareInr))} · Cargo: ${escapeHtml(r.typicalCargo)}</p>
          </li>`
        )
        .join('\n')}
    </ul>
  </section>`;

  const fleetHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
    <h2 style="font-size:22px;font-weight:800;margin:0 0 12px;color:#171318;">Available Local Truck Fleet in ${escapeHtml(cityHub.city)}</h2>
    <ul style="list-style:none;padding:0;margin:0;">
      ${vehicles
        .map(
          (v) => `<li style="border-bottom:1px solid #f1f5f9;padding:10px 0;">
            <a href="${cleanBase}/fleet/${encodeURIComponent(v.id)}" style="font-weight:700;color:#171318;text-decoration:none;">${escapeHtml(v.name)} (${v.capacityTonnes} MT · ${escapeHtml(v.dimensions)})</a>
            <p style="margin:4px 0 0;font-size:13px;color:#4b5563;">Base rate ₹${v.basePricePerKm}/km · Ideal for: ${escapeHtml(v.idealFor)}</p>
          </li>`
        )
        .join('\n')}
    </ul>
  </section>`;

  const faqsHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
    <h2 style="font-size:22px;font-weight:800;margin:0 0 14px;color:#171318;">Frequently Asked Questions — Truck Booking in ${escapeHtml(cityHub.city)}</h2>
    <dl style="margin:0;">
      ${cityHub.faqs
        .map(
          (faq) => `<div style="border-bottom:1px solid #f1f5f9;padding:12px 0;">
            <dt style="font-weight:700;color:#171318;margin-bottom:6px;">${escapeHtml(faq.question)}</dt>
            <dd style="margin:0;font-size:14px;line-height:1.6;color:#4b5563;">${escapeHtml(faq.answer)}</dd>
          </div>`
        )
        .join('\n')}
    </dl>
  </section>`;

  const relatedHtml = relatedCities.length
    ? `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:20px;margin-bottom:20px;">
        <h2 style="font-size:18px;font-weight:800;margin:0 0 10px;color:#171318;">Nearby Northeast City Transport Hubs</h2>
        <p style="margin:0;line-height:1.8;font-size:14px;">${relatedCities
          .map((c) => `<a href="${cleanBase}${c.path}" style="color:#E83E83;font-weight:700;text-decoration:none;">Truck Booking in ${escapeHtml(c.city)}</a>`)
          .join(' · ')}</p>
      </section>`
    : '';

  return renderPrerenderShell(
    cityHub.h1,
    cityHub.heroLead,
    `${ctaHtml}${pickupZonesHtml}${outboundRoutesHtml}${fleetHtml}${faqsHtml}${relatedHtml}`,
    cleanBase
  );
}

export function buildGuidesIndexJsonLd(baseUrl: string, indexPath: '/guides' | '/guide' = '/guides'): Record<string, any> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const canonicalUrl = `${cleanBase}${indexPath}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${canonicalUrl}#collection`,
        url: canonicalUrl,
        name:
          indexPath === '/guide'
            ? 'Logistics Guide & Freight Playbooks — Assam & Northeast | Zuggi'
            : 'Logistics Knowledge Hub & Freight Guides — Assam & Northeast India | Zuggi',
        description:
          'Practical B2B freight guides for shippers and transporters across Assam and Northeast India covering 2026 E-Way Bill rules, GTA GST (5% RCM vs 12% FCM), truck dimensions, and freight cost optimization.',
        inLanguage: 'en-IN',
        isPartOf: { '@id': `${cleanBase}/#website` },
        breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` }
      },
      {
        '@type': 'ItemList',
        '@id': `${canonicalUrl}#list`,
        name: 'Zuggi B2B Logistics Guides',
        numberOfItems: SEO_GUIDES.length,
        itemListElement: SEO_GUIDES.map((guide, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: guide.h1,
          url: `${cleanBase}${guide.path}`
        }))
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
          { '@type': 'ListItem', position: 2, name: 'Logistics Guides', item: canonicalUrl }
        ]
      }
    ]
  };
}

function renderGuidesIndexPrerenderHtml(baseUrl: string, indexPath: '/guides' | '/guide' = '/guides'): string {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const guideBasePrefix = indexPath === '/guide' ? '/guide/' : '/guides/';
  const guidesHtml = SEO_GUIDES.map(
    (g) => `<article style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:22px;margin-bottom:16px;">
      <p style="font-size:12px;font-weight:700;color:#E83E83;margin:0 0 6px;">${escapeHtml(g.category)} · ${escapeHtml(g.readTime)}</p>
      <h2 style="font-size:20px;font-weight:800;margin:0 0 8px;"><a href="${cleanBase}${guideBasePrefix}${escapeHtml(g.slug)}" style="color:#171318;text-decoration:none;">${escapeHtml(g.h1)}</a></h2>
      <p style="font-size:14px;line-height:1.6;color:#4b5563;margin:0 0 10px;">${escapeHtml(g.summary)}</p>
      <a href="${cleanBase}${guideBasePrefix}${escapeHtml(g.slug)}" style="font-size:13px;font-weight:700;color:#E83E83;text-decoration:none;">Read Complete Guide →</a>
    </article>`
  ).join('\n');

  const toolsHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:22px;margin-bottom:18px;">
    <h2 style="font-size:18px;font-weight:800;margin:0 0 10px;color:#171318;">Free No-Login Logistics Tools by Zuggi</h2>
    <p style="margin:0;line-height:1.8;font-size:14px;">
      <a href="${cleanBase}/tools/free-bilty-maker" style="color:#E83E83;font-weight:700;text-decoration:none;">Free Online Bilty / LR Maker (PDF)</a> ·
      <a href="${cleanBase}/tools/gst-freight-invoice" style="color:#E83E83;font-weight:700;text-decoration:none;">Free GST Freight Invoice Generator (RCM &amp; FCM)</a> ·
      <a href="${cleanBase}/tools/freight-calculator" style="color:#E83E83;font-weight:700;text-decoration:none;">Truck Freight Rate &amp; Load Calculator</a>
    </p>
  </section>`;

  const citiesHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:22px;">
    <h2 style="font-size:18px;font-weight:800;margin:0 0 10px;color:#171318;">Northeast City Transport Hubs</h2>
    <p style="margin:0;line-height:1.8;font-size:14px;">${SEO_LOCATIONS.map(
      (c) => `<a href="${cleanBase}${c.path}" style="color:#171318;font-weight:700;text-decoration:none;">Truck Booking in ${escapeHtml(c.city)}</a>`
    ).join(' · ')}</p>
  </section>`;

  return renderPrerenderShell(
    'Logistics Knowledge Hub — B2B Freight Guides for Assam & Northeast India',
    'Actionable 2026 compliance guides, GST transport billing rules, Indian truck capacity charts, and freight cost-saving playbooks for shippers, transporters, and fleet owners.',
    `${guidesHtml}${toolsHtml}${citiesHtml}`,
    cleanBase
  );
}

export function buildGuideArticleJsonLd(
  baseUrl: string,
  guide: SeoGuideArticle,
  canonicalPathOverride?: string
): Record<string, any> {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const canonicalUrl = `${cleanBase}${canonicalPathOverride || guide.path}`;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${canonicalUrl}#article`,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': canonicalUrl
        },
        headline: guide.h1,
        description: guide.metaDescription,
        image: `${cleanBase}/og-zuggi.jpg`,
        datePublished: guide.datePublished,
        dateModified: guide.dateModified,
        inLanguage: 'en-IN',
        author: {
          '@type': 'Organization',
          name: guide.authorName,
          url: `${cleanBase}/`
        },
        publisher: {
          '@type': 'Organization',
          '@id': `${cleanBase}/#organization`,
          name: 'Zuggi',
          logo: {
            '@type': 'ImageObject',
            url: `${cleanBase}/pwa-512x512.png`
          }
        }
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
          { '@type': 'ListItem', position: 2, name: 'Logistics Guides', item: `${cleanBase}/guides` },
          { '@type': 'ListItem', position: 3, name: guide.shortTitle, item: canonicalUrl }
        ]
      },
      {
        '@type': 'FAQPage',
        '@id': `${canonicalUrl}#faq`,
        mainEntity: guide.faqs.map((faq) => ({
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

function renderGuidePrerenderHtml(baseUrl: string, guide: SeoGuideArticle): string {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const takeawaysHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
    <h2 style="font-size:20px;font-weight:800;margin:0 0 10px;color:#171318;">Key Takeaways</h2>
    <ul style="padding-left:20px;margin:0;line-height:1.65;color:#4b5563;">
      ${guide.keyTakeaways.map((item) => `<li style="margin-bottom:8px;">${escapeHtml(item)}</li>`).join('\n')}
    </ul>
  </section>`;

  const sectionsHtml = guide.sections
    .map((sec) => {
      const paragraphsHtml = sec.paragraphs
        .map((p) => `<p style="font-size:15px;line-height:1.7;color:#4b5563;margin:0 0 12px;">${escapeHtml(p)}</p>`)
        .join('\n');

      const tableHtml = sec.table
        ? `<div style="overflow-x:auto;margin:16px 0;">
            <table style="width:100%;border-collapse:collapse;font-size:13px;text-align:left;">
              <caption style="text-align:left;font-weight:700;margin-bottom:8px;color:#171318;">${escapeHtml(sec.table.caption)}</caption>
              <thead>
                <tr style="border-bottom:2px solid #e5e7eb;color:#171318;">
                  ${sec.table.headers.map((h) => `<th style="padding:10px 8px;">${escapeHtml(h)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${sec.table.rows
                  .map(
                    (row) => `<tr style="border-bottom:1px solid #f1f5f9;">${row
                      .map((cell) => `<td style="padding:10px 8px;color:#374151;">${escapeHtml(cell)}</td>`)
                      .join('')}</tr>`
                  )
                  .join('\n')}
              </tbody>
            </table>
          </div>`
        : '';

      const checklistHtml = sec.checklist?.length
        ? `<ul style="padding-left:20px;margin:14px 0;line-height:1.65;color:#374151;">
            ${sec.checklist.map((item) => `<li style="margin-bottom:6px;">${escapeHtml(item)}</li>`).join('\n')}
          </ul>`
        : '';

      const toolHtml = sec.toolLink
        ? `<p style="margin:14px 0 0;padding:12px 14px;background:#fff0f6;border:1px solid #f9c8dc;border-radius:12px;font-size:14px;">
            <strong style="color:#171318;">${escapeHtml(sec.toolLink.title)}:</strong> ${escapeHtml(sec.toolLink.description)} —
            <a href="${cleanBase}${sec.toolLink.href}" style="color:#E83E83;font-weight:700;text-decoration:none;">${escapeHtml(sec.toolLink.label)} →</a>
          </p>`
        : '';

      return `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
        <h2 style="font-size:22px;font-weight:800;margin:0 0 12px;color:#171318;">${escapeHtml(sec.heading)}</h2>
        ${paragraphsHtml}
        ${tableHtml}
        ${checklistHtml}
        ${toolHtml}
      </section>`;
    })
    .join('\n');

  const allToolsStripHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:22px;margin-bottom:20px;">
    <h2 style="font-size:18px;font-weight:800;margin:0 0 10px;color:#171318;">Free Zuggi Logistics Tools Mentioned in This Guide</h2>
    <p style="margin:0;line-height:1.8;font-size:14px;">
      <a href="${cleanBase}/tools/free-bilty-maker" style="color:#E83E83;font-weight:700;text-decoration:none;">Online Bilty / LR Maker (PDF)</a> ·
      <a href="${cleanBase}/tools/gst-freight-invoice" style="color:#E83E83;font-weight:700;text-decoration:none;">GST Freight Invoice Generator (RCM &amp; FCM)</a> ·
      <a href="${cleanBase}/tools/freight-calculator" style="color:#E83E83;font-weight:700;text-decoration:none;">Truck Load &amp; Freight Cost Calculator</a>
    </p>
  </section>`;

  const faqsHtml = `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:20px;">
    <h2 style="font-size:22px;font-weight:800;margin:0 0 14px;color:#171318;">Frequently Asked Questions</h2>
    <dl style="margin:0;">
      ${guide.faqs
        .map(
          (faq) => `<div style="border-bottom:1px solid #f1f5f9;padding:12px 0;">
            <dt style="font-weight:700;color:#171318;margin-bottom:6px;">${escapeHtml(faq.question)}</dt>
            <dd style="margin:0;font-size:14px;line-height:1.65;color:#4b5563;">${escapeHtml(faq.answer)}</dd>
          </div>`
        )
        .join('\n')}
    </dl>
  </section>`;

  const relatedGuides = guide.relatedGuideSlugs
    .map((slug) => SEO_GUIDE_BY_SLUG[slug])
    .filter((g): g is SeoGuideArticle => Boolean(g));
  const relatedHtml = relatedGuides.length
    ? `<section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:20px;margin-bottom:20px;">
        <h2 style="font-size:18px;font-weight:800;margin:0 0 10px;color:#171318;">More Logistics Guides</h2>
        <p style="margin:0;line-height:1.8;font-size:14px;">${relatedGuides
          .map((g) => `<a href="${cleanBase}${g.path}" style="color:#E83E83;font-weight:700;text-decoration:none;">${escapeHtml(g.shortTitle)}</a>`)
          .join(' · ')} · <a href="${cleanBase}/guides" style="color:#171318;font-weight:700;text-decoration:none;">All Guides →</a></p>
      </section>`
    : '';

  return renderPrerenderShell(
    guide.h1,
    guide.summary,
    `${takeawaysHtml}${sectionsHtml}${allToolsStripHtml}${faqsHtml}${relatedHtml}`,
    cleanBase
  );
}

export function renderPrerenderShell(title: string, subtitle: string, bodyHtml: string, baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const footerGuideLinks = [...REGIONAL_SEO_LANDING_PAGES, ...SUPPLY_SEO_LANDING_PAGES]
    .map(
      (p) => `<a href="${cleanBase}${p.slug}" style="color:#f4a7c5;text-decoration:none;">${escapeHtml(p.shortLabel)}</a>`
    )
    .join(' · ');
  const footerIndustryLinks = INDUSTRY_SEO_LANDING_PAGES.map(
    (p) => `<a href="${cleanBase}${p.slug}" style="color:#f4a7c5;text-decoration:none;">${escapeHtml(p.shortLabel)}</a>`
  ).join(' · ');
  const footerCityHubLinks = SEO_LOCATIONS.map(
    (c) => `<a href="${cleanBase}${c.path}" style="color:#f4a7c5;text-decoration:none;">${escapeHtml(c.city)}</a>`
  ).join(' · ');
  const footerKnowledgeGuideLinks = [
    `<a href="${cleanBase}/guides" style="color:#f4a7c5;text-decoration:none;">Knowledge Hub</a>`,
    ...SEO_GUIDES.map(
      (g) => `<a href="${cleanBase}${g.path}" style="color:#f4a7c5;text-decoration:none;">${escapeHtml(g.shortTitle)}</a>`
    )
  ].join(' · ');

  return `<div class="zuggi-ssr-shell" style="font-family:'Plus Jakarta Sans',system-ui,-apple-system,sans-serif;color:#171318;background:#F8F6F8;min-height:100vh;">
    <header style="background:#171318;border-bottom:1px solid #2b252d;padding:16px 24px;">
      <div style="max-width:1120px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
        <a href="${cleanBase}/" style="font-size:20px;font-weight:800;color:#ffffff;text-decoration:none;">Zuggi</a>
        <nav aria-label="Primary Navigation" style="display:flex;gap:18px;font-size:14px;font-weight:600;flex-wrap:wrap;">
          <a href="${cleanBase}/corridors" style="color:#d6cfd8;text-decoration:none;">Corridors</a>
          <a href="${cleanBase}/locations/dibrugarh" style="color:#d6cfd8;text-decoration:none;">City Hubs</a>
          <a href="${cleanBase}/fleet" style="color:#d6cfd8;text-decoration:none;">Fleet Network</a>
          <a href="${cleanBase}/tools/free-bilty-maker" style="color:#f4a7c5;text-decoration:none;">Free Bilty Generator</a>
          <a href="${cleanBase}/tools/freight-calculator" style="color:#f4a7c5;text-decoration:none;">Freight Calculator</a>
          <a href="${cleanBase}/tools/gst-freight-invoice" style="color:#f4a7c5;text-decoration:none;">GST Invoice Tool</a>
          <a href="${cleanBase}/guides" style="color:#d6cfd8;text-decoration:none;">Guides</a>
          <a href="${cleanBase}/contact" style="color:#d6cfd8;text-decoration:none;">Contact</a>
        </nav>
      </div>
    </header>
    <main style="max-width:1120px;margin:0 auto;padding:36px 24px 64px;">
      <h1 style="font-size:32px;line-height:1.18;font-weight:900;margin:0 0 12px;color:#171318;">${escapeHtml(title)}</h1>
      <p style="font-size:16px;line-height:1.6;color:#4b5563;max-width:780px;margin:0 0 28px;">${escapeHtml(subtitle)}</p>
      ${bodyHtml}
    </main>
    <footer style="background:#171318;color:#c5bcc9;padding:28px 24px;font-size:13px;">
      <div style="max-width:1120px;margin:0 auto;line-height:1.8;">
        <p style="margin:0 0 8px;"><strong style="color:#ffffff;">Zuggi Commercial Goods Transportation</strong> — Guwahati, Assam, India</p>
        <p style="margin:0 0 8px;"><strong style="color:#ffffff;">Free Logistics Tools:</strong> <a href="${cleanBase}/tools/free-bilty-maker" style="color:#f4a7c5;text-decoration:none;">Free Bilty Generator (PDF)</a> · <a href="${cleanBase}/tools/freight-calculator" style="color:#f4a7c5;text-decoration:none;">Freight Calculator</a> · <a href="${cleanBase}/tools/gst-freight-invoice" style="color:#f4a7c5;text-decoration:none;">GST Invoice Tool</a></p>
        <p style="margin:0 0 8px;"><strong style="color:#ffffff;">Northeast City Hubs:</strong> ${footerCityHubLinks}</p>
        <p style="margin:0 0 8px;"><strong style="color:#ffffff;">Logistics Guides:</strong> ${footerKnowledgeGuideLinks}</p>
        <p style="margin:0 0 8px;"><strong style="color:#ffffff;">Industries We Serve:</strong> ${footerIndustryLinks}</p>
        <p style="margin:0 0 8px;"><strong style="color:#ffffff;">Freight &amp; Fleet Guides:</strong> ${footerGuideLinks}</p>
        <p style="margin:0;"><a href="${cleanBase}/privacy" style="color:#d6cfd8;text-decoration:none;">Privacy Policy</a> · <a href="${cleanBase}/terms" style="color:#d6cfd8;text-decoration:none;">Terms &amp; Conditions</a> · <a href="${cleanBase}/refund-policy" style="color:#d6cfd8;text-decoration:none;">Refund Policy</a></p>
      </div>
    </footer>
  </div>`;
}

export function resolveRouteSeo(
  rawPathname: string,
  baseUrl: string,
  listings: PublicFreightListing[] = PUBLIC_SEED_FREIGHT_LISTINGS
): ResolvedRouteSeo {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const pathname = (rawPathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
  const normalizedPathname = pathname.toLowerCase();
  const defaultImage = `${cleanBase}/og-banner.png`;

  // 0a. Free Logistics Tools (/tools/free-bilty-maker, /tools/freight-calculator, /tools/gst-freight-invoice)
  if (normalizedPathname === '/tools/free-bilty-maker') {
    const canonicalUrl = `${cleanBase}/tools/free-bilty-maker`;
    const title = 'Free Online Bilty / LR Maker PDF – Instant Lorry Receipt Generator | Zuggi';
    const description =
      'Create, preview, and download clean PDF Bilty / Lorry Receipts (LR) online for free with no login. Built for Indian transporters, truck owners & shippers with GSTIN fields.';

    const faqsHtml = BILTY_MAKER_FAQS.map(
      (faq) => `<div style="border-bottom:1px solid #f1f5f9;padding:12px 0;">
        <dt style="font-weight:700;color:#171318;margin-bottom:6px;">${escapeHtml(faq.question)}</dt>
        <dd style="margin:0;font-size:14px;line-height:1.65;color:#4b5563;">${escapeHtml(faq.answer)}</dd>
      </div>`
    ).join('\n');

    const bodyHtml = `<section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
      <h2 style="font-size:20px;font-weight:800;margin:0 0 10px;color:#171318;">Generate &amp; Print Commercial Lorry Receipts (LR / Bilty) Free</h2>
      <p style="margin:0 0 12px;color:#4b5563;line-height:1.65;">Enter Transporter Name, LR Number, Dispatch Date, Commercial Vehicle Number, Origin &amp; Destination City, Consignor &amp; Consignee Name/GSTIN, Material Description, Weight, and Freight Amount to preview and print or save a clean A4 PDF Bilty with no login required.</p>
      <p style="margin:0;"><strong style="color:#171318;">Need a verified truck for this load?</strong> Book on Zuggi with direct transporter pricing &amp; direct driver payment on POD — <a href="${cleanBase}/online-freight-booking" style="color:#E83E83;font-weight:700;">Book a Verified Truck →</a></p>
    </section>
    <section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
      <h2 style="font-size:20px;font-weight:800;margin:0 0 12px;color:#171318;">Frequently Asked Questions — Online Bilty / LR Maker</h2>
      <dl style="margin:0;">${faqsHtml}</dl>
    </section>`;

    return {
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      httpStatus: 200,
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
            description,
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'INR'
            },
            provider: { '@id': `${cleanBase}/#organization` }
          },
          {
            '@type': 'BreadcrumbList',
            '@id': `${canonicalUrl}#breadcrumb`,
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
              { '@type': 'ListItem', position: 2, name: 'Free Bilty / LR Maker', item: canonicalUrl }
            ]
          },
          {
            '@type': 'FAQPage',
            '@id': `${canonicalUrl}#faq`,
            mainEntity: BILTY_MAKER_FAQS.map((faq) => ({
              '@type': 'Question',
              name: faq.question,
              acceptedAnswer: { '@type': 'Answer', text: faq.answer }
            }))
          }
        ]
      },
      prerenderHtml: renderPrerenderShell(
        'Free Online Bilty / LR Maker PDF — Instant Lorry Receipt Generator',
        description,
        bodyHtml,
        cleanBase
      )
    };
  }

  if (normalizedPathname === '/tools/freight-calculator') {
    const canonicalUrl = `${cleanBase}/tools/freight-calculator`;
    const title = 'Truck Freight Rate & Load Calculator Northeast India – Instant Fare | Zuggi';
    const description =
      'Calculate instant truck freight rates, highway distance, transit time, and ideal vehicle size across Assam & Northeast India. Compare Tata Ace, Bolero, Eicher 14ft/17ft, 20ft & 32ft container fares.';

    const faqsHtml = FREIGHT_CALCULATOR_FAQS.map(
      (faq) => `<div style="border-bottom:1px solid #f1f5f9;padding:12px 0;">
        <dt style="font-weight:700;color:#171318;margin-bottom:6px;">${escapeHtml(faq.question)}</dt>
        <dd style="margin:0;font-size:14px;line-height:1.65;color:#4b5563;">${escapeHtml(faq.answer)}</dd>
      </div>`
    ).join('\n');

    const bodyHtml = `<section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
      <h2 style="font-size:20px;font-weight:800;margin:0 0 10px;color:#171318;">Instant Truck Selector &amp; Freight Fare Estimator for Northeast India</h2>
      <p style="margin:0 0 12px;color:#4b5563;line-height:1.65;">Select Origin City, Destination City, and Cargo Weight (in kg or metric tons) to receive instant truck recommendations across Tata Ace (850 kg), Bolero Pickup (1.3T), Eicher 14ft (4T), Eicher 17ft (6.5T), 20ft Heavy Truck (10T), and 32ft Container (15T), along with estimated distance, transit time, and indicative fare ranges.</p>
      <p style="margin:0;"><a href="${cleanBase}/online-freight-booking" style="color:#E83E83;font-weight:700;">Book This Truck on Zuggi (Direct Transporter Rates) →</a></p>
    </section>
    <section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
      <h2 style="font-size:20px;font-weight:800;margin:0 0 12px;color:#171318;">Frequently Asked Questions — Northeast India Freight Calculator</h2>
      <dl style="margin:0;">${faqsHtml}</dl>
    </section>`;

    return {
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      httpStatus: 200,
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
            description,
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'INR'
            },
            provider: { '@id': `${cleanBase}/#organization` }
          },
          {
            '@type': 'BreadcrumbList',
            '@id': `${canonicalUrl}#breadcrumb`,
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
              { '@type': 'ListItem', position: 2, name: 'Truck Freight Calculator', item: canonicalUrl }
            ]
          },
          {
            '@type': 'FAQPage',
            '@id': `${canonicalUrl}#faq`,
            mainEntity: FREIGHT_CALCULATOR_FAQS.map((faq) => ({
              '@type': 'Question',
              name: faq.question,
              acceptedAnswer: { '@type': 'Answer', text: faq.answer }
            }))
          }
        ]
      },
      prerenderHtml: renderPrerenderShell(
        'Truck Freight Rate & Load Calculator — Assam & Northeast India',
        description,
        bodyHtml,
        cleanBase
      )
    };
  }

  if (normalizedPathname === '/tools/gst-freight-invoice') {
    const canonicalUrl = `${cleanBase}/tools/gst-freight-invoice`;
    const title = 'Free GST Freight Invoice Generator for Transporters – RCM & FCM PDF | Zuggi';
    const description =
      'Generate & download clean PDF GST Freight Invoices / Transport Bills online for free with no login. Supports GTA RCM (5%), FCM (5% & 12% CGST/SGST/IGST), SAC 996511, LR & Vehicle No.';

    const faqsHtml = GST_INVOICE_FAQS.map(
      (faq) => `<div style="border-bottom:1px solid #f1f5f9;padding:12px 0;">
        <dt style="font-weight:700;color:#171318;margin-bottom:6px;">${escapeHtml(faq.question)}</dt>
        <dd style="margin:0;font-size:14px;line-height:1.65;color:#4b5563;">${escapeHtml(faq.answer)}</dd>
      </div>`
    ).join('\n');

    const bodyHtml = `<section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
      <h2 style="font-size:20px;font-weight:800;margin:0 0 10px;color:#171318;">Instant GST Freight Invoice &amp; GTA Transport Bill Generator (RCM &amp; FCM)</h2>
      <p style="margin:0 0 12px;color:#4b5563;line-height:1.65;">Create GST-compliant Goods Transport Agency (GTA) freight invoices online in seconds without login. Toggle between Reverse Charge Mechanism (RCM 5%) and Forward Charge Mechanism (FCM 5% or 12% with CGST+SGST / IGST), auto-fill SAC Code 996511, Consignor/Consignee GSTIN, LR Number, Vehicle Number, and print or save a clean A4 PDF Tax Invoice.</p>
      <p style="margin:0;"><strong style="color:#171318;">Need a verified truck or daily commercial loads?</strong> Book on Zuggi with transparent direct pricing &amp; direct driver payment on POD — <a href="${cleanBase}/online-freight-booking" style="color:#E83E83;font-weight:700;">Book a Verified Truck →</a></p>
    </section>
    <section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
      <h2 style="font-size:20px;font-weight:800;margin:0 0 12px;color:#171318;">Frequently Asked Questions — GST Freight Invoice Generator (RCM &amp; FCM)</h2>
      <dl style="margin:0;">${faqsHtml}</dl>
    </section>`;

    return {
      title,
      description,
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      httpStatus: 200,
      jsonLd: {
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'SoftwareApplication',
            '@id': `${canonicalUrl}#software`,
            name: 'Zuggi Free GST Freight Invoice Generator for Transporters (RCM & FCM)',
            applicationCategory: 'BusinessApplication',
            operatingSystem: 'All',
            url: canonicalUrl,
            description,
            offers: {
              '@type': 'Offer',
              price: '0',
              priceCurrency: 'INR'
            },
            provider: { '@id': `${cleanBase}/#organization` }
          },
          {
            '@type': 'BreadcrumbList',
            '@id': `${canonicalUrl}#breadcrumb`,
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Home', item: `${cleanBase}/` },
              { '@type': 'ListItem', position: 2, name: 'GST Freight Invoice Generator', item: canonicalUrl }
            ]
          },
          {
            '@type': 'FAQPage',
            '@id': `${canonicalUrl}#faq`,
            mainEntity: GST_INVOICE_FAQS.map((faq) => ({
              '@type': 'Question',
              name: faq.question,
              acceptedAnswer: { '@type': 'Answer', text: faq.answer }
            }))
          }
        ]
      },
      prerenderHtml: renderPrerenderShell(
        'Free GST Freight Invoice Generator for Transporters — RCM & FCM PDF',
        description,
        bodyHtml,
        cleanBase
      )
    };
  }

  // 0b. Northeast City Transport Hub Pages (/locations/*)
  if (normalizedPathname.startsWith('/locations/')) {
    const cityHub = findSeoLocation(normalizedPathname);
    if (cityHub) {
      return {
        title: cityHub.seoTitle,
        description: cityHub.metaDescription,
        canonicalUrl: `${cleanBase}${cityHub.path}`,
        ogType: 'website',
        ogImage: defaultImage,
        robots: 'index, follow, max-image-preview:large, max-snippet:-1',
        jsonLd: buildCityHubJsonLd(cleanBase, cityHub),
        prerenderHtml: renderCityHubPrerenderHtml(cleanBase, cityHub),
        httpStatus: 200
      };
    }

    return {
      title: 'City Transport Hub Not Found (404) | Zuggi Freight',
      description: 'The requested city transport hub was not found. Browse Zuggi city hubs across Dibrugarh, Silchar, Jorhat, Agartala, Dimapur, Tinsukia, Tezpur & Shillong.',
      canonicalUrl: '',
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'noindex, follow',
      jsonLd: null,
      httpStatus: 404,
      prerenderHtml: renderNotFoundPrerenderHtml(cleanBase, pathname)
    };
  }

  // 0c. Logistics Knowledge Hub (/guide, /guides) & High-Search B2B Guides (/guide/*, /guides/*)
  if (normalizedPathname === '/guide' || normalizedPathname === '/guides') {
    const indexPath: '/guide' | '/guides' = normalizedPathname === '/guide' ? '/guide' : '/guides';
    const canonicalUrl = `${cleanBase}${indexPath}`;
    return {
      title:
        indexPath === '/guide'
          ? 'Logistics Guide & Freight Playbooks — Assam & Northeast | Zuggi'
          : 'Logistics Knowledge Hub & Freight Guides — Assam & Northeast India | Zuggi',
      description:
        indexPath === '/guide'
          ? 'Step-by-step logistics guides for Guwahati & Northeast India shippers and fleet owners covering 2026 E-Way Bill limits, GTA GST (RCM vs FCM), truck dimensions, and direct booking.'
          : 'Practical B2B freight guides for shippers and transporters across Assam and Northeast India covering 2026 E-Way Bill rules, GTA GST (5% RCM vs 12% FCM), truck dimensions, and freight cost optimization.',
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      jsonLd: buildGuidesIndexJsonLd(cleanBase, indexPath),
      prerenderHtml: renderGuidesIndexPrerenderHtml(cleanBase, indexPath),
      httpStatus: 200
    };
  }

  if (normalizedPathname.startsWith('/guide/') || normalizedPathname.startsWith('/guides/')) {
    const guide = findSeoGuide(normalizedPathname);
    if (guide) {
      const routePath = normalizedPathname.startsWith('/guide/') ? `/guide/${guide.slug}` : guide.path;
      return {
        title: guide.seoTitle,
        description: guide.metaDescription,
        canonicalUrl: `${cleanBase}${routePath}`,
        ogType: 'website',
        ogImage: defaultImage,
        robots: 'index, follow, max-image-preview:large, max-snippet:-1',
        jsonLd: buildGuideArticleJsonLd(cleanBase, guide, routePath),
        prerenderHtml: renderGuidePrerenderHtml(cleanBase, guide),
        httpStatus: 200
      };
    }

    return {
      title: 'Logistics Guide Not Found (404) | Zuggi Freight',
      description: 'The requested logistics guide was not found. Visit the Zuggi Logistics Knowledge Hub for 2026 Northeast India compliance, GST, and truck sizing guides.',
      canonicalUrl: '',
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'noindex, follow',
      jsonLd: null,
      httpStatus: 404,
      prerenderHtml: renderNotFoundPrerenderHtml(cleanBase, pathname)
    };
  }

  // 0. Dedicated Regional, Industry & Supply SEO Landing Pages (/book/guwahati + all SEO_LANDING_PAGES)
  const seoLandingPage = findSeoLandingPage(normalizedPathname);
  if (seoLandingPage) {
    const isBookGuwahati = normalizedPathname === '/book/guwahati';
    const canonicalPath = isBookGuwahati ? '/book/guwahati' : seoLandingPage.slug;
    const title = isBookGuwahati
      ? 'Book a Truck in Guwahati | Direct Verified Transporters | Zuggi'
      : seoLandingPage.seoTitle;
    const description = isBookGuwahati
      ? 'Book verified commercial trucks in Guwahati directly from fleet owners with transparent pricing. Compare Tata Ace, Bolero, Eicher 14ft/17ft & 32ft container quotes with live GPS and OTP delivery.'
      : seoLandingPage.metaDescription;

    return {
      title,
      description,
      canonicalUrl: `${cleanBase}${canonicalPath}`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      jsonLd: buildSeoLandingPageJsonLd(cleanBase, seoLandingPage, canonicalPath),
      prerenderHtml: renderSeoLandingPrerenderHtml(cleanBase, seoLandingPage),
      httpStatus: 200
    };
  }

  // 1. Individual freight listing: /freight/:loadId
  const freightDetailMatch = pathname.match(/^\/freight\/([^/]+)$/);
  if (freightDetailMatch) {
    const loadId = decodeURIComponent(freightDetailMatch[1]);
    const listing = listings.find((l) => l.id === loadId);
    const canonicalUrl = `${cleanBase}/freight/${encodeURIComponent(loadId)}`;

    if (!listing) {
      return {
        title: 'Freight Listing Not Found | Zuggi Freight',
        description:
          'This freight listing may have been completed or archived. Browse live commercial truck loads across Assam, Northeast India & Pan-India on Zuggi.',
        canonicalUrl: '',
        ogType: 'website',
        ogImage: defaultImage,
        robots: 'noindex, follow',
        jsonLd: null,
        httpStatus: 404,
        prerenderHtml: renderPrerenderShell(
          'Freight Listing Unavailable',
          'This consignment may have already been fulfilled. Explore active commercial truck loads on Zuggi Freight Exchange.',
          `<p><a href="${cleanBase}/freight" style="color:#E83E83;font-weight:700;">View All Active Freight Listings</a></p>`,
          cleanBase
        )
      };
    }

    const title = `${listing.pickupCity} to ${listing.deliveryCity} Load (${listing.weightKg}kg) | Zuggi`.slice(0, 62);
    const budgetPart = listing.targetBudgetInr > 0 ? ` Est. budget ${formatInr(listing.targetBudgetInr)}.` : '';
    const description = `${listing.goodsCategoryLabel} freight from ${listing.pickupCity} to ${listing.deliveryCity} (${listing.estimatedDistanceKm} km). ${listing.requiredVehicleName} needed.${budgetPart} Bid directly on Zuggi.`.slice(0, 160);

    const bodyHtml = `<article style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
      <p style="font-size:13px;font-weight:700;color:#E83E83;text-transform:uppercase;margin:0 0 8px;">${escapeHtml(formatStatusLabel(listing.status))} · Listing #${escapeHtml(listing.id)}</p>
      <p style="font-size:16px;color:#171318;font-weight:600;margin:0 0 16px;">${escapeHtml(listing.goodsDescription)}</p>
      <dl style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin:0;">
        <div><dt style="font-size:12px;color:#6b7280;">Pickup</dt><dd style="margin:2px 0 0;font-weight:700;">${escapeHtml(listing.pickupCity)}, ${escapeHtml(listing.pickupState)}</dd></div>
        <div><dt style="font-size:12px;color:#6b7280;">Delivery</dt><dd style="margin:2px 0 0;font-weight:700;">${escapeHtml(listing.deliveryCity)}, ${escapeHtml(listing.deliveryState)}</dd></div>
        <div><dt style="font-size:12px;color:#6b7280;">Weight</dt><dd style="margin:2px 0 0;font-weight:700;">${listing.weightKg.toLocaleString('en-IN')} kg</dd></div>
        <div><dt style="font-size:12px;color:#6b7280;">Vehicle Required</dt><dd style="margin:2px 0 0;font-weight:700;">${escapeHtml(listing.requiredVehicleName)}</dd></div>
        <div><dt style="font-size:12px;color:#6b7280;">Distance</dt><dd style="margin:2px 0 0;font-weight:700;">${listing.estimatedDistanceKm} km</dd></div>
        ${listing.targetBudgetInr > 0 ? `<div><dt style="font-size:12px;color:#6b7280;">Target Freight Budget</dt><dd style="margin:2px 0 0;font-weight:700;">${escapeHtml(formatInr(listing.targetBudgetInr))}</dd></div>` : ''}
      </dl>
    </article>
    <p><a href="${cleanBase}/freight" style="color:#E83E83;font-weight:700;">← Browse All Live Freight Listings</a></p>`;

    return {
      title,
      description,
      canonicalUrl,
      ogType: 'product',
      ogImage: defaultImage,
      robots: 'noindex, follow',
      httpStatus: 200,
      jsonLd: buildFreightListingJsonLd(cleanBase, listing),
      prerenderHtml: renderPrerenderShell(
        `${listing.pickupCity} to ${listing.deliveryCity} Commercial Freight Load`,
        description,
        bodyHtml,
        cleanBase
      )
    };
  }

  // 2. Freight Directory: /freight
  if (normalizedPathname === '/freight') {
    const canonicalUrl = `${cleanBase}/freight`;
    const listItems = listings
      .slice(0, 20)
      .map(
        (l) => `<li style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:16px;margin-bottom:12px;">
          <a href="${cleanBase}/freight/${encodeURIComponent(l.id)}" style="font-size:16px;font-weight:800;color:#171318;text-decoration:none;">${escapeHtml(l.pickupCity)} → ${escapeHtml(l.deliveryCity)}: ${l.weightKg.toLocaleString('en-IN')} kg ${escapeHtml(l.goodsCategoryLabel)}</a>
          <p style="margin:6px 0 0;font-size:14px;color:#4b5563;">${escapeHtml(l.goodsDescription)} · ${escapeHtml(l.requiredVehicleName)} · ${l.estimatedDistanceKm} km${l.targetBudgetInr > 0 ? ` · Budget ${escapeHtml(formatInr(l.targetBudgetInr))}` : ''}</p>
        </li>`
      )
      .join('\n');

    return {
      title: 'Live Freight Listings & Truck Loads | Zuggi India',
      description:
        'Browse active commercial truck loads across Assam, Northeast India & Pan-India. Verified transporters quote directly with transparent direct pricing.',
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow',
      httpStatus: 200,
      jsonLd: buildFreightDirectoryJsonLd(cleanBase, listings),
      prerenderHtml: renderPrerenderShell(
        'Live Freight Exchange — Active Commercial Truck Loads',
        'Explore verified full-truckload (FTL) and part-load consignments across Guwahati, Dibrugarh, Shillong, Dimapur, Tezpur, and Pan-India highways.',
        `<ul style="list-style:none;padding:0;margin:0;">${listItems}</ul>`,
        cleanBase
      )
    };
  }

  // 3. Individual Corridor: /corridors/:slug
  const corridorMatch = normalizedPathname.match(/^\/corridors\/([^/]+)$/);
  if (corridorMatch) {
    const slug = decodeURIComponent(corridorMatch[1]).toLowerCase();
    const corridor = SEO_CORRIDORS.find((c) => c.slug === slug);
    const canonicalUrl = `${cleanBase}/corridors/${encodeURIComponent(slug)}`;

    if (corridor) {
      const title = `${corridor.originCity} to ${corridor.destinationCity} Truck Booking & Rates | Zuggi`;
      const description = `Book verified trucks from ${corridor.originCity} to ${corridor.destinationCity} (${corridor.distanceKm} km, ${corridor.transitHours}). Rates from ${formatInr(corridor.startingFareInr)}, live GPS & direct POD payment.`;
      const fareRows = buildCorridorVehicleFares(corridor);
      const faqs = buildCorridorFaqs(corridor);
      const relatedCorridors = SEO_CORRIDORS.filter((c) => c.slug !== corridor.slug).slice(0, 6);

      const fareTableRowsHtml = fareRows
        .map(
          (row) => `<tr style="border-bottom:1px solid #f1f5f9;">
            <td style="padding:12px 10px;font-weight:700;"><a href="${cleanBase}/fleet/${encodeURIComponent(row.vehicleId)}" style="color:#171318;text-decoration:none;">${escapeHtml(row.vehicleName)}</a></td>
            <td style="padding:12px 10px;color:#4b5563;">${escapeHtml(row.capacityLabel)}</td>
            <td style="padding:12px 10px;color:#4b5563;">${escapeHtml(row.dimensions)}</td>
            <td style="padding:12px 10px;font-weight:800;color:#E83E83;white-space:nowrap;">${escapeHtml(formatInr(row.minFareInr))} – ${escapeHtml(formatInr(row.maxFareInr))}</td>
          </tr>`
        )
        .join('\n');

      const faqsHtml = faqs
        .map(
          (faq) => `<div style="border-bottom:1px solid #f1f5f9;padding:14px 0;">
            <dt style="font-weight:700;color:#171318;margin-bottom:6px;">${escapeHtml(faq.question)}</dt>
            <dd style="margin:0;font-size:14px;line-height:1.65;color:#4b5563;">${escapeHtml(faq.answer)}</dd>
          </div>`
        )
        .join('\n');

      const relatedHtml = relatedCorridors
        .map(
          (rel) => `<a href="${cleanBase}/corridors/${encodeURIComponent(rel.slug)}" style="color:#E83E83;font-weight:700;text-decoration:none;">${escapeHtml(rel.originCity)} to ${escapeHtml(rel.destinationCity)} (${rel.distanceKm} km)</a>`
        )
        .join(' · ');

      const bodyHtml = `<section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
        <h2 style="font-size:20px;font-weight:800;margin:0 0 12px;color:#171318;">Route Overview: ${escapeHtml(corridor.originCity)} (${escapeHtml(corridor.originState)}) to ${escapeHtml(corridor.destinationCity)} (${escapeHtml(corridor.destinationState)})</h2>
        <p style="margin:0 0 10px;font-weight:700;">Highway: ${escapeHtml(corridor.highway)} · Distance: ${corridor.distanceKm} km · Estimated Transit: ${escapeHtml(corridor.transitHours)} · Starting Fare: ${escapeHtml(formatInr(corridor.startingFareInr))}</p>
        <p style="margin:0 0 10px;color:#4b5563;"><strong>Common Cargo Types:</strong> ${escapeHtml(corridor.popularCargo)}</p>
        <p style="margin:0 0 10px;color:#4b5563;"><strong>Recommended Commercial Vehicles:</strong> ${escapeHtml(corridor.recommendedVehicles.join(', '))}</p>
        ${corridor.highwayNotes ? `<p style="margin:12px 0 0;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;color:#334155;"><strong>Highway &amp; Dispatch Notes:</strong> ${escapeHtml(corridor.highwayNotes)}</p>` : ''}
      </section>
      <section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
        <h2 style="font-size:20px;font-weight:800;margin:0 0 8px;color:#171318;">${escapeHtml(corridor.originCity)} to ${escapeHtml(corridor.destinationCity)} Vehicle-Wise Indicative Fare Table</h2>
        <p style="margin:0 0 14px;font-size:13px;color:#4b5563;">Indicative full-truckload (FTL) commercial rates for ${corridor.distanceKm} km along ${escapeHtml(corridor.highway)}. Final freight quote is confirmed directly by verified transporters with transparent pricing directly from fleet owners.</p>
        <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:14px;text-align:left;">
            <thead>
              <tr style="border-bottom:2px solid #e5e7eb;color:#171318;">
                <th style="padding:10px;">Vehicle Category</th>
                <th style="padding:10px;">Payload Capacity</th>
                <th style="padding:10px;">Deck Size</th>
                <th style="padding:10px;">Indicative Fare</th>
              </tr>
            </thead>
            <tbody>${fareTableRowsHtml}</tbody>
          </table>
        </div>
      </section>
      <section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
        <h2 style="font-size:20px;font-weight:800;margin:0 0 12px;color:#171318;">Frequently Asked Questions — ${escapeHtml(corridor.originCity)} to ${escapeHtml(corridor.destinationCity)} Transport</h2>
        <dl style="margin:0;">${faqsHtml}</dl>
      </section>
      <section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:20px;margin-bottom:20px;">
        <h2 style="font-size:17px;font-weight:800;margin:0 0 10px;color:#171318;">Other Popular Freight Corridors</h2>
        <p style="margin:0;line-height:1.8;font-size:14px;">${relatedHtml}</p>
      </section>
      <p><a href="${cleanBase}/corridors" style="color:#E83E83;font-weight:700;">← View All ${SEO_CORRIDORS.length} Assam &amp; Northeast Freight Corridors</a></p>`;

      return {
        title,
        description,
        canonicalUrl,
        ogType: 'website',
        ogImage: defaultImage,
        robots: 'index, follow, max-image-preview:large, max-snippet:-1',
        jsonLd: buildCorridorJsonLd(cleanBase, corridor),
        httpStatus: 200,
        prerenderHtml: renderPrerenderShell(
          `${corridor.originCity} to ${corridor.destinationCity} Truck Booking & Freight Transport`,
          description,
          bodyHtml,
          cleanBase
        )
      };
    }

    return {
      title: 'Freight Corridor Not Found (404) | Zuggi Freight',
      description: 'The requested freight corridor was not found. Browse supported Assam and Northeast India highway corridors on Zuggi.',
      canonicalUrl: '',
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'noindex, follow',
      jsonLd: null,
      httpStatus: 404,
      prerenderHtml: renderNotFoundPrerenderHtml(cleanBase, pathname)
    };
  }

  // 4. Corridors Index: /corridors
  if (normalizedPathname === '/corridors') {
    const canonicalUrl = `${cleanBase}/corridors`;
    const stateOrder = [
      'Assam',
      'Meghalaya',
      'Tripura',
      'Nagaland',
      'Arunachal Pradesh',
      'Manipur',
      'Mizoram',
      'West Bengal'
    ];
    const groupedHtml = stateOrder
      .map((stateName) => {
        const items = SEO_CORRIDORS.filter((c) => c.destinationState === stateName);
        if (items.length === 0) return '';
        const itemsHtml = items
          .map(
            (c) => `<li style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:14px;margin-bottom:10px;">
              <a href="${cleanBase}/corridors/${c.slug}" style="font-weight:800;color:#171318;text-decoration:none;">${escapeHtml(c.originCity)} to ${escapeHtml(c.destinationCity)} (${c.distanceKm} km)</a>
              <span style="display:block;font-size:13px;color:#4b5563;margin-top:4px;">${escapeHtml(c.highway)} · Transit ${escapeHtml(c.transitHours)} · Starting ${escapeHtml(formatInr(c.startingFareInr))}</span>
              <span style="display:block;font-size:12px;color:#6b7280;margin-top:4px;">Cargo: ${escapeHtml(c.popularCargo)}</span>
            </li>`
          )
          .join('\n');
        return `<section style="margin-bottom:24px;">
          <h2 style="font-size:20px;font-weight:800;margin:0 0 12px;color:#171318;">${escapeHtml(stateName)} Freight Corridors</h2>
          <ul style="list-style:none;padding:0;margin:0;">${itemsHtml}</ul>
        </section>`;
      })
      .filter(Boolean)
      .join('\n');

    return {
      title: 'Assam & Northeast Freight Corridors by State | Zuggi',
      description:
        'Browse Assam, Meghalaya, Tripura, Nagaland, Arunachal Pradesh, Manipur, Mizoram, and East India truck corridors with distance, transit time, cargo types, and highway notes.',
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow',
      httpStatus: 200,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Zuggi Commercial Freight Corridors',
        numberOfItems: SEO_CORRIDORS.length,
        itemListElement: SEO_CORRIDORS.map((c, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: `${c.originCity} to ${c.destinationCity} Freight Corridor`,
          url: `${cleanBase}/corridors/${c.slug}`
        }))
      },
      prerenderHtml: renderPrerenderShell(
        'Guwahati & Northeast Freight Corridors — Grouped by State',
        'Direct truck booking with live GPS tracking, OTP delivery confirmation, and transparent rates across NH-27, NH-37, NH-6, and Northeast state highways.',
        groupedHtml,
        cleanBase
      )
    };
  }

  // 5. Individual Vehicle Category: /fleet/:categoryId
  const fleetMatch = normalizedPathname.match(/^\/fleet\/([^/]+)$/);
  if (fleetMatch) {
    const categoryId = decodeURIComponent(fleetMatch[1]).toLowerCase();
    const vehicle = SEO_VEHICLE_CATEGORIES.find((v) => v.id === categoryId);
    const canonicalUrl = `${cleanBase}/fleet/${encodeURIComponent(categoryId)}`;

    if (vehicle) {
      const title = `Hire ${vehicle.name} (${vehicle.capacityTonnes} MT) | Zuggi`.slice(0, 62);
      const description = `Book Parivahan-verified ${vehicle.name} (${vehicle.capacityKg.toLocaleString('en-IN')} kg capacity, ${vehicle.dimensions}). Base fare ₹${vehicle.basePricePerKm}/km. Instant shipper quotes on Zuggi.`.slice(0, 160);

      const bodyHtml = `<section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
        <p style="margin:0 0 10px;"><strong>Payload Capacity:</strong> ${vehicle.capacityKg.toLocaleString('en-IN')} kg (${vehicle.capacityTonnes} MT)</p>
        <p style="margin:0 0 10px;"><strong>Deck Dimensions:</strong> ${escapeHtml(vehicle.dimensions)}</p>
        <p style="margin:0 0 10px;"><strong>Body Options:</strong> ${escapeHtml(vehicle.bodyTypes.join(', '))}</p>
        <p style="margin:0 0 10px;"><strong>Indicative Rate:</strong> ₹${vehicle.basePricePerKm}/km (Min. ${escapeHtml(formatInr(vehicle.minBasePrice))})</p>
        <p style="margin:0;color:#4b5563;"><strong>Ideal For:</strong> ${escapeHtml(vehicle.idealFor)}</p>
      </section>
      <p><a href="${cleanBase}/fleet" style="color:#E83E83;font-weight:700;">← Compare All 10 Vehicle Categories</a></p>`;

      return {
        title,
        description,
        canonicalUrl,
        ogType: 'website',
        ogImage: defaultImage,
        robots: 'index, follow',
        jsonLd: buildVehicleCategoryJsonLd(cleanBase, vehicle),
        httpStatus: 200,
        prerenderHtml: renderPrerenderShell(
          `Book ${vehicle.name} — ${vehicle.capacityTonnes} MT Commercial Truck`,
          description,
          bodyHtml,
          cleanBase
        )
      };
    }

    return {
      title: 'Vehicle Category Not Found (404) | Zuggi Freight',
      description: 'The requested commercial vehicle category was not found. Explore all supported truck categories on Zuggi.',
      canonicalUrl: '',
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'noindex, follow',
      jsonLd: null,
      httpStatus: 404,
      prerenderHtml: renderNotFoundPrerenderHtml(cleanBase, pathname)
    };
  }

  // 6. Fleet Network Index: /fleet
  if (normalizedPathname === '/fleet') {
    const canonicalUrl = `${cleanBase}/fleet`;
    const listHtml = SEO_VEHICLE_CATEGORIES.map(
      (v) => `<li style="background:#fff;border:1px solid #e5e7eb;border-radius:12px;padding:14px;margin-bottom:10px;">
        <a href="${cleanBase}/fleet/${v.id}" style="font-weight:800;color:#171318;text-decoration:none;">${escapeHtml(v.name)} — ${v.capacityTonnes} MT</a>
        <span style="display:block;font-size:13px;color:#4b5563;margin-top:4px;">${escapeHtml(v.dimensions)} · ${escapeHtml(v.idealFor)}</span>
      </li>`
    ).join('\n');

    return {
      title: 'Commercial Truck Categories & Fleet Options | Zuggi',
      description:
        'Explore commercial vehicle categories on Zuggi—3-Wheeler Cargo, Tata Ace, Bolero Pickup, Dost+, Tata 407, Eicher 14ft/17ft, 20ft trucks, 32ft containers & reefers.',
      canonicalUrl,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow',
      httpStatus: 200,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Zuggi Commercial Vehicle Categories',
        numberOfItems: SEO_VEHICLE_CATEGORIES.length,
        itemListElement: SEO_VEHICLE_CATEGORIES.map((v, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: `${v.name} (${v.capacityTonnes} MT)`,
          url: `${cleanBase}/fleet/${v.id}`
        }))
      },
      prerenderHtml: renderPrerenderShell(
        'Commercial Vehicle Categories Supported on Zuggi',
        'Choose from 10 commercial vehicle categories spanning 500 kg pickups to 15 MT multi-axle containers with live GPS tracking.',
        `<ul style="list-style:none;padding:0;margin:0;">${listHtml}</ul>`,
        cleanBase
      )
    };
  }

  // 7. Partner Portal: /partner
  if (normalizedPathname === '/partner') {
    const description =
      'Attach your commercial truck or fleet with Zuggi. Bid directly on verified loads across Assam, Northeast India & Pan-India corridors with transparent direct settlements.';
    const bodyHtml = `<section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
      <h2 style="font-size:20px;font-weight:800;margin:0 0 10px;color:#171318;">Attach Your Commercial Vehicle on Zuggi Partner</h2>
      <p style="margin:0 0 12px;color:#4b5563;line-height:1.65;">Register with your 10-digit mobile number, upload your Driving License, Vehicle RC, Insurance, and Commercial Permit, and quote directly on verified shipper loads across Guwahati, Upper Assam, Barak Valley, Shillong, Dimapur, Agartala, Siliguri, and Kolkata.</p>
      <p style="margin:0;"><a href="${cleanBase}/attach-truck-guwahati" style="color:#E83E83;font-weight:700;">Read Guwahati &amp; Assam Truck Attachment Guide →</a></p>
    </section>`;
    return {
      title: 'Zuggi Partner — Driver & Fleet Owner Freight Portal',
      description,
      canonicalUrl: `${cleanBase}/partner`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: renderPrerenderShell(
        'Zuggi Partner — Driver & Fleet Owner Freight Portal',
        description,
        bodyHtml,
        cleanBase
      )
    };
  }

  // 8. About page: /about
  if (normalizedPathname === '/about') {
    const description =
      'Learn how Zuggi connects commercial shippers directly with transporters across Assam, Northeast India & Pan-India with freight bidding, live GPS & GST billing.';
    const bodyHtml = `<section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
      <h2 style="font-size:20px;font-weight:800;margin:0 0 10px;color:#171318;">Guwahati, Assam Operations Hub — Built for Northeast Trade</h2>
      <p style="margin:0 0 12px;color:#4b5563;line-height:1.65;">Zuggi is a GST and Udyam registered commercial road freight platform headquartered at Beltola, GS Road, Guwahati, Assam. We connect manufacturers, tea estates, FMCG distributors, and builders directly with Parivahan-verified fleet owners and truck drivers across Assam, Meghalaya, Tripura, Nagaland, Arunachal Pradesh, Manipur, Mizoram, and West Bengal.</p>
      <p style="margin:0;"><a href="${cleanBase}/book/guwahati" style="color:#E83E83;font-weight:700;">Book a Truck in Guwahati →</a></p>
    </section>`;
    return {
      title: 'About Zuggi — Commercial Freight Booking & Transport Marketplace',
      description,
      canonicalUrl: `${cleanBase}/about`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: renderPrerenderShell(
        'About Zuggi Commercial Goods Transportation',
        description,
        bodyHtml,
        cleanBase
      )
    };
  }

  // 9. Contact page: /contact
  if (normalizedPathname === '/contact') {
    const description =
      'Reach Zuggi Freight dispatch support in Guwahati, Assam at +91 96789 44132 or support@zuggi.in for shipper bookings, truck attachment, and enterprise logistics.';
    const bodyHtml = `<section style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
      <h2 style="font-size:20px;font-weight:800;margin:0 0 10px;color:#171318;">Guwahati Dispatch &amp; Operations Desk</h2>
      <p style="margin:0 0 10px;color:#4b5563;line-height:1.65;"><strong>Phone / WhatsApp Dispatch:</strong> <a href="tel:+919678944132" style="color:#E83E83;font-weight:700;">+91 96789 44132</a></p>
      <p style="margin:0 0 10px;color:#4b5563;line-height:1.65;"><strong>Email:</strong> <a href="mailto:support@zuggi.in" style="color:#E83E83;font-weight:700;">support@zuggi.in</a></p>
      <p style="margin:0;color:#4b5563;line-height:1.65;"><strong>Operations Office:</strong> Beltola, GS Road, Guwahati, Assam 781028, India</p>
    </section>`;
    return {
      title: 'Contact Zuggi Freight — 24/7 Dispatch & Fleet Desk',
      description,
      canonicalUrl: `${cleanBase}/contact`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: renderPrerenderShell(
        'Contact Zuggi Commercial Freight Desk',
        description,
        bodyHtml,
        cleanBase
      )
    };
  }

  // 9b. Legal Policy Pages
  if (normalizedPathname === '/privacy' || normalizedPathname === '/privacy-policy') {
    const bodyHtml = `<article style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;line-height:1.7;">
      <h2>1. Data Collected &amp; KYC Storage</h2>
      <p>Zuggi Freight (zuggi.in and the Zuggi Partner Android App in.zuggi.partner) collects mobile number (OTP verified), salted scrypt hashed login passcode, driver live selfie, KYC &amp; vehicle compliance documents (Driving License, Vehicle RC, PAN, Bank/UPI details, GSTIN, Insurance, Permit), shipment pickup/delivery details, and Firebase Cloud Messaging (FCM) push tokens strictly to verify partners, dispatch commercial loads, and process settlements.</p>
      <h2>2. Active-Trip GPS Location Tracking Disclosure (Google Play)</h2>
      <p>For assigned drivers and fleet vehicles during active trips only, the Zuggi Partner App collects foreground and background GPS coordinates to share live highway route tracking, ETAs, and 400m/500m pickup-delivery geofence alerts with the shipper. Location tracking starts only when a trip is active and stops automatically once delivery is verified via Receiver Delivery OTP and e-POD upload. Location history is never sold to advertisers or third parties.</p>
      <h2>3. Payments &amp; Data Security</h2>
      <p>All data is transmitted over HTTPS/TLS encryption and stored securely with role-based access controls. Online settlements are processed by RBI-compliant payment partners; Zuggi never stores raw card numbers or UPI PINs.</p>
      <h2>4. Account &amp; Data Deletion</h2>
      <p>Drivers, fleet owners, and shippers can permanently delete their account, profile, uploaded KYC/selfie documents, and FCM push token anytime via <a href="${cleanBase}/account-deletion">${cleanBase}/account-deletion</a>, inside the app under Profile &rarr; Delete My Account, or by emailing <a href="mailto:support@zuggi.in">support@zuggi.in</a> or calling <a href="tel:+919678944132">+91 96789 44132</a>. Office: Beltola, GS Road, Guwahati, Assam 781028, India.</p>
    </article>`;
    return {
      title: 'Privacy Policy | Zuggi & Zuggi Partner - Driver & Fleet App',
      description:
        'Zuggi Privacy Policy covering active-trip GPS location tracking, driver KYC and selfie document storage, FCM push alerts, and account deletion rights.',
      canonicalUrl: `${cleanBase}/privacy-policy`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: renderPrerenderShell(
        'Zuggi — Privacy Policy',
        'How Zuggi protects driver, fleet owner, and shipper data across zuggi.in and the Zuggi Partner Android App (in.zuggi.partner).',
        bodyHtml,
        cleanBase
      )
    };
  }

  if (normalizedPathname === '/terms') {
    const bodyHtml = `<article style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;line-height:1.7;">
      <h2>1. Commercial Freight Marketplace</h2>
      <p>Zuggi connects commercial shippers with Parivahan-verified truck owners, drivers, and fleet operators across Assam, Northeast India, and pan-India routes with direct quotations, live GPS tracking, GST invoicing, and transparent Direct Settlement / To-Pay on Delivery.</p>
      <h2>2. KYC, Permits &amp; Prohibited Cargo</h2>
      <p>Users must complete one-time OTP verification and valid KYC/vehicle compliance checks. Shippers must provide valid GST e-Way bills where applicable. Explosives, narcotics, contraband, and undeclared hazardous materials are strictly prohibited.</p>
      <h2>3. Direct Freight Settlement &amp; Jurisdiction</h2>
      <p>Shippers settle the Total Agreed Freight directly with the assigned partner via Direct Settlement / To-Pay on Delivery upon verified Pickup PIN, Delivery PIN, and e-POD confirmation. Partners remit Zuggi's platform commission via verified UPI settlement. Governed by the laws of India with exclusive jurisdiction in the courts of Guwahati, Assam.</p>
    </article>`;
    return {
      title: 'Terms & Conditions | Zuggi Commercial Goods Transport',
      description:
        'Terms of service for shippers, fleet owners, and drivers using zuggi.in and Zuggi Partner App: bookings, KYC, e-Way bills, direct freight settlement, and liability.',
      canonicalUrl: `${cleanBase}/terms`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: renderPrerenderShell(
        'Zuggi Freight — Terms & Conditions',
        'Commercial platform terms governing freight bookings, vehicle compliance, e-Way bills, and direct settlements on zuggi.in.',
        bodyHtml,
        cleanBase
      )
    };
  }

  if (normalizedPathname === '/refund-policy') {
    const bodyHtml = `<article style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;line-height:1.7;">
      <h2>1. Cancellation Rules</h2>
      <p>100% free cancellation before vehicle assignment. Free cancellation within 30 minutes of assignment before driver dispatch. If cancelled after dispatch, a transparent empty-run compensation may apply as reviewed by Zuggi Operations.</p>
      <h2>2. Direct Settlement &amp; Adjustment Timeline</h2>
      <p>Shippers settle freight directly with the assigned transporter via Direct Settlement / To-Pay on Delivery. Any verified platform commission adjustment or approved refund is processed within 5 to 7 business days to the original UPI or bank account.</p>
      <h2>3. Disputes &amp; Support</h2>
      <p>Shipment disputes are reviewed using GPS telemetry, Pickup/Delivery PIN logs, and e-POD evidence within 48 business hours. Contact <a href="mailto:support@zuggi.in">support@zuggi.in</a> or <a href="tel:+919678944132">+91 96789 44132</a>.</p>
    </article>`;
    return {
      title: 'Cancellation & Refund Policy | Zuggi Commercial Freight',
      description:
        'Zuggi Freight cancellation rules, direct freight settlement terms, dispute review, and verified adjustment timelines.',
      canonicalUrl: `${cleanBase}/refund-policy`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: renderPrerenderShell(
        'Zuggi Freight — Cancellation & Refund Policy',
        'Clear shipper cancellation rules, transporter no-show protection, and dispute review timelines.',
        bodyHtml,
        cleanBase
      )
    };
  }

  if (normalizedPathname === '/delete-account' || normalizedPathname === '/account-deletion') {
    const bodyHtml = `<article style="background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;line-height:1.7;">
      <h2>Delete Your Zuggi / Zuggi Partner Account &amp; Data</h2>
      <p>This page allows registered commercial truck drivers, vehicle owners, fleet partners, and shippers of <strong>Zuggi</strong> and the <strong>Zuggi Partner Android App (in.zuggi.partner)</strong> to permanently delete their account and associated personal data.</p>
      <h2>How to Request Account &amp; Data Deletion</h2>
      <p>1. Open the <strong>Zuggi Partner App</strong> &rarr; tap <strong>Profile</strong> &rarr; tap <strong>Delete My Account</strong>; OR<br/>2. Verify your registered 10-digit mobile number via OTP using the form on this page to immediately revoke sessions and erase your account; OR<br/>3. Email <a href="mailto:support@zuggi.in">support@zuggi.in</a> with subject &ldquo;Account Deletion Request&rdquo; and your registered mobile number.</p>
      <h2>Data Deleted vs. Retained</h2>
      <p><strong>Deleted permanently (immediately online / within 7 working days via email):</strong> Mobile login credentials, passcode hash, name, live driver selfie, uploaded Driving License / RC / PAN KYC documents, vehicle listings, FCM push notification token, and active GPS location records.<br/><strong>Retained strictly as required by Indian law:</strong> Completed GST freight invoices, e-Way bill audit logs, and statutory tax/commission settlement records retained per Indian accounting statutes.</p>
    </article>`;
    return {
      title: 'Account & Data Deletion | Zuggi & Zuggi Partner App',
      description:
        'Request permanent deletion of your Zuggi or Zuggi Partner - Driver & Fleet App (in.zuggi.partner) account, KYC documents, selfie, and personal data.',
      canonicalUrl: `${cleanBase}/account-deletion`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: renderPrerenderShell(
        'Zuggi — Account & Data Deletion Request',
        'Permanent account and personal data deletion portal for Zuggi (zuggi.in) and Zuggi Partner Android App (in.zuggi.partner).',
        bodyHtml,
        cleanBase
      )
    };
  }

  // 10. Private/ephemeral tracking pages should not be indexed
  if (normalizedPathname.startsWith('/track/')) {
    return {
      title: 'Live Driver GPS Telemetry | Zuggi Freight',
      description: 'Real-time commercial trip GPS transmitter for Zuggi verified drivers.',
      canonicalUrl: `${cleanBase}${pathname}`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'noindex, nofollow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: null
    };
  }

  // 10b. Customer Business Dashboard (/business/dashboard)
  if (normalizedPathname === '/business/dashboard' || normalizedPathname.startsWith('/business/')) {
    return {
      title: 'Business Dashboard — Trips, Digital LR & GST Vault | Zuggi Freight',
      description:
        'Manage active commercial shipments, Digital LR, GST tax invoices, and saved warehouse addresses on Zuggi.',
      canonicalUrl: `${cleanBase}/business/dashboard`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'noindex, nofollow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: null
    };
  }

  // 10c. Influencer / Creator Portal (/creator)
  if (normalizedPathname === '/creator') {
    return {
      title: 'Creator & Influencer Portal — Referral Earnings | Zuggi Freight',
      description:
        'Sign in with your creator mobile number to track confirmed referral earnings, 15-day payout schedules, and UPI/bank payout settings on Zuggi.',
      canonicalUrl: `${cleanBase}/creator`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'noindex, nofollow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: null
    };
  }

  // 10d. Operations Admin Panel (/admin, /admin-login, /admin/map/:loadId)
  if (normalizedPathname === '/admin' || normalizedPathname === '/admin-login' || normalizedPathname.startsWith('/admin/map/')) {
    return {
      title: normalizedPathname.startsWith('/admin/map/')
        ? 'Live Load Map — Zuggi Admin Control Tower'
        : 'Operations Admin Panel | Zuggi Freight',
      description:
        'Zuggi Operations Admin Panel for live GPS monitoring, geofence override, KYC & fleet approvals, commission settlements, and influencer program controls.',
      canonicalUrl: `${cleanBase}${pathname}`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'noindex, nofollow',
      httpStatus: 200,
      jsonLd: null,
      prerenderHtml: null
    };
  }

  // 11. Explicit Homepage (/)
  if (normalizedPathname === '/') {
    const featuredCorridorsHtml = SEO_CORRIDORS.slice(0, 8)
      .map(
        (c) =>
          `<li style="margin-bottom:6px;"><a href="${cleanBase}/corridors/${encodeURIComponent(c.slug)}" style="color:#E83E83;font-weight:700;text-decoration:none;">${escapeHtml(c.originCity)} to ${escapeHtml(c.destinationCity)} Truck Booking</a> (${c.distanceKm} km · ${escapeHtml(c.transitHours)})</li>`
      )
      .join('\n');
    const homeBodyHtml = `
      <section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
        <h2 style="font-size:22px;margin:0 0 12px;color:#171318;">Direct Verified Truck Booking &amp; Dispatch</h2>
        <p style="margin:0 0 16px;color:#4b5563;line-height:1.65;">
          Book Tata Ace, Bolero Pickup, Eicher 14ft/17ft, 20ft/24ft trucks, and 32ft SXL/MXL containers directly from Parivahan-verified fleet owners across Guwahati, Assam, Meghalaya, Tripura, Nagaland, Arunachal Pradesh, Manipur, and Mizoram.
        </p>
        <div style="display:flex;gap:12px;flex-wrap:wrap;">
          <a href="${cleanBase}/book/guwahati" style="background:#F97316;color:#ffffff;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none;">Post a Load in Guwahati</a>
          <a href="${cleanBase}/partner" style="background:#171318;color:#ffffff;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none;">Attach Truck</a>
          <a href="${cleanBase}/corridors" style="border:1px solid #d1d5db;color:#171318;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none;">View All Corridors</a>
        </div>
      </section>
      <section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;margin-bottom:24px;">
        <h2 style="font-size:20px;margin:0 0 12px;color:#171318;">Popular Guwahati &amp; Northeast India Freight Corridors</h2>
        <ul style="margin:0;padding-left:20px;line-height:1.7;">${featuredCorridorsHtml}</ul>
      </section>
      <section style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:24px;">
        <h2 style="font-size:20px;margin:0 0 12px;color:#171318;">Free Logistics Tools &amp; Northeast Freight Guides</h2>
        <p style="margin:0;line-height:1.8;">
          <a href="${cleanBase}/tools/free-bilty-maker" style="color:#E83E83;font-weight:700;text-decoration:none;">Free Bilty / LR Generator (PDF)</a> ·
          <a href="${cleanBase}/tools/freight-calculator" style="color:#E83E83;font-weight:700;text-decoration:none;">Truck Freight Cost Calculator</a> ·
          <a href="${cleanBase}/tools/gst-freight-invoice" style="color:#E83E83;font-weight:700;text-decoration:none;">GST Freight Invoice Tool (RCM &amp; FCM)</a> ·
          <a href="${cleanBase}/guide" style="color:#E83E83;font-weight:700;text-decoration:none;">Northeast Logistics Guides</a>
        </p>
      </section>`;

    return {
      title: 'Zuggi | Commercial Truck Booking Across Guwahati & Northeast India',
      description:
        'Book verified trucks directly from transporters across Assam and Northeast India at direct transporter rates with no middleman markup. Live GPS tracking, OTP delivery confirmation, and safe direct payment.',
      canonicalUrl: `${cleanBase}/`,
      ogType: 'website',
      ogImage: defaultImage,
      robots: 'index, follow, max-image-preview:large, max-snippet:-1',
      httpStatus: 200,
      jsonLd: listings.length > 0 ? buildFreightDirectoryJsonLd(cleanBase, listings.slice(0, 10)) : null,
      prerenderHtml: renderPrerenderShell(
        'Commercial Truck Booking Across Guwahati & Northeast India',
        'Book verified trucks directly from transporters across Assam and Northeast India at direct transporter rates with no middleman markup. Live GPS tracking, OTP delivery confirmation, and safe direct payment.',
        homeBodyHtml,
        cleanBase
      )
    };
  }

  // 12. True HTTP 404 Not Found (prevents Soft-404 indexing of invalid URLs)
  return {
    title: 'Page Not Found (404) | Zuggi Commercial Freight',
    description:
      'The requested page could not be found on Zuggi.in. Explore commercial truck booking, Assam freight corridors, vehicle categories, and live freight listings.',
    canonicalUrl: '',
    ogType: 'website',
    ogImage: defaultImage,
    robots: 'noindex, follow',
    httpStatus: 404,
    jsonLd: null,
    prerenderHtml: renderNotFoundPrerenderHtml(cleanBase, pathname)
  };
}

function replaceMetaByName(html: string, name: string, content: string): string {
  const escaped = escapeHtml(content);
  const regex = new RegExp(`<meta\\s+name=["']${name}["'][^>]*>`, 'i');
  if (regex.test(html)) {
    return html.replace(regex, `<meta name="${name}" content="${escaped}" />`);
  }
  return html.replace('</head>', `  <meta name="${name}" content="${escaped}" />\n  </head>`);
}

function replaceMetaByProperty(html: string, property: string, content: string): string {
  const escaped = escapeHtml(content);
  const regex = new RegExp(`<meta\\s+property=["']${property}["'][^>]*>`, 'i');
  if (regex.test(html)) {
    return html.replace(regex, `<meta property="${property}" content="${escaped}" />`);
  }
  return html.replace('</head>', `  <meta property="${property}" content="${escaped}" />\n  </head>`);
}

/**
 * Transforms an HTML template (`index.html` or built `dist/index.html`) with route-specific
 * `<title>`, `<meta>`, `<link rel="canonical">`, Open Graph, Twitter cards, JSON-LD,
 * `<div id="seo-prerender-content">` inside `<div id="root">`, and `<noscript>` fallback HTML.
 * Idempotent: safe to run on both raw source `index.html` and already-prerendered `dist/index.html`.
 */
export function injectSeoIntoHtml(rawHtml: string, seo: ResolvedRouteSeo): string {
  let html = rawHtml;

  // Title
  html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(seo.title)}</title>`);

  // Standard Meta Tags
  html = replaceMetaByName(html, 'title', seo.title);
  html = replaceMetaByName(html, 'description', seo.description);
  html = replaceMetaByName(html, 'robots', seo.robots);

  // Canonical Link — strictly omitted on HTTP 404 / 410 error responses
  const isErrorStatus = seo.httpStatus === 404 || seo.httpStatus === 410;
  if (isErrorStatus || !seo.canonicalUrl) {
    html = html.replace(/\s*<link\s+rel=["']canonical["'][^>]*>\s*/gi, '\n');
  } else {
    const canonicalTag = `<link rel="canonical" href="${escapeHtml(seo.canonicalUrl)}" />`;
    if (/<link\s+rel=["']canonical["'][^>]*>/i.test(html)) {
      html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, canonicalTag);
    } else {
      html = html.replace('</head>', `  ${canonicalTag}\n  </head>`);
    }
  }

  // OpenGraph Tags
  html = replaceMetaByProperty(html, 'og:type', seo.ogType);
  if (!isErrorStatus && seo.canonicalUrl) {
    html = replaceMetaByProperty(html, 'og:url', seo.canonicalUrl);
  } else {
    html = html.replace(/\s*<meta\s+property=["']og:url["'][^>]*>\s*/gi, '\n');
  }
  html = replaceMetaByProperty(html, 'og:title', seo.title);
  html = replaceMetaByProperty(html, 'og:description', seo.description);
  html = replaceMetaByProperty(html, 'og:image', seo.ogImage);

  // Twitter Cards
  if (!isErrorStatus && seo.canonicalUrl) {
    html = replaceMetaByName(html, 'twitter:url', seo.canonicalUrl);
  } else {
    html = html.replace(/\s*<meta\s+name=["']twitter:url["'][^>]*>\s*/gi, '\n');
  }
  html = replaceMetaByName(html, 'twitter:title', seo.title);
  html = replaceMetaByName(html, 'twitter:description', seo.description);
  html = replaceMetaByName(html, 'twitter:image', seo.ogImage);

  // Route-Specific Schema.org JSON-LD (strip any previously injected route JSON-LD first)
  html = html.replace(/\s*<script\s+id=["']zuggi-route-jsonld["'][^>]*>[\s\S]*?<\/script>\s*/gi, '\n');
  if (seo.jsonLd) {
    const safeJson = JSON.stringify(seo.jsonLd)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    const jsonLdScript = `<script id="zuggi-route-jsonld" type="application/ld+json">${safeJson}</script>`;
    if (html.includes('<!-- ZUGGI_ROUTE_JSONLD -->')) {
      html = html.replace('<!-- ZUGGI_ROUTE_JSONLD -->', `${jsonLdScript}\n    <!-- ZUGGI_ROUTE_JSONLD -->`);
    } else {
      html = html.replace('</head>', `  ${jsonLdScript}\n  </head>`);
    }
  }

  // Inject crawlable `<div id="seo-prerender-content">` directly inside `<div id="root">`
  // React's `createRoot(document.getElementById('root')!).render(<App />)` replaces this cleanly on mount.
  if (seo.prerenderHtml) {
    const rootSeoBlock = `<!-- ZUGGI_ROOT_SEO_START -->\n      <div id="seo-prerender-content">\n        ${seo.prerenderHtml}\n      </div>\n      <!-- ZUGGI_ROOT_SEO_END -->`;
    const existingRootSeoRegex = /<!-- ZUGGI_ROOT_SEO_START -->[\s\S]*?<!-- ZUGGI_ROOT_SEO_END -->/;
    const rootWithSplashRegex = /(<div\s+id=["']root["'][^>]*>)[\s\S]*?(<\/div>\s*\n\s*<!-- SEO & No-JS Semantic Fallback)/i;

    if (existingRootSeoRegex.test(html)) {
      html = html.replace(existingRootSeoRegex, rootSeoBlock);
    } else if (rootWithSplashRegex.test(html)) {
      html = html.replace(rootWithSplashRegex, `$1\n      ${rootSeoBlock}\n    $2`);
    } else {
      html = html.replace(/(<div\s+id=["']root["'][^>]*>)/i, `$1\n      ${rootSeoBlock}`);
    }

    // Also update `<noscript>` semantic shell so raw HTML never carries stale homepage copy on subpages
    const noscriptMarkerRegex = /<!-- ZUGGI_SSR_SHELL_START -->[\s\S]*?<!-- ZUGGI_SSR_SHELL_END -->/;
    if (noscriptMarkerRegex.test(html)) {
      html = html.replace(
        noscriptMarkerRegex,
        `<!-- ZUGGI_SSR_SHELL_START -->\n      ${seo.prerenderHtml}\n      <!-- ZUGGI_SSR_SHELL_END -->`
      );
    }
  }

  return html;
}
