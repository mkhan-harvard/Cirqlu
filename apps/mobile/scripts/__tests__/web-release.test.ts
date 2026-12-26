import { describe, expect, it } from '@jest/globals';

import { webReleaseProblems } from '../web-release';

/** A production build's settings, all set and well formed. */
const PRODUCTION = {
  EXPO_PUBLIC_APP_ENV: 'production',
  EXPO_PUBLIC_SUPABASE_URL: 'https://abcdefghijklmnop.supabase.co',
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_sample',
  EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_live_sample',
  EXPO_PUBLIC_WEBSITE_URL: 'https://cirqlu.app',
  EXPO_PUBLIC_SUPPORT_EMAIL: 'support@cirqlu.app',
};

describe('webReleaseProblems', () => {
  it('passes a complete production build, with or without ads', () => {
    expect(webReleaseProblems(PRODUCTION)).toEqual([]);
    expect(
      webReleaseProblems({
        ...PRODUCTION,
        EXPO_PUBLIC_ADSENSE_CLIENT: 'ca-pub-1234567890123456',
        EXPO_PUBLIC_ADSENSE_FEED_SLOT: '1234567890',
        EXPO_PUBLIC_ADSENSE_LISTING_SLOT: '2345678901',
        EXPO_PUBLIC_SENTRY_DSN: 'https://key@o1.ingest.us.sentry.io/2',
      }),
    ).toEqual([]);
  });

  it('needs to know which deployment the build is for', () => {
    const { EXPO_PUBLIC_APP_ENV: _, ...rest } = PRODUCTION;
    expect(webReleaseProblems(rest)).toContain(
      'EXPO_PUBLIC_APP_ENV must be production or preview.',
    );
    expect(webReleaseProblems({ ...PRODUCTION, EXPO_PUBLIC_APP_ENV: 'development' })).toContain(
      'EXPO_PUBLIC_APP_ENV must be production or preview.',
    );
  });

  it('refuses local and plain http addresses', () => {
    for (const url of ['http://127.0.0.1:54321', 'https://localhost:54321', 'http://example.com']) {
      expect(webReleaseProblems({ ...PRODUCTION, EXPO_PUBLIC_SUPABASE_URL: url })).toEqual([
        `EXPO_PUBLIC_SUPABASE_URL must be a public https:// address, not "${url}".`,
      ]);
    }
    expect(
      webReleaseProblems({ ...PRODUCTION, EXPO_PUBLIC_FUNCTIONS_URL: 'http://127.0.0.1:54329' }),
    ).toHaveLength(1);
  });

  it("needs production's live Stripe key, and no fake Stripe", () => {
    expect(
      webReleaseProblems({ ...PRODUCTION, EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_sample' }),
    ).toEqual([
      'EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY must be the live key (pk_live_…) in production.',
    ]);
    expect(
      webReleaseProblems({ ...PRODUCTION, EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'sk_live_sample' }),
    ).toEqual(['EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY must be a Stripe publishable key (pk_…).']);
    expect(
      webReleaseProblems({
        ...PRODUCTION,
        EXPO_PUBLIC_STRIPE_JS_URL: 'http://127.0.0.1:54329/__fake-stripe/stripe.js',
      }),
    ).toEqual([
      'EXPO_PUBLIC_STRIPE_JS_URL is only for development with the fake Stripe. Unset it.',
    ]);
  });

  it('lets a preview build use test keys and the default links', () => {
    expect(
      webReleaseProblems({
        EXPO_PUBLIC_APP_ENV: 'preview',
        EXPO_PUBLIC_SUPABASE_URL: 'https://staging.supabase.co',
        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_sample',
        EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_sample',
      }),
    ).toEqual([]);
  });

  it('lists everything a production build is missing', () => {
    expect(webReleaseProblems({ EXPO_PUBLIC_APP_ENV: 'production' })).toEqual([
      'EXPO_PUBLIC_SUPABASE_URL is not set.',
      'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set.',
      'EXPO_PUBLIC_WEBSITE_URL is not set.',
      "EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY is not set, so the web app couldn't take payments.",
      'EXPO_PUBLIC_SUPPORT_EMAIL must be the address students write to.',
    ]);
  });

  it('needs all of the AdSense settings once one is set', () => {
    expect(
      webReleaseProblems({ ...PRODUCTION, EXPO_PUBLIC_ADSENSE_CLIENT: 'pub-1234567890123456' }),
    ).toEqual([
      'EXPO_PUBLIC_ADSENSE_CLIENT must be the AdSense publisher ID (ca-pub- and 16 digits).',
      'EXPO_PUBLIC_ADSENSE_FEED_SLOT must be an AdSense ad unit ID.',
      'EXPO_PUBLIC_ADSENSE_LISTING_SLOT must be an AdSense ad unit ID.',
    ]);
  });
});
