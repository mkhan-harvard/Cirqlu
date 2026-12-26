# Cirqlu

A marketplace for verified students at one college. Students buy and sell items (furniture,
textbooks, tickets) and book services (haircuts, tutoring) from classmates. Payment is held
until the buyer has the item or the service is done. Cirqlu earns from a buyer protection
fee, promoted listings and ads.

The build plan, with the reasoning behind each decision, is in [docs/plan.md](docs/plan.md).

## Status

| Phase | Scope                                                                  | State       |
| ----- | ---------------------------------------------------------------------- | ----------- |
| 0     | Monorepo, CI, campus sign-up gate, email-code sign-in, onboarding      | Done        |
| 1     | Shops, listings with photos, feed, search, favorites                   | Done        |
| 2     | Chat, offers, service time requests, notifications, reports, blocking  | Done        |
| 3     | Payments and Buyer Protection (Stripe Connect), handoff codes, payouts | Done        |
| 4     | Moderation, rate limits, account deletion, admin console               | Done        |
| 5     | Promoted listings, AdMob, analytics                                    | Not started |
| 6     | Store builds, policies, production setup                               | Not started |

## Repository layout

```
apps/mobile/                 Expo app (iOS, Android; web is used for automated tests)
  src/app/                   Screens (Expo Router): (auth)/, onboarding, (tabs)/, listing/[id],
                             user/[id], shop/[slug], chat/[id], notifications, checkout/[orderId],
                             order/[id], orders, earnings,
                             account/ (your listings, saved, blocked people, editors)
  src/components/ui/         Base components: Text, Button, TextField, Chip, Sheet, ActionMenu, ...
  src/components/listings/   Listing card and grid, listing form, photo picker, filter sheet
  src/components/chat/       Inbox row, message bubbles, offer card and sheet, time picker, composer
  src/components/orders/     Price breakdown, timeline, handoff code and QR, code entry and scanner,
                             meetup, dispute and review sheets, the chat's order banner
  src/components/safety/     Report sheet
  src/features/              Data hooks per feature (auth, profile, listings, shops, media,
                             chat, notifications, safety, orders)
  src/lib/                   Supabase client, Realtime channels, session storage, error messages
  src/providers/             Auth, data cache, Stripe
  src/theme/                 Colors, spacing, type scale
  e2e/                       Playwright tests that drive the web build against local Supabase
apps/admin/                  Staff console (Next.js, exported as a static site)
  src/app/(console)/         Dashboard, reports, flagged listings, orders and disputes, accounts,
                             activity, campuses and fees
  src/features/              Supabase reads and staff actions per area
  src/components/            Console shell, UI kit, records, chat log, orders-per-day chart
  e2e/                       Playwright tests: staff sign in and work the queues in a browser
packages/shared/             Zod schemas, money, offer, order and time helpers, generated database types
packages/integration-tests/  Tests against a running local Supabase (auth hooks, OTP, JWT, storage,
                             Realtime chat, push delivery, the payment flow with a fake Stripe,
                             moderation, dispute decisions, account deletion)
supabase/
  migrations/                Schema, row-level security, SQL functions
  functions/notify/          Sends push notifications through Expo
  functions/payments/        Checkout, cancel, "All good", payout setup and cash out (for the app)
  functions/stripe-webhook/  Stripe's events: payments, chargebacks, connected accounts, payouts
  functions/jobs/            Refunds, transfers, cash-out checks and unfinished account deletions;
                             pg_cron calls it every 5 min
  functions/admin/           Dispute decisions and refunds by Cirqlu staff (moves money in Stripe)
  functions/account/         Account deletion (data, photos, sign-in)
  functions/_shared/         Stripe adapter, order and account stores, fake Stripe, push delivery
  functions/dev-server.ts    The functions on Node with a fake Stripe (local use, e2e)
  tests/database/            pgTAP tests
  seed.sql                   Pilot and demo campuses, demo users, meetup spots
  config.jsonc               Local Supabase settings (auth hooks, email templates, functions)
```

