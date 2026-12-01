import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './specs',
  timeout: 45000,
  expect: { timeout: 15000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.EASYFILE_TEST_BASE_URL || 'http://127.0.0.1:8765',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    ignoreHTTPSErrors: false
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
    // Simulate Mobile Safari's WebKit engine and iPhone touch/viewport behaviour.
    // Keep this lane focused on the original DOCX outage and mobile navigation.
    // Physical iOS Safari still requires separate device acceptance testing.
    {
      name: 'iphone-webkit-docx',
      testMatch: ['**/enterprise-docx-offline.spec.mjs', '**/navigation-mobile.spec.mjs'],
      use: {
        ...devices['iPhone 13'],
        // The production origin retains strict certificate checks.
        // Local CI uses a one-day, self-signed loopback certificate because
        // CSP upgrade-insecure-requests requires HTTPS for every subresource.
        baseURL: process.env.EASYFILE_TEST_BASE_URL || 'https://127.0.0.1:8766',
        ignoreHTTPSErrors: !process.env.EASYFILE_TEST_BASE_URL
      }
    }
  ]
});
