# Launching at the pilot campus

A marketplace is only useful once there's something to buy, so the pilot opens with listings
already in the feed. The plan: set up production, let a group of founding sellers stock the
closed campus, open it when students are buying, and use move-out week, when they sell, to
grow supply.

The production setup is in [production.md](production.md). The numbers below (how many
sellers, how many listings) are starting targets to adjust, not research.

## When

Two moments in the school year drive a campus marketplace:

- **The start of term**, when students buy: furniture, textbooks, a mini fridge, a haircut
  before the first party.
- **Move-out week**, when they sell everything they can't take home.

From late December 2026, the windows are:

| Window                      | Roughly      | What it's good for                                                                                                    |
| --------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------- |
| Start of spring term        | Late January | A smaller first opening. Only if the store accounts, Stripe and the lawyer's review are done in time, which is tight. |
| A few weeks before move-out | April        | Time to fix problems before the busiest week.                                                                         |
| Move-out week               | May          | The most listings of the year.                                                                                        |
| Fall move-in                | Late August  | The most buyers, new students above all. The second, bigger launch.                                                   |

Check the school's academic calendar for the exact dates (classes, reading period, exams,
move-out deadlines). If spring is too tight, open in April.

One thing to decide before move-out: items must be handed over within 7 days of payment,
so a move-out sale needs a buyer who is around that week (students staying for the summer,
students moving off campus, graduate students). Holding an item over the summer for a
September handoff isn't something the app supports.

## Six weeks before opening

### Check the school's rules

Before any marketing, confirm the school's rules on student businesses, selling in dorms,
posting flyers and using its name ([docs/policies/README.md](../policies/README.md), items
7 to 9, also covers ticket resale and services that need a license). Cirqlu says it isn't
affiliated with the school, and the marketing has to agree.

### Set up the campus, closed

