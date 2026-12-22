import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Адрес Django для прокси. Локально это 127.0.0.1:8000, в Docker-сети — http://web:8000
// (см. docker-compose.yml, переменная VITE_PROXY_TARGET).
const apiTarget = process.env.VITE_PROXY_TARGET || 'http://127.0.0.1:8000'
// В Docker dev-сервер должен слушать 0.0.0.0, иначе порт 5173 не виден с хоста.
// Без переменной поведение прежнее — Vite слушает localhost.
const devHost = process.env.VITE_DEV_HOST || undefined
// Иногда горячая перезагрузка не видит правки в примонтированном томе (Windows) —
// тогда помогает polling: VITE_USE_POLLING=1.
const usePolling = process.env.VITE_USE_POLLING === '1'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: devHost,
    port: 5173,
    strictPort: true,
    // Vite отклоняет запросы с незнакомым заголовком Host — это защита от
    // DNS-перепривязки. Для демонстрации сайт открывают через временный
    // туннель Cloudflare, и без этого списка он отвечал бы «403 Forbidden».
    // Домен туннеля каждый раз новый, но суффикс постоянный, поэтому
    // разрешаем весь домен, а не конкретный адрес.
    allowedHosts: ['.trycloudflare.com', 'localhost', '127.0.0.1'],
    watch: usePolling ? { usePolling: true, interval: 300 } : undefined,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
      '/media': { target: apiTarget, changeOrigin: true },
      '/static': { target: apiTarget, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    minify: 'terser',
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      onwarn(warning, warn) {
        const message = warning?.message ?? ''
        if (
          warning?.code === 'MODULE_LEVEL_DIRECTIVE' ||
          warning?.code === 'SOURCEMAP_ERROR' ||
          /use client|sourcemap/i.test(message)
        ) {
          return
        }
        warn(warning)
      },
      output: {
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined
          if (id.includes('react-router')) return 'router'
          if (id.includes('recharts') || id.includes('victory-vendor') || id.includes('/d3/')) return 'charts'
          if (id.includes('react-dom') || id.includes('/react/') || id.includes('/scheduler/')) return 'react'
          return 'vendor'
        },
      },
    },
  },
})
