# Cirqlu: campus marketplace build plan

## Context

College students buy and sell with each other through group chats, Facebook Marketplace and Venmo. None of these checks that the other person is a student, there is no payment protection, and scams are common. Cirqlu is a marketplace open only to verified students at one college. It has profiles and shops, item and service listings (furniture, textbooks, haircuts, tutoring) and chat with offers. Payments are held until the buyer has the item or the service is done. Revenue comes from a buyer protection fee on every purchase, from promoted listings and from Google AdMob ads.

The repo (`mkhan-harvard/Cirqlu`) started empty, so this is a greenfield build. Progress is tracked in the README's status table. Decisions made with you:

- iOS + Android app built with **Expo (React Native + TypeScript)**, plus a small **Next.js admin console**.
- **Supabase** backend: Postgres, Auth, Storage, Realtime, Edge Functions.
- Ads: **promoted listings** (the seller pays only if the item sells) and **Google AdMob**. No local-business ad portal in v1.
- Services are booked by **request-a-time**: the buyer proposes up to 3 times and the provider accepts one. No availability calendar in v1.
- Added after Phase 6: a **web app**, the same Expo app in a browser with a desktop layout, and **Google AdSense** for its ads (Phase 7).

Each phase ends with a commit and push. Pilot campus: Harvard (`harvard.edu` and its subdomains), going by the repo name. Changing it means editing one seed row.

## v1 scope

| Area             | What ships                                                                                                                                                                                                                                                                               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts         | One-time email code sent to a campus address. Sign-up is allowed only for domains in `campuses.email_domains` (domain or subdomain match). The campus is assigned from the domain. Students from unsupported schools can join a waitlist. Onboarding asks for name, photo and grad year. |
| Profiles & shops | Profile: avatar, bio, verified-student badge, rating, sales count, listings. Optional shop (one per user): name, logo, banner, about, featured listings. Meant for repeat sellers and service providers.                                                                                 |
| Listings         | Items: price, condition, quantity, negotiable flag. Services: price per session or hour, duration, location. Up to 10 photos. Statuses: draft, active, reserved, sold, archived.                                                                                                         |
| Discovery        | Campus feed, categories, full-text search with filters (price, item/service, category, condition), favorites.                                                                                                                                                                            |
| Chat             | One thread per listing per buyer. Text and photos, realtime delivery, read state, push notifications. A safety banner appears when someone mentions Venmo, Zelle, CashApp or a phone number.                                                                                             |
| Offers           | Make, accept, decline or counter inside the chat. Offers expire after 48 h. Service requests carry up to 3 proposed times.                                                                                                                                                               |
| Payments         | "Buy now" or an accepted offer opens Stripe PaymentSheet (cards, Apple Pay, Google Pay). The money is held and released after the handoff code and the protection window.                                                                                                                |
| Payouts          | Stripe Connect Express. Sellers can list before setting up payouts. They see an earnings balance and a Cash out button.                                                                                                                                                                  |
| Reviews          | Buyer and seller rate each other after a completed order.                                                                                                                                                                                                                                |
| Trust & safety   | Report and block, prohibited-item screening, rate limits, in-app account deletion, admin console.                                                                                                                                                                                        |
| Revenue          | Buyer protection fee, promoted listings, AdMob.                                                                                                                                                                                                                                          |

Not in v1: shipping, availability calendar, local-business ads, instant payouts, currencies other than USD. A web version was also left out at first; Phase 7 added it.

## How a protected sale works

```
Buy now / offer accepted
 └► awaiting_payment   listing reserved; 30 min for buy-now, 12 h after an accepted offer
     ├─ deadline passes or buyer cancels ─► cancelled (listing re-opens)
     └─ payment_intent.succeeded (webhook) ─► paid   money held in Cirqlu's Stripe balance
         ├─ either side cancels before handoff ─► refunded (full; Cirqlu absorbs the card fee)
         ├─ no handoff by deadline (items: 7 days; services: 24 h after booked time) ─► refunded
         └─ seller enters the buyer's 6-digit handoff code at the meetup ─► handed_off
             ├─ buyer taps "All good", or 48 h pass ─► released (Stripe Transfer to seller)
             └─ buyer opens a dispute within 48 h ─► disputed ─► admin refunds (full/partial) or releases
```

- The buyer reveals the code (also shown as a QR code) only after inspecting the item or receiving the service. The code is stored in a table only the buyer can read. Five wrong attempts lock the order and alert an admin.
- The handoff timestamp and the order timeline are the evidence if a buyer later files a card chargeback.
- Every state change is a Postgres function that locks the row and validates it. Stripe calls happen in Edge Functions with idempotency keys of the form `{action}-{order_id}`. Webhooks are the source of truth for payment status, and a `stripe_events` table drops duplicate events.

## Money: fees, payouts, unit economics

- **Buyer protection fee:** 5% + $0.99 by default. It's stored per campus in `fee_schedules` and copied onto each order when the order is created. The seller receives 100% of the item price, minus the promotion fee if the listing was boosted.
- **Stripe "separate charges and transfers":** one PaymentIntent on Cirqlu's account covers item plus fee. On release, a Transfer with `source_transaction` set to that charge moves the item price to the seller's Express account. Cirqlu pays the card fees out of the buyer fee.
- **Payouts set up after listing:** sellers can publish before Stripe onboarding. Released money waits in the ledger until onboarding is done, and the `account.updated` webhook then triggers the transfer. Sellers are prompted to set up payouts on their first offer or sale.
- **Manual payouts:** connected accounts are set to manual payouts. Sellers see an earnings balance and tap Cash out. Fewer payouts means lower Stripe Connect costs, which run about $2 per seller in each month they get a payout, plus 0.25% + 25¢ per payout.
- **Example, $25 sale:** the buyer pays $27.24 and the seller gets $25.00. The card fee is about $1.09, so Cirqlu nets about $1.15 before Connect fees. A seller who cashes out after a single small sale costs more than they bring in. Watch this during the pilot and adjust the fee floor or set a cash-out minimum if needed.
- **Ledger:** `ledger_entries` records every charge, fee, transfer, refund and reversal, so the books can be reconciled against Stripe.