Add the campus in the console with **Open to sign-ups** off, and its meetup spots
([production.md](production.md#the-pilot-campus-and-staff)). Choose spots that are public,
staffed and well lit. Ask the campus police whether they have a designated safe exchange
spot; many do.

While the campus is closed, students from the school who try to sign up are offered the
waitlist. People on the sign-up allowlist can still join it, which is how the founding
sellers get in.

### Recruit founding sellers

Aim for 25 to 50 students who already sell, or will soon:

- students already advertising haircuts, braiding, tutoring, photography or moving help in
  group chats and on flyers;
- seniors and students moving off campus;
- friends of the team in different dorms and years.

Offer them early access and help: good photos, fair prices, a shop for the service
providers. Add each one to the allowlist with the campus's id:

```sql
insert into public.signup_allowlist (email, role, campus_id, note)
select lower('<their school email>'), 'user', id, 'Founding seller'
  from public.campuses where slug = '<campus slug>';
```

They sign in with an emailed code as usual. Leaving them on the allowlist after launch
changes nothing.

Targets for opening day: about 150 live listings across categories, at least 10 of them
services, and every category with something in it. The founding sellers are also the first
people to test meetups, payments and payouts for real, so ask what confused them.

### Get the team ready

- One person owns the support inbox and replies within a day.
- An admin checks Buyer Protection disputes every day. The policy says staff usually decide
  within 3 business days, and the `open_disputes` alert counts the ones waiting more than 2
  days ([operations.md](operations.md)).
- Someone gets the critical alerts and the heartbeat's calls.
- Moderators work reports and flagged listings daily.
- Flyers with a QR code to the store pages, a short screen recording of a sale, and a few
  students willing to post about it.

## Opening day

1. In the console, under Campuses and fees, turn on **Open to sign-ups**.
2. Email the waitlist for the school's domains, then delete their entries: the privacy
   policy keeps them only until the school opens.

   ```sql
   select email, school_name, created_at
     from public.waitlist
    where domain = '<domain>' or domain like '%.<domain>';
   ```

   ```sql
   delete from public.waitlist
    where domain = '<domain>' or domain like '%.<domain>';
   ```

3. Announce it: class and dorm group chats (posted by students who are in them), flyers
   where allowed, the student paper, clubs' email lists with their permission, and a table
   in the student center if the school allows.
4. Watch, through the day:
   - Supabase's auth logs for refused requests (429) and the email provider for bounces.
     A whole lecture hall signing up at once on one network can hit the per-address limits
     ([production.md](production.md#sign-in-settings));
   - the console's dashboard and its System health card;
   - Sentry for new crashes.

**An optional launch offer.** Setting the campus's Buyer Protection fee to 0% + $0 for the
first week (Campuses and fees, then back again) removes the main reason not to try it.
Cirqlu then pays the card fees itself, about 2.9% + 30¢ of each order on Stripe's standard
US pricing. Orders keep the fee they were created with, so changing it back affects only
new ones.

## Move-out week

- Two weeks ahead, remind sellers through the group chats and the founding sellers: list
  early, price to sell, bundle small things.
- Expect a lot of listings from a few people. One student can post 50 listings a day, 20 of
  them going live (the limits are in `supabase/migrations/20261226030100_trust_safety.sql`).
  Raise the live limit for the week if people hit it.
- Meetup spots near the dorms matter most this week. Add more if needed.
- Keep moderators on prohibited items: move-out brings alcohol, prescription drugs and
  furniture from the school's own rooms.

## What to measure

Weekly, from the console's dashboard (gross sales, take rate, orders per day), PostHog's
funnel (`listing_created` → `offer_sent` → `order_paid` → `handoff_completed`) and SQL:

- **Supply and demand:** new students, live listings, and the share of new listings that get
  a message within a week. A listing nobody messages is the clearest sign the campus needs
  more buyers.
- **The funnel:** where people drop out. Many payment timeouts suggest checkout trouble;
  many no-handoff refunds suggest meetups are hard to arrange.
- **Trust:** Buyer Protection disputes and chargebacks per 100 paid orders, and reports.
- **Money:** what Cirqlu keeps per order after card fees, and how often sellers cash out.
  The plan's example: on a $25 sale Cirqlu keeps about $1.15 after card fees, and each month
  a seller gets a payout costs about $2 in Stripe Connect fees, plus 0.25% + 25¢ a payout. A
  seller who cashes out after one small sale costs more than they bring in.

Orders and fees by week:

```sql
select date_trunc('week', paid_at) as week,
       count(*) as paid_orders,
       count(*) filter (where status = 'released') as released,
       count(*) filter (where status = 'refunded') as refunded,
       sum(item_cents) / 100.0 as sales,
       sum(buyer_fee_cents + promo_fee_cents)
         filter (where status <> 'refunded') / 100.0 as cirqlu_fees,
       -- Stripe's standard US card pricing; check yours.
       sum(round(total_cents * 0.029) + 30) / 100.0 as card_fees_estimate
  from public.orders
 where campus_id = (select id from public.campuses where slug = '<campus slug>')
   and paid_at is not null
 group by 1
 order by 1;
```

Cash outs by month:

```sql
select date_trunc('month', c.created_at) as month,
       count(*) as cash_outs,
       count(distinct c.user_id) as sellers,
       round(avg(c.amount_cents) / 100.0, 2) as average
  from public.cashouts as c
  join public.profiles as p on p.id = c.user_id
 where p.campus_id = (select id from public.campuses where slug = '<campus slug>')
   and c.status <> 'failed'
 group by 1
 order by 1;
```

## Decisions to make

- **Four weeks after opening:** fix the biggest drop in the funnel, and check the support and
  dispute load against the team's time.
- **At the end of the term:**
  - Fees: whether the buyer fee's fixed part covers the card fees on small orders, and
    whether to raise the cash out minimum (now $1) so sellers cash out less often.
  - Promoted listings and ads: whether they earn enough to keep, and whether ads hurt the
    feed.
  - The next campus: adding one is a campus row, meetup spots, founding sellers and this plan
    again. Look at the waitlist's domains for where students are asking.
