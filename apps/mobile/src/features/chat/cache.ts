import type { InfiniteData } from '@tanstack/react-query';

import type { ChatMessage, ConversationSummary, Message, Offer } from './api';

export type MessagePages = InfiniteData<ChatMessage[], string | null>;

const time = (iso: string) => Date.parse(iso);

/**
 * Puts a message into the cached pages, replacing the copy with the same id (a message
 * that was sending, or a repeat from realtime) or adding it to the newest page.
 * Pages hold messages newest first.
 */
export function upsertMessage(
  data: MessagePages | undefined,
  message: ChatMessage,
): MessagePages | undefined {
  if (!data) return data;
  let found = false;
  const pages = data.pages.map((page) =>
    page.map((existing) => {
      if (existing.id !== message.id) return existing;
      found = true;
      return message;
    }),
  );
  if (!found) {
    const first = [message, ...(pages[0] ?? [])].sort(
      (a, b) => time(b.created_at) - time(a.created_at),
    );
    pages[0] = first;
  }
  return { ...data, pages };
}

/** Marks a message that couldn't be sent, so it can be tried again. */
export function markMessageFailed(
  data: MessagePages | undefined,
  id: string,
): MessagePages | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) =>
      page.map((message) =>
        message.id === id ? { ...message, status: 'failed' as const } : message,
      ),
    ),
  };
}

/** All loaded messages, newest first, without repeats (pages can overlap by a message). */
export function flattenMessages(data: MessagePages | undefined): ChatMessage[] {
  if (!data) return [];
  const seen = new Set<string>();
  const messages: ChatMessage[] = [];
  for (const page of data.pages) {
    for (const message of page) {
      if (seen.has(message.id)) continue;
      seen.add(message.id);
      messages.push(message);
    }
  }
  return messages;
}

/** Puts an offer into the cached list, replacing the copy with the same id. */
export function upsertOffer(offers: Offer[] | undefined, offer: Offer): Offer[] | undefined {
  if (!offers) return offers;
  const index = offers.findIndex((existing) => existing.id === offer.id);
  if (index === -1) return [...offers, offer];
  const next = [...offers];
  next[index] = offer;
  return next;
}

/** True when the realtime payload looks like a row we can use as is. */
export function isMessage(payload: Record<string, unknown>): payload is Message {
  return (
    typeof payload.id === 'string' &&
    typeof payload.conversation_id === 'string' &&
    typeof payload.kind === 'string'
  );
}

export function isOffer(payload: Record<string, unknown>): payload is Offer {
  return (
    typeof payload.id === 'string' &&
    typeof payload.amount_cents === 'number' &&
    typeof payload.status === 'string'
  );
}

/**
 * The newest of my messages that the other person has seen, for the "Seen" label.
 * Null when they haven't read past any of mine.
 */
export function lastSeenMessageId(
  messages: readonly ChatMessage[],
  me: string,
  conversation: Pick<ConversationSummary, 'other_last_read_at'> | undefined,
): string | null {
  const readAt = conversation?.other_last_read_at;
  if (!readAt) return null;
  const mine = messages.find(
    (message) => message.sender_id === me && message.kind !== 'system' && !message.status,
  );
  if (!mine) return null;
  return time(mine.created_at) <= time(readAt) ? mine.id : null;
}

/** The offer still waiting for a reply, if any. A conversation has at most one. */
export function pendingOffer(offers: readonly Offer[] | undefined): Offer | undefined {
  return offers?.find((offer) => offer.status === 'pending');
}
