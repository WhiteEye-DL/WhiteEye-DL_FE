/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'WHITEEYE_')
  const target = env.WHITEEYE_API_TARGET || 'http://127.0.0.1:8000'
  const prometheus = env.WHITEEYE_PROMETHEUS_TARGET || 'http://127.0.0.1:9090'
  const proxy = {
    '/api': { target },
    '/ws': { target, ws: true },
    // 운영 상태: Grafana와 같은 PromQL을 Prometheus에 직접 묻는다
    '/prom': { target: prometheus, rewrite: (path: string) => path.replace(/^\/prom/, '') },
  }
  return {
    plugins: [react()],
    server: { proxy },
    preview: { proxy },
    test: { environment: 'jsdom' },
  }
})
