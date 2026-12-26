import type { ReactNode } from 'react';

import { ADS_OFF, type AdsContextValue } from './consent';

/** AdMob has no web SDK: the web build shows no ads. */
export function AdsProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

const NO_ADS: AdsContextValue = { ...ADS_OFF, openAdChoices: null };

export function useAds(): AdsContextValue {
  return NO_ADS;
}
