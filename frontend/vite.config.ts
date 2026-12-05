import { fileURLToPath, URL } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return

          if (id.includes('/@xyflow/') || id.includes('/zustand/')) {
            return 'graph-vendor'
          }

          if (
            id.includes('/recharts/') ||
            id.includes('/victory-vendor/') ||
            id.includes('/react-smooth/') ||
            /\/d3-[^/]+\//.test(id)
          ) {
            return 'charts-vendor'
          }

          if (
            id.includes('/framer-motion/') ||
            id.includes('/motion-dom/') ||
            id.includes('/motion-utils/')
          ) {
            return 'motion-vendor'
          }

          if (
            id.includes('/react-dom/') ||
            id.includes('/react-router') ||
            id.includes('/react/') ||
            id.includes('/scheduler/')
          ) {
            return 'react-vendor'
          }
        },
      },
    },
  },
})
