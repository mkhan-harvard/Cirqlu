-- Orders and Buyer Protection: fees, holds, payment, the handoff code, release, cancels,
-- refunds, deadlines, disputes, reviews, earnings and cash outs.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (inserted as the test runner, which bypasses RLS) ------------------------------
insert into public.campuses (id, name, slug, email_domains, timezone) values
  ('c0000000-0000-4000-8000-00000000004a', 'Order College A', 'order-a', '{order-a.edu}', 'America/New_York'),
  ('c0000000-0000-4000-8000-00000000004b', 'Order College B', 'order-b', '{order-b.edu}', 'America/New_York');
-- Campus B has no fee schedule, so it gets the defaults.
insert into public.fee_schedules (campus_id, buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours)
values ('c0000000-0000-4000-8000-00000000004a', 500, 99, 800, 48);
insert into public.meetup_spots (id, campus_id, name) values
  ('e0000000-0000-4000-8000-00000000004a', 'c0000000-0000-4000-8000-00000000004a', 'Library steps'),
  ('e0000000-0000-4000-8000-00000000004b', 'c0000000-0000-4000-8000-00000000004b', 'Other quad');

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-0000000004a1', 'seller@order-a.edu'),
  ('d0000000-0000-4000-8000-0000000004a2', 'buyer@order-a.edu'),
  ('d0000000-0000-4000-8000-0000000004a3', 'classmate@order-a.edu'),
  ('d0000000-0000-4000-8000-0000000004a4', 'second@order-a.edu'),
  ('d0000000-0000-4000-8000-0000000004a5', 'newbie@order-a.edu'),
  ('d0000000-0000-4000-8000-0000000004b1', 'other@order-b.edu');

update public.profiles as p
   set onboarded_at = now(), username = v.username, display_name = v.name
  from (values
    ('d0000000-0000-4000-8000-0000000004a1'::uuid, 'order_seller', 'Sam Seller'),
    ('d0000000-0000-4000-8000-0000000004a2'::uuid, 'order_buyer', 'Bea Buyer'),
    ('d0000000-0000-4000-8000-0000000004a3'::uuid, 'order_classmate', 'Cal Classmate'),
    ('d0000000-0000-4000-8000-0000000004a4'::uuid, 'order_second', 'Sid Second'),
    ('d0000000-0000-4000-8000-0000000004b1'::uuid, 'order_other', 'Oli Other')
  ) as v (id, username, name)
 where p.id = v.id;

create temp table people as
  select id, campus_id from public.profiles where id::text like 'd0000000-0000-4000-8000-0000000004%';
grant select on people to authenticated;

create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', p_user, 'role', 'authenticated', 'app_role', 'user',
    'campus_id', (select campus_id from people where id = p_user))::text, true);
  select set_config('role', 'authenticated', true);
$$;

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, service_role;
create function pg_temp.id(p_name text) returns uuid
language sql as $$ select id from ids where name = p_name $$;

-- The 6-digit code for an order, read as the test runner.
create function pg_temp.code(p_order uuid) returns text
language sql security definer as $$ select handoff_code from public.order_secrets where order_id = p_order $$;

with created as (
  insert into public.listings (
    seller_id, kind, category_id, title, price_cents, price_unit, condition, quantity,
    negotiable, duration_minutes, status)
  select v.seller_id, v.kind::public.listing_kind, c.id, v.title, v.price_cents,
         v.price_unit::public.price_unit, v.condition::public.item_condition, v.quantity,
         v.negotiable, v.duration_minutes, 'active'
    from (values
      ('d0000000-0000-4000-8000-0000000004a1'::uuid, 'item', 'electronics', 'Desk lamp',
       2500, 'each', 'good', 2, true, null::integer),
      ('d0000000-0000-4000-8000-0000000004a1'::uuid, 'item', 'furniture', 'Desk chair',
       4000, 'each', 'fair', 1, false, null),
      ('d0000000-0000-4000-8000-0000000004a1'::uuid, 'service', 'hair-beauty', 'Fade haircut',
       2500, 'session', null, 1, false, 45),
      ('d0000000-0000-4000-8000-0000000004a1'::uuid, 'item', 'other-items', 'Free plant',
       0, 'each', 'good', 1, false, null),
      ('d0000000-0000-4000-8000-0000000004a1'::uuid, 'item', 'dorm-kitchen', 'Coffee mug',
       1000, 'each', 'good', 1, false, null),
      ('d0000000-0000-4000-8000-0000000004b1'::uuid, 'item', 'textbooks', 'Campus B book',
       1000, 'each', 'good', 1, false, null)
    ) as v (seller_id, kind, category, title, price_cents, price_unit, condition, quantity,
            negotiable, duration_minutes)
    join public.categories as c on c.slug = v.category
  returning id, title
)
insert into ids
select case title
         when 'Desk lamp' then 'lamp' when 'Desk chair' then 'chair' when 'Fade haircut' then 'haircut'
         when 'Free plant' then 'plant' when 'Coffee mug' then 'mug' else 'book_b' end,
       id
  from created;

