import { Platform } from 'react-native';
import { TestIds } from 'react-native-google-mobile-ads';

import { env } from '@/lib/env';

/**
 * Google's test ads in development builds and wherever no real unit is set: clicking your
 * own live ads breaks AdMob's rules.
 */
function unit(real: { ios: string; android: string }, test: string): string {
  const id = Platform.OS === 'ios' ? real.ios : real.android;
  return __DEV__ || !id ? test : id;
}

export const adUnits = {
  /** The native ad card between listings in the home feed. */
  feed: unit(env.admobUnits.feed, TestIds.NATIVE),
  /** The banner on a listing's page. */
  banner: unit(env.admobUnits.banner, TestIds.ADAPTIVE_BANNER),
};
