-- Promoted listings: who can promote what, placement in the feed and search, counting views
-- and clicks, the fee on orders opened during a promotion, and how promotions end.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (inserted as the test runner, which bypasses RLS) ------------------------------
insert into public.campuses (id, name, slug, email_domains, timezone) values
  ('c0000000-0000-4000-8000-00000000006a', 'Promo College A', 'promo-a', '{promo-a.edu}', 'America/New_York'),
  ('c0000000-0000-4000-8000-00000000006b', 'Promo College B', 'promo-b', '{promo-b.edu}', 'America/New_York');
insert into public.fee_schedules (campus_id, buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours, effective_from)
values ('c0000000-0000-4000-8000-00000000006a', 500, 99, 800, 48, now() - interval '1 day');

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-0000000006a1', 'seller@promo-a.edu'),
  ('d0000000-0000-4000-8000-0000000006a2', 'buyer@promo-a.edu'),
  ('d0000000-0000-4000-8000-0000000006a3', 'classmate@promo-a.edu'),
  ('d0000000-0000-4000-8000-0000000006a4', 'busy@promo-a.edu'),
  ('d0000000-0000-4000-8000-0000000006b1', 'other@promo-b.edu');

update public.profiles as p
   set onboarded_at = now(), username = v.username, display_name = v.name
  from (values
    ('d0000000-0000-4000-8000-0000000006a1'::uuid, 'promo_seller', 'Pat Seller'),
    ('d0000000-0000-4000-8000-0000000006a2'::uuid, 'promo_buyer', 'Bo Buyer'),
    ('d0000000-0000-4000-8000-0000000006a3'::uuid, 'promo_classmate', 'Cy Classmate'),
    ('d0000000-0000-4000-8000-0000000006a4'::uuid, 'promo_busy', 'Bea Busy'),
    ('d0000000-0000-4000-8000-0000000006b1'::uuid, 'promo_other', 'Oz Other')
  ) as v (id, username, name)
 where p.id = v.id;

create temp table people as
  select id, campus_id from public.profiles where id::text like 'd0000000-0000-4000-8000-0000000006%';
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

create function pg_temp.code(p_order uuid) returns text
language sql security definer as $$ select handoff_code from public.order_secrets where order_id = p_order $$;

-- A listing, inserted as the test runner (so items need no photo).
create function pg_temp.listing(
  p_name text, p_seller uuid, p_title text, p_price integer default 2500,
  p_status text default 'active', p_kind text default 'item'
) returns uuid
language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.listings (
    seller_id, kind, category_id, title, description, price_cents, price_unit, condition,
    quantity, duration_minutes, negotiable, status)
  values (
    p_seller, p_kind::public.listing_kind,
    (select id from public.categories
      where slug = case when p_kind = 'item' then 'furniture' else 'tutoring' end),
    p_title, '', p_price,
    (case when p_kind = 'item' then 'each' else 'session' end)::public.price_unit,
    (case when p_kind = 'item' then 'good' end)::public.item_condition,
    1, case when p_kind = 'service' then 60 end, true, p_status::public.listing_status)
  returning id into v_id;
  if p_name is not null then
    insert into ids values (p_name, v_id);
  end if;
  return v_id;
end;
$$;

create function pg_temp.promotion(p_listing uuid) returns public.promotions
language sql security definer as $$
  select * from public.promotions where listing_id = p_listing order by created_at desc limit 1
$$;

select pg_temp.listing('lamp', 'd0000000-0000-4000-8000-0000000006a1', 'Desk lamp');
select pg_temp.listing('chair', 'd0000000-0000-4000-8000-0000000006a1', 'Desk chair', 4000);
select pg_temp.listing('rug', 'd0000000-0000-4000-8000-0000000006a1', 'Blue rug', 3000);
select pg_temp.listing('draft', 'd0000000-0000-4000-8000-0000000006a1', 'Half-written listing', 2000, 'draft');
select pg_temp.listing('free', 'd0000000-0000-4000-8000-0000000006a1', 'Free plant', 0);
select pg_temp.listing('tutor', 'd0000000-0000-4000-8000-0000000006a1', 'Calculus tutoring', 3000, 'active', 'service');
select pg_temp.listing('plain', 'd0000000-0000-4000-8000-0000000006a1', 'Plain shelf', 1500);
select pg_temp.listing('other_campus', 'd0000000-0000-4000-8000-0000000006b1', 'Campus B lamp');

