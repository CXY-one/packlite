import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      manifest: {
        id: '/',
        name: '轻装算重 PackLite',
        short_name: '轻装算重',
        description: '徒步装备管理、行程算重与离线装包清单',
        lang: 'zh-CN',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#f4f6ef',
        background_color: '#f4f6ef',
        icons: [
          { src: '/icons/packlite.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: '/icons/packlite-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/packlite-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/packlite-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,svg,png,webmanifest,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api(?:[/?]|$)/],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