-- Fees ------------------------------------------------------------------------------------
select is(public.buyer_fee_cents(2500, 500, 99), 224, 'a $25 item has a $2.24 fee');
select is(public.buyer_fee_cents(1010, 500, 99), 150, 'half cents round up');
select is(public.buyer_fee_cents(1000000, 500, 99), 50099, 'the largest order does not overflow');
select is((select row(buyer_fee_bps, buyer_fee_fixed_cents, protection_hours)::text
             from private.fee_terms('c0000000-0000-4000-8000-00000000004b')),
  row(500, 99, 48)::text, 'campuses without a schedule get the default fees');
select matches(private.new_handoff_code(), '^[0-9]{6}$', 'handoff codes are six digits');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a2');
select is((select row(item_cents, buyer_fee_cents, total_cents, protection_hours)::text
             from public.quote_checkout(pg_temp.id('lamp'))),
  row(2500, 224, 2724, 48)::text, 'Buy now costs the price plus the protection fee');
select is((select total_cents from public.quote_checkout(pg_temp.id('lamp'), 2)), 5349,
  'the fee is on the whole order');
select throws_ok(format('select * from public.quote_checkout(%L, 3)', pg_temp.id('lamp')),
  '22023', 'Choose a quantity from 1 to 2.', 'quotes stop at the quantity listed');
select throws_ok(format('select * from public.quote_checkout(%L)', pg_temp.id('book_b')),
  'P0002', 'Listing not found.', 'listings on another campus cannot be quoted');

-- Buy now -------------------------------------------------------------------------------
select throws_ok(format('select public.create_order(%L)', pg_temp.id('haircut')),
  '22023', 'Request a time to book a service.', 'services are booked, not bought');
select throws_ok(format('select public.create_order(%L)', pg_temp.id('plant')),
  '22023', 'This one is free. Message the seller to pick it up.', 'free items have nothing to pay');
select throws_ok(format('select public.create_order(%L)', pg_temp.id('book_b')),
  'P0002', 'Listing not found.', 'listings on another campus cannot be bought');
select throws_ok(format('select public.create_order(%L, 3)', pg_temp.id('lamp')),
  '22023', 'Only 2 left.', 'buyers cannot take more than is left');

insert into ids select 'o1', public.create_order(pg_temp.id('lamp'));
select is(public.create_order(pg_temp.id('lamp')), pg_temp.id('o1'),
  'asking again returns the order already waiting for payment');
select is(
  (select row(status, quantity, item_cents, buyer_fee_cents, total_cents, seller_payout_cents)::text
     from public.orders where id = pg_temp.id('o1')),
  row('awaiting_payment'::public.order_status, 1, 2500, 224, 2724, 2500)::text,
  'the order fixes the amounts');
select ok(
  (select payment_due_at between now() + interval '29 minutes' and now() + interval '31 minutes'
     from public.orders where id = pg_temp.id('o1')),
  'Buy now holds the item for 30 minutes');
select is(
  (select row(is_seller, other_display_name, title, listing_id)::text
     from public.my_orders(pg_temp.id('o1'))),
  row(false, 'Sam Seller', 'Desk lamp', pg_temp.id('lamp'))::text,
  'the order screen gets the seller and the listing');
select ok(
  (select conversation_id is not null from public.orders where id = pg_temp.id('o1')),
  'Buy now opens a conversation with the seller');
select throws_ok('select stripe_payment_intent_id from public.orders',
  '42501', null, 'students cannot read Stripe ids');
select throws_ok(format($$ update public.orders set status = 'paid' where id = %L $$, pg_temp.id('o1')),
  '42501', null, 'students cannot change orders directly');
select throws_ok('select * from public.advance_orders()', '42501', null,
  'students cannot run the order jobs');
select throws_ok(format($$ select public.mark_order_paid(%L, 'pi_x', 'ch_x', 2724) $$, pg_temp.id('o1')),
  '42501', null, 'students cannot mark orders paid');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select throws_ok(format('select public.create_order(%L)', pg_temp.id('lamp')),
  '22023', 'You can''t buy your own listing.', 'sellers cannot buy their own listing');
select is((select count(*)::integer from public.orders), 1, 'the seller sees the order');
select throws_ok(format('update public.listings set quantity = 0 where id = %L', pg_temp.id('lamp')),
  '23514', null, 'a live listing needs something left to sell');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a5');
