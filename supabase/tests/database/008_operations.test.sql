-- Operations: the health checks behind production alerts, how alerts are posted, repeated
-- and cleared, what staff can read, and the daily job that deletes old records.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- A clean slate. The checks look at the whole database; all of this is rolled back.
truncate public.orders, public.cashouts, public.reports, public.listing_flags,
         public.notifications cascade;
delete from cron.job_run_details;
delete from net._http_response;
delete from auth.audit_log_entries;
delete from private.ops_alerts;
delete from private.health_status;
delete from vault.secrets
 where name in ('jobs_function_url', 'jobs_function_secret', 'notify_function_url',
                'notify_function_secret', 'alerts_webhook_url', 'alerts_heartbeat_url');

-- Fixtures (inserted as the test runner, which bypasses RLS) ------------------------------
insert into public.campuses (id, name, slug, email_domains, timezone) values
  ('c0000000-0000-4000-8000-00000000008a', 'Ops College', 'ops-college', '{ops-college.edu}',
   'America/New_York');

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-0000000008a1', 'seller@ops-college.edu'),
  ('d0000000-0000-4000-8000-0000000008a2', 'buyer@ops-college.edu'),
  ('d0000000-0000-4000-8000-0000000008a3', 'staff@ops-college.edu');

update public.profiles as p
   set onboarded_at = now(), username = v.username, display_name = v.name
  from (values
    ('d0000000-0000-4000-8000-0000000008a1'::uuid, 'ops_seller', 'Sam Seller'),
    ('d0000000-0000-4000-8000-0000000008a2'::uuid, 'ops_buyer', 'Bo Buyer'),
    ('d0000000-0000-4000-8000-0000000008a3'::uuid, 'ops_staff', 'Ari Admin')
  ) as v (id, username, name)
 where p.id = v.id;
update public.profiles set role = 'admin' where id = 'd0000000-0000-4000-8000-0000000008a3';

insert into public.listings (seller_id, kind, category_id, title, description, price_cents,
                             price_unit, condition, quantity, negotiable, status)
values ('d0000000-0000-4000-8000-0000000008a1', 'item',
        (select id from public.categories where slug = 'furniture'), 'Ops desk lamp', '', 2000,
        'each', 'good', 1, true, 'active'),
       ('d0000000-0000-4000-8000-0000000008a1', 'item',
        (select id from public.categories where slug = 'furniture'), 'Ops bookshelf', '', 3000,
        'each', 'good', 1, true, 'active');

create temp table ids (name text primary key, id uuid);
create function pg_temp.id(p_name text) returns uuid
language sql as $$ select id from ids where name = p_name $$;

-- An order in any state, with columns set as given (a SQL SET list). A listing has one
-- unpaid order at a time, so a second one takes the bookshelf.
create function pg_temp.new_order(p_name text, p_status text, p_set text default null,
                                  p_listing text default 'Ops desk lamp')
returns void
language plpgsql as $$
declare
  v_id uuid;
begin
  insert into public.orders (campus_id, listing_id, buyer_id, seller_id, kind, title, quantity,
                             item_cents, buyer_fee_cents, protection_hours, payment_due_at, status)
  select l.campus_id, l.id, 'd0000000-0000-4000-8000-0000000008a2', l.seller_id, l.kind, l.title,
         1, l.price_cents, 199, 48, now() + interval '30 minutes', p_status::public.order_status
    from public.listings as l
   where l.title = p_listing
  returning id into v_id;
  if p_set is not null then
    execute format('update public.orders set %s where id = %L', p_set, v_id);
  end if;
  insert into ids values (p_name, v_id);
end;
$$;

-- One check's text and size, or null when it passes.
create function pg_temp.check(p_key text) returns text
language sql as $$ select alert_detail from private.health_checks() where alert_key = p_key $$;
create function pg_temp.items(p_key text) returns integer
language sql as $$ select alert_items from private.health_checks() where alert_key = p_key $$;

-- Messages queued for the alert webhook (pg_net sends them once the transaction commits,
-- which a test never does).
create function pg_temp.sent(p_like text) returns integer
language sql as $$
  select count(*)::integer from net.http_request_queue
   where url = 'https://hooks.test/cirqlu-alerts'
     and convert_from(body, 'UTF8')::jsonb ->> 'text' like p_like
