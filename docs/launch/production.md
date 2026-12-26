# Setting up production

This guide sets up the live Cirqlu: the Supabase project, the Edge Functions, Stripe in live
mode, the store builds, the website, the web app and the console. Work through it in order. Each part
ends with a check. Once it's done, [operations.md](operations.md) covers the alerts and what
to do when one fires, [app-review.md](app-review.md) the account store reviewers use, and
[store-listing.md](store-listing.md) the store pages and privacy answers.

Vendors rename settings often. Where a setting's place in a dashboard is given below, look
for the setting's name if the place has moved.

## What you need first

| Account                                                 | What it's for                                   | Notes                                                                                                                                                |
| ------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase, Pro plan                                      | Database, sign-in, storage, Realtime, functions | Free projects have no backups and pause when idle.                                                                                                   |
| Stripe, with Connect                                    | Payments, payouts to sellers                    | Activating live mode asks for the company's details and bank account.                                                                                |
| Apple Developer Program, as an organization             | The App Store                                   | Needs a D-U-N-S number. The store then shows the company, not a person, as the seller.                                                               |
| Google Play Console, as an organization                 | Google Play                                     | Google makes new personal accounts run a closed test (at least 12 testers for 14 days at the time of writing) before release. Organizations skip it. |
| Expo                                                    | EAS Build and Submit, push notifications        |                                                                                                                                                      |
| A domain                                                | The website, the console, email                 | The examples below use `cirqlu.app`.                                                                                                                 |
| Postmark or Resend                                      | Sign-in emails                                  | Supabase's built-in email is only for testing: it sends a few emails an hour.                                                                        |
| A static host (Cloudflare Pages, Netlify or similar)    | The website, the web app and the console        | It must let you set response headers.                                                                                                                |
| Sentry, PostHog, AdMob, AdSense                         | Crash reports, analytics, ads                   | Each is optional: the app works without its key. AdSense is the web app's ad network, AdMob the phone apps'.                                         |
| A team chat with incoming webhooks, a heartbeat service | Alerts                                          | See [operations.md](operations.md).                                                                                                                  |

The Apple and Google organization accounts can take a few weeks to verify. Start them first.

Use a second, **staging** Supabase project for development and preview builds, set up the
same way with Stripe's test keys. A build's Stripe publishable key and the functions' secret
key must come from the same mode (test or live), so a preview build can't use production
with a test key.

## 1. The Supabase project

### Create it and apply the migrations

Create the project in the region nearest the pilot campus (`us-east-1` for a school on the
US east coast) with a long database password kept in a password manager. Then, from the repo
root:

```bash
pnpm exec supabase login
```

```bash
pnpm exec supabase link --project-ref <project-ref>
```

```bash
pnpm exec supabase db push
```

`db push` applies `supabase/migrations` in order: the tables, row-level security, SQL
functions, storage buckets, listing categories and scheduled jobs. It never loads
`supabase/seed.sql`, which holds local demo campuses and accounts.

Each later release that adds a migration runs `db push` again, before the functions and the
apps that need it.

### Sign-in settings

Students sign in with a 6-digit code emailed to their school address. In the dashboard, under
Authentication:

1. **Email provider:** on, with **Confirm email on**. This one matters: with it off, Auth
   gives a new address a session before anyone has proved they own it. (`supabase/config.jsonc`
   explains how the code flow depends on it.) Set the email OTP length to 6 and its expiry to
   600 seconds.
2. **Other providers:** phone, anonymous sign-ins and social providers off. New users may sign
   up: the hook below decides who.
