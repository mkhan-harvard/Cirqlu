-- Operations: health checks that alert the team when money or messages stop moving, and a
-- daily job that deletes what the privacy policy says isn't kept (in-app notifications and
-- sign-in records after 90 days).
--
-- Every 5 minutes public.run_health_checks() runs private.health_checks() and keeps one row
-- per failing check in private.ops_alerts. With a webhook in Vault it posts each new alert,
-- a message for each new item an alert is about (a chargeback, a dispute, an order on
-- hold), a reminder while it stays open (critical: hourly, warning: daily), and a message
-- when it clears:
--   select vault.create_secret('https://hooks.slack.com/services/…', 'alerts_webhook_url');
-- Messages are {"text": "…"}, which Slack, Mattermost and Google Chat take as is, and
-- Discord too with /slack at the end of its webhook URL. With a heartbeat URL as well
-- (Better Stack, Healthchecks.io, Cronitor), every run pings it, so that service raises the
-- alarm if the runs stop, or the database goes down:
--   select vault.create_secret('https://…', 'alerts_heartbeat_url');
-- Staff see open alerts on the console's dashboard either way (public.staff_alerts()).

-- ---------------------------------------------------------------------------------------
-- Alerts
-- ---------------------------------------------------------------------------------------

-- One row per check that has failed. A row stays after its alert clears (resolved_at), and
-- starts over if the check fails again.
create table private.ops_alerts (
  key text primary key,
  severity text not null check (severity in ('critical', 'warning')),
  title text not null,
  detail text not null,
  items integer not null check (items > 0),
  -- For alerts about things staff answer one by one: when the newest one appeared.
  newest_at timestamptz,
  opened_at timestamptz not null default now(),
  checked_at timestamptz not null default now(),
  notified_at timestamptz,
  notified_newest_at timestamptz,
  resolved_at timestamptz
);

-- When the checks last ran, for the console. One row.
create table private.health_status (
  id boolean primary key default true check (id),
  checked_at timestamptz not null,
  open_alerts integer not null
);

-- The prune job and the retention check look up notifications by age.
create index notifications_created_idx on public.notifications (created_at);

-- "1 order", "3 orders".
create function private.count_of(p_count bigint, p_one text, p_many text)
returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(p_count, 'FM999,999,999') || ' ' || case when p_count = 1 then p_one else p_many end;
$$;

-- "35 minutes", "3 hours", "2 days".
create function private.format_duration(p_length interval)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_length < interval '1 hour' then
      private.count_of(greatest(floor(extract(epoch from p_length) / 60), 1)::bigint, 'minute', 'minutes')
    when p_length < interval '2 days' then
      private.count_of(floor(extract(epoch from p_length) / 3600)::bigint, 'hour', 'hours')
    else private.count_of(floor(extract(epoch from p_length) / 86400)::bigint, 'day', 'days')
  end;
$$;

