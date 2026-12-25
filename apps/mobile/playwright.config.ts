import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests drive the Expo web build against local Supabase.
 * Start the database first (`pnpm db:start` from the repo root); the dev server is
 * started here unless one is already running on port 8081.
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
  webServer: {
    command: 'pnpm exec expo start --web --port 8081',
    url: 'http://localhost:8081',
    reuseExistingServer: true,
    timeout: 300_000,
    env: { EXPO_NO_TELEMETRY: '1' },
  },
});
