-- Chat, offers and service requests, blocks, reports, notifications, push delivery,
-- Realtime channel access and chat photos.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (inserted as the test runner, which bypasses RLS) ------------------------------
insert into public.campuses (id, name, slug, email_domains, timezone) values
  ('c0000000-0000-4000-8000-00000000003a', 'Chat College A', 'chat-a', '{chat-a.edu}', 'America/New_York'),
  ('c0000000-0000-4000-8000-00000000003b', 'Chat College B', 'chat-b', '{chat-b.edu}', 'America/New_York');

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-0000000003a1', 'seller@chat-a.edu'),
  ('d0000000-0000-4000-8000-0000000003a2', 'buyer@chat-a.edu'),
  ('d0000000-0000-4000-8000-0000000003a3', 'classmate@chat-a.edu'),
  ('d0000000-0000-4000-8000-0000000003a4', 'newbie@chat-a.edu'),
  ('d0000000-0000-4000-8000-0000000003b1', 'other@chat-b.edu');

update public.profiles as p
   set onboarded_at = now(), username = v.username, display_name = v.name
  from (values
    ('d0000000-0000-4000-8000-0000000003a1'::uuid, 'chat_seller', 'Sam Seller'),
    ('d0000000-0000-4000-8000-0000000003a2'::uuid, 'chat_buyer', 'Bea Buyer'),
    ('d0000000-0000-4000-8000-0000000003a3'::uuid, 'chat_classmate', 'Cal Classmate'),
    ('d0000000-0000-4000-8000-0000000003b1'::uuid, 'chat_other', 'Oli Other')
  ) as v (id, username, name)
 where p.id = v.id;

-- Campuses are looked up here rather than in profiles: RLS would hide the next user's
-- profile from whoever is signed in when act_as runs.
create temp table people as
  select id, campus_id from public.profiles where id::text like 'd0000000-0000-4000-8000-0000000003%';
grant select on people to authenticated;

create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', p_user, 'role', 'authenticated', 'app_role', 'user',
    'campus_id', (select campus_id from people where id = p_user))::text, true);
  select set_config('role', 'authenticated', true);
$$;

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;
create function pg_temp.id(p_name text) returns uuid
language sql as $$ select id from ids where name = p_name $$;

-- Listings, inserted by the test runner so items can go live without photos.
with created as (
  insert into public.listings (
    seller_id, kind, category_id, title, price_cents, price_unit, condition, quantity,
    negotiable, duration_minutes, status)
  select v.seller_id, v.kind::public.listing_kind, c.id, v.title, v.price_cents,
         v.price_unit::public.price_unit, v.condition::public.item_condition, v.quantity,
         v.negotiable, v.duration_minutes, v.status::public.listing_status
    from (values
      ('lamp', 'd0000000-0000-4000-8000-0000000003a1'::uuid, 'item', 'electronics', 'Desk lamp',
       2000, 'each', 'good', 2, true, null::integer, 'active'),
      ('chair', 'd0000000-0000-4000-8000-0000000003a1'::uuid, 'item', 'furniture', 'Desk chair',
       4000, 'each', 'fair', 1, false, null, 'active'),
      ('tutoring', 'd0000000-0000-4000-8000-0000000003a1'::uuid, 'service', 'tutoring', 'Calc tutoring',
       2000, 'hour', null, 1, false, 90, 'active'),
      ('draft', 'd0000000-0000-4000-8000-0000000003a1'::uuid, 'item', 'furniture', 'Draft shelf',
       1000, 'each', 'good', 1, true, null, 'draft'),
      ('fridge', 'd0000000-0000-4000-8000-0000000003a2'::uuid, 'item', 'dorm-kitchen', 'Mini fridge',
       5000, 'each', 'good', 1, true, null, 'active')
    ) as v (name, seller_id, kind, category, title, price_cents, price_unit, condition, quantity,
            negotiable, duration_minutes, status)
    join public.categories as c on c.slug = v.category
  returning id, title
)
insert into ids
select case title
         when 'Desk lamp' then 'lamp' when 'Desk chair' then 'chair'
         when 'Calc tutoring' then 'tutoring' when 'Draft shelf' then 'draft' else 'fridge' end,
       id
  from created;