-- What's wrong right now: one row per failing check. Critical checks mean money or
-- messages have stopped moving; warnings mean people are waiting on staff, or the setup or
-- the privacy policy's promises need a look. alert_newest_at is set for checks about things
-- staff answer one by one, so each new one gets its own message.
create function private.health_checks()
returns table (
  alert_key text,
  alert_severity text,
  alert_title text,
  alert_detail text,
  alert_items integer,
  alert_newest_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a bigint;
  v_b bigint;
  v_c bigint;
  v_newest timestamptz;
  v_text text;
  v_latest text;
  v_missing text[];
begin
  -- Orders past a deadline. The advance-orders job moves them within 5 minutes.
  select count(*) filter (where status = 'awaiting_payment'),
         count(*) filter (where status = 'paid'),
         count(*) filter (where status = 'handed_off')
    into v_a, v_b, v_c
    from public.orders
   where (status = 'awaiting_payment' and payment_due_at < now() - interval '20 minutes')
      or (status = 'paid' and not handoff_locked and handoff_due_at < now() - interval '20 minutes')
      or (status = 'handed_off' and protection_ends_at < now() - interval '20 minutes');
  if v_a + v_b + v_c > 0 then
    alert_key := 'orders_overdue';
    alert_severity := 'critical';
    alert_title := 'Orders are stuck past their deadlines';
    alert_detail := format(
      '%s passed a deadline more than 20 minutes ago without moving on (%s). The advance-orders '
      'job (pg_cron, every 5 minutes) isn''t running or is failing: check cron.job_run_details '
      'and the jobs function''s logs.',
      private.count_of(v_a + v_b + v_c, 'order', 'orders'),
      array_to_string(array_remove(array[
        case when v_a > 0 then private.count_of(v_a, 'unpaid hold', 'unpaid holds') end,
        case when v_b > 0 then private.count_of(v_b, 'missed handoff', 'missed handoffs') end,
        case when v_c > 0 then private.count_of(v_c, 'ended protection window', 'ended protection windows') end
      ], null), ', '));
    alert_items := v_a + v_b + v_c;
    alert_newest_at := null;
    return next;
  end if;

  -- Stripe work the jobs function does (public.pending_stripe_actions), waiting too long.
  -- Without the jobs function in Vault it never runs, which setup_incomplete reports.
  if exists (select 1 from vault.secrets where name = 'jobs_function_url')
     and exists (select 1 from vault.secrets where name = 'jobs_function_secret') then
    select count(*) filter (where o.status = 'refunded'),
           count(*) filter (where o.status = 'released'),
           count(*) filter (where o.status = 'cancelled')
      into v_a, v_b, v_c
      from public.orders as o
      left join public.seller_accounts as s on s.user_id = o.seller_id
     where (o.status = 'refunded' and o.refund_issued_at is null and o.stripe_charge_id is not null
            and coalesce(o.refunded_at, o.updated_at) < now() - interval '30 minutes')
        -- A transfer is due once the order is released and the seller can be paid.
        or (o.status = 'released' and o.transferred_at is null and o.stripe_charge_id is not null
            and s.transfers_enabled
            and greatest(coalesce(o.released_at, o.updated_at), s.updated_at) < now() - interval '30 minutes')
        or (o.status = 'cancelled' and o.stripe_payment_intent_id is not null
            and o.payment_cancelled_at is null
            and coalesce(o.cancelled_at, o.updated_at) < now() - interval '30 minutes');
    if v_a + v_b + v_c > 0 then
      alert_key := 'stripe_work_overdue';
      alert_severity := 'critical';
      alert_title := 'Stripe work is overdue';
      alert_detail := format(
        'Waiting more than 30 minutes: %s. The jobs function retries every 5 minutes, and its '
        'logs say what Stripe answered.',
        array_to_string(array_remove(array[
          case when v_a > 0 then private.count_of(v_a, 'refund', 'refunds') end,
          case when v_b > 0 then private.count_of(v_b, 'transfer to a seller', 'transfers to sellers') end,
          case when v_c > 0 then private.count_of(v_c, 'payment to cancel', 'payments to cancel') end
        ], null), ', '));
      alert_items := v_a + v_b + v_c;
      alert_newest_at := null;
      return next;
    end if;
  end if;

  -- Cash outs Stripe never made (the jobs function retries after 10 minutes), and payouts
  -- that never reported paid or failed.
  select count(*) filter (where stripe_payout_id is null),
         count(*) filter (where stripe_payout_id is not null)
    into v_a, v_b
    from public.cashouts
   where status = 'pending'
     and ((stripe_payout_id is null and created_at < now() - interval '1 hour')
          or (stripe_payout_id is not null and created_at < now() - interval '7 days'));
  if v_a + v_b > 0 then
    alert_key := 'cashouts_stuck';
    alert_severity := 'critical';
    alert_title := 'Cash outs are stuck';
    alert_detail := array_to_string(array_remove(array[
        case when v_a > 0 then format('%s waited more than an hour for Stripe to make the payout',
                                      private.count_of(v_a, 'cash out has', 'cash outs have')) end,
        case when v_b > 0 then format('%s sent more than 7 days ago never reported paid or failed',
                                      private.count_of(v_b, 'payout', 'payouts')) end
      ], null), '; ')
      || '. The jobs function''s logs and the seller''s account in Stripe''s Dashboard say why.';
    alert_items := v_a + v_b;
    alert_newest_at := null;
    return next;
  end if;

  -- Chargebacks from the last week the bank hasn't decided: each has a deadline in Stripe
  -- to send evidence.
  select count(*), max(e.created_at) into v_a, v_newest
    from public.order_events as e
   where e.event = 'chargeback' and e.created_at > now() - interval '7 days'
     and not exists (
       select 1 from public.order_events as c
        where c.order_id = e.order_id and c.event = 'chargeback_closed'
          and c.data ->> 'dispute_id' is not distinct from e.data ->> 'dispute_id');
  if v_a > 0 then
    alert_key := 'chargebacks';
    alert_severity := 'warning';
    alert_title := 'Card disputes (chargebacks) to answer';
    alert_detail := format(
      '%s in the last 7 days. Each has a deadline to send evidence: answer it in Stripe''s '
      'Dashboard under Disputes, with the handoff time and the chat from the order in the '
      'console. When Stripe reports the bank''s decision, record it on the order.',
      private.count_of(v_a, 'card dispute', 'card disputes'));
    alert_items := v_a;
    alert_newest_at := v_newest;
    return next;
  end if;

  -- Scheduled jobs that failed recently. Counted by job, so the alert grows when another
  -- job starts failing, not with every failed run.
  select count(*),
         string_agg(format('%s (%s)', s.job, private.count_of(s.runs, 'time', 'times')), ', '
                    order by s.job)
    into v_a, v_text
    from (select coalesce(j.jobname, 'job ' || d.jobid) as job, count(*) as runs
            from cron.job_run_details as d
            left join cron.job as j on j.jobid = d.jobid
           where d.status = 'failed' and d.start_time > now() - interval '30 minutes'
           group by 1) as s;
  if v_a > 0 then
    select left(d.return_message, 300) into v_latest
      from cron.job_run_details as d
     where d.status = 'failed' and d.start_time > now() - interval '30 minutes'
     order by d.start_time desc
     limit 1;
    alert_key := 'cron_failures';
    alert_severity := 'critical';
    alert_title := 'Scheduled jobs are failing';
    alert_detail := format('Failed in the last 30 minutes: %s. Latest error: %s', v_text,
                           coalesce(v_latest, 'none recorded.'));
    alert_items := v_a;
    alert_newest_at := null;
    return next;
  end if;

  -- Calls the database made (to the jobs and notify functions, and to the alert webhook)
  -- that failed. A few in a row, so one slow response isn't an alert.
  select count(*), coalesce(sum(s.calls), 0),
         string_agg(format('%s (%s)', s.kind, private.count_of(s.calls, 'call', 'calls')), ', '
                    order by s.calls desc, s.kind)
    into v_a, v_b, v_text
    from (select case when coalesce(r.timed_out, false) then 'timeout'
                      when r.status_code is not null then r.status_code::text
                      else 'no response' end as kind,
                 count(*) as calls
            from net._http_response as r
           where r.created > now() - interval '30 minutes'
             and (coalesce(r.timed_out, false) or r.error_msg is not null or r.status_code >= 400)
           group by 1) as s;
  if v_b >= 3 then
    select left(coalesce(r.error_msg, r.content), 200) into v_latest
      from net._http_response as r
     where r.created > now() - interval '30 minutes'
       and (coalesce(r.timed_out, false) or r.error_msg is not null or r.status_code >= 400)
     order by r.created desc
     limit 1;
    alert_key := 'call_failures';
    alert_severity := 'critical';
    alert_title := 'Calls from the database are failing';
    alert_detail := format(
      '%s to Edge Functions or the alert webhook failed in the last 30 minutes: %s. A 401 means '
      'a function''s secret doesn''t match its Vault secret; a timeout or a 5xx means the '
      'function is down or slow. Latest answer: %s',
      private.count_of(v_b, 'call', 'calls'), v_text, coalesce(v_latest, 'none.'));
    alert_items := v_a;
    alert_newest_at := null;
    return next;
  end if;

  -- Push notifications the notify function hasn't delivered (it tries each 3 times). Only
  -- once push is set up: before that, setup_incomplete says so.
  if exists (select 1 from vault.secrets where name = 'notify_function_url')
     and exists (select 1 from vault.secrets where name = 'notify_function_secret') then
    select count(*) into v_a
      from public.notifications
     where push_status in ('pending', 'sending') and created_at < now() - interval '30 minutes';
    if v_a > 0 then
      alert_key := 'pushes_stuck';
      alert_severity := 'warning';
      alert_title := 'Push notifications aren''t going out';
      alert_detail := format(
        '%s waited more than 30 minutes. The notify function tries each one 3 times: check its '
        'logs, and the Expo access token it uses.',
        private.count_of(v_a, 'push notification has', 'push notifications have'));
      alert_items := v_a;
      alert_newest_at := null;
      return next;
    end if;
  end if;

  -- Orders on hold after 5 wrong handoff codes: possible fraud, and the buyer's money is
  -- stuck until staff look.
  select count(*), max(e.locked_at) into v_a, v_newest
    from public.orders as o
    left join lateral (
      select max(created_at) as locked_at from public.order_events
       where order_id = o.id and event = 'handoff_locked') as e on true
   where o.status = 'paid' and o.handoff_locked;
  if v_a > 0 then
    alert_key := 'held_handoffs';
    alert_severity := 'warning';
    alert_title := 'Orders on hold after wrong codes';
    alert_detail := format(
      '%s on hold after 5 wrong handoff codes. Check the chat for signs of fraud, then release '
      'or refund it in the console under Orders.',
      private.count_of(v_a, 'order is', 'orders are'));
    alert_items := v_a;
    alert_newest_at := v_newest;
    return next;
  end if;

  -- Buyer Protection disputes. Buyer Protection says staff usually decide within 3
  -- business days. One whose payment the buyer's bank is disputing too waits for the bank
  -- (the chargebacks check), and so does an order a chargeback alone holds.
  select count(*),
         count(*) filter (where d.created_at < now() - interval '2 days'),
         max(d.created_at)
    into v_a, v_b, v_newest
    from public.disputes as d
   where d.status = 'open' and private.open_chargeback(d.order_id) is null;
  if v_a > 0 then
    alert_key := 'open_disputes';
    alert_severity := 'warning';
    alert_title := 'Buyer Protection disputes to decide';
    alert_detail := format(
      '%s open%s. Buyer Protection says staff usually decide within 3 business days. They''re '
      'in the console under Orders.',
      private.count_of(v_a, 'dispute is', 'disputes are'),
      case when v_b > 0 then format(', %s for more than 2 days', v_b) else '' end);
    alert_items := v_a;
    alert_newest_at := v_newest;
    return next;
  end if;

  -- Reports and flagged listings nobody has looked at for a day.
  select count(*) into v_a from public.reports
   where status = 'open' and created_at < now() - interval '24 hours';
  select count(*) into v_b from public.listing_flags
   where status = 'open' and created_at < now() - interval '24 hours';
  if v_a + v_b > 0 then
    alert_key := 'moderation_backlog';
    alert_severity := 'warning';
    alert_title := 'Reports waiting more than a day';
    alert_detail := format(
      '%s %s waited more than a day. They''re in the console under Reports and Flagged listings.',
      array_to_string(array_remove(array[
        case when v_a > 0 then private.count_of(v_a, 'report', 'reports') end,
        case when v_b > 0 then private.count_of(v_b, 'flagged listing', 'flagged listings') end
      ], null), ' and '),
      case when v_a + v_b = 1 then 'has' else 'have' end);
    alert_items := v_a + v_b;
    alert_newest_at := null;
    return next;
  end if;

  -- What the privacy policy says goes after 90 days, still here a day later.
  select count(*) into v_a from public.notifications where created_at < now() - interval '91 days';
  v_b := 0;
  if to_regclass('auth.audit_log_entries') is not null then
    if has_table_privilege('auth.audit_log_entries', 'select') then
      select count(*) into v_b from auth.audit_log_entries
       where created_at < now() - interval '91 days';
    end if;
  end if;
  if v_a + v_b > 0 then
    alert_key := 'retention_overdue';
    alert_severity := 'warning';
    alert_title := 'Old records aren''t being deleted';
    alert_detail := format(
      'Kept past the 90 days the privacy policy promises: %s. The prune-old-records job deletes '
      'them every day at 04:17 UTC: check cron.job_run_details.',
      array_to_string(array_remove(array[
        case when v_a > 0 then private.count_of(v_a, 'notification', 'notifications') end,
        case when v_b > 0 then private.count_of(v_b, 'sign-in record', 'sign-in records') end
      ], null), ' and '));
    alert_items := v_a + v_b;
    alert_newest_at := null;
    return next;
  end if;

  -- Vault secrets the background work needs (docs/launch/production.md).
  select array_agg(n.name order by n.ord) into v_missing
    from unnest(array['jobs_function_url', 'jobs_function_secret', 'notify_function_url',
                      'notify_function_secret', 'alerts_webhook_url'])
           with ordinality as n (name, ord)
   where not exists (select 1 from vault.secrets as s where s.name = n.name);
  if v_missing is not null then
    alert_key := 'setup_incomplete';
    alert_severity := 'warning';
    alert_title := 'Background work isn''t set up';
    alert_detail := format('Vault has no %s. ', array_to_string(v_missing, ', '))
      || array_to_string(array_remove(array[
           case when v_missing && array['jobs_function_url', 'jobs_function_secret'] then
             'Scheduled Stripe work (refunds after missed handoffs, transfers to sellers, cash out '
             'retries) doesn''t run.' end,
           case when v_missing && array['notify_function_url', 'notify_function_secret'] then
             'Push notifications aren''t sent.' end,
           case when 'alerts_webhook_url' = any (v_missing) then
             'Alerts only show on the console''s dashboard.' end
         ], null), ' ')
      || ' See docs/launch/production.md.';
    alert_items := cardinality(v_missing);
    alert_newest_at := null;
    return next;
  end if;
end;
$$;

-- The text of an alert message.
create function private.alert_message(p_alert private.ops_alerts, p_kind text)
returns text
language sql
stable
set search_path = ''
as $$
  select case p_kind
    when 'resolved' then
      format('✅ Cirqlu alert resolved after %s: %s',
             private.format_duration(now() - p_alert.opened_at), p_alert.title)
    when 'reminder' then
      format(E'%s Cirqlu alert, open for %s: %s\n%s',
             case p_alert.severity when 'critical' then '🔴' else '🟠' end,
             private.format_duration(now() - p_alert.opened_at), p_alert.title, p_alert.detail)
    else
      format(E'%s Cirqlu alert: %s\n%s',
             case p_alert.severity when 'critical' then '🔴' else '🟠' end,
             p_alert.title, p_alert.detail)
  end;
$$;

create function private.post_alert(p_url text, p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := p_url,
    body := jsonb_build_object('text', p_text),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 10000);
end;
$$;

-- Runs the checks, keeps private.ops_alerts up to date and sends the messages that are due.
-- pg_cron runs it every 5 minutes. Returns how many alerts are open.
create function public.run_health_checks()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_webhook text;
  v_heartbeat text;
  v_check record;
  v_alert private.ops_alerts;
  v_keys text[] := array[]::text[];
  v_kind text;
  v_open integer;
begin
  select decrypted_secret into v_webhook from vault.decrypted_secrets where name = 'alerts_webhook_url';
  select decrypted_secret into v_heartbeat from vault.decrypted_secrets where name = 'alerts_heartbeat_url';

  for v_check in select * from private.health_checks() loop
    v_keys := v_keys || v_check.alert_key;
    insert into private.ops_alerts as a (key, severity, title, detail, items, newest_at)
    values (v_check.alert_key, v_check.alert_severity, v_check.alert_title, v_check.alert_detail,
            v_check.alert_items, v_check.alert_newest_at)
    on conflict (key) do update
      set severity = excluded.severity,
          title = excluded.title,
          detail = excluded.detail,
          items = excluded.items,
          newest_at = excluded.newest_at,
          checked_at = now(),
          -- An alert that had cleared starts over.
          opened_at = case when a.resolved_at is null then a.opened_at else now() end,
          notified_at = case when a.resolved_at is null then a.notified_at end,
          notified_newest_at = case when a.resolved_at is null then a.notified_newest_at end,
          resolved_at = null
    returning * into v_alert;

    -- Without a webhook nothing is marked sent, so setting one up sends what's open.
    continue when v_webhook is null;
    v_kind := case
      when v_alert.notified_at is null then 'open'
      when v_alert.newest_at > coalesce(v_alert.notified_newest_at, '-infinity') then 'open'
      when v_alert.notified_at <= now() - case v_alert.severity
                                            when 'critical' then interval '1 hour'
                                            else interval '1 day' end then 'reminder'
    end;
    continue when v_kind is null;
    perform private.post_alert(v_webhook, private.alert_message(v_alert, v_kind));
    update private.ops_alerts
       set notified_at = now(), notified_newest_at = v_alert.newest_at
     where key = v_alert.key;
  end loop;

  for v_alert in
    update private.ops_alerts
       set resolved_at = now(), checked_at = now()
     where resolved_at is null and key <> all (v_keys)
    returning *
  loop
    if v_webhook is not null and v_alert.notified_at is not null then
      perform private.post_alert(v_webhook, private.alert_message(v_alert, 'resolved'));
    end if;
  end loop;

  select count(*) into v_open from private.ops_alerts where resolved_at is null;
  insert into private.health_status (id, checked_at, open_alerts) values (true, now(), v_open)
  on conflict (id) do update
    set checked_at = excluded.checked_at, open_alerts = excluded.open_alerts;

  -- "Still running": the heartbeat service alerts when these stop.
  if v_heartbeat is not null then
    perform net.http_get(url := v_heartbeat, timeout_milliseconds := 10000);
  end if;
  return v_open;
end;
$$;

-- For the console's dashboard: the open alerts, and when the checks last ran.
create function public.staff_alerts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.staff_role();
  return jsonb_build_object(
    'checked_at', (select checked_at from private.health_status),
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object(
               'key', a.key, 'severity', a.severity, 'title', a.title, 'detail', a.detail,
               'items', a.items, 'opened_at', a.opened_at, 'notified_at', a.notified_at)
             order by a.severity = 'critical' desc, a.opened_at, a.key)
        from private.ops_alerts as a
       where a.resolved_at is null), '[]'::jsonb));
