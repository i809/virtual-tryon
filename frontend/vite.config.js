import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const R2_DEV_BUCKET = 'https://pub-4b27a467832246649c29ec5594ab497a.r2.dev'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    compressHTML: true
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true
      },
      '/r2-video': {
        target: R2_DEV_BUCKET,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/r2-video/, ''),
        configure: (proxy) => {
          proxy.on('proxyRes', (proxyRes) => {
            proxyRes.headers['Access-Control-Allow-Origin'] = '*'
          })
        }
      }
    }
  }
})