-- Helpers -------------------------------------------------------------------------------
select is(public.format_usd(2000), '$20', 'whole dollars drop the cents');
select is(public.format_usd(123456), '$1,234.56', 'cents and thousands separators');
select is(public.listed_total_cents('item', 2000, 'each', null, 2), 4000, 'items cost price times quantity');
select is(public.listed_total_cents('service', 2000, 'hour', 90, 1), 3000, 'hourly services cost rate times length');
select is(public.listed_total_cents('service', 2500, 'session', 45, 1), 2500, 'sessions cost their price');
select is(public.format_meetup_time('2027-01-08 20:00:00+00', 'America/New_York'), 'Fri, Jan 8 at 3:00 PM',
  'meetup times read in the campus time zone');
select ok(public.mentions_off_app_contact('Can you Venmo me instead?'), 'Venmo is flagged');
select ok(public.mentions_off_app_contact('cash app works'), 'Cash App is flagged');
select ok(public.mentions_off_app_contact('text me at (617) 555-0123'), 'phone numbers are flagged');
select ok(public.mentions_off_app_contact('6175550123'), 'phone numbers without separators are flagged');
select ok(not public.mentions_off_app_contact('Is $20 ok? I am in room 1203.'), 'prices and room numbers are not');
select ok(not public.mentions_off_app_contact('I love venmosaur'), 'only whole words count');

-- Starting a conversation ---------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
insert into ids select 'conv', public.start_conversation(pg_temp.id('lamp'));
select is(public.start_conversation(pg_temp.id('lamp')), pg_temp.id('conv'),
  'starting again returns the same conversation');
select is(
  (select row(campus_id, buyer_id, seller_id)::text from public.conversations where id = pg_temp.id('conv')),
  row('c0000000-0000-4000-8000-00000000003a'::uuid, 'd0000000-0000-4000-8000-0000000003a2'::uuid,
      'd0000000-0000-4000-8000-0000000003a1'::uuid)::text,
  'the conversation links the buyer, the seller and the campus');
select throws_ok(format('select public.start_conversation(%L)', pg_temp.id('draft')),
  'P0002', 'This listing isn''t available.', 'drafts cannot be messaged about');
select is((select count(*)::integer from public.my_conversations()), 0,
  'a conversation without messages stays out of the inbox');
select is(
  (select row(is_seller, other_display_name, listing_title, unread_count)::text
     from public.my_conversations(pg_temp.id('conv'))),
  row(false, 'Sam Seller', 'Desk lamp', 0)::text,
  'the chat screen gets the other person and the listing');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a1');
select throws_ok(format('select public.start_conversation(%L)', pg_temp.id('lamp')),
  '22023', 'This is your own listing.', 'sellers cannot message themselves');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003b1');
select throws_ok(format('select public.start_conversation(%L)', pg_temp.id('lamp')),
  'P0002', null, 'students on another campus cannot message about a listing');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a4');
select throws_ok(format('select public.start_conversation(%L)', pg_temp.id('lamp')),
  '42501', 'Finish setting up your profile first.', 'students must finish onboarding first');

-- Messages ------------------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select lives_ok(
  format($$ insert into public.messages (conversation_id, body) values (%L, '  Is this still available?  ') $$,
         pg_temp.id('conv')),
  'the buyer sends a message');
select is(
  (select row(sender_id, kind, body, safety_flag)::text from public.messages
    where conversation_id = pg_temp.id('conv')),
  row('d0000000-0000-4000-8000-0000000003a2'::uuid, 'text'::public.message_kind,
      'Is this still available?', false)::text,
  'the message is from the buyer, trimmed, and not flagged');
select throws_ok(
  format($$ insert into public.messages (conversation_id, sender_id, body)
            values (%L, 'd0000000-0000-4000-8000-0000000003a1', 'Fake') $$, pg_temp.id('conv')),
  '42501', null, 'a student cannot send as someone else');
select throws_ok(
  format($$ insert into public.messages (conversation_id, body) values (%L, '   ') $$, pg_temp.id('conv')),
  '22023', 'Write a message first.', 'blank messages are refused');
select throws_ok(
  format($$ insert into public.messages (conversation_id, kind, body) values (%L, 'system', 'Offer accepted') $$,
         pg_temp.id('conv')),
  '42501', null, 'students cannot post system notices');
