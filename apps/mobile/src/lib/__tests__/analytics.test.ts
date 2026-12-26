import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockEnv = { posthogKey: 'phc_test', posthogHost: 'https://eu.i.posthog.com' };
const mockConstructed: { key: string; options: Record<string, unknown> }[] = [];
const mockCalls: [string, ...unknown[]][] = [];
let mockOptedOut = false;

jest.unmock('@/lib/analytics');
jest.mock('@/lib/env', () => ({ env: mockEnv }));
jest.mock('posthog-react-native', () => {
  class FakePostHog {
    constructor(key: string, options: Record<string, unknown>) {
      mockConstructed.push({ key, options });
    }
    capture(...args: unknown[]) {
      mockCalls.push(['capture', ...args]);
    }
    async screen(...args: unknown[]) {
      mockCalls.push(['screen', ...args]);
    }
    identify(...args: unknown[]) {
      mockCalls.push(['identify', ...args]);
    }
    async register(...args: unknown[]) {
      mockCalls.push(['register', ...args]);
    }
    reset(...args: unknown[]) {
      mockCalls.push(['reset', ...args]);
    }
    async ready() {}
    get optedOut() {
      return mockOptedOut;
    }
    async optIn() {
      mockOptedOut = false;
    }
    async optOut() {
      mockOptedOut = true;
    }
  }
  return {
    __esModule: true,
    default: FakePostHog,
    PostHogPersistedProperty: { OptedOut: 'opted_out' },
  };
});

type Analytics = typeof import('../analytics');

/** Loads analytics.ts afresh, so it reads the key set for the test. */
function load(key: string): Analytics {
  mockEnv.posthogKey = key;
  let loaded: Analytics | undefined;
  jest.isolateModules(() => {
    loaded = jest.requireActual<Analytics>('../analytics');
  });
  return loaded!;
}

beforeEach(() => {
  mockConstructed.length = 0;
  mockCalls.length = 0;
  mockOptedOut = false;
});

describe('analytics with a PostHog key', () => {
  it('starts one client, without location or session replay', () => {
    const analytics = load('phc_test');
    analytics.startAnalytics();
    analytics.startAnalytics();
    expect(mockConstructed).toEqual([
      {
        key: 'phc_test',
        options: {
          host: 'https://eu.i.posthog.com',
          captureAppLifecycleEvents: true,
          personProfiles: 'identified_only',
          disableGeoip: true,
          enableSessionReplay: false,
        },
      },
    ]);
  });

  it('puts every funnel step in its listing group', () => {
    const analytics = load('phc_test');
    analytics.startAnalytics();
    analytics.track('offer_sent', { listing_id: 'listing-1', amount_cents: 2000, counter: false });
    expect(mockCalls).toEqual([
      [
        'capture',
        'offer_sent',
        {
          listing_id: 'listing-1',
          amount_cents: 2000,
          counter: false,
          $groups: { listing: 'listing-1' },
        },
      ],
    ]);
  });

  it('names the account by id, with its campus', () => {
    const analytics = load('phc_test');
    analytics.startAnalytics();
    analytics.identifyUser('user-1', 'campus-1');
    analytics.identifyUser('staff-1', null);
    expect(mockCalls).toEqual([
      ['identify', 'user-1', { campus_id: 'campus-1' }],
      ['register', { campus_id: 'campus-1' }],
      ['identify', 'staff-1', undefined],
      ['register', { campus_id: null }],
    ]);
  });

  it('keeps a choice to stop sharing when the account signs out', async () => {
    const analytics = load('phc_test');
    analytics.startAnalytics();
    await expect(analytics.readSharingUsage()).resolves.toBe(true);
    await analytics.setSharingUsage(false);
    await expect(analytics.readSharingUsage()).resolves.toBe(false);
    analytics.resetUser();
    expect(mockCalls).toContainEqual(['reset', ['opted_out']]);
    await analytics.setSharingUsage(true);
    await expect(analytics.readSharingUsage()).resolves.toBe(true);
  });

  it('records screens by route', () => {
    const analytics = load('phc_test');
    analytics.startAnalytics();
    analytics.trackScreen(analytics.screenName(['listing', '[id]']));
    expect(mockCalls).toEqual([['screen', '/listing/[id]']]);
  });
});

describe('screenName', () => {
  it('leaves out route groups', () => {
    const { screenName } = load('phc_test');
    expect(screenName(['(tabs)'])).toBe('/');
    expect(screenName(['(tabs)', 'search'])).toBe('/search');
    expect(screenName(['(auth)', 'code'])).toBe('/code');
    expect(screenName(['checkout', '[orderId]'])).toBe('/checkout/[orderId]');
  });
});

describe('analytics without a key', () => {
  it('sends nothing and offers no switch', async () => {
    const analytics = load('');
    analytics.startAnalytics();
    analytics.track('listing_created', {
      listing_id: 'listing-1',
      kind: 'item',
      category_id: 'category-1',
      price_cents: 2500,
      photos: 1,
      from_draft: false,
    });
    analytics.identifyUser('user-1', 'campus-1');
    analytics.resetUser();
    expect(analytics.analyticsAvailable).toBe(false);
    await expect(analytics.readSharingUsage()).resolves.toBe(false);
    expect(mockConstructed).toEqual([]);
    expect(mockCalls).toEqual([]);
  });
});
