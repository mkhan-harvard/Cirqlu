# The App Review account

Apple and Google need a way into the app for their reviewers. Students sign in with a code
sent to their school email, which a reviewer can't receive, so reviewers get an account that
signs in with a password instead. This page covers setting it up, what to tell the
reviewers, and what to do during and after a review.

## How it works

`pnpm --filter @cirqlu/ops review-accounts` (in `packages/ops`) sets up, or refreshes:

- **A demo campus**, "Cirqlu Demo", that is closed to sign-ups. Its email domain is
  `app-review.invalid`, which no mailbox can have. It gets two meetup spots and the fees of
  the open campuses, so reviewers see the prices students pay.
- **The review account**, on the sign-up allowlist with `password_sign_in` set: Avery
  Reviewer (`@demo.reviewer`), already onboarded. The token hook refuses password sessions
  to every other account (migration `20261226050000_sign_in_guard.sql`).
- **Three demo classmates** with listings, so the app isn't empty: Jamie Park (a mini fridge,
  a bookcase, a textbook), Marcus Lee with the shop "Fresh Cuts by Marcus" (haircuts) and
  Priya Shah (Python tutoring, a graphing calculator). They have no passwords. Their
  addresses are the review mailbox's with `+jamie`, `+marcus` and `+priya` added, so their
  sign-in codes arrive in the review mailbox.

Running it again is safe and puts back whatever a reviewer changed or deleted. No real
student ever sees the demo campus, and the review account sees only it.

## Set it up

You need:

- A mailbox the team reads, such as `appreview@cirqlu.app`, that receives mail sent to
  `appreview+anything@cirqlu.app`. Google Workspace and Microsoft 365 deliver these
  plus-addresses to the mailbox; check yours does.
- A password of at least 12 characters, kept in the team's password manager.
- The production project's URL and a secret key (Project settings > API keys).

From the repo root, read the two secrets without echoing them or saving them in the shell's
history:

```bash
read -rs SUPABASE_SECRET_KEY && export SUPABASE_SECRET_KEY
```

```bash
read -rs REVIEW_ACCOUNT_PASSWORD && export REVIEW_ACCOUNT_PASSWORD
```

```bash
SUPABASE_URL=https://<project-ref>.supabase.co REVIEW_ACCOUNT_EMAIL=appreview@cirqlu.app pnpm --filter @cirqlu/ops review-accounts
```

It prints what it did:

```
Review campus: 3f0c… (closed to sign-ups)
Review account: appreview@cirqlu.app (created)
Demo seller: appreview+jamie@cirqlu.app (created)
Demo seller: appreview+marcus@cirqlu.app (created)
Demo seller: appreview+priya@cirqlu.app (created)
Demo listings posted: 6
```

Then sign in to the store build (TestFlight or Play's internal track) with the email and
password, and look around as a reviewer would.

Locally, the seed already has `review@cirqlu.test` (password `review-local-password`) on
Demo University. To try the script itself, point it at local Supabase with the secret key
`pnpm exec supabase status` prints. `packages/integration-tests/src/review-accounts.test.ts`
tests it.

## What to fill in

**App Store Connect**, under the version's App Review Information:

- Sign-in required: on, with the review account's email and password.
- Contact information: someone who can answer the phone during the review.
- Notes: the text below.
- Attachment: a short screen recording of a sale from payment to handoff, made with two
  phones on TestFlight. Reviewers can't do the handoff alone, and a recording answers their
  questions about it before they ask.

**Play Console**, under App content > App access: choose "All or some functionality is
restricted", and add an instruction with the same email, password and notes.

### Notes for the reviewer

Fill in the contact line, then paste:

```
Cirqlu is a marketplace for verified college students. Students buy and sell items and book services (haircuts, tutoring) from classmates, and meet in person to hand them over.

SIGNING IN
Students sign in with a one-time code sent to their school email address, which you can't receive. The demo account signs in with a password instead: tap "Continue with school email", enter the email above and tap "Send code". The app then asks for the password.

The demo account is on a demo campus that is closed to sign-ups, with three sample classmates and their listings. Real students never see it.

THINGS TO TRY
- Home and Search show the demo campus's listings. Marcus Lee's shop offers haircuts; Priya Shah offers tutoring.
- On a listing, tap Message to chat with the seller, or make an offer. Services ask for up to three times that suit you.
- Sell posts an item or a service (items need a photo).
- Report is in the menu on every listing, chat and profile, and Block on chats and profiles. Reports go to our moderation team.
- Me > Policies and legal has the terms, privacy policy, Buyer Protection, prohibited items and community guidelines.
- Me > Delete account deletes the account in the app.
- On iPhone, Me > Ad privacy reopens the ad consent choices.

PAYMENTS
Buyers pay for physical items and for services done in person, through Stripe (card, Apple Pay or Google Pay), so in-app purchase doesn't apply (guideline 3.1.3(e)). Payments are real. If you buy something on the demo campus, nobody will hand it over: the order is refunded in full automatically when the handoff deadline passes, and we refund it as soon as we see it.

Sellers can promote a listing. Nothing is charged up front: if the item sells, a percentage of the sale price is deducted from what the seller receives for that physical sale.

THE HANDOFF
The buyer and seller meet in person. Once the buyer has checked the item, they show a 6-digit code (also a QR code) and the seller enters or scans it. This takes two people, so it can't be completed with one account; the attached recording shows it.

ADS
Google AdMob ads appear in the home feed and on listing pages, never in chat, checkout or orders. After sign-up the app shows Google's consent form where privacy laws require one, then on iPhone our explanation followed by Apple's tracking prompt.

Questions during the review: <name>, <phone>, <email>
```

## During the review

- **Watch the console.** Refund any order on the demo campus as soon as it appears (Orders >
  the order > Refund), and work any report the reviewer files.
- **Answer the reviewer's messages** as the demo seller they wrote to: sign in on a phone
  with that seller's address (such as `appreview+marcus@cirqlu.app`) and the code that
  arrives in the review mailbox.
- **Keep the review account as it is.** Don't change its password while a review is open.

## After the review

- Reviewers often test account deletion. Run the script again before the next submission:
  it recreates the account, and the demo campus, classmates and listings are still there.
- To change the password, run the script with the new one, then update both stores.

## If a review is turned down

| What the reviewer says                               | What to do                                                                                                                                                                                                |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| They couldn't sign in                                | Run the script again (the account may have been deleted), sign in yourself on the store build, and check the auth logs in Supabase for the attempt.                                                       |
| Promoted listings should use in-app purchase (3.1.1) | Explain that the fee is a percentage of a sale of a physical item, charged only if it sells and deducted from the seller's payout. If Apple still disagrees, hiding Promote on iOS is a small app change. |
| Account deletion (5.1.1(v))                          | Me > Delete account. Students with an order in progress or earnings left are asked to finish or cash out first, which the notes can say.                                                                  |
| User-generated content (1.2)                         | Reporting on every listing, chat and profile, blocking on chats and profiles, listings screened for prohibited items, and the support email on the website and in the app.                                |
| They need more information (2.1)                     | Send the screen recording of a sale, and offer a call.                                                                                                                                                    |
