import { describe, expect, it, jest } from '@jest/globals';

import { ADS_OFF, prepareAds, type ConsentSteps, type TrackingStatus } from '../consent';

/** Consent steps that record the order they ran in. */
function steps(overrides: Partial<ConsentSteps> = {}) {
  const calls: string[] = [];
  const record =
    <T>(name: string, value: T) =>
    async () => {
      calls.push(name);
      return value;
    };
  const all: ConsentSteps = {
    gatherConsent: record('gatherConsent', { canRequestAds: true }),
    lastConsent: record('lastConsent', { canRequestAds: false }),
    personalizedAllowed: record('personalizedAllowed', true),
    trackingStatus: record<TrackingStatus>('trackingStatus', 'undetermined'),
    askTracking: record<TrackingStatus>('askTracking', 'granted'),
    startAds: record('startAds', undefined),
    ...overrides,
  };
  return { all, calls };
}

describe('prepareAds', () => {
  it("runs Google's form, then the tracking question, then starts ads", async () => {
    const { all, calls } = steps();
    await expect(prepareAds(all)).resolves.toEqual({ ready: true, personalized: true });
    expect(calls).toEqual([
      'gatherConsent',
      'trackingStatus',
      'askTracking',
      'personalizedAllowed',
      'startAds',
    ]);
  });

  it('shows non-personalized ads to people who ask not to be tracked', async () => {
    const denied = steps({ askTracking: async () => 'denied' });
    await expect(prepareAds(denied.all)).resolves.toEqual({ ready: true, personalized: false });

    // Closing the explanation leaves the question unanswered: still non-personalized.
    const closed = steps({ askTracking: async () => 'undetermined' });
    await expect(prepareAds(closed.all)).resolves.toEqual({ ready: true, personalized: false });
  });

  it('asks about tracking only once', async () => {
    const askTracking = jest.fn(async (): Promise<TrackingStatus> => 'granted');
    const { all } = steps({ trackingStatus: async () => 'denied', askTracking });
    await expect(prepareAds(all)).resolves.toEqual({ ready: true, personalized: false });
    expect(askTracking).not.toHaveBeenCalled();
  });

  it("follows Google's form when it rules out personalized ads", async () => {
    const { all } = steps({
      trackingStatus: async () => 'unavailable',
      personalizedAllowed: async () => false,
    });
    await expect(prepareAds(all)).resolves.toEqual({ ready: true, personalized: false });
  });

  it('starts no ads where they may not be requested', async () => {
    const { all, calls } = steps({ gatherConsent: async () => ({ canRequestAds: false }) });
    await expect(prepareAds(all)).resolves.toEqual(ADS_OFF);
    expect(calls).toEqual([]);
  });

  it('goes by earlier consent when the form cannot load', async () => {
    const offline = steps({
      gatherConsent: async () => {
        throw new Error('offline');
      },
      lastConsent: async () => ({ canRequestAds: true }),
      trackingStatus: async () => 'granted',
    });
    await expect(prepareAds(offline.all)).resolves.toEqual({ ready: true, personalized: true });

    const never = steps({
      gatherConsent: async () => {
        throw new Error('offline');
      },
    });
    await expect(prepareAds(never.all)).resolves.toEqual(ADS_OFF);
  });
});
