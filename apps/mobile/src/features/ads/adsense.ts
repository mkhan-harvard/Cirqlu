import { env } from '@/lib/env';

/**
 * Google AdSense, which shows the web app's ads (the apps use AdMob). Web only: imported
 * just by `.web.tsx` files, since it works on the page itself.
 *
 * Consent is Google's job here. The messages set up in AdSense (Privacy & messaging) ask
 * for consent where the law requires it, and AdSense decides from the answers whether ads
 * are personalized.
 */

const SCRIPT_URL = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';

/** The places the web app shows ads. */
export type AdSenseSlot = 'feed' | 'listing';

export const adsense = {
  /** The AdSense publisher ID (ca-pub-…). Empty when this build shows no ads. */
  client: env.adsense.client,
  /** The ad unit for each place, from AdSense > Ads > By ad unit. */
  slots: {
    feed: env.adsense.feedSlot,
    listing: env.adsense.listingSlot,
  } satisfies Record<AdSenseSlot, string>,
  /**
   * Builds other than production ask for test ads, which AdSense doesn't count or pay
   * for: clicks on your own live ads break its rules.
   */
  test: env.appEnv !== 'production',
};

/** Google's consent tools (Funding Choices), once AdSense loads them. */
type GoogleConsentTools = {
  callbackQueue: { push(...callbacks: ConsentCallbacks[]): unknown };
  /** Shows the consent message again, so the person can change their answers. */
  showRevocationMessage?: () => void;
};

type ConsentCallbacks = {
  /** Called once the IAB's consent API (`__tcfapi`) is there to ask. */
  CONSENT_API_READY?: () => void;
};

/** The part of the IAB's consent data (TCF 2) Cirqlu reads. */
type ConsentData = { gdprApplies?: boolean; listenerId?: number };

declare global {
  interface Window {
    adsbygoogle?: { push(params: object): unknown };
    googlefc?: Partial<GoogleConsentTools>;
    __tcfapi?: (
      command: string,
      version: 2,
      callback: (data: ConsentData, success: boolean) => void,
      parameter?: unknown,
    ) => void;
  }
}

let loading: Promise<void> | null = null;

/**
 * Adds AdSense's script to the page, once. Rejects when it can't load, as when an ad
 * blocker stops it: the web app then shows no ads.
 */
export function loadAdSense(): Promise<void> {
  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `${SCRIPT_URL}?client=${encodeURIComponent(adsense.client)}`;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("AdSense's script didn't load."));
    document.head.appendChild(script);
  });
  return loading;
}

/**
 * Calls back if the GDPR applies to this visitor (the EEA, the UK and Switzerland), where
 * people must be able to change their consent later. Call before `loadAdSense`, so the
 * request is waiting when Google's consent tools load. Elsewhere nothing is called: in
 * US states with privacy laws, Google's message adds its own "Do not sell or share" link.
 */
export function whenGdprApplies(callback: () => void) {
  const tools = (window.googlefc ??= {});
  const queue = (tools.callbackQueue ??= [] as ConsentCallbacks[]);
  queue.push({
    CONSENT_API_READY: () => {
      window.__tcfapi?.('addEventListener', 2, (data, success) => {
        if (!success || typeof data.gdprApplies !== 'boolean') return;
        window.__tcfapi?.('removeEventListener', 2, () => undefined, data.listenerId);
        if (data.gdprApplies) callback();
      });
    },
  });
}

/** Shows Google's consent message again, where the person can change their answers. */
export function showConsentMessage() {
  window.googlefc?.showRevocationMessage?.();
}