select lives_ok(
  format($$ insert into public.messages (conversation_id, body) values (%L, 'Or I can Venmo you') $$,
         pg_temp.id('conv')),
  'a message about paying elsewhere still sends');
select ok(
  (select safety_flag from public.messages where conversation_id = pg_temp.id('conv') and body like 'Or I can%'),
  'and is flagged for the safety reminder');
select throws_ok(
  format($$ insert into public.messages (conversation_id, kind, image_path) values (%L, 'image', %L) $$,
         pg_temp.id('conv'), 'd0000000-0000-4000-8000-0000000003a2/photo.jpg'),
  '42501', 'Photos must be uploaded to this conversation.', 'photos must sit in the conversation folder');
select lives_ok(
  format($$ insert into public.messages (conversation_id, kind, image_path, image_width, image_height)
            values (%L, 'image', %L, 800, 600) $$,
         pg_temp.id('conv'), pg_temp.id('conv') || '/d0000000-0000-4000-8000-0000000003a2/photo.jpg'),
  'a photo in the sender''s folder of the conversation sends');

select is(
  (select row(last_message_preview, seller_unread_count, buyer_unread_count)::text
     from public.conversations where id = pg_temp.id('conv')),
  row('Photo', 3, 0)::text,
  'the inbox summary shows the last message and the seller''s unread count');
select is((select count(*)::integer from public.my_conversations()), 1,
  'the conversation appears in the buyer''s inbox once it has messages');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a3');
select is((select count(*)::integer from public.messages where conversation_id = pg_temp.id('conv')), 0,
  'a classmate cannot read the conversation');
select is((select count(*)::integer from public.conversations), 0, 'or see it');
select throws_ok(
  format($$ insert into public.messages (conversation_id, body) values (%L, 'Hi') $$, pg_temp.id('conv')),
  'P0002', null, 'or post in it');
select throws_ok(format('select public.mark_read(%L)', pg_temp.id('conv')),
  'P0002', null, 'or mark it read');
select is((select count(*)::integer from public.my_conversations(pg_temp.id('conv'))), 0,
  'or load it on the chat screen');

-- Notifications and reading ---------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a1');
select is(
  (select count(*)::integer from public.notifications where kind = 'message' and read_at is null), 3,
  'the seller has a notification for each message');
-- Everything in this test happens at the same now(), so look the message up by its text.
select is(
  (select title from public.notifications where kind = 'message' and body = 'Is this still available?'),
  'Bea Buyer',
  'message notifications show the sender and the text');
select is((select row(conversations, notifications)::text from public.unread_counts()), row(1, 0)::text,
  'unread counts: one conversation, and the bell ignores chat messages');
select public.mark_read(pg_temp.id('conv'));
select is(
  (select row(seller_unread_count, buyer_unread_count)::text from public.conversations where id = pg_temp.id('conv')),
  row(0, 0)::text, 'reading clears the seller''s unread count');
select is((select count(*)::integer from public.notifications where read_at is null), 0,
  'and marks the conversation''s notifications read');
select ok((select other_last_read_at is not null from public.my_conversations(pg_temp.id('conv'))),
  'sending a message counts as reading the chat');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select ok((select other_last_read_at is not null from public.my_conversations(pg_temp.id('conv'))),
  'the buyer can see that the seller read the chat');
select is((select count(*)::integer from public.notifications), 0,
  'students only see their own notifications');

-- Offers on an item -----------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a1');
select throws_ok(format('select public.make_offer(%L, 1500)', pg_temp.id('conv')),
  '42501', null, 'the seller cannot start an offer');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select throws_ok(format('select public.make_offer(%L, 4500, 3)', pg_temp.id('conv')),
  '22023', 'Choose a quantity from 1 to 2.', 'buyers cannot ask for more than the seller has');
select throws_ok(format('select public.make_offer(%L, 50)', pg_temp.id('conv')),
  '22023', 'Offers start at $1.', 'offers start at a dollar');
select throws_ok(format($$ select public.make_offer(%L, 1500, 1, array[now() + interval '1 day']) $$, pg_temp.id('conv')),
  '22023', 'Times are only for services.', 'items take no times');
