import { Hono } from 'hono';

import { deliverPushes, type PushStore, type SendBatch } from '../_shared/push-delivery.ts';

export type NotifyDeps = {
  /** Shared with the database, which sends it as a bearer token (see private.dispatch_push). */
  secret: string;
  store: PushStore;
  send: SendBatch;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Compares secrets in constant time, so response timing doesn't reveal how much matched. */
export function secretsMatch(given: string, expected: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(given);
  const b = encoder.encode(expected);
  let difference = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) difference |= (a[i] ?? 0) ^ b[i]!;
  return difference === 0 && b.length > 0;
}

/**
 * POST /notify with {"notification_ids": [...]} delivers those notifications; an empty
 * body delivers whatever is pending. The database calls it through pg_net.
 */
export function createNotifyApp(deps: NotifyDeps) {
  const app = new Hono().basePath('/notify');

  app.post('/', async (c) => {
    const header = c.req.header('Authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
    if (!secretsMatch(token, deps.secret)) return c.json({ error: 'Unauthorized' }, 401);

    const body = (await c.req.json().catch(() => ({}))) as { notification_ids?: unknown };
    const ids = body?.notification_ids;
    if (
      ids !== undefined &&
      ids !== null &&
      !(
        Array.isArray(ids) &&
        ids.length <= 500 &&
        ids.every((id) => typeof id === 'string' && UUID.test(id))
      )
    ) {
      return c.json({ error: 'notification_ids must be a list of up to 500 UUIDs.' }, 400);
    }

    const summary = await deliverPushes(deps.store, deps.send, {
      ids: Array.isArray(ids) ? (ids as string[]) : null,
      limit: 500,
    });
    return c.json(summary);
  });

  app.all('*', (c) => c.json({ error: 'Not found' }, 404));
  return app;
}