## Setup

You need Node 22, Docker (for the local Supabase stack) and pnpm (through Corepack).

```bash
corepack enable
```

```bash
pnpm install
```

```bash
pnpm db:start
```

```bash
cp apps/mobile/.env.example apps/mobile/.env
```

```bash
pnpm dev
```

`pnpm db:start` prints the local URLs and keys. The publishable key in `.env.example` is the
standard local-development key that every Supabase CLI install uses; it is not a secret. Never
put the secret key (`sb_secret_...`) in the app.

Press `w` in the Expo terminal for the web version, or scan the QR code with Expo Go. On a
phone, `127.0.0.1` means the phone itself, so set `EXPO_PUBLIC_SUPABASE_URL` in
`apps/mobile/.env` to your computer's LAN address (for example `http://192.168.1.20:54321`).
Expo Go is enough for browsing, selling and chat. Payments and push notifications need a
development build (`npx expo run:ios` or `npx expo run:android` in `apps/mobile`, or EAS
Build), because Apple Pay, Google Pay and the return from bank verification depend on the
app's own merchant ID and URL scheme.

### Push notifications

Chat messages, offers and booking updates create rows in `notifications`. Whether or not push
is set up, the app shows messages in the inbox and the rest in its notification center.
Sending them to phones takes three steps, none of which local development needs:

1. Link the app to an Expo project, which adds its project ID to `app.json`
   (`extra.eas.projectId`). Without it the app skips push registration.

   ```bash
   cd apps/mobile && npx eas-cli@latest init
   ```

2. Deploy the `notify` Edge Function with a long random secret:

   ```bash
   pnpm exec supabase functions deploy notify
   ```

   ```bash
   pnpm exec supabase secrets set NOTIFY_SECRET=<random secret>
   ```

   If the Expo project has push security turned on, also set `EXPO_ACCESS_TOKEN`.

3. Tell the database where the function is, in the SQL editor:

   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/notify', 'notify_function_url');
   select vault.create_secret('<the same random secret>', 'notify_function_secret');
   ```

After that, every new notification calls the function through `pg_net`. A cron job retries
notifications that are still waiting after a minute, and tokens Expo reports as no longer
registered are deleted. Push needs a development build or a store build on a real phone, not
Expo Go.

### Payments

The money flow (Phase 3) runs in three Edge Functions: `payments` (called by the app),
`stripe-webhook` (called by Stripe) and `jobs` (called by the database every 5 minutes).
There are three ways to run them.

**Locally, without a Stripe account.** A dev server runs the three functions on Node with an
in-memory Stripe that answers like Stripe and signs its webhooks the same way:

```bash
pnpm --filter @cirqlu/functions dev
```

Then set `EXPO_PUBLIC_FUNCTIONS_URL=http://127.0.0.1:54329/functions/v1` in
`apps/mobile/.env` and use the web build. The fake can't show Stripe's payment sheet, so Pay
only sets up the payment; finish it as Stripe would:

```bash
curl -X POST http://127.0.0.1:54329/__fake-stripe/pay-order/<order id>
```

"Set up payouts" opens a fake onboarding page that completes at once. Cash outs stay
pending until `POST /__fake-stripe/settle-payouts` (add `?failed` to fail them instead), and
`POST /__fake-stripe/run-jobs` runs the jobs now rather than at the next minute. The
end-to-end tests use this server.