-- Promoting --------------------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a1');
select is((select row(rate_bps, fee_cents, days)::text from public.promotion_quote(pg_temp.id('lamp'))),
  row(800, 200, 7)::text, 'a seller sees what promoting costs: 8% of $25 if it sells, for 7 days');
select throws_ok(format('select public.promote_listing(%L)', pg_temp.id('draft')),
  '22023', 'Only live listings can be promoted.', 'drafts cannot be promoted');
select throws_ok(format('select public.promote_listing(%L)', pg_temp.id('free')),
  '22023', 'Listings under $1 can''t be promoted.', 'free listings cannot be promoted');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a3');
select throws_ok(format('select * from public.promotion_quote(%L)', pg_temp.id('lamp')),
  'P0002', 'Listing not found.', 'classmates cannot quote someone else''s listing');
select throws_ok(format('select public.promote_listing(%L)', pg_temp.id('lamp')),
  'P0002', 'Listing not found.', 'or promote it');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a1');
insert into ids select 'promo_lamp', public.promote_listing(pg_temp.id('lamp'));
insert into ids select 'promo_tutor', public.promote_listing(pg_temp.id('tutor'));
insert into ids select 'promo_rug', public.promote_listing(pg_temp.id('rug'));
reset role;
select is((select row(status, rate_bps, seller_id, campus_id)::text from pg_temp.promotion(pg_temp.id('lamp'))),
  row('active'::public.promotion_status, 800, 'd0000000-0000-4000-8000-0000000006a1'::uuid,
      'c0000000-0000-4000-8000-00000000006a'::uuid)::text,
  'a seller promotes a live listing at the campus''s promotion fee');
select ok((select ends_at - starts_at = interval '7 days' from pg_temp.promotion(pg_temp.id('lamp'))),
  'for 7 days');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a1');
select throws_ok(format('select public.promote_listing(%L)', pg_temp.id('lamp')),
  '22023', 'This listing is already promoted.', 'a listing has one promotion at a time');
select is((select count(*)::integer from public.promotions), 3, 'sellers see their own promotions');
select throws_ok($$ update public.promotions set impressions = 1000 $$, '42501', null,
  'but cannot change their numbers');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a3');
select is((select count(*)::integer from public.promotions), 0,
  'classmates cannot see promotions, their rate or their numbers');
select throws_ok(format($$ insert into public.promotions (campus_id, listing_id, seller_id, rate_bps, ends_at)
                          values ('c0000000-0000-4000-8000-00000000006a', %L, 'd0000000-0000-4000-8000-0000000006a3', 0, now() + interval '1 day') $$,
                        pg_temp.id('plain')),
  '42501', null, 'or make one without the function');

-- At most 10 at a time.
reset role;
select pg_temp.listing('busy_' || n, 'd0000000-0000-4000-8000-0000000006a4', 'Busy listing ' || n)
  from generate_series(1, 11) as n;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a4');
select lives_ok(format($$ select public.promote_listing(id) from ids where name in (%s) $$,
                       (select string_agg(quote_literal('busy_' || n), ', ') from generate_series(1, 10) as n)),
  'a seller can run 10 promotions');
select throws_ok(format('select public.promote_listing(%L)', pg_temp.id('busy_11')),
  '22023', 'You can promote up to 10 listings at a time.', 'but not 11');
reset role;

-- Placement ------------------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a3');
select is((select array_agg(title order by title) from public.promoted_listings(p_kind => 'item', p_query => 'desk')),
  array['Desk lamp'], 'classmates get promoted listings matching their search');
select is((select array_agg(title order by title) from public.promoted_listings(p_query => 'lamb')),
  array['Desk lamp'], 'with the same typo tolerance as search');
select is((select array_agg(title order by title) from public.promoted_listings(p_kind => 'service')),
  array['Calculus tutoring'], 'and the same filters');
select is((select count(*)::integer from public.promoted_listings(p_query => 'sofa')), 0,
  'nothing when nothing promoted matches');
select is((select count(*)::integer from public.promoted_listings(p_max_price_cents => 2000)), 0,
  'price filters apply');
select is((select count(*)::integer from public.promoted_listings(p_kind => 'item', p_limit => 100)), 12,
  'every promoted item on the campus, at most 24');
select is((select count(*)::integer from public.promoted_listings(p_limit => 5)), 5, 'or as many as asked');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000006b1');
select is((select count(*)::integer from public.promoted_listings()), 0,
  'students on another campus never see them');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a4');
select public.block_user('d0000000-0000-4000-8000-0000000006a1');
select is((select count(*)::integer from public.promoted_listings(p_query => 'desk')), 0,
  'nor do students who blocked the seller');