$$;
create function pg_temp.last_sent() returns text
language sql as $$
  select convert_from(body, 'UTF8')::jsonb ->> 'text' from net.http_request_queue
   where url = 'https://hooks.test/cirqlu-alerts'
   order by id desc
   limit 1
$$;

create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', p_user, 'role', 'authenticated',
    'app_role', (select role from public.profiles where id = p_user),
    'campus_id', (select campus_id from public.profiles where id = p_user))::text, true);
  select set_config('role', 'authenticated', true);
$$;

-- Wording --------------------------------------------------------------------------------
select is(private.count_of(1, 'order', 'orders'), '1 order', 'one thing is singular');
select is(private.count_of(1234, 'order', 'orders'), '1,234 orders', 'more are plural, with commas');
select is(private.format_duration(interval '30 seconds'), '1 minute', 'a duration is at least a minute');
select is(private.format_duration(interval '35 minutes 50 seconds'), '35 minutes', 'and rounds down');
select is(private.format_duration(interval '47 hours 59 minutes'), '47 hours', 'hours up to 2 days');
select is(private.format_duration(interval '3 days 5 hours'), '3 days', 'then days');

-- Setup ----------------------------------------------------------------------------------
select results_eq(
  $$ select alert_key, alert_severity, alert_items from private.health_checks() $$,
  $$ values ('setup_incomplete', 'warning', 5) $$,
  'a database without its Vault secrets is only missing those');
select is(pg_temp.check('setup_incomplete'),
  'Vault has no jobs_function_url, jobs_function_secret, notify_function_url, '
  'notify_function_secret, alerts_webhook_url. Scheduled Stripe work (refunds after missed '
  'handoffs, transfers to sellers, cash out retries) doesn''t run. Push notifications aren''t '
  'sent. Alerts only show on the console''s dashboard. See docs/launch/production.md.',
  'and says what doesn''t run without them');

do $$
begin
  perform vault.create_secret('http://functions.test/functions/v1/jobs', 'jobs_function_url');
  perform vault.create_secret('jobs-secret', 'jobs_function_secret');
  perform vault.create_secret('http://functions.test/functions/v1/notify', 'notify_function_url');
  perform vault.create_secret('notify-secret', 'notify_function_secret');
end;
$$;
select is(pg_temp.check('setup_incomplete'),
  'Vault has no alerts_webhook_url. Alerts only show on the console''s dashboard. '
  'See docs/launch/production.md.',
  'without a webhook, alerts only show in the console');

select is(public.run_health_checks(), 1, 'a run returns how many alerts are open');
select is((select notified_at from private.ops_alerts where key = 'setup_incomplete'),
  null::timestamptz, 'with no webhook, nothing is marked sent');
select is((select checked_at from private.health_status), now(), 'the run is recorded for the console');
select is(pg_temp.sent('%'), 0, 'and no message goes out');

do $$ begin perform vault.create_secret('https://hooks.test/cirqlu-alerts', 'alerts_webhook_url'); end $$;
select is(public.run_health_checks(), 0, 'with every secret in Vault, nothing is wrong');
select is((select resolved_at from private.ops_alerts where key = 'setup_incomplete'), now(),
  'the setup alert clears');
select is(pg_temp.sent('%'), 0, 'without a message, since none was sent when it opened');

-- Critical alerts: posted, repeated hourly, cleared ----------------------------------------
select pg_temp.new_order('late refund', 'refunded',
  $$refunded_at = now() - interval '1 hour', stripe_payment_intent_id = 'pi_1', stripe_charge_id = 'ch_1'$$);
select pg_temp.new_order('new refund', 'refunded',
  $$refunded_at = now() - interval '10 minutes', stripe_payment_intent_id = 'pi_2', stripe_charge_id = 'ch_2'$$);
select pg_temp.new_order('released', 'released',
  $$released_at = now() - interval '2 hours', stripe_payment_intent_id = 'pi_3', stripe_charge_id = 'ch_3'$$);
select is(pg_temp.check('stripe_work_overdue'),
  'Waiting more than 30 minutes: 1 refund. The jobs function retries every 5 minutes, and its '
  'logs say what Stripe answered.',
  'a refund Stripe hasn''t made after 30 minutes is overdue; a newer one, and a transfer to a '
  'seller who can''t be paid yet, aren''t');