select throws_ok(format('select public.create_order(%L)', pg_temp.id('lamp')),
  '42501', 'Finish setting up your profile first.', 'students must finish onboarding first');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a3');
select is((select count(*)::integer from public.orders), 0, 'classmates cannot see the order');
select is((select count(*)::integer from public.my_orders()), 0, 'or list it');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a4');
insert into ids select 'o2', public.create_order(pg_temp.id('lamp'));
select is((select row(quantity, status)::text from public.listings where id = pg_temp.id('lamp')),
  row(0, 'reserved'::public.listing_status)::text, 'the last lamp is reserved');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a3');
select throws_ok(format('select public.create_order(%L)', pg_temp.id('lamp')),
  '22023', 'This listing isn''t available anymore.', 'reserved listings cannot be bought');

-- Cancelling before payment -------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a4');
select is(public.cancel_order(pg_temp.id('o2')), 'cancelled'::public.order_status,
  'the buyer cancels before paying');
select is((select row(quantity, status)::text from public.listings where id = pg_temp.id('lamp')),
  row(1, 'active'::public.listing_status)::text, 'the lamp is back on sale');
select throws_ok(format('select public.cancel_order(%L)', pg_temp.id('o2')),
  '22023', 'This order can''t be cancelled now.', 'a closed order stays closed');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select is((select body from public.notifications where kind = 'order_cancelled'),
  'Sid Second cancelled the order for Desk lamp.', 'the seller is told');

-- Meetup spot -----------------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a2');
select public.set_meetup_spot(pg_temp.id('o1'), 'e0000000-0000-4000-8000-00000000004a');
select is((select meetup_spot_name from public.my_orders(pg_temp.id('o1'))), 'Library steps',
  'the buyer picks a meetup spot');
select throws_ok(format($$ select public.set_meetup_spot(%L, 'e0000000-0000-4000-8000-00000000004b') $$, pg_temp.id('o1')),
  '22023', 'Pick one of the meetup spots on your campus.', 'spots must be on the campus');

-- Payment (the stripe-webhook function) -------------------------------------------------
reset role;
set local role service_role;
select public.attach_payment_intent(pg_temp.id('o1'), 'pi_o1');
select public.attach_payment_intent(pg_temp.id('o1'), 'pi_o1');
select throws_ok(format($$ select public.attach_payment_intent(%L, 'pi_other') $$, pg_temp.id('o1')),
  '22023', 'This order isn''t waiting for payment.', 'an order keeps its first PaymentIntent');
select throws_ok(format($$ select public.mark_order_paid(%L, 'pi_o1', 'ch_o1', 2000) $$, pg_temp.id('o1')),
  '22023', 'Paid 2000 but the order is 2724.', 'the amount paid must match the order');
select throws_ok(format($$ select public.mark_order_paid(%L, 'pi_other', 'ch_o1', 2724) $$, pg_temp.id('o1')),
  '22023', 'Payment pi_other isn''t this order''s.', 'the payment must be the order''s');
select is(public.mark_order_paid(pg_temp.id('o1'), 'pi_o1', 'ch_o1', 2724), 'paid', 'the payment arrives');
select is(public.mark_order_paid(pg_temp.id('o1'), 'pi_o1', 'ch_o1', 2724), 'already_paid',
  'a replayed webhook changes nothing');
reset role;
select is((select count(*)::integer from public.ledger_entries where order_id = pg_temp.id('o1')), 1,
  'the charge is in the ledger once');
select is((select row(kind, amount_cents, stripe_object_id)::text from public.ledger_entries
             where order_id = pg_temp.id('o1')),
  row('charge'::public.ledger_kind, 2724, 'ch_o1')::text, 'the ledger records the charge');
select ok((select handoff_due_at between now() + interval '7 days' - interval '1 minute'
                                     and now() + interval '7 days' + interval '1 minute'
             from public.orders where id = pg_temp.id('o1')),
  'items must change hands within 7 days');
select matches(pg_temp.code(pg_temp.id('o1')), '^[0-9]{6}$', 'the buyer gets a handoff code');
select is(
  (select body from public.messages
    where conversation_id = (select conversation_id from public.orders where id = pg_temp.id('o1'))
      and meta ->> 'event' = 'order_paid'),
  'Bea Buyer paid $27.24. Cirqlu holds the payment until the handoff.',
  'the chat says the payment is held');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select is((select body from public.notifications where kind = 'order_paid'),
  'Bea Buyer paid. When you meet, ask for their 6-digit code to get your $25.', 'the seller is told');
