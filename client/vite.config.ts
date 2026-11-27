import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'

const apiTarget = process.env.MERIDIAN_API_URL ?? 'http://localhost:5080'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), vuetify({ autoImport: true })],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // Vuetify components are auto-imported on demand; excluding vuetify from pre-bundling avoids
  // Vite's "optimized dependencies changed. reloading" full-page reloads during development.
  optimizeDeps: {
    exclude: ['vuetify'],
    include: ['vue', 'vue-router', 'pinia', 'axios'],
  },
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin in dev: the browser calls /api on Vite, which proxies to ASP.NET Core.
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/health': { target: apiTarget, changeOrigin: true },
    },
  },
  build: {
    sourcemap: true,
    chunkSizeWarningLimit: 1500,
  },
})