insert into ids select 'offer1', public.make_offer(pg_temp.id('conv'), 1500);
select is(
  (select row(status, amount_cents, quantity, created_by)::text from public.offers where id = pg_temp.id('offer1')),
  row('pending'::public.offer_status, 1500, 1, 'd0000000-0000-4000-8000-0000000003a2'::uuid)::text,
  'the buyer''s offer waits for a reply');
select ok(
  (select expires_at between now() + interval '47 hours' and now() + interval '49 hours'
     from public.offers where id = pg_temp.id('offer1')),
  'offers expire after 48 hours');
select is(
  (select row(kind, sender_id)::text from public.messages where offer_id = pg_temp.id('offer1')),
  row('offer'::public.message_kind, 'd0000000-0000-4000-8000-0000000003a2'::uuid)::text,
  'the offer appears in the chat');
select throws_ok(format('select public.make_offer(%L, 1600)', pg_temp.id('conv')),
  '22023', 'An offer is already waiting for a reply.', 'one offer at a time');
select throws_ok(format($$ select public.respond_to_offer(%L, 'accept') $$, pg_temp.id('offer1')),
  '42501', 'Wait for the other person to reply to your offer.', 'buyers cannot accept their own offer');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a3');
select throws_ok(format($$ select public.respond_to_offer(%L, 'accept') $$, pg_temp.id('offer1')),
  'P0002', 'Offer not found.', 'a classmate cannot answer the offer');
select is((select count(*)::integer from public.offers), 0, 'or see it');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a1');
select is(
  (select row(title, body)::text from public.notifications where kind = 'offer_received'),
  row('New offer', 'Bea Buyer offered $15 for Desk lamp')::text,
  'the seller is told about the offer');
select is((select notifications from public.unread_counts()), 1, 'and it counts on the bell');
select throws_ok(format($$ select public.respond_to_offer(%L, 'shrug') $$, pg_temp.id('offer1')),
  '22023', 'Unknown action.', 'only known actions');
insert into ids select 'offer2', public.respond_to_offer(pg_temp.id('offer1'), 'counter', 1800);
select is(
  (select row(o1.status, o2.status, o2.parent_offer_id, o2.created_by, o2.amount_cents)::text
     from public.offers as o1, public.offers as o2
    where o1.id = pg_temp.id('offer1') and o2.id = pg_temp.id('offer2')),
  row('countered'::public.offer_status, 'pending'::public.offer_status, pg_temp.id('offer1'),
      'd0000000-0000-4000-8000-0000000003a1'::uuid, 1800)::text,
  'a counter closes the first offer and opens one from the seller');
select throws_ok(format($$ select public.respond_to_offer(%L, 'accept') $$, pg_temp.id('offer2')),
  '42501', null, 'the seller cannot accept their own counter');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select is(
  (select body from public.notifications where kind = 'offer_countered'),
  'Sam Seller countered with $18 for Desk lamp', 'the buyer is told about the counter');
select is(public.respond_to_offer(pg_temp.id('offer2'), 'accept'), pg_temp.id('offer2'),
  'the buyer accepts the counter');
select is((select status from public.offers where id = pg_temp.id('offer2')), 'accepted'::public.offer_status,
  'the offer is accepted');
select is(
  (select row(kind, body, meta ->> 'event')::text from public.messages
    where conversation_id = pg_temp.id('conv') order by created_at desc limit 1),
  row('system'::public.message_kind, 'Offer accepted: $18', 'offer_accepted')::text,
  'a notice in the chat records it');
select throws_ok(format($$ select public.respond_to_offer(%L, 'decline') $$, pg_temp.id('offer2')),
  '22023', 'This offer is no longer open.', 'an accepted offer cannot be declined');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a1');
select is(
  (select body from public.notifications where kind = 'offer_accepted'),
  'Bea Buyer accepted your $18 offer for Desk lamp', 'the seller is told it was accepted');

-- A firm price, a decline and a withdrawal ---------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
insert into ids select 'conv_chair', public.start_conversation(pg_temp.id('chair'));
select throws_ok(format('select public.make_offer(%L, 3000)', pg_temp.id('conv_chair')),
  '22023', 'The price is firm at $40.', 'buyers pay the listed price when it is firm');