select is((select count(*)::integer from public.order_secrets), 0, 'the seller cannot read the code');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a3');
select is((select count(*)::integer from public.order_secrets), 0, 'neither can classmates');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a2');
select is((select handoff_code from public.order_secrets where order_id = pg_temp.id('o1')),
  pg_temp.code(pg_temp.id('o1')), 'the buyer can');
select is(
  (select array_agg(event order by id) from public.order_events where order_id = pg_temp.id('o1')),
  array['created', 'meetup_spot', 'paid'], 'the buyer sees the timeline');

-- The handoff -----------------------------------------------------------------------------
select throws_ok(format($$ select public.confirm_handoff(%L, '000000') $$, pg_temp.id('o1')),
  '42501', 'Only the seller enters the code.', 'buyers cannot confirm their own handoff');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select is(public.confirm_handoff(pg_temp.id('o1'),
            lpad(((pg_temp.code(pg_temp.id('o1'))::integer + 1) % 1000000)::text, 6, '0')),
  '{"confirmed": false, "attempts_left": 4, "locked": false}'::jsonb, 'a wrong code counts as an attempt');
select is(public.confirm_handoff(pg_temp.id('o1'),
            substr(pg_temp.code(pg_temp.id('o1')), 1, 3) || ' ' || substr(pg_temp.code(pg_temp.id('o1')), 4)),
  '{"confirmed": true, "attempts_left": 4, "locked": false}'::jsonb, 'the right code confirms the handoff');
select is((select status from public.orders where id = pg_temp.id('o1')), 'handed_off'::public.order_status,
  'the order is handed off');
select ok((select protection_ends_at between now() + interval '47 hours 59 minutes'
                                         and now() + interval '48 hours 1 minute'
             from public.orders where id = pg_temp.id('o1')),
  'the 48-hour protection window starts');
select throws_ok(format('select public.cancel_order(%L)', pg_temp.id('o1')),
  '22023', 'This order can''t be cancelled now.', 'handed-off orders cannot be cancelled');
select throws_ok(format('select public.confirm_received(%L)', pg_temp.id('o1')),
  '42501', 'Only the buyer can confirm.', 'sellers cannot release their own payment');
select throws_ok(format($$ select public.set_meetup_spot(%L, null) $$, pg_temp.id('o1')),
  '22023', 'The meetup spot can''t change now.', 'the spot is fixed after the handoff');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a2');
select is((select body from public.notifications where kind = 'handoff_confirmed'),
  'If something''s wrong with Desk lamp, report it in the next 48 hours. Otherwise Sam Seller gets paid then.',
  'the buyer hears about the protection window');
select throws_ok(format('select public.submit_review(%L, 5)', pg_temp.id('o1')),
  '22023', 'You can leave a review once the order is complete.', 'reviews wait for completion');

-- Release -------------------------------------------------------------------------------
select public.confirm_received(pg_temp.id('o1'));
select is((select status from public.orders where id = pg_temp.id('o1')), 'released'::public.order_status,
  'the buyer releases the payment');
select is((select row(quantity, status)::text from public.listings where id = pg_temp.id('lamp')),
  row(1, 'active'::public.listing_status)::text, 'the other lamp stays on sale');
select is((select sales_count from public.profiles where id = 'd0000000-0000-4000-8000-0000000004a1'), 1,
  'the sale counts on the seller''s profile');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select is((select body from public.notifications where kind = 'order_released'),
  '$25 for Desk lamp is waiting for you. Set up payouts to get it.',
  'a seller without payouts is asked to set them up');
select is((select row(held_cents, pending_cents, available_cents, has_account)::text from public.my_earnings()),
  row(0, 2500, 0, false)::text, 'the money waits for payout setup');

reset role;
set local role service_role;
select is((select count(*)::integer from public.pending_stripe_actions() where order_id = pg_temp.id('o1')), 0,
  'nothing is transferred before the seller can receive it');
reset role;
insert into public.seller_accounts (user_id, stripe_account_id)
values ('d0000000-0000-4000-8000-0000000004a1', 'acct_seller');
set local role service_role;
select is(public.update_seller_account('acct_seller', true, true, true, '{}'),
  'd0000000-0000-4000-8000-0000000004a1'::uuid, 'account.updated finds the seller');
select is(public.update_seller_account('acct_unknown', true, true, true, '{}'), null,
  'unknown accounts are ignored');
select is(
  (select row(action, charge_id, amount_cents, destination)::text
     from public.pending_stripe_actions(p_seller_id => 'd0000000-0000-4000-8000-0000000004a1')),
  row('transfer', 'ch_o1', 2500, 'acct_seller')::text, 'then the transfer is due');
select public.record_transfer(pg_temp.id('o1'), 'tr_o1');
select public.record_transfer(pg_temp.id('o1'), 'tr_o1');
select is((select count(*)::integer from public.pending_stripe_actions() where order_id = pg_temp.id('o1')), 0,
  'and done once');