reset role;

-- Views and clicks -----------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a3');
select public.record_promotion_activity(array[pg_temp.id('lamp'), pg_temp.id('plain')], array[]::uuid[]);
select public.record_promotion_activity(array[pg_temp.id('lamp')], array[pg_temp.id('lamp')]);
select public.record_promotion_activity(array[pg_temp.id('lamp')], array[pg_temp.id('lamp')]);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a2');
select public.record_promotion_activity(array[pg_temp.id('lamp')], null);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a1');
select public.record_promotion_activity(array[pg_temp.id('lamp')], array[pg_temp.id('lamp')]);
reset role;
select is((select row(impressions, clicks)::text from pg_temp.promotion(pg_temp.id('lamp'))), row(2, 1)::text,
  'each classmate counts once a day, and the seller not at all');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a3');
select throws_ok(format('select public.record_promotion_activity(%L::uuid[])',
                        (select array_agg(gen_random_uuid()) from generate_series(1, 51))),
  '22023', 'Send at most 50 listings at a time.', 'counts come in batches of 50');
select throws_ok('select * from private.promotion_views', '42501', null,
  'nobody can read who saw what');
reset role;

insert into private.promotion_views (promotion_id, viewer_id, kind, day)
values (pg_temp.id('promo_lamp'), gen_random_uuid(), 'impression', current_date - 3);
select private.end_promotions();
select is((select count(*)::integer from private.promotion_views where day < current_date - 1), 0,
  'and who saw what is deleted after a day');

-- Orders opened during a promotion pay its fee -------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a2');
select is((select total_cents from public.quote_checkout(pg_temp.id('lamp'))), 2724,
  'the buyer pays the same for a promoted listing');
insert into ids select 'o_lamp', public.create_order(pg_temp.id('lamp'));
select is((select row(promo_fee_cents, seller_payout_cents, promotion_id)::text
             from public.orders where id = pg_temp.id('o_lamp')),
  row(200, 2300, pg_temp.id('promo_lamp'))::text,
  'an order opened during the promotion takes 8% from the seller''s share');
reset role;
select is((select status from pg_temp.promotion(pg_temp.id('lamp'))), 'active'::public.promotion_status,
  'the promotion keeps running while the listing is reserved');

select public.mark_order_paid(pg_temp.id('o_lamp'), 'pi_promo_lamp', 'ch_promo_lamp', 2724);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a1');
select public.confirm_handoff(pg_temp.id('o_lamp'), pg_temp.code(pg_temp.id('o_lamp')));
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a2');
select public.confirm_received(pg_temp.id('o_lamp'));
reset role;
insert into public.seller_accounts (user_id, stripe_account_id, transfers_enabled, payouts_enabled)
values ('d0000000-0000-4000-8000-0000000006a1', 'acct_promo_seller', true, true);
select is((select amount_cents from public.pending_stripe_actions(pg_temp.id('o_lamp')) where action = 'transfer'),
  2300, 'the seller is sent the price minus the promotion fee');
select public.record_transfer(pg_temp.id('o_lamp'), 'tr_promo_lamp');
select is((select array_agg(row(kind, amount_cents)::text order by id) from public.ledger_entries
            where order_id = pg_temp.id('o_lamp')),
  array[row('charge'::public.ledger_kind, 2724)::text, row('transfer'::public.ledger_kind, -2300)::text],
  'the ledger shows the fee kept: $27.24 in, $23 out');
select is((select row(status, ended_at is not null)::text from pg_temp.promotion(pg_temp.id('lamp'))),
  row('ended'::public.promotion_status, true)::text, 'and the promotion ends when the listing sells');

-- The fee in force when the promotion started applies, even after the campus changes it.
insert into public.fee_schedules (campus_id, buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours, effective_from)
values ('c0000000-0000-4000-8000-00000000006a', 500, 99, 1500, 48, now());
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a2');
insert into ids select 'conv_chair', public.start_conversation(pg_temp.id('chair'));
insert into ids select 'offer_chair', public.make_offer(pg_temp.id('conv_chair'), 3000);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a1');
insert into ids select 'promo_chair', public.promote_listing(pg_temp.id('chair'));
select public.respond_to_offer(pg_temp.id('offer_chair'), 'accept');
reset role;
select is((select row(item_cents, promo_fee_cents, promotion_id)::text from public.orders
            where offer_id = pg_temp.id('offer_chair')),
  row(3000, 450, pg_temp.id('promo_chair'))::text,
  'an accepted offer pays the promotion''s rate on the agreed price');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a2');
