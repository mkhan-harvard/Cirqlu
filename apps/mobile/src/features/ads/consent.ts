/**
 * The steps before Cirqlu may show ads: Google's consent form where the law requires one,
 * then iOS's tracking question, then starting the ads SDK. Kept free of native modules so
 * the order and the outcome can be tested.
 */

/** What ads the app may show. */
export type AdsState = {
  /** Consent is settled and the ads SDK has started, so ads may load. */
  ready: boolean;
  /** Ads may be personalized. Otherwise every request asks for non-personalized ads. */
  personalized: boolean;
};

export const ADS_OFF: AdsState = { ready: false, personalized: false };

/** What screens get from the ads provider. */
export type AdsContextValue = AdsState & {
  /**
   * Opens where the person changes their ad choices: Google's privacy options where the law
   * requires them, or the app's page in iOS Settings for tracking. Null where there's none.
   */
  openAdChoices: (() => Promise<void>) | null;
};

/** iOS's tracking permission, or "unavailable" where there's no such question (Android). */
export type TrackingStatus = 'granted' | 'denied' | 'undetermined' | 'unavailable';

export type ConsentSteps = {
  /** Updates consent and shows Google's form if the person must answer it. */
  gatherConsent(): Promise<{ canRequestAds: boolean }>;
  /** Consent from earlier sessions, for when this session's update fails (offline). */
  lastConsent(): Promise<{ canRequestAds: boolean }>;
  /** Whether Google's form allows personalized ads (true where no form applies). */
  personalizedAllowed(): Promise<boolean>;
  trackingStatus(): Promise<TrackingStatus>;
  /**
   * Explains, then asks iOS's tracking question. Resolves with the answer, or with
   * "undetermined" if the person closed the explanation.
   */
  askTracking(): Promise<TrackingStatus>;
  startAds(): Promise<void>;
};

/**
 * Runs the steps in order. People who say no still see ads, non-personalized ones. Where
 * Google's form says ads can't be requested at all, there are none.
 */
export async function prepareAds(steps: ConsentSteps): Promise<AdsState> {
  let consent: { canRequestAds: boolean };
  try {
    consent = await steps.gatherConsent();
  } catch {
    consent = await steps.lastConsent().catch(() => ({ canRequestAds: false }));
  }
  if (!consent.canRequestAds) return ADS_OFF;

  let tracking = await steps.trackingStatus().catch((): TrackingStatus => 'undetermined');
  if (tracking === 'undetermined') {
    tracking = await steps.askTracking().catch((): TrackingStatus => 'undetermined');
  }
  const formAllows = await steps.personalizedAllowed().catch(() => false);

  await steps.startAds();
  return { ready: true, personalized: formAllows && allowsTracking(tracking) };
}

/** Whether ads may use the device's advertising ID. */
export function allowsTracking(status: TrackingStatus): boolean {
  return status === 'granted' || status === 'unavailable';
}
