/**
 * Post-Build Static Route HTML Pre-Renderer (`scripts/prerender-seo.mjs`)
 *
 * Reads the built `dist/index.html` template after `vite build` and generates
 * dedicated, route-specific static HTML files inside `dist/` for every public route
 * (`/`, `/guide`, `/book/guwahati`, `/corridors`, `/corridors/*`, `/fleet/*`,
 * `/tools/*`, `/locations/*`, regional/industry SEO pages, and company/legal pages).
 *
 * Uses the single shared zero-Node SEO resolver (`src/utils/ssrSeo.ts`) so titles,
 * meta descriptions, canonical URLs, Open Graph / Twitter tags, JSON-LD, and crawlable
 * `<div id="seo-prerender-content">` inside `<div id="root">` stay 100% consistent
 * across Cloudflare Pages static hosting, Cloudflare middleware, and Express SSR.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build as esbuild } from 'esbuild';

const CANONICAL_ORIGIN = 'https://zuggi.in';

async function loadSsrSeoModule(rootDir) {
  const entryFile = path.resolve(rootDir, 'src/utils/ssrSeo.ts');
  const tmpOutFile = path.join(
    os.tmpdir(),
    `zuggi-ssr-seo-${process.pid}-${Date.now()}.mjs`
  );

  await esbuild({
    entryPoints: [entryFile],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outfile: tmpOutFile,
    logLevel: 'silent'
  });

  try {
    return await import(`${pathToFileURL(tmpOutFile).href}?t=${Date.now()}`);
  } finally {
    fs.rmSync(tmpOutFile, { force: true });
  }
}

/**
 * Generates pre-rendered static HTML files in `dist/` for all public routes.
 * Safe to call from both Vite `closeBundle` and standalone `node scripts/prerender-seo.mjs`.
 */
export async function prerenderSeoDist(options = {}) {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = options.rootDir ? path.resolve(options.rootDir) : path.resolve(scriptDir, '..');
  const distDir = options.distDir ? path.resolve(options.distDir) : path.resolve(rootDir, 'dist');
  const baseIndexPath = path.join(distDir, 'index.html');

  if (!fs.existsSync(baseIndexPath)) {
    throw new Error(`[prerender-seo] Built template not found at ${baseIndexPath}`);
  }

  const baseTemplateHtml = fs.readFileSync(baseIndexPath, 'utf-8');
  const seoMod = await loadSsrSeoModule(rootDir);
  const {
    getStaticPrerenderRoutes,
    resolveRouteSeo,
    injectSeoIntoHtml,
    PUBLIC_SEED_FREIGHT_LISTINGS
  } = seoMod;

  const routes = getStaticPrerenderRoutes();
  let writtenCount = 0;

  for (const route of routes) {
    const seo = resolveRouteSeo(route, CANONICAL_ORIGIN, PUBLIC_SEED_FREIGHT_LISTINGS);
    if (seo.httpStatus === 404) {
      throw new Error(`[prerender-seo] Route "${route}" unexpectedly resolved to 404`);
    }

    const renderedHtml = injectSeoIntoHtml(baseTemplateHtml, seo);

    // Sanity guard: every subpage must carry its own canonical URL, never the homepage root
    if (route !== '/') {
      const expectedCanonical = seo.canonicalUrl;
      if (!expectedCanonical || expectedCanonical === `${CANONICAL_ORIGIN}/`) {
        throw new Error(
          `[prerender-seo] Refusing to emit homepage canonical for subpage "${route}"`
        );
      }
    }

    const outputPath =
      route === '/'
        ? baseIndexPath
        : path.join(distDir, ...route.replace(/^\/+/, '').split('/'), 'index.html');

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, renderedHtml, 'utf-8');
    writtenCount += 1;
  }

  console.log(
    `[prerender-seo] Generated ${writtenCount} route-specific static HTML files in ${path.relative(rootDir, distDir) || 'dist'}/`
  );
  return { writtenCount, routes };
}

// Execute when invoked directly via `node scripts/prerender-seo.mjs`
const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === invokedPath) {
  prerenderSeoDist().catch((err) => {
    console.error('[prerender-seo] Failed:', err);
    process.exit(1);
  });
}
