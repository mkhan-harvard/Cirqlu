-- Card disputes (chargebacks): an admin records the bank's decision, and the order ends or
-- picks up where the chargeback stopped it.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (inserted as the test runner, which bypasses RLS) ------------------------------
insert into public.campuses (id, name, slug, email_domains, timezone) values
  ('c0000000-0000-4000-8000-00000000009c', 'Chargeback College', 'chargeback-college',
   '{chargeback-college.edu}', 'America/New_York');

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-0000000009c1', 'seller@chargeback-college.edu'),
  ('d0000000-0000-4000-8000-0000000009c2', 'buyer@chargeback-college.edu'),
  ('d0000000-0000-4000-8000-0000000009c3', 'admin@chargeback-college.edu'),
  ('d0000000-0000-4000-8000-0000000009c4', 'moderator@chargeback-college.edu');

update public.profiles as p
   set onboarded_at = now(), username = v.username, display_name = v.name
  from (values
    ('d0000000-0000-4000-8000-0000000009c1'::uuid, 'cb_seller', 'Sam Seller'),
    ('d0000000-0000-4000-8000-0000000009c2'::uuid, 'cb_buyer', 'Bo Buyer'),
    ('d0000000-0000-4000-8000-0000000009c3'::uuid, 'cb_admin', 'Ari Admin'),
    ('d0000000-0000-4000-8000-0000000009c4'::uuid, 'cb_moderator', 'Mo Moderator')
  ) as v (id, username, name)
 where p.id = v.id;
update public.profiles set role = 'admin' where id = 'd0000000-0000-4000-8000-0000000009c3';
update public.profiles set role = 'moderator' where id = 'd0000000-0000-4000-8000-0000000009c4';

-- The seller can be paid, so released money is sent to them.
insert into public.seller_accounts (user_id, stripe_account_id, details_submitted,
                                    transfers_enabled, payouts_enabled)
values ('d0000000-0000-4000-8000-0000000009c1', 'acct_cb_seller', true, true, true);

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;
create function pg_temp.id(p_name text) returns uuid
language sql as $$ select id from ids where name = p_name $$;

-- A $25 item order on a listing of its own, with its chat, paid ($27.24 with the fee) and
-- then handed over or released as p_stage says, the way the order functions leave it.
create function pg_temp.new_order(p_name text, p_stage text) returns void
language plpgsql as $$
declare
  v_listing uuid;
  v_conversation uuid;
  v_order uuid;
  v_handed_off boolean := p_stage in ('handed_off', 'released');
begin
  insert into public.listings (seller_id, kind, category_id, title, description, price_cents,
                               price_unit, condition, quantity, negotiable, status)
  values ('d0000000-0000-4000-8000-0000000009c1', 'item',
          (select id from public.categories where slug = 'furniture'), p_name, '', 2500, 'each',
          'good', 0, false, 'reserved')
  returning id into v_listing;
  insert into public.conversations (campus_id, listing_id, buyer_id, seller_id)
  values ('c0000000-0000-4000-8000-00000000009c', v_listing,
          'd0000000-0000-4000-8000-0000000009c2', 'd0000000-0000-4000-8000-0000000009c1')
  returning id into v_conversation;
  insert into public.orders (
    campus_id, listing_id, buyer_id, seller_id, conversation_id, kind, title, quantity,
    item_cents, buyer_fee_cents, protection_hours, status, payment_due_at, paid_at,
    handoff_due_at, handed_off_at, protection_ends_at, released_at, stripe_payment_intent_id,
    stripe_charge_id)
  values (
    'c0000000-0000-4000-8000-00000000009c', v_listing, 'd0000000-0000-4000-8000-0000000009c2',
    'd0000000-0000-4000-8000-0000000009c1', v_conversation, 'item', p_name, 1, 2500, 224, 48,
    p_stage::public.order_status, now() - interval '3 days', now() - interval '3 days',
    now() + interval '4 days',
    case when v_handed_off then now() - interval '1 day' end,
    case when v_handed_off then now() + interval '1 day' end,
    case when p_stage = 'released' then now() - interval '1 hour' end,
    'pi_' || p_name, 'ch_' || p_name)
  returning id into v_order;
  insert into public.ledger_entries (order_id, user_id, kind, amount_cents, stripe_object_id)
  values (v_order, 'd0000000-0000-4000-8000-0000000009c2', 'charge', 2724, 'ch_' || p_name);
  insert into public.messages (conversation_id, sender_id, kind, body)
  values (v_conversation, 'd0000000-0000-4000-8000-0000000009c2', 'text', 'See you at noon.');
  insert into ids values (p_name, v_order);
end;
$$;

-- The buyer opened a Buyer Protection dispute after the handoff.
create function pg_temp.report_problem(p_name text) returns void
language sql as $$
  insert into public.disputes (order_id, opened_by, reason, details)
  values (pg_temp.id(p_name), 'd0000000-0000-4000-8000-0000000009c2', 'not_as_described',
          'It is not the one in the photos.');
  update public.orders set status = 'disputed' where id = pg_temp.id(p_name);
