import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// Adresse de publication : https://seibz-1.github.io/Inspector-app/
// ATTENTION : changer ce chemin (ou le nom du dépôt) change l'adresse de l'application,
// et les données déjà enregistrées sur les appareils ne seraient plus visibles.
const BASE = '/Inspector-app/';

export default defineConfig({
  base: BASE,
  build: {
    target: 'es2022',
  },
  plugins: [
    VitePWA({
      registerType: 'prompt', // la mise à jour attend l'accord de l'utilisateur
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        id: BASE,
        name: 'Constats de visite – lieux de travail',
        short_name: 'Constats',
        description: 'Recensement des situations constatées lors des visites de lieux de travail',
        lang: 'fr',
        start_url: BASE,
        scope: BASE,
        display: 'standalone',
        orientation: 'any',
        background_color: '#FFFFFF',
        theme_color: '#0D3B66',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Tout ce qui est nécessaire est mis en cache à la première ouverture.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2,docx}'],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    environment: 'node',
  },
});