insert into public.seller_accounts (user_id, stripe_account_id, details_submitted,
                                    transfers_enabled, payouts_enabled)
values ('d0000000-0000-4000-8000-0000000008a1', 'acct_ops', true, true, true);
select is(pg_temp.items('stripe_work_overdue'), 1,
  'a seller who just set up payouts isn''t overdue: the next runs pay them');
update public.seller_accounts set updated_at = now() - interval '1 hour'
 where user_id = 'd0000000-0000-4000-8000-0000000008a1';
select is(pg_temp.check('stripe_work_overdue'),
  'Waiting more than 30 minutes: 1 refund, 1 transfer to a seller. The jobs function retries '
  'every 5 minutes, and its logs say what Stripe answered.',
  'half an hour later they are');

select is(public.run_health_checks(), 1, 'a run opens the alert');
select is(pg_temp.last_sent(),
  E'🔴 Cirqlu alert: Stripe work is overdue\nWaiting more than 30 minutes: 1 refund, 1 transfer '
  'to a seller. The jobs function retries every 5 minutes, and its logs say what Stripe answered.',
  'and posts it to the webhook');
select ok((select convert_from(body, 'UTF8')::jsonb ? 'text'
                  and headers ->> 'Content-Type' = 'application/json'
             from net.http_request_queue where url = 'https://hooks.test/cirqlu-alerts'),
  'as JSON with a text field, which Slack-style webhooks take');
select is(public.run_health_checks(), 1, 'the next run finds it still open');
select is(pg_temp.sent('%'), 1, 'and doesn''t post it again');

select pg_temp.new_order('another late refund', 'refunded',
  $$refunded_at = now() - interval '2 hours', stripe_payment_intent_id = 'pi_4', stripe_charge_id = 'ch_4'$$);
select is(public.run_health_checks(), 1, 'more of the same');
select is((select items from private.ops_alerts where key = 'stripe_work_overdue'), 3,
  'the alert keeps count');
select is(pg_temp.sent('%'), 1, 'but doesn''t post each order, which would flood the channel in an outage');

update private.ops_alerts
   set opened_at = now() - interval '3 hours', notified_at = now() - interval '59 minutes'
 where key = 'stripe_work_overdue';
select is(public.run_health_checks(), 1, 'under an hour later');
select is(pg_temp.sent('%'), 1, 'there''s no reminder yet');
update private.ops_alerts set notified_at = now() - interval '61 minutes'
 where key = 'stripe_work_overdue';
select is(public.run_health_checks(), 1, 'an hour later');
select is(pg_temp.last_sent(),
  E'🔴 Cirqlu alert, open for 3 hours: Stripe work is overdue\nWaiting more than 30 minutes: 2 '
  'refunds, 1 transfer to a seller. The jobs function retries every 5 minutes, and its logs say '
  'what Stripe answered.',
  'a critical alert is posted again every hour while it lasts');

update public.orders set refund_issued_at = now() where status = 'refunded';
update public.orders set transferred_at = now() where status = 'released';
select is(public.run_health_checks(), 0, 'once Stripe catches up, nothing is open');
select is((select resolved_at from private.ops_alerts where key = 'stripe_work_overdue'), now(),
  'the alert clears');
select is(pg_temp.last_sent(), '✅ Cirqlu alert resolved after 3 hours: Stripe work is overdue',
  'and the channel hears so');
select is(pg_temp.sent('%'), 3, 'three messages in all');

select pg_temp.new_order('late again', 'refunded',
  $$refunded_at = now() - interval '1 hour', stripe_payment_intent_id = 'pi_5', stripe_charge_id = 'ch_5'$$);
select is(public.run_health_checks(), 1, 'when it fails again');
select is((select opened_at from private.ops_alerts where key = 'stripe_work_overdue'), now(),
  'the alert starts over');
select is(pg_temp.last_sent(),
  E'🔴 Cirqlu alert: Stripe work is overdue\nWaiting more than 30 minutes: 1 refund. The jobs '
  'function retries every 5 minutes, and its logs say what Stripe answered.',
  'and is posted as new');
update public.orders set refund_issued_at = now() where status = 'refunded';
select is(public.run_health_checks(), 0, 'and clears again');

