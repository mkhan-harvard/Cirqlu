import { defineConfig } from '@playwright/test';

import readLocalSupabase from '@cirqlu/integration-tests/global-setup';

/** The functions with a fake Stripe (supabase/functions/dev-server.ts). */
const FUNCTIONS_ORIGIN = process.env.FUNCTIONS_ORIGIN ?? 'http://127.0.0.1:54329';
const CONSOLE_URL = process.env.CONSOLE_URL ?? 'http://localhost:3100';

// The local stack's URL and keys, from `supabase status`: the console gets the public ones,
// and the tests use the secret one to set up students and check what changed.
readLocalSupabase();

/**
 * End-to-end tests drive the console in a browser against local Supabase. Start the
 * database first (`pnpm db:start` from the repo root). The functions' dev server and the
 * console are started here unless they're already running.
 *
 * Students and their orders are set up through the API, the way the app makes them; staff
 * sign in and do their part in the console.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: CONSOLE_URL,
    viewport: { width: 1440, height: 960 },
    screenshot: 'only-on-failure',
    trace: 'off',
  },
  projects: [
    // Signs a moderator and an admin in through the console and saves their sessions.
    { name: 'staff', testMatch: /staff\.setup\.ts/ },
    { name: 'console', testMatch: /\.spec\.ts/, dependencies: ['staff'] },
  ],
  webServer: [
    {
      command: 'pnpm --filter @cirqlu/functions dev',
      url: `${FUNCTIONS_ORIGIN}/health`,
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: 'pnpm exec next dev --port 3100',
      url: CONSOLE_URL,
      reuseExistingServer: true,
      timeout: 120_000,
      env: {
        NEXT_TELEMETRY_DISABLED: '1',
        NEXT_PUBLIC_SUPABASE_URL: process.env.SUPABASE_API_URL!,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY!,
        NEXT_PUBLIC_FUNCTIONS_URL: `${FUNCTIONS_ORIGIN}/functions/v1`,
      },
    },
  ],
});
