# Running Cirqlu: alerts and what to do about them

This is for whoever looks after Cirqlu once it's live. It covers what watches the system,
how to set up the alerts, what each alert means and what to do, how to answer a card
dispute, and what gets deleted when.

Setting up the production project itself (Vault secrets, Edge Functions, Stripe, email) is
in [production.md](production.md).

## What watches what

| What can go wrong                                                                                    | What notices                                          | Where you hear about it                                       |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------- |
| Orders stuck past a deadline, Stripe work not done, cash outs stuck, scheduled jobs or calls failing | The health checks, which pg_cron runs every 5 minutes | The team chat, through a webhook, and the console's dashboard |
| Disputes, holds, reports and card disputes waiting for staff                                         | The same health checks                                | The same                                                      |
| The database is down, or the health checks stopped running                                           | A heartbeat service the checks ping after every run   | The heartbeat service's own alerts (email, text or phone)     |
| The app crashes or throws                                                                            | Sentry                                                | Sentry's alert rules                                          |
| A card payment is disputed, a webhook endpoint keeps failing                                         | Stripe                                                | Stripe's emails to the account's admins                       |
| The console or the website is unreachable                                                            | An uptime monitor                                     | The monitor's alerts                                          |

The health checks live in the database
(`supabase/migrations/20261226050200_operations.sql`). Each failing check keeps one row in
`private.ops_alerts` until it passes again. The console's dashboard shows the open ones on
its System health card, and a webhook posts them to the team chat.

## Setting up the alerts

Do this once the production project is set up, and test it before launch.

1. **A webhook for the team chat.** The messages are `{"text": "…"}`, which these take as
   they are:
   - Slack: create a Slack app with an incoming webhook for the channel.
   - Discord: in the channel's settings, under Integrations, create a webhook and add
     `/slack` to the end of its URL.
   - Google Chat: in the space's Apps & integrations, add a webhook.
   - Mattermost: an incoming webhook.

   Then, in the Supabase SQL editor:

   ```sql
   select vault.create_secret('<webhook URL>', 'alerts_webhook_url');
   ```

   Alerts that are already open are posted at the next run, within 5 minutes. To send a test
   message now:

   ```sql
   select private.post_alert(
     (select decrypted_secret from vault.decrypted_secrets where name = 'alerts_webhook_url'),
     'Test message from Cirqlu''s database');
   ```

2. **A heartbeat.** Create a heartbeat check (also called a cron check or a dead man's
   switch) in Better Stack, Healthchecks.io or Cronitor that expects a ping every 5 minutes,
   with 10 minutes' grace, and alerts someone by email, text or phone. Then:

   ```sql
   select vault.create_secret('<the check''s ping URL>', 'alerts_heartbeat_url');
   ```

   Every run of the health checks pings it at the end. If the database is down, pg_cron
   stops, or the checks fail, the pings stop and the heartbeat service raises the alarm.
   This is the one alert that doesn't depend on the database, so send it somewhere other than
   the team chat.

3. **Stripe.** Stripe emails the account's administrators about new disputes and about
   webhook endpoints that keep failing. Check that each admin's notification settings in
   Stripe's Dashboard leave those emails on, and that they reach someone who reads them.

4. **Sentry.** Create two alert rules on the app's project: one for new issues, and one for
   a crash-free session rate below 99%. Send them to the team chat through Sentry's
   integration for it, or by email.

5. **Uptime.** Point an uptime monitor at the console's URL and the website's. For the
   Supabase API, monitor
   `https://<project-ref>.supabase.co/rest/v1/campuses?select=id&limit=1` with the header
   `apikey: <publishable key>`: any 200 answer means the API and the database are up.

6. **Status pages.** Subscribe to the status pages of Supabase, Stripe and Expo (push
   notifications and builds).

To change the webhook or the heartbeat later:

```sql
select vault.update_secret(
  (select id from vault.secrets where name = 'alerts_webhook_url'), '<new URL>');
```

## How alerts behave

- The checks run every 5 minutes. Each check that fails opens one alert, and the alert stays
  open until the check passes.
- With the webhook set up, an alert is posted when it opens, then again as a reminder while
  it stays open: every hour for critical alerts, every day for warnings. There's no snooze.
