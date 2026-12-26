import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { useMyProfile } from '@/features/profile/queries';
import { useAuth } from '@/providers/auth-provider';

import { adsense, loadAdSense, showConsentMessage, whenGdprApplies } from './adsense';
import { ADS_OFF, type AdsContextValue } from './consent';

const AdsContext = createContext<AdsContextValue>({ ...ADS_OFF, openAdChoices: null });

/** Whether ads may load in the web app. */
export function useAds(): AdsContextValue {
  return useContext(AdsContext);
}

/**
 * Loads Google AdSense once a student is signed in, when this build has an AdSense
 * account. Google's consent messages ask for consent where the law requires it and decide
 * whether ads are personalized, so `personalized` stays false here: the web app's ads
 * don't read it. Where the GDPR applies, Ad privacy (Me) shows that message again.
 */
export function AdsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { data: profile } = useMyProfile();
  const signedIn = !!session && !!profile?.onboarded_at;
  const [ready, setReady] = useState(false);
  const [gdprApplies, setGdprApplies] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (!signedIn || !adsense.client || started.current) return;
    started.current = true;
    whenGdprApplies(() => setGdprApplies(true));
    // Without the script (an ad blocker, or offline) the web app simply shows no ads.
    loadAdSense().then(
      () => setReady(true),
      () => undefined,
    );
  }, [signedIn]);

  const openAdChoices =
    ready && gdprApplies
      ? async () => {
          showConsentMessage();
        }
      : null;

  return (
    <AdsContext.Provider value={{ ready, personalized: false, openAdChoices }}>
      {children}
    </AdsContext.Provider>
  );
}