insert into ids select 'chair_offer', public.make_offer(pg_temp.id('conv_chair'), 4000);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a1');
select throws_ok(format($$ select public.respond_to_offer(%L, 'withdraw') $$, pg_temp.id('chair_offer')),
  '42501', 'Only the person who made an offer can withdraw it.', 'only the maker can withdraw');
select public.respond_to_offer(pg_temp.id('chair_offer'), 'decline');
select is((select status from public.offers where id = pg_temp.id('chair_offer')), 'declined'::public.offer_status,
  'the seller declines');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select is((select body from public.notifications where kind = 'offer_declined'),
  'Sam Seller declined your $40 offer for Desk chair', 'the buyer is told');
insert into ids select 'chair_offer2', public.make_offer(pg_temp.id('conv_chair'), 4000);
select public.respond_to_offer(pg_temp.id('chair_offer2'), 'withdraw');
select is((select status from public.offers where id = pg_temp.id('chair_offer2')), 'withdrawn'::public.offer_status,
  'the buyer withdraws an offer');

-- Expiry ----------------------------------------------------------------------------------
insert into ids select 'chair_offer3', public.make_offer(pg_temp.id('conv_chair'), 4000);
reset role;
update public.offers set expires_at = now() - interval '1 minute' where id = pg_temp.id('chair_offer3');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a1');
select throws_ok(format($$ select public.respond_to_offer(%L, 'accept') $$, pg_temp.id('chair_offer3')),
  '22023', 'This offer has expired.', 'an overdue offer cannot be accepted');
reset role;
select ok(private.expire_offers() >= 1, 'the expiry job closes overdue offers');
select is((select status from public.offers where id = pg_temp.id('chair_offer3')), 'expired'::public.offer_status,
  'the offer is expired');
select is(
  (select row(sender_id, body)::text from public.messages
    where conversation_id = pg_temp.id('conv_chair') order by created_at desc limit 1),
  row(null::uuid, 'Offer expired')::text, 'an automatic notice says so');
select is(
  (select row(user_id, body)::text from public.notifications where kind = 'offer_expired'),
  row('d0000000-0000-4000-8000-0000000003a2'::uuid, 'Your $40 offer for Desk chair expired without a reply')::text,
  'the buyer who made it is told');

-- Booking a service -----------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
insert into ids select 'conv_tutor', public.start_conversation(pg_temp.id('tutoring'));
select throws_ok(format('select public.make_offer(%L, 3000)', pg_temp.id('conv_tutor')),
  '22023', 'Suggest one to three times.', 'a booking request needs times');
select throws_ok(
  format($$ select public.make_offer(%L, 3000, 1, array[now() + interval '1 day', now() + interval '2 days',
            now() + interval '3 days', now() + interval '4 days']) $$, pg_temp.id('conv_tutor')),
  '22023', 'Suggest one to three times.', 'at most three times');
select throws_ok(
  format($$ select public.make_offer(%L, 3000, 1, array[now() + interval '10 minutes']) $$, pg_temp.id('conv_tutor')),
  '22023', 'Pick times at least 30 minutes from now.', 'times must be ahead');
select throws_ok(
  format($$ select public.make_offer(%L, 3000, 1, array[now() + interval '90 days']) $$, pg_temp.id('conv_tutor')),
  '22023', 'Pick times within the next 60 days.', 'and not too far ahead');
select throws_ok(
  format($$ select public.make_offer(%L, 2000, 1, array[now() + interval '1 day']) $$, pg_temp.id('conv_tutor')),
  '22023', 'The price is firm at $30.', 'a 90-minute session at $20 an hour costs $30');
insert into ids select 'booking', public.make_offer(
  pg_temp.id('conv_tutor'), 3000, 1,
  array[date_trunc('hour', now()) + interval '3 days', date_trunc('hour', now()) + interval '2 days']);
select is(
  (select proposed_times from public.offers where id = pg_temp.id('booking')),
  array[date_trunc('hour', now()) + interval '2 days', date_trunc('hour', now()) + interval '3 days'],
  'suggested times are stored in order');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a1');