-- Warnings about things staff answer one by one -------------------------------------------
insert into public.order_events (order_id, event, data, created_at)
values (pg_temp.id('late refund'), 'chargeback', '{"dispute_id": "dp_1"}', now() - interval '1 hour');
select is(pg_temp.check('chargebacks'),
  '1 card dispute in the last 7 days. Each has a deadline to send evidence: answer it in '
  'Stripe''s Dashboard under Disputes, with the handoff time and the chat from the order in the '
  'console. When Stripe reports the bank''s decision, record it on the order.',
  'a chargeback is an alert');
select is(public.run_health_checks(), 1, 'a run opens it');
select is(pg_temp.last_sent(),
  E'🟠 Cirqlu alert: Card disputes (chargebacks) to answer\n1 card dispute in the last 7 days. '
  'Each has a deadline to send evidence: answer it in Stripe''s Dashboard under Disputes, with '
  'the handoff time and the chat from the order in the console. When Stripe reports the bank''s '
  'decision, record it on the order.',
  'as a warning');
insert into public.order_events (order_id, event, data)
values (pg_temp.id('late again'), 'chargeback', '{"dispute_id": "dp_2"}');
select is(public.run_health_checks(), 1, 'another chargeback');
select is(pg_temp.last_sent(),
  E'🟠 Cirqlu alert: Card disputes (chargebacks) to answer\n2 card disputes in the last 7 days. '
  'Each has a deadline to send evidence: answer it in Stripe''s Dashboard under Disputes, with '
  'the handoff time and the chat from the order in the console. When Stripe reports the bank''s '
  'decision, record it on the order.',
  'is posted as soon as it comes in');
select is(public.run_health_checks(), 1, 'the next run');
select is(pg_temp.sent('%chargebacks%'), 2, 'posts nothing new');

update private.ops_alerts
   set opened_at = now() - interval '2 days', notified_at = now() - interval '23 hours'
 where key = 'chargebacks';
select is(public.run_health_checks(), 1, '23 hours later');
select is(pg_temp.sent('%chargebacks%'), 2, 'a warning has no reminder yet');
update private.ops_alerts set notified_at = now() - interval '25 hours' where key = 'chargebacks';
select is(public.run_health_checks(), 1, 'after a day');
select is(pg_temp.last_sent(),
  E'🟠 Cirqlu alert, open for 2 days: Card disputes (chargebacks) to answer\n2 card disputes in '
  'the last 7 days. Each has a deadline to send evidence: answer it in Stripe''s Dashboard under '
  'Disputes, with the handoff time and the chat from the order in the console. When Stripe '
  'reports the bank''s decision, record it on the order.',
  'it is posted again');

insert into public.order_events (order_id, event, data)
values (pg_temp.id('late again'), 'chargeback_closed', '{"dispute_id": "dp_2", "outcome": "won"}');
select ok(pg_temp.check('chargebacks') like '1 card dispute in the last 7 days.%',
  'a chargeback the bank has decided drops off');

update public.order_events set created_at = now() - interval '8 days' where event = 'chargeback';
select is(public.run_health_checks(), 0, 'chargebacks older than a week drop off');
select is(pg_temp.last_sent(),
  '✅ Cirqlu alert resolved after 2 days: Card disputes (chargebacks) to answer',
  'and the alert clears');

-- The other checks -----------------------------------------------------------------------
select pg_temp.new_order('unpaid', 'awaiting_payment', $$payment_due_at = now() - interval '1 hour'$$);
select pg_temp.new_order('just unpaid', 'awaiting_payment',
  $$payment_due_at = now() - interval '10 minutes'$$, 'Ops bookshelf');
select pg_temp.new_order('no handoff', 'paid',
  $$paid_at = now() - interval '8 days', handoff_due_at = now() - interval '1 day'$$);
select pg_temp.new_order('protected', 'handed_off',
  $$paid_at = now() - interval '3 days', handed_off_at = now() - interval '50 hours',
    protection_ends_at = now() - interval '2 hours'$$);
select pg_temp.new_order('locked', 'paid',
  $$paid_at = now() - interval '8 days', handoff_due_at = now() - interval '1 day',
    handoff_locked = true, handoff_attempts = 5$$);
select is(pg_temp.check('orders_overdue'),
  '3 orders passed a deadline more than 20 minutes ago without moving on (1 unpaid hold, 1 missed '
  'handoff, 1 ended protection window). The advance-orders job (pg_cron, every 5 minutes) isn''t '
  'running or is failing: check cron.job_run_details and the jobs function''s logs.',
  'orders the advance-orders job should have moved are overdue 20 minutes after their deadline');
