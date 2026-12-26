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