select is((select body from public.notifications where kind = 'offer_received' and data ->> 'offer_id' = pg_temp.id('booking')::text),
  'Bea Buyer wants to book Calc tutoring for $30', 'the provider gets a booking request');
select throws_ok(
  format($$ select public.respond_to_offer(%L, 'accept', p_accepted_time => now() + interval '5 days') $$, pg_temp.id('booking')),
  '22023', 'Pick one of the suggested times.', 'the provider must pick a suggested time');
select public.respond_to_offer(pg_temp.id('booking'), 'accept',
  p_accepted_time => date_trunc('hour', now()) + interval '3 days');
select is((select accepted_time from public.offers where id = pg_temp.id('booking')),
  date_trunc('hour', now()) + interval '3 days', 'the booking records the chosen time');
reset role;
create temp table expected as
  select 'Sam Seller confirmed Calc tutoring for ' ||
         public.format_meetup_time(date_trunc('hour', now()) + interval '3 days', 'America/New_York') as body;
grant select on expected to authenticated;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select is((select body from public.notifications where kind = 'offer_accepted'),
  (select body from expected), 'the buyer gets the confirmed time');

-- Blocking --------------------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select throws_ok($$ select public.block_user('d0000000-0000-4000-8000-0000000003a2') $$,
  '22023', 'You can''t block yourself.', 'students cannot block themselves');
select public.block_user('d0000000-0000-4000-8000-0000000003a1');
select is((select count(*)::integer from public.blocks), 1, 'the buyer sees their block');
select is((select count(*)::integer from public.my_blocked_users()), 1, 'and lists it in settings');
select is(
  (select count(*)::integer from public.listings where seller_id = 'd0000000-0000-4000-8000-0000000003a1'), 0,
  'the buyer no longer sees the blocked seller''s listings');
select ok((select is_blocked from public.my_conversations(pg_temp.id('conv'))), 'the chat shows the block');
select throws_ok(
  format($$ insert into public.messages (conversation_id, body) values (%L, 'Hello?') $$, pg_temp.id('conv')),
  '42501', 'You can''t message this person.', 'the buyer cannot message the blocked seller');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a1');
select is((select count(*)::integer from public.blocks), 0, 'the seller cannot see who blocked them');
select is(
  (select count(*)::integer from public.listings where seller_id = 'd0000000-0000-4000-8000-0000000003a2'), 0,
  'blocking hides listings in both directions');
select throws_ok(
  format($$ insert into public.messages (conversation_id, body) values (%L, 'Hello?') $$, pg_temp.id('conv')),
  '42501', 'You can''t message this person.', 'the blocked seller cannot reply');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select throws_ok(format('select public.make_offer(%L, 1500)', pg_temp.id('conv')),
  '42501', null, 'or trade');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a3');
select is(
  (select count(*)::integer from public.listings where seller_id = 'd0000000-0000-4000-8000-0000000003a1'), 3,
  'classmates still see the seller''s live listings');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select public.unblock_user('d0000000-0000-4000-8000-0000000003a1');
select is(
  (select count(*)::integer from public.listings where seller_id = 'd0000000-0000-4000-8000-0000000003a1'), 3,
  'unblocking shows the listings again');

-- Reports ---------------------------------------------------------------------------------
select isnt(public.report_content('scam', 'Asked for a deposit', p_listing_id => pg_temp.id('lamp')), null,
  'a student reports a listing');
reset role;
select is(
  (select row(reported_user_id, campus_id, status, details)::text from public.reports
    where listing_id = pg_temp.id('lamp')),
  row('d0000000-0000-4000-8000-0000000003a1'::uuid, 'c0000000-0000-4000-8000-00000000003a'::uuid,
      'open'::public.report_status, 'Asked for a deposit')::text,
  'the report names the seller and the campus');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select throws_ok(
  format($$ select public.report_content('spam', p_message_id => %L) $$,
         (select id from public.messages where conversation_id = pg_temp.id('conv') and kind = 'text' limit 1)),
  '22023', 'You can''t report yourself.', 'students cannot report their own messages');
select throws_ok(
  format($$ select public.report_content('spam', p_user_id => %L, p_listing_id => %L) $$,
         'd0000000-0000-4000-8000-0000000003a1', pg_temp.id('lamp')),
  '22023', null, 'one target per report');
