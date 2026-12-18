import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ command, isPreview }) => ({
  // GitHub Pages project site: https://<user>.github.io/LysicMusic/
  // The dev server stays at the root; production builds and previews live under /LysicMusic/.
  base: command === 'build' || isPreview ? '/LysicMusic/' : '/',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/*.png'],
      manifest: {
        name: 'LyricSync Studio',
        short_name: 'LyricSync',
        description: 'Mobile lyric video editor with local beat analysis and on-device MP4 export.',
        theme_color: '#0b0d12',
        background_color: '#0b0d12',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        categories: ['music', 'video', 'productivity'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff,woff2}'],
        globIgnores: ['ffmpeg/**'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            urlPattern: /\/ffmpeg\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'lyricsync-ffmpeg',
              expiration: { maxEntries: 4, maxAgeSeconds: 60 * 60 * 24 * 60 }
            }
          }
        ]
      },
      devOptions: { enabled: false }
    })
  ],
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 1800
  },
  server: { host: '0.0.0.0', port: 3000 },
  preview: { host: '0.0.0.0', port: 3000 }
}));
