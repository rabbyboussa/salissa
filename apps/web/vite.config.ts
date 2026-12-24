import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const apiTarget = process.env['VITE_API_PROXY_TARGET'] ?? 'http://localhost:3000';

export default defineConfig({
  plugins: [
    vue(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Salissa',
        short_name: 'Salissa',
        description: 'Suivre son traitement et rester entouré de ses proches.',
        lang: 'fr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#faf6ef',
        theme_color: '#1f5f5b',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Réception des notifications (Web Push) : fichier statique chargé par le service worker.
        importScripts: ['push-sw.js'],
        // Les appels API ne sont jamais mis en cache par le service worker :
        // le hors-ligne des données passera par IndexedDB (phase 2).
        navigateFallbackDenylist: [/^\/api\//, /^\/health\//],
      },
    }),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: 5173,
    // Dans Docker (volume monté depuis Windows) : surveillance par sondage, limitée au code source.
    watch: {
      usePolling: process.env['CHOKIDAR_USEPOLLING'] === 'true',
      interval: 500,
      ignored: ['**/node_modules/**', '**/dist/**', '**/e2e/**', '**/test-results/**'],
    },
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/health': { target: apiTarget, changeOrigin: true },
    },
  },
  build: { target: 'es2020', sourcemap: false },
});
