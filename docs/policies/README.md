# Cirqlu policies (drafts)

**These are drafts for a lawyer to review before launch. They aren't legal advice.** They
describe what the app actually does as of Phase 6, so a change to fees, time limits or data
handling in the code needs a matching change here.

| Policy                                          | Published at         | Linked from                                                  |
| ----------------------------------------------- | -------------------- | ------------------------------------------------------------ |
| [Terms of Service](terms.md)                    | `/terms/`            | Sign-in screen, Me > Legal, store listings                   |
| [Privacy Policy](privacy.md)                    | `/privacy/`          | Sign-in screen, Me > Legal, App Store Connect, Play Console  |
| [Buyer Protection Policy](buyer-protection.md)  | `/buyer-protection/` | Checkout, Me > Legal                                         |
| [Prohibited Items and Services](prohibited.md)  | `/prohibited/`       | Sell screen, Me > Legal                                      |
| [Community Guidelines](community-guidelines.md) | `/guidelines/`       | Me > Legal                                                   |
| [Deleting your account](account-deletion.md)    | `/delete-account/`   | Play Console (Data safety: account deletion URL), Me > Legal |

The public website (`apps/site`) renders these files at build time, so this folder is the one
place to edit them.

## Placeholders

The drafts use these placeholders. The website fills them in from its environment at build
time (see `apps/site/.env.example`). Preview builds show bracketed placeholders and a "Draft"
notice; the release build (`pnpm --filter @cirqlu/site build:release`) fails while any of them
is unset.

| Placeholder           | What to put there                                                            |
| --------------------- | ---------------------------------------------------------------------------- |
| `{{company}}`         | The legal name of the company that runs Cirqlu, such as "Cirqlu, Inc."       |
| `{{address}}`         | Its mailing address                                                          |
| `{{governing_state}}` | The state whose law governs the terms, such as "Massachusetts" or "Delaware" |
| `{{support_email}}`   | The address students write to (the app's `EXPO_PUBLIC_SUPPORT_EMAIL`)        |
| `{{effective_date}}`  | The date the version takes effect, such as "September 1, 2027"               |

## Decisions for counsel

1. **Minimum age.** The drafts require users to be 18 or older. Some first-year students are
   17; allowing them means checking Stripe's age requirements for sellers, a parental-consent
   approach, and a different App Store age rating.
2. **Disputes with Cirqlu.** Section 17 of the terms sends claims to the courts of the
   governing state. Decide whether to use an arbitration agreement and class-action waiver
   instead, and if so, how to present it at sign-up.
3. **Marketplace model and money transmission.** Cirqlu holds buyers' payments in its Stripe
   balance until the handoff, then transfers to sellers' Stripe Express accounts ("separate
   charges and transfers"). Confirm that this fits the agent-of-the-payee exemption, or
   another exemption, in each state where Cirqlu operates.
4. **Sales tax.** Many states make marketplaces collect sales tax on sales they facilitate
   once thresholds are met. Decide when to register and collect, and whether Stripe Tax is
   needed.
5. **Chargebacks after payout.** The terms let Cirqlu recover a lost chargeback from a
   seller's future earnings. The code doesn't do this automatically today: a chargeback on an
   order that's already paid out is recorded for an admin, and Cirqlu absorbs it unless
   someone acts. Decide the policy and whether to automate it.
6. **State privacy laws.** Showing personalized ads (AdMob in the phone apps, AdSense in the
   web app) can count as "sharing" or "targeted advertising" under California and other state
   laws. Check whether thresholds apply, and whether the site needs a "Your privacy choices"
   link and Global Privacy Control handling. In the web app, Google's US state regulations
   message, once published in AdSense, adds its own opt-out link.
7. **Ticket resale.** Some states (Massachusetts among them) limit reselling tickets above face
   value. Confirm the rule for each launch campus, and whether to cap ticket prices in the
   app.
8. **Services that need a license.** Haircuts and braiding may need a cosmetology license
   depending on the state. Decide whether to allow those categories, add a warning in the app,
   or require providers to confirm they're allowed.
9. **School rules.** Check the pilot school's rules on student businesses, selling in dorms,
   and using its name, so that marketing and the "not affiliated" statement are right.
10. **Retention periods.** The privacy policy commits to 90 days for crash reports, sign-in
    history and notifications, and 12 months for analytics. The database jobs enforce the
    ones in Supabase; Sentry and PostHog must be set to match (see `docs/launch/production.md`).
11. **Apple's minimum terms.** Section 19 of the terms adds Apple's required end-user license
    terms, so the app can use these terms instead of Apple's standard license agreement.
