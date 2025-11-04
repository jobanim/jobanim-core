import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:8080',
    headless: true,
    trace: 'on-first-retry',
  },
  // Ne démarre PAS api.js si E2E_NO_SERVER=1 (pratique si ton API tourne déjà)
  webServer: process.env.E2E_NO_SERVER ? undefined : {
    command: 'node api.js',
    port: 8080,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
