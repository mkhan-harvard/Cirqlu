# Cirqlu

A marketplace for verified students at one college. Students buy and sell items (furniture,
textbooks, tickets) and book services (haircuts, tutoring) from classmates. Payment is held
until the buyer has the item or the service is done. Cirqlu earns from a buyer protection
fee, promoted listings and ads.

The build plan, with the reasoning behind each decision, is in [docs/plan.md](docs/plan.md).
Going live (the production project, Stripe, store builds, App Review, the pilot campus) is in
[docs/launch](docs/launch/production.md).

## Status

| Phase | Scope                                                                  | State |
| ----- | ---------------------------------------------------------------------- | ----- |
| 0     | Monorepo, CI, campus sign-up gate, email-code sign-in, onboarding      | Done  |
| 1     | Shops, listings with photos, feed, search, favorites                   | Done  |
| 2     | Chat, offers, service time requests, notifications, reports, blocking  | Done  |
| 3     | Payments and Buyer Protection (Stripe Connect), handoff codes, payouts | Done  |
| 4     | Moderation, rate limits, account deletion, admin console               | Done  |
| 5     | Promoted listings, AdMob, crash reports, analytics                     | Done  |
| 6     | Store builds, policies, production setup                               | Done  |
| 7     | Web app: desktop layout, card checkout, payout setup, AdSense          | Done  |

## Repository layout

```
apps/mobile/                 Expo app: iOS, Android and the web app (the same code in a browser)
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
  src/components/promotions/ The seller's promotion card: promote, stats, stop
  src/components/ads/        Feed ad, listing page banner (AdMob, or AdSense in .web.tsx files),
                             the explanation before Apple's tracking prompt
  src/components/app/        The screen shown after a crash, the "Share usage data" switch, the
                             web app's side menu
  src/features/              Data hooks per feature (auth, profile, listings, shops, media,
                             chat, notifications, safety, orders, promotions, ads)
  src/lib/                   Supabase client, Realtime channels, session storage, error messages,
                             Sentry (monitoring.ts, scrub.ts) and PostHog (analytics.ts)
  src/providers/             Auth, data cache, Stripe
  src/theme/                 Colors, spacing, type scale, the desktop layout's breakpoint
  e2e/                       Playwright tests that drive the web build against local Supabase
  public/_headers            The web app's response headers, copied into its build
  app.config.ts              App config for the three variants (development, preview, production)
  eas.json                   EAS Build and Submit profiles
  scripts/build-web.ts       Builds the web app for release, after checking its settings
  scripts/render-icons.mjs   Draws the app icons and store images
apps/admin/                  Staff console (Next.js, exported as a static site)
  src/app/(console)/         Dashboard, reports, flagged listings, orders and disputes, accounts,
                             activity, campuses and fees
  src/features/              Supabase reads and staff actions per area
  src/components/            Console shell, UI kit, records, chat log, orders-per-day chart
  e2e/                       Playwright tests: staff sign in and work the queues in a browser
apps/site/                   Public website (Next.js, static): policies, support, account deletion,
                             app-ads.txt
packages/ops/                Operations scripts: the App Store and Google Play review accounts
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
docs/policies/               Terms, privacy, Buyer Protection and other policy drafts for a lawyer
docs/launch/                 Production setup, alerts runbook, App Review, store listings, pilot plan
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

Press `w` in the Expo terminal for the web version. On a phone, `127.0.0.1` means the phone
itself, so set `EXPO_PUBLIC_SUPABASE_URL` in `apps/mobile/.env` to your computer's LAN address
(for example `http://192.168.1.20:54321`). The dev server opens a development build ("Cirqlu
Dev") when you scan its QR code: make one with `npx expo run:ios` or `npx expo run:android`
in `apps/mobile`, or with EAS (`eas build --profile development`). Expo Go is enough for
browsing, selling and chat: press `s` in the Expo terminal to switch to it. Payments, ads and
push notifications need the development build, because Apple Pay, Google Pay, AdMob and the
return from bank verification depend on the app's own IDs and URL scheme.

`app.config.ts` builds three variants, chosen by `APP_VARIANT`: development (Cirqlu Dev,
`com.cirqlu.app.dev`, `cirqlu-dev://`), preview (Cirqlu Preview, `com.cirqlu.app.preview`,
`cirqlu-preview://`) and production (Cirqlu, `com.cirqlu.app`, `cirqlu://`). They install
side by side. `expo start` uses development.

### Push notifications

