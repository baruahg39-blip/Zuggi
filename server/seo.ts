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
  escapeHtml,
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
  }
  html = replaceMetaByProperty(html, 'og:title', seo.title);
  html = replaceMetaByProperty(html, 'og:description', seo.description);
  html = replaceMetaByProperty(html, 'og:image', seo.ogImage);

  // Twitter Cards
  if (!isErrorStatus && seo.canonicalUrl) {
    html = replaceMetaByName(html, 'twitter:url', seo.canonicalUrl);
  }
  html = replaceMetaByName(html, 'twitter:title', seo.title);
  html = replaceMetaByName(html, 'twitter:description', seo.description);
  html = replaceMetaByName(html, 'twitter:image', seo.ogImage);

  // Route-Specific Schema.org JSON-LD
  if (seo.jsonLd) {
    const safeJson = JSON.stringify(seo.jsonLd)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
    const jsonLdScript = `<script id="zuggi-route-jsonld" type="application/ld+json">${safeJson}</script>`;
    if (html.includes('<!-- ZUGGI_ROUTE_JSONLD -->')) {
      html = html.replace('<!-- ZUGGI_ROUTE_JSONLD -->', jsonLdScript);
    } else {
      html = html.replace('</head>', `  ${jsonLdScript}\n  </head>`);
    }
  } else {
    html = html.replace('<!-- ZUGGI_ROUTE_JSONLD -->', '');
  }

  // Route-Specific Pre-Rendered Semantic HTML Shell inside <noscript>
  if (seo.prerenderHtml) {
    const markerRegex = /<!-- ZUGGI_SSR_SHELL_START -->[\s\S]*?<!-- ZUGGI_SSR_SHELL_END -->/;
    if (markerRegex.test(html)) {
      html = html.replace(
        markerRegex,
        `<!-- ZUGGI_SSR_SHELL_START -->\n      ${seo.prerenderHtml}\n      <!-- ZUGGI_SSR_SHELL_END -->`
      );
    }
  }

  return html;
}
