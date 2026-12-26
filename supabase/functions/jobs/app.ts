import { Hono } from 'hono';

import { type AccountStore, finishUnfinishedDeletions } from '../_shared/accounts.ts';
import { json } from '../_shared/http.ts';
import type { OrderStore } from '../_shared/order-store.ts';
import { bearerToken, secretsMatch } from '../_shared/secrets.ts';
import { retryStaleCashouts, runStripeActions } from '../_shared/stripe-actions.ts';
import type { StripeGateway } from '../_shared/stripe-gateway.ts';

export type JobsDeps = {
  /** Shared with the database, which sends it as a bearer token (private.run_order_jobs). */
  secret: string;
  stripe: StripeGateway;
  store: OrderStore;
  accounts: AccountStore;
};

/**
 * POST /jobs, every 5 minutes from pg_cron. Ends unpaid holds, refunds paid orders whose
 * handoff never happened, releases orders past the protection window, then does the
 * Stripe work that's due: cancel payments, refund, pay sellers, and retry cash outs
 * Stripe never answered. Last, it finishes account deletions that stopped halfway.
 * Everything it does is safe to repeat.
 */
export function createJobsApp(deps: JobsDeps) {
  const app = new Hono().basePath('/jobs');

  app.onError((error) => {
    console.error(error);
    return json({ error: 'Jobs failed.' }, 500);
  });

  app.post('/', async (c) => {
    if (!secretsMatch(bearerToken(c.req.header('Authorization')), deps.secret)) {
      return json({ error: 'Unauthorized' }, 401);
    }
    const orders = await runStripeActions(await deps.store.advanceOrders(), deps);
    const cashouts = await retryStaleCashouts(deps);
    const accounts = await finishUnfinishedDeletions(deps.accounts);
    return json({ orders, cashouts, accounts });
  });

  app.all('*', () => json({ error: 'Not found' }, 404));
  return app;
}
