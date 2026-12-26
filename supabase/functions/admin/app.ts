import { Hono } from 'hono';
import { cors } from 'hono/cors';

import { errorResponse, HttpError, json, readJsonObject, uuidField } from '../_shared/http.ts';
import type {
  AuthenticateStaff,
  DisputeResolution,
  OrderStore,
  StaffMember,
} from '../_shared/order-store.ts';
import { bearerToken } from '../_shared/secrets.ts';
import { runStripeActions } from '../_shared/stripe-actions.ts';
import type { StripeGateway } from '../_shared/stripe-gateway.ts';

export type AdminDeps = {
  stripe: StripeGateway;
  /** With the service role, for the Stripe work that follows a decision. */
  store: OrderStore;
  authenticate: AuthenticateStaff;
};

const RESOLUTIONS: readonly string[] = ['refund', 'partial_refund', 'release'];
const NOTE_MAX_LENGTH = 1000;

/**
 * Decisions that move money, made in the admin console with an admin's access token:
 *
 *   POST /admin/resolve-dispute  {order_id, resolution, refund_cents?, note}
 *     refund          the buyer gets everything back
 *     partial_refund  the buyer gets refund_cents back and the seller is paid the rest
 *     release         the seller is paid
 *   POST /admin/refund           {order_id, note}  refunds a paid order before the handoff
 *                                                  or during the protection window
 *
 * The database checks the admin's role, the order's state and the amount, and records the
 * decision. Then the Stripe work runs at once; whatever Stripe doesn't finish, the jobs
 * function retries. Everything else staff do in the console goes straight to the database
 * under its own checks.
 */
export function createAdminApp(deps: AdminDeps) {
  const app = new Hono().basePath('/admin');

  app.use(
    '*',
    cors({
      origin: '*',
      allowHeaders: ['authorization', 'x-client-info', 'apikey', 'content-type'],
      allowMethods: ['POST', 'OPTIONS'],
    }),
  );
  app.onError((error) => errorResponse(error));

  async function signedInAdmin(request: Request): Promise<StaffMember> {
    const token = bearerToken(request.headers.get('Authorization'));
    const staff = token ? await deps.authenticate(token) : null;
    if (!staff) throw new HttpError(401, 'Sign in again to continue.');
    if (staff.role !== 'admin') throw new HttpError(403, 'Only admins can do this.');
    return staff;
  }

  function readNote(value: unknown): string {
    const note = typeof value === 'string' ? value.trim() : '';
    if (!note) throw new HttpError(400, 'Write a note on the decision.');
    if (note.length > NOTE_MAX_LENGTH) {
      throw new HttpError(400, `Keep the note under ${NOTE_MAX_LENGTH} characters.`);
    }
    return note;
  }

  /** Does the Stripe work the decision left. False if some of it has to wait for a retry. */
  async function settle(orderId: string): Promise<boolean> {
    const result = await runStripeActions(await deps.store.pendingStripeActions({ orderId }), deps);
    return result.failed.length === 0;
  }

  app.post('/resolve-dispute', async (c) => {
    const admin = await signedInAdmin(c.req.raw);
    const body = await readJsonObject(c.req.raw);
    const orderId = uuidField(body.order_id, 'order_id');
    if (typeof body.resolution !== 'string' || !RESOLUTIONS.includes(body.resolution)) {
      throw new HttpError(400, 'resolution must be refund, partial_refund or release.');
    }
    const resolution = body.resolution as DisputeResolution;
    let refundCents: number | null = null;
    if (resolution === 'partial_refund') {
      if (!Number.isSafeInteger(body.refund_cents) || (body.refund_cents as number) < 1) {
        throw new HttpError(400, 'refund_cents must be a whole number of cents.');
      }
      refundCents = body.refund_cents as number;
    }
    const note = readNote(body.note);
    const status = await admin.resolveDispute(orderId, resolution, refundCents, note);
    return json({ status, settled: await settle(orderId) });
  });

  app.post('/refund', async (c) => {
    const admin = await signedInAdmin(c.req.raw);
    const body = await readJsonObject(c.req.raw);
    const orderId = uuidField(body.order_id, 'order_id');
    const note = readNote(body.note);
    const status = await admin.refundOrder(orderId, note);
    return json({ status, settled: await settle(orderId) });
  });

  app.all('*', () => json({ error: 'Not found' }, 404));
  return app;
}