## Architecture

```
apps/mobile (Expo) ──supabase-js──► Supabase: Postgres (RLS + SQL functions) · Auth · Storage · Realtime
      │                                           ▲ pg_cron + pg_net (scheduled jobs)
      └──HTTPS──► Edge Functions: payments · stripe-webhook · jobs · notify · admin ──► Stripe, Expo Push
apps/admin (Next.js) ──► admin Edge Function + RLS-checked reads
```

Where the logic lives:

- **Direct writes under RLS** for plain create/read/update/delete: listings, shops, profiles, favorites, messages.
- **SQL functions called over RPC** for rules that touch several rows: offers, order transitions, handoff code, reviews, reports and blocks, promotions. A `quote_checkout` function is the single source of truth for amounts, so the app never computes a price.
- **Edge Functions** (Deno + Hono + `npm:stripe`) only where Stripe, push or another outside service is called. Handlers are written to run on any runtime, so Vitest can test them on Node.
- **Campus isolation:** a Custom Access Token hook puts `campus_id` and `app_role` into the JWT. Every marketplace table has a `campus_id` column, and RLS shows rows only to users on the same campus. Blocked users are filtered out.
- **Sign-up gate:** a Before User Created hook rejects any domain that isn't a campus domain, except a short list of staff and App Review accounts. The app calls `check_email_domain` first, so students from unsupported schools see the waitlist instead of an error.
- **Realtime:** database triggers broadcast to private channels (`conversation:<id>`, `user:<id>`), authorized by RLS on `realtime.messages`.
- **Media:** listing, shop and avatar images go in a public bucket under unguessable UUID paths. The phone resizes them before upload (1600 px full size, 400 px thumbnail). Chat photos and dispute evidence go in private buckets served through signed URLs.
- **Email:** sign-in codes go out through a custom SMTP provider (Resend or Postmark) on a Cirqlu domain with SPF and DKIM set up. University spam filters are strict, and Supabase's built-in email is rate-limited.

**Mobile stack:** Expo SDK (latest), Expo Router, TypeScript strict, TanStack Query, react-hook-form with zod, expo-image, expo-image-picker and expo-image-manipulator, expo-camera for QR scanning, expo-notifications, @stripe/stripe-react-native, react-native-google-mobile-ads, Sentry. The session is stored encrypted (key in SecureStore, data in AsyncStorage). Native-only modules (Stripe, AdMob, camera) sit behind `.native.tsx`/`.web.tsx` file pairs, so the app also runs on web for automated tests. Device testing uses EAS development builds, because AdMob, Apple Pay and push notifications don't work in Expo Go.

### Repo layout

```
apps/mobile/app/        (auth)/ · (tabs)/{index,search,sell,inbox,me} · listing/[id] · shop/[slug] · user/[id]
                        chat/[id] · checkout/[orderId] · order/[id] · orders · earnings · settings/
apps/mobile/src/        api/ (supabase client + query hooks per domain) · components/ · features/ · theme/
apps/admin/             Next.js App Router console, exported as a static site (Phase 4)
packages/shared/        zod schemas, enums, generated DB types (supabase gen types), money formatting
supabase/migrations/    0001_campuses_profiles_auth · 0002_listings_shops_search · 0003_chat_offers_notifications
                        0004_orders_payments · 0005_trust_safety · 0006_promotions
supabase/functions/     _shared/ · payments/ · stripe-webhook/ · jobs/ · notify/ · admin/
supabase/tests/         pgTAP: RLS + order state machine
supabase/seed.sql       pilot + demo campus, categories, meetup spots, demo users and listings
docs/                   product spec, policy drafts
.github/workflows/ci.yml
```

Tooling: pnpm workspaces + Turborepo, ESLint + Prettier, Vitest for `shared` and the functions, Jest + React Native Testing Library for the mobile app.

## Data model (Postgres)

- **Campus & people:** `campuses` (name, slug, email_domains[], timezone), `fee_schedules`, `meetup_spots` (safe public exchange spots per campus), `profiles` (campus_id, display_name, username, avatar, bio, grad_year, rating_avg/count, sales_count, role, status, stripe_account_id, payouts_enabled), `waitlist`.
- **Catalog:** `shops` (owner_id unique, name, slug, logo, banner, about), `categories` (kind item|service, parent), `listings` (campus_id, seller_id, shop_id?, kind, title, description, category_id, price_cents, price_unit, condition?, quantity, negotiable, duration_min?, status, search tsvector, bumped_at), `listing_media`, `favorites`.
- **Messaging:** `conversations` (listing_id, buyer_id, seller_id, unique per listing and buyer, last_message_at, read markers), `messages` (kind text|image|offer|system), `offers` (amount, quantity, proposed_times[], accepted_time, status, parent_offer_id, expires_at), `notifications`, `push_tokens`, `blocks`.
- **Money:** `orders` (amounts copied at creation: item, buyer_fee, promo_fee, seller_payout, total; status; deadlines; scheduled_at; meetup_spot_id; Stripe ids), `order_secrets` (handoff code, buyer-only), `order_events` (timeline and audit log), `ledger_entries`, `cashouts`, `disputes`, `reviews`, `stripe_events`.
- **Safety & ads:** `reports`, `promotions` (listing_id, rate_bps, starts_at/ends_at, status, impressions, clicks).