reset role;
select is((select count(*)::integer from public.ledger_entries where order_id = pg_temp.id('o1') and kind = 'transfer'), 1,
  'the transfer is in the ledger once');

-- Reviews -------------------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a3');
select throws_ok(format('select public.submit_review(%L, 1)', pg_temp.id('o1')),
  'P0002', 'Order not found.', 'only the two people in an order review it');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a2');
select throws_ok(format('select public.submit_review(%L, 6)', pg_temp.id('o1')),
  '22023', 'Pick one to five stars.', 'ratings are one to five stars');
select public.submit_review(pg_temp.id('o1'), 5, '  Great lamp, easy meetup  ');
select throws_ok(format('select public.submit_review(%L, 4)', pg_temp.id('o1')),
  '22023', 'You already reviewed this order.', 'one review per person per order');
select is((select my_rating from public.my_orders(pg_temp.id('o1'))), 5::smallint,
  'the order screen knows the buyer reviewed');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select public.submit_review(pg_temp.id('o1'), 4);
select is((select row(rating_avg, rating_count)::text from public.profiles where id = 'd0000000-0000-4000-8000-0000000004a1'),
  row(5.00, 1)::text, 'the seller''s rating updates');
select is((select body from public.notifications where kind = 'review_received'),
  'Bea Buyer gave you 5 stars.', 'the seller hears about the review');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a3');
select is((select body from public.reviews where reviewee_id = 'd0000000-0000-4000-8000-0000000004a1'),
  'Great lamp, easy meetup', 'classmates read reviews');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004b1');
select is((select count(*)::integer from public.reviews), 0, 'other campuses do not');

-- Earnings and cash out -----------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select is((select row(available_cents, payouts_enabled)::text from public.my_earnings()),
  row(2500, true)::text, 'the transferred money can be cashed out');
reset role;
set local role service_role;
select throws_ok($$ select * from public.begin_cashout('d0000000-0000-4000-8000-0000000004a1', 50) $$,
  '22023', 'Your latest earnings are still clearing. You can cash out in a day or two.',
  'cash outs wait for the money to clear in Stripe');
insert into ids select 'c1', cashout_id from public.begin_cashout('d0000000-0000-4000-8000-0000000004a1', 1000);
insert into ids select 'c2', cashout_id from public.begin_cashout('d0000000-0000-4000-8000-0000000004a1', 9000);
select throws_ok($$ select * from public.begin_cashout('d0000000-0000-4000-8000-0000000004a1', 9000) $$,
  '22023', 'You can cash out once you have $1 or more.', 'nothing is left to cash out');
select public.finish_cashout(pg_temp.id('c1'), 'po_1');
select public.update_cashout('po_1', true);
select public.update_cashout('po_1', true);
select public.finish_cashout(pg_temp.id('c2'), null, 'Your bank declined the payout.');
reset role;
select is((select array_agg(row(amount_cents, status)::text order by amount_cents) from public.cashouts
            where user_id = 'd0000000-0000-4000-8000-0000000004a1'),
  array[row(1000, 'paid'::public.cashout_status)::text, row(1500, 'failed'::public.cashout_status)::text],
  'the first cash out is capped at what cleared; the second takes the rest');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select is((select row(available_cents, cashing_out_cents, cashed_out_cents)::text from public.my_earnings()),
  row(1500, 0, 1000)::text, 'a failed cash out goes back to available');
select is((select count(*)::integer from public.notifications where kind = 'payout_paid'), 1,
  'the seller hears once that the money is on its way');

-- A paid payout can still come back from the bank; a late payout.paid changes nothing.
reset role;
set local role service_role;
select public.update_cashout('po_1', false, 'The bank returned the payout.');
select public.update_cashout('po_1', true);
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select is((select row(available_cents, cashing_out_cents, cashed_out_cents)::text from public.my_earnings()),
  row(2500, 0, 0)::text, 'a payout the bank returned can be cashed out again');
select is((select count(*)::integer from public.notifications where kind = 'payout_failed'), 1,
  'the seller hears it failed');

-- A cash out Stripe never answered is retried by the jobs function.
reset role;
set local role service_role;
insert into ids select 'c3', cashout_id from public.begin_cashout('d0000000-0000-4000-8000-0000000004a1', 9000);
select is((select count(*)::integer from public.stale_cashouts()), 0, 'a new cash out is not stale yet');
reset role;
update public.cashouts set created_at = now() - interval '11 minutes' where id = pg_temp.id('c3');
set local role service_role;
select is((select array_agg(row(cashout_id, amount_cents)::text) from public.stale_cashouts()),
  array[row(pg_temp.id('c3'), 2500)::text], 'ten minutes without a payout id makes it stale');