$$;

create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', p_user, 'role', 'authenticated',
    'app_role', (select role from public.profiles where id = p_user),
    'campus_id', (select campus_id from public.profiles where id = p_user))::text, true);
  select set_config('role', 'authenticated', true);
$$;

create function pg_temp.status(p_name text) returns public.order_status
language sql security definer as $$ select status from public.orders where id = pg_temp.id(p_name) $$;
grant execute on function pg_temp.status(text) to authenticated;

-- Who decides -----------------------------------------------------------------------------
select pg_temp.new_order('lamp', 'handed_off');
select public.record_chargeback(pg_temp.id('lamp'), 'dp_lamp', 2724);
select is(pg_temp.status('lamp'), 'disputed', 'a chargeback holds an order the seller isn''t paid for');
select is(private.open_chargeback(pg_temp.id('lamp')), 'dp_lamp', 'until the bank decides');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c4');
select throws_ok(
  format($$ select public.admin_close_chargeback(%L, 'won', 'We won.') $$, pg_temp.id('lamp')),
  '42501', 'Only admins can do this.', 'moderators can''t record the bank''s decision');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c2');
select throws_ok(
  format($$ select public.admin_close_chargeback(%L, 'lost', 'I won.') $$, pg_temp.id('lamp')),
  '42501', 'Only Cirqlu staff can do this.', 'nor can students');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c3');
select throws_ok(
  format($$ select public.admin_close_chargeback(%L, 'maybe', 'Not sure.') $$, pg_temp.id('lamp')),
  '22023', 'Choose who the bank sided with.', 'the outcome is won or lost');
select throws_ok(
  format($$ select public.admin_close_chargeback(%L, 'won', '  ') $$, pg_temp.id('lamp')),
  '22023', 'Write a note on the decision.', 'with a note for the record');

-- The bank sides with Cirqlu --------------------------------------------------------------
select is(public.admin_close_chargeback(pg_temp.id('lamp'), 'won', 'Stripe says we won.'),
  'handed_off', 'an order handed over goes back to its protection window');
reset role;
select is(private.open_chargeback(pg_temp.id('lamp')), null, 'the card dispute is closed');
select is(
  (select data from public.order_events
    where order_id = pg_temp.id('lamp') and event = 'chargeback_closed'),
  '{"dispute_id": "dp_lamp", "outcome": "won", "amount_cents": 2724}'::jsonb,
  'the timeline has the decision');
select is(
  (select row(action, actor_id, reason)::text from public.moderation_actions
    where order_id = pg_temp.id('lamp')),
  row('close_chargeback', 'd0000000-0000-4000-8000-0000000009c3'::uuid, 'Stripe says we won.')::text,
  'and the staff log, with who recorded it');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c3');
select throws_ok(
  format($$ select public.admin_close_chargeback(%L, 'lost', 'Again.') $$, pg_temp.id('lamp')),
  '22023', 'This order has no open card dispute.', 'a decision is recorded once');
reset role;

select pg_temp.new_order('chair', 'released');
select public.record_chargeback(pg_temp.id('chair'), 'dp_chair', 2724);
select is((select count(*)::integer from public.pending_stripe_actions(pg_temp.id('chair'))), 0,
  'released money the bank is disputing isn''t sent');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c3');
select is(public.admin_close_chargeback(pg_temp.id('chair'), 'won', 'Won.'), 'released',
  'once Cirqlu wins, the order is released again');
reset role;
select is((select array_agg(action) from public.pending_stripe_actions(pg_temp.id('chair'))),
  array['transfer'], 'and the seller''s transfer goes out');

select pg_temp.new_order('desk', 'paid');
select public.record_chargeback(pg_temp.id('desk'), 'dp_desk', 2724);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c3');
select is(public.admin_close_chargeback(pg_temp.id('desk'), 'won', 'Won.'), 'paid',
  'an order not handed over yet can still be');
reset role;

-- The bank sides with the buyer -----------------------------------------------------------
select pg_temp.new_order('shelf', 'handed_off');
select public.record_chargeback(pg_temp.id('shelf'), 'dp_shelf', 2724);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c3');
select is(public.admin_close_chargeback(pg_temp.id('shelf'), 'lost', 'The bank sided with the buyer.'),
  'refunded', 'when the buyer wins, the order ends refunded');
reset role;
select is(
  (select row(cancel_reason, refund_cents, refund_issued_at is not null)::text
     from public.orders where id = pg_temp.id('shelf')),
  row('chargeback_lost', 2724, true)::text,
  'by the bank, so there''s no refund left to send');
select is((select count(*)::integer from public.pending_stripe_actions(pg_temp.id('shelf'))), 0,
  'and nothing for Stripe to do');
select is(
  (select row(kind, amount_cents, stripe_object_id)::text from public.ledger_entries
    where order_id = pg_temp.id('shelf') and kind = 'refund'),
  row('refund'::public.ledger_kind, -2724, 'dp_shelf')::text,
  'the ledger has the money the bank took back');
