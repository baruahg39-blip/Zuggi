import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Route relative /api/* and /trips/* requests directly to the Render backend on static production hosts.
// Skip overriding on local dev or same-origin server hosts (Cloud Run / Render) where server.ts serves /api/* directly.
const EXPLICIT_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const isSameOriginServerHost =
  typeof window !== 'undefined' &&
  (import.meta.env.DEV ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname === 'zuggi.in' ||
    window.location.hostname.endsWith('.zuggi.in') ||
    window.location.hostname.endsWith('.workers.dev') ||
    window.location.hostname.endsWith('.run.app') ||
    window.location.hostname.endsWith('.onrender.com'));

const API_BASE_URL =
  EXPLICIT_API_BASE_URL || (isSameOriginServerHost ? '' : 'https://zuggi-568i.onrender.com');

if (API_BASE_URL && typeof window !== 'undefined' && window.location.origin !== API_BASE_URL) {
  const nativeFetch = window.fetch.bind(window);
  const patchedFetch: typeof window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url;

    if (rawUrl.startsWith('/api/') || rawUrl.startsWith('/trips/')) {
      const targetUrl = `${API_BASE_URL}${rawUrl}`;
      if (input instanceof Request) {
        return nativeFetch(new Request(targetUrl, input), init);
      }
      return nativeFetch(targetUrl, init);
    }
    return nativeFetch(input, init);
  };

  try {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (descriptor && descriptor.writable && !descriptor.get) {
      window.fetch = patchedFetch;
    } else if (!descriptor || descriptor.configurable) {
      Object.defineProperty(window, 'fetch', {
        value: patchedFetch,
        writable: true,
        configurable: true,
        enumerable: descriptor?.enumerable ?? true
      });
    }
  } catch {
    // Ignore when the host environment exposes window.fetch as a non-configurable getter
  }
}

// Register service worker for instant PWA / WebAPK installability
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch(() => {
        // Silently ignore transient proxy or offline service worker fetch errors
      });
  });
}

// Suppress benign WebSocket closure and external reCAPTCHA messages in proxy environment
window.addEventListener('unhandledrejection', (event) => {
  const msg = String(event.reason || '');
  if (msg.includes('WebSocket') || msg.includes('reCAPTCHA') || msg.includes('auth/operation-not-allowed')) {
    event.preventDefault();
  }
});

const origError = console.error;
console.error = (...args: unknown[]) => {
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('WebSocket') || msg.includes('reCAPTCHA') || msg.includes('auth/operation-not-allowed')) {
    return;
  }
  origError.apply(console, args);
};

createRoot(document.getElementById('root')!).render(<App />);
