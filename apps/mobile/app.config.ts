import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Which build this is. EAS sets APP_VARIANT for each build profile (eas.json), so a
 * development build, a preview build and the store app can be installed side by side, each
 * with its own name, app ID and link scheme. `expo start` builds the development variant.
 */
const VARIANTS = {
  development: { name: 'Cirqlu Dev', id: 'com.cirqlu.app.dev', scheme: 'cirqlu-dev' },
  preview: { name: 'Cirqlu Preview', id: 'com.cirqlu.app.preview', scheme: 'cirqlu-preview' },
  production: { name: 'Cirqlu', id: 'com.cirqlu.app', scheme: 'cirqlu' },
} as const;
type Variant = keyof typeof VARIANTS;

function readVariant(): Variant {
  const value = process.env.APP_VARIANT?.trim() || 'development';
  if (!(value in VARIANTS)) {
    throw new Error(`APP_VARIANT must be development, preview or production, not "${value}".`);
  }
  return value as Variant;
}

const variant = readVariant();
const { name, id, scheme } = VARIANTS[variant];

// Google's sample AdMob apps, which only serve test ads. Development and preview builds use
// them, so the team never taps real ads. The store build needs Cirqlu's own (AdMob > Apps >
// App settings), set as EAS environment variables for the production environment.
const ADMOB_SAMPLE_APPS = {
  ios: 'ca-app-pub-3940256099942544~1458002511',
  android: 'ca-app-pub-3940256099942544~3347511713',
};

// The web app's build (scripts/build-web.ts) has no AdMob: the web app shows AdSense ads.
const webBuild = process.env.CIRQLU_WEB_BUILD === '1';

function admobAppId(platform: 'ios' | 'android'): string {
  if (variant !== 'production' || webBuild) return ADMOB_SAMPLE_APPS[platform];
  const key = platform === 'ios' ? 'ADMOB_IOS_APP_ID' : 'ADMOB_ANDROID_APP_ID';
  const value = process.env[key]?.trim() ?? '';
  if (!/^ca-app-pub-\d{16}~\d{10}$/.test(value)) {
    throw new Error(
      `${key} must be Cirqlu's AdMob app ID (ca-app-pub-…~…) for a production build. ` +
        'See docs/launch/production.md.',
    );
  }
  return value;
}

const VIOLET = '#5B32F0';
const VIOLET_900 = '#21114F';
const CAMERA_USE =
  "Cirqlu uses the camera to take pictures of what you're selling and to scan a buyer's " +
  'handoff code at the meetup.';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name,
  slug: 'cirqlu',
  // The version people see in the stores. EAS counts build numbers (eas.json).
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme,
  userInterfaceStyle: 'automatic',
  ...(process.env.EAS_OWNER ? { owner: process.env.EAS_OWNER } : {}),
  ios: {
    // An Icon Composer bundle: iOS 26 draws its layers as Liquid Glass.
    icon: './assets/cirqlu.icon',
    bundleIdentifier: id,
    supportsTablet: false,
    config: {
      // HTTPS only, which is exempt from US export rules, so App Store Connect doesn't ask.
      usesNonExemptEncryption: false,
    },
    privacyManifests: {
      // Why the app and the libraries in it call APIs Apple asks about. Libraries ship their
      // own manifests too, but static builds can drop them, so the reasons are listed here.
      NSPrivacyAccessedAPITypes: [
        {
          // React Native, AsyncStorage, Google Mobile Ads and Sentry read and write app
          // settings.
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
          NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
        },
        {
          // React Native and expo-file-system read file dates of files the app made.
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp',
          NSPrivacyAccessedAPITypeReasons: ['C617.1', '0A2A.1', '3B52.1'],
        },
        {
          // React Native and Sentry measure time since the phone started, for timings.
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime',
          NSPrivacyAccessedAPITypeReasons: ['35F9.1'],
        },
        {
          // expo-file-system and Sentry check free space before writing files.
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace',
          NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'],
        },
      ],
      // Cirqlu's own code doesn't track. Google Mobile Ads declares its use of data for
      // personalized ads (shown only to people who allow tracking) in its own manifest.
      NSPrivacyTracking: false,
      NSPrivacyCollectedDataTypes: [
        collected('EmailAddress', ['AppFunctionality']),
        collected('Name', ['AppFunctionality']),
        collected('PhotosorVideos', ['AppFunctionality']),
        // Chat messages, and listings, reviews and reports.
        collected('EmailsOrTextMessages', ['AppFunctionality']),
        collected('OtherUserContent', ['AppFunctionality']),
        collected('PurchaseHistory', ['AppFunctionality']),
        // Sellers' earnings and cash-outs. Card and bank details go to Stripe, not Cirqlu.
        collected('OtherFinancialInfo', ['AppFunctionality']),
        // The account ID that crash reports and usage analytics carry.
        collected('UserID', ['AppFunctionality', 'Analytics']),
        // Sentry, when the build has a DSN.
        collected('CrashData', ['AppFunctionality']),
        collected('PerformanceData', ['AppFunctionality']),
        // PostHog, when the build has a key and the person shares usage data.
        collected('ProductInteraction', ['Analytics']),
      ],
    },
  },
  android: {
    adaptiveIcon: {
      backgroundColor: VIOLET,
      foregroundImage: './assets/images/android-icon-foreground.png',
      monochromeImage: './assets/images/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    package: id,
    blockedPermissions: [
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
    ],
  },
  web: {
    output: 'single',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        backgroundColor: VIOLET,
        image: './assets/images/splash-icon.png',
        imageWidth: 100,
        dark: { backgroundColor: VIOLET_900, image: './assets/images/splash-icon.png' },
      },
    ],
    'expo-secure-store',
    [
      'expo-image-picker',
      {
        photosPermission:
          'Cirqlu uses your photos so you can add pictures to your listings, shop and profile.',
        cameraPermission: CAMERA_USE,
        microphonePermission: false,
      },
    ],
    [
      'expo-notifications',
      {
        // Android draws the small icon in one color, so it gets the mark in white.
        icon: './assets/images/notification-icon.png',
        color: VIOLET,
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission: CAMERA_USE,
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      '@stripe/stripe-react-native',
      {
        // Register it with Apple, with Stripe's certificate (docs/launch/production.md).
        merchantIdentifier: 'merchant.com.cirqlu.app',
        enableGooglePay: true,
        disableSPM: true,
      },
    ],
    [
      'react-native-google-mobile-ads',
      {
        iosAppId: admobAppId('ios'),
        androidAppId: admobAppId('android'),
        delayAppMeasurementInit: true,
        skAdNetworkItems: ['cstr6suwn9.skadnetwork'],
      },
    ],
    [
      'expo-tracking-transparency',
      {
        userTrackingPermission:
          'Cirqlu uses this to show ads that are more relevant to you. You see the same number ' +
          'of ads either way.',
      },
    ],
    '@sentry/react-native',
    'expo-localization',
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  extra: {
    ...config.extra,
    variant,
    // `eas init` prints the project ID; set it as EAS_PROJECT_ID where builds are started.
    ...(process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {}),
  },
});

/** An entry of the privacy manifest: data Cirqlu collects, tied to the account, not tracking. */
function collected(type: string, purposes: string[]) {
  return {
    NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
    NSPrivacyCollectedDataTypeLinked: true,
    NSPrivacyCollectedDataTypeTracking: false,
    NSPrivacyCollectedDataTypePurposes: purposes.map(
      (purpose) => `NSPrivacyCollectedDataTypePurpose${purpose}`,
    ),
  };
}
