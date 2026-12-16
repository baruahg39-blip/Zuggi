import { Buffer } from 'node:buffer';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import type { Express } from 'express';
import type {
  ExecutionContext,
  Fetcher,
  ScheduledController,
} from '@cloudflare/workers-types';
import { sanitizeProcessEnvVars } from './server/env.js';
import { processDueScheduledBalanceReleases } from './server/escrow.js';
import { app } from './server.js';

export interface WorkerEnv {
  ASSETS: Fetcher;
  [key: string]: unknown;
}

const DYNAMIC_EXPRESS_EXACT_PATHS = new Set<string>([
  '/robots.txt',
  '/sitemap.xml',
  '/sitemap-freight.xml',
  '/.well-known/assetlinks.json',
]);

const STATIC_FILE_EXTENSION_RE =
  /\.(?:js|mjs|cjs|css|map|png|jpe?g|webp|gif|svg|ico|avif|woff2?|ttf|eot|otf|pdf|txt|xml|json|webmanifest|mp4|webm|wasm)$/i;

const NO_BODY_STATUS_CODES = new Set<number>([101, 204, 205, 304]);

/**
 * Sync string environment variables and secrets from Cloudflare Workers `env`
 * onto `process.env` (skipping non-string bindings like ASSETS) and run
 * `sanitizeProcessEnvVars()` so all server modules read clean values.
 */
function syncEnvToProcessEnv(env: WorkerEnv): void {
  (globalThis as any).__ZUGGI_D1_DB__ = env.DB || null;
  const procEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process?.env;
  if (!procEnv) return;

  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string') {
      procEnv[key] = value;
    }
  }

  if (!procEnv.NODE_ENV) {
    procEnv.NODE_ENV = 'production';
  }

  sanitizeProcessEnvVars();
}

/**
 * Determine whether a pathname should be served directly from Cloudflare Static Assets
 * instead of the Express backend / SSR HTML router.
 */
function isStaticAssetPath(pathname: string): boolean {
  if (
    pathname.startsWith('/api/') ||
    pathname === '/api' ||
    pathname.startsWith('/trips/') ||
    DYNAMIC_EXPRESS_EXACT_PATHS.has(pathname)
  ) {
    return false;
  }

  if (pathname.startsWith('/assets/')) {
    return true;
  }

  if (
    pathname === '/sw.js' ||
    pathname === '/registerSW.js' ||
    pathname === '/firebase-messaging-sw.js' ||
    pathname === '/manifest.json' ||
    pathname === '/driver-manifest.json' ||
    pathname === '/partner-manifest.json' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/favicon.ico'
  ) {
    return true;
  }

  return STATIC_FILE_EXTENSION_RE.test(pathname);
}

/**
 * Lazily fetch and cache `/index.html` from Cloudflare Static Assets into
 * `globalThis.__ZUGGI_INDEX_HTML__` so `server.ts` can run full SSR SEO injection.
 */
async function ensureIndexHtmlTemplate(env: WorkerEnv, requestUrl: string): Promise<void> {
  const g = globalThis as typeof globalThis & { __ZUGGI_INDEX_HTML__?: string };
  if (typeof g.__ZUGGI_INDEX_HTML__ === 'string' && g.__ZUGGI_INDEX_HTML__.length > 0) {
    return;
  }

  try {
    const indexUrl = new URL('/index.html', requestUrl);
    const assetRequest = new Request(indexUrl.toString(), {
      method: 'GET',
      headers: { Accept: 'text/html' },
    });
    const res = await env.ASSETS.fetch(
      assetRequest as unknown as Parameters<Fetcher['fetch']>[0],
    );
    if (res.ok) {
      const html = await res.text();
      if (html && html.includes('<html')) {
        g.__ZUGGI_INDEX_HTML__ = html;
      }
    }
  } catch (err) {
    console.warn('[worker] Failed to load /index.html from ASSETS binding:', err);
  }
}

/**
 * Serve a static asset via Cloudflare `env.ASSETS`, guaranteeing that missing
 * `/assets/*` or JS/CSS files always return a real 404 (never `text/html`).
 */