Chat messages, offers and booking updates create rows in `notifications`. Whether or not push
is set up, the app shows messages in the inbox and the rest in its notification center.
Sending them to phones takes three steps, none of which local development needs:

1. Link the app to an Expo project. `eas init` prints the project ID; set it as
   `EAS_PROJECT_ID` where builds are made, and `app.config.ts` puts it in
   `extra.eas.projectId`. Without it the app skips push registration.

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

Then set these in `apps/mobile/.env` and use the web build:

```
EXPO_PUBLIC_FUNCTIONS_URL=http://127.0.0.1:54329/functions/v1
EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_local
EXPO_PUBLIC_STRIPE_JS_URL=http://127.0.0.1:54329/__fake-stripe/stripe.js
```

The checkout's card form then comes from the dev server's stand-in for Stripe.js: pay with
`4242 4242 4242 4242`, or `4000 0000 0000 0002` for a declined card. A phone can't use the
fake (Stripe's payment sheet needs the real Stripe), so there Pay only sets up the payment;
finish it as Stripe would:

```bash
curl -X POST http://127.0.0.1:54329/__fake-stripe/pay-order/<order id>
```

"Set up payouts" opens a fake onboarding page that completes at once and returns to the web
app at `http://localhost:8081/` (`WEB_APP_URL`) or to the development build (`APP_URL`,
`cirqlu-dev://`), whichever the seller started in. Cash outs stay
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

**Production.** [docs/launch/production.md](docs/launch/production.md) walks through all of
it, with Stripe's live-mode settings. In short:

1. Deploy the functions and set their secrets. `APP_URL` is where the payout setup pages send
   sellers back to: `cirqlu://` for the store app (the default), `cirqlu-preview://` on a
   staging project used by preview builds. `PAYMENTS_PUBLIC_URL` overrides the payments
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

4. Apple Pay: register the merchant ID `merchant.com.cirqlu.app` (set in `app.config.ts`)
   with Apple, and add Stripe's certificate to it from the Stripe dashboard. Google Pay is
   turned on by `enableGooglePay` in `app.config.ts`; live payments with it need Google's
   approval of the app (see the production guide).

The Stripe plugin's `disableSPM` option in `app.config.ts` installs Stripe's iOS SDK with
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

`review@cirqlu.test` stands in for the App Store and Google Play review account: after you
enter the address, the app asks for a password (`review-local-password`) instead of sending
a code. Only allowlisted review accounts can sign in with a password. In production,
`pnpm --filter @cirqlu/ops review-accounts` sets up the real one on a closed demo campus
([docs/launch/app-review.md](docs/launch/app-review.md)).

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
The dashboard's System health card shows the open alerts from the database's health checks
([docs/launch/operations.md](docs/launch/operations.md)).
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
   so `script-src` needs `'unsafe-inline'` or the scripts' hashes. The production guide has
   a complete example.

### Website

`apps/site` is Cirqlu's public website: what Cirqlu is, the policies from `docs/policies`
(with the company's details filled in), support, account deletion and `app-ads.txt`. The app
and the stores link to it. It's a static Next.js export.

```bash
pnpm --filter @cirqlu/site dev
```

It runs at <http://localhost:3200>, with placeholders such as "[Company legal name]" until
the `SITE_*` settings in `apps/site/.env.example` are set. The release build
(`pnpm --filter @cirqlu/site build:release`) refuses to finish without them and writes the
site to `apps/site/out`.

### Web app

The web app is the marketplace in a browser, built from `apps/mobile` with Expo's web
support. Press `w` in the Expo terminal (`pnpm dev`), or open <http://localhost:8081>. Below
1024 pixels wide it looks like the phone app; wider, it gets a side menu, more listings per
row, the inbox beside the open chat and photos beside a listing's details.

What differs from the phone apps:

- Checkout takes cards with Stripe's Payment Element (Apple Pay and Google Pay where the
  browser has them) instead of the payment sheet. A bank's check (3D Secure) may leave the
  page and come back to the checkout.
- Payout setup opens Stripe's form in the same tab, which returns to Earnings.
- Ads come from Google AdSense, not AdMob (see below).
- Sellers type the buyer's handoff code; there's no QR scanner.

Release builds:

```bash
pnpm --filter @cirqlu/mobile build:web
```

It reads its settings from the environment only (not `.env`), refuses to build while one is
missing, a test key in production or a local address, and writes a single-page app to
`apps/mobile/dist` for a static host. `docs/launch/production.md` covers hosting it.

### Ads, crash reports and analytics

AdMob, AdSense, Sentry and PostHog are off until their keys are set, and development builds
only ever show test ads. AdMob runs in the phone apps and AdSense in the web app; Sentry and
PostHog run in both.

**AdMob**

1. Create the iOS and Android apps in AdMob, and set their app IDs as `ADMOB_IOS_APP_ID` and
   `ADMOB_ANDROID_APP_ID` where production builds are made. A production build stops without
   them. Development and preview builds use Google's sample app IDs, which only serve test
   ads.
2. Create a native ad unit (the feed) and an adaptive banner unit (the listing page) for each
   platform, and set the four `EXPO_PUBLIC_ADMOB_*` variables (see `.env.example`) where
   release builds are made. A release build without them shows test ads.
3. In AdMob, under Privacy & messaging, publish a GDPR message and a US state regulations
   message. The app shows Google's consent form when one applies.
4. Serve `app-ads.txt` from the root of the website listed in the App Store and Google Play.
   The website (`apps/site`) writes it from `SITE_ADMOB_PUBLISHER_ID`, as
   `google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0`.

Ads need a development build (`npx expo run:ios` or `run:android`); Expo Go has no AdMob.

**AdSense** (the web app's ads)

1. Set `EXPO_PUBLIC_ADSENSE_CLIENT` (your publisher ID, `ca-pub-…`) and an ad unit for each
   place ads go: `EXPO_PUBLIC_ADSENSE_FEED_SLOT` and `EXPO_PUBLIC_ADSENSE_LISTING_SLOT`
   (AdSense > Ads > By ad unit > Display ads). Builds other than production ask for test ads
   (`data-adtest="on"`), which AdSense doesn't count or pay for.
2. Ads load once a student is signed in. Each unit is labeled "Advertisements" (one of the two
   labels AdSense allows) once an ad fills it and collapses when none does.
3. Google's own consent messages (Privacy & messaging in AdSense) ask for consent where the law
   requires it. Where the GDPR applies, Me > Ad privacy shows Google's message again.
4. The website (`apps/site`) serves `ads.txt` from `SITE_ADSENSE_PUBLISHER_ID`.

The end-to-end tests serve a stand-in for AdSense's script (`e2e/fake-adsense.js`), so they
never reach Google.

**Sentry** (crash and error reports)

1. Create a React Native project in Sentry and set `EXPO_PUBLIC_SENTRY_DSN`.
2. Release builds upload source maps while building. Set `SENTRY_ORG`, `SENTRY_PROJECT` and
   `SENTRY_AUTH_TOKEN` (an EAS secret) where they're built, or
   `SENTRY_DISABLE_AUTO_UPLOAD=true` to skip the upload. Without one of these a release build
   stops at the upload step. Debug builds don't upload.
3. In the project's Security & Privacy settings, turn on "Prevent Storing of IP Addresses".
   The app doesn't send them, but Sentry can read one from the connection.

**PostHog** (product analytics)

1. Set `EXPO_PUBLIC_POSTHOG_KEY`, and `EXPO_PUBLIC_POSTHOG_HOST` for an EU project. Use a
   separate project for development so test data stays out of the real numbers.
2. In the project settings, turn on "Discard client IP data".
3. The funnel is `listing_created` → `offer_sent` → `order_paid` → `handoff_completed`. A
   seller and a buyer take different steps, so count it per listing: every event names its
   listing in `listing_id` and in the `listing` group. With group analytics (a paid PostHog
   add-on), aggregate the funnel by `listing`; without it, use a SQL insight on `listing_id`.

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
| `pnpm --filter @cirqlu/mobile build:web`                   | Build the web app to `apps/mobile/dist`; stops if a setting is missing or wrong   |
| `pnpm --filter @cirqlu/admin dev`                          | The admin console at port 3100                                                    |
| `pnpm --filter @cirqlu/admin build`                        | Export the console as a static site to `apps/admin/out`                           |
| `pnpm --filter @cirqlu/admin e2e`                          | Playwright tests of the console (needs `pnpm db:start`)                           |
| `pnpm --filter @cirqlu/site dev`                           | The website at port 3200                                                          |
| `pnpm --filter @cirqlu/site build:release`                 | Export the website to `apps/site/out`; stops if a `SITE_*` setting is missing     |
| `pnpm --filter @cirqlu/site e2e`                           | Playwright tests of the website (builds it with sample settings)                  |
| `pnpm --filter @cirqlu/ops review-accounts`                | Set up the App Store and Google Play review account (see `docs/launch`)           |
| `pnpm --filter @cirqlu/mobile icons`                       | Redraw the app icons and store images                                             |

CI (`.github/workflows/ci.yml`) runs the checks and tests above on every push and builds the
console, the website and the web app. The end-to-end tests start the Expo dev server, the console, the
website and the functions' dev server themselves, or reuse ones already running on ports
8081, 3100, 3200 and 54329. The Stripe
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
- Students can only sign in with an emailed code: receiving it is what proves they study
  there. Supabase Auth also accepts passwords, so the access token hook refuses a token to
  any session that began with a password, unless the address is allowlisted with
  `password_sign_in` (the App Review accounts, which live on a demo campus closed to
  sign-ups). "Confirm email" must stay on in production: with it off, Auth would give a new
  address a session before anyone proved they own it.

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
  so the books can be checked against Stripe.
- When a buyer disputes the card payment with their bank (a chargeback) before the seller
  has been paid, the webhook puts the order on hold, so no transfer goes out while the bank
  decides. Staff answer the dispute in Stripe with the order's timeline and handoff time,
  and record the bank's decision in the console: if the bank sided with Cirqlu, the order
  carries on; if with the buyer, the order is closed as refunded, the ledger records the
  money the bank took back, and both people are told. A Buyer Protection decision waits
  until the bank has decided, so a buyer can't be refunded twice.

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

## How Cirqlu is watched

- Health checks in the database run every 5 minutes (pg_cron) and look for orders stuck past
  a deadline, Stripe work that's overdue, stuck cash outs, failing jobs and calls, disputes,
  card disputes and reports waiting for staff, and missing setup. Each failing check opens
  an alert, which the console's dashboard shows and a webhook posts to the team chat, and a
  heartbeat service raises the alarm if the checks stop running.
- A daily job deletes what the privacy policy says Cirqlu keeps only for a while: in-app
  notifications and sign-in records after 90 days, among others.
- [docs/launch/operations.md](docs/launch/operations.md) explains each alert and what to do.

## How promoted listings work

- A seller promotes a live listing from its page. A promotion runs 7 days. A seller can run
  up to 10 at once, on listings priced $1 or more.
- Nothing is charged up front. An order opened while the promotion runs records it, and the
  campus's promotion fee (8% unless changed in the console) comes out of the seller's
  transfer: `seller_payout_cents` is the item price minus the fee. The ledger shows the
  charge and the smaller transfer, so on a $25 sale the buyer pays $27.24, the seller gets
  $23.00 and Cirqlu keeps $4.24. The console's take rate counts both fees. The rate is copied
  to the promotion when it starts, so a later change to the campus's fee doesn't touch it.
- Because it's a fee on a sale of a physical item paid through Stripe, no Apple or Google
  in-app purchase is involved.
- A promotion ends when its 7 days pass (pg_cron checks every 10 minutes, and the seller is
  notified), when the listing is sold, archived, unposted or taken down, or when the seller
  stops it.
- The feed and search place promoted listings at the 2nd, 8th, 14th and later every 6th
  position, labeled "Promoted". `promoted_listings` returns the ones that match the same
  filters, in random order, so they take turns. A listing never shows twice.
- Sellers see views and opens. A view counts when half the card is on screen for half a
  second; an open when it's tapped. Each counts once per person per day, and the seller's own
  don't count.

## What ads and analytics collect

- **Ads:** a native ad after every 10 listings in the home feed (in the web app, after every
  five rows) and a banner on other people's listing pages. No ads in chat, checkout, orders
  or payouts. After sign-up the app
  asks for consent in this order: Google's consent form where privacy laws require one, then
  on iPhone Cirqlu's own explanation followed by Apple's tracking prompt. Ads are
  personalized only when both allow it; otherwise they're non-personalized. Me > Ad privacy
  reopens the choices. Ads are limited to content rated for teens.
- **Crash reports (Sentry):** crashes, and errors that point to a bug in Cirqlu. Errors people
  or networks cause (no signal, a wrong code, input the rules turn down) aren't sent. Reports
  name the account by its id and campus, never by name or email. Before a report leaves the
  phone, email addresses are removed, URLs lose their query strings (a bank's return URL
  carries a payment secret), and taps are recorded by the control's test id rather than its
  text. No screenshots, screen layouts or IP addresses are sent.
- **Analytics (PostHog):** when the app opens and goes to the background, which screens are
  opened (by route, such as `/listing/[id]`, without the id) and the four funnel events with
  their amounts and listing and order ids. The person is the account id, with the campus.
  No location lookup and no session recording. Students can turn it off under Me > Share
  usage data; the choice stays after signing out.
