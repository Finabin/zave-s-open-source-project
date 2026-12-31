import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  devtools: {
    // Remove this `apply` property to enable devtools for build as well
    apply: 'serve',
    hmr: true,
    open: false,
    // port: 5173,
    fs: {
      strict: true
    },
  },
  plugins: [react()],
  server: {
    // 局域网/外部可访问：监听所有网卡，而不是仅 localhost
    host: '0.0.0.0',
    port: 5173,
    strictPort: false,
    // 允许通过局域网 IP 或自定义域名访问
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
})