select is(
  (select status from public.listings where id = (select listing_id from public.orders where id = pg_temp.id('shelf'))),
  'sold', 'the buyer has the item, so its listing is sold');
select is(
  (select body from public.notifications
    where user_id = 'd0000000-0000-4000-8000-0000000009c2' and title = 'Order closed'),
  'Your bank returned $27.24 for shelf, so this order is closed.', 'the buyer is told');
select is(
  (select body from public.notifications
    where user_id = 'd0000000-0000-4000-8000-0000000009c1' and title = 'Payment reversed'),
  'The buyer''s bank reversed the payment for shelf, so it won''t be paid out.',
  'and the seller, why they won''t be paid');
select is(
  (select body from public.messages
    where conversation_id = (select conversation_id from public.orders where id = pg_temp.id('shelf'))
      and kind = 'system'),
  'The buyer''s bank reversed the card payment, so this order is closed.', 'the chat says so too');

select pg_temp.new_order('bike', 'paid');
select public.record_chargeback(pg_temp.id('bike'), 'dp_bike', 2000);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c3');
select is(public.admin_close_chargeback(pg_temp.id('bike'), 'lost', 'Lost.'), 'refunded',
  'a chargeback before the handoff ends the same way');
reset role;
select is((select refund_cents from public.orders where id = pg_temp.id('bike')), 2000,
  'the refund is what the bank took back');
select is(
  (select row(quantity, status)::text from public.listings
    where id = (select listing_id from public.orders where id = pg_temp.id('bike'))),
  row(1, 'active'::public.listing_status)::text,
  'and the seller still has the item, so it''s back on sale');

-- With a Buyer Protection dispute -----------------------------------------------------------
select pg_temp.new_order('rug', 'handed_off');
select pg_temp.report_problem('rug');
select public.record_chargeback(pg_temp.id('rug'), 'dp_rug', 2724);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c3');
select throws_ok(
  format($$ select public.admin_resolve_dispute(%L, 'refund', null, 'Refund it.') $$, pg_temp.id('rug')),
  '22023',
  'The buyer''s bank is deciding a card dispute on this payment. Record the bank''s decision first.',
  'staff can''t decide a problem report while the bank decides the payment');
select is(public.admin_close_chargeback(pg_temp.id('rug'), 'won', 'Won.'), 'disputed',
  'once Cirqlu wins, the problem report still waits for staff');
select is(public.admin_resolve_dispute(pg_temp.id('rug'), 'release', null, 'As described.'),
  'released', 'who can now decide it');
reset role;

select pg_temp.new_order('vase', 'handed_off');
select pg_temp.report_problem('vase');
select public.record_chargeback(pg_temp.id('vase'), 'dp_vase', 2724);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c3');
select is(public.admin_close_chargeback(pg_temp.id('vase'), 'lost', 'Lost.'), 'refunded',
  'when the buyer wins at the bank');
reset role;
select is(
  (select row(status, resolution, resolution_note)::text from public.disputes
    where order_id = pg_temp.id('vase')),
  row('resolved', 'refund', 'Lost.')::text, 'their problem report closes as refunded');

-- After the seller was paid -----------------------------------------------------------------
select pg_temp.new_order('tent', 'released');
update public.orders set transferred_at = now(), stripe_transfer_id = 'tr_tent'
 where id = pg_temp.id('tent');
select public.record_chargeback(pg_temp.id('tent'), 'dp_tent', 2724);
select is(pg_temp.status('tent'), 'released', 'a chargeback after the transfer can''t hold the order');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c3');
select is(public.admin_close_chargeback(pg_temp.id('tent'), 'lost', 'Cirqlu covers it.'),
  'released', 'losing it leaves the order as it is');
reset role;
select is(
  (select amount_cents from public.ledger_entries where order_id = pg_temp.id('tent') and kind = 'refund'),
  -2724, 'but the ledger has the loss');

-- The chat is the evidence ----------------------------------------------------------------
select pg_temp.new_order('mug', 'released');
update public.orders set transferred_at = now(), stripe_transfer_id = 'tr_mug'
 where id = pg_temp.id('mug');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000009c4');
select is(
  (select count(*)::integer from public.messages
    where conversation_id = (select conversation_id from ids join public.orders as o using (id) where name = 'tent')),
  1, 'staff can read the chat of an order with a card dispute, even after it ended');
select is(
  (select count(*)::integer from public.messages
    where conversation_id = (select conversation_id from ids join public.orders as o using (id) where name = 'mug')),
  0, 'but not of other finished orders');
reset role;

-- Privileges ------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.admin_close_chargeback(uuid, text, text)', 'execute'),
  'the decision isn''t open to anonymous callers');
select ok(has_function_privilege('authenticated', 'public.admin_close_chargeback(uuid, text, text)', 'execute'),
  'signed-in callers reach it, and it checks they''re admins');
select ok(not has_function_privilege('authenticated', 'private.open_chargeback(uuid)', 'execute'),
  'the helper isn''t callable from the API');

select * from finish();
rollback;