insert into ids select 'o_rug', public.create_order(pg_temp.id('rug'));
reset role;
select is((select promo_fee_cents from public.orders where id = pg_temp.id('o_rug')), 240,
  'a promotion started before a fee change keeps its rate (8% of $30)');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a2');
insert into ids select 'o_plain', public.create_order(pg_temp.id('plain'));
reset role;
select is((select row(promo_fee_cents, promotion_id, seller_payout_cents)::text from public.orders
            where id = pg_temp.id('o_plain')),
  row(0, null::uuid, 1500)::text, 'listings that are not promoted pay no promotion fee');

-- Stopping and ending ----------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a3');
select throws_ok(format('select public.stop_promotion(%L)', pg_temp.id('tutor')),
  '22023', 'This listing isn''t promoted.', 'only the seller can stop a promotion');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a1');
select lives_ok(format('select public.stop_promotion(%L)', pg_temp.id('tutor')), 'a seller stops a promotion early');
select throws_ok(format('select public.stop_promotion(%L)', pg_temp.id('tutor')),
  '22023', 'This listing isn''t promoted.', 'once');
reset role;
select is((select status from pg_temp.promotion(pg_temp.id('tutor'))), 'stopped'::public.promotion_status,
  'it is marked stopped');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a3');
select is((select count(*)::integer from public.promoted_listings(p_kind => 'service')), 0,
  'and leaves the feed');
insert into ids select 'conv_tutor', public.start_conversation(pg_temp.id('tutor'));
insert into ids select 'offer_tutor', public.make_offer(pg_temp.id('conv_tutor'), 3000, 1,
  array[date_trunc('hour', now()) + interval '2 days']);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a1');
select public.respond_to_offer(pg_temp.id('offer_tutor'), 'accept',
  p_accepted_time => date_trunc('hour', now()) + interval '2 days');
reset role;
select is((select promo_fee_cents from public.orders where offer_id = pg_temp.id('offer_tutor')), 0,
  'bookings after it stopped pay no fee');

-- A listing that stops being live ends its promotion.
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a4');
update public.listings set status = 'archived' where id = pg_temp.id('busy_1');
reset role;
select is((select status from pg_temp.promotion(pg_temp.id('busy_1'))), 'ended'::public.promotion_status,
  'archiving a listing ends its promotion');
update public.listings
   set status_before_removal = status, status = 'removed', removed_at = now(),
       removed_reason = 'Testing.', removal_kind = 'moderation'
 where id = pg_temp.id('busy_2');
select is((select status from pg_temp.promotion(pg_temp.id('busy_2'))), 'ended'::public.promotion_status,
  'so does a takedown');

-- After 7 days the promotion ends and the seller hears how it went.
update public.promotions
   set starts_at = now() - interval '8 days', ends_at = now() - interval '1 day', impressions = 41, clicks = 1
 where id = pg_temp.id('promo_rug');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a3');
select is((select count(*)::integer from public.promoted_listings(p_query => 'rug')), 0,
  'a promotion past its end leaves the feed at once');
reset role;
select ok(private.end_promotions() >= 1, 'the job ends promotions whose time is up');
select is((select row(status, ended_at = ends_at)::text from pg_temp.promotion(pg_temp.id('rug'))),
  row('ended'::public.promotion_status, true)::text, 'as of their end');
select is((select body from public.notifications
            where user_id = 'd0000000-0000-4000-8000-0000000006a1' and kind = 'promotion_ended'
            order by created_at desc limit 1),
  'Your promotion of "Blue rug" ended. Classmates saw it 41 times and opened it once. Promote it again from the listing.',
  'and tells the seller how it did');
select is((select data ->> 'listing_id' from public.notifications
            where user_id = 'd0000000-0000-4000-8000-0000000006a1' and kind = 'promotion_ended' limit 1),
  pg_temp.id('rug')::text, 'the notification opens the listing');
select is((select count(*)::integer from public.notifications
            where user_id = 'd0000000-0000-4000-8000-0000000006a1' and kind = 'promotion_ended'), 1,
  'stopped, sold and archived promotions don''t send one');
select is((select count(*)::integer from cron.job where jobname = 'end-promotions'), 1,
  'the job runs on a schedule');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000006a1');
select lives_ok(format('select public.promote_listing(%L)', pg_temp.id('tutor')),
  'a listing can be promoted again once its promotion is over');
reset role;

select * from finish();
rollback;
