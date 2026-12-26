/**
 * Runs the payments, stripe-webhook, jobs, admin and account functions on Node against the
 * local Supabase stack, with a Stripe that lives in memory (_shared/fake-stripe.ts). It's
 * for local development of the web build and the admin console, and for their end-to-end
 * tests, where Supabase's edge runtime and Stripe aren't available. It never takes real
 * payments, and it's not deployed.
 *
 *   pnpm --filter @cirqlu/functions dev     (local Supabase must be running)
 *
 * The functions are at http://127.0.0.1:54329/functions/v1/<name>, like on Supabase. The
 * app and the console find them through EXPO_PUBLIC_FUNCTIONS_URL and
 * NEXT_PUBLIC_FUNCTIONS_URL. Routes under
 * /__fake-stripe act out what happens on Stripe's side:
 *
 *   GET  /__fake-stripe/stripe.js            a stand-in for Stripe.js, for the web checkout
 *   POST /__fake-stripe/confirm/:paymentIntentId  that stand-in confirms a payment
 *   POST /__fake-stripe/pay-order/:orderId   the buyer pays for an order in PaymentSheet
 *   POST /__fake-stripe/dispute-order/:orderId  the buyer's bank disputes the payment
 *   GET  /__fake-stripe/connect/setup/:id    the seller fills in Stripe's onboarding form
 *   POST /__fake-stripe/settle-payouts       Stripe pays out every pending cash out
 *   POST /__fake-stripe/run-jobs             the scheduled job runs now
 *
 * Each sends the webhook Stripe would, signed, through the real stripe-webhook function.
 * GET /__fake-stripe/order/:orderId shows what Stripe did for an order: its refunds and
 * the transfers from its charge, so tests can check the money moved.
 */
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';

import { createClient } from '@supabase/supabase-js';
import { Hono } from 'hono';
import { cors } from 'hono/cors';

import { createAccountApp } from './account/app.ts';
import { createAdminApp } from './admin/app.ts';
import { createFakeStripe, type SignedEvent } from './_shared/fake-stripe.ts';
import { supabaseAccountStore } from './_shared/supabase-account-store.ts';
import {
  supabaseAuthenticate,
  supabaseAuthenticateStaff,
  supabaseOrderStore,
} from './_shared/supabase-order-store.ts';
import { createJobsApp } from './jobs/app.ts';
import { createPaymentsApp } from './payments/app.ts';
import { createWebhookApp } from './stripe-webhook/app.ts';

const HOST = '127.0.0.1';
const PORT = Number(process.env.PORT ?? 54329);
const ORIGIN = `http://${HOST}:${PORT}`;
/** Where Stripe's onboarding form sends sellers back to: the apps, and the web build. */
const APP_URL = process.env.APP_URL ?? 'cirqlu-dev://';
const WEB_APP_URL = process.env.WEB_APP_URL ?? 'http://localhost:8081/';
/** How often the scheduled job runs, like pg_cron. 0 turns it off. */
const JOBS_INTERVAL_MS = Number(process.env.JOBS_INTERVAL_MS ?? 60_000);

/** The local stack's URL and keys, from the environment or `supabase status`. */
function localSupabase(): { url: string; publishableKey: string; secretKey: string } {
  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY } = process.env;
  if (SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY && SUPABASE_SECRET_KEY) {
    return {
      url: SUPABASE_URL,
      publishableKey: SUPABASE_PUBLISHABLE_KEY,
      secretKey: SUPABASE_SECRET_KEY,
    };
  }
  let output: string;
  try {
    output = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      cwd: fileURLToPath(new URL('../..', import.meta.url)),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    throw new Error('Local Supabase is not running. Start it with `pnpm db:start`.');
  }
  const status = JSON.parse(
    output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1),
  ) as Record<string, string | undefined>;
  const { API_URL, PUBLISHABLE_KEY, SECRET_KEY } = status;
  if (!API_URL || !PUBLISHABLE_KEY || !SECRET_KEY) {
    throw new Error('`supabase status` did not report the API URL and keys.');
  }
  return { url: API_URL, publishableKey: PUBLISHABLE_KEY, secretKey: SECRET_KEY };
}

