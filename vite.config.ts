import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { cpSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import { skillPack } from './build/skillPack'

/** `--mode cloud` builds the app that the online store serves, see worker/README.md. */
const CLOUD_DIR = 'dist-cloud'

export default defineConfig(({ mode }) => ({
  ...(mode === 'cloud' && {
    build: { outDir: CLOUD_DIR },
    define: { 'import.meta.env.VITE_CLOUD_STORE': '"1"' },
  }),
  plugins: [
    mode === 'cloud' && {
      name: 'owner-page',
      closeBundle: () => cpSync('worker/public', `${CLOUD_DIR}/owner`, { recursive: true }),
    },
    skillPack(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Learning OS',
        short_name: 'Learning OS',
        description: 'Interactive classrooms from your own Google Drive folders',
        lang: 'vi',
        start_url: '/',
        display: 'standalone',
        background_color: '#f8fafc',
        theme_color: '#2563eb',
        icons: [
          { src: '/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        // Answered by the server: signing in, the page for creating classes and the skills.
        navigateFallbackDenylist: [/^\/api\//, /^\/owner\//, /^\/skills\//],
        // Lessons must render offline, so the lazy chunks, math fonts and SQL engine are included.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,wasm}'],
        // For owners, who need a connection there anyway.
        globIgnores: ['owner/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}', 'worker/test/*.test.ts', 'build/*.test.ts'] },
}))
