/**
 * Promoted listings. A seller promotes a live listing for 7 days and pays the campus's
 * promotion fee (8% by default) only if it sells while promoted. The database decides the
 * rate and the length; these helpers place promoted listings and word their status.
 */

/** Days a promotion runs (private.promotion_length in the database). */
export const PROMOTION_DAYS = 7;

/** The promotion fee when a campus has no fee schedule (private.fee_terms in the database). */
export const DEFAULT_PROMO_FEE_BPS = 800;

/** Where promoted listings go: the 2nd card, then every 6th after it (2, 8, 14, ...). */
export const PROMOTED_FIRST_POSITION = 1;
export const PROMOTED_EVERY = 6;

/** Whether a 0-based position in a feed or search results holds a promoted listing. */
export function isPromotedPosition(position: number): boolean {
  return (
    position >= PROMOTED_FIRST_POSITION &&
    (position - PROMOTED_FIRST_POSITION) % PROMOTED_EVERY === 0
  );
}

export type PlacedListing<T> = { listing: T; promoted: boolean };

/**
 * Places promoted listings among results, in the order given (the database shuffles them,
 * which rotates who gets the first place). Each listing shows once: a promoted listing that
 * already appeared in the results isn't placed again, and results that were placed as
 * promoted are skipped further down. Recomputing as more pages load keeps earlier
 * positions where they were.
 */
export function placePromoted<T extends { id: string }>(
  results: readonly T[],
  promoted: readonly T[],
): PlacedListing<T>[] {
  const placed: PlacedListing<T>[] = [];
  const shown = new Set<string>();
  let next = 0;

  const nextPromoted = (): T | undefined => {
    while (next < promoted.length) {
      const candidate = promoted[next++]!;
      if (!shown.has(candidate.id)) return candidate;
    }
    return undefined;
  };

  for (let index = 0; index < results.length;) {
    if (isPromotedPosition(placed.length)) {
      const ad = nextPromoted();
      if (ad) {
        placed.push({ listing: ad, promoted: true });
        shown.add(ad.id);
        continue;
      }
    }
    const result = results[index++]!;
    if (shown.has(result.id)) continue;
    placed.push({ listing: result, promoted: false });
    shown.add(result.id);
  }
  return placed;
}

/** Basis points as a percentage: 800 -> "8%", 850 -> "8.5%". */
export function formatBps(bps: number): string {
  return `${Number((bps / 100).toFixed(2))}%`;
}

/**
 * How long a promotion has left: "7 days left" (to the nearest day), "5 hours left" under a
 * day, "Ends soon" under an hour, then "Ended".
 */
export function promotionTimeLeft(endsAt: string | Date, now: Date = new Date()): string {
  const ms = new Date(endsAt).getTime() - now.getTime();
  if (ms <= 0) return 'Ended';
  const hours = Math.floor(ms / 3_600_000);
  if (hours < 1) return 'Ends soon';
  if (hours < 24) return hours === 1 ? '1 hour left' : `${hours} hours left`;
  const days = Math.round(ms / 86_400_000);
  return days === 1 ? '1 day left' : `${days} days left`;
}

/** "Seen 41 times · Opened once": what classmates did with a promoted listing. */
export function promotionStats(impressions: number, clicks: number): string {
  const times = (n: number) => (n === 1 ? 'once' : `${n.toLocaleString('en-US')} times`);
  return `Seen ${times(impressions)} · Opened ${times(clicks)}`;
}
