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
    base: '/',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        // Pre-cache ONLY tiny essential shell assets (< 25 KB total); never pre-cache heavy media or unused route bundles
        includeAssets: [
          'zuggi-logo.png',
          'favicon.ico',
          'favicon-48x48.png',
          'driver-manifest.json',
          'manifest-partner.json'
        ],
        // Keep public website manifest-free; /driver-manifest.json is dynamically injected ONLY on /partner
        manifest: false,
        workbox: {
          maximumFileSizeToCacheInBytes: 512 * 1024,
          globPatterns: ['**/*.{css,ico,woff2}'],
          globIgnores: [
            '**/assets/aistudio/**',
            '**/playstore-*.png',
            '**/og-*.{png,jpg}',
            '**/pwa-512*.png',
            '**/pwa-maskable-*.png',
            '**/*.{png,jpg,jpeg,webp,gif,map}'
          ],
          navigateFallback: null,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: true,
          runtimeCaching: [
            {
              urlPattern: /\.(?:png|jpg|jpeg|webp|svg|ico)$/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'zuggi-images-runtime',
                expiration: {
                  maxEntries: 40,
                  maxAgeSeconds: 60 * 60 * 24 * 30
                },
                cacheableResponse: {
                  statuses: [0, 200]
                }
              }
            },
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
                },
                cacheableResponse: {
                  statuses: [0, 200]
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
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Keep react, react-dom, react/jsx-runtime, and scheduler bundled together in one stable vendor chunk
            if (
              id.includes('/node_modules/react/') ||
              id.includes('/node_modules/react-dom/') ||
              id.includes('/node_modules/scheduler/')
            ) {
              return 'vendor-react';
            }
          }
        }
      }
    },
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
