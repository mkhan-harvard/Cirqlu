import { Hono } from 'hono';
import { cors } from 'hono/cors';

import { type AccountStore, finishAccountDeletion } from '../_shared/accounts.ts';
import { errorResponse, HttpError, json } from '../_shared/http.ts';
import { bearerToken } from '../_shared/secrets.ts';

export type AccountDeps = {
  /** With the service role. */
  accounts: AccountStore;
  /** Checks an access token and returns its user, or null if it isn't valid. */
  authenticate: (token: string) => Promise<{ id: string } | null>;
};

/**
 *   POST /account/delete   deletes the signed-in student's account
 *
 * The database checks nothing stops it (an order in progress, earnings not yet cashed
 * out), deletes the student's listings, shop, saved items and the rest, and anonymizes
 * their profile; chats, orders and reviews stay for the other people in them, under
 * "Deleted user". Then their photos go, and last their sign-in, which signs them out on
 * every device. Each step is safe to repeat: a request that fails can be sent again with
 * the same token, and the jobs function finishes deletions that stop halfway.
 */
export function createAccountApp(deps: AccountDeps) {
  const app = new Hono().basePath('/account');

  app.use(
    '*',
    cors({
      origin: '*',
      allowHeaders: ['authorization', 'x-client-info', 'apikey', 'content-type'],
      allowMethods: ['POST', 'OPTIONS'],
    }),
  );
  app.onError((error) => errorResponse(error));

  app.post('/delete', async (c) => {
    const token = bearerToken(c.req.header('Authorization'));
    const user = token ? await deps.authenticate(token) : null;
    if (!user) throw new HttpError(401, 'Sign in again to continue.');

    await deps.accounts.deleteAccountData(user.id);
    await finishAccountDeletion(user.id, deps.accounts);
    return json({ deleted: true });
  });

  app.all('*', () => json({ error: 'Not found' }, 404));
  return app;
}