end;
$$;

select cron.schedule('health-checks', '*/5 * * * *', 'select public.run_health_checks()');

-- ---------------------------------------------------------------------------------------
-- Retention
-- ---------------------------------------------------------------------------------------

-- Deletes what the privacy policy says goes after 90 days: in-app notifications, and the
-- sign-in records Supabase Auth keeps in auth.audit_log_entries. Also old job run logs
-- (pg_cron keeps every run) and alerts that cleared long ago. Daily at 04:17 UTC.
create function private.prune_old_records()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_notifications integer;
  v_sign_ins integer := 0;
  v_job_runs integer;
  v_alerts integer;
begin
  delete from public.notifications where created_at < now() - interval '90 days';
  get diagnostics v_notifications = row_count;

  if to_regclass('auth.audit_log_entries') is not null then
    if has_table_privilege('auth.audit_log_entries', 'delete') then
      delete from auth.audit_log_entries where created_at < now() - interval '90 days';
      get diagnostics v_sign_ins = row_count;
    end if;
  end if;

  delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '14 days';
  get diagnostics v_job_runs = row_count;

  delete from private.ops_alerts where resolved_at < now() - interval '90 days';
  get diagnostics v_alerts = row_count;

  return jsonb_build_object('notifications', v_notifications, 'sign_in_records', v_sign_ins,
                            'job_runs', v_job_runs, 'resolved_alerts', v_alerts);
end;
$$;

select cron.schedule('prune-old-records', '17 4 * * *', 'select private.prune_old_records()');

-- ---------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------

revoke all on table private.ops_alerts, private.health_status from public, anon, authenticated;

revoke execute on function
  private.count_of(bigint, text, text),
  private.format_duration(interval),
  private.health_checks(),
  private.alert_message(private.ops_alerts, text),
  private.post_alert(text, text),
  private.prune_old_records()
from public, anon, authenticated;

revoke execute on function public.run_health_checks(), public.staff_alerts() from public, anon;
revoke execute on function public.run_health_checks() from authenticated;
grant execute on function public.run_health_checks() to service_role;

-- It checks the caller is staff.
grant execute on function public.staff_alerts() to authenticated;
