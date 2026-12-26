import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

export default defineConfig([
  ...nextVitals,
  ...nextTypescript,
  globalIgnores(['.next/**', 'out/**', 'next-env.d.ts', 'playwright-report/**', 'test-results/**']),
  {
    rules: {
      // Listing photos come from Supabase Storage at their real size, already resized by
      // the app; the static export has no image optimizer for next/image to use.
      '@next/next/no-img-element': 'off',
    },
  },
]);
