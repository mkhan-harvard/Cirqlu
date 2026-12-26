import { defineConfig } from '@playwright/test';

/** The payment functions with a fake Stripe (supabase/functions/dev-server.ts). */
const FUNCTIONS_ORIGIN = process.env.FUNCTIONS_ORIGIN ?? 'http://127.0.0.1:54329';

/**
 * End-to-end tests drive the Expo web build against local Supabase.
 * Start the database first (`pnpm db:start` from the repo root). The app's dev server and
 * the payment functions' dev server are started here unless they're already running. An
 * app dev server you start yourself needs the env below, or the checkout can't take cards
 * and the web app shows no ads.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 180_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.APP_URL ?? 'http://localhost:8081',
    viewport: { width: 390, height: 844 },
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  webServer: [
    {
      command: 'pnpm --filter @cirqlu/functions dev',
      url: `${FUNCTIONS_ORIGIN}/health`,
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'pnpm exec expo start --web --port 8081',
      url: 'http://localhost:8081',
      reuseExistingServer: true,
      timeout: 300_000,
      env: {
        EXPO_NO_TELEMETRY: '1',
        EXPO_PUBLIC_FUNCTIONS_URL: `${FUNCTIONS_ORIGIN}/functions/v1`,
        // The checkout's card form, with the dev server's stand-in for Stripe.js. Any
        // test-mode key works with it.
        EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_local',
        EXPO_PUBLIC_STRIPE_JS_URL: `${FUNCTIONS_ORIGIN}/__fake-stripe/stripe.js`,
        // AdSense ads, which the tests fill from a stand-in (e2e/fake-adsense.js).
        EXPO_PUBLIC_ADSENSE_CLIENT: 'ca-pub-0000000000000000',
        EXPO_PUBLIC_ADSENSE_FEED_SLOT: '1111111111',
        EXPO_PUBLIC_ADSENSE_LISTING_SLOT: '2222222222',
      },
    },
  ],
});
