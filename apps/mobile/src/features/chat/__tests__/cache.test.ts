import { describe, expect, it } from '@jest/globals';

import type { ChatMessage, Offer } from '../api';
import {
  flattenMessages,
  isMessage,
  isOffer,
  lastSeenMessageId,
  markMessageFailed,
  pendingOffer,
  upsertMessage,
  upsertOffer,
  type MessagePages,
} from '../cache';

const ME = 'user-me';
const THEM = 'user-them';

function message(id: string, minute: number, overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id,
    conversation_id: 'conv-1',
    sender_id: ME,
    kind: 'text',
    body: `Message ${id}`,
    image_path: null,
    image_width: null,
    image_height: null,
    offer_id: null,
    meta: {},
    safety_flag: false,
    created_at: `2026-12-01T10:${String(minute).padStart(2, '0')}:00.000Z`,
    ...overrides,
  };
}

function offer(id: string, overrides: Partial<Offer> = {}): Offer {
  return {
    id,
    conversation_id: 'conv-1',
    listing_id: 'listing-1',
    created_by: THEM,
    parent_offer_id: null,
    amount_cents: 1500,
    quantity: 1,
    proposed_times: null,
    accepted_time: null,
    status: 'pending',
    expires_at: '2026-12-03T10:00:00.000Z',
    responded_at: null,
    created_at: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

/** Pages newest first, the way the chat loads them. */
function pages(...lists: ChatMessage[][]): MessagePages {
  return { pages: lists, pageParams: lists.map((_, i) => (i === 0 ? null : `cursor-${i}`)) };
}

const ids = (data: MessagePages | undefined) => flattenMessages(data).map((m) => m.id);

describe('upsertMessage', () => {
  it('replaces the sending copy with the saved one', () => {
    const sending = message('m3', 3, { status: 'sending' });
    const data = pages([sending, message('m2', 2)], [message('m1', 1)]);
    const saved = message('m3', 3);

    const next = upsertMessage(data, saved);

    expect(ids(next)).toEqual(['m3', 'm2', 'm1']);
    expect(flattenMessages(next)[0]?.status).toBeUndefined();
  });

  it('adds a new message to the newest page in time order, even when it arrives late', () => {
    const data = pages([message('m4', 4), message('m2', 2)]);
    const next = upsertMessage(data, message('m3', 3, { sender_id: THEM }));
    expect(ids(next)).toEqual(['m4', 'm3', 'm2']);
  });

  it('ignores realtime repeats of a message it already has', () => {
    const data = pages([message('m2', 2), message('m1', 1)]);
    const next = upsertMessage(upsertMessage(data, message('m2', 2)), message('m2', 2));
    expect(ids(next)).toEqual(['m2', 'm1']);
  });

  it('leaves an unloaded chat alone', () => {
    expect(upsertMessage(undefined, message('m1', 1))).toBeUndefined();
  });
});

describe('flattenMessages', () => {
  it('drops the message two pages share', () => {
    const data = pages([message('m3', 3), message('m2', 2)], [message('m2', 2), message('m1', 1)]);
    expect(ids(data)).toEqual(['m3', 'm2', 'm1']);
  });
});

describe('markMessageFailed', () => {
  it('marks only that message', () => {
    const data = pages([message('m2', 2, { status: 'sending' }), message('m1', 1)]);
    const [failed, other] = flattenMessages(markMessageFailed(data, 'm2'));
    expect(failed?.status).toBe('failed');
    expect(other?.status).toBeUndefined();
  });
});

describe('lastSeenMessageId', () => {
  const chat = [
    message('m4', 4, { sender_id: THEM }),
    message('m3', 3),
    message('m2', 2),
    message('m1', 1, { sender_id: THEM }),
  ];

  it('is my newest message they have read up to', () => {
    expect(lastSeenMessageId(chat, ME, { other_last_read_at: '2026-12-01T10:03:30.000Z' })).toBe(
      'm3',
    );
  });

  it('is null until they read my newest message', () => {
    expect(
      lastSeenMessageId(chat, ME, { other_last_read_at: '2026-12-01T10:02:30.000Z' }),
    ).toBeNull();
    expect(lastSeenMessageId(chat, ME, { other_last_read_at: null })).toBeNull();
    expect(lastSeenMessageId(chat, ME, undefined)).toBeNull();
  });

  it('skips messages still sending or that failed, and system notices', () => {
    const withPending = [
      message('m6', 6, { status: 'failed' }),
      message('m5', 5, { kind: 'system', sender_id: ME }),
      ...chat,
    ];
    expect(
      lastSeenMessageId(withPending, ME, { other_last_read_at: '2026-12-01T10:10:00.000Z' }),
    ).toBe('m3');
  });
});

describe('offers', () => {
  it('replaces an offer by id or adds it', () => {
    const list = [offer('o1')];
    expect(upsertOffer(list, offer('o1', { status: 'countered' }))).toEqual([
      offer('o1', { status: 'countered' }),
    ]);
    expect(upsertOffer(list, offer('o2'))?.map((o) => o.id)).toEqual(['o1', 'o2']);
    expect(upsertOffer(undefined, offer('o1'))).toBeUndefined();
  });

  it('finds the offer waiting for a reply', () => {
    expect(pendingOffer([offer('o1', { status: 'countered' }), offer('o2')])?.id).toBe('o2');
    expect(pendingOffer([offer('o1', { status: 'accepted' })])).toBeUndefined();
    expect(pendingOffer(undefined)).toBeUndefined();
  });
});

describe('realtime payload guards', () => {
  it('accepts rows and rejects anything else', () => {
    expect(isMessage(message('m1', 1))).toBe(true);
    expect(isMessage({ id: 'm1' })).toBe(false);
    expect(isOffer(offer('o1'))).toBe(true);
    expect(isOffer({ id: 'o1', amount_cents: '1500', status: 'pending' })).toBe(false);
  });
});