async function handleStaticAssetRequest(
  request: Request,
  env: WorkerEnv,
  pathname: string,
): Promise<Response> {
  const assetRes = (await env.ASSETS.fetch(
    request as unknown as Parameters<Fetcher['fetch']>[0],
  )) as unknown as Response;

  const contentType = (assetRes.headers.get('content-type') || '').toLowerCase();
  const isStrictBinaryOrCode =
    pathname.startsWith('/assets/') ||
    /\.(?:js|mjs|css|map|wasm|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|json|webmanifest)$/i.test(
      pathname,
    );

  if (assetRes.status === 404 || (isStrictBinaryOrCode && contentType.includes('text/html'))) {
    return new Response('Not Found', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const headers = new Headers(assetRes.headers);
  if (pathname.startsWith('/assets/')) {
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (
    pathname === '/sw.js' ||
    pathname === '/registerSW.js' ||
    pathname === '/firebase-messaging-sw.js' ||
    pathname.endsWith('manifest.json') ||
    pathname === '/manifest.webmanifest'
  ) {
    headers.set('Cache-Control', 'no-cache, no-store, must-revalidate');
  }

  return new Response(assetRes.body, {
    status: assetRes.status,
    statusText: assetRes.statusText,
    headers,
  });
}

/**
 * Bridge a standard Fetch API Request to the Express application using
 * `nodejs_compat` (`Readable` + `EventEmitter`), preserving raw request bodies
 * (for HMAC webhook verification), multi-value `Set-Cookie` headers, and client IPs.
 */
async function dispatchRequestToExpress(
  expressApp: Express,
  request: Request,
): Promise<Response> {
  const url = new URL(request.url);
  const method = request.method.toUpperCase();
  const isHttps = url.protocol === 'https:';

  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  if (!headers.host) {
    headers.host = url.host;
  }

  const clientIp =
    headers['cf-connecting-ip'] ||
    (headers['x-forwarded-for'] ? headers['x-forwarded-for'].split(',')[0].trim() : '') ||
    '127.0.0.1';

  if (!headers['x-forwarded-for']) {
    headers['x-forwarded-for'] = clientIp;
  }
  if (!headers['x-forwarded-proto']) {
    headers['x-forwarded-proto'] = isHttps ? 'https' : 'http';
  }

  const MAX_PARSED_BODY_BYTES = 8 * 1024 * 1024; // Matches express.json({ limit: '8mb' })
  const contentType = (headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const isJsonContent =
    contentType === 'application/json' || contentType.endsWith('+json');
  const isFormContent = contentType === 'application/x-www-form-urlencoded';

  let bodyBuffer: Buffer | null = null;
  let preParsedBody: unknown = undefined;
  let rawBodyText: string | undefined = undefined;
  let bodyAlreadyParsed = false;

  if (method !== 'GET' && method !== 'HEAD') {
    const ab = await request.arrayBuffer();
    if (ab.byteLength > 0) {
      if ((isJsonContent || isFormContent) && ab.byteLength > MAX_PARSED_BODY_BYTES) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Request payload too large.' }),
          {
            status: 413,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          },
        );
      }

      bodyBuffer = Buffer.from(ab);
      if (!headers['content-length']) {
        headers['content-length'] = String(bodyBuffer.byteLength);
      }

      if (isJsonContent) {
        rawBodyText = bodyBuffer.toString('utf8');
        const trimmed = rawBodyText.trim();
        if (trimmed.length === 0) {
          preParsedBody = {};
          bodyAlreadyParsed = true;
        } else {
          try {
            preParsedBody = JSON.parse(rawBodyText);
            bodyAlreadyParsed = true;
          } catch {
            return new Response(
              JSON.stringify({ ok: false, error: 'Invalid JSON request body.' }),
              {
                status: 400,
                headers: { 'Content-Type': 'application/json; charset=utf-8' },
              },
            );
          }
        }
      } else if (isFormContent) {
        rawBodyText = bodyBuffer.toString('utf8');
        const params = new URLSearchParams(rawBodyText);
        const parsedForm: Record<string, string | string[]> = {};
        for (const [key, val] of params.entries()) {
          const existing = parsedForm[key];
          if (existing === undefined) {
            parsedForm[key] = val;
          } else if (Array.isArray(existing)) {
            existing.push(val);
          } else {
            parsedForm[key] = [existing, val];
          }
        }
        preParsedBody = parsedForm;
        bodyAlreadyParsed = true;
      }
    } else if (isJsonContent || isFormContent) {
      rawBodyText = '';
      preParsedBody = {};
      bodyAlreadyParsed = true;
    }
  }

  const rawHeaders: string[] = [];
  for (const [k, v] of Object.entries(headers)) {
    rawHeaders.push(k, v);
  }

  const reqStream = new Readable({
    read() {
      // Data is pushed eagerly below before Express attaches listeners.
    },
  });

  if (bodyBuffer && !bodyAlreadyParsed) {
    reqStream.push(bodyBuffer);
  }
  reqStream.push(null);

  const socket = {
    remoteAddress: clientIp,
    remoteFamily: clientIp.includes(':') ? 'IPv6' : 'IPv4',
    encrypted: isHttps,
    destroyed: false,
    destroy() {
      this.destroyed = true;
    },
    setTimeout() {
      return this;
    },
  };

  const mockReq = Object.assign(reqStream, {
    method,
    url: `${url.pathname}${url.search}`,
    originalUrl: `${url.pathname}${url.search}`,
    headers,
    rawHeaders,
    httpVersion: '1.1',
    httpVersionMajor: 1,
    httpVersionMinor: 1,
    socket,
    connection: socket,
    complete: true,
    aborted: false,
    ...(bodyAlreadyParsed ? { body: preParsedBody, _body: true } : {}),
    ...(rawBodyText !== undefined ? { rawBody: rawBodyText } : {}),
  });

  return new Promise<Response>((resolve, reject) => {
    const resEmitter = new EventEmitter();
    const headerMap = new Map<string, string | string[]>();
    const chunks: Buffer[] = [];
    let resolved = false;

    const finalize = () => {
      if (resolved) return;
      resolved = true;

      mockRes.headersSent = true;
      mockRes.writableEnded = true;
      mockRes.finished = true;

      const outHeaders = new Headers();
      for (const [key, value] of headerMap.entries()) {
        if (Array.isArray(value)) {
          for (const item of value) {
            outHeaders.append(key, String(item));
          }
        } else if (value !== undefined) {
          outHeaders.set(key, String(value));
        }
      }

      const status = typeof mockRes.statusCode === 'number' ? mockRes.statusCode : 200;
      const bodyBytes =
        NO_BODY_STATUS_CODES.has(status) || method === 'HEAD'
          ? null
          : chunks.length > 0
            ? Buffer.concat(chunks)
            : null;

      resEmitter.emit('finish');
      resEmitter.emit('close');

      resolve(
        new Response(bodyBytes ? new Uint8Array(bodyBytes) : null, {
          status,
          statusText: mockRes.statusMessage || undefined,
          headers: outHeaders,
        }),
      );
    };

    const appendChunk = (chunk: unknown, encoding?: BufferEncoding) => {
      if (chunk === undefined || chunk === null) return;
      if (Buffer.isBuffer(chunk)) {
        chunks.push(chunk);
      } else if (chunk instanceof Uint8Array) {
        chunks.push(Buffer.from(chunk));
      } else if (typeof chunk === 'string') {
        chunks.push(Buffer.from(chunk, encoding || 'utf8'));
      } else {
        chunks.push(Buffer.from(String(chunk), 'utf8'));
      }
    };

    const mockRes = Object.assign(resEmitter, {
      statusCode: 200,
      statusMessage: '',
      headersSent: false,
      finished: false,
      writableEnded: false,
      locals: {} as Record<string, unknown>,
      req: mockReq,
      socket,

      setHeader(name: string, value: number | string | readonly string[]) {
        const key = name.toLowerCase();
        if (Array.isArray(value)) {
          headerMap.set(key, value.map(String));
        } else {
          headerMap.set(key, String(value));
        }
        return this;
      },

      getHeader(name: string) {
        return headerMap.get(name.toLowerCase());
      },

      getHeaders() {
        const obj: Record<string, string | string[]> = {};
        for (const [k, v] of headerMap.entries()) {
          obj[k] = v;
        }
        return obj;
      },

      getHeaderNames() {
        return Array.from(headerMap.keys());
      },

      hasHeader(name: string) {
        return headerMap.has(name.toLowerCase());
      },

      removeHeader(name: string) {
        headerMap.delete(name.toLowerCase());
      },

      flushHeaders() {
        this.headersSent = true;
      },

      writeHead(
        statusCode: number,
        statusMessageOrHeaders?: string | Record<string, number | string | readonly string[]>,
        maybeHeaders?: Record<string, number | string | readonly string[]>,
      ) {
        this.statusCode = statusCode;
        let hdrs = maybeHeaders;
        if (typeof statusMessageOrHeaders === 'string') {
          this.statusMessage = statusMessageOrHeaders;
        } else if (statusMessageOrHeaders && typeof statusMessageOrHeaders === 'object') {
          hdrs = statusMessageOrHeaders;
        }
        if (hdrs) {
          for (const [k, v] of Object.entries(hdrs)) {
            if (v !== undefined) {
              this.setHeader(k, v);
            }
          }
        }
        this.headersSent = true;
        return this;
      },

      write(
        chunk: unknown,
        encodingOrCb?: BufferEncoding | (() => void),
        cb?: () => void,
      ) {
        const enc = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
        const callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb;
        this.headersSent = true;
        appendChunk(chunk, enc);
        if (callback) callback();
        return true;
      },

      end(
        chunk?: unknown,
        encodingOrCb?: BufferEncoding | (() => void),
        cb?: () => void,
      ) {
        if (typeof chunk === 'function') {
          finalize();
          chunk();
          return this;
        }
        const enc = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
        const callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb;
        appendChunk(chunk, enc);
        finalize();
        if (callback) callback();
        return this;
      },
    });

    try {
      (expressApp as unknown as (req: unknown, res: unknown, next: (err?: unknown) => void) => void)(
        mockReq,
        mockRes,
        (err?: unknown) => {
          if (resolved) return;
          if (err) {
            reject(err);
            return;
          }
          mockRes.statusCode = 404;
          mockRes.setHeader('Content-Type', 'text/plain; charset=utf-8');
          mockRes.end('Not Found');
        },
      );
    } catch (err) {
      if (!resolved) {
        reject(err);
      }
    }
  });
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    _ctx: ExecutionContext,
  ): Promise<Response> {
    syncEnvToProcessEnv(env);

    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    // 1. Serve static files directly from Cloudflare Static Assets
    if ((method === 'GET' || method === 'HEAD') && isStaticAssetPath(pathname)) {
      return handleStaticAssetRequest(request, env, pathname);
    }

    // 2. For HTML page requests, ensure the SSR index.html template is loaded
    const isBackendRoute =
      pathname.startsWith('/api/') ||
      pathname === '/api' ||
      pathname.startsWith('/trips/') ||
      DYNAMIC_EXPRESS_EXACT_PATHS.has(pathname);

    if ((method === 'GET' || method === 'HEAD') && !isBackendRoute) {
      await ensureIndexHtmlTemplate(env, request.url);
    }

    // 3. Dispatch API, SEO, webhook, and SSR page routes to Express
    try {
      return await dispatchRequestToExpress(app, request);
    } catch (err) {
      console.error('[worker] Unhandled Express dispatch error:', err);
      return new Response(
        JSON.stringify({ ok: false, error: 'Internal server error' }),
        {
          status: 500,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        },
      );
    }
  },

  async scheduled(
    _controller: ScheduledController,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<void> {
    syncEnvToProcessEnv(env);
    ctx.waitUntil(
      processDueScheduledBalanceReleases()
        .then((result) => {
          if (result.released > 0 || result.failed > 0) {
            console.log('[worker:cron] Escrow auto-release run complete:', result);
          }
        })
        .catch((err) => {
          console.error('[worker:cron] Escrow auto-release run failed:', err);
        }),
    );
  },
};
