import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { prerenderSeoDist } from './scripts/prerender-seo.mjs';

function zuggiStaticSeoPrerenderPlugin(): Plugin {
  let rootDir = process.cwd();
  let outDir = 'dist';
  let isBuild = false;
  let isSsr = false;

  return {
    name: 'zuggi-static-seo-prerender',
    apply: 'build',
    configResolved(config) {
      rootDir = config.root;
      outDir = config.build.outDir;
      isBuild = config.command === 'build';
      isSsr = Boolean(config.build.ssr);
    },
    async closeBundle() {
      if (!isBuild || isSsr) return;
      await prerenderSeoDist({
        rootDir,
        distDir: path.resolve(rootDir, outDir)
      });
    }
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'zuggi-logo.png',
          'favicon.ico',
          'favicon.png',
          'favicon-48x48.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'driver-manifest.json',
          'manifest-partner.json'
        ],
        // Keep public website manifest-free; /driver-manifest.json is dynamically injected ONLY on /partner
        manifest: false,
        workbox: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,ico,png,svg,woff,woff2}'],
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365
                },
                cacheableResponse: {
                  statuses: [0, 200]
                }
              }
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365
                }
              }
            }
          ]
        },
        devOptions: {
          enabled: false
        }
      }),
      zuggiStaticSeoPrerenderPlugin()
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname ?? '.')
      }
    },
    server: {
      // HMR is disabled in AI Studio preview iframe.
      hmr: false,
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {}
    }
  };
});