select throws_ok($$ select public.report_content('spam', p_user_id => 'd0000000-0000-4000-8000-0000000003b1') $$,
  'P0002', 'Person not found.', 'students cannot report people on other campuses');
select is_empty($$ select * from public.reports $$, 'students cannot read reports, even their own');
reset role;
insert into public.reports (reporter_id, reported_user_id, reason)
select 'd0000000-0000-4000-8000-0000000003a2', 'd0000000-0000-4000-8000-0000000003a1', 'spam'
  from generate_series(1, 20);
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select throws_ok($$ select public.report_content('spam', p_user_id => 'd0000000-0000-4000-8000-0000000003a1') $$,
  'P0001', null, 'reports are limited to 20 a day');

-- Notifications: reading them -------------------------------------------------------------
select ok((select notifications from public.unread_counts()) > 0, 'the buyer has unread notifications');
select public.mark_notifications_read();
select is((select notifications from public.unread_counts()), 0, 'marking all read clears the bell');
select throws_ok($$ update public.notifications set read_at = null $$, '42501', null,
  'notifications are not edited directly');

-- Push tokens and delivery ----------------------------------------------------------------
select lives_ok($$ select public.register_push_token('ExponentPushToken[buyer-device-1]', 'ios') $$,
  'a student registers a device');
select throws_ok($$ select public.register_push_token('not a token', 'ios') $$, '23514', null,
  'only Expo push tokens are accepted');
select throws_ok($$ select * from public.push_tokens $$, '42501', null, 'students cannot read push tokens');
select throws_ok($$ select * from public.claim_push_notifications() $$, '42501', null,
  'students cannot claim pushes');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a3');
select public.register_push_token('ExponentPushToken[buyer-device-1]', 'android');
reset role;
select is(
  (select row(user_id, platform)::text from public.push_tokens where token = 'ExponentPushToken[buyer-device-1]'),
  row('d0000000-0000-4000-8000-0000000003a3'::uuid, 'android'::public.push_platform)::text,
  'a device moves to whoever signs in on it');
insert into public.push_tokens (token, user_id, platform, last_seen_at) values
  ('ExponentPushToken[seller-phone]', 'd0000000-0000-4000-8000-0000000003a1', 'ios', now()),
  ('ExponentPushToken[seller-old-phone]', 'd0000000-0000-4000-8000-0000000003a1', 'android', now() - interval '1 day');

create temp table claimed (
  id uuid, user_id uuid, kind public.notification_kind, title text, body text, data jsonb, tokens text[]);
grant all on claimed to service_role;
set local role service_role;
insert into claimed
select * from public.claim_push_notifications(
  (select array_agg(id) from public.notifications where user_id = 'd0000000-0000-4000-8000-0000000003a1'));
reset role;
select ok((select count(*) from claimed) > 0, 'the notify function claims the seller''s pending pushes');
select is(
  (select tokens from claimed limit 1),
  array['ExponentPushToken[seller-phone]', 'ExponentPushToken[seller-old-phone]'],
  'with every device the seller is signed in on, most recent first');
select is(
  (select count(*)::integer from public.notifications
    where user_id = 'd0000000-0000-4000-8000-0000000003a1' and push_status <> 'sending'), 0,
  'claimed notifications are marked as sending');
set local role service_role;
select is((select count(*)::integer from public.claim_push_notifications(
  (select array_agg(id) from claimed))), 0, 'a second claim gets nothing');
select public.finish_push_notifications(
  jsonb_build_array(
    jsonb_build_object('id', (select id from claimed order by id limit 1), 'status', 'sent'),
    jsonb_build_object('id', (select id from claimed order by id limit 1 offset 1), 'status', 'retry',
                       'error', 'Expo returned 503')),
  array['ExponentPushToken[seller-old-phone]']);
reset role;
select is(
  (select push_status from public.notifications where id = (select id from claimed order by id limit 1)),
  'sent', 'delivered pushes are marked sent');
select is(
  (select row(push_status, push_error, push_attempts)::text from public.notifications
    where id = (select id from claimed order by id limit 1 offset 1)),
  row('pending', 'Expo returned 503', 1::smallint)::text,
  'a failed attempt goes back in the queue');