- Alerts about things staff answer one by one (card disputes, Buyer Protection disputes,
  orders on hold) are also posted when a new one comes in.
- When the check passes again, the alert closes and a "resolved" message is posted.
- The console's dashboard shows the open alerts and when the checks last ran. If they
  haven't run for 15 minutes, the card says the checks have stopped: see
  [The checks stopped](#the-checks-stopped).

Messages look like this:

```
🔴 Cirqlu alert: Orders are stuck past their deadlines
2 orders passed a deadline more than 20 minutes ago without moving on (1 unpaid hold, 1 missed handoff). …
🟠 Cirqlu alert, open for 2 days: Buyer Protection disputes to decide
✅ Cirqlu alert resolved after 35 minutes: Stripe work is overdue
```

Critical (🔴) means money or messages have stopped moving: look now. A warning (🟠) means
people are waiting on staff, or the setup or a privacy promise needs a look: deal with it
today.

To run the checks yourself and see what they find, in the SQL editor:

```sql
select * from private.health_checks();
```

`select public.run_health_checks();` also records the result and sends the messages that
are due, like the scheduled run.

## What each alert means and what to do

The queries below run in the Supabase SQL editor. Function logs are in the Supabase
Dashboard under Edge Functions, then the function, then Logs.

### Critical

#### Orders are stuck past their deadlines (`orders_overdue`)

Some orders passed a deadline more than 20 minutes ago: an unpaid hold that should have
ended, a paid order with no handoff in time that should have been refunded, or a protection
window that ended without the seller being paid. The `advance-orders` job does all of this
every 5 minutes, so it isn't running or is failing.

1. See how its last runs went:

   ```sql
   select d.status, d.return_message, d.start_time
     from cron.job_run_details as d join cron.job as j using (jobid)
    where j.jobname = 'advance-orders'
    order by d.start_time desc
    limit 5;
   ```

2. If the runs succeed but orders don't move, the database is calling the `jobs` function
   and the call fails. A "Calls from the database are failing" alert usually comes with this
   one. Read the `jobs` function's logs.
3. To move the orders while you fix the function, run the job's database step by hand. The
   Stripe side (refunds, transfers) waits in `public.pending_stripe_actions()` and goes out
   once the function works again:

   ```sql
   select public.advance_orders();
   ```

#### Stripe work is overdue (`stripe_work_overdue`)

A refund, a transfer to a seller, or the cancellation of an unpaid payment has waited more
than 30 minutes. The `jobs` function does this work every 5 minutes and retries until
Stripe accepts it. This check runs only once the `jobs` function is set up in Vault.

1. The `jobs` function's logs show what Stripe answered. A rolled or wrong
   `STRIPE_SECRET_KEY` fails every call; a single failing order is usually something about
   that payment or that seller's account.
2. List what's waiting:

   ```sql
   select * from public.pending_stripe_actions();
   ```

3. Look the payment up in Stripe's Dashboard (search for the PaymentIntent id). If a refund
   keeps failing because the buyer's bank has disputed the payment, see
   [Card disputes](#card-disputes-chargebacks).

#### Cash outs are stuck (`cashouts_stuck`)

Either a cash out waited more than an hour without Stripe making the payout (the `jobs`
function retries after 10 minutes), or a payout Stripe made more than 7 days ago never
reported paid or failed.

1. For a payout Stripe never made, the `jobs` function's logs say why. Usually the seller's
   connected account can't receive payouts yet (bank details or verification missing): look
   the seller's account up in Stripe's Dashboard under Connect.
2. For a payout that never reported back, check that the Connect webhook endpoint
   (`account.updated`, `payout.paid`, `payout.failed`) is on and delivering, in Stripe's
   Dashboard under Developers, then Webhooks. Resend the payout's event from there if it
   failed.

   ```sql
   select id, user_id, amount_cents, stripe_payout_id, created_at
     from public.cashouts
    where status = 'pending'
    order by created_at;
   ```

#### Scheduled jobs are failing (`cron_failures`)

A pg_cron job failed in the last 30 minutes. The alert names the jobs and the latest error.
The jobs are:

| Job                    | When             | What it does                                                    |
| ---------------------- | ---------------- | --------------------------------------------------------------- |
| `advance-orders`       | Every 5 minutes  | Moves orders past their deadlines; calls the `jobs` function    |
| `expire-offers`        | Every 5 minutes  | Expires offers after 48 hours                                   |
| `retry-pending-pushes` | Every minute     | Sends push notifications again that didn't go out               |
| `end-promotions`       | Every 10 minutes | Ends promotions after 7 days                                    |
| `health-checks`        | Every 5 minutes  | These checks; if it fails, the heartbeat stops instead          |
| `prune-old-records`    | Daily, 04:17 UTC | Deletes old notifications, sign-in records, job logs and alerts |

```sql
select j.jobname, d.status, d.return_message, d.start_time
  from cron.job_run_details as d join cron.job as j using (jobid)
 where d.status = 'failed'
 order by d.start_time desc
 limit 20;
```

The error is what the job's SQL raised. Once it's fixed, run the job's command by hand to
check (`select command from cron.job where jobname = '<job>';`).

#### Calls from the database are failing (`call_failures`)

At least 3 calls the database made in the last 30 minutes failed. The database calls the
`jobs` function (every 5 minutes), the `notify` function (for each notification) and the
alert webhook.

- **401**: the function's secret doesn't match the one in Vault (`JOBS_SECRET` and
  `jobs_function_secret`, or `NOTIFY_SECRET` and `notify_function_secret`). Set them to the
  same value again.
- **404**: the function isn't deployed, or the URL in Vault is wrong.
- **Timeout or 5xx**: the function is down or slow. Read its logs.

pg_net keeps answers for 6 hours, without the URL they were for; the body usually says
which function answered:

```sql
select created, status_code, timed_out, error_msg, left(content, 200) as body
  from net._http_response
 where created > now() - interval '30 minutes'
 order by created desc;
```

If the alert webhook itself is what's failing (Slack and Discord answer with an error once
a webhook is deleted), this alert can't reach the chat: it shows only on the console's
dashboard. Check the dashboard after changing a webhook.

### Warnings

#### Card disputes (chargebacks) to answer (`chargebacks`)

A buyer asked their bank to reverse a card payment in the last 7 days, and the bank hasn't
decided yet. Each has a deadline in Stripe to send evidence. See
[Card disputes](#card-disputes-chargebacks).

#### Orders on hold after wrong codes (`held_handoffs`)

The seller entered 5 wrong handoff codes, so the order locked. It could be a mix-up (the
buyer read out an old code) or a seller guessing. The buyer's money stays held.

Open the order in the console under Orders, then On hold, and read the chat. Then take it
off hold so the seller can try again, or, as an admin, refund it.

#### Buyer Protection disputes to decide (`open_disputes`)

A buyer reported a problem within the protection window. The Buyer Protection policy says
staff usually decide within 3 business days, and the alert says how many have waited more
than 2 days. Decide them in the console under Orders, then Disputes: refund in full, refund
part, or pay the seller. Only admins can decide.

A dispute whose payment the buyer has also disputed with their bank isn't counted: it
waits for the bank (see [Card disputes](#card-disputes-chargebacks)).

#### Reports waiting more than a day (`moderation_backlog`)

Reports or flagged listings have been open for more than 24 hours. They're in the console
under Reports and Flagged listings.

#### Push notifications aren't going out (`pushes_stuck`)

Notifications have waited more than 30 minutes to be pushed. The `notify` function tries
each one 3 times. Read its logs; if Expo refuses the requests, check the `EXPO_ACCESS_TOKEN`
secret (needed when the Expo project has push security on) and Expo's status page.
Students still see everything in the app's inbox and notification center.

#### Old records aren't being deleted (`retention_overdue`)

Notifications or sign-in records older than 91 days are still in the database, though the
privacy policy promises 90 days. The `prune-old-records` job deletes them daily at 04:17
UTC. Check its runs (see the `cron_failures` query), then run it by hand; it returns what it
deleted:

```sql
select private.prune_old_records();
```

If notifications go but sign-in records stay, the database role can't delete from
`auth.audit_log_entries` on this project. Ask Supabase support how to limit Auth's audit log
to 90 days, and until then the privacy policy's promise isn't being kept: tell whoever owns
the policy.

#### Background work isn't set up (`setup_incomplete`)

Vault is missing secrets the background work needs; the alert names them and what doesn't
run without them. Follow [production.md](production.md). In local development and CI this
alert is always open, which is expected.

### The checks stopped

The console's System health card says the checks have stopped when they haven't run for 15
minutes, and the heartbeat service alerts at about the same time. Either the database is
down (check Supabase's Dashboard and status page) or pg_cron isn't running the job:

```sql
select jobname, schedule, active from cron.job where jobname = 'health-checks';

select d.status, d.return_message, d.start_time
  from cron.job_run_details as d join cron.job as j using (jobid)
 where j.jobname = 'health-checks'
 order by d.start_time desc
 limit 5;
```

If a run fails, its error is there. If the job is missing, schedule it again:

```sql
select cron.schedule('health-checks', '*/5 * * * *', 'select public.run_health_checks()');
```

## Card disputes (chargebacks)

A card dispute is the buyer asking their bank to reverse a payment, outside Buyer
Protection. Stripe takes the disputed amount from Cirqlu's balance straight away, plus a
dispute fee, and returns the amount if Cirqlu wins. The bank's decision usually takes
weeks.

When one comes in, Stripe's webhook records it on the order. If the seller hasn't been paid
yet, the order is held: it shows in the console under Orders, then Disputes, and the seller
isn't paid until the bank decides.

1. **Find the order.** Stripe emails about the dispute, and the chargebacks alert posts
   within 5 minutes. In Stripe's Dashboard, the dispute links to the payment, whose
   metadata has the order's id (`order_id`). Open `<console URL>/orders/?id=<order id>`.
2. **Answer it in Stripe before its deadline**, under Disputes in Stripe's Dashboard. The
   order's page in the console has the evidence: when it was paid, when the buyer's code
   was entered at the handoff, the timeline, and the chat, which staff can read for any
   order with a card dispute.
3. **Record the bank's decision** when Stripe reports it (by email, and on the dispute's page
   in Stripe). On the order's Card dispute card, an admin chooses what Stripe reported and
   writes a note:
   - **The bank sided with Cirqlu**: the payment stands. A held order picks up where it
     stopped: the seller is paid if the order had been released, it goes back to its
     protection window if it had been handed over, or back to waiting for the handoff. A
     deadline that passed meanwhile applies at the next run of the advance-orders job. If
     the buyer had also reported a problem in the app, it now waits for a staff decision
     as usual.
   - **The bank sided with the buyer**: the bank already gave the buyer their money back,
     so Cirqlu sends no refund of its own. A held order ends refunded and the seller isn't
     paid; both are told. The ledger records the amount as refunded to the buyer.

   Nothing in Stripe changes when you record a decision. While a card dispute is open, the
   console won't decide the order's Buyer Protection dispute either: Stripe can't refund a
   disputed payment, and the bank can take back money paid to the seller.

If the seller had already been paid when the dispute came in, the order isn't held, and a
lost dispute is Cirqlu's loss. Recording the decision still keeps the ledger right.

An inquiry (Stripe calls these "warning" disputes) can close without becoming a chargeback;
record it as "The bank sided with Cirqlu".

## What gets deleted, and when

The privacy policy (`docs/policies/privacy.md`) promises how long data is kept. The
database keeps those promises with the `prune-old-records` job, daily at 04:17 UTC:

| What                                       | Deleted after | How                                                        |
| ------------------------------------------ | ------------- | ---------------------------------------------------------- |
| In-app notifications                       | 90 days       | `prune-old-records`                                        |
| Sign-in records (`auth.audit_log_entries`) | 90 days       | `prune-old-records`                                        |
| pg_cron's job run logs                     | 14 days       | `prune-old-records`                                        |
| Alerts that closed                         | 90 days       | `prune-old-records`                                        |
| pg_net's call answers                      | 6 hours       | pg_net itself                                              |
| Orders, payments and the ledger            | 7 years       | Kept for tax and payment records; nothing deletes them yet |

Crash reports (Sentry), usage analytics (PostHog) and backups are kept by those services,
under the retention settings in [production.md](production.md). The `retention_overdue`
alert says when the database falls behind.
