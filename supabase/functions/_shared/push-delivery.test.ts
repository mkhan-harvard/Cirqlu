import { describe, expect, it, vi } from 'vitest';

import { ExpoPushError, type ExpoPushMessage, type ExpoPushTicket } from './expo-push.ts';
import {
  channelFor,
  deliverPushes,
  type ClaimedNotification,
  type PushResult,
  type PushStore,
} from './push-delivery.ts';

function notification(id: string, tokens: string[], kind = 'message'): ClaimedNotification {
  return {
    id,
    user_id: `user-${id}`,
    kind,
    title: `Title ${id}`,
    body: `Body ${id}`,
    data: { conversation_id: 'c1' },
    tokens,
  };
}

function fakeStore(claimed: ClaimedNotification[]) {
  const finished: { results: PushResult[]; deadTokens: string[] }[] = [];
  const store: PushStore = {
    claim: vi.fn(async () => claimed),
    finish: vi.fn(async (results, deadTokens) => {
      finished.push({ results, deadTokens });
    }),
  };
  return { store, finished };
}

/** Answers each message with the ticket chosen for its token; "ok" when none is chosen. */
function fakeSend(errors: Record<string, string> = {}) {
  return vi.fn(async (messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]> =>
    messages.map((message) => {
      const code = errors[message.to];
      return code
        ? { status: 'error', message: `${code} for ${message.to}`, details: { error: code } }
        : { status: 'ok', id: `ticket-${message.to}` };
    }),
  );
}

describe('deliverPushes', () => {
  it('sends one push per device and records the notifications as sent', async () => {
    const { store, finished } = fakeStore([
      notification('n1', ['tok-a', 'tok-b', 'tok-a']),
      notification('n2', ['tok-c'], 'offer_received'),
    ]);
    const send = fakeSend();

    const summary = await deliverPushes(store, send, { ids: ['n1', 'n2'], limit: 10 });

    expect(store.claim).toHaveBeenCalledWith(['n1', 'n2'], 10);
    const messages = send.mock.calls.flatMap(([batch]) => batch);
    expect(messages.map((message) => message.to)).toEqual(['tok-a', 'tok-b', 'tok-c']);
    expect(messages[0]).toEqual({
      to: 'tok-a',
      title: 'Title n1',
      body: 'Body n1',
      data: { conversation_id: 'c1', notification_id: 'n1', kind: 'message' },
      sound: 'default',
      priority: 'high',
      channelId: 'messages',
    });
    expect(messages[2]!.channelId).toBe('activity');
    expect(finished).toEqual([
      {
        results: [
          { id: 'n1', status: 'sent' },
          { id: 'n2', status: 'sent' },
        ],
        deadTokens: [],
      },
    ]);
    expect(summary).toEqual({ claimed: 2, sent: 2, skipped: 0, failed: 0, retry: 0 });
  });

  it('claims any pending notifications when no ids are given', async () => {
    const { store } = fakeStore([]);
    const send = fakeSend();
    const summary = await deliverPushes(store, send);
    expect(store.claim).toHaveBeenCalledWith(null, 100);
    expect(send).not.toHaveBeenCalled();
    expect(store.finish).toHaveBeenCalledWith([], []);
    expect(summary).toEqual({ claimed: 0, sent: 0, skipped: 0, failed: 0, retry: 0 });
  });

  it('skips people with no devices', async () => {
    const { store, finished } = fakeStore([notification('n1', [])]);
    await deliverPushes(store, fakeSend());
    expect(finished[0]!.results).toEqual([{ id: 'n1', status: 'skipped', error: 'No devices' }]);
  });

  it('forgets uninstalled devices and counts a push as sent if any device got it', async () => {
    const { store, finished } = fakeStore([
      notification('n1', ['tok-old', 'tok-new']),
      notification('n2', ['tok-gone']),
    ]);
    await deliverPushes(
      store,
      fakeSend({ 'tok-old': 'DeviceNotRegistered', 'tok-gone': 'DeviceNotRegistered' }),
    );
    expect(finished[0]).toEqual({
      results: [
        { id: 'n1', status: 'sent' },
        { id: 'n2', status: 'skipped', error: 'DeviceNotRegistered for tok-gone' },
      ],
      deadTokens: ['tok-old', 'tok-gone'],
    });
  });

  it('retries rate limits and gives up on permanent errors', async () => {
    const { store, finished } = fakeStore([
      notification('n1', ['tok-busy']),
      notification('n2', ['tok-bad']),
      notification('n3', ['tok-busy-2', 'tok-bad-2']),
    ]);
    const summary = await deliverPushes(
      store,
      fakeSend({
        'tok-busy': 'MessageRateExceeded',
        'tok-bad': 'InvalidCredentials',
        'tok-busy-2': 'MessageRateExceeded',
        'tok-bad-2': 'MessageTooBig',
      }),
    );
    expect(finished[0]!.results).toEqual([
      { id: 'n1', status: 'retry', error: 'MessageRateExceeded for tok-busy' },
      { id: 'n2', status: 'failed', error: 'InvalidCredentials for tok-bad' },
      {
        id: 'n3',
        status: 'failed',
        error: 'MessageRateExceeded for tok-busy-2; MessageTooBig for tok-bad-2',
      },
    ]);
    expect(summary).toMatchObject({ retry: 1, failed: 2 });
  });

  it('decides from the error whether a failed request is worth retrying', async () => {
    const cases: [Error, PushResult['status']][] = [
      [new ExpoPushError('Expo is down', 503, true), 'retry'],
      [new ExpoPushError('Bad request', 400, false), 'failed'],
      [new Error('socket hang up'), 'retry'],
    ];
    for (const [error, status] of cases) {
      const { store, finished } = fakeStore([notification('n1', ['tok-a'])]);
      await deliverPushes(store, async () => {
        throw error;
      });
      expect(finished[0]!.results).toEqual([{ id: 'n1', status, error: error.message }]);
    }
  });

  it('sends at most 100 messages per request and keeps going after a failed batch', async () => {
    const tokens = Array.from({ length: 150 }, (_, i) => `tok-${i}`);
    const { store, finished } = fakeStore([
      notification('n1', tokens.slice(0, 100)),
      notification('n2', tokens.slice(100)),
    ]);
    let calls = 0;
    const send = vi.fn(async (messages: ExpoPushMessage[]): Promise<ExpoPushTicket[]> => {
      calls += 1;
      if (calls === 1) throw new ExpoPushError('Expo is down', 503, true);
      return messages.map((message) => ({ status: 'ok', id: message.to }));
    });

    await deliverPushes(store, send);

    expect(send.mock.calls.map(([batch]) => batch.length)).toEqual([100, 50]);
    expect(finished[0]!.results).toEqual([
      { id: 'n1', status: 'retry', error: 'Expo is down' },
      { id: 'n2', status: 'sent' },
    ]);
  });

  it('still records outcomes when something unexpected goes wrong', async () => {
    const { store, finished } = fakeStore([notification('n1', ['tok-a'])]);
    const send = vi.fn(async () => {
      throw 'not an error object';
    });
    await deliverPushes(store, send);
    expect(finished[0]!.results).toEqual([
      { id: 'n1', status: 'retry', error: 'not an error object' },
    ]);
  });
});

describe('channelFor', () => {
  it('puts chat messages on their own Android channel', () => {
    expect(channelFor('message')).toBe('messages');
    expect(channelFor('offer_accepted')).toBe('activity');
  });
});
