import type { DisputeResolution, OrderStatus } from '@cirqlu/shared';

import { env } from './env';
import { supabase } from './supabase';

/** An answer from the admin function, worded for staff. friendlyError shows it as it is. */
export class AppError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AppError';
    this.status = status;
  }
}

/** What the admin function did: the order's new status, and whether Stripe finished. */
export type Settlement = { status: OrderStatus; settled: boolean };

async function callAdmin<T>(path: string, body: object): Promise<T> {
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AppError('Sign in again to continue.', 401);
  let response: Response;
  try {
    response = await fetch(`${env.functionsUrl}/admin/${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: env.supabaseKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AppError("Can't reach the admin function. Check that it's running.", 0);
  }
  const json = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !json) {
    throw new AppError(json?.error ?? 'Something went wrong. Try again.', response.status);
  }
  return json;
}

/** Decides a disputed order. A partial refund names how much goes back to the buyer. */
export function resolveDispute(input: {
  orderId: string;
  resolution: DisputeResolution;
  refundCents?: number;
  note: string;
}): Promise<Settlement> {
  return callAdmin<Settlement>('resolve-dispute', {
    order_id: input.orderId,
    resolution: input.resolution,
    ...(input.resolution === 'partial_refund' ? { refund_cents: input.refundCents } : {}),
    note: input.note,
  });
}

/** Refunds a paid order that isn't finished, in full. */
export function refundOrder(input: { orderId: string; note: string }): Promise<Settlement> {
  return callAdmin<Settlement>('refund', { order_id: input.orderId, note: input.note });
}
