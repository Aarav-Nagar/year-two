import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  timeout: 20000,
  use: {
    baseURL: 'http://127.0.0.1:4173',
    // Locally, BROWSER_CHANNEL=msedge uses the installed Edge; CI installs Chromium.
    channel: process.env.BROWSER_CHANNEL || undefined,
  },
  webServer: { command: 'node serve.js 4173', url: 'http://127.0.0.1:4173', reuseExistingServer: false },
});