const supabase = localSupabase();
const admin = createClient(supabase.url, supabase.secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const store = supabaseOrderStore(admin);
const accounts = supabaseAccountStore(admin);
// New secrets each start: only this process signs and checks its webhooks and jobs.
const webhookSecret = `whsec_dev_${randomBytes(16).toString('hex')}`;
const jobsSecret = randomBytes(24).toString('hex');
const stripe = createFakeStripe({ webhookSecret, connectUrl: `${ORIGIN}/__fake-stripe/connect` });

const authenticate = supabaseAuthenticate(supabase.url, supabase.publishableKey);
const payments = createPaymentsApp({
  stripe,
  store,
  authenticate,
  publicUrl: `${ORIGIN}/functions/v1/payments`,
  appUrl: APP_URL,
  webAppUrl: WEB_APP_URL,
});
const webhook = createWebhookApp({ stripe, store });
const jobs = createJobsApp({ secret: jobsSecret, stripe, store, accounts });
const adminFunction = createAdminApp({
  stripe,
  store,
  authenticate: supabaseAuthenticateStaff(supabase.url, supabase.publishableKey),
});
const account = createAccountApp({ accounts, authenticate });

/** Sends a webhook the way Stripe does: signed, to the stripe-webhook function. */
async function deliver(event: SignedEvent): Promise<unknown> {
  const response = await webhook.request('/stripe-webhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Stripe-Signature': event.signature },
    body: event.payload,
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(`stripe-webhook answered ${response.status}: ${JSON.stringify(body)}`);
  }
  return body;
}

