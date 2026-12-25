import { defineConfig, devices } from '@playwright/test'

process.env.RAYON_NUM_THREADS = '2'
process.env.UV_THREADPOOL_SIZE = '2'

export default defineConfig({
  testDir: './e2e',
  timeout: 120000,
  expect: { timeout: 12000 },
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:5174', actionTimeout: 15000, navigationTimeout: 20000, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5174 --strictPort --bypass-lock',
    url: 'http://127.0.0.1:5174',
    reuseExistingServer: false,
    env: {
      VITE_USE_EMULATORS: 'true', VITE_FIREBASE_PROJECT_ID: 'demo-komsa-e2e',
      VITE_FIREBASE_API_KEY: 'demo-komsa-e2e-key', VITE_FIREBASE_AUTH_DOMAIN: 'demo-komsa-e2e.firebaseapp.com', VITE_AUTH_EMULATOR_PORT: '9100',
      NODE_OPTIONS: '--max-old-space-size=192', RAYON_NUM_THREADS: '2', UV_THREADPOOL_SIZE: '2',
    },
  },
})
