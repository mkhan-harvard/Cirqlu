import { describe, expect, it, vi } from 'vitest';

import type { PushStore } from '../_shared/push-delivery.ts';
import { createNotifyApp, secretsMatch } from './app.ts';

const SECRET = 'test-notify-secret';
const ID = '6f1c2b9e-4a3d-4e5f-8a7b-1c2d3e4f5a6b';

function setup() {
  const store: PushStore = {
    claim: vi.fn(async (ids: string[] | null) =>
      (ids ?? [ID]).map((id) => ({
        id,
        user_id: 'u1',
        kind: 'message',
        title: 'Bea Buyer',
        body: 'Is it still available?',
        data: {},
        tokens: ['ExponentPushToken[abcdefgh]'],
      })),
    ),
    finish: vi.fn(async () => {}),
  };
  const send = vi.fn(async (messages: { to: string }[]) =>
    messages.map((message) => ({ status: 'ok' as const, id: `ticket-${message.to}` })),
  );
  const app = createNotifyApp({ secret: SECRET, store, send });
  const post = (body: unknown, secret: string | null = SECRET) =>
    app.request('/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(secret === null ? {} : { Authorization: `Bearer ${secret}` }),
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  return { app, store, send, post };
}

describe('notify function', () => {
  it('delivers the notifications the database names', async () => {
    const { store, send, post } = setup();
    const response = await post({ notification_ids: [ID] });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ claimed: 1, sent: 1, skipped: 0, failed: 0, retry: 0 });
    expect(store.claim).toHaveBeenCalledWith([ID], 500);
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.finish).toHaveBeenCalledWith([{ id: ID, status: 'sent' }], []);
  });

  it('delivers everything pending when called without ids', async () => {
    const { store, post } = setup();
    expect((await post('')).status).toBe(200);
    expect((await post({})).status).toBe(200);
    expect(store.claim).toHaveBeenNthCalledWith(1, null, 500);
    expect(store.claim).toHaveBeenNthCalledWith(2, null, 500);
  });

  it('turns away callers without the shared secret', async () => {
    const { store, post } = setup();
    for (const secret of [null, '', 'wrong-secret', `${SECRET}x`]) {
      const response = await post({ notification_ids: [ID] }, secret);
      expect(response.status).toBe(401);
    }
    expect(store.claim).not.toHaveBeenCalled();
  });

  it('rejects malformed ids', async () => {
    const { store, post } = setup();
    for (const ids of ['not-a-list', ['not-a-uuid'], [42], Array.from({ length: 501 }, () => ID)]) {
      const response = await post({ notification_ids: ids });
      expect(response.status).toBe(400);
    }
    expect(store.claim).not.toHaveBeenCalled();
  });

  it('answers 404 for other routes and methods', async () => {
    const { app } = setup();
    expect((await app.request('/notify', { method: 'GET' })).status).toBe(404);
    expect((await app.request('/notify/other', { method: 'POST' })).status).toBe(404);
  });
});

describe('secretsMatch', () => {
  it('matches only the exact secret', () => {
    expect(secretsMatch('abc', 'abc')).toBe(true);
    expect(secretsMatch('abd', 'abc')).toBe(false);
    expect(secretsMatch('ab', 'abc')).toBe(false);
    expect(secretsMatch('abcd', 'abc')).toBe(false);
    expect(secretsMatch('', '')).toBe(false);
  });
});