async function runJobs(): Promise<unknown> {
  const response = await jobs.request('/jobs', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jobsSecret}` },
  });
  return response.json();
}

// Stand-ins for Stripe's side -----------------------------------------------------------

const settledPayouts = new Set<string>();
const fake = new Hono().basePath('/__fake-stripe');

fake.onError((error, c) => c.json({ error: error.message }, 400));

// Stripe.js for the web build's checkout (EXPO_PUBLIC_STRIPE_JS_URL), paying this Stripe.
const stripeJs = readFileSync(
  new URL('./_shared/fake-stripe-js.js', import.meta.url),
  'utf8',
).replace("'__ORIGIN__'", JSON.stringify(ORIGIN));
fake.get('/stripe.js', (c) =>
  c.body(stripeJs, 200, {
    'Content-Type': 'text/javascript; charset=utf-8',
    'Cache-Control': 'no-store',
  }),
);

// That Stripe.js confirming a payment in the browser. Like Stripe's API, it takes the
// PaymentIntent's client secret rather than a key.
fake.use('/confirm/*', cors());
fake.post('/confirm/:paymentIntentId', async (c) => {
  const body = await c.req.json<{ client_secret?: unknown }>().catch(() => ({}));
  const secret = 'client_secret' in body ? body.client_secret : undefined;
  const intent = stripe.intents.get(c.req.param('paymentIntentId'));
  if (!intent || typeof secret !== 'string' || intent.clientSecret !== secret) {
    const error = { type: 'invalid_request_error', message: 'No such payment_intent.' };
    return c.json({ error }, 404);
  }
  await deliver(await stripe.pay(intent.id));
  const paid = stripe.intents.get(intent.id) ?? intent;
  return c.json({
    payment_intent: {
      id: paid.id,
      object: 'payment_intent',
      status: paid.status,
      amount: paid.amountCents,
      currency: 'usd',
    },
  });
});

fake.post('/pay-order/:orderId', async (c) => {
  const { data, error } = await admin
    .from('orders')
    .select('stripe_payment_intent_id')
    .eq('id', c.req.param('orderId'))
    .maybeSingle();
  if (error) throw error;
  const paymentIntentId = data?.stripe_payment_intent_id;
  if (!paymentIntentId) {
    return c.json({ error: 'This order has no payment yet. Open its checkout first.' }, 409);
  }
  return c.json(await deliver(await stripe.pay(paymentIntentId)));
});

// A chargeback: the buyer asks their bank to reverse the payment.
fake.post('/dispute-order/:orderId', async (c) => {
  const { data, error } = await admin
    .from('orders')
    .select('stripe_payment_intent_id, paid_at')
    .eq('id', c.req.param('orderId'))
    .maybeSingle();
  if (error) throw error;
  if (!data?.paid_at || !data.stripe_payment_intent_id) {
    return c.json({ error: "This order hasn't been paid, so there's nothing to dispute." }, 409);
  }
  return c.json(await deliver(await stripe.dispute(data.stripe_payment_intent_id)));
});

// Stripe's onboarding form: finishing it reports the account ready, then goes back.
fake.get('/connect/setup/:accountId', async (c) => {
  const back = c.req.query('return_url') ?? '';
  if (!back.startsWith(`${ORIGIN}/`)) return c.json({ error: 'Unexpected return_url.' }, 400);
  await deliver(await stripe.completeOnboarding(c.req.param('accountId')));
  return c.redirect(back, 302);
});

fake.get('/connect/express/:accountId', (c) =>
  c.html(
    `<!doctype html><title>Express dashboard</title><body style="font-family:system-ui;padding:24px">` +
      `<h1>Stripe Express dashboard (test)</h1><p>Account ${c.req.param('accountId').replace(/[^\w]/g, '')}.</p></body>`,
  ),
);

fake.post('/settle-payouts', async (c) => {
  const paid = c.req.query('failed') === undefined;
  const settled: string[] = [];
  for (const payout of stripe.payouts) {
    if (settledPayouts.has(payout.id)) continue;
    await deliver(await stripe.settlePayout(payout.id, paid));
    settledPayouts.add(payout.id);
    settled.push(payout.id);
  }
  return c.json({ settled, paid });
});

fake.post('/run-jobs', async (c) => c.json(await runJobs()));

fake.get('/order/:orderId', async (c) => {
  const { data, error } = await admin
    .from('orders')
    .select('stripe_payment_intent_id, stripe_charge_id')
    .eq('id', c.req.param('orderId'))
    .maybeSingle();
  if (error) throw error;
  if (!data) return c.json({ error: 'Order not found.' }, 404);
  return c.json({
    refunds: stripe.refunds
      .filter((refund) => refund.paymentIntentId === data.stripe_payment_intent_id)
      .map((refund) => ({ id: refund.id, amount_cents: refund.amountCents })),
    transfers: stripe.transfers
      .filter((transfer) => transfer.sourceChargeId === data.stripe_charge_id)
      .map((transfer) => ({
        id: transfer.id,
        destination: transfer.destination,
        amount_cents: transfer.amountCents,
      })),
  });
});

// HTTP ----------------------------------------------------------------------------------

/** The app that answers a path, with the path it expects. */
function route(
  pathname: string,
): { app: { fetch: (request: Request) => Response | Promise<Response> }; path: string } | null {
  const path = pathname.startsWith('/functions/v1/')
    ? pathname.slice('/functions/v1'.length)
    : pathname;
  const top = path.split('/')[1];
  if (top === 'payments') return { app: payments, path };
  if (top === 'stripe-webhook') return { app: webhook, path };
  if (top === 'jobs') return { app: jobs, path };
  if (top === 'admin') return { app: adminFunction, path };
  if (top === 'account') return { app: account, path };
  if (top === '__fake-stripe') return { app: fake, path };
  return null;
}

async function toRequest(incoming: IncomingMessage, path: string, search: string) {
  const chunks: Buffer[] = [];
  for await (const chunk of incoming) chunks.push(chunk as Buffer);
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (Array.isArray(value)) for (const item of value) headers.append(name, item);
    else if (value !== undefined) headers.set(name, value);
  }
  const method = incoming.method ?? 'GET';
  return new Request(`${ORIGIN}${path}${search}`, {
    method,
    headers,
    ...(method === 'GET' || method === 'HEAD' ? {} : { body: Buffer.concat(chunks) }),
  });
}

async function handle(incoming: IncomingMessage, outgoing: ServerResponse) {
  const url = new URL(incoming.url ?? '/', ORIGIN);
  let response: Response;
  if (url.pathname === '/health') {
    response = Response.json({ ok: true });
  } else {
    const target = route(url.pathname);
    response = target
      ? await target.app.fetch(await toRequest(incoming, target.path, url.search))
      : Response.json({ error: 'Not found' }, { status: 404 });
  }
  outgoing.statusCode = response.status;
  response.headers.forEach((value, name) => outgoing.setHeader(name, value));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
  if (url.pathname !== '/health') {
    console.log(`${incoming.method} ${url.pathname} ${response.status}`);
  }
}

createServer((incoming, outgoing) => {
  handle(incoming, outgoing).catch((error: unknown) => {
    console.error(error);
    if (!outgoing.headersSent) outgoing.statusCode = 500;
    outgoing.end();
  });
}).listen(PORT, HOST, () => {
  console.log(`Edge Functions with a fake Stripe at ${ORIGIN}/functions/v1`);
  console.log(`Supabase: ${supabase.url}`);
  console.log(`Stripe's onboarding returns to ${WEB_APP_URL} (web app) or ${APP_URL} (phone apps)`);
});

if (JOBS_INTERVAL_MS > 0) {
  setInterval(() => {
    runJobs().catch((error: unknown) => console.error('Scheduled job failed:', error));
  }, JOBS_INTERVAL_MS).unref();
}
