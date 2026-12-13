/**
 * Zuggi Freight — Server-Side SEO Engine (Express / Node)
 * - Delegates zero-Node route resolution, sitemaps & JSON-LD builders to `../src/utils/ssrSeo.js`
 * - Keeps Node/Supabase-specific sitemap filtering & raw string HTML injection for Express dev/prod
 */

import { isLegacyBotRecord } from './supabase.js';
import {
  SEO_VEHICLE_CATEGORIES,
  SEO_CORRIDORS,
  SEO_LOCATIONS,
  SEO_GUIDES,
  PUBLIC_SEED_FREIGHT_LISTINGS,
  sanitizePublicFreightListing,
  mergePublicFreightListings,
  splitPublicFreightListings,
  buildSitemapEntries,
  renderUrlsetXml,
  generateSiteSitemapXml,
  generateFreightOnlySitemapXml,
  buildFreightListingJsonLd,
  buildFreightDirectoryJsonLd,
  buildCorridorJsonLd,
  buildVehicleCategoryJsonLd,
  buildSeoLandingPageJsonLd,
  buildCityHubJsonLd,
  buildGuidesIndexJsonLd,
  buildGuideArticleJsonLd,
  resolveRouteSeo,
  getStaticPrerenderRoutes,
  injectSeoIntoHtml,
  type SeoVehicleCategory,
  type SeoCorridor,
  type PublicFreightListing,
  type ResolvedRouteSeo,
  type SitemapUrlEntry
} from '../src/utils/ssrSeo.js';

export {
  SEO_VEHICLE_CATEGORIES,
  SEO_CORRIDORS,
  SEO_LOCATIONS,
  SEO_GUIDES,
  PUBLIC_SEED_FREIGHT_LISTINGS,
  sanitizePublicFreightListing,
  mergePublicFreightListings,
  splitPublicFreightListings,
  buildSitemapEntries,
  renderUrlsetXml,
  generateSiteSitemapXml,
  generateFreightOnlySitemapXml,
  buildFreightListingJsonLd,
  buildFreightDirectoryJsonLd,
  buildCorridorJsonLd,
  buildVehicleCategoryJsonLd,
  buildSeoLandingPageJsonLd,
  buildCityHubJsonLd,
  buildGuidesIndexJsonLd,
  buildGuideArticleJsonLd,
  resolveRouteSeo,
  getStaticPrerenderRoutes,
  injectSeoIntoHtml,
  type SeoVehicleCategory,
  type SeoCorridor,
  type PublicFreightListing,
  type ResolvedRouteSeo,
  type SitemapUrlEntry
};

const SEED_LISTING_IDS = new Set(PUBLIC_SEED_FREIGHT_LISTINGS.map((s) => s.id));

/**
 * Filters raw Supabase zuggi_loads rows down to genuine, non-test, non-demo, non-blocked,
 * non-cancelled records strictly for deriving authentic sitemap metadata.
 * Never injects PUBLIC_SEED_FREIGHT_LISTINGS and never mutates database records.
 */
export function filterGenuineFreightRowsForSitemap(
  dbRows: Array<{ data: any; updated_at?: string }>
): PublicFreightListing[] {
  const results: PublicFreightListing[] = [];
  for (const row of dbRows) {
    const raw = row?.data;
    if (!raw || !raw.id) continue;
    const id = String(raw.id);
    if (
      SEED_LISTING_IDS.has(id) ||
      isLegacyBotRecord(raw) ||
      /^load_(e2e|test|demo|mock)_/i.test(id) ||
      /^(e2e|test|demo|mock)_/i.test(id)
    ) {
      continue;
    }
    const status = String(raw.status || '').toLowerCase();
    if (status === 'cancelled' || status === 'blocked' || raw.isBlocked === true) {
      continue;
    }
    const sanitized = sanitizePublicFreightListing(raw, row.updated_at);
    if (sanitized) {
      results.push(sanitized);
    }
  }
  return results;
}
