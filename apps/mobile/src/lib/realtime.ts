import type { RealtimeChannel } from '@supabase/supabase-js';

import { supabase } from './supabase';

export type BroadcastHandler = (event: string, payload: Record<string, unknown>) => void;

type Topic = {
  handlers: Set<BroadcastHandler>;
  syncHandlers: Set<() => void>;
  channel: RealtimeChannel | null;
  joined: boolean;
  closeTimer: ReturnType<typeof setTimeout> | null;
};

const topics = new Map<string, Topic>();
// Channels being left. Supabase keeps one channel per topic until it has left, so a new
// channel for the same topic waits for that.
const leaving = new Map<string, Promise<unknown>>();

/** How long an unused channel stays open, so going back and forth doesn't rejoin. */
const KEEP_OPEN_MS = 10_000;

function open(topic: string, entry: Topic) {
  void (leaving.get(topic) ?? Promise.resolve())
    .then(() => supabase.realtime.setAuth())
    .catch(() => undefined)
    .then(() => {
      if (topics.get(topic) !== entry) return; // Nobody needs it any more.
      const channel = supabase.channel(topic, { config: { private: true } });
      entry.channel = channel;
      channel.on('broadcast', { event: '*' }, (message) => {
        const payload = (message.payload ?? {}) as Record<string, unknown>;
        for (const handler of entry.handlers) handler(message.event, payload);
      });
      channel.subscribe((status, error) => {
        if (status === 'SUBSCRIBED') {
          entry.joined = true;
          // Anything sent before the join (or while disconnected) didn't reach us.
          for (const sync of entry.syncHandlers) sync();
        } else if (status === 'CHANNEL_ERROR' && /unauthorized/i.test(error?.message ?? '')) {
          // Not allowed in. Retrying won't change that.
          void channel.unsubscribe();
        }
      });
    });
}

function close(topic: string, entry: Topic) {
  topics.delete(topic);
  const channel = entry.channel;
  if (!channel) return;
  const removal: Promise<unknown> = supabase
    .removeChannel(channel)
    .catch(() => undefined)
    .finally(() => {
      if (leaving.get(topic) === removal) leaving.delete(topic);
    });
  leaving.set(topic, removal);
}

/**
 * Listens to a private broadcast channel such as `conversation:<id>` or `user:<id>`.
 * Screens listening to the same topic share one channel. `onSync` runs each time the
 * channel joins, including after a dropped connection: refetch anything that may have
 * been missed. Returns a function that stops listening.
 */
export function listenToTopic(
  topic: string,
  onEvent: BroadcastHandler,
  onSync?: () => void,
): () => void {
  let entry = topics.get(topic);
  if (!entry) {
    entry = {
      handlers: new Set(),
      syncHandlers: new Set(),
      channel: null,
      joined: false,
      closeTimer: null,
    };
    topics.set(topic, entry);
    open(topic, entry);
  } else if (entry.handlers.size === 0 && entry.joined) {
    // Reusing a channel nobody was listening to: its events in the meantime were dropped.
    onSync?.();
  }
  if (entry.closeTimer) {
    clearTimeout(entry.closeTimer);
    entry.closeTimer = null;
  }
  entry.handlers.add(onEvent);
  if (onSync) entry.syncHandlers.add(onSync);

  const current = entry;
  return () => {
    current.handlers.delete(onEvent);
    if (onSync) current.syncHandlers.delete(onSync);
    if (current.handlers.size > 0 || topics.get(topic) !== current || current.closeTimer) return;
    current.closeTimer = setTimeout(() => {
      current.closeTimer = null;
      if (current.handlers.size === 0 && topics.get(topic) === current) close(topic, current);
    }, KEEP_OPEN_MS);
  };
}

/** Leaves every channel, for signing out. */
export function leaveAllTopics() {
  for (const entry of topics.values()) {
    if (entry.closeTimer) clearTimeout(entry.closeTimer);
  }
  topics.clear();
  void supabase.removeAllChannels().catch(() => undefined);
}
