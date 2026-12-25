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
| 2     | Chat, offers, service time requests, push notifications                | Not started |
| 3     | Payments and Buyer Protection (Stripe Connect), handoff codes, payouts | Not started |
| 4     | Reports, blocking, moderation, admin console                           | Not started |
| 5     | Promoted listings, AdMob, analytics                                    | Not started |
| 6     | Store builds, policies, production setup                               | Not started |

## Repository layout

```
apps/mobile/                 Expo app (iOS, Android; web is used for automated tests)
  src/app/                   Screens (Expo Router): (auth)/, onboarding, (tabs)/, listing/[id],
                             user/[id], shop/[slug], account/ (your listings, saved, editors)
  src/components/ui/         Base components: Text, Button, TextField, Chip, Screen, ...
  src/components/listings/   Listing card and grid, listing form, photo picker, filter sheet
  src/features/              Data hooks per feature (auth, profile, listings, shops, media)
  src/lib/                   Supabase client, encrypted session storage, error messages
  src/theme/                 Colors, spacing, type scale
  e2e/                       Playwright tests that drive the web build against local Supabase
packages/shared/             Zod schemas, money and time helpers, generated database types
packages/integration-tests/  Tests against a running local Supabase (auth hooks, OTP, JWT, storage)
supabase/
  migrations/                Schema, row-level security, SQL functions
  tests/database/            pgTAP tests
  seed.sql                   Pilot and demo campuses, demo users
  config.jsonc               Local Supabase settings (auth hooks, email templates)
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
Expo Go is enough until Phase 3. Payments, ads and push notifications need a development
build, which Phase 3 sets up.

### Signing in locally

Sign in with any address on a seeded campus domain, such as `you@demo.edu` or
`you@college.harvard.edu`. Nothing is emailed: the code appears in Mailpit at
<http://127.0.0.1:54324>. Other domains are refused and offered the waitlist.

Seeded accounts: `alex@demo.edu`, `sam@demo.edu` (Demo University) and
`jordan@college.harvard.edu` (Harvard). Demo University has five listings, including Sam's
shop (`/shop/sams-cuts`); Harvard has two. Seeded listings have no photos, so the app shows
a category tile in their place.

## Scripts

| Command                                                    | What it does                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------- |
| `pnpm dev`                                                 | Start the Expo dev server                                            |
| `pnpm lint`                                                | ESLint (Expo config)                                                 |
| `pnpm typecheck`                                           | TypeScript, every package                                            |
| `pnpm test`                                                | Unit tests: Vitest (`packages/shared`), Jest + RNTL (`apps/mobile`)  |
| `pnpm format`                                              | Prettier                                                             |
| `pnpm db:start`                                            | Start local Supabase (Postgres, Auth, Storage, Realtime, Mailpit)    |
| `pnpm db:reset`                                            | Rebuild the local database from migrations and `seed.sql`            |
| `pnpm db:test`                                             | pgTAP tests in `supabase/tests`                                      |
| `pnpm db:lint`                                             | Check SQL functions with plpgsql_check                               |
| `pnpm db:types`                                            | Regenerate `packages/shared/src/database.types.ts` after a migration |
| `pnpm db:stop`                                             | Stop local Supabase                                                  |
| `pnpm --filter @cirqlu/integration-tests test:integration` | Auth and photo-storage tests against local Supabase                  |
| `pnpm --filter @cirqlu/mobile e2e`                         | Playwright tests on the web build (needs `pnpm db:start` and `.env`) |

CI (`.github/workflows/ci.yml`) runs the checks and tests above on every push. The end-to-end tests start
the Expo dev server themselves, or reuse one already running on port 8081.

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

To add a campus:

```sql
insert into public.campuses (name, slug, email_domains, timezone)
values ('Example University', 'example', '{example.edu}', 'America/New_York');
```

Add a row to `public.fee_schedules` for it as well (buyer fee, promotion fee, protection window).

## How listings are protected

- A trigger on `listings` sets `campus_id` and `seller_id` from the signed-in user, whatever the
  app sends, and checks that the category matches the kind (item or service) and that
  item-only and service-only fields are used correctly.
- The same trigger allows only these status changes: draft → active or archived, active →
  archived or sold, and archived → active. A sold listing can't be edited. Orders (Phase 3)
  will be the only way to set `reserved`.
- Row-level security shows other students only active, reserved and sold listings on their own
  campus. Sellers see all of their own listings; favorites are visible only to their owner.
- `search_listings` runs under the caller's row-level security. It combines full-text search
  with trigram matching on titles, so a typo such as "calclus" still finds calculus tutoring.
- Photos go in public buckets under a folder named after the uploader's user id; storage
  policies refuse writes anywhere else. The app resizes listing photos before upload: 1600 px
  for the full image and a 400 px thumbnail for cards.
