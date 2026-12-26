import { describe, expect, it, vi } from 'vitest';

import {
  EXPO_PUSH_URL,
  ExpoPushError,
  sendExpoPushBatch,
  type ExpoPushMessage,
} from './expo-push.ts';

const message = (to: string): ExpoPushMessage => ({ to, title: 'Hi', body: 'There' });

function respond(status: number, payload: unknown) {
  return vi.fn(
    async (_url: string, _init: RequestInit) => new Response(JSON.stringify(payload), { status }),
  );
}

describe('sendExpoPushBatch', () => {
  it('posts the messages as JSON and returns the tickets in order', async () => {
    const fetch = respond(200, {
      data: [
        { status: 'ok', id: 'ticket-1' },
        { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } },
      ],
    });
    const tickets = await sendExpoPushBatch(
      [message('ExponentPushToken[a]'), message('ExponentPushToken[b]')],
      {
        fetch,
      },
    );

    expect(tickets).toEqual([
      { status: 'ok', id: 'ticket-1' },
      { status: 'error', message: 'gone', details: { error: 'DeviceNotRegistered' } },
    ]);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(EXPO_PUSH_URL);
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(init.body as string)).toEqual([
      message('ExponentPushToken[a]'),
      message('ExponentPushToken[b]'),
    ]);
  });

  it('sends the access token when the project requires one', async () => {
    const fetch = respond(200, { data: [{ status: 'ok', id: 't' }] });
    await sendExpoPushBatch([message('ExponentPushToken[a]')], {
      fetch,
      accessToken: 'expo-token',
    });
    expect((fetch.mock.calls[0]![1].headers as Record<string, string>).Authorization).toBe(
      'Bearer expo-token',
    );
  });

  it('makes no request for an empty batch and refuses one over 100', async () => {
    const fetch = respond(200, { data: [] });
    await expect(sendExpoPushBatch([], { fetch })).resolves.toEqual([]);
    const tooMany = Array.from({ length: 101 }, (_, i) => message(`ExponentPushToken[${i}]`));
    await expect(sendExpoPushBatch(tooMany, { fetch })).rejects.toThrow('at most 100');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('marks rate limits and outages as worth retrying', async () => {
    for (const status of [429, 500, 503]) {
      const error = await sendExpoPushBatch([message('ExponentPushToken[a]')], {
        fetch: respond(status, { errors: [{ code: 'X', message: 'Slow down' }] }),
      }).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ExpoPushError);
      expect(error).toMatchObject({ status, retryable: true, message: 'Slow down' });
    }
  });

  it('marks a rejected request as permanent', async () => {
    const error = await sendExpoPushBatch([message('ExponentPushToken[a]')], {
      fetch: respond(400, { errors: [{ code: 'VALIDATION_ERROR', message: '"to" is invalid' }] }),
    }).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ status: 400, retryable: false, message: '"to" is invalid' });
  });

  it('treats a response with the wrong number of tickets as temporary', async () => {
    const error = await sendExpoPushBatch(
      [message('ExponentPushToken[a]'), message('ExponentPushToken[b]')],
      {
        fetch: respond(200, { data: [{ status: 'ok', id: 't' }] }),
      },
    ).catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      retryable: true,
      message: 'Expo returned an unexpected response',
    });
  });
});