All money is stored as integer cents (USD). Keys are UUIDs, and every table has `created_at` and `updated_at`.

## Monetization

- **Promoted listings, paid on sale:** the seller taps Promote and the boost runs for 7 days. The seller sees "you pay 8% only if it sells while promoted." The feed and search place promoted listings at fixed positions (for example 2, 8, 14), labeled "Promoted" and rotated among active promotions. If a promotion is active when an order is created, `promo_fee_cents` comes out of the seller's transfer. Because this is a fee on a physical sale paid outside the app stores, no Apple or Google in-app purchase is needed. Sellers can see views and clicks from their promotion.
- **AdMob:** a native or banner ad card about every 10 feed items, plus a banner on the listing page. No ads in chat, checkout, orders or payouts. Consent runs through Google's consent form (UMP) and iOS's App Tracking Transparency prompt, with an explanation screen before the system prompt. Users who decline get non-personalized ads. Test ad unit IDs are used until launch, and an `app-ads.txt` file is served from the Cirqlu domain.

## Security and compliance essentials

- RLS on every table, with everything denied by default. Orders, offers and the ledger can only be written through SQL functions or the service role. The service-role key never ships in the app.
- The server computes every amount from database rows. The client never sends a price.
- Stripe: webhook signatures are verified, idempotency keys are used, Radar fraud screening is on, and 3DS runs when required.
- Rate limits on sign-in codes, messages, offers and new listings. Chat shows nudges when users suggest paying off the app. Listings are screened against a prohibited list (alcohol, drugs, weapons, prescription drugs, fake IDs, academic dishonesty such as "write my essay") and matches are flagged for review.
- Apple's rules for apps with user-generated content: report, block, content filtering, published contact info, and in-app account deletion. App Review and Google Play need a demo login, because reviewers can't receive a campus email code. Password sign-in is enabled only for allowlisted review accounts.
- Policies for a lawyer to review before launch:
  - Terms of Service: Cirqlu is the venue, not a party to the sale.
  - Buyer Protection policy.
  - Prohibited items and services.
  - Privacy policy covering Stripe, AdMob and analytics.
  - Community guidelines.
- No university names or logos as branding. State "not affiliated with …" and check the pilot campus's rules on student commerce. Confirm with counsel that holding funds through Stripe Connect fits the "agent of the payee" model, and track marketplace-facilitator sales-tax thresholds.

## Build phases

Each phase ends with its tests passing, a commit and a push.

**Phase 0: Foundations (done)**

- Set up the monorepo, CI, and lint/typecheck/test scripts.
- Run `supabase init`. Write migration 0001: campuses, profiles, fee_schedules, waitlist, the Before User Created hook, the Custom Access Token hook, and the new-user trigger that creates the profile.
- Expo app: Expo Router tabs, theme tokens and base components, Supabase client, email-code sign-in, onboarding, waitlist for unsupported schools.
- Seed the pilot campus and a demo campus.
- _Done when:_ a non-campus email is rejected, a campus email signs in and lands on the right campus, and the pgTAP tests pass.

**Phase 1: Marketplace core (done)**

- Migration 0002 (`20261225224500_listings_shops_search.sql`): categories (seeded), shops, listings, listing media, favorites, `search_listings` (full-text search plus trigram matching for typos), storage buckets and their policies.
- App: Home feed with an Items/Services toggle and category chips; Search with filters and recent searches; one Sell form for items and services with up to 10 photos; listing page with save and share, plus edit, publish, mark sold, archive, relist and delete-draft for the owner; user and shop pages; Me tab with your listings, saved listings, the profile editor (avatar upload) and the shop editor.
- Tests: pgTAP for listings, shops, favorites, search and storage policies (129 assertions across both test files); integration tests for photo storage and listing visibility; Jest for the listing card, form, filters and upload helpers; four Playwright tests in `apps/mobile/e2e/`, which CI runs against the web build.
- Changes from the original plan:
  - Search pages by offset, not by keyset. The relevance and price sorts have no unique key to resume from, so the app asks for the next offset and drops any listing it already shows. A listing posted while someone scrolls shifts rows down a page, and the de-duplication absorbs it. If a listing earlier in the results goes away mid-scroll, the next page can skip one row until the next refresh.
  - Photo upload has one implementation for phones and web, with no `.web.ts` variant. expo-image-manipulator returns the resized JPEG as base64 on both platforms, and the app uploads the decoded bytes.
  - `listings.seller_id`, `listings.campus_id`, `shops.owner_id` and `shops.campus_id` default to the signed-in user's values, so the generated insert types don't ask the app for them. The triggers still overwrite whatever the app sends.
- _Done when:_ listings with photos can be created and found through search, and RLS tests show another campus can't see them. Met: the end-to-end test posts a photo listing, finds it from a classmate's account and confirms another campus gets no result.

**Phase 2: Chat, offers, booking requests, notifications (done)**

