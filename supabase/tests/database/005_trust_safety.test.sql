-- Trust and safety: prohibited-item screening, rate limits, the reports queue, listing and
-- message removal, suspensions and bans, handoff holds, dispute decisions and refunds,
-- account deletion, fees and campuses, and what staff can read.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (inserted as the test runner, which bypasses RLS) ------------------------------
insert into public.campuses (id, name, slug, email_domains, timezone) values
  ('c0000000-0000-4000-8000-00000000005a', 'Safety College A', 'safety-a', '{safety-a.edu}', 'America/New_York'),
  ('c0000000-0000-4000-8000-00000000005b', 'Safety College B', 'safety-b', '{safety-b.edu}', 'America/New_York');
insert into public.fee_schedules (campus_id, buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours, effective_from)
values ('c0000000-0000-4000-8000-00000000005a', 500, 99, 800, 48, now() - interval '1 day');
insert into public.signup_allowlist (email, role) values
  ('mod@staff-test.dev', 'moderator'),
  ('boss@staff-test.dev', 'admin');

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-0000000005a1', 'seller@safety-a.edu'),
  ('d0000000-0000-4000-8000-0000000005a2', 'buyer@safety-a.edu'),
  ('d0000000-0000-4000-8000-0000000005a3', 'reporter@safety-a.edu'),
  ('d0000000-0000-4000-8000-0000000005a4', 'spammer@safety-a.edu'),
  ('d0000000-0000-4000-8000-0000000005a5', 'leaver@safety-a.edu'),
  ('d0000000-0000-4000-8000-0000000005a6', 'bulk@safety-a.edu'),
  ('d0000000-0000-4000-8000-0000000005a7', 'hoarder@safety-a.edu'),
  ('d0000000-0000-4000-8000-0000000005a8', 'chatty@safety-a.edu'),
  ('d0000000-0000-4000-8000-0000000005b1', 'other@safety-b.edu'),
  ('d0000000-0000-4000-8000-0000000005f1', 'mod@staff-test.dev'),
  ('d0000000-0000-4000-8000-0000000005f2', 'boss@staff-test.dev');

update public.profiles as p
   set onboarded_at = now(), username = v.username, display_name = v.name
  from (values
    ('d0000000-0000-4000-8000-0000000005a1'::uuid, 'safe_seller', 'Sasha Seller'),
    ('d0000000-0000-4000-8000-0000000005a2'::uuid, 'safe_buyer', 'Blair Buyer'),
    ('d0000000-0000-4000-8000-0000000005a3'::uuid, 'safe_reporter', 'Remy Reporter'),
    ('d0000000-0000-4000-8000-0000000005a4'::uuid, 'safe_spammer', 'Spencer Spammer'),
    ('d0000000-0000-4000-8000-0000000005a5'::uuid, 'safe_leaver', 'Lee Leaver'),
    ('d0000000-0000-4000-8000-0000000005a6'::uuid, 'safe_bulk', 'Bo Bulk'),
    ('d0000000-0000-4000-8000-0000000005a7'::uuid, 'safe_hoarder', 'Hal Hoarder'),
    ('d0000000-0000-4000-8000-0000000005a8'::uuid, 'safe_chatty', 'Chris Chatty'),
    ('d0000000-0000-4000-8000-0000000005b1'::uuid, 'safe_other', 'Oz Other'),
    ('d0000000-0000-4000-8000-0000000005f1'::uuid, 'safe_mod', 'Mo Moderator'),
    ('d0000000-0000-4000-8000-0000000005f2'::uuid, 'safe_boss', 'Ada Admin')
  ) as v (id, username, name)
 where p.id = v.id;

create temp table people as
  select id, campus_id, role from public.profiles where id::text like 'd0000000-0000-4000-8000-0000000005%';
grant select on people to authenticated;

-- Acts as a user, with the claims the token hook gives them.
create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', p_user, 'role', 'authenticated',
    'app_role', (select role from people where id = p_user),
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

-- A listing, inserted as the test runner (so items need no photo).
create function pg_temp.listing(
  p_name text, p_seller uuid, p_title text, p_description text default '',
  p_kind text default 'item', p_status text default 'active', p_price integer default 2500,
  p_quantity integer default 1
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
    p_title, p_description, p_price,
    (case when p_kind = 'item' then 'each' else 'session' end)::public.price_unit,
    (case when p_kind = 'item' then 'good' end)::public.item_condition,
    case when p_kind = 'item' then p_quantity else 1 end,
    case when p_kind = 'service' then 60 end,
    true, p_status::public.listing_status)
  returning id into v_id;
  if p_name is not null then
    insert into ids values (p_name, v_id);
  end if;
  return v_id;
end;
$$;

