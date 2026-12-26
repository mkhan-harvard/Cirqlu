import PostHog, { PostHogPersistedProperty } from 'posthog-react-native';

import type { ListingKind } from '@cirqlu/shared';

import { env } from './env';

/**
 * The marketplace funnel: a listing goes up, gets an offer, is paid for and handed over.
 * Different people take the steps (the seller posts, the buyer offers and pays), so every
 * event names its listing. PostHog can then follow listings through the funnel, with the
 * "listing" group (group analytics) or with SQL on listing_id.
 */
export type AnalyticsEvents = {
  listing_created: {
    listing_id: string;
    kind: ListingKind;
    category_id: string;
    price_cents: number;
    photos: number;
    /** Posted from a saved draft rather than straight from the sell form. */
    from_draft: boolean;
  };
  offer_sent: { listing_id: string; amount_cents: number; counter: boolean };
  order_paid: {
    listing_id: string;
    order_id: string;
    kind: ListingKind;
    item_cents: number;
    buyer_fee_cents: number;
    total_cents: number;
    promoted: boolean;
    from_offer: boolean;
  };
  handoff_completed: {
    listing_id: string;
    order_id: string;
    kind: ListingKind;
    item_cents: number;
    promoted: boolean;
  };
};

export type AnalyticsEvent = keyof AnalyticsEvents;

/** Analytics run only in builds given a PostHog key. Without one nothing is sent. */
export const analyticsAvailable = env.posthogKey !== '';

let client: PostHog | null = null;

export function startAnalytics(): void {
  if (!analyticsAvailable || client) return;
  client = new PostHog(env.posthogKey, {
    host: env.posthogHost,
    // App opened, backgrounded, installed and updated: what retention is measured from.
    captureAppLifecycleEvents: true,
    // Only signed-in students get a person profile.
    personProfiles: 'identified_only',
    // Where a phone is adds nothing for a campus app.
    disableGeoip: true,
    enableSessionReplay: false,
  });
}

/** Records a funnel step. Event properties never hold names, messages or emails. */
export function track<E extends AnalyticsEvent>(event: E, properties: AnalyticsEvents[E]): void {
  client?.capture(event, { ...properties, $groups: { listing: properties.listing_id } });
}

/** Records a screen view under its route, like /listing/[id], never the ids in it. */
export function trackScreen(name: string): void {
  void client?.screen(name);
}

/** The route a screen name stands for: /listing/[id] rather than /listing/1c9…. */
export function screenName(segments: readonly string[]): string {
  // Groups like (tabs) organize files and aren't part of the address.
  return '/' + segments.filter((segment) => !/^\(.*\)$/.test(segment)).join('/');
}

/** Names the signed-in account by its id, with its campus for breakdowns. */
export function identifyUser(userId: string, campusId: string | null): void {
  if (!client) return;
  client.identify(userId, campusId ? { campus_id: campusId } : undefined);
  void client.register({ campus_id: campusId });
}

/** Forgets the account on sign-out. A choice to stop sharing usage data stays. */
export function resetUser(): void {
  client?.reset([PostHogPersistedProperty.OptedOut]);
}

/** Whether this phone shares usage data. False in builds without analytics. */
export async function readSharingUsage(): Promise<boolean> {
  if (!client) return false;
  await client.ready();
  return !client.optedOut;
}

export async function setSharingUsage(share: boolean): Promise<void> {
  if (!client) return;
  await (share ? client.optIn() : client.optOut());
}