3. **Hooks:** add both, as Postgres functions in the `public` schema:
   - Before User Created: `hook_before_user_created` (refuses addresses that belong to no
     open campus and aren't on the allowlist);
   - Customize Access Token (JWT) Claims: `custom_access_token_hook` (adds the campus, role
     and account status to every token, and refuses password sessions except for review
     accounts).
4. **Email templates:** set "Confirm signup" and "Magic Link" to the subject
   `Your Cirqlu code` and the body in `supabase/templates/otp.html`. A new student's first
   code arrives as the confirmation email, so both need the code.
5. **URL configuration:** Site URL `https://cirqlu.app`. No redirect URLs are needed: no
   email carries a link.
6. **Passwords:** only review accounts have one. Set the minimum length to 12, which the
   review account script also requires.
7. **Rate limits:** raise "emails sent per hour" to cover a busy launch hour (a few hundred).
   The sign-in and code-check limits count per IP address, and a campus network or a phone
   carrier can put many students behind one address: raise them before a launch event, then
   watch the auth logs for refused (429) requests.

### Sign-in email

University mail filters are strict, so codes go out through Postmark or Resend on Cirqlu's
domain:

1. In the provider, verify a sending domain (`cirqlu.app`, or a subdomain such as
   `mail.cirqlu.app`) and add the DNS records it gives you: SPF, DKIM and a return-path
   record. Add a DMARC record too, starting at `p=none` and moving to `p=quarantine` once
   reports look clean.
2. Use the provider's transactional stream, not a marketing one.
3. In Supabase, under Authentication > Emails > SMTP settings, turn on custom SMTP: sender
   `Cirqlu <signin@cirqlu.app>`, the provider's host, port 587, and its SMTP credentials. Set
   the minimum interval between emails to one address to 60 seconds, which matches the app's
   "Send a new code" timer.
4. Sign in with real student addresses at the pilot school, on the school's own mail. If the
   code lands in junk or quarantine, ask the school's IT to allow the sending domain.

### Keys

Under Project settings > API keys:

- The **publishable key** (`sb_publishable_…`) goes in the app, the console and nowhere
  secret. Row-level security protects the data, not the key.
- A **secret key** (`sb_secret_…`) bypasses row-level security. Only the review account
  script needs one (see [app-review.md](app-review.md)). Never put it in the app, the console,
  the website or a repository.

The Edge Functions get `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`
from Supabase itself. If you later turn off the legacy JWT-based keys, first check that the
functions still receive working ones.

### Database, API and Realtime settings

- **SSL:** enforce SSL on incoming database connections.
- **Data API:** expose only the `public` schema (and `graphql_public`). Never expose
  `private`, which holds the health checks and internal helpers.
- **Realtime:** the app only uses private channels (`conversation:<id>`, `user:<id>`), whose
  access policies are in the migrations. If the Realtime settings let you allow only private
  channels, do.
- **Backups:** Pro keeps 7 days of daily backups. The privacy policy says backups are
  overwritten within 30 days, so if you add point-in-time recovery, keep its retention under
  30 days.

### The pilot campus and staff

Production starts with no campuses. Add staff first, then the campus.

1. **Staff.** A staff member is a `signup_allowlist` row with the role `admin` or `moderator`
   and no campus, added before they first sign in. In the SQL editor:

   ```sql
   insert into public.signup_allowlist (email, role, campus_id, note)
   values ('you@cirqlu.app', 'admin', null, 'Founder');
   ```

   They sign in to the console with a code sent to that address.

2. **The campus.** In the console, under Campuses and fees, add the campus with its email
   domains and time zone, and leave **Open to sign-ups** off until launch day
   ([pilot-plan.md](pilot-plan.md) explains why). Decide the domains carefully: `harvard.edu`
   admits every Harvard address, staff included, while `college.harvard.edu` admits only
   undergraduates. A campus without its own fee schedule uses the default fees (5% + $0.99,
   8% for promoted sales, 48-hour protection window); change them on the same page.

3. **Meetup spots.** The console doesn't edit these yet. Choose 3 to 5 public, staffed,
   well-lit places, then:

   ```sql
   insert into public.meetup_spots (campus_id, name, description, sort_order)
   select id, s.name, s.description, s.sort_order
     from public.campuses,
          (values ('Student center lobby', 'Staffed front desk, open late.', 1),
                  ('Main library entrance', 'Well lit, with security cameras.', 2))
            as s (name, description, sort_order)
    where slug = '<campus slug>';
   ```

**Check:** sign in to the console as the admin. Sign in to a development build pointed at
production with a campus address once the campus is open (or allowlisted, see the pilot
plan), and see the code arrive within a minute.

## 2. Edge Functions and background work

### Deploy the functions

```bash
pnpm exec supabase functions deploy
```

This deploys all six (`payments`, `stripe-webhook`, `jobs`, `notify`, `admin`, `account`)
with the settings in `supabase/config.jsonc`. Each one checks its callers itself (a student's
token, Stripe's signature or a shared secret), which is why JWT verification is off for them
there.

### Their secrets

Write the secrets to a file outside the repo, such as `~/cirqlu-production.env`:

```
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...           # from the first webhook endpoint (section 3)
STRIPE_CONNECT_WEBHOOK_SECRET=whsec_...   # from the second
JOBS_SECRET=<random>
NOTIFY_SECRET=<random>
EXPO_ACCESS_TOKEN=<token>                 # only if Expo's enhanced push security is on
APP_URL=cirqlu://
WEB_APP_URL=https://app.cirqlu.app/
```

Make each random secret with `openssl rand -hex 32`. `APP_URL` is where Stripe's payout setup
sends sellers back: `cirqlu://` for the store app (the default), `cirqlu-preview://` on the
staging project, whose testers use preview builds. `WEB_APP_URL` is the web app's address
(section 5): sellers who start payout setup in a browser go back there. Without it they're
sent to `APP_URL` too. `PAYMENTS_PUBLIC_URL` is only needed if
the payments function is served somewhere other than
`https://<project-ref>.supabase.co/functions/v1/payments`. Then:

```bash
pnpm exec supabase secrets set --env-file ~/cirqlu-production.env
```

Delete the file afterwards, or keep it only in a password manager. Turning on Expo's enhanced
push security (in the Expo project's settings) means only holders of the access token can
send Cirqlu's notifications.

### Tell the database where the functions are

The database calls `jobs` every 5 minutes and `notify` for each new notification, through
URLs and secrets kept in Vault. In the SQL editor:

```sql
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/jobs', 'jobs_function_url');
select vault.create_secret('<JOBS_SECRET>', 'jobs_function_secret');
select vault.create_secret('https://<project-ref>.supabase.co/functions/v1/notify', 'notify_function_url');
select vault.create_secret('<NOTIFY_SECRET>', 'notify_function_secret');
```

Without the first two, orders still move past their deadlines, but refunds and payments to
sellers wait in the database. Without the last two, no push notifications go out. Then set
up the alert webhook and heartbeat ([operations.md](operations.md#setting-up-the-alerts)).

**Check:**

```sql
select * from private.health_checks();
```

With everything set, it returns no rows. While a Vault secret is missing, it returns a
`setup_incomplete` row naming it. Then call the jobs function as the database would:

```bash
curl -X POST -H "Authorization: Bearer <JOBS_SECRET>" https://<project-ref>.supabase.co/functions/v1/jobs
```

It answers with a JSON summary of the work it did, which is none yet.

## 3. Stripe live mode

### The account

1. Activate the account with the company's details and bank account. Cirqlu's share of each
   sale (the buyer protection fee and promotion fees, less card fees) stays in this balance.
2. Under Settings > Business > Public details, set the name students see, the support email
   and website, and a **statement descriptor** such as `CIRQLU`. A buyer who recognizes the
   charge on their card statement is far less likely to dispute it.
3. Leave card payments on, with Apple Pay and Google Pay. The app takes nothing else.

### Connect

1. Set up Connect as a marketplace, with **Express** accounts in the United States. The
   payments function creates them with transfers requested and manual payouts, so sellers
   cash out from the app.
2. Under Connect settings > Branding, add Cirqlu's icon (`apps/mobile/assets/images/icon.png`),
   the brand color `#5B32F0` and the business name. Sellers see these in Stripe's onboarding
   form and their Express dashboard.
3. With Express accounts and separate charges and transfers, Cirqlu is responsible for
   refunds and chargebacks after the money has gone to a seller. The handoff code and the
   protection window are what keep that rare; [operations.md](operations.md#card-disputes-chargebacks)
   covers answering a dispute.
4. Taxes: Stripe can file and deliver 1099-K forms for connected accounts. Decide with an
   accountant whether Cirqlu files them through Stripe, and whether the launch states make
   Cirqlu a marketplace facilitator for sales tax ([docs/policies/README.md](../policies/README.md)
   lists this with the other legal questions).

### Webhooks

Add two endpoints, both to `https://<project-ref>.supabase.co/functions/v1/stripe-webhook`:

| Endpoint                     | Events                                               | Its signing secret becomes      |
| ---------------------------- | ---------------------------------------------------- | ------------------------------- |
| Events on your account       | `payment_intent.succeeded`, `charge.dispute.created` | `STRIPE_WEBHOOK_SECRET`         |
| Events on connected accounts | `account.updated`, `payout.paid`, `payout.failed`    | `STRIPE_CONNECT_WEBHOOK_SECRET` |

Set both secrets as in section 2. The webhook is the only thing that marks an order paid, so
check both endpoints show successful deliveries after the live test below.

### Radar

Keep Radar's default rules, which block the highest-risk payments and ask for 3D Secure when
the card's bank requires it. Look at Radar's review queue weekly during the pilot.

### Apple Pay and Google Pay

- **Apple Pay:** in the Apple Developer portal, create the merchant ID
  `merchant.com.cirqlu.app`. In Stripe's Apple Pay settings, create a certificate signing
  request for iOS, upload it to the merchant ID in Apple's portal, and upload the certificate
  Apple gives you back to Stripe. The production build's entitlement names the merchant ID
  (`apps/mobile/app.config.ts`); check that the app ID `com.cirqlu.app` lists it after the
  first EAS build.
- **Google Pay:** release builds with a live key use Google Pay's production environment.
  Google requires apps to request production access: in the Google Pay & Wallet Console,
  complete the business profile, choose the gateway integration, and submit screenshots of
  the checkout. Ask for it well before launch.
- **In the web app:** the card form offers Apple Pay and Google Pay only on domains
  registered with Stripe. Under Settings > Payment methods > Payment method domains, add
  `app.cirqlu.app` (and, in test mode, the staging web app's domain). If Stripe asks for
  Apple's domain verification file, put it in `apps/mobile/public/.well-known/`, which the
  build copies to the site.

### A live test

Before launch, two staff members on the pilot campus run one real sale with a real card for
a dollar or two: pay, hand off with the code, tap "All good", set up payouts, cash out. Then
run a second sale and cancel it after paying. Check the ledger in the console against
Stripe's dashboard, and both webhook endpoints' deliveries. Make one of the sales in the web
app, with payout setup started there.

## 4. The app: builds and store submission

The app has three variants, chosen by `APP_VARIANT` in each EAS build profile
(`apps/mobile/eas.json`):

| Profile       | App name       | App ID                   | Link scheme         | Use                                    |
| ------------- | -------------- | ------------------------ | ------------------- | -------------------------------------- |
| `development` | Cirqlu Dev     | `com.cirqlu.app.dev`     | `cirqlu-dev://`     | Development builds with the dev client |
| `preview`     | Cirqlu Preview | `com.cirqlu.app.preview` | `cirqlu-preview://` | Testers, against the staging project   |
| `production`  | Cirqlu         | `com.cirqlu.app`         | `cirqlu://`         | The stores                             |

All three install side by side.

### Link the project

```bash
cd apps/mobile && npx eas-cli@latest init
```

It creates the Expo project and prints its ID. It can't edit `app.config.ts`, so set the ID
as `EAS_PROJECT_ID`, and `EAS_OWNER` if an Expo organization owns the project, both in your
shell (for `eas` commands) and as EAS environment variables (for the builds):

```bash
export EAS_PROJECT_ID=<project id> EAS_OWNER=<expo account or organization>
```

### Environment variables

Set these on expo.dev, under the project's environment variables, for the environments shown.
Variables starting with `EXPO_PUBLIC_` are compiled into the app, where anyone can read them,
so they hold no secrets; give them plain text visibility.

| Variable                                         | Environments                                  | Value                                                                                                                                                                                      |
| ------------------------------------------------ | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `EAS_PROJECT_ID`, `EAS_OWNER`                    | all                                           | As above. Push notifications need the project ID.                                                                                                                                          |
| `EXPO_PUBLIC_SUPABASE_URL`                       | all                                           | `https://<project-ref>.supabase.co`: production for `production`, staging for the others                                                                                                   |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`           | all                                           | The same project's publishable key                                                                                                                                                         |
| `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY`             | all                                           | `pk_live_…` for `production`, `pk_test_…` for the others                                                                                                                                   |
| `EXPO_PUBLIC_SUPPORT_EMAIL`                      | all                                           | The support inbox, the same as the website's `SITE_SUPPORT_EMAIL`                                                                                                                          |
| `EXPO_PUBLIC_WEBSITE_URL`                        | all                                           | `https://cirqlu.app`                                                                                                                                                                       |
| `EXPO_PUBLIC_ADMOB_FEED_UNIT_IOS`, `…_ANDROID`   | production                                    | The native ad units (AdMob > Apps > Ad units)                                                                                                                                              |
| `EXPO_PUBLIC_ADMOB_BANNER_UNIT_IOS`, `…_ANDROID` | production                                    | The adaptive banner units                                                                                                                                                                  |
| `ADMOB_IOS_APP_ID`, `ADMOB_ANDROID_APP_ID`       | production                                    | The AdMob app IDs (`ca-app-pub-…~…`). Plain text or sensitive, not secret: EAS CLI reads the app config, which needs them, before the build starts. A production build stops without them. |
| `EXPO_PUBLIC_SENTRY_DSN`                         | production, preview                           | The Sentry project's DSN                                                                                                                                                                   |
| `SENTRY_ORG`, `SENTRY_PROJECT`                   | production, preview                           | For uploading source maps                                                                                                                                                                  |
| `SENTRY_AUTH_TOKEN`                              | production, preview                           | Secret visibility. Or set `SENTRY_DISABLE_AUTO_UPLOAD=true`; without one or the other, release builds stop at the upload.                                                                  |
| `EXPO_PUBLIC_POSTHOG_KEY`                        | production; another project's key for preview | Keep test data out of the real numbers                                                                                                                                                     |
| `EXPO_PUBLIC_POSTHOG_HOST`                       | as the key                                    | Only for an EU project: `https://eu.i.posthog.com`                                                                                                                                         |
| `EXPO_PUBLIC_APP_ENV`                            | preview                                       | `preview`, so error reports say which build they came from. Release builds default to `production`.                                                                                        |

Development and preview builds always use Google's test ads and sample AdMob app IDs, so the
team never taps real ads.

### Build and submit

EAS keeps the build numbers (`appVersionSource: remote`, `autoIncrement`), and the version
people see is `version` in `app.config.ts`. Builds need a clean, committed tree. From
`apps/mobile`:

```bash
npx eas-cli@latest build --profile production --platform all --auto-submit
```

- **iOS:** EAS Submit uploads to App Store Connect, creating the app record the first time
  if it doesn't exist. Afterwards, add its Apple ID as `ascAppId` under `submit.production.ios`
  in `eas.json` so later submissions don't need to look it up.
- **Android:** Google only accepts an app's first upload through Play Console. Create the
  app there, download the `.aab` from the build's page on expo.dev, and upload it to the
  internal testing track by hand. Then create a Google Cloud service account with access to
  the app in Play Console, and give its key to EAS (`eas credentials`) so later builds submit
  themselves. Submissions arrive as drafts on the internal track (`eas.json`), and you
  promote them in Play Console.

Store pages, review accounts and privacy answers come next: [store-listing.md](store-listing.md)
and [app-review.md](app-review.md).

### Testers

`eas build --profile preview` makes an internal build against staging: an APK for Android,
and an ad hoc build for iPhones registered with `eas device:create`. For wider testing, use
TestFlight and Play's internal track with production builds.

## 5. The website, the web app and the console

### The website

The website (`apps/site`) holds the policies, the support page, the account deletion page
and `app-ads.txt`. The stores link to it, and AdMob reads `app-ads.txt` from it.

1. Set the `SITE_*` values from `apps/site/.env.example` in the host's build settings: the
   company's legal name and address, the governing state, the support email, the policies'
   effective date, the site's URL and the AdMob publisher ID.
2. Build with `pnpm --filter @cirqlu/site build:release`, which refuses to finish while a
   value is missing, and publish `apps/site/out` at the domain's root (`https://cirqlu.app`).
3. Only publish the policies once a lawyer has reviewed them
   ([docs/policies/README.md](../policies/README.md)). A build without the company's details
   marks each policy page as a draft.

**Check:** `https://cirqlu.app/app-ads.txt` shows the AdMob line, and `/privacy/`,
`/terms/`, `/delete-account/` and `/support/` load.

### The web app

The web app is the marketplace in a browser (`apps/mobile`, exported as a single-page app) on
its own subdomain, such as `app.cirqlu.app`. Students sign in with the same campus email code.

1. In the host's build settings (or wherever you build it), set the same values as the store
   app's production environment in section 4: `EXPO_PUBLIC_SUPABASE_URL`,
   `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY` (`pk_live_…`),
   `EXPO_PUBLIC_SUPPORT_EMAIL`, `EXPO_PUBLIC_WEBSITE_URL`, and Sentry's DSN and PostHog's key
   if you use them. Add `EXPO_PUBLIC_APP_ENV=production` and the AdSense settings from
   section 6.
2. Build it, from the repo root after `pnpm install`:

   ```bash
   pnpm --filter @cirqlu/mobile build:web
   ```

   The build reads only those environment variables, never a `.env` file, and stops if one is
   missing, a test key or a local address. It writes the site to `apps/mobile/dist`.

3. Publish `apps/mobile/dist` at `https://app.cirqlu.app`. Every address in the app must
   serve `index.html`: Cloudflare Pages does that by itself when the build has no `404.html`
   (it doesn't); on Netlify, add a `_redirects` file to `apps/mobile/public` with the line
   `/* /index.html 200`; elsewhere, turn on the host's single-page app fallback.
4. Set `WEB_APP_URL` in the functions' secrets (section 2) and register the domain with
   Stripe (section 3).
5. For readable error reports, upload each build's source maps to Sentry from `apps/mobile`,
   with `SENTRY_ORG`, `SENTRY_PROJECT` and `SENTRY_AUTH_TOKEN` set:

   ```bash
   npx sentry-expo-upload-sourcemaps dist
   ```

**Check:** sign in at `https://app.cirqlu.app`, open a listing from a shared link, reload the
page, and check the browser console shows no blocked requests.

### The console

1. Build it with production's `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   and `NEXT_PUBLIC_FUNCTIONS_URL` (`https://<project-ref>.supabase.co/functions/v1`):

   ```bash
   pnpm --filter @cirqlu/admin build
   ```

2. Publish `apps/admin/out` on its own subdomain, such as `console.cirqlu.app`. Every action
   checks the staff member's role in the database, so the console needs no server of its own.
   An access layer in front of it (Cloudflare Access or the host's password protection) is a
   good extra lock.

### Security headers

Static sites can't set their own headers, so the host sends them. On Cloudflare Pages or
Netlify, a `_headers` file in the published folder does it. For the console:

```
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://<project-ref>.supabase.co; connect-src 'self' https://<project-ref>.supabase.co; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
```

The website's is the same without the Supabase address. Exported pages carry inline scripts,
hence `'unsafe-inline'`; replacing it with the scripts' hashes is stricter. Check the browser
console for blocked requests after deploying.

The web app's build brings its own `_headers` (`apps/mobile/public/_headers`): HTTPS only, no
framing by other sites, no plugins, and no camera, microphone or location. Its policy doesn't
limit where scripts and connections go, because AdSense loads scripts from many Google hosts
that change over time and only supports policies with a fresh nonce on every response, which
a static host can't add. If the web app runs without ads, a stricter policy works: scripts
from `'self'`, `https://js.stripe.com` and `https://*.js.stripe.com`; frames from those and
`https://hooks.stripe.com`; connections to the Supabase project (`https://` and `wss://`),
the functions, `https://api.stripe.com`, Sentry and PostHog; styles `'self' 'unsafe-inline'`
(React Native Web adds styles at run time); images from `'self'`, `data:`, `blob:` and the
Supabase project.

## 6. Crash reports, analytics and ads

- **Alerts:** set up the webhook, heartbeat, Stripe emails, Sentry rules and uptime checks in
  [operations.md](operations.md#setting-up-the-alerts).
- **Sentry:** in the project's Security & Privacy settings, turn on "Prevent Storing of IP
  Addresses" and keep the default data scrubbing. Check the plan keeps events for no more
  than 90 days, which the privacy policy promises.
- **PostHog:** turn on "Discard client IP data". The privacy policy says analytics are kept
  12 months: check what your plan keeps, and if it keeps events longer with no shorter
  setting, change the policy or ask PostHog to delete older data.
- **AdMob:** add the payment details, link each AdMob app to its store listing once the apps
  are live, and publish the GDPR and US state privacy messages under Privacy & messaging (the
  app shows Google's form where one applies). Under Blocking controls, consider blocking
  categories that don't belong next to students' listings, such as dating and gambling.
- **AdSense** (the web app's ads):
  1. Sign up with the company's Google account, add the site `cirqlu.app` and wait for
     Google's review. Ads on `app.cirqlu.app` count as the same site. Google's crawler can't
     sign in, so it reviews the website and can't read the pages behind the sign-in; ads there
     are matched less closely to the page and may fill less often.
  2. Set `SITE_ADSENSE_PUBLISHER_ID` (`pub-…`) in the website's build, which then serves
     `https://cirqlu.app/ads.txt`.
  3. Under Ads > By ad unit, create two display ad units, one for the feed and one for listing
     pages. Set `EXPO_PUBLIC_ADSENSE_CLIENT` (`ca-pub-…`), `EXPO_PUBLIC_ADSENSE_FEED_SLOT`
     and `EXPO_PUBLIC_ADSENSE_LISTING_SLOT` in the web app's build.
  4. Turn Auto ads off for the site. The web app places its own two units, and Auto ads would
     add ads anywhere, chat and checkout included.
  5. Under Privacy & messaging, publish a European regulations message and a US state
     regulations message for the site. Google shows them in the web app where they apply, and
     Me > Ad privacy shows the European one again.
  6. Under Blocking controls, block the same categories as in AdMob. AdSense has no content
     rating setting, so this is how the web app keeps ads suitable.

What the policies promise, and what keeps each promise:

| What                           | Kept for               | Kept to by                                                                              |
| ------------------------------ | ---------------------- | --------------------------------------------------------------------------------------- |
| Notifications, sign-in records | 90 days                | The `prune-old-records` job ([operations.md](operations.md#what-gets-deleted-and-when)) |
| Crash reports                  | 90 days                | Sentry's retention                                                                      |
| Usage analytics                | 12 months              | PostHog's retention                                                                     |
| Backups                        | Under 30 days          | Supabase's backup retention                                                             |
| Orders, payments, payouts      | 7 years                | Nothing deletes them                                                                    |
| Waitlist entries               | Until the school opens | The team, at launch ([pilot-plan.md](pilot-plan.md))                                    |

## 7. Before launch

- [ ] Migrations pushed; the hooks, "Confirm email", templates, SMTP and rate limits set.
- [ ] A code reaches a real student inbox at the pilot school within a minute.
- [ ] Functions deployed with their secrets; the Vault secrets for the functions and the
      alert webhook set; `private.health_checks()` returns nothing.
- [ ] Alert webhook and heartbeat set up and tested ([operations.md](operations.md)).
- [ ] Stripe live: public details, statement descriptor, Connect branding, both webhooks,
      Apple Pay certificate, Google Pay production access.
- [ ] The live test sale and the cancelled sale reconciled against Stripe.
- [ ] Policies reviewed by a lawyer and published on the website; `app-ads.txt` live.
- [ ] Console published with its headers; staff allowlisted and signed in.
- [ ] Web app published with its headers; a shared link and a reload work; `WEB_APP_URL` set;
      its domain registered with Stripe.
- [ ] Production builds submitted; review account set up ([app-review.md](app-review.md));
      store pages and privacy answers filled in ([store-listing.md](store-listing.md)).
- [ ] Sentry, PostHog, AdMob and AdSense settings checked against the table above; AdSense
      approved, `ads.txt` live, Auto ads off.
- [ ] The support inbox has an owner, and someone on staff can decide disputes every day.
- [ ] The pilot campus, its meetup spots and founding sellers ready ([pilot-plan.md](pilot-plan.md)).
