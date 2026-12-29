import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * The only addresses the page may contact besides its own files, and the
 * browser enforces it: Ollama's port, and private Tailscale addresses. A policy
 * cannot say "my own network", so src/lib/ai/address.ts refuses the rest.
 */
const ollama = 'http://127.0.0.1:11434 http://localhost:11434 http://*:11434 https://*:11434 https://*.ts.net:*';

const csp = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data: blob:",
  `connect-src 'self' blob: data: ${ollama}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const injectCsp: Plugin = {
  name: 'inject-csp',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' },
  ],
};

export default defineConfig({
  // Relative paths let the build run from any static host or subfolder.
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    injectCsp,
    VitePWA({
      // Never swap versions by itself: the user may be holding up a ticket.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      manifest: {
        id: './',
        name: 'Travel Hub',
        short_name: 'Travel Hub',
        description: 'Bookings, tickets and border papers that work with no signal.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#eef1f5',
        theme_color: '#10192b',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Everything is precached and served cache-first.
        globPatterns: ['**/*.{html,js,mjs,css,woff2,png,svg,bin}'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
        clientsClaim: true,
      },
    }),
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