-- An order the buyer has paid for (as Stripe's webhook would record it).
create function pg_temp.paid_order(p_name text, p_buyer uuid, p_listing uuid) returns uuid
language plpgsql as $$
declare
  v_id uuid;
begin
  perform pg_temp.act_as(p_buyer);
  v_id := public.create_order(p_listing);
  reset role;
  perform public.mark_order_paid(v_id, 'pi_' || p_name, 'ch_' || p_name,
    (select total_cents from public.orders where id = v_id));
  insert into ids values (p_name, v_id);
  return v_id;
end;
$$;

-- Hands the order over with the buyer's code.
create function pg_temp.hand_off(p_order uuid) returns void
language plpgsql as $$
begin
  perform pg_temp.act_as((select seller_id from public.orders where id = p_order));
  perform public.confirm_handoff(p_order, pg_temp.code(p_order));
  reset role;
end;
$$;

create function pg_temp.notified(p_user uuid, p_kind text) returns integer
language sql security definer as $$
  select count(*)::integer from public.notifications where user_id = p_user and kind::text = p_kind
$$;

-- Enum values and seeds ------------------------------------------------------------------
select ok('removed' = any (enum_range(null::public.listing_status)::text[]), 'listings can be removed');
select ok(array['listing_removed', 'listing_restored', 'report_resolved', 'account_status',
                'dispute_resolved', 'handoff_unlocked'] <@ enum_range(null::public.notification_kind)::text[],
  'there are notifications for moderation and dispute decisions');
select cmp_ok((select count(*)::integer from public.prohibited_terms where is_active), '>=', 20,
  'the prohibited-item list is seeded');
select throws_ok($$ insert into public.prohibited_terms (category, pattern) values ('other', '(unclosed') $$,
  '22023', 'That pattern isn''t a valid regular expression.', 'broken patterns are refused');

-- Screening ------------------------------------------------------------------------------
select pg_temp.listing('fridge', 'd0000000-0000-4000-8000-0000000005a1', 'Mini fridge', 'Works great, fits under a desk.');
select pg_temp.listing('pills', 'd0000000-0000-4000-8000-0000000005a1', 'Study aid', 'Adderall 20mg, ten left.');
select pg_temp.listing('glasses', 'd0000000-0000-4000-8000-0000000005a1', 'Wine glasses', 'Set of four wine glasses.');
select pg_temp.listing('massager', 'd0000000-0000-4000-8000-0000000005a1', 'Massage gun', 'Barely used massage gun.');
select pg_temp.listing('photos', 'd0000000-0000-4000-8000-0000000005a1', 'Passport photos', 'Passport photos in 10 minutes.', 'service');
select pg_temp.listing('vodka', 'd0000000-0000-4000-8000-0000000005a1', 'Party supplies', 'Two bottles of vodka.', 'item', 'draft');
select pg_temp.listing('essay', 'd0000000-0000-4000-8000-0000000005a1', 'Essay help', 'I will write your essay overnight.', 'service');

select is((select count(*)::integer from public.listing_flags
            where listing_id in (pg_temp.id('fridge'), pg_temp.id('glasses'), pg_temp.id('massager'), pg_temp.id('photos'))),
  0, 'everyday listings are not flagged (wine glasses, massage guns, passport photos)');
select is((select row(categories, matches, status)::text from public.listing_flags where listing_id = pg_temp.id('pills')),
  row('{prescription_drugs}'::text[], '{adderall}'::text[], 'open')::text,
  'a listing mentioning a prescription drug is flagged for review');
select is((select categories from public.listing_flags where listing_id = pg_temp.id('essay')),
  '{academic_dishonesty}'::text[], 'so is an offer to write essays');
select is((select status from public.listings where id = pg_temp.id('pills')), 'active'::public.listing_status,
  'flagged listings stay up until a moderator decides');
select is((select count(*)::integer from public.listing_flags where listing_id = pg_temp.id('vodka')), 0,
  'drafts are not screened');
update public.listings set status = 'active' where id = pg_temp.id('vodka');
select is((select categories from public.listing_flags where listing_id = pg_temp.id('vodka')),
  '{alcohol}'::text[], 'they are screened when they go live');
update public.listings set description = 'Two bottles of vodka and a keg.' where id = pg_temp.id('vodka');
select is((select row(count(*), max(array_to_string(matches, ',')))::text from public.listing_flags
            where listing_id = pg_temp.id('vodka')),
  row(1, 'keg,vodka')::text, 'editing a flagged listing updates its one open flag');

-- Rate limits ----------------------------------------------------------------------------
-- 30 messages a minute.
insert into public.conversations (campus_id, listing_id, buyer_id, seller_id)
values ('c0000000-0000-4000-8000-00000000005a', pg_temp.id('fridge'),
        'd0000000-0000-4000-8000-0000000005a4', 'd0000000-0000-4000-8000-0000000005a1')
returning id as spam_chat \gset
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a4');
do $$
begin
  for i in 1..30 loop
    insert into public.messages (conversation_id, body)
    select id, 'Message ' || i from public.conversations
     where buyer_id = 'd0000000-0000-4000-8000-0000000005a4';
  end loop;
end;
$$;
select throws_ok(format($$ insert into public.messages (conversation_id, body) values (%L, 'One more') $$, :'spam_chat'),
  'P0001', 'You''re sending messages too fast. Wait a moment, then try again.',
  'the 31st message in a minute is refused');
reset role;
select lives_ok(format($$ insert into public.messages (conversation_id, sender_id, kind, body, meta)
                          values (%L, null, 'system', 'Order update', '{"event": "x"}') $$, :'spam_chat'),
  'notices written by functions are not limited');

-- 30 offers an hour.
insert into public.offers (conversation_id, listing_id, created_by, amount_cents, status)
select :'spam_chat', pg_temp.id('fridge'), 'd0000000-0000-4000-8000-0000000005a4', 2000, 'declined'
  from generate_series(1, 30);
select throws_ok(format($$ insert into public.offers (conversation_id, listing_id, created_by, amount_cents)
                          values (%L, %L, 'd0000000-0000-4000-8000-0000000005a4', 2000) $$,
                        :'spam_chat', pg_temp.id('fridge')),
  'P0001', 'You''ve made a lot of offers in the last hour. Try again later.', 'the 31st offer in an hour is refused');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a4');
select throws_ok(format($$ select public.make_offer(%L, 2000) $$, :'spam_chat'),
  'P0001', 'You''ve made a lot of offers in the last hour. Try again later.', 'including through make_offer');
reset role;

-- 20 listings going live a day, 50 created.
select pg_temp.listing(null, 'd0000000-0000-4000-8000-0000000005a4', 'Spam listing ' || n, '', 'service')
  from generate_series(1, 20) as n;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a4');
select throws_ok($$ insert into public.listings (kind, category_id, title, price_cents, price_unit, duration_minutes, status)
                    select 'service', id, 'One more tutoring', 2000, 'session', 60, 'active'
                      from public.categories where slug = 'tutoring' $$,
  'P0001', 'You''ve posted a lot of listings today. Try again tomorrow.', 'the 21st listing to go live in a day is refused');
insert into public.listings (kind, category_id, title, price_cents, price_unit, duration_minutes, status)
select 'service', id, 'Saved for later', 2000, 'session', 60, 'draft'
  from public.categories where slug = 'tutoring'
returning id as spam_draft \gset
select throws_ok(format($$ update public.listings set status = 'active' where id = %L $$, :'spam_draft'),
  'P0001', 'You''ve posted a lot of listings today. Try again tomorrow.', 'and so is publishing a draft');
update public.listings set status = 'archived' where id = (
  select id from public.listings where seller_id = 'd0000000-0000-4000-8000-0000000005a4' and status = 'active' limit 1)
returning id as relist_id \gset
select lives_ok(format($$ update public.listings set status = 'active' where id = %L $$, :'relist_id'),
  'relisting does not count as posting');
reset role;

select pg_temp.listing(null, 'd0000000-0000-4000-8000-0000000005a6', 'Bulk item ' || n)
  from generate_series(1, 55) as n;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a6');
select throws_ok($$ insert into public.listings (kind, category_id, title, price_cents, price_unit, condition, status)
                    select 'item', id, 'Yet another chair', 2000, 'each', 'good', 'draft'
                      from public.categories where slug = 'furniture' $$,
  'P0001', 'You''ve made a lot of listings today. Try again tomorrow.', 'the 51st listing in a day is refused');
reset role;

-- 50 new chats a day, and 1,000 messages.
insert into public.conversations (campus_id, listing_id, buyer_id, seller_id)
select 'c0000000-0000-4000-8000-00000000005a', id, 'd0000000-0000-4000-8000-0000000005a8', seller_id
  from public.listings where seller_id = 'd0000000-0000-4000-8000-0000000005a6'
 order by title limit 50;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a8');
select throws_ok(format($$ select public.start_conversation(%L) $$,
                        (select id from public.listings
                          where seller_id = 'd0000000-0000-4000-8000-0000000005a6'
                            and id not in (select listing_id from public.conversations
                                            where buyer_id = 'd0000000-0000-4000-8000-0000000005a8')
                          limit 1)),
  'P0001', 'You''ve started a lot of chats today. Try again tomorrow.', 'the 51st new chat in a day is refused');
reset role;
insert into public.messages (conversation_id, sender_id, body, created_at)
select (select id from public.conversations where buyer_id = 'd0000000-0000-4000-8000-0000000005a8' limit 1),
       'd0000000-0000-4000-8000-0000000005a8', 'Hello ' || n, now() - interval '2 hours'
  from generate_series(1, 1000) as n;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a8');
select throws_ok(format($$ insert into public.messages (conversation_id, body) values (%L, 'Hi') $$,
                        (select id from public.conversations where buyer_id = 'd0000000-0000-4000-8000-0000000005a8' limit 1)),
  'P0001', 'You''ve sent a lot of messages today. Try again tomorrow.', 'the 1,001st message in a day is refused');
reset role;

-- 5 unpaid orders at a time, however they were opened (Buy now alone stops at 3).
select pg_temp.listing('hold' || n, 'd0000000-0000-4000-8000-0000000005a1', 'Hold item ' || n)
  from generate_series(1, 6) as n;
create function pg_temp.hold(p_listing uuid) returns void
language sql as $$
  insert into public.orders (campus_id, listing_id, buyer_id, seller_id, kind, title, quantity,
                             item_cents, buyer_fee_cents, protection_hours, payment_due_at)
  select campus_id, id, 'd0000000-0000-4000-8000-0000000005a7', seller_id, kind, title, 1,
         price_cents, 224, 48, now() + interval '12 hours'
    from public.listings where id = p_listing
$$;
select pg_temp.hold(pg_temp.id('hold' || n)) from generate_series(1, 5) as n;
select throws_ok(format('select pg_temp.hold(%L)', pg_temp.id('hold6')),
  '22023', 'You have 5 orders waiting for payment. Pay for or cancel one first.',
  'a buyer can hold five items at a time');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a7');
select throws_ok(format('select public.create_order(%L)', pg_temp.id('hold6')),
  '22023', 'Finish or cancel your other checkouts first.', 'and Buy now says so its own way');
reset role;

-- Reports and what staff can read --------------------------------------------------------
insert into public.conversations (campus_id, listing_id, buyer_id, seller_id)
values ('c0000000-0000-4000-8000-00000000005a', pg_temp.id('fridge'),
        'd0000000-0000-4000-8000-0000000005a3', 'd0000000-0000-4000-8000-0000000005a1')
returning id as report_chat \gset
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a1');
insert into public.messages (conversation_id, body) values (:'report_chat', 'Just pay me on Venmo, you idiot.')
returning id as rude_message \gset
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a3');
insert into ids
select 'r_pills', public.report_content('prohibited', 'Selling pills.', p_listing_id => pg_temp.id('pills'));
insert into ids
select 'r_message', public.report_content('harassment', null, p_message_id => :'rude_message');
insert into ids
select 'r_user', public.report_content('scam', 'Asked to pay off the app.', p_user_id => 'd0000000-0000-4000-8000-0000000005a1');
select is_empty($$ select * from public.reports $$, 'students cannot read reports');
select is_empty($$ select * from public.listing_flags $$, 'or flags');
select is_empty($$ select * from public.moderation_actions $$, 'or the moderation log');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select is((select count(*)::integer from public.reports where id in (pg_temp.id('r_pills'), pg_temp.id('r_message'), pg_temp.id('r_user'))),
  3, 'moderators see reports');
select is((select count(*)::integer from public.listing_flags where listing_id = pg_temp.id('pills')), 1,
  'and flagged listings');
select is((select body from public.messages where id = :'rude_message'), 'Just pay me on Venmo, you idiot.',
  'moderators can read a reported conversation');
select is_empty(format($$ select * from public.messages where conversation_id = %L $$, :'spam_chat'),
  'but not conversations nobody reported');
select is((select count(*)::integer from public.listings where id = pg_temp.id('vodka')), 1,
  'staff see listings on every campus');
reset role;

-- Moderating listings --------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a3');
select throws_ok(format($$ select public.staff_moderate_listing(%L, 'remove', 'No.') $$, pg_temp.id('pills')),
  '42501', 'Only Cirqlu staff can do this.', 'students cannot moderate');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select throws_ok(format($$ select public.staff_moderate_listing(%L, 'remove') $$, pg_temp.id('pills')),
  '22023', 'Say why it''s coming down. The seller sees this.', 'removing a listing needs a reason');
select is(public.staff_moderate_listing(pg_temp.id('pills'), 'remove', 'Prescription drugs aren''t allowed.',
                                        pg_temp.id('r_pills')),
  'removed'::public.listing_status, 'a moderator takes the listing down');
reset role;
select is((select row(status, status_before_removal, removal_kind, removed_reason, removed_at is not null)::text
             from public.listings where id = pg_temp.id('pills')),
  row('removed'::public.listing_status, 'active'::public.listing_status, 'moderation',
      'Prescription drugs aren''t allowed.', true)::text,
  'the listing remembers why and what it was');
select is((select row(status, resolved_by, resolution_note)::text from public.reports where id = pg_temp.id('r_pills')),
  row('resolved'::public.report_status, 'd0000000-0000-4000-8000-0000000005f1'::uuid,
      'Prescription drugs aren''t allowed.')::text,
  'the report is resolved');
select is((select status from public.listing_flags where listing_id = pg_temp.id('pills')), 'removed',
  'and so is the flag');
select is(pg_temp.notified('d0000000-0000-4000-8000-0000000005a1', 'listing_removed'), 1, 'the seller is told why');
select is(pg_temp.notified('d0000000-0000-4000-8000-0000000005a3', 'report_resolved'), 1, 'the reporter is thanked');
select is((select count(*)::integer from public.moderation_actions
            where action = 'remove_listing' and listing_id = pg_temp.id('pills')
              and actor_id = 'd0000000-0000-4000-8000-0000000005f1'),
  1, 'the removal is logged');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a1');
select is((select row(status, removed_reason)::text from public.listings where id = pg_temp.id('pills')),
  row('removed'::public.listing_status, 'Prescription drugs aren''t allowed.')::text,
  'the seller still sees their removed listing and why');
select throws_ok(format($$ update public.listings set title = 'Vitamins' where id = %L $$, pg_temp.id('pills')),
  '42501', 'Cirqlu took this listing down, so it can''t be changed.', 'but cannot edit it');
select throws_ok(format($$ update public.listings set status = 'active' where id = %L $$, pg_temp.id('pills')),
  '42501', 'Cirqlu took this listing down, so it can''t be changed.', 'or put it back up');
delete from public.listings where id = pg_temp.id('pills');
select is((select count(*)::integer from public.listings where id = pg_temp.id('pills')), 1, 'or delete it');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
select is_empty(format($$ select * from public.listings where id = %L $$, pg_temp.id('pills')),
  'classmates no longer see it');
reset role;

-- A listing with an unpaid order: the order ends and the item is put back first.
select pg_temp.listing('desk', 'd0000000-0000-4000-8000-0000000005a1', 'Standing desk');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
insert into ids select 'o_desk', public.create_order(pg_temp.id('desk'));
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select is(public.staff_moderate_listing(pg_temp.id('desk'), 'remove', 'Scam listing.'),
  'removed'::public.listing_status, 'a listing on hold can be taken down');
reset role;
select is((select row(status, cancel_reason)::text from public.orders where id = pg_temp.id('o_desk')),
  row('cancelled'::public.order_status, 'listing_removed')::text, 'its unpaid order is cancelled');
select is((select row(quantity, status_before_removal)::text from public.listings where id = pg_temp.id('desk')),
  row(1, 'active'::public.listing_status)::text, 'and the item is back in stock before it comes down');
select is(pg_temp.notified('d0000000-0000-4000-8000-0000000005a2', 'order_cancelled'), 1, 'the buyer is told');

-- A listing with a paid order can't come down until the order is settled.
select pg_temp.listing('lamp', 'd0000000-0000-4000-8000-0000000005a1', 'Desk lamp');
select pg_temp.paid_order('o_lamp', 'd0000000-0000-4000-8000-0000000005a2', pg_temp.id('lamp'));
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select throws_ok(format($$ select public.staff_moderate_listing(%L, 'remove', 'No.') $$, pg_temp.id('lamp')),
  '22023', 'This listing has paid orders. Refund or finish them first.', 'paid orders keep a listing up');

select is(public.staff_moderate_listing(pg_temp.id('pills'), 'restore'), 'active'::public.listing_status,
  'a moderator can put a listing back');
select is(pg_temp.notified('d0000000-0000-4000-8000-0000000005a1', 'listing_restored'), 1, 'and the seller hears');
select throws_ok(format($$ select public.staff_moderate_listing(%L, 'restore') $$, pg_temp.id('fridge')),
  '22023', 'Only listings a moderator took down can be restored.', 'only removed listings can be restored');
select is(public.staff_moderate_listing(pg_temp.id('essay'), 'clear_flag', 'Tutoring, not ghostwriting.'),
  'active'::public.listing_status, 'a moderator can clear a false alarm');
reset role;
select is((select status from public.listing_flags where listing_id = pg_temp.id('essay')), 'cleared',
  'the flag is cleared');
update public.listings set status = 'archived' where id = pg_temp.id('essay');
update public.listings set status = 'active' where id = pg_temp.id('essay');
select is((select count(*)::integer from public.listing_flags where listing_id = pg_temp.id('essay') and status = 'open'),
  0, 'relisting with the same words does not flag it again');
update public.listings set description = 'I will write your essay. Also selling answer keys.' where id = pg_temp.id('essay');
select is((select count(*)::integer from public.listing_flags where listing_id = pg_temp.id('essay') and status = 'open'),
  1, 'new words flag it again');

-- Messages -------------------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select lives_ok(format($$ select public.staff_remove_message(%L, 'Harassment.', %L) $$,
                       :'rude_message', pg_temp.id('r_message')),
  'a moderator removes a message');
select is((select row(kind, body, sender_id)::text from public.messages where id = :'rude_message'),
  row('system'::public.message_kind, 'This message was removed by Cirqlu.',
      'd0000000-0000-4000-8000-0000000005a1'::uuid)::text,
  'it becomes a notice in the chat');
select is((select data ->> 'body' from public.moderation_actions where message_id = :'rude_message'),
  'Just pay me on Venmo, you idiot.', 'the log keeps what it said');
select is((select last_message_preview from public.conversations where id = :'report_chat'), 'Message removed',
  'the inbox preview no longer shows it');
reset role;
select ok(exists (select 1 from realtime.messages
                   where topic = 'conversation:' || :'report_chat' and event = 'message'
                     and payload ->> 'kind' = 'system' and payload ->> 'id' = :'rude_message'),
  'the open chat is told to swap it');
select is(pg_temp.notified('d0000000-0000-4000-8000-0000000005a3', 'report_resolved'), 2,
  'the reporter is thanked again');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select lives_ok(format($$ select public.staff_close_report(%L, 'dismissed', 'Not a scam.') $$, pg_temp.id('r_user')),
  'a moderator can dismiss a report');
select throws_ok(format($$ select public.staff_close_report(%L, 'resolved') $$, pg_temp.id('r_user')),
  '22023', 'This report is already closed.', 'once');
reset role;
select is((select status from public.reports where id = pg_temp.id('r_user')), 'dismissed'::public.report_status,
  'the report is dismissed');
select is(pg_temp.notified('d0000000-0000-4000-8000-0000000005a3', 'report_resolved'), 2,
  'dismissed reports send no thanks');

-- Handoff holds --------------------------------------------------------------------------
update public.orders set handoff_attempts = 5, handoff_locked = true where id = pg_temp.id('o_lamp');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a1');
select throws_ok(format($$ select public.staff_unlock_handoff(%L) $$, pg_temp.id('o_lamp')),
  '42501', 'Only Cirqlu staff can do this.', 'sellers cannot unlock their own order');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select lives_ok(format($$ select public.staff_unlock_handoff(%L, 'Typo at the meetup.') $$, pg_temp.id('o_lamp')),
  'a moderator takes the order off hold');
reset role;
select is((select row(handoff_attempts, handoff_locked, handoff_due_at > now() + interval '23 hours')::text
             from public.orders where id = pg_temp.id('o_lamp')),
  row(0, false, true)::text, 'five more tries and at least a day to meet');
select is(pg_temp.notified('d0000000-0000-4000-8000-0000000005a1', 'handoff_unlocked')
          + pg_temp.notified('d0000000-0000-4000-8000-0000000005a2', 'handoff_unlocked'),
  2, 'both of them hear');

-- Disputes -------------------------------------------------------------------------------
insert into public.seller_accounts (user_id, stripe_account_id, details_submitted, transfers_enabled, payouts_enabled)
values ('d0000000-0000-4000-8000-0000000005a1', 'acct_safe_seller', true, true, true);

select pg_temp.hand_off(pg_temp.id('o_lamp'));
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
select public.open_dispute(pg_temp.id('o_lamp'), 'damaged', 'The lamp arrived with a cracked base.');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select throws_ok(format($$ select public.admin_resolve_dispute(%L, 'release', null, 'Fine.') $$, pg_temp.id('o_lamp')),
  '42501', 'Only admins can do this.', 'moderators cannot decide disputes');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f2');
select throws_ok(format($$ select public.admin_resolve_dispute(%L, 'release') $$, pg_temp.id('o_lamp')),
  '22023', 'Write a note on the decision.', 'decisions need a note');
select throws_ok(format($$ select public.admin_resolve_dispute(%L, 'partial_refund', 2500, 'Half.') $$, pg_temp.id('o_lamp')),
  '22023', 'A partial refund is from $0.01 to $24.99.', 'a partial refund is less than the seller''s share');
select throws_ok(format($$ select public.admin_resolve_dispute(%L, 'keep', null, 'Hmm.') $$, pg_temp.id('o_lamp')),
  '22023', 'Choose refund, partial refund or release.', 'only the three decisions exist');
select is(public.admin_resolve_dispute(pg_temp.id('o_lamp'), 'partial_refund', 1000, 'Cracked base, still works.'),
  'released'::public.order_status, 'an admin decides on a partial refund');
reset role;
select is((select row(status, refund_cents, seller_refund_cents, seller_payout_cents, total_cents)::text
             from public.orders where id = pg_temp.id('o_lamp')),
  row('released'::public.order_status, 1000, 1000, 1500, 2724)::text,
  'the buyer gets $10 back from the seller''s share; Cirqlu keeps its fee');
select is((select row(status, resolution, resolution_note, resolved_by)::text from public.disputes
            where order_id = pg_temp.id('o_lamp')),
  row('resolved', 'partial_refund', 'Cracked base, still works.', 'd0000000-0000-4000-8000-0000000005f2'::uuid)::text,
  'the dispute records the decision');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
select is((select row(resolution, resolution_note)::text from public.disputes
            where order_id = pg_temp.id('o_lamp')),
  row('partial_refund', 'Cracked base, still works.')::text, 'the buyer reads the decision and its note');
select throws_ok($$ select resolved_by from public.disputes $$,
  '42501', 'permission denied for table disputes', 'but not which staff member decided');
reset role;
select is((select array_agg(action || ':' || amount_cents order by action)
             from public.pending_stripe_actions(pg_temp.id('o_lamp'))),
  array['refund:1000', 'transfer:1500'], 'Stripe owes the buyer $10 and the seller $15');
select is(pg_temp.notified('d0000000-0000-4000-8000-0000000005a2', 'dispute_resolved'), 1, 'the buyer hears');
select is(pg_temp.notified('d0000000-0000-4000-8000-0000000005a1', 'order_released'), 1,
  'the seller is told what they get');
select is((select status from public.listings where id = pg_temp.id('lamp')), 'sold'::public.listing_status,
  'the lamp is sold');

set local role service_role;
select public.record_refund(pg_temp.id('o_lamp'), 're_lamp', 1000);
select public.record_refund(pg_temp.id('o_lamp'), 're_lamp', 1000);
select public.record_transfer(pg_temp.id('o_lamp'), 'tr_lamp');
reset role;
select is((select array_agg(kind || ':' || amount_cents order by kind) from public.ledger_entries
            where order_id = pg_temp.id('o_lamp')),
  array['charge:2724', 'refund:-1000', 'transfer:-1500'], 'the ledger balances: $27.24 in, $25 out');
select is((select count(*)::integer from public.pending_stripe_actions(pg_temp.id('o_lamp'))), 0,
  'nothing is left to do');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a1');
select is((select available_cents from public.my_earnings()), 1500, 'the seller can cash out $15');
reset role;

-- A full refund after a dispute.
select pg_temp.listing('chair', 'd0000000-0000-4000-8000-0000000005a1', 'Desk chair', '', 'item', 'active', 4000);
select pg_temp.paid_order('o_chair', 'd0000000-0000-4000-8000-0000000005a2', pg_temp.id('chair'));
select pg_temp.hand_off(pg_temp.id('o_chair'));
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
select public.open_dispute(pg_temp.id('o_chair'), 'not_as_described', 'It is a stool, not a chair.');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f2');
select is(public.admin_resolve_dispute(pg_temp.id('o_chair'), 'refund', null, 'Not as described.'),
  'refunded'::public.order_status, 'an admin refunds a disputed order in full');
reset role;
select is((select row(status, cancel_reason, refund_cents, seller_payout_cents)::text from public.orders
            where id = pg_temp.id('o_chair')),
  row('refunded'::public.order_status, 'dispute_refund', 4299, 4000)::text, 'the whole total goes back');
select is((select array_agg(action || ':' || amount_cents) from public.pending_stripe_actions(pg_temp.id('o_chair'))),
  array['refund:4299'], 'Stripe owes the buyer everything, and nothing goes to the seller');
select is((select status from public.listings where id = pg_temp.id('chair')), 'sold'::public.listing_status,
  'the item changed hands, so the listing is closed');

-- Releasing after a dispute.
select pg_temp.listing('mug', 'd0000000-0000-4000-8000-0000000005a1', 'Coffee mug', '', 'item', 'active', 1000);
select pg_temp.paid_order('o_mug', 'd0000000-0000-4000-8000-0000000005a2', pg_temp.id('mug'));
select pg_temp.hand_off(pg_temp.id('o_mug'));
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
select public.open_dispute(pg_temp.id('o_mug'), 'other', 'Seller was rude at the meetup.');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f2');
select is(public.admin_resolve_dispute(pg_temp.id('o_mug'), 'release', null, 'Item as described.'),
  'released'::public.order_status, 'an admin releases the payment');
reset role;
select is((select array_agg(action || ':' || amount_cents) from public.pending_stripe_actions(pg_temp.id('o_mug'))),
  array['transfer:1000'], 'the seller gets everything');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f2');
select throws_ok(format($$ select public.admin_resolve_dispute(%L, 'refund', null, 'Again.') $$, pg_temp.id('o_mug')),
  '22023', 'This order has no open dispute.', 'a dispute is decided once');
reset role;

-- Refunding a paid order.
select pg_temp.listing('bike', 'd0000000-0000-4000-8000-0000000005a1', 'Road bike', '', 'item', 'active', 20000);
select pg_temp.paid_order('o_bike', 'd0000000-0000-4000-8000-0000000005a2', pg_temp.id('bike'));
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select throws_ok(format($$ select public.admin_refund_order(%L, 'Stuck.') $$, pg_temp.id('o_bike')),
  '42501', 'Only admins can do this.', 'moderators cannot refund');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f2');
select throws_ok(format($$ select public.admin_refund_order(%L, 'Stuck.') $$, pg_temp.id('o_mug')),
  '22023', 'Only paid orders that aren''t finished can be refunded.', 'finished orders cannot be refunded');
select is(public.admin_refund_order(pg_temp.id('o_bike'), 'Seller never showed.'), 'refunded'::public.order_status,
  'an admin refunds a paid order');
reset role;
select is((select row(status, cancel_reason, refund_cents)::text from public.orders where id = pg_temp.id('o_bike')),
  row('refunded'::public.order_status, 'admin_refund', 21099)::text, 'everything goes back');
select is((select row(status, quantity)::text from public.listings where id = pg_temp.id('bike')),
  row('active'::public.listing_status, 1)::text, 'and the bike is for sale again');
select is((select array_agg(action || ':' || amount_cents) from public.pending_stripe_actions(pg_temp.id('o_bike'))),
  array['refund:21099'], 'Stripe owes the buyer the total');

-- Suspensions and bans -------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select throws_ok($$ select public.staff_set_account_status('d0000000-0000-4000-8000-0000000005a1', 'suspended') $$,
  '22023', 'Say why. The student sees this.', 'suspensions need a reason');
select throws_ok($$ select public.staff_set_account_status('d0000000-0000-4000-8000-0000000005a1', 'banned', 'Scams.') $$,
  '42501', 'Only admins can ban or unban accounts.', 'moderators cannot ban');
select throws_ok($$ select public.staff_set_account_status('d0000000-0000-4000-8000-0000000005f2', 'suspended', 'Hmm.') $$,
  '42501', 'Only admins can change staff accounts.', 'or touch staff accounts');
select throws_ok($$ select public.staff_set_account_status('d0000000-0000-4000-8000-0000000005f1', 'suspended', 'Hmm.') $$,
  '42501', 'You can''t change your own account.', 'or their own');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
insert into ids select 'o_fridge', public.create_order(pg_temp.id('fridge'));
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select lives_ok($$ select public.staff_set_account_status('d0000000-0000-4000-8000-0000000005a1', 'suspended',
                     'Asking buyers to pay off the app.') $$,
  'a moderator suspends a student');
reset role;
select is((select status from public.profiles where id = 'd0000000-0000-4000-8000-0000000005a1'),
  'suspended'::public.account_status, 'the account is suspended');
select is((select row(status, removal_kind)::text from public.listings where id = pg_temp.id('fridge')),
  row('removed'::public.listing_status, 'account')::text, 'their live listings come down');
select is((select removal_kind from public.listings where id = pg_temp.id('desk')), 'moderation',
  'listings a moderator removed stay that way');
select is((select row(status, cancel_reason)::text from public.orders where id = pg_temp.id('o_fridge')),
  row('cancelled'::public.order_status, 'account_closed')::text, 'their unpaid orders end');
select is(pg_temp.notified('d0000000-0000-4000-8000-0000000005a1', 'account_status'), 1, 'they are told');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a1');
select ok(not public.is_active_user(), 'they cannot change anything');
select is((select row(status, reason)::text from public.my_account_status()),
  row('suspended'::public.account_status, 'Asking buyers to pay off the app.')::text,
  'and see why');
select throws_ok(format($$ insert into public.messages (conversation_id, body) values (%L, 'Hello?') $$, :'report_chat'),
  '42501', null, 'suspended students cannot send messages');
select is((select count(*)::integer from public.messages where conversation_id = :'report_chat'), 1,
  'but can still read them');
reset role;
select ok(exists (select 1 from realtime.messages
                   where topic = 'user:d0000000-0000-4000-8000-0000000005a1' and event = 'account'),
  'the app hears about it at once');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select lives_ok($$ select public.staff_set_account_status('d0000000-0000-4000-8000-0000000005a1', 'active') $$,
  'a moderator reactivates the account');
reset role;
select is((select row(status, removal_kind, status_before_removal)::text from public.listings where id = pg_temp.id('fridge')),
  row('active'::public.listing_status, null::text, null::public.listing_status)::text,
  'listings that came down with the account go back up');
select is((select status from public.listings where id = pg_temp.id('desk')), 'removed'::public.listing_status,
  'the one a moderator removed stays down');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a1');
select is((select row(status, reason)::text from public.my_account_status()),
  row('active'::public.account_status, null::text)::text, 'active accounts show no reason');
reset role;

select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f2');
select lives_ok($$ select public.staff_set_account_status('d0000000-0000-4000-8000-0000000005a4', 'banned', 'Spam.') $$,
  'an admin bans a student');
reset role;
select is((select count(*)::integer from public.listings
            where seller_id = 'd0000000-0000-4000-8000-0000000005a4' and status = 'active'), 0,
  'a banned student''s listings come down');
select is(public.custom_access_token_hook(jsonb_build_object(
            'user_id', 'd0000000-0000-4000-8000-0000000005a4', 'claims', '{}'::jsonb)) -> 'error' ->> 'message',
  'This account has been banned.', 'and they get no new tokens');

-- Account deletion -----------------------------------------------------------------------
select pg_temp.listing('leaver_draft', 'd0000000-0000-4000-8000-0000000005a5', 'Half-written listing', '', 'item', 'draft');
select pg_temp.listing('leaver_quiet', 'd0000000-0000-4000-8000-0000000005a5', 'Nobody asked about this');
select pg_temp.listing('leaver_chat', 'd0000000-0000-4000-8000-0000000005a5', 'Bookshelf', '', 'item', 'active', 3000);
insert into public.listing_media (listing_id, path, thumb_path)
values (pg_temp.id('leaver_chat'), 'd0000000-0000-4000-8000-0000000005a5/shelf.jpg',
        'd0000000-0000-4000-8000-0000000005a5/shelf-thumb.jpg');
insert into public.conversations (campus_id, listing_id, buyer_id, seller_id)
values ('c0000000-0000-4000-8000-00000000005a', pg_temp.id('leaver_chat'),
        'd0000000-0000-4000-8000-0000000005a2', 'd0000000-0000-4000-8000-0000000005a5');
insert into public.shops (owner_id, name, slug) values ('d0000000-0000-4000-8000-0000000005a5', 'Lee''s Books', 'lees-books');
insert into public.favorites (user_id, listing_id) values ('d0000000-0000-4000-8000-0000000005a5', pg_temp.id('fridge'));
insert into public.push_tokens (user_id, token, platform)
values ('d0000000-0000-4000-8000-0000000005a5', 'ExponentPushToken[leaverdevice1]', 'ios');
insert into public.blocks (blocker_id, blocked_id)
values ('d0000000-0000-4000-8000-0000000005a5', 'd0000000-0000-4000-8000-0000000005a4');
select pg_temp.paid_order('o_leaver', 'd0000000-0000-4000-8000-0000000005a2', pg_temp.id('leaver_chat'));
select pg_temp.listing('leaver_lamp', 'd0000000-0000-4000-8000-0000000005a1', 'Floor lamp');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a5');
insert into ids select 'o_leaver_buy', public.create_order(pg_temp.id('leaver_lamp'));
select is(public.account_deletion_blockers(), array['You have an order in progress. Finish or cancel it first.'],
  'an order in progress stops a student from deleting their account');
reset role;
set local role service_role;
select throws_ok($$ select public.delete_account_data('d0000000-0000-4000-8000-0000000005a5') $$,
  '22023', 'You have an order in progress. Finish or cancel it first.', 'the deletion checks again');
reset role;

select pg_temp.hand_off(pg_temp.id('o_leaver'));
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
select public.confirm_received(pg_temp.id('o_leaver'));
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a5');
select is(public.account_deletion_blockers(), array['You have $30 in earnings. Cash it out first.'],
  'so do earnings that have not reached the bank');
reset role;
insert into public.cashouts (user_id, amount_cents, status)
values ('d0000000-0000-4000-8000-0000000005a5', 3000, 'paid');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a5');
select is(public.account_deletion_blockers(), '{}'::text[], 'once cashed out, nothing stops them');
select throws_ok($$ select public.delete_account_data('d0000000-0000-4000-8000-0000000005a5') $$,
  '42501', null, 'students cannot call the deletion directly');
reset role;

set local role service_role;
select lives_ok($$ select public.delete_account_data('d0000000-0000-4000-8000-0000000005a5') $$,
  'the account function deletes their data');
select lives_ok($$ select public.delete_account_data('d0000000-0000-4000-8000-0000000005a5') $$,
  'running it again does nothing');
reset role;
select is((select row(display_name, username, bio, avatar_path, deleted_at is not null)::text
             from public.profiles where id = 'd0000000-0000-4000-8000-0000000005a5'),
  row('Deleted user', null::text, null::text, null::text, true)::text, 'the profile is anonymized');
select is((select array_agg(id order by id) from public.listings where seller_id = 'd0000000-0000-4000-8000-0000000005a5'),
  array[pg_temp.id('leaver_chat')], 'listings nobody talked about are deleted');
select is((select row(status, photo_count, cover_thumb_path)::text from public.listings where id = pg_temp.id('leaver_chat')),
  row('sold'::public.listing_status, 0, null::text)::text, 'the sold bookshelf stays, without photos');
select is((select count(*)::integer from public.shops where owner_id = 'd0000000-0000-4000-8000-0000000005a5'), 0, 'the shop is gone');
select is((select count(*)::integer from public.favorites where user_id = 'd0000000-0000-4000-8000-0000000005a5')
          + (select count(*)::integer from public.push_tokens where user_id = 'd0000000-0000-4000-8000-0000000005a5')
          + (select count(*)::integer from public.blocks where blocker_id = 'd0000000-0000-4000-8000-0000000005a5')
          + (select count(*)::integer from public.notifications where user_id = 'd0000000-0000-4000-8000-0000000005a5'),
  0, 'so are their saved listings, devices, blocks and notifications');
select is((select row(status, cancel_reason)::text from public.orders where id = pg_temp.id('o_leaver_buy')),
  row('cancelled'::public.order_status, 'account_closed')::text, 'their unpaid order ends');
select is((select status from public.orders where id = pg_temp.id('o_leaver')), 'released'::public.order_status,
  'their finished sale stays on record');
select is(public.custom_access_token_hook(jsonb_build_object(
            'user_id', 'd0000000-0000-4000-8000-0000000005a5', 'claims', '{}'::jsonb)) -> 'error' ->> 'message',
  'This account was deleted.', 'deleted accounts get no tokens');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
select is((select other_display_name from public.my_orders(pg_temp.id('o_leaver'))), 'Deleted user',
  'their buyer sees a deleted user on the order');
reset role;

-- The account function then deletes their photos and their sign-in.
insert into storage.objects (bucket_id, name, owner_id) values
  ('avatars', 'd0000000-0000-4000-8000-0000000005a5/me.jpg', 'd0000000-0000-4000-8000-0000000005a5'),
  ('listing-media', 'd0000000-0000-4000-8000-0000000005a5/shelf.jpg', 'd0000000-0000-4000-8000-0000000005a5'),
  ('shop-media', 'd0000000-0000-4000-8000-0000000005a5/logo.jpg', 'd0000000-0000-4000-8000-0000000005a5'),
  ('chat-media', 'd0000000-0000-4000-8000-0000000005a5/sent.jpg', 'd0000000-0000-4000-8000-0000000005a5'),
  ('avatars', 'd0000000-0000-4000-8000-0000000005a2/me.jpg', 'd0000000-0000-4000-8000-0000000005a2');
set local role service_role;
select is((select array_agg(bucket_id || ':' || name)
             from public.account_files('d0000000-0000-4000-8000-0000000005a5')),
  array['avatars:d0000000-0000-4000-8000-0000000005a5/me.jpg',
        'listing-media:d0000000-0000-4000-8000-0000000005a5/shelf.jpg',
        'shop-media:d0000000-0000-4000-8000-0000000005a5/logo.jpg'],
  'their photos are listed for deletion, without the chat photos they sent');
select is(array(select id from public.unfinished_account_deletions() as id where id::text like 'd0000000-%'),
  '{}'::uuid[], 'the account function gets a minute to finish');
reset role;
update public.profiles set deleted_at = now() - interval '2 minutes'
 where id = 'd0000000-0000-4000-8000-0000000005a5';
set local role service_role;
select is(array(select id from public.unfinished_account_deletions() as id where id::text like 'd0000000-%'),
  array['d0000000-0000-4000-8000-0000000005a5'::uuid], 'after that, the jobs function finishes the deletion');
reset role;
update auth.users set deleted_at = now() where id = 'd0000000-0000-4000-8000-0000000005a5';
set local role service_role;
select is(array(select id from public.unfinished_account_deletions() as id where id::text like 'd0000000-%'),
  '{}'::uuid[], 'a deleted sign-in is finished');
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
select throws_ok($$ select public.account_files('d0000000-0000-4000-8000-0000000005a2') $$, '42501', null,
  'only the service role lists files');
reset role;
select is(public.hook_before_user_created('{"user": {"email": "leaver@safety-a.edu"}}'::jsonb), '{}'::jsonb,
  'the email of an account its owner deleted can sign up again');

-- Deleting a suspended account doesn't end the suspension.
select pg_temp.listing('bulk_couch', 'd0000000-0000-4000-8000-0000000005a6', 'Couch for the suspended test');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select public.staff_set_account_status('d0000000-0000-4000-8000-0000000005a6', 'suspended', 'Too many fake listings.');
reset role;
set local role service_role;
select lives_ok($$ select public.delete_account_data('d0000000-0000-4000-8000-0000000005a6') $$,
  'a suspended student can delete their account');
reset role;
select is((select count(*)::integer from public.listings where id = pg_temp.id('bulk_couch')), 0,
  'listings that came down with the suspension are deleted too');
select is(public.hook_before_user_created('{"user": {"email": " Bulk@Safety-A.edu "}}'::jsonb)
            -> 'error' ->> 'message',
  'Cirqlu closed the account that used this email. Contact Cirqlu support for help.',
  'but their email cannot sign up again');
select is(public.hook_before_user_created('{"user": {"email": "student@new-school-x.edu"}}'::jsonb)
            -> 'error' ->> 'message',
  'Cirqlu isn''t available at your school yet. Join the waitlist in the app.',
  'other sign-ups get the usual answers');

-- Fees and campuses ----------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select throws_ok($$ select public.admin_set_fees('c0000000-0000-4000-8000-00000000005a', 600, 50, 1000, 72) $$,
  '42501', 'Only admins can do this.', 'moderators cannot change fees');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f2');
select throws_ok($$ select public.admin_set_fees('c0000000-0000-4000-8000-00000000005a', 4000, 50, 1000, 72) $$,
  '22023', 'The protection fee is 0% to 30% of the price.', 'fees are checked');
select lives_ok($$ select public.admin_set_fees('c0000000-0000-4000-8000-00000000005a', 600, 50, 1000, 72) $$,
  'an admin changes a campus''s fees');
reset role;
select is((select row(buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours)::text
             from private.fee_terms('c0000000-0000-4000-8000-00000000005a')),
  row(600, 50, 1000, 72)::text, 'new orders use them');
select is((select buyer_fee_cents from public.orders where id = pg_temp.id('o_bike')), 1099,
  'orders already made keep theirs');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f2');
select throws_ok($$ select public.admin_save_campus(null, 'Copy College', 'copy-college', '{safety-a.edu}', 'America/New_York', true) $$,
  '23505', 'Another campus already uses one of those domains.', 'a domain belongs to one campus');
select throws_ok($$ select public.admin_save_campus(null, 'New School', 'new-school', '{new-school.edu}', 'Mars/Olympus', true) $$,
  '22023', 'Unknown time zone.', 'time zones are checked');
insert into ids
select 'new_campus', public.admin_save_campus(null, 'New School', 'new-school',
                                              '{" NEW-School.edu", new-school.edu}', 'America/Chicago', true);
reset role;
select is((select row(name, email_domains, timezone)::text from public.campuses where id = pg_temp.id('new_campus')),
  row('New School', '{new-school.edu}'::text[], 'America/Chicago')::text, 'an admin adds a campus');
select is(public.campus_id_for_email('student@new-school.edu'), pg_temp.id('new_campus'),
  'and its students can sign up');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f2');
select lives_ok(format($$ select public.admin_save_campus(%L, 'New School', 'new-school', '{new-school.edu}', 'America/Chicago', false) $$,
                       pg_temp.id('new_campus')),
  'and can turn it off');
reset role;
select is(public.campus_id_for_email('student@new-school.edu'), null, 'which closes sign-ups');

-- What the console reads -----------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005a2');
select throws_ok($$ select * from public.staff_users('seller') $$, '42501', 'Only Cirqlu staff can do this.',
  'students cannot look people up');
select is((select count(*)::integer from public.orders), (select count(*)::integer from public.orders
                                                           where buyer_id = 'd0000000-0000-4000-8000-0000000005a2'
                                                              or seller_id = 'd0000000-0000-4000-8000-0000000005a2'),
  'students see only their own orders');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select is((select row(email, display_name, status)::text from public.staff_users('safe_seller')),
  row('seller@safety-a.edu', 'Sasha Seller', 'active'::public.account_status)::text,
  'staff find people by username, with their email');
select is((select count(*)::integer from public.staff_users('safety-a.edu', p_limit => 100)), 8,
  'or by email');
select ok((select count(*) from public.orders where seller_id = 'd0000000-0000-4000-8000-0000000005a1') >= 4,
  'staff see everyone''s orders');
select throws_ok('select stripe_payment_intent_id from public.orders', '42501', null,
  'but not the Stripe ids');
select ok((select count(*) from public.ledger_entries where order_id = pg_temp.id('o_lamp')) = 3, 'staff see the ledger');
select ok((select count(*) from public.moderation_actions) >= 10, 'and the moderation log');
select is((select (staff_metrics -> 'totals' ->> 'orders')::integer
             from public.staff_metrics('c0000000-0000-4000-8000-00000000005a')),
  (select count(*)::integer from public.orders
    where campus_id = 'c0000000-0000-4000-8000-00000000005a' and paid_at is not null and status <> 'refunded'),
  'the dashboard counts paid orders that were not refunded');
select is((select (staff_metrics -> 'totals' ->> 'gross_sales_cents')::integer
             from public.staff_metrics('c0000000-0000-4000-8000-00000000005a')),
  2500 + 1000 + 3000, 'gross sales are the item prices of those orders');
select is((select jsonb_array_length(staff_metrics -> 'daily') from public.staff_metrics('c0000000-0000-4000-8000-00000000005a', 7)),
  7, 'with a row per day');
select is((select staff_metrics -> 'attention' from public.staff_metrics('c0000000-0000-4000-8000-00000000005a')),
  jsonb_build_object('open_reports', 0, 'flagged_listings', 2, 'open_disputes', 0, 'held_handoffs', 0),
  'and what needs attention');
reset role;

-- Suspended staff ----------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select throws_ok($$ select public.staff_set_account_status('d0000000-0000-4000-8000-0000000005f2', 'suspended', 'Testing.') $$,
  '42501', 'Only admins can change staff accounts.', 'moderators cannot suspend other staff');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f2');
select lives_ok($$ select public.staff_set_account_status('d0000000-0000-4000-8000-0000000005f1', 'suspended', 'Shared their sign-in.') $$,
  'an admin suspends a moderator');
reset role;
select is((select row(claims ->> 'app_role', claims ->> 'account_status')::text
             from (select public.custom_access_token_hook(jsonb_build_object(
                     'user_id', 'd0000000-0000-4000-8000-0000000005f1', 'claims', '{}'::jsonb)) -> 'claims' as claims) as t),
  row('user', 'suspended')::text, 'their next token has no staff role');
-- Until it refreshes, their old token still says moderator.
select pg_temp.act_as('d0000000-0000-4000-8000-0000000005f1');
select throws_ok($$ select * from public.staff_users('seller') $$, '42501', 'Only Cirqlu staff can do this.',
  'and staff functions refuse them at once');
select throws_ok($$ select public.staff_close_report(null, 'resolved') $$, '42501', 'Only Cirqlu staff can do this.',
  'including the moderation actions');
reset role;

select * from finish();
rollback;
