import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // the chart library alone is ~560 kB minified (158 kB gzipped); it gets its own cached file below
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks: { charts: ['recharts'], motion: ['motion'] },
      },
    },
  },
  server: {
    // /api/* goes to the FastAPI backend, so the browser never needs CORS
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