select is((select alert_severity from private.health_checks() where alert_key = 'orders_overdue'),
  'critical', 'which is critical');

insert into public.order_events (order_id, event, created_at)
values (pg_temp.id('locked'), 'handoff_locked', now() - interval '3 hours');
select is(pg_temp.check('held_handoffs'),
  '1 order is on hold after 5 wrong handoff codes. Check the chat for signs of fraud, then '
  'release or refund it in the console under Orders.',
  'an order on hold waits for staff instead');
select is((select alert_newest_at from private.health_checks() where alert_key = 'held_handoffs'),
  now() - interval '3 hours', 'and each new hold gets a message');

select pg_temp.new_order('old dispute', 'disputed',
  $$paid_at = now() - interval '6 days', handed_off_at = now() - interval '4 days'$$);
insert into public.disputes (order_id, opened_by, reason, details, created_at)
values (pg_temp.id('old dispute'), 'd0000000-0000-4000-8000-0000000008a2', 'damaged',
        'The shade arrived cracked.', now() - interval '3 days');
select is(pg_temp.check('open_disputes'),
  '1 dispute is open, 1 for more than 2 days. Buyer Protection says staff usually decide within '
  '3 business days. They''re in the console under Orders.',
  'open disputes are counted, with how many are old');
select pg_temp.new_order('charged back', 'disputed',
  $$paid_at = now() - interval '6 days', handed_off_at = now() - interval '5 days'$$);
insert into public.order_events (order_id, event, data, created_at)
values (pg_temp.id('charged back'), 'chargeback', '{"dispute_id": "dp_3"}', now() - interval '1 hour');
select ok(pg_temp.check('open_disputes') like '1 dispute is open,%',
  'an order a chargeback holds waits for the bank, not for staff');
select pg_temp.new_order('both', 'disputed',
  $$paid_at = now() - interval '3 days', handed_off_at = now() - interval '2 days'$$);
insert into public.disputes (order_id, opened_by, reason, details, created_at)
values (pg_temp.id('both'), 'd0000000-0000-4000-8000-0000000008a2', 'not_as_described',
        'It is a different lamp.', now() - interval '1 day');
insert into public.order_events (order_id, event, data, created_at)
values (pg_temp.id('both'), 'chargeback', '{"dispute_id": "dp_4"}', now() - interval '2 hours');
select ok(pg_temp.check('open_disputes') like '1 dispute is open,%',
  'so does a dispute whose payment the bank is deciding too');
insert into public.order_events (order_id, event, data)
values (pg_temp.id('both'), 'chargeback_closed', '{"dispute_id": "dp_4", "outcome": "won"}');
select is(pg_temp.check('open_disputes'),
  '2 disputes are open, 1 for more than 2 days. Buyer Protection says staff usually decide within '
  '3 business days. They''re in the console under Orders.',
  'until the bank decides');
select is((select alert_newest_at from private.health_checks() where alert_key = 'open_disputes'),
  now() - interval '1 day', 'and each new dispute gets a message');

insert into public.cashouts (user_id, amount_cents, status, stripe_payout_id, created_at) values
  ('d0000000-0000-4000-8000-0000000008a1', 1500, 'pending', null, now() - interval '2 hours'),
  ('d0000000-0000-4000-8000-0000000008a1', 1500, 'pending', null, now() - interval '30 minutes'),
  ('d0000000-0000-4000-8000-0000000008a1', 1500, 'pending', 'po_ops_1', now() - interval '8 days'),
  ('d0000000-0000-4000-8000-0000000008a1', 1500, 'paid', 'po_ops_2', now() - interval '9 days');
select is(pg_temp.check('cashouts_stuck'),
  '1 cash out has waited more than an hour for Stripe to make the payout; 1 payout sent more '
  'than 7 days ago never reported paid or failed. The jobs function''s logs and the seller''s '
  'account in Stripe''s Dashboard say why.',
  'cash outs Stripe never made, and payouts that never landed, are stuck');

-- (Run ids given here: the test runner can't use pg_cron's sequence.)
insert into cron.job_run_details (jobid, runid, job_pid, database, username, command, status,
                                  return_message, start_time, end_time)