select public.finish_cashout(pg_temp.id('c3'), 'po_3');
select is((select count(*)::integer from public.stale_cashouts()), 0, 'once Stripe answers it is not');
select public.update_cashout('po_other', true, null, pg_temp.id('c3'));
reset role;
select is((select row(status, stripe_payout_id)::text from public.cashouts where id = pg_temp.id('c3')),
  row('paid'::public.cashout_status, 'po_3')::text,
  'a payout event finds its cash out by the id in its metadata');

-- Accepted offers open orders -------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a2');
insert into ids select 'conv_chair', public.start_conversation(pg_temp.id('chair'));
insert into ids select 'chair_offer', public.make_offer(pg_temp.id('conv_chair'), 4000);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select public.respond_to_offer(pg_temp.id('chair_offer'), 'accept');
reset role;
insert into ids select 'o3', id from public.orders where offer_id = pg_temp.id('chair_offer');
select is(
  (select row(buyer_id, conversation_id, item_cents, buyer_fee_cents, total_cents)::text
     from public.orders where id = pg_temp.id('o3')),
  row('d0000000-0000-4000-8000-0000000004a2'::uuid, pg_temp.id('conv_chair'), 4000, 299, 4299)::text,
  'accepting an offer opens the buyer''s order at the agreed price');
select ok((select payment_due_at between now() + interval '11 hours 59 minutes' and now() + interval '12 hours 1 minute'
             from public.orders where id = pg_temp.id('o3')),
  'the buyer has 12 hours to pay');
select is((select status from public.listings where id = pg_temp.id('chair')), 'reserved'::public.listing_status,
  'the chair is reserved');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select throws_ok(format($$ update public.listings set status = 'archived' where id = %L $$, pg_temp.id('chair')),
  '42501', null, 'sellers cannot pull a reserved listing');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a3');
insert into ids select 'conv_chair2', public.start_conversation(pg_temp.id('chair'));
select throws_ok(format('select public.make_offer(%L, 4000)', pg_temp.id('conv_chair2')),
  '22023', 'This listing isn''t available anymore.', 'nobody else can make an offer meanwhile');

-- Cancelling after payment refunds ------------------------------------------------------
reset role;
set local role service_role;
select public.attach_payment_intent(pg_temp.id('o3'), 'pi_o3');
select public.mark_order_paid(pg_temp.id('o3'), 'pi_o3', 'ch_o3', 4299);
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select is(public.cancel_order(pg_temp.id('o3')), 'refunded'::public.order_status,
  'the seller cancels after payment and the buyer is refunded');
select is((select row(quantity, status)::text from public.listings where id = pg_temp.id('chair')),
  row(1, 'active'::public.listing_status)::text, 'the chair is back on sale');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a2');
select is((select body from public.notifications where kind = 'order_refunded'),
  'Sam Seller cancelled. Your $42.99 goes back to your card in 5 to 10 days.', 'the buyer is told');
reset role;
set local role service_role;
select is(
  (select row(action, charge_id, amount_cents)::text from public.pending_stripe_actions(pg_temp.id('o3'))),
  row('refund', 'ch_o3', 4299)::text, 'the full refund is due');
select public.record_refund(pg_temp.id('o3'), 're_o3', 4299);
select public.record_refund(pg_temp.id('o3'), 're_o3', 4299);
select is((select count(*)::integer from public.pending_stripe_actions(pg_temp.id('o3'))), 0,
  'and sent once');
reset role;
select is((select sum(amount_cents)::integer from public.ledger_entries where order_id = pg_temp.id('o3')), 0,
  'the ledger nets the order to zero');

-- Bookings --------------------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a2');
insert into ids select 'conv_cut', public.start_conversation(pg_temp.id('haircut'));
insert into ids select 'cut_offer', public.make_offer(pg_temp.id('conv_cut'), 2500, 1,
  array[date_trunc('hour', now()) + interval '2 days']);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select public.respond_to_offer(pg_temp.id('cut_offer'), 'accept', p_accepted_time => date_trunc('hour', now()) + interval '2 days');
reset role;
insert into ids select 'o4', id from public.orders where offer_id = pg_temp.id('cut_offer');
select is((select row(kind, scheduled_at, total_cents)::text from public.orders where id = pg_temp.id('o4')),
  row('service'::public.listing_kind, date_trunc('hour', now()) + interval '2 days', 2724)::text,
  'a confirmed booking opens an order for the booked time');
select is((select row(quantity, status)::text from public.listings where id = pg_temp.id('haircut')),
  row(1, 'active'::public.listing_status)::text, 'services stay open for more bookings');