**Stripe test mode, on your machine.** You need a Stripe account with Connect turned on
(Express accounts) and the [Stripe CLI](https://docs.stripe.com/stripe-cli).

1. Put the secrets in `supabase/functions/.env` (Git ignores it):

   ```
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_WEBHOOK_SECRET=whsec_...   # printed by `stripe listen` in step 3
   JOBS_SECRET=<long random string>
   ```

2. Serve the functions on Supabase's edge runtime:

   ```bash
   pnpm exec supabase functions serve --env-file supabase/functions/.env
   ```

3. Forward Stripe's events, both your account's and your connected accounts':

   ```bash
   stripe listen --forward-to http://127.0.0.1:54321/functions/v1/stripe-webhook --forward-connect-to http://127.0.0.1:54321/functions/v1/stripe-webhook
   ```

4. Set `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...` in `apps/mobile/.env` and run a
   development build. Pay with Stripe's test cards: `4242 4242 4242 4242` succeeds,
   `4000 0025 0000 3155` asks for bank verification, `4000 0000 0000 9995` is declined and
   `4000 0000 0000 0259` is paid and then disputed.

5. Locally the database has no URL for the jobs function. Its cron job still moves orders
   past their deadlines, but the Stripe side (refunds, payments to sellers) waits until you
   run the function:

   ```bash
   curl -X POST -H "Authorization: Bearer <JOBS_SECRET>" http://127.0.0.1:54321/functions/v1/jobs
   ```

**Production.**

1. Deploy the functions and set their secrets. `APP_URL` is where the payout setup pages send
   sellers back to (default `cirqlu://`), and `PAYMENTS_PUBLIC_URL` overrides the payments
   function's own public URL if it isn't `<project URL>/functions/v1/payments`.

   ```bash
   pnpm exec supabase functions deploy payments stripe-webhook jobs
   ```

   ```bash
   pnpm exec supabase secrets set STRIPE_SECRET_KEY=<key> STRIPE_WEBHOOK_SECRET=<secret> STRIPE_CONNECT_WEBHOOK_SECRET=<secret> JOBS_SECRET=<random secret>
   ```

2. In the Stripe dashboard, add two webhook endpoints, both to
   `https://<project-ref>.supabase.co/functions/v1/stripe-webhook`:
   - events on your account: `payment_intent.succeeded` and `charge.dispute.created`. Its
     signing secret is `STRIPE_WEBHOOK_SECRET`;
   - events on connected accounts: `account.updated`, `payout.paid` and `payout.failed`. Its
     signing secret is `STRIPE_CONNECT_WEBHOOK_SECRET`.

3. Tell the database where the jobs function is, in the SQL editor:

   ```sql
   select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/jobs', 'jobs_function_url');
   select vault.create_secret('<the same JOBS_SECRET>', 'jobs_function_secret');
   ```

4. Apple Pay: register the merchant ID `merchant.com.cirqlu.app` (set in `app.json`) with
   Apple, and add Stripe's certificate to it from the Stripe dashboard. Google Pay needs no
   setup beyond `enableGooglePay`, which `app.json` already sets.

The Stripe plugin's `disableSPM` option in `app.json` installs Stripe's iOS SDK with
CocoaPods. Its Swift Package Manager route needs the whole app built as dynamic frameworks.
Stripe has deprecated the CocoaPods route; when it's removed, set `ios.useFrameworks` to
`dynamic` with expo-build-properties and drop `disableSPM`.

### Signing in locally

Sign in with any address on a seeded campus domain, such as `you@demo.edu` or
`you@college.harvard.edu`. Nothing is emailed: the code appears in Mailpit at
<http://127.0.0.1:54324>. Other domains are refused and offered the waitlist.

Seeded accounts: `alex@demo.edu`, `sam@demo.edu` (Demo University) and
`jordan@college.harvard.edu` (Harvard). Demo University has five listings, including Sam's
shop (`/shop/sams-cuts`); Harvard has two. Seeded listings have no photos, so the app shows
a category tile in their place.

### Admin console

Staff work in `apps/admin`, a Next.js site exported as static files. They sign in with an
email code, as students do, and the console reads and writes through Supabase with their own
token, so row-level security and each SQL function's role check apply to every action.
Dispute decisions and refunds move money, so they go through the `admin` Edge Function,
which records the decision in the database and then calls Stripe.

```bash
cp apps/admin/.env.example apps/admin/.env.local
```

```bash
pnpm --filter @cirqlu/functions dev
```

```bash
pnpm --filter @cirqlu/admin dev
```

Open <http://localhost:3100> and sign in as `admin@cirqlu.test` with the code from Mailpit.
A staff account is a `signup_allowlist` row with the role `moderator` or `admin` and no
campus, added before the person first signs in. Anyone else who signs in is told the account
can't use the console.

| What staff do                                                               | Moderator | Admin |
| --------------------------------------------------------------------------- | --------- | ----- |
| Work reports; take down, restore and clear flagged listings                 | Yes       | Yes   |
| Remove chat messages, suspend and reactivate students, take orders off hold | Yes       | Yes   |
| Ban and unban accounts; suspend or reactivate other staff                   | No        | Yes   |
| Decide disputes and refund orders                                           | No        | Yes   |
| Change campuses and fees                                                    | Read only | Yes   |

To deploy it:

1. Build it with the production values of `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `NEXT_PUBLIC_FUNCTIONS_URL`, which are compiled
   into the pages. The site is written to `apps/admin/out`, and any static host can serve it.

   ```bash
   pnpm --filter @cirqlu/admin build
   ```

2. Deploy the `admin` function and the `account` function, which the app's Delete account
   screen calls. `admin` uses the `STRIPE_SECRET_KEY` set for payments.

   ```bash
   pnpm exec supabase functions deploy admin account
   ```

3. Have the host send the security headers a static site can't set itself: a
   Content-Security-Policy that limits `connect-src` and `img-src` to the site and the
   Supabase project and sets `frame-ancestors 'none'`. Exported pages carry inline scripts,
   so `script-src` needs `'unsafe-inline'` or the scripts' hashes.

## Scripts

| Command                                                    | What it does                                                                      |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `pnpm dev`                                                 | Start the Expo dev server                                                         |
| `pnpm lint`                                                | ESLint (Expo config for the app, Next config for the console)                     |
| `pnpm typecheck`                                           | TypeScript, every package                                                         |
| `pnpm test`                                                | Unit tests: Vitest (`packages/shared`, `supabase/functions`, `apps/admin`), Jest  |
| `pnpm format`                                              | Prettier                                                                          |
| `pnpm db:start`                                            | Start local Supabase (Postgres, Auth, Storage, Realtime, Mailpit)                 |
| `pnpm db:reset`                                            | Rebuild the local database from migrations and `seed.sql`                         |
| `pnpm db:test`                                             | pgTAP tests in `supabase/tests`                                                   |
| `pnpm db:lint`                                             | Check SQL functions with plpgsql_check                                            |
| `pnpm db:types`                                            | Regenerate `packages/shared/src/database.types.ts` after a migration              |
| `pnpm db:stop`                                             | Stop local Supabase                                                               |
| `pnpm --filter @cirqlu/functions dev`                      | The Edge Functions on Node with a fake Stripe, at port 54329                      |
| `pnpm --filter @cirqlu/integration-tests test:integration` | Auth, storage, Realtime chat, push, payment and moderation tests (local Supabase) |
| `pnpm --filter @cirqlu/mobile e2e`                         | Playwright tests on the web build (needs `pnpm db:start` and `.env`)              |
| `pnpm --filter @cirqlu/admin dev`                          | The admin console at port 3100                                                    |
| `pnpm --filter @cirqlu/admin build`                        | Export the console as a static site to `apps/admin/out`                           |
| `pnpm --filter @cirqlu/admin e2e`                          | Playwright tests of the console (needs `pnpm db:start`)                           |

CI (`.github/workflows/ci.yml`) runs the checks and tests above on every push and builds the
console. The end-to-end tests start the Expo dev server, the console and the functions' dev
server themselves, or reuse ones already running on ports 8081, 3100 and 54329. The Stripe
adapter's tests also run against [stripe-mock](https://github.com/stripe/stripe-mock) when
it's running (`docker run -p 12111:12111 stripe/stripe-mock`), which checks each call
against Stripe's API spec. CI always runs them.

## How sign-up is restricted

- Each campus lists its email domains in `campuses.email_domains`. An address matches a domain
  or any of its subdomains, and the most specific match wins.
- A Before User Created hook (`hook_before_user_created`) refuses other domains before an
  account exists. The app calls `check_email_domain` first, so students from other schools see
  the waitlist rather than an error.
- A Custom Access Token hook adds `campus_id`, `app_role` and `account_status` to every JWT.
  Row-level security uses them to show students only their own campus.
- `signup_allowlist` admits staff and App Review accounts that have no campus address.

**Pilot campus decision:** Harvard is seeded with `harvard.edu`, which admits every Harvard
address, staff included. To admit only students, replace it with the student subdomains (for
example `college.harvard.edu`) in `supabase/seed.sql` and in production.

Admins add campuses and change their fees in the console, under Campuses and fees. In SQL:

```sql
insert into public.campuses (name, slug, email_domains, timezone)
values ('Example University', 'example', '{example.edu}', 'America/New_York');
```

Without a row in `public.fee_schedules` it uses the default fees: 5% + $0.99, 8% for a
promoted sale and a 48-hour protection window.

## How listings are protected

- A trigger on `listings` sets `campus_id` and `seller_id` from the signed-in user, whatever the
  app sends, and checks that the category matches the kind (item or service) and that
  item-only and service-only fields are used correctly.
- The same trigger allows only these status changes: draft → active or archived, active →
  archived or sold, and archived → active. A sold listing can't be edited. Only orders set
  `reserved`, and only staff and account suspensions set `removed`.
- Row-level security shows other students only active, reserved and sold listings on their own
  campus. Sellers see all of their own listings; favorites are visible only to their owner.
- `search_listings` runs under the caller's row-level security. It combines full-text search
  with trigram matching on titles, so a typo such as "calclus" still finds calculus tutoring.
- Photos go in public buckets under a folder named after the uploader's user id; storage
  policies refuse writes anywhere else. The app resizes listing photos before upload: 1600 px
  for the full image and a 400 px thumbnail for cards.

## How chat is protected

- A conversation is one buyer and one seller talking about one listing. Row-level security
  lets only those two read it, its messages and its offers; everyone else, a classmate
  included, gets "not found". Students can only add messages to their own conversations, as
  themselves.
- Offers, counteroffers, booking requests and read markers go through SQL functions
  (`make_offer`, `respond_to_offer`, `mark_read`) that lock the rows and check the rules: only
  the buyer opens an offer, one offer at a time waits for a reply, only the other person can
  accept, and a booking can only be confirmed for one of the requested times. Offers expire
  after 48 hours.
- Realtime uses private channels: `conversation:<id>` for the two participants and
  `user:<id>` for one student. Policies on `realtime.messages` decide who may join, and only
  database triggers broadcast, so students can't send each other fake events.
- Chat photos go in the private `chat-media` bucket under `<conversation>/<sender>/`, and the
  app shows them through signed URLs that last an hour.
- Messages that mention Venmo, Zelle, Cash App, PayPal or a phone number are flagged, and the
  chat then shows a reminder that only payments in Cirqlu are covered by Buyer Protection.
- Blocking (`block_user`) hides each person's listings from the other and stops new messages
  and offers between them. The blocked person isn't told. Reports (`report_content`) on a
  person, listing or message go to the console's reports queue.

## How payments are protected

- An order is created by Buy now or by accepting an offer. `quote_checkout` and
  `create_order` work out every amount from database rows (the price, the campus's buyer
  protection fee), so the app never sends a price. The order reserves the listing and gives
  the buyer 30 minutes to pay, or 12 hours after an accepted offer.
- Every change of state is a SQL function that locks the order and checks who may do what:
  `cancel_order`, `set_meetup_spot`, `confirm_handoff`, `open_dispute`, `submit_review`.
  Students can't write to orders, payments or the ledger directly; the Edge Functions use
  the service role for the steps that follow Stripe.
- Stripe's webhook is the only thing that marks an order paid. Each event is checked against
  its signature and recorded in `stripe_events` once handled, so a retried or replayed event
  changes nothing. Every Stripe call carries an idempotency key such as `pi-<order>` or
  `transfer-<order>`, so a retried call can't charge, refund or pay twice.
- The buyer shows a 6-digit code (also as a QR code) only after checking the item. It lives in
  `order_secrets`, which only the buyer can read. The seller enters or scans it to mark the
  handoff; after five wrong codes the order locks and waits for staff to take it off hold.
- The money waits in Cirqlu's Stripe balance. The seller gets it when the buyer taps "All
  good" or when the campus's protection window (48 hours by default) ends after the handoff,
  whichever comes first. Before that the buyer can report a problem, which holds the money
  until an admin decides the dispute in the console. A cancelled paid
  order, or one with no handoff within 7 days (24 hours after the booked time for services),
  is refunded in full automatically.
- Sellers can sell before setting up payouts. Released money waits until their Stripe Express
  account can take transfers, then moves to it. Payouts are manual: the seller sees an
  earnings balance and taps Cash out.
- `ledger_entries` records every charge, refund and transfer, and `cashouts` every payout,
  so the books can be checked against Stripe. Card chargebacks are recorded on the order,
  whose timeline and handoff time are the evidence.

## How moderation works

- Staff have the role `moderator` or `admin` on their profile. Each staff action checks the
  role and status on the profile, not the copy in the access token, so a demoted or
  suspended staff member can't act once the change is made. What they can read follows the
  token and ends when it next refreshes, within the hour. `moderation_actions` records every
  staff action with who took it and why; the console shows it under Activity and on each
  account and order.
- Staff can read accounts, listings, reports, orders, disputes and the ledger on every
  campus, but a chat only when someone reported it or one of its two people, or when its
  order is disputed or on hold. Handoff codes and the orders' Stripe ids stay out of reach.
- Students report a person, listing or message from the app, up to 20 a day. Reports wait in
  the console's queue. Taking down the listing, removing the message or suspending the
  person resolves the report, and the reporter is thanked and told action was taken, without
  the details.
- Listings are screened for prohibited items when they go live and when a live listing's
  title or description changes: alcohol, drugs, prescription drugs, weapons, fake IDs and
  academic dishonesty such as "write my essay". A match flags the listing for review but
  doesn't block it, and a listing staff cleared isn't flagged again for the same words.
- A takedown hides the listing, ends its unpaid orders and pending offers, and tells the
  seller why. A listing with paid orders can't come down until they're refunded or finished.
  Staff can restore a listing they took down.
- A suspended student can still sign in, read their messages and finish paid orders, but
  can't post, message, make offers or buy, and their listings come down until staff
  reactivate the account. A ban also signs them out everywhere, and the token hook refuses
  them new sessions. If a suspended or banned student deletes their account, a hash of their
  email address is kept so it can't sign up again.
- Only admins decide disputes: a full refund, a partial refund with the rest paid to the
  seller, or paying the seller. The database checks the order and the amount and records the
  decision with a note both people see. The `admin` function then refunds and pays out in
  Stripe with idempotency keys, and the jobs function retries whatever Stripe didn't finish.
- An order locks after five wrong handoff codes and waits until staff take it off hold.
- Rate limits: 30 messages a minute and 1,000 a day, 30 offers an hour, 50 new chats a day,
  50 new listings a day with 20 going live, and 5 unpaid orders at a time. Supabase Auth
  limits sign-in codes.
- Students can delete their account in the app once their orders in progress are finished
  and their earnings are cashed out. Their profile becomes "Deleted user", and their shop,
  favorites, notifications, profile photo and listing photos are deleted, as are listings
  nobody chatted about or ordered. Their other listings are archived, so chats, orders and
  reviews still make sense to the other people in them. The account function then deletes
  their sign-in; if it stops partway, the jobs function finishes the deletion.