select j.jobid, v.runid, 1, 'postgres', 'postgres', j.command, v.status, v.message, now() - v.ago,
       now() - v.ago + interval '1 second'
  from cron.job as j,
       (values (-101, 'failed', 'ERROR:  boom', interval '10 minutes'),
               (-102, 'failed', 'ERROR:  old', interval '40 minutes'),
               (-103, 'succeeded', '1 row', interval '5 minutes')) as v (runid, status, message, ago)
 where j.jobname = 'advance-orders';
select is(pg_temp.check('cron_failures'),
  'Failed in the last 30 minutes: advance-orders (1 time). Latest error: ERROR:  boom',
  'a job that failed in the last 30 minutes is an alert');

insert into net._http_response (id, status_code, content, timed_out, error_msg, created) values
  (-1, 401, '{"error":"Unauthorized"}', false, null, now() - interval '5 minutes'),
  (-2, 401, '{"error":"Unauthorized"}', false, null, now() - interval '4 minutes'),
  (-3, 500, 'old', false, null, now() - interval '45 minutes'),
  (-4, 200, 'ok', false, null, now() - interval '3 minutes');
select is(pg_temp.check('call_failures'), null, 'two failed calls aren''t an alert yet');
insert into net._http_response (id, status_code, content, timed_out, error_msg, created) values
  (-5, null, null, true, 'Timeout of 10000 ms reached', now() - interval '1 minute');
select is(pg_temp.check('call_failures'),
  '3 calls to Edge Functions or the alert webhook failed in the last 30 minutes: 401 (2 calls), '
  'timeout (1 call). A 401 means a function''s secret doesn''t match its Vault secret; a timeout '
  'or a 5xx means the function is down or slow. Latest answer: Timeout of 10000 ms reached',
  'a third is');
select is(pg_temp.items('call_failures'), 2,
  'counted by kind, so the alert doesn''t grow with every failed call');

insert into public.notifications (user_id, kind, title, body, push_status, created_at) values
  ('d0000000-0000-4000-8000-0000000008a2', 'message', 'New message', 'Hi', 'pending',
   now() - interval '1 hour'),
  ('d0000000-0000-4000-8000-0000000008a2', 'message', 'New message', 'Hi', 'pending',
   now() - interval '5 minutes'),
  ('d0000000-0000-4000-8000-0000000008a2', 'message', 'New message', 'Hi', 'sent',
   now() - interval '2 hours');
select is(pg_temp.check('pushes_stuck'),
  '1 push notification has waited more than 30 minutes. The notify function tries each one 3 '
  'times: check its logs, and the Expo access token it uses.',
  'a push notification that hasn''t gone out in half an hour is stuck');

insert into public.reports (campus_id, reporter_id, listing_id, reason, created_at) values
  ('c0000000-0000-4000-8000-00000000008a', 'd0000000-0000-4000-8000-0000000008a2',
   (select id from public.listings where title = 'Ops desk lamp'), 'scam', now() - interval '2 days'),
  ('c0000000-0000-4000-8000-00000000008a', 'd0000000-0000-4000-8000-0000000008a3',
   (select id from public.listings where title = 'Ops desk lamp'), 'spam', now() - interval '1 hour');
insert into public.listing_flags (listing_id, campus_id, categories, matches, created_at)
values ((select id from public.listings where title = 'Ops desk lamp'),
        'c0000000-0000-4000-8000-00000000008a', '{weapons}', '{knife}', now() - interval '30 hours');
select is(pg_temp.check('moderation_backlog'),
  '1 report and 1 flagged listing have waited more than a day. They''re in the console under '
  'Reports and Flagged listings.',
  'reports and flags nobody has looked at for a day are a backlog');

-- Retention ------------------------------------------------------------------------------
insert into public.notifications (user_id, kind, title, body, push_status, created_at) values
  ('d0000000-0000-4000-8000-0000000008a2', 'message', 'Old message', 'Hi', 'sent',
   now() - interval '100 days'),
  ('d0000000-0000-4000-8000-0000000008a2', 'message', 'Recent message', 'Hi', 'sent',
   now() - interval '89 days');
insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address) values
  ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), '{}', now() - interval '100 days', ''),
  ('00000000-0000-0000-0000-000000000000', gen_random_uuid(), '{}', now() - interval '10 days', '');
