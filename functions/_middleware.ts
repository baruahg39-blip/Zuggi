/**
 * Cloudflare Pages Middleware (`functions/_middleware.ts`)
 *
 * Transforms static SPA `index.html` responses at the edge using native `HTMLRewriter`
 * so every public route (`/`, `/guide`, `/book/guwahati`, `/corridors/*`, `/tools/*`, etc.)
 * serves route-specific `<title>`, `<meta name="description">`, `<link rel="canonical">`,
 * Open Graph / Twitter metadata, Schema.org JSON-LD, semantic `<noscript>` HTML, and
 * true HTTP 404 status on invalid routes before JavaScript runs.
 */

import {
  escapeHtml,
  getStaticPrerenderRoutes,
  PUBLIC_SEED_FREIGHT_LISTINGS,
  resolveRouteSeo
} from '../src/utils/ssrSeo';

interface CfHtmlElement {
  setInnerContent(content: string, options?: { html?: boolean }): CfHtmlElement;
  setAttribute(name: string, value: string): CfHtmlElement;
  append(content: string, options?: { html?: boolean }): CfHtmlElement;
  remove(): CfHtmlElement;
}

interface CfElementHandler {
  element?(element: CfHtmlElement): void | Promise<void>;
}

interface CfHtmlRewriterInstance {
  on(selector: string, handler: CfElementHandler): CfHtmlRewriterInstance;
  transform(response: Response): Response;
}

type CfHtmlRewriterConstructor = new () => CfHtmlRewriterInstance;

interface CfPagesContext {
  request: Request;
  next: () => Promise<Response>;
}

const STATIC_EXT_REGEX =
  /\.(js|mjs|css|png|jpg|jpeg|webp|gif|svg|ico|json|webmanifest|xml|txt|woff|woff2|ttf|eot|map|pdf)$/i;

const CANONICAL_ORIGIN = 'https://zuggi.in';

const PRERENDERED_STATIC_ROUTES = new Set<string>(getStaticPrerenderRoutes());

export const onRequest = async (context: CfPagesContext): Promise<Response> => {
  const { request, next } = context;

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return next();
  }

  const url = new URL(request.url);
  const pathname = url.pathname || '/';
  const normalizedPath = pathname === '/' ? '/' : pathname.replace(/\/+$/, '') || '/';

  // Skip API proxy paths, tracking shares, verification files, and static assets
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/trips/') ||
    pathname.startsWith('/.well-known/') ||
    pathname === '/sitemap.xml' ||
    pathname === '/sitemap-freight.xml' ||
    pathname === '/robots.txt'
  ) {
    return next();
  }

  // Never allow missing /assets/* or static JS/CSS/media files to fall back to index.html (text/html)
  if (pathname.startsWith('/assets/') || STATIC_EXT_REGEX.test(pathname)) {
    const assetRes = await next();
    const assetType = (assetRes.headers.get('content-type') || '').toLowerCase();
    if (assetType.includes('text/html')) {
      return new Response('Not Found', {
        status: 404,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store'
        }
      });
    }
    return assetRes;
  }

  // Let Cloudflare Pages serve build-time pre-rendered `dist/<route>/index.html` files directly
  // without conflicting or redundant edge rewriting.
  if (PRERENDERED_STATIC_ROUTES.has(normalizedPath)) {
    return next();
  }

  const upstreamResponse = await next();
  const contentType = upstreamResponse.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('text/html')) {
    return upstreamResponse;
  }

  const RewriterCtor = (globalThis as { HTMLRewriter?: CfHtmlRewriterConstructor }).HTMLRewriter;
  if (!RewriterCtor) {
    return upstreamResponse;
  }

  const seo = resolveRouteSeo(pathname, CANONICAL_ORIGIN, PUBLIC_SEED_FREIGHT_LISTINGS);
  const isErrorStatus = seo.httpStatus === 404 || seo.httpStatus === 410;

  let rewriter = new RewriterCtor()
    .on('title', {
      element(el) {
        el.setInnerContent(seo.title);
      }
    })
    .on(
      'link[rel="canonical"], meta[name="title"], meta[property="og:url"], meta[name="twitter:url"], script#zuggi-route-jsonld, script#zuggi-dynamic-jsonld',
      {
        element(el) {
          el.remove();
        }
      }
    )
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute('content', seo.description);
      }
    })
    .on('meta[name="robots"]', {
      element(el) {
        el.setAttribute('content', seo.robots);
      }
    })
    .on('meta[property="og:type"]', {
      element(el) {
        el.setAttribute('content', seo.ogType);
      }
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute('content', seo.title);
      }
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute('content', seo.description);
      }
    })
    .on('meta[property="og:image"]', {
      element(el) {
        el.setAttribute('content', seo.ogImage);
      }
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute('content', seo.title);
      }
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute('content', seo.description);
      }
    })
    .on('meta[name="twitter:image"]', {
      element(el) {
        el.setAttribute('content', seo.ogImage);
      }
    })
    .on('head', {
      element(el) {
        const parts: string[] = [`<meta name="title" content="${escapeHtml(seo.title)}" />`];

        if (!isErrorStatus && seo.canonicalUrl) {
          parts.push(`<link rel="canonical" href="${escapeHtml(seo.canonicalUrl)}" />`);
          parts.push(`<meta property="og:url" content="${escapeHtml(seo.canonicalUrl)}" />`);
          parts.push(`<meta name="twitter:url" content="${escapeHtml(seo.canonicalUrl)}" />`);
        }

        if (seo.jsonLd) {
          const safeJson = JSON.stringify(seo.jsonLd)
            .replace(/</g, '\\u003c')
            .replace(/>/g, '\\u003e')
            .replace(/&/g, '\\u0026')
            .replace(/\u2028/g, '\\u2028')
            .replace(/\u2029/g, '\\u2029');
          parts.push(`<script id="zuggi-route-jsonld" type="application/ld+json">${safeJson}</script>`);
        }

        el.append(`\n    ${parts.join('\n    ')}\n  `, { html: true });
      }
    });

  if (seo.prerenderHtml) {
    const prerenderHtml = seo.prerenderHtml;
    rewriter = rewriter
      .on('#seo-prerender-content', {
        element(el) {
          el.setInnerContent(prerenderHtml, { html: true });
        }
      })
      .on('noscript', {
        element(el) {
          el.setInnerContent(
            `\n      <!-- ZUGGI_SSR_SHELL_START -->\n      ${prerenderHtml}\n      <!-- ZUGGI_SSR_SHELL_END -->\n    `,
            { html: true }
          );
        }
      });
  } else {
    rewriter = rewriter.on('#seo-prerender-content', {
      element(el) {
        el.remove();
      }
    });
  }

  const transformed = rewriter.transform(upstreamResponse);
  const headers = new Headers(transformed.headers);
  headers.set('content-type', 'text/html; charset=utf-8');
  headers.delete('content-length');

  const finalStatus = seo.httpStatus === 404 ? 404 : 200;
  return new Response(transformed.body, {
    status: finalStatus,
    headers
  });
};
