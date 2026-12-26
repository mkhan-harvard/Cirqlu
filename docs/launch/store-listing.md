# Store listings and privacy answers

What goes on Cirqlu's App Store and Google Play pages: the text, the images, and the answers
to Apple's App Privacy and Google's Data safety questions. The answers follow what the app
and the privacy policy (`docs/policies/privacy.md`) say. Rows marked **verify** depend on
what Google's ads software or Stripe's payment form collects: check them against those
companies' published guidance for their SDKs before submitting, because they change.

Keep three rules in all of it:

- No school's name, logo or colors, and no photos of a campus people would recognize.
  Cirqlu isn't affiliated with any school, and the description says so.
- Promise only what the app does. "Payment held until the handoff" is accurate; "100% safe"
  or "guaranteed" isn't.
- Screenshots show the real app, with listings and people the team made or has permission
  to show.

## The text

| Field                                 | Text                                                                                                                           |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| App name (both stores, 30 characters) | Cirqlu: Campus Marketplace                                                                                                     |
| Subtitle (App Store, 30)              | Buy & sell with classmates                                                                                                     |
| Short description (Google Play, 80)   | Buy, sell and book services with verified students on your campus.                                                             |
| Keywords (App Store, 100)             | college,student,dorm,furniture,textbooks,tutoring,haircut,barber,secondhand,used,services,offer,uni                            |
| Promotional text (App Store, 170)     | Moving out? Post your dorm stuff in a minute and sell it to classmates on your campus. Your payment is held until the handoff. |
| Category                              | Shopping (App Store secondary: Lifestyle)                                                                                      |
| Support URL                           | https://cirqlu.app/support/                                                                                                    |
| Marketing URL                         | https://cirqlu.app                                                                                                             |
| Privacy policy URL                    | https://cirqlu.app/privacy/                                                                                                    |
| Account deletion URL (Google Play)    | https://cirqlu.app/delete-account/                                                                                             |
| Copyright (App Store)                 | 2027 <company legal name>                                                                                                      |

The keywords leave out words already in the name and subtitle, which the App Store searches
anyway.

### Description

The same text works for both stores (4,000 characters each):

```
Cirqlu is a marketplace just for students at your college. Buy and sell dorm furniture, textbooks, electronics and tickets, or book a haircut, a tutor or help with a move, all from verified classmates.

ONLY STUDENTS FROM YOUR SCHOOL
You sign in with your school email address, so everyone you deal with is a student on your campus, and you only see listings from your campus.

PAY IN THE APP, PROTECTED
Pay by card, Apple Pay or Google Pay. Your payment is held until you meet up and check what you bought. When you're happy, show the seller your handoff code. If something's wrong, report it within 48 hours of the handoff and the money stays on hold while our team looks into it.

SELL IN A MINUTE
Take a few photos, set a price and post. Chat with buyers, accept or counter their offers, and cash out your earnings when you're ready. Listing is free. Selling often, or offering a service? Open your own shop.

BOOK SERVICES FROM CLASSMATES
Haircuts, tutoring, photography, moving help and more. Suggest up to three times that work for you, and the provider picks one.

MEET SAFELY
Agree on one of the public meetup spots the app suggests on your campus. Report or block anyone, any time. Listings are screened for prohibited items, and our team reviews every report.

Buyers pay a small Buyer Protection fee, shown before they pay. Cirqlu isn't affiliated with any college or university.
```

If a campus's protection window changes from 48 hours, change the description too.

## Images

| Image                                     | Where it comes from                                                                                                                                                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App icon (App Store)                      | The build's own icon (`apps/mobile/assets/cirqlu.icon`). Nothing to upload.                                                                                         |
| App icon (Google Play), 512 × 512         | `docs/launch/store/play-icon.png`                                                                                                                                   |
| Feature graphic (Google Play), 1024 × 500 | `docs/launch/store/feature-graphic.jpg`                                                                                                                             |
| iPhone screenshots                        | 6.9-inch display, 1320 × 2868 portrait, 3 to 10 of them. App Store Connect scales them for smaller iPhones. The app doesn't run on iPad, so none are needed for it. |
| Android phone screenshots                 | 4 to 8, at least 1080 pixels on the short side, no more than twice as tall as wide (for example 1080 × 2160).                                                       |

`pnpm --filter @cirqlu/mobile icons` redraws the app icons and both store images from the
mark in `apps/mobile/scripts/render-icons.mjs`.

### Screenshots to take

Take them from a production build on the demo campus ([app-review.md](app-review.md)) after
adding photos to the demo listings, or on a staging campus set up for it. Each gets a short
caption above the phone:

1. **"Your campus marketplace"**: the home feed, with photos, the Items and Services switch
   and the category chips.
2. **"Only verified classmates"**: a listing page, with the seller's verified badge and Buy
   now.
3. **"Make an offer in the chat"**: a chat with an offer card.
4. **"Book haircuts and tutoring"**: a service booking with three suggested times.
5. **"Paid safely, released at the handoff"**: the order screen with the handoff code and QR
   code.
6. **"Sell in a minute"**: the Sell form, or a shop page.

## Apple: App Privacy

In App Store Connect, under App Privacy, answer that the app collects data, then add these
types. None of Cirqlu's own collection is used for tracking; only Google's ads software
tracks, and only for people who allow it in Apple's prompt.