set local role service_role;
select public.attach_payment_intent(pg_temp.id('o4'), 'pi_o4');
select public.mark_order_paid(pg_temp.id('o4'), 'pi_o4', 'ch_o4', 2724);
reset role;
select is((select handoff_due_at from public.orders where id = pg_temp.id('o4')),
  date_trunc('hour', now()) + interval '3 days', 'a service must be confirmed within a day of the booking');

-- Deadlines -------------------------------------------------------------------------------
-- An unpaid hold runs out.
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a3');
insert into ids select 'o5', public.create_order(pg_temp.id('lamp'));
reset role;
set local role service_role;
select public.attach_payment_intent(pg_temp.id('o5'), 'pi_o5');
reset role;
update public.orders set payment_due_at = now() - interval '1 minute' where id = pg_temp.id('o5');
-- A paid booking nobody confirmed.
update public.orders set handoff_due_at = now() - interval '1 minute' where id = pg_temp.id('o4');
-- A handoff whose protection window ended.
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a4');
insert into ids select 'o6', public.create_order(pg_temp.id('chair'));
reset role;
set local role service_role;
select public.attach_payment_intent(pg_temp.id('o6'), 'pi_o6');
select public.mark_order_paid(pg_temp.id('o6'), 'pi_o6', 'ch_o6', 4299);
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select public.confirm_handoff(pg_temp.id('o6'), pg_temp.code(pg_temp.id('o6')));
reset role;
update public.orders set protection_ends_at = now() - interval '1 minute' where id = pg_temp.id('o6');

set local role service_role;
select is(
  (select array_agg(row(order_id, action)::text order by action) from public.advance_orders()),
  array[row(pg_temp.id('o5'), 'cancel_payment')::text, row(pg_temp.id('o4'), 'refund')::text,
        row(pg_temp.id('o6'), 'transfer')::text],
  'the jobs close the hold, refund the missed booking and release the finished handoff');
reset role;
select is((select array_agg(row(status, cancel_reason)::text
                           order by array_position(array[pg_temp.id('o4'), pg_temp.id('o5'), pg_temp.id('o6')], id))
             from public.orders where id in (pg_temp.id('o4'), pg_temp.id('o5'), pg_temp.id('o6'))),
  array[row('refunded'::public.order_status, 'no_handoff')::text,
        row('cancelled'::public.order_status, 'payment_timeout')::text,
        row('released'::public.order_status, null)::text],
  'each order moved on');
select is((select row(quantity, status)::text from public.listings where id = pg_temp.id('lamp')),
  row(1, 'active'::public.listing_status)::text, 'the lamp is back on sale after the hold');
select is((select row(quantity, status)::text from public.listings where id = pg_temp.id('chair')),
  row(0, 'sold'::public.listing_status)::text, 'the chair is sold');
select is((select count(*)::integer from public.notifications
            where kind = 'order_cancelled' and body like 'You didn''t pay for Desk lamp in time%'), 1,
  'the buyer hears the hold ended');

set local role service_role;
select public.record_payment_cancelled(pg_temp.id('o5'));
-- The payment went through just as the hold ended: it is refunded.
select is(public.mark_order_paid(pg_temp.id('o5'), 'pi_o5', 'ch_o5', 2724), 'refund',
  'a payment after the hold ended is refunded');
select is((select array_agg(action) from public.pending_stripe_actions(pg_temp.id('o5'))), array['refund'],
  'the refund is due');
select is((select array_agg(order_id order by order_id) from public.advance_orders()),
  (select array_agg(id order by id) from public.orders where id in (pg_temp.id('o4'), pg_temp.id('o5'), pg_temp.id('o6'))),
  'running the jobs again finds no new deadlines, only the Stripe work still due');
reset role;

-- Too many wrong codes --------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a2');
insert into ids select 'o7', public.create_order(pg_temp.id('lamp'));
reset role;
set local role service_role;
select public.attach_payment_intent(pg_temp.id('o7'), 'pi_o7');
select public.mark_order_paid(pg_temp.id('o7'), 'pi_o7', 'ch_o7', 2724);
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select public.confirm_handoff(pg_temp.id('o7'), 'nope') from generate_series(1, 4);
select is(public.confirm_handoff(pg_temp.id('o7'), 'nope'),
  '{"confirmed": false, "attempts_left": 0, "locked": true}'::jsonb, 'the fifth wrong code locks the order');
select throws_ok(format('select public.confirm_handoff(%L, %L)', pg_temp.id('o7'), pg_temp.code(pg_temp.id('o7'))),
  '22023', 'Too many wrong codes. This order is on hold; contact support.', 'even the right code is refused now');