- Migration 0003 (`20261226010000_chat_offers_notifications.sql`): conversations, messages, offers, blocks, reports, notifications and push tokens, with the RPCs `start_conversation`, `make_offer`, `respond_to_offer` (accept, decline, counter, withdraw), `mark_read`, `block_user`, `unblock_user`, `report_content`, `my_conversations` and `unread_counts`. Triggers keep inbox summaries and unread counts, write notifications and broadcast on private Realtime channels. A private `chat-media` bucket holds chat photos. pg_cron expires offers and retries pushes.
- `notify` Edge Function (Hono): claims waiting notifications, sends them to Expo in batches of 100, records the outcome and deletes tokens Expo no longer accepts.
- App: Inbox tab with an unread badge and Buying/Selling filter; chat with text, photos, offer cards (accept, counter, decline, withdraw), booking requests with up to three times, a safety banner, "Seen" and live updates; Message and Make an offer buttons on listings; notification center; report sheet; block and unblock from a chat or profile, and a Blocked people screen; push registration and taps that open the chat.
- Tests: pgTAP for chat, offers, blocks, reports, notifications and Realtime authorization (137 assertions; 266 in all); 8 integration tests (live delivery, a negotiation seen by both sides, outsiders refused on every path including Realtime and chat photos, and the push pipeline against the database); Vitest for the push batching and the `notify` handler; Jest for the offer card, composer, inbox row and chat cache; two Playwright tests where two browsers negotiate an item to an accepted price and book a haircut, then block and report.
- Changes from the original plan:
  - Reports and `report_content` arrived in this migration rather than 0005, because the report button ships now. Phase 4 adds the moderation queue on top.
  - Helpers that policies need live in a `private` schema that the API doesn't expose.
  - The database calls `notify` through pg_net for each new notification, using a URL and secret kept in Vault. Without them (local development) notifications still appear in the app, but nothing is pushed. A cron job retries anything still waiting after a minute.
  - The app builds booking time slots in the phone's time zone, and the server words confirmations in the campus's time zone. They match for students on campus.
  - The inbox shows the latest 100 conversations, without paging.
  - The app shares one Realtime channel per topic between screens, keeps it open for 10 seconds after the last screen leaves, and refetches whenever a channel (re)joins, so nothing sent during a reconnect is missed.
  - Offers expire through a pg_cron job every 5 minutes. The app shows a lapsed offer as expired right away.
- _Done when:_ two users on the same campus negotiate to an accepted offer in realtime with push notifications, and anyone outside the thread is denied. Met, with one limit: the end-to-end test has two browsers negotiate live from offer to counteroffer to acceptance, with the notifications showing in the app, and a classmate outside the chat is refused. The push pipeline is tested from the database through the `notify` code up to the call to Expo, with a fake Expo service, because Expo's push service can't be reached from this build environment. Delivery to a real phone needs the setup in the README.

**Phase 3: Payments and Buyer Protection (done)**