| Data type                                 | Why it's collected                                                    | Linked to the person | Used for tracking                  | Purposes                           |
| ----------------------------------------- | --------------------------------------------------------------------- | -------------------- | ---------------------------------- | ---------------------------------- |
| Contact info: Email address               | Signing in; Stripe sends receipts to it                               | Yes                  | No                                 | App functionality                  |
| Contact info: Name                        | The profile                                                           | Yes                  | No                                 | App functionality                  |
| User content: Photos or videos            | Listing, shop, profile and chat photos                                | Yes                  | No                                 | App functionality                  |
| User content: Emails or text messages     | Chat messages                                                         | Yes                  | No                                 | App functionality                  |
| User content: Other user content          | Listings, reviews, reports, problem reports on orders                 | Yes                  | No                                 | App functionality                  |
| Purchases: Purchase history               | Orders                                                                | Yes                  | No                                 | App functionality                  |
| Financial info: Other financial info      | Sellers' earnings and cash outs                                       | Yes                  | No                                 | App functionality                  |
| Financial info: Payment info              | Entered in Stripe's payment form inside the app. **Verify**           | Yes                  | No                                 | App functionality                  |
| Identifiers: User ID                      | The account ID on crash reports and analytics                         | Yes                  | No                                 | App functionality, Analytics       |
| Diagnostics: Crash data, Performance data | Sentry crash and error reports                                        | Yes                  | No                                 | App functionality                  |
| Usage data: Product interaction           | PostHog analytics (people can turn it off), and ad interactions       | Yes                  | No for PostHog; **verify** for ads | Analytics; Third-party advertising |
| Identifiers: Device ID                    | The advertising identifier, for people who allow tracking. **Verify** | **Verify**           | Yes                                | Third-party advertising            |
| Location: Coarse location                 | Google's ads software estimates it from the IP address. **Verify**    | **Verify**           | **Verify**                         | Third-party advertising            |
| Usage data: Advertising data              | Which ads were shown and tapped. **Verify**                           | **Verify**           | **Verify**                         | Third-party advertising            |

Not collected: precise location, contacts, health, browsing history, search history (search
terms are used for the search and not kept), sensitive info, audio, and anything from the
camera or photo library except photos people choose to post. Sign-in records keep IP
addresses for security, but nothing works out a location from them.

The app's privacy manifest (`apps/mobile/app.config.ts`) lists the same data types for
Cirqlu's own code; Google's and Stripe's SDKs ship their own.

## Google Play: Data safety

In Play Console, under App content > Data safety:

- Collects or shares required data types: **yes**.
- Encrypted in transit: **yes** (every connection is HTTPS).
- People can ask for their data to be deleted: **yes**, in the app (Me > Delete account) and
  at https://cirqlu.app/delete-account/.
- Account creation: an email address with a one-time code.

"Shared" means sent to a third party for its own use. Supabase, Stripe, Sentry and PostHog
work on Cirqlu's behalf, so data sent to them isn't shared in Google's sense; Google's ads
software is the exception.

| Data type                                  | Collected                         | Shared                  | Required or optional | Purposes                                                                                            |
| ------------------------------------------ | --------------------------------- | ----------------------- | -------------------- | --------------------------------------------------------------------------------------------------- |
| Personal info: Name                        | Yes                               | No                      | Required             | App functionality, Account management                                                               |
| Personal info: Email address               | Yes                               | No                      | Required             | App functionality, Account management                                                               |
| Personal info: User IDs                    | Yes                               | No                      | Required             | App functionality, Analytics                                                                        |
| Financial info: Purchase history           | Yes                               | No                      | Optional             | App functionality                                                                                   |
| Financial info: Other financial info       | Yes                               | No                      | Optional             | App functionality (sellers' earnings and cash outs)                                                 |
| Financial info: User payment info          | Yes, by Stripe's form. **Verify** | No                      | Optional             | App functionality, Fraud prevention                                                                 |
| Messages: Other in-app messages            | Yes                               | No                      | Optional             | App functionality                                                                                   |
| Photos and videos: Photos                  | Yes                               | No                      | Optional             | App functionality                                                                                   |
| App activity: Other user-generated content | Yes                               | No                      | Optional             | App functionality (listings, reviews, reports)                                                      |
| App activity: App interactions             | Yes                               | Yes, by ads. **Verify** | Optional             | Analytics; Advertising or marketing                                                                 |
| App info and performance: Crash logs       | Yes                               | **Verify**              | Required             | App functionality, Analytics                                                                        |
| App info and performance: Diagnostics      | Yes                               | **Verify**              | Required             | App functionality, Analytics                                                                        |
| Device or other IDs                        | Yes                               | Yes, by ads. **Verify** | Required             | App functionality (push notifications); Advertising or marketing, Analytics, Fraud prevention (ads) |
| Location: Approximate location             | Yes, by ads. **Verify**           | Yes, by ads. **Verify** | Required             | Advertising or marketing, Analytics, Fraud prevention                                               |

## Other store questions

- **Ads:** the app contains ads (both stores ask).
- **Age:** the terms require users to be 18 or older. In Play Console, set the target
  audience to 18 and over. Answer Apple's age rating and Google's content rating
  questionnaires as they ask: people message each other, post their own content, and can
  buy physical goods. If Apple's result is younger than 18+, consider raising it to match
  the terms.
- **Encryption (App Store):** the app only uses HTTPS, which is exempt, and the build already
  says so (`usesNonExemptEncryption: false`).
- **Financial features (Google Play):** Cirqlu takes payments for goods and services between
  students through Stripe and holds them until the handoff. Read Google's definitions in the
  declaration carefully and answer accordingly; the payments themselves are Stripe's.
- **App access:** the review account ([app-review.md](app-review.md)).
