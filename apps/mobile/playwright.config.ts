import { defineConfig } from '@playwright/test';

/** The payment functions with a fake Stripe (supabase/functions/dev-server.ts). */
const FUNCTIONS_ORIGIN = process.env.FUNCTIONS_ORIGIN ?? 'http://127.0.0.1:54329';

/**
 * End-to-end tests drive the Expo web build against local Supabase.
 * Start the database first (`pnpm db:start` from the repo root). The app's dev server and
 * the payment functions' dev server are started here unless they're already running.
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
      },
    },
  ],
});
