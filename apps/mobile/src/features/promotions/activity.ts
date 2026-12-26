import { AppState } from 'react-native';

import { recordPromotionActivity } from './api';

/** The most listings of each kind the database takes in one call. */
export const MAX_BATCH = 50;

/** How long views and opens wait before they're sent together. */
export const FLUSH_DELAY_MS = 3000;

type Send = (seen: string[], opened: string[]) => Promise<void>;

/**
 * Collects the promoted listings someone saw and opened, and sends them in batches. The
 * counts are for the seller's stats, so a batch that fails is dropped, not retried.
 */
export function createActivityQueue(send: Send, delayMs: number = FLUSH_DELAY_MS) {
  const seen = new Set<string>();
  const opened = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const take = (set: Set<string>) => {
    const batch = [...set].slice(0, MAX_BATCH);
    for (const id of batch) set.delete(id);
    return batch;
  };

  async function flush(): Promise<void> {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    while (seen.size > 0 || opened.size > 0) {
      const batch = { seen: take(seen), opened: take(opened) };
      try {
        await send(batch.seen, batch.opened);
      } catch {
        // Stats only: losing a batch is better than retrying forever.
      }
    }
  }

  const schedule = () => {
    if (seen.size >= MAX_BATCH || opened.size >= MAX_BATCH) {
      void flush();
    } else if (!timer) {
      timer = setTimeout(() => void flush(), delayMs);
    }
  };

  return {
    /** A promoted card came into view. */
    seen(listingId: string) {
      seen.add(listingId);
      schedule();
    },
    /** Someone tapped a promoted card. */
    opened(listingId: string) {
      opened.add(listingId);
      schedule();
    },
    flush,
  };
}

/** The app's queue. It also sends what it has when the app goes to the background. */
export const promotionActivity = createActivityQueue(recordPromotionActivity);

AppState.addEventListener('change', (state) => {
  if (state !== 'active') void promotionActivity.flush();
});