select throws_ok(format('select public.cancel_order(%L)', pg_temp.id('o7')),
  '22023', 'This order is on hold. Contact support.', 'and it cannot be cancelled');
reset role;
update public.orders set handoff_due_at = now() - interval '1 minute' where id = pg_temp.id('o7');
set local role service_role;
select is((select count(*)::integer from public.advance_orders() where order_id = pg_temp.id('o7')), 0,
  'a locked order waits for an admin instead of a refund');
reset role;

-- Disputes ------------------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a3');
insert into ids select 'o8', public.create_order(pg_temp.id('mug'));
reset role;
set local role service_role;
select public.attach_payment_intent(pg_temp.id('o8'), 'pi_o8');
select public.mark_order_paid(pg_temp.id('o8'), 'pi_o8', 'ch_o8', 1149);
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select public.confirm_handoff(pg_temp.id('o8'), pg_temp.code(pg_temp.id('o8')));
select throws_ok(format($$ select public.open_dispute(%L, 'damaged', 'It was broken when I got it.') $$, pg_temp.id('o8')),
  '42501', 'Only the buyer can report a problem with an order.', 'sellers cannot open disputes');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a3');
select throws_ok(format($$ select public.open_dispute(%L, 'damaged', 'bad') $$, pg_temp.id('o8')),
  '22023', 'Tell us what happened in a sentence or two.', 'disputes need details');
select public.open_dispute(pg_temp.id('o8'), 'damaged', 'The mug has a crack along the handle.');
select is((select row(status, dispute_reason, dispute_status)::text from public.my_orders(pg_temp.id('o8'))),
  row('disputed'::public.order_status, 'damaged'::public.dispute_reason, 'open')::text,
  'the payment is held for review');
select throws_ok(format('select public.confirm_received(%L)', pg_temp.id('o8')),
  '22023', 'This order isn''t waiting for you to confirm.', 'a disputed order cannot be released by the buyer');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a1');
select is((select body from public.notifications where kind = 'order_disputed'),
  'Cal Classmate reported a problem with Coffee mug. The payment is on hold while Cirqlu looks into it.',
  'the seller is told');
select is((select count(*)::integer from public.disputes), 1, 'the seller sees the dispute');
reset role;
update public.orders set protection_ends_at = now() - interval '1 minute' where id = pg_temp.id('o8');
set local role service_role;
select is((select count(*)::integer from public.advance_orders() where order_id = pg_temp.id('o8')), 0,
  'disputed orders are not released automatically');
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a2');
select is((select count(*)::integer from public.disputes), 0, 'other buyers cannot see it');

-- Card disputes, webhooks, blocks and broadcasts ------------------------------------------
reset role;
set local role service_role;
select public.record_chargeback(pg_temp.id('o4'), 'dp_1', 2724);
select public.record_chargeback(pg_temp.id('o4'), 'dp_1', 2724);
select ok(public.record_stripe_event('evt_1', 'payment_intent.succeeded'), 'a new webhook event is recorded');
select ok(not public.record_stripe_event('evt_1', 'payment_intent.succeeded'), 'a replayed one is not');
reset role;
select is((select count(*)::integer from public.order_events where order_id = pg_temp.id('o4') and event = 'chargeback'), 1,
  'a chargeback is logged once');
select is((select array_agg(action) from public.pending_stripe_actions(pg_temp.id('o6'))), array['transfer'],
  'the released chair is waiting to be sent to the seller');
set local role service_role;
select public.record_chargeback(pg_temp.id('o6'), 'dp_2', 4299);
reset role;
select is((select status from public.orders where id = pg_temp.id('o6')), 'disputed'::public.order_status,
  'a chargeback holds released money that has not reached the seller');
select is((select count(*)::integer from public.pending_stripe_actions(pg_temp.id('o6'))), 0,
  'so it is not sent');

insert into public.blocks (blocker_id, blocked_id)
values ('d0000000-0000-4000-8000-0000000004a1', 'd0000000-0000-4000-8000-0000000004a4');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000004a4');
select throws_ok(format('select public.create_order(%L)', pg_temp.id('haircut')),
  'P0002', 'Listing not found.', 'blocked students cannot buy');
reset role;

select ok(exists (select 1 from realtime.messages
                   where topic = 'user:d0000000-0000-4000-8000-0000000004a2' and event = 'order'
                     and payload ->> 'id' = pg_temp.id('o1')::text),
  'order changes are broadcast to the buyer');
select ok(exists (select 1 from realtime.messages
                   where topic = 'user:d0000000-0000-4000-8000-0000000004a1' and event = 'order'
                     and payload ->> 'id' = pg_temp.id('o1')::text),
  'and the seller');

select * from finish();
rollback;