select is(pg_temp.check('retention_overdue'),
  'Kept past the 90 days the privacy policy promises: 1 notification and 1 sign-in record. The '
  'prune-old-records job deletes them every day at 04:17 UTC: check cron.job_run_details.',
  'records the privacy policy says go after 90 days are an alert a day later');

insert into cron.job_run_details (jobid, runid, status, start_time, end_time)
values (null, -104, 'succeeded', now() - interval '15 days', now() - interval '15 days');
insert into private.ops_alerts (key, severity, title, detail, items, opened_at, resolved_at)
values ('old_alert', 'warning', 'Old', 'Old', 1, now() - interval '120 days', now() - interval '100 days');
select is(private.prune_old_records(),
  '{"notifications": 1, "sign_in_records": 1, "job_runs": 1, "resolved_alerts": 1}'::jsonb,
  'the daily job deletes old notifications, sign-in records, job runs and alerts');
select is(pg_temp.check('retention_overdue'), null, 'so the retention check passes');
select is((select count(*)::integer from public.notifications where title = 'Recent message'), 1,
  'and newer notifications stay');
select is((select count(*)::integer from auth.audit_log_entries), 1, 'as do newer sign-in records');
select ok((select count(*) from private.ops_alerts where key = 'stripe_work_overdue') = 1,
  'and recently cleared alerts');

-- What staff see -------------------------------------------------------------------------
select is(public.run_health_checks(), 9, 'the run opens an alert for each failing check');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000008a3');
select is(
  (select array_agg(a ->> 'key' order by n)
     from jsonb_array_elements(public.staff_alerts() -> 'alerts') with ordinality as e (a, n)),
  array['call_failures', 'cashouts_stuck', 'cron_failures', 'orders_overdue', 'chargebacks',
        'held_handoffs', 'moderation_backlog', 'open_disputes', 'pushes_stuck'],
  'staff see the open alerts, critical first');
select is((public.staff_alerts() ->> 'checked_at')::timestamptz, now(),
  'and when the checks last ran');
select ok(public.staff_alerts() #>> '{alerts,0,detail}'
            like '3 calls to Edge Functions or the alert webhook failed in the last 30 minutes:%',
  'with what each is about');
reset role;

select pg_temp.act_as('d0000000-0000-4000-8000-0000000008a2');
select throws_ok('select public.staff_alerts()', '42501', 'Only Cirqlu staff can do this.',
  'students can''t read alerts');
reset role;

-- Heartbeat ------------------------------------------------------------------------------
select is((select count(*)::integer from net.http_request_queue where url like 'https://heartbeat.test/%'),
  0, 'without a heartbeat URL there''s no ping');
do $$ begin perform vault.create_secret('https://heartbeat.test/ping/cirqlu', 'alerts_heartbeat_url'); end $$;
select is(public.run_health_checks(), 9, 'with one');
select is((select count(*)::integer from net.http_request_queue
            where url = 'https://heartbeat.test/ping/cirqlu' and method = 'GET'), 1,
  'every run pings it, so the heartbeat service notices when runs stop');

-- Schedules and privileges ---------------------------------------------------------------
select is((select schedule from cron.job where jobname = 'health-checks'), '*/5 * * * *',
  'the checks run every 5 minutes');
select is((select command from cron.job where jobname = 'health-checks'),
  'select public.run_health_checks()', 'through run_health_checks');
select is((select schedule from cron.job where jobname = 'prune-old-records'), '17 4 * * *',
  'old records go daily at 04:17 UTC');

select ok(not has_function_privilege('anon', 'public.staff_alerts()', 'execute'),
  'anon can''t ask for alerts');
select ok(not has_function_privilege('authenticated', 'public.run_health_checks()', 'execute'),
  'students can''t run the checks');
select ok(has_function_privilege('service_role', 'public.run_health_checks()', 'execute'),
  'the service role can');
select ok(not has_function_privilege('authenticated', 'private.health_checks()', 'execute'),
  'or read them directly');
select ok(not has_function_privilege('authenticated', 'private.prune_old_records()', 'execute'),
  'or delete records');
select ok(not has_function_privilege('authenticated', 'private.post_alert(text, text)', 'execute'),
  'or post to the webhook');
select ok(not has_table_privilege('authenticated', 'private.ops_alerts', 'select'),
  'and the alerts table is closed');

select * from finish();
rollback;
