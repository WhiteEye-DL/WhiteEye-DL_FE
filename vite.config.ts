/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const target = loadEnv(mode, process.cwd(), 'WHITEEYE_').WHITEEYE_API_TARGET || 'http://127.0.0.1:8000'
  const proxy = {
    '/api': { target },
    '/ws': { target, ws: true },
  }
  return {
    plugins: [react()],
    server: { proxy },
    preview: { proxy },
    test: { environment: 'jsdom' },
  }
})
