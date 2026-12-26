/**
 * Builds the web app (the app for browsers) into dist/: a single-page app for a static host
 * (docs/launch/production.md, "The web app"). Run it with the build's settings in the
 * environment (apps/mobile/.env.example lists them):
 *
 *   pnpm --filter @cirqlu/mobile build:web
 *
 * It ignores .env files, so a local development setup can't end up in a release, and
 * refuses to build while a setting is missing or wrong (scripts/web-release.ts).
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

import { webReleaseProblems } from './web-release.ts';

const problems = webReleaseProblems(process.env);
if (problems.length > 0) {
  console.error(
    `The web app's settings aren't ready for a release build:\n- ${problems.join('\n- ')}\n` +
      'Set them in the build environment (see apps/mobile/.env.example).',
  );
  process.exit(1);
}

const result = spawnSync(
  'expo',
  ['export', '--platform', 'web', '--output-dir', 'dist', '--clear'],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      EXPO_NO_DOTENV: '1',
      EXPO_NO_TELEMETRY: '1',
      // The deployment's name in app.config.ts ("Cirqlu" or "Cirqlu Preview"), which the
      // page's title shows, without the AdMob IDs only the store apps need.
      APP_VARIANT: process.env.EXPO_PUBLIC_APP_ENV?.trim(),
      CIRQLU_WEB_BUILD: '1',
    },
  },
);
if (result.status !== 0) process.exit(result.status ?? 1);

// Hosts like Cloudflare Pages serve index.html for every page's address, unless the
// build has a 404.html, and read the headers from _headers (public/_headers).
for (const [file, wanted] of [
  ['dist/index.html', true],
  ['dist/_headers', true],
  ['dist/404.html', false],
] as const) {
  if (existsSync(file) !== wanted) {
    console.error(`The build ${wanted ? 'is missing' : 'should not have'} ${file}.`);
    process.exit(1);
  }
}
console.log('The web app is built in apps/mobile/dist.');
