import { defineConfig } from '@playwright/test';

const SITE_URL = process.env.SITE_E2E_URL ?? 'http://127.0.0.1:3200';

/**
 * Builds the site with sample release settings and serves the exported files the way a
 * static host would, then checks the pages in a browser.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: SITE_URL,
    viewport: { width: 1280, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  webServer: {
    command: 'pnpm build:release && node e2e/serve.mjs',
    url: `${SITE_URL}/`,
    reuseExistingServer: true,
    timeout: 240_000,
    env: {
      NEXT_TELEMETRY_DISABLED: '1',
      SITE_COMPANY: 'Example Marketplace, Inc.',
      SITE_ADDRESS: '1 Example St, Cambridge, MA 02138',
      SITE_GOVERNING_STATE: 'Massachusetts',
      SITE_SUPPORT_EMAIL: 'help@example.com',
      SITE_EFFECTIVE_DATE: 'September 1, 2027',
      SITE_URL: 'https://example.com',
      SITE_ADMOB_PUBLISHER_ID: 'pub-1234567890123456',
      SITE_ADSENSE_PUBLISHER_ID: 'pub-6543210987654321',
      SITE_PLAY_STORE_URL: 'https://play.google.com/store/apps/details?id=com.cirqlu.app',
    },
  },
});