- Migration 0004 (`20261226020000_orders_payments.sql`): orders, `order_secrets` (handoff codes, readable only by the buyer), `order_events` (the timeline), `ledger_entries`, `cashouts`, `disputes`, `reviews`, `stripe_events` and the owner-only `seller_accounts`. SQL functions make every change of state: `quote_checkout`, `create_order` for Buy now and `respond_to_offer` for an accepted offer, `set_meetup_spot`, `cancel_order`, `confirm_handoff`, `confirm_received`, `open_dispute` and `submit_review`, plus service-role functions for the steps that follow Stripe (payment, refund, transfer, chargeback, cash out) and `advance_orders` for deadlines, which pg_cron runs every 5 minutes. Each step writes a notification and a Realtime update.
- Edge Functions (Hono and the Stripe SDK): `payments` (checkout, cancel, "All good", payout setup through Connect Express onboarding, the Express dashboard and cash out), `stripe-webhook` (payments, chargebacks, connected accounts and payouts) and `jobs` (cancelling unpaid payments, refunds, transfers to sellers, and cash outs Stripe hasn't answered).
- App: Buy now showing the total with Buyer Protection; checkout with the hold's countdown, the price breakdown, a meetup spot and PaymentSheet (cards, Apple Pay, Google Pay); the order screen with guidance for each step, the buyer's code and QR code, the seller's code entry and QR scanner, "All good", report a problem, cancel, the timeline and reviews; the Orders list; Earnings with payout setup, balances, cash out and its history; the order banner in chat; ratings, sales and reviews on profiles; order and payout notifications whose taps open the order or Earnings.
- Tests: pgTAP for the order state machine, amounts, deadlines and who can read or do what (135 assertions; 401 in all); Vitest for the three functions and the Stripe adapter (50 tests), whose Stripe calls also run against stripe-mock; 6 integration tests that run the money flow against the local database with a fake Stripe, including replayed webhooks, a payment that lands as its hold ends, a card dispute and two buyers racing for the last item; Jest for the order components, guidance and the payment hook (27 tests); two Playwright tests: Buy now through payment, a wrong code and then the right one, "All good", a review, payout setup, cash out and the payout arriving; and a cancel after paying, with its full refund.
- Changes from the original plan:
  - This build environment can't reach Stripe, so the flow runs against an in-memory fake Stripe (`supabase/functions/_shared/fake-stripe.ts`) that keeps balances, signs webhooks like Stripe, and can fail a call or settle a payout on demand. stripe-mock checks that each real SDK call matches Stripe's API spec.
  - A dev server (`supabase/functions/dev-server.ts`) runs the three functions on Node with that fake, for local work and for the end-to-end tests.
  - The web build can't show PaymentSheet. It sets up the payment and says payments work in the phone app; the end-to-end tests then pay through the fake.
  - Stripe sends events to two endpoints, one for Cirqlu's account and one for connected accounts, each with its own signing secret. Both point to `stripe-webhook`.
  - After five wrong codes the order locks and the lock goes in its timeline. Staff see it in the Phase 4 console; there is no separate alert.
  - A dispute holds the money until an admin decides it in the Phase 4 console (refund, partial refund or release).
  - Sellers are asked to set up payouts when one of their orders is paid, not at their first offer.
  - Without the jobs function's URL in Vault (local development), the cron job still moves orders past their deadlines in SQL; the Stripe follow-up waits until the function runs.
  - On Android and web, filled icons (rating stars, the saved heart, the selected tab) use Material Symbols' filled font. expo-symbols ships only the outlined one, where those draw as outlines.
- _Done when:_ the full loop works in Stripe test mode: pay → handoff → release → transfer → cash out. Cancellations and no-show cases refund automatically, and replaying a webhook changes nothing. Met with the fake Stripe, not yet with Stripe's test mode: the integration and end-to-end tests run pay → handoff → release → transfer → cash out → payout against the real database and functions; cancellations, missed handoffs and expired holds refund or cancel on their own; and a replayed webhook is answered as a duplicate and changes nothing. Running it against Stripe's test mode needs a Stripe account's test keys, on your machine (steps in the README).

**Phase 4: Trust and safety, admin console (done)**

- Migration 0005, in two files: `20261226030000_trust_safety_types.sql` adds enum values (Postgres has to commit them before they can be used) and `20261226030100_trust_safety.sql` holds the rest:
  - the moderation log (`moderation_actions`), and what staff can read: reports, every order with its timeline, dispute and ledger entries, payout accounts and cash outs, and a chat only when it was reported, is between a reporter and the person they reported, or belongs to a disputed or held order;
  - prohibited-item screening (`prohibited_terms`, `listing_flags`, the `listings_screen` trigger);
  - rate limits on messages, offers, new chats, listings, unpaid orders and reports;
  - staff actions: `staff_close_report`, `staff_moderate_listing` (take down, restore, clear a flag), `staff_remove_message`, `staff_set_account_status` (suspend, ban, reactivate), `staff_unlock_handoff`, plus `staff_users` and `staff_metrics` for the console;
  - admin actions: `admin_resolve_dispute`, `admin_refund_order`, `admin_set_fees` and `admin_save_campus`;
  - account deletion: `account_deletion_blockers`, `delete_account_data`, `account_files` and `unfinished_account_deletions`.
- Edge Functions: `admin` (`POST /resolve-dispute` and `POST /refund`, which record the decision in the database and then move the money in Stripe) and `account` (`POST /delete`: the data, the photos, then the sign-in). `jobs` also finishes deletions that stopped partway.
- App: Delete account under Me, with what stops it and a confirmation; a notice in chat, Sell, Me and on listings while an account is suspended or banned; taken-down listings shown to their seller with the reason; notifications for takedowns, restores, account changes and resolved reports; the dispute decision and its note on the order.
- `apps/admin` (Next.js, exported as a static site): sign-in with an email code; a dashboard with gross sales, take rate, fees, refunds, new students, live listings, an orders-per-day chart and what's waiting for staff, for 7, 30 or 90 days and per campus; the reports queue with the reported listing, message, chat or person and the actions for each; flagged listings; accounts with search, suspension, bans, their listings, reports and history; orders with views for disputes, held handoffs and recent orders, each with its money, timeline, ledger, chat and the dispute decision or refund; the activity log; campuses and fees.
- Tests: pgTAP for screening, rate limits, every staff and admin action, what staff can read, deletion and the console's reads (176 assertions; 577 in all); Vitest for the `admin`, `account` and `jobs` functions (94 tests in the functions) and the console's helpers (20 tests); 6 integration tests for a report through to a takedown, partial and full refunds through the `admin` function against the fake Stripe, and account deletion; Jest for the suspension notice, deletion and the new order guidance (112 tests in the app); Playwright for the console (a moderator takes down a reported listing and puts it back, clears one flag and acts on another, suspends and reactivates an account; an admin decides a dispute, opens a campus and sets its fees, and reads the dashboard; a student is turned away) and for the app (a student deletes their account and signs up again with the same email).
- Changes from the original plan:
  - Reports and `report_content` had arrived in Phase 2, so this phase adds the queue and what staff do with a report.
  - Screening flags a listing for review and never blocks it, so a false match doesn't stop an honest seller. A listing staff cleared isn't flagged again for the same words.
  - Staff actions check the live role and status in `profiles`, so a demoted or suspended moderator can't act once the change is made. Reads use the role in the access token, and the token hook gives staff whose account isn't active the student role, so their reading access ends when the token next refreshes, within the hour.
  - A deleted account is anonymized as "Deleted user" rather than removed, so the other people in its chats, orders and reviews keep their records. Listings nobody chatted about or ordered are deleted; the rest are archived.
  - When a suspended or banned student deletes their account, a SHA-256 hash of their email (not the address) is kept in `private.closed_account_emails`, and sign-up refuses it. Anyone else can sign up again with the same email.
  - `seller_payout_cents` is a generated column (item price minus the promotion fee minus any partial refund taken from the seller), so the payout after a partial refund can't drift from the amounts.
  - Students can't see which staff member decided their dispute: the `resolved_by` column isn't granted to them.
  - Error messages for the app and the console come from one place, `packages/shared/src/errors.ts`.
  - The Deno code that creates the Stripe client moved to `_shared/deno-stripe.ts`, so the `account` function, which doesn't call Stripe, doesn't load its SDK or need its key.
  - The console is a static export (`output: 'export'` with `trailingSlash`), so any static host can serve it without a Node server. Pages for one record take the id in the query string (`/orders/?id=…`), because a static export can't generate a page per id. The host has to send its security headers (README).
  - "Five wrong codes alert an admin": a held order shows on the dashboard under "Waiting for staff" and in the orders' On hold view. There is no push or email alert to staff.
  - The functions' dev server gained `GET /__fake-stripe/order/:orderId`, which shows the refunds and transfers the fake Stripe made for an order, so the console's tests can check the money moved.
- _Done when:_ a report leads to an admin action end to end, and resolving a dispute moves the money correctly. Met, against the fake Stripe: in the console's end-to-end tests a student reports a listing and a moderator takes it down, which resolves the report and tells the seller and the reporter; and an admin decides a dispute on a $25 sale with a $10 refund, after which the buyer has $10 back, the seller is paid $15, Cirqlu keeps the $2.24 fee, and the fake Stripe's refund and transfer match. The integration tests cover the full refund the same way. Running dispute decisions against Stripe's test mode needs a Stripe account's test keys.

**Phase 5: Monetization and analytics (done)**

- Migration 0006, in two files: `20261226040000_promotions_types.sql` adds the `promotion_ended` notification and `20261226040100_promotions.sql` holds the rest:
  - `promotions` (rate, start and end, status, views and opens), with one running promotion per listing;
  - `promotion_quote`, `promote_listing` (live listings of $1 or more, up to 10 at a time) and `stop_promotion`;
  - `promoted_listings`, which takes the same filters as search and returns matching promoted listings in random order;
  - `record_promotion_activity`, which counts views and opens once per person per day and leaves out the seller's own;
  - the promotion on the order: `open_order` records a running promotion and its fee (`promo_fee_cents`, at the rate copied when the promotion started), and the generated `seller_payout_cents` subtracts it;
  - a trigger that ends a promotion when its listing is sold, archived, unposted or taken down, and a pg_cron job every 10 minutes that ends expired ones and tells the seller.
- App, promotions: the seller's card on their listing (what it costs, Promote, then time left, views and opens, Stop); "Promoted" labels; promoted listings placed in the feed and search at the 2nd, 8th, 14th and every 6th position after, each once (`placePromoted` in `packages/shared`); views counted when half a card is on screen for half a second, opens when it's tapped, sent in batches.
- App, ads: AdMob through `react-native-google-mobile-ads`, with a native ad after every 10 listings in the home feed and a banner on other people's listing pages. Consent: Google's form (UMP) where it applies, then on iPhone Cirqlu's explanation and Apple's tracking prompt (`expo-tracking-transparency`); personalized ads only when both allow it, non-personalized otherwise; Me > Ad privacy reopens the choices. Ads rated T at most. Google's test app and unit IDs until real ones are set.
- App, crash reports: Sentry (`@sentry/react-native`), started only with a DSN. Unexpected errors from data loading and changes are reported, tagged with the feature; errors people or networks cause aren't. A screen that crashes while drawing shows a Try again screen and is reported. Reports carry the account id and campus; `scrub.ts` removes emails, query strings and tap labels other than test ids, and screenshots, view trees and IP addresses are off. Metro adds debug ids, so release builds' reports map to source.
- App, analytics: PostHog (`posthog-react-native`), started only with a key. App lifecycle events, screen views by route, and the funnel: `listing_created` (a listing first goes live, from the form or a draft), `offer_sent` (offers and counteroffers), `order_paid` (when PaymentSheet succeeds) and `handoff_completed` (when the seller's code entry is accepted). Each event names its listing, as a property and as the `listing` group. Me > Share usage data turns it off, and the choice outlives sign-out.
- Tests: pgTAP for promotions (52 assertions; 629 in all); Vitest for placement, rates and labels (10 tests); an integration test for a promoted sale through the payments function and fake Stripe ($27.24 charged, $23.00 transferred, the promotion ended) and for a promotion stopped before the sale costing nothing (30 integration tests in all); Jest for the promotion card, labels, view and open counting, the ad consent order, feed rows, the scrubber, error reporting, the analytics client and each funnel event (170 tests in the app); Playwright for a promoted listing's label, stats and fee through to the seller's payout (10 app end-to-end tests).
- Changes from the original plan:
  - The rate is copied to the promotion when it starts, so a sale pays the rate the seller saw.
  - Ads show in the home feed only, not in search, and the listing page banner isn't shown to the listing's own seller.
  - The feed ad is a native ad. Banners go only on the listing page.
  - The funnel's steps are taken by different people (the seller posts, the buyer offers and pays), so it's measured per listing with PostHog's group analytics or SQL, not per person.
  - `order_paid` comes from the phone when the payment sheet succeeds. The Stripe webhook stays the record of payment; the event is for the funnel only.
  - PostHog needs `expo-file-system`, which adds Android's external storage permissions. The app doesn't use them, so the app config blocks them.
  - The web build used for tests never loads AdMob (`.web.tsx` stand-ins), and Sentry and PostHog stay off there without keys.
- _Done when:_ a promoted listing appears labeled in the feed, its sale deducts the promotion fee in the ledger, and test ads render on a device build. Met, except the device check: the end-to-end test shows a promoted listing labeled "Promoted" in search results, which use the same placement as the feed, and the integration and end-to-end tests show its sale paying the seller $23.00 of $25.00 with the ledger recording the smaller transfer. Test ads need a phone or simulator with a development build, which this environment doesn't have; the iOS release bundle and the native AdMob, tracking and Sentry settings were checked instead.

**Phase 6: Launch readiness (done)**

- Policies (`docs/policies`): Terms of Service (with the end-user license terms Apple requires), Privacy Policy, Buyer Protection, prohibited items, community guidelines and account deletion. They're drafts for a lawyer; the README there lists the questions to settle. Placeholders such as `{{company}}` take the company's details.
- Website (`apps/site`, Next.js exported as static files): a home page, the six policies, support, `app-ads.txt`, robots and a sitemap. The release build refuses to finish until the company's details, the support address, the site's URL and the AdMob publisher ID are set. The app links to the policies at sign-in, checkout and on the Sell form, and under Me > Policies and legal.
- App Review sign-in: migration `20261226050000_sign_in_guard.sql`. The access token hook refuses a token to any session that began with a password, unless the address is on the allowlist with `password_sign_in`. `check_email_domain` tells the app to ask those accounts for a password instead of sending a code, and students can read their own campus while it's closed to sign-ups. `packages/ops` holds the `review-accounts` script, which sets up the review account on a closed demo campus with three demo classmates, their listings and meetup spots.
- Release config: `app.json` became `app.config.ts`, with development, preview and production variants that install side by side. Production builds need Cirqlu's own AdMob app IDs and refuse Google's samples. The iOS privacy manifest gives the reasons for the APIs the app and its libraries use and lists the data the app collects. The app is iPhone-only on iOS. `eas.json` has the build and submit profiles, and `expo-dev-client` makes development builds. New icons (an Icon Composer bundle for iOS 26, Android's adaptive and monochrome icons, a notification icon, the splash screen) and the Play Store icon and feature graphic are drawn by `apps/mobile/scripts/render-icons.mjs`.
- Alerting: migration `20261226050200_operations.sql`. Health checks run every 5 minutes: orders past their deadlines, overdue Stripe work, stuck cash outs, failing cron jobs and database calls, card disputes, held handoffs, Buyer Protection disputes, the report backlog, stuck pushes, overdue deletions and missing setup. Each failing check keeps one open alert (`private.ops_alerts`), which a team chat webhook receives when it opens, as a reminder (hourly when critical, daily for warnings) and when it's resolved. A heartbeat URL is pinged after every run, so a stopped database or scheduler is noticed too. A daily job deletes notifications, sign-in records and closed alerts after 90 days and cron logs after 14. The console's dashboard shows the open alerts on a System health card.
- Launch docs (`docs/launch`): production setup, the alerts runbook, the App Review account, store listings with the privacy answers, and the pilot plan.
- Tests: pgTAP for the sign-in guard (24 assertions), alerting (93) and card disputes (39), 785 in all; Vitest for the website's settings and policies (32 tests) and the console's health card and card dispute history (28 in the console); integration tests for password sign-in and the review account script (38 in all); Jest for the sign-in screens and the legal screen (180 in the app); Playwright for the review account's sign-in and policy links (12 app end-to-end tests), the health card and a card dispute decided in the console (11 console tests), and the website (13 tests).
- Changes from the original plan:
  - A security hole, found while adding the review account: Supabase Auth accepts passwords on the email provider and has no setting that turns them off alone, so anyone could sign up with a classmate's school address and a password and, with email confirmations off, get a session without ever receiving a code. The access token hook now refuses password sessions except for review accounts, and "Confirm email" must stay on (`supabase/config.jsonc` and the production guide say why).
  - A card dispute (chargeback) used to leave its order stuck on hold: an admin could neither decide a Buyer Protection dispute on it nor refund it. Migration `20261226050100_chargebacks.sql` lets an admin record the bank's decision in the console (`admin_close_chargeback`). If the bank sided with Cirqlu, the order carries on. If it sided with the buyer, the order closes as refunded (`chargeback_lost`), the ledger records the money the bank took back, any Buyer Protection dispute is resolved, and both people are told. Buyer Protection decisions wait until the bank has decided, so a buyer can't be refunded twice, and staff can read the chat of an order with a card dispute. The functions' dev server gained `POST /__fake-stripe/dispute-order/:orderId` to test it.
  - The website is part of the repo: the stores need a privacy policy URL, a support URL and (Google) an account deletion URL, and AdMob reads `app-ads.txt` from the developer's site.
  - Alerts go to a team chat webhook and a heartbeat service, both kept in Vault, so any chat tool and any heartbeat service work. The console shows the same alerts.
  - Store screenshots aren't made here: they need a device build with real photos. `docs/launch/store-listing.md` lists the shots.
- _Done when:_ everything a launch needs from the code and the docs is in the repo. Met. What's left needs accounts, money or decisions only the team can make: the production Supabase project, Stripe live mode, the Apple and Google accounts and builds, a lawyer's review of the policies, the AdMob, Sentry and PostHog keys, and checks on real phones (test ads, Apple Pay, Google Pay, push notifications). `docs/launch/production.md` walks through them.

**Phase 7: The web app (done)**

Not in the original plan. The marketplace runs in a browser as the same Expo app, so its rules, data and payments are the ones the phone apps use. What differs is the layout, the payment form, where payout setup returns to, and the ads.

- Desktop layout, for windows 1024 px wide and up (`src/theme/layout.ts`). Phones in a browser keep the phone layout.
  - A side menu (`components/app/side-nav.tsx`) replaces the tab bar, with the unread count on Inbox.
  - Listing grids hold as many cards of at least 200 px as fit, up to 5 to a row (3 to 5 on a laptop, 2 on a phone), with the feed's ad after every five rows.
  - The inbox stays beside the open chat (`components/chat/inbox-pane.tsx`).
  - A listing's photos sit beside its details.
  - Sheets open as dialogs in the middle of the window.
- Card payments in the browser: the checkout page holds Stripe's Payment Element (`features/orders/pay.web.tsx`, with `@stripe/react-stripe-js`) where the phone apps open PaymentSheet. Amounts still come from `quote_checkout`, and payment status still comes from the webhook. For tests, the functions' dev server serves a stand-in for Stripe.js (`_shared/fake-stripe-js.js`) with test cards that pay or are declined.
- Payout setup from the browser: the app tells the `payments` function it's the web app, and Stripe's form sends the seller back to the web app's Earnings page (`WEB_APP_URL`) instead of `cirqlu://earnings`. Stripe's form opens in the same tab, and Earnings says whether setup finished.
- AdSense (`features/ads/adsense.ts`, `components/ads/adsense-unit.tsx`), in the same places as AdMob in the phone apps: the home feed and other people's listing pages.
  - The script loads after sign-in and onboarding. Each ad is labeled "Advertisements", and a unit Google leaves empty takes no space.
  - Builds other than production ask for test ads (`data-adtest`), which AdSense doesn't count or pay for.
  - Consent comes from Google's privacy messages, set up in AdSense. Where the GDPR applies, Me > Ad privacy shows Google's message again. In US states Google adds its own opt-out link.
  - The website serves `ads.txt` from `SITE_ADSENSE_PUBLISHER_ID`.
- Release build: `pnpm --filter @cirqlu/mobile build:web` (`scripts/build-web.ts`).
  - It first checks the settings (`scripts/web-release.ts`): a production or preview build, https addresses, a live Stripe key in production, no stand-in Stripe.js, and all three AdSense settings or none.
  - It then exports a single-page app to `apps/mobile/dist`, ignoring `.env` files so local settings can't end up in a release, and checks the result. The phone apps' AdMob IDs aren't needed.
  - `public/_headers` sets the security headers and long caching for hashed files. Cloudflare Pages and Netlify read it.
- Tests:
  - Jest for the grid rows and the release settings check (191 in the app).
  - Vitest for where payout setup sends sellers back (96 in the functions) and for the website's `ads.txt` setting.
  - Playwright:
    - a desktop test (side menu, grid, inbox beside the chat, photos beside details, dialogs, card checkout);
    - an ads test with a stand-in for AdSense (labeled test ads, the ad unit's settings, Ad privacy only where the GDPR applies);
    - the order and promotion tests, which now pay with a card on the checkout page (14 app end-to-end tests);
    - `ads.txt` (14 website tests).
  - CI builds the web app with sample production settings.
- Changes from the original plan:
  - The plan left a web version out of v1. It's now built, and the phone apps are unchanged.
  - The web app has its own address (for example `app.cirqlu.app`). The website stays at `cirqlu.app` with the policies, `app-ads.txt` and now `ads.txt`.
  - Ads in the browser come from AdSense, not AdMob. AdSense reviews a site before it shows ads, and its crawler can't sign in. So the review goes through the website on the same domain, and ads in the signed-in app may fill less often. Auto ads stay off, so ads appear only in the two places above.
  - Ads are labeled "Advertisements" because AdSense allows only "Advertisements" or "Sponsored Links".
  - The web app's security headers don't limit scripts. AdSense supports only nonce-based policies, which a static host can't add to each response. Without AdSense, a stricter policy can be used (`docs/launch/production.md`).
  - There's no QR scanner in the browser: the seller types the buyer's code.
  - The build has no `404.html`, so Cloudflare Pages serves `index.html` for any path that isn't a file, and the app routes it. Netlify needs a `_redirects` rule instead.
  - Apple Pay and Google Pay in the browser need the web app's domain registered with Stripe as a payment method domain.
- _Done when:_ (set for this phase) a student on a laptop can do what they do on a phone: post, search, chat, buy with a card, hand off, get paid, and see ads. Met against the stand-ins for Stripe.js and AdSense: the app's end-to-end tests run in the browser, from sign-up through cash out. Not checked here: Stripe's real Payment Element, because this environment can't reach js.stripe.com, and real AdSense ads, which need an approved AdSense account.

## Verification

- **Database:** pgTAP tests through `supabase test db`. They cover:
  - campus isolation;
  - chat readable only by its participants;
  - handoff code readable only by the buyer;
  - invalid order transitions rejected.

  A separate race test with two database connections proves only one buyer gets the last item.

- **Edge Functions:** Vitest on the Hono handlers with a fake Stripe that signs webhook payloads with a test secret, plus the Stripe adapter against stripe-mock (in Docker locally, a service in CI). Integration tests run the same handlers against local Supabase and check database and ledger state after each step, and that replaying a webhook is harmless.
- **Mobile:** `tsc --noEmit`, ESLint, and Jest with React Native Testing Library for hooks and components. Playwright drives the Expo **web** build against local Supabase and the payment functions' dev server: sign-up through the local mail catcher, then create a listing, chat, make an offer, buy, hand off, review and cash out. Stand-ins for Stripe.js and AdSense let it pay with test cards and check the ads without reaching Stripe or Google, and a laptop-sized window checks the desktop layout. It takes screenshots for visual review.
- **On your machine:**
  - EAS development build on your phone.
  - Stripe test mode with `stripe listen --forward-to <local webhook URL>`.
  - Test cards for success, 3DS, decline and dispute.
  - Connect Express test onboarding.
- **CI:** GitHub Actions runs format, lint, typecheck and unit tests (with stripe-mock) and builds the console, the website and the web app, then starts local Supabase and runs the database type-drift check, SQL lint, pgTAP, integration tests and the Playwright tests (app, console, website) on every push.

## Accounts you'll need, and when

| When       | What                                                                                                                                                                               |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phases 0–2 | Nothing. Everything runs locally.                                                                                                                                                  |
| Phase 3    | Stripe account with Connect (Express) enabled, and test API keys                                                                                                                   |
| Phase 5    | Google AdMob account and iOS/Android app IDs; Sentry and PostHog projects                                                                                                          |
| Phase 6    | Supabase production project, Apple Developer Program ($99/yr), Google Play Console ($25 one-time), Expo/EAS account, a domain plus an SMTP provider, lawyer review of the policies |
| Phase 7    | Google AdSense account, approved for the website's domain; a static host for the web app (Cloudflare Pages or Netlify) at a subdomain such as `app.cirqlu.app`                     |

## References

- Stripe Connect pricing: https://stripe.com/connect/pricing
- Separate charges and transfers: https://docs.stripe.com/connect/marketplace/tasks/accept-payment/separate-charges-and-transfers
- Manual payouts: https://docs.stripe.com/connect/manual-payouts
- Supabase Before User Created hook: https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook
- Stripe on App Store rules for physical vs digital goods: https://support.stripe.com/questions/ios-app-guidelines-for-selling-digital-goods-and-services
