import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, import.meta.dirname)
  if (mode === 'pages' && env.VITE_USE_EMULATORS !== 'false') {
    throw new Error('Для GitHub Pages укажите VITE_USE_EMULATORS=false.')
  }
  if (env.VITE_USE_EMULATORS === 'false') {
    const required = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_AUTH_DOMAIN', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_APP_ID']
    const missing = required.filter(key => !env[key]?.trim() || /^(demo-komsa-|replace-with-|your-project\b|your-firebase-)/.test(env[key]))
    if (missing.length) throw new Error(`Укажите конфигурацию веб-приложения Firebase: ${missing.join(', ')}.`)
  }

  return {
    base: env.VITE_BASE_PATH || '/',
    plugins: [react()],
    build: {
      rollupOptions: {
        input: {
          main: resolve(import.meta.dirname, 'index.html'),
          vote: resolve(import.meta.dirname, 'vote/index.html'),
          admin: resolve(import.meta.dirname, 'admin/index.html'),
        },
      },
    },
  }
})
