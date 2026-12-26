import { jest } from '@jest/globals';

// Native modules with no JavaScript implementation under Jest.
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Safe-area insets come from native code; the library ships a Jest mock with zero insets.
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual<{ default: object }>('react-native-safe-area-context/jest/mock').default,
);

// Stripe's SDK is native. Its Jest mock stands in for PaymentSheet and the provider.
jest.mock('@stripe/stripe-react-native', () =>
  jest.requireActual('@stripe/stripe-react-native/jest/mock'),
);

// AdMob's SDK is native and ships no Jest mock. This stands in for the parts Cirqlu uses;
// tests that check the consent steps override it.
jest.mock('react-native-google-mobile-ads', () => {
  const mobileAds = { initialize: jest.fn(async () => []), setRequestConfiguration: jest.fn() };
  return {
    __esModule: true,
    default: () => mobileAds,
    AdsConsent: {
      gatherConsent: jest.fn(async () => ({ canRequestAds: false })),
      getConsentInfo: jest.fn(async () => ({ canRequestAds: false })),
      getGdprApplies: jest.fn(async () => false),
      getUserChoices: jest.fn(async () => ({})),
      showPrivacyOptionsForm: jest.fn(async () => ({})),
    },
    AdsConsentPrivacyOptionsRequirementStatus: {
      UNKNOWN: 'UNKNOWN',
      REQUIRED: 'REQUIRED',
      NOT_REQUIRED: 'NOT_REQUIRED',
    },
    MaxAdContentRating: { G: 'G', PG: 'PG', T: 'T', MA: 'MA' },
    TestIds: { NATIVE: 'test-native', ADAPTIVE_BANNER: 'test-adaptive-banner' },
    BannerAd: () => null,
    BannerAdSize: { INLINE_ADAPTIVE_BANNER: 'INLINE_ADAPTIVE_BANNER' },
    useNativeAd: () => ({ status: 'idle', nativeAd: null, error: null }),
    NativeAdView: () => null,
    NativeAsset: () => null,
    NativeMediaView: () => null,
    NativeAssetType: { ADVERTISER: 'advertiser', HEADLINE: 'headline', BODY: 'body' },
  };
});

// Analytics and error reports send nothing in tests. Tests that check an event replace this
// with their own mock; the tests of these modules use the real ones.
jest.mock('@/lib/analytics', () => ({
  analyticsAvailable: false,
  startAnalytics: jest.fn(),
  track: jest.fn(),
  trackScreen: jest.fn(),
  screenName: jest.fn(() => '/'),
  identifyUser: jest.fn(),
  resetUser: jest.fn(),
  readSharingUsage: jest.fn(async () => false),
  setSharingUsage: jest.fn(async () => undefined),
}));
jest.mock('@/lib/monitoring', () => ({
  monitoringEnabled: false,
  startMonitoring: jest.fn(),
  withMonitoring: <T>(root: T) => root,
  setMonitoringUser: jest.fn(),
  reportError: jest.fn(),
  wrapErrorBoundary: <T>(boundary: T) => boundary,
}));