select is(
  (select array_agg(token) from public.push_tokens where user_id = 'd0000000-0000-4000-8000-0000000003a1'),
  array['ExponentPushToken[seller-phone]'], 'tokens Expo reports as dead are removed');

-- Without Vault secrets nothing is sent; with them, each notification queues a request.
select is((select count(*)::integer from net.http_request_queue), 0, 'no push requests without configuration');
select vault.create_secret('https://example.supabase.co/functions/v1/notify', 'notify_function_url');
select vault.create_secret('test-secret', 'notify_function_secret');
insert into public.notifications (user_id, kind, title, body)
values ('d0000000-0000-4000-8000-0000000003a1', 'message', 'Test', 'Hello');
select is(
  (select row(method, url, headers ->> 'Authorization')::text from net.http_request_queue),
  row('POST', 'https://example.supabase.co/functions/v1/notify', 'Bearer test-secret')::text,
  'a new notification asks the notify function to deliver it');

-- Realtime channels -------------------------------------------------------------------------
select is(
  (select count(*)::integer from realtime.messages
    where topic = 'conversation:' || pg_temp.id('conv') and event = 'message'), 6,
  'each message is broadcast on the conversation channel');
select ok(
  exists (select 1 from realtime.messages
           where topic = 'user:d0000000-0000-4000-8000-0000000003a1' and event = 'notification'),
  'new notifications are broadcast to their owner');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select ok(private.can_listen('user:d0000000-0000-4000-8000-0000000003a2'), 'students listen on their own channel');
select ok(not private.can_listen('user:d0000000-0000-4000-8000-0000000003a1'), 'but not someone else''s');
select ok(private.can_listen('conversation:' || pg_temp.id('conv')), 'participants listen to their conversation');
select ok(not private.can_listen('conversation:not-a-uuid'), 'malformed topics are refused');
select ok(not private.can_listen('public:everything'), 'unknown topics are refused');
select set_config('realtime.topic', 'conversation:' || pg_temp.id('conv'), true);
select ok((select count(*) from realtime.messages where topic = 'conversation:' || pg_temp.id('conv')) > 0,
  'Realtime lets the buyer receive the conversation''s broadcasts');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a3');
select set_config('realtime.topic', 'conversation:' || pg_temp.id('conv'), true);
select is((select count(*)::integer from realtime.messages where topic = 'conversation:' || pg_temp.id('conv')), 0,
  'and keeps a classmate out');
select set_config('realtime.topic', 'user:d0000000-0000-4000-8000-0000000003a1', true);
select is((select count(*)::integer from realtime.messages where topic = 'user:d0000000-0000-4000-8000-0000000003a1'), 0,
  'classmates cannot listen to someone else''s notifications');

-- Chat photos -------------------------------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a2');
select lives_ok(
  format($$ insert into storage.objects (bucket_id, name, owner, owner_id)
            values ('chat-media', %L, 'd0000000-0000-4000-8000-0000000003a2', 'd0000000-0000-4000-8000-0000000003a2') $$,
         pg_temp.id('conv') || '/d0000000-0000-4000-8000-0000000003a2/photo.jpg'),
  'a participant uploads a chat photo to their folder in the conversation');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner, owner_id)
            values ('chat-media', %L, 'd0000000-0000-4000-8000-0000000003a2', 'd0000000-0000-4000-8000-0000000003a2') $$,
         pg_temp.id('conv') || '/d0000000-0000-4000-8000-0000000003a1/photo.jpg'),
  '42501', null, 'but not into the other person''s folder');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a1');
select is((select count(*)::integer from storage.objects where bucket_id = 'chat-media'), 1,
  'the other participant can see the photo');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000003a3');
select is((select count(*)::integer from storage.objects where bucket_id = 'chat-media'), 0,
  'a classmate cannot');
select throws_ok(
  format($$ insert into storage.objects (bucket_id, name, owner, owner_id)
            values ('chat-media', %L, 'd0000000-0000-4000-8000-0000000003a3', 'd0000000-0000-4000-8000-0000000003a3') $$,
         pg_temp.id('conv') || '/d0000000-0000-4000-8000-0000000003a3/photo.jpg'),
  '42501', null, 'or upload into the conversation');
reset role;

select * from finish();
rollback;
