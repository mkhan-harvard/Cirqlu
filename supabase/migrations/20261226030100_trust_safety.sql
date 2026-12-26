-- Cirqlu: trust and safety. Moderation, prohibited-item screening, rate limits, dispute
-- decisions, account suspension and deletion, and what the admin console reads.
--
-- Moderators (profiles.role 'moderator') work the reports queue: they take down listings
-- and messages and suspend accounts. Admins can also ban accounts, decide disputes, refund
-- orders and change fees and campuses. Every action is written to moderation_actions.
--
-- Staff actions check the caller's role and status in profiles, not the copy in their access
-- token, so a demoted or suspended moderator loses access at once. Reads use the token's
-- copy (is_staff()), which changes when the token is next refreshed, within the hour.
-- Money decisions are SQL functions like the rest of the order state machine; the admin
-- Edge Function calls them with the admin's token and then does the Stripe work.

-- ---------------------------------------------------------------------------------------
-- Profiles: deleted accounts
-- ---------------------------------------------------------------------------------------

-- Set when a student deletes their account. The profile stays, anonymized, so their
-- classmates' chats, orders and reviews still make sense.
alter table public.profiles add column deleted_at timestamptz;

-- Write policies use this. Suspended, banned and deleted accounts can't change anything.
create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
     where id = auth.uid() and status = 'active' and deleted_at is null
  );
$$;

-- As before, and deleted accounts get no tokens either. Staff whose account isn't active get
-- the student role, so their next token can't read what staff read.
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := event -> 'claims';
  v_profile record;
begin
  select p.campus_id, p.role, p.status, p.deleted_at
    into v_profile
    from public.profiles as p
   where p.id = (event ->> 'user_id')::uuid;

  if not found then
    return jsonb_build_object('claims', v_claims);
  end if;

  if v_profile.status = 'banned' then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'This account has been banned.'));
  end if;
  if v_profile.deleted_at is not null then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'This account was deleted.'));
  end if;

  v_claims := v_claims || jsonb_build_object(
    'campus_id', v_profile.campus_id,
    'app_role', case when v_profile.status = 'active' then v_profile.role else 'user' end,
    'account_status', v_profile.status);

  return jsonb_build_object('claims', v_claims);
end;
$$;

-- ---------------------------------------------------------------------------------------
-- The moderation log
-- ---------------------------------------------------------------------------------------

-- Every staff action, who took it and why. Removed messages keep their text here.
create table public.moderation_actions (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (action in (
    'close_report', 'remove_listing', 'restore_listing', 'clear_flag', 'remove_message',
    'suspend_user', 'ban_user', 'reactivate_user', 'unlock_handoff', 'resolve_dispute',
    'refund_order', 'update_fees', 'update_campus')),
  target_user_id uuid references public.profiles (id) on delete set null,
  listing_id uuid references public.listings (id) on delete set null,
  message_id uuid references public.messages (id) on delete set null,
  report_id uuid references public.reports (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  campus_id uuid references public.campuses (id) on delete set null,
  -- Why. For suspensions and removals, the student sees it.
  reason text check (char_length(reason) <= 1000),
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index moderation_actions_created_idx on public.moderation_actions (created_at desc);
create index moderation_actions_user_idx on public.moderation_actions (target_user_id, created_at desc)
  where target_user_id is not null;
create index moderation_actions_listing_idx on public.moderation_actions (listing_id)
  where listing_id is not null;
create index moderation_actions_order_idx on public.moderation_actions (order_id)
  where order_id is not null;

create function private.log_moderation(
  p_action text,
  p_reason text,
  p_target_user_id uuid default null,
  p_listing_id uuid default null,
  p_message_id uuid default null,
  p_report_id uuid default null,
  p_order_id uuid default null,
  p_campus_id uuid default null,
  p_data jsonb default '{}'
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.moderation_actions (
    actor_id, action, reason, target_user_id, listing_id, message_id, report_id, order_id,
    campus_id, data)
  values (
    auth.uid(), p_action, left(p_reason, 1000), p_target_user_id, p_listing_id, p_message_id,
    p_report_id, p_order_id, p_campus_id, coalesce(p_data, '{}'));
$$;

-- ---------------------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------------------

-- The caller's role if they're an active moderator or admin right now, else an error.
create function private.staff_role(p_admin_only boolean default false)
returns public.app_role
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
begin
  select role into v_role from public.profiles
   where id = auth.uid() and status = 'active' and deleted_at is null;
  if v_role is null or v_role = 'user' then
    raise exception 'Only Cirqlu staff can do this.' using errcode = '42501';
  end if;
  if p_admin_only and v_role <> 'admin' then
    raise exception 'Only admins can do this.' using errcode = '42501';
  end if;
  return v_role;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------------------

alter table public.reports
  add column resolved_by uuid references public.profiles (id) on delete set null,
  add column resolved_at timestamptz,
  -- What the moderator decided, for the record. Reporters don't see it.
  add column resolution_note text check (char_length(resolution_note) <= 1000);

create index reports_reported_user_idx on public.reports (reported_user_id)
  where reported_user_id is not null;
create index reports_listing_idx on public.reports (listing_id) where listing_id is not null;
create index reports_conversation_idx on public.reports (conversation_id)
  where conversation_id is not null;
create index reports_message_idx on public.reports (message_id) where message_id is not null;

-- Marks open reports resolved after a moderator acted on them, and thanks each reporter.
create function private.resolve_reports(p_report_ids uuid[], p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  with closed as (
    update public.reports
       set status = 'resolved', resolved_by = auth.uid(), resolved_at = now(),
           resolution_note = left(p_note, 1000)
     where id = any (p_report_ids) and status = 'open'
    returning reporter_id
  )
  insert into public.notifications (user_id, kind, title, body)
  select distinct reporter_id, 'report_resolved'::public.notification_kind, 'Thanks for your report',
         'We looked into what you reported and took action. Thanks for helping keep Cirqlu safe.'
    from closed;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Listings: removal by moderators
-- ---------------------------------------------------------------------------------------

alter table public.listings
  add column removed_at timestamptz,
  -- Shown to the seller.
  add column removed_reason text check (char_length(removed_reason) <= 500),
  -- What the listing was, to put it back if it's restored.
  add column status_before_removal public.listing_status,
  -- 'moderation': a moderator took it down. 'account': its seller's account was suspended
  -- or banned, and it comes back if the account is reactivated.
  add column removal_kind text check (removal_kind in ('moderation', 'account')),
  add constraint listings_removed_fields check (
    status <> 'removed'
    or (removed_at is not null and removal_kind is not null and status_before_removal is not null)),
  drop constraint listings_in_stock,
  add constraint listings_in_stock check (quantity > 0 or status in ('reserved', 'sold', 'removed'));

-- Runs as the caller, before listings_before_write (triggers fire in name order): a
-- removed listing can't be changed from the app, and new listings are rate-limited (50 a
-- day, 20 going live a day). The seller is always the caller here.
create function public.listings_access_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_api_request() then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'removed' then
    raise exception 'Cirqlu took this listing down, so it can''t be changed.' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and (
    select count(*) from public.listings
     where seller_id = auth.uid() and created_at > now() - interval '1 day'
  ) >= 50 then
    raise exception 'You''ve made a lot of listings today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  -- Going live for the first time. Relisting doesn't count.
  if new.status = 'active' and (tg_op = 'INSERT' or old.published_at is null) and (
    select count(*) from public.listings
     where seller_id = auth.uid() and published_at > now() - interval '1 day'
  ) >= 20 then
    raise exception 'You''ve posted a lot of listings today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger listings_access_guard
  before insert or update on public.listings
  for each row execute function public.listings_access_guard();

-- ---------------------------------------------------------------------------------------
-- Prohibited-item screening
-- ---------------------------------------------------------------------------------------

-- Words and phrases that suggest something Cirqlu doesn't allow. A match doesn't block the
-- listing: it goes to the moderators' queue. Each pattern is a regular expression matched
-- case-insensitively against the title and description; \m and \M are word boundaries.
create table public.prohibited_terms (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in (
    'alcohol', 'drugs', 'weapons', 'prescription_drugs', 'fake_ids', 'academic_dishonesty',
    'other')),
  pattern text not null unique check (char_length(pattern) between 2 and 200),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Refuses patterns Postgres can't compile, which would break every listing write.
create function public.prohibited_terms_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform '' ~* new.pattern;
  return new;
exception when invalid_regular_expression then
  raise exception 'That pattern isn''t a valid regular expression.' using errcode = '22023';
end;
$$;

create trigger prohibited_terms_check
  before insert or update of pattern on public.prohibited_terms
  for each row execute function public.prohibited_terms_check();

-- Kept narrow on purpose (no "molly", "cart" or "magazine"), and with exceptions for
-- everyday things like wine glasses, massage guns and passport photos.
insert into public.prohibited_terms (category, pattern) values
  ('alcohol', '\m(alcohol|liquor|vodka|tequila|whiske?y|bourbon|rum|champagne|prosecco)\M'),
  ('alcohol', '\m(beers?|kegs?|hard seltzers?|white claws?|jungle juice)\M'),
  ('alcohol', '\mwine\M(?! ?glass)'),
  ('drugs', '\m(weed|marijuana|cannabis|thc|cbd|edibles|dab pens?)\M'),
  ('drugs', '\m(cocaine|mdma|ecstasy|lsd|acid tabs?|shrooms|psilocybin|ketamine)\M'),
  ('drugs', '\m(vapes?|juuls?|nicotine pouches|zyns?)\M'),
  ('prescription_drugs', '\m(adderall|ritalin|vyvanse|concerta|modafinil|xanax|valium|klonopin)\M'),
  ('prescription_drugs', '\m(oxycodone|oxycontin|percocet|vicodin|codeine|tramadol|fentanyl)\M'),
  ('prescription_drugs', '\m(ozempic|wegovy|accutane|viagra|antibiotics)\M'),
  ('prescription_drugs', '\mprescription\M(?! ?(glasses|sunglasses|lenses|goggles))'),
  ('prescription_drugs', '\m(rx|script) (pills|meds)\M'),
  ('weapons',
   '(?<!(glue|nerf|heat|massage|staple|caulk|caulking|spray|paint|water|squirt|foam|bubble|toy|label|price|tattoo|nail|rivet|grease|soldering|hot glue) )\mguns?\M'),
  ('weapons', '\m(firearms?|pistols?|rifles?|shotguns?|handguns?|glocks?|ar-?15|ammo|ammunition)\M'),
  ('weapons', '\m(tasers?|brass knuckles|switchblades?|butterfly knife|balisong)\M'),
  ('weapons', '\m(crossbows?|machetes?|nunchucks?|throwing stars?)\M'),
  ('fake_ids', '\m(fake ids?|fake identification|novelty ids?|scannable ids?|fake licen[cs]es?)\M'),
  ('fake_ids', '\m(driver''?s licen[cs]es?|social security cards?)\M'),
  ('fake_ids', '\mpassports?\M(?! ?(photos?|pictures?|pics|holders?|covers?|cases?|wallets?))'),
  ('academic_dishonesty', '\m(write|writing) (your|ur) (essays?|papers?|thesis|assignments?)\M'),
  ('academic_dishonesty', '\m(essay|paper) writing (service|help)\M'),
  ('academic_dishonesty', '\m(do|doing|finish) (your|ur) (homework|hw|psets?|problem sets?)\M'),
  ('academic_dishonesty', '\mtake (your|ur) (exams?|tests?|quiz(zes)?|midterms?|finals?|class(es)?)\M'),
  ('academic_dishonesty', '\m(exam|test|quiz|midterm|final|pset) answers\M'),
  ('academic_dishonesty', '\m(answer keys?|test banks?|solutions? manuals?)\M'),
  ('academic_dishonesty', '\mghost ?writ(e|er|ers|ing)\M');

-- Listings the screening matched, for a moderator to look at.
create table public.listing_flags (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  campus_id uuid not null references public.campuses (id),
  categories text[] not null,
  -- The words that matched.
  matches text[] not null,
  -- 'cleared': a moderator found nothing wrong. 'removed': the listing came down.
  status text not null default 'open' check (status in ('open', 'cleared', 'removed')),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index listing_flags_one_open_idx on public.listing_flags (listing_id)
  where status = 'open';
create index listing_flags_queue_idx on public.listing_flags (campus_id, created_at)
  where status = 'open';

-- The prohibited terms a text matches: each term's category and the words it matched.
create function private.screen_text(p_text text)
returns table (category text, match text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.category, lower((regexp_match(p_text, '(' || t.pattern || ')', 'i'))[1])
    from public.prohibited_terms as t
   where t.is_active and p_text ~* t.pattern;
$$;

-- Screens live listings when they're posted, edited or relisted. Listings staff put back
-- up aren't screened again, and a listing a moderator cleared isn't flagged again for the
-- same words.
create function public.listings_screen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_categories text[];
  v_matches text[];
begin
  if new.status <> 'active' or (
    tg_op = 'UPDATE' and (
      old.status = 'removed'
      or (old.status = 'active'
          and (new.title, new.description) is not distinct from (old.title, old.description)))
  ) then
    return null;
  end if;

  select array_agg(distinct s.category order by s.category),
         array_agg(distinct s.match order by s.match)
    into v_categories, v_matches
    from private.screen_text(new.title || E'\n' || new.description) as s;
  if v_categories is null or exists (
    select 1 from public.listing_flags
     where listing_id = new.id and status = 'cleared' and matches = v_matches
  ) then
    return null;
  end if;

  insert into public.listing_flags (listing_id, campus_id, categories, matches)
  values (new.id, new.campus_id, v_categories, v_matches)
  on conflict (listing_id) where status = 'open'
  do update set categories = excluded.categories, matches = excluded.matches, updated_at = now();
  return null;
end;
$$;

create trigger listings_screen
  after insert or update of title, description, status on public.listings
  for each row execute function public.listings_screen();

-- ---------------------------------------------------------------------------------------
-- Rate limits
-- ---------------------------------------------------------------------------------------
-- Sign-in codes are limited by Supabase Auth (supabase/config.jsonc, and the dashboard for
-- hosted projects). Reports were limited in the chat migration (20 a day).

create index messages_sender_idx on public.messages (sender_id, created_at desc)
  where sender_id is not null;
create index offers_creator_idx on public.offers (created_by, created_at desc);
create index conversations_buyer_created_idx on public.conversations (buyer_id, created_at desc);

-- Messages from the app: 30 a minute and 1,000 a day.
create function private.check_message_rate(p_sender_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.messages
       where sender_id = p_sender_id and created_at > now() - interval '1 minute') >= 30 then
    raise exception 'You''re sending messages too fast. Wait a moment, then try again.'
      using errcode = 'P0001';
  end if;
  if (select count(*) from public.messages
       where sender_id = p_sender_id and created_at > now() - interval '1 day') >= 1000 then
    raise exception 'You''ve sent a lot of messages today. Try again tomorrow.' using errcode = 'P0001';
  end if;
end;
$$;

-- Runs as the caller (after messages_before_insert, which sets the sender), so
-- is_api_request() can tell messages from the app from notices written by functions.
create function public.messages_rate_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_api_request() then
    perform private.check_message_rate(new.sender_id);
  end if;
  return new;
end;
$$;

create trigger messages_rate_limit
  before insert on public.messages
  for each row execute function public.messages_rate_limit();

-- Offers and counteroffers: 30 an hour. They're only made through functions.
create function public.offers_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.offers
       where created_by = new.created_by and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'You''ve made a lot of offers in the last hour. Try again later.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger offers_rate_limit
  before insert on public.offers
  for each row execute function public.offers_rate_limit();

-- New chats: 50 a day.
create function public.conversations_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.conversations
       where buyer_id = new.buyer_id and created_at > now() - interval '1 day') >= 50 then
    raise exception 'You''ve started a lot of chats today. Try again tomorrow.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger conversations_rate_limit
  before insert on public.conversations
  for each row execute function public.conversations_rate_limit();

-- Unpaid orders hold items for other students, so a buyer can have 5 at a time.
create function public.orders_hold_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.orders
       where buyer_id = new.buyer_id and status = 'awaiting_payment' and payment_due_at > now()) >= 5 then
    raise exception 'You have 5 orders waiting for payment. Pay for or cancel one first.'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger orders_hold_limit
  before insert on public.orders
  for each row execute function public.orders_hold_limit();

-- ---------------------------------------------------------------------------------------
-- Orders: partial refunds and closures by Cirqlu
-- ---------------------------------------------------------------------------------------

-- A partial refund after a dispute comes out of the seller's share; Cirqlu keeps its fee.
alter table public.orders
  add column seller_refund_cents integer not null default 0 check (seller_refund_cents >= 0),
  drop constraint orders_fees_fit,
  add constraint orders_fees_fit check (promo_fee_cents + seller_refund_cents <= item_cents),
  drop constraint orders_cancel_reason_check,
  add constraint orders_cancel_reason_check check (cancel_reason in (
    'buyer_cancelled', 'seller_cancelled', 'payment_timeout', 'no_handoff',
    'paid_after_cancel', 'dispute_refund', 'admin_refund', 'listing_removed', 'account_closed'));

alter table public.orders
  alter column seller_payout_cents
  set expression as (item_cents - promo_fee_cents - seller_refund_cents);

grant select (seller_refund_cents) on public.orders to authenticated;

alter table public.disputes
  add column resolution_note text check (char_length(resolution_note) <= 1000);

-- The buyer and seller read Cirqlu's decision and its note on their order, but not which
-- staff member made it. The console finds that in moderation_actions.
revoke select on public.disputes from authenticated;
grant select (id, order_id, opened_by, reason, details, status, resolution, resolution_note,
              resolved_at, created_at)
  on public.disputes to authenticated;

-- Released orders can still owe a partial refund.
drop index public.orders_stripe_todo_idx;
create index orders_stripe_todo_idx on public.orders (seller_id)
  where (status = 'released' and (transferred_at is null or refund_issued_at is null))
     or (status = 'refunded' and refund_issued_at is null)
     or (status = 'cancelled' and stripe_payment_intent_id is not null and payment_cancelled_at is null);

-- As before, plus the partial refund of a released order.
create or replace function public.pending_stripe_actions(p_order_id uuid default null, p_seller_id uuid default null)
returns table (
  order_id uuid,
  action text,
  payment_intent_id text,
  charge_id text,
  amount_cents integer,
  destination text
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, 'cancel_payment', o.stripe_payment_intent_id, null::text, null::integer, null::text
    from public.orders as o
   where o.status = 'cancelled' and o.stripe_payment_intent_id is not null
     and o.payment_cancelled_at is null
     and (p_order_id is null or o.id = p_order_id) and (p_seller_id is null or o.seller_id = p_seller_id)
  union all
  select o.id, 'refund', o.stripe_payment_intent_id, o.stripe_charge_id,
         coalesce(o.refund_cents, o.total_cents), null::text
    from public.orders as o
   where (o.status = 'refunded' or (o.status = 'released' and o.refund_cents > 0))
     and o.refund_issued_at is null and o.stripe_charge_id is not null
     and (p_order_id is null or o.id = p_order_id) and (p_seller_id is null or o.seller_id = p_seller_id)
  union all
  select o.id, 'transfer', o.stripe_payment_intent_id, o.stripe_charge_id, o.seller_payout_cents,
         a.stripe_account_id
    from public.orders as o
    join public.seller_accounts as a on a.user_id = o.seller_id and a.transfers_enabled
   where o.status = 'released' and o.transferred_at is null and o.stripe_charge_id is not null
     and (p_order_id is null or o.id = p_order_id) and (p_seller_id is null or o.seller_id = p_seller_id);
$$;

-- As before, and a released order's partial refund is recorded the same way.
create or replace function public.record_refund(p_order_id uuid, p_refund_id text, p_amount_cents integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.refund_issued_at is not null or not (
    v_order.status = 'refunded' or (v_order.status = 'released' and v_order.refund_cents > 0)
  ) then
    return;
  end if;
  update public.orders
     set refund_issued_at = now(), stripe_refund_id = p_refund_id, updated_at = now()
   where id = p_order_id;
  insert into public.ledger_entries (order_id, user_id, kind, amount_cents, stripe_object_id)
  values (p_order_id, v_order.buyer_id, 'refund', -p_amount_cents, p_refund_id)
  on conflict do nothing;
  perform private.log_order_event(p_order_id, null, 'refund_issued',
    jsonb_build_object('amount_cents', p_amount_cents));
end;
$$;

-- Marks a handed-over item's listing sold once nothing else is open on it.
create function private.settle_listing(p_order public.orders)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_order.kind = 'item' then
    update public.listings
       set status = 'sold'
     where id = p_order.listing_id and status = 'reserved' and quantity = 0
       and not exists (
         select 1 from public.orders
          where listing_id = p_order.listing_id and id <> p_order.id
            and status in ('awaiting_payment', 'paid', 'handed_off', 'disputed'));
  end if;
end;
$$;

-- Ends unpaid orders when Cirqlu closes their listing or an account (p_closed_user), and
-- tells the other person. The jobs function cancels their PaymentIntents.
create function private.end_unpaid_orders(p_order_ids uuid[], p_reason text, p_closed_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  for v_order in
    select * from public.orders
     where id = any (p_order_ids) and status = 'awaiting_payment'
     order by id
     for update
  loop
    update public.orders
       set status = 'cancelled', cancel_reason = p_reason, cancelled_at = now(), updated_at = now()
     where id = v_order.id
    returning * into v_order;
    perform private.restock(v_order);
    perform private.log_order_event(v_order.id, auth.uid(), 'cancelled',
      jsonb_build_object('reason', p_reason));
    perform private.notify_order(v_order,
      case when p_closed_user = v_order.buyer_id then v_order.seller_id else v_order.buyer_id end,
      'order_cancelled', 'Order cancelled',
      format('Cirqlu cancelled the order for %s before payment. No money changed hands.',
             v_order.title));
    perform private.order_notice(v_order, 'order_cancelled',
      'Cirqlu cancelled this order before payment.');
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- What staff can read
-- ---------------------------------------------------------------------------------------

-- Staff read a conversation only when they need to: it was reported, it's between a
-- reporter and the person they reported, or one of its orders is disputed or on hold.
create function private.staff_can_read_conversation(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_staff() and exists (
    select 1 from public.conversations as c
     where c.id = p_conversation_id
       and (
         exists (
           select 1 from public.reports as r
            where r.conversation_id = c.id
               or (r.reporter_id in (c.buyer_id, c.seller_id)
                   and r.reported_user_id in (c.buyer_id, c.seller_id)))
         or exists (
           select 1 from public.orders as o
            where o.conversation_id = c.id
              and (o.status = 'disputed' or o.handoff_locked
                   or exists (select 1 from public.disputes as d where d.order_id = o.id)))
       )
  );
$$;

grant select on public.reports to authenticated;
create policy "Staff see reports"
  on public.reports for select
  to authenticated
  using ((select public.is_staff()));

create policy "Staff read conversations they need to"
  on public.conversations for select
  to authenticated
  using ((select public.is_staff()) and private.staff_can_read_conversation(id));

create policy "Staff read messages in conversations they need to"
  on public.messages for select
  to authenticated
  using ((select public.is_staff()) and private.staff_can_read_conversation(conversation_id));

create policy "Staff see photos in conversations they need to"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'chat-media'
    and (select public.is_staff())
    and private.staff_can_read_conversation(private.try_uuid((storage.foldername(name))[1]))
  );

create policy "Staff see offers in conversations they need to"
  on public.offers for select
  to authenticated
  using ((select public.is_staff()) and private.staff_can_read_conversation(conversation_id));

create policy "Staff see all orders"
  on public.orders for select
  to authenticated
  using ((select public.is_staff()));

create policy "Staff see order timelines"
  on public.order_events for select
  to authenticated
  using ((select public.is_staff()));

create policy "Staff see disputes"
  on public.disputes for select
  to authenticated
  using ((select public.is_staff()));

create policy "Staff see payout accounts"
  on public.seller_accounts for select
  to authenticated
  using ((select public.is_staff()));

create policy "Staff see cash outs"
  on public.cashouts for select
  to authenticated
  using ((select public.is_staff()));

grant select on public.ledger_entries to authenticated;
create policy "Staff see the ledger"
  on public.ledger_entries for select
  to authenticated
  using ((select public.is_staff()));

create policy "Staff see reviews"
  on public.reviews for select
  to authenticated
  using ((select public.is_staff()));

alter table public.moderation_actions enable row level security;
alter table public.prohibited_terms enable row level security;
alter table public.listing_flags enable row level security;
revoke all on table public.moderation_actions, public.prohibited_terms, public.listing_flags
  from anon, authenticated;

grant select on public.moderation_actions to authenticated;
create policy "Staff see the moderation log"
  on public.moderation_actions for select
  to authenticated
  using ((select public.is_staff()));

grant select on public.prohibited_terms to authenticated;
create policy "Staff see the screening terms"
  on public.prohibited_terms for select
  to authenticated
  using ((select public.is_staff()));

grant select on public.listing_flags to authenticated;
create policy "Staff see flagged listings"
  on public.listing_flags for select
  to authenticated
  using ((select public.is_staff()));

-- ---------------------------------------------------------------------------------------
-- Moderation: reports, listings, messages and accounts
-- ---------------------------------------------------------------------------------------

-- Closes a report without other action: 'resolved' (handled outside Cirqlu, say by email)
-- or 'dismissed' (nothing wrong). Reporters are thanked only when it's resolved.
create function public.staff_close_report(
  p_report_id uuid, p_status public.report_status, p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.reports;
  v_note text := nullif(trim(p_note), '');
begin
  perform private.staff_role();
  if p_status is null or p_status = 'open' then
    raise exception 'Resolve or dismiss the report.' using errcode = '22023';
  end if;
  select * into v_report from public.reports where id = p_report_id for update;
  if v_report.id is null then
    raise exception 'Report not found.' using errcode = 'P0002';
  end if;
  if v_report.status <> 'open' then
    raise exception 'This report is already closed.' using errcode = '22023';
  end if;

  if p_status = 'resolved' then
    perform private.resolve_reports(array[p_report_id], v_note);
  else
    update public.reports
       set status = 'dismissed', resolved_by = auth.uid(), resolved_at = now(),
           resolution_note = left(v_note, 1000)
     where id = p_report_id;
  end if;
  perform private.log_moderation('close_report', v_note, v_report.reported_user_id,
    v_report.listing_id, v_report.message_id, p_report_id, null, v_report.campus_id,
    jsonb_build_object('status', p_status));
end;
$$;

-- Takes a listing down ('remove'), puts it back ('restore'), or marks its screening flag
-- a false alarm ('clear_flag'). Removing ends its unpaid orders and pending offers,
-- resolves reports about it and tells the seller why. Returns the listing's new status.
create function public.staff_moderate_listing(
  p_listing_id uuid, p_action text, p_reason text default null, p_report_id uuid default null
)
returns public.listing_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(trim(p_reason), '');
  v_listing public.listings;
  v_seller_status public.account_status;
begin
  perform private.staff_role();
  select * into v_listing from public.listings where id = p_listing_id for update;
  if v_listing.id is null then
    raise exception 'Listing not found.' using errcode = 'P0002';
  end if;

  if p_action = 'remove' then
    if v_listing.status = 'removed' then
      raise exception 'This listing is already down.' using errcode = '22023';
    end if;
    if v_reason is null then
      raise exception 'Say why it''s coming down. The seller sees this.' using errcode = '22023';
    end if;
    if exists (select 1 from public.orders
                where listing_id = p_listing_id and status in ('paid', 'handed_off', 'disputed')) then
      raise exception 'This listing has paid orders. Refund or finish them first.' using errcode = '22023';
    end if;

    perform private.end_unpaid_orders(
      array(select id from public.orders where listing_id = p_listing_id and status = 'awaiting_payment'),
      'listing_removed', v_listing.seller_id);
    -- In SET, "status" is the listing's status before this update (after any restock).
    update public.listings
       set status_before_removal = status, status = 'removed', removed_at = now(),
           removed_reason = left(v_reason, 500), removal_kind = 'moderation'
     where id = p_listing_id
    returning * into v_listing;
    update public.offers
       set status = 'withdrawn', responded_at = now(), updated_at = now()
     where listing_id = p_listing_id and status = 'pending';
    update public.listing_flags
       set status = 'removed', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
     where listing_id = p_listing_id and status = 'open';
    perform private.resolve_reports(
      array(select id from public.reports where listing_id = p_listing_id and status = 'open')
        || p_report_id,
      v_reason);
    insert into public.notifications (user_id, kind, title, body, data)
    values (v_listing.seller_id, 'listing_removed', 'Listing taken down',
            left(format('Cirqlu took down "%s": %s', v_listing.title, v_reason), 300),
            jsonb_build_object('listing_id', p_listing_id));
    perform private.log_moderation('remove_listing', v_reason, v_listing.seller_id, p_listing_id,
      null, p_report_id, null, v_listing.campus_id);

  elsif p_action = 'restore' then
    if v_listing.status <> 'removed' or v_listing.removal_kind <> 'moderation' then
      raise exception 'Only listings a moderator took down can be restored.' using errcode = '22023';
    end if;
    select status into v_seller_status from public.profiles where id = v_listing.seller_id;
    if v_seller_status <> 'active' then
      raise exception 'The seller''s account isn''t active. Reactivate it first.' using errcode = '22023';
    end if;
    update public.listings
       set status = status_before_removal, status_before_removal = null, removed_at = null,
           removed_reason = null, removal_kind = null
     where id = p_listing_id
    returning * into v_listing;
    insert into public.notifications (user_id, kind, title, body, data)
    values (v_listing.seller_id, 'listing_restored', 'Listing restored',
            left(format('"%s" is back on Cirqlu.', v_listing.title), 300),
            jsonb_build_object('listing_id', p_listing_id));
    perform private.log_moderation('restore_listing', v_reason, v_listing.seller_id, p_listing_id,
      null, p_report_id, null, v_listing.campus_id);

  elsif p_action = 'clear_flag' then
    update public.listing_flags
       set status = 'cleared', reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
     where listing_id = p_listing_id and status = 'open';
    if not found then
      raise exception 'This listing isn''t flagged.' using errcode = '22023';
    end if;
    perform private.log_moderation('clear_flag', v_reason, v_listing.seller_id, p_listing_id,
      null, p_report_id, null, v_listing.campus_id);

  else
    raise exception 'Unknown action.' using errcode = '22023';
  end if;
  return v_listing.status;
end;
$$;

-- Replaces a chat message with a notice that it was removed. The moderation log keeps
-- what it said. The photo file stays in the private bucket, with nothing pointing at it.
create function public.staff_remove_message(
  p_message_id uuid, p_reason text default null, p_report_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(trim(p_reason), '');
  v_original public.messages;
  v_message public.messages;
begin
  perform private.staff_role();
  select * into v_original from public.messages where id = p_message_id for update;
  if v_original.id is null then
    raise exception 'Message not found.' using errcode = 'P0002';
  end if;
  if v_original.kind not in ('text', 'image') then
    raise exception 'Only chat messages can be removed.' using errcode = '22023';
  end if;

  update public.messages
     set kind = 'system', body = 'This message was removed by Cirqlu.', image_path = null,
         image_width = null, image_height = null, safety_flag = false,
         meta = jsonb_build_object('event', 'message_removed')
   where id = p_message_id
  returning * into v_message;
  update public.conversations
     set last_message_preview = 'Message removed', updated_at = now()
   where id = v_message.conversation_id and last_message_at = v_message.created_at;
  -- The open chat swaps the message for the notice.
  perform realtime.send(to_jsonb(v_message), 'message', 'conversation:' || v_message.conversation_id, true);

  perform private.resolve_reports(
    array(select id from public.reports where message_id = p_message_id and status = 'open')
      || p_report_id,
    v_reason);
  perform private.log_moderation('remove_message', v_reason, v_original.sender_id, null,
    p_message_id, p_report_id, null,
    (select campus_id from public.conversations where id = v_original.conversation_id),
    jsonb_build_object('body', v_original.body, 'image_path', v_original.image_path));
end;
$$;

-- Suspends, bans or reactivates an account. Suspended students can still sign in, read
-- their messages and finish paid orders, but can't post, chat or buy. Banned accounts
-- are signed out and can't sign back in. Their unpaid orders end and their live
-- listings come down until the account is reactivated. Moderators can suspend and
-- reactivate students; banning, unbanning and staff accounts need an admin.
create function public.staff_set_account_status(
  p_user_id uuid, p_status public.account_status, p_reason text default null,
  p_report_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role := private.staff_role();
  v_reason text := nullif(trim(p_reason), '');
  v_profile public.profiles;
begin
  select * into v_profile from public.profiles where id = p_user_id for update;
  if v_profile.id is null or v_profile.deleted_at is not null then
    raise exception 'Account not found.' using errcode = 'P0002';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You can''t change your own account.' using errcode = '42501';
  end if;
  if v_profile.role <> 'user' and v_role <> 'admin' then
    raise exception 'Only admins can change staff accounts.' using errcode = '42501';
  end if;
  if (p_status = 'banned' or v_profile.status = 'banned') and v_role <> 'admin' then
    raise exception 'Only admins can ban or unban accounts.' using errcode = '42501';
  end if;
  if p_status is null then
    raise exception 'Choose a status.' using errcode = '22023';
  end if;
  if p_status = v_profile.status then
    raise exception 'This account is already %.', p_status using errcode = '22023';
  end if;
  if p_status <> 'active' and v_reason is null then
    raise exception 'Say why. The student sees this.' using errcode = '22023';
  end if;

  update public.profiles set status = p_status where id = p_user_id;

  if p_status in ('suspended', 'banned') then
    perform private.end_unpaid_orders(
      array(select id from public.orders
             where p_user_id in (buyer_id, seller_id) and status = 'awaiting_payment'),
      'account_closed', p_user_id);
    update public.listings
       set status_before_removal = status, status = 'removed', removed_at = now(),
           removed_reason = 'The seller''s account isn''t active.', removal_kind = 'account'
     where seller_id = p_user_id and status = 'active';
    update public.offers
       set status = 'withdrawn', responded_at = now(), updated_at = now()
     where created_by = p_user_id and status = 'pending';
    perform private.resolve_reports(
      array(select id from public.reports where reported_user_id = p_user_id and status = 'open')
        || p_report_id,
      v_reason);
    if p_status = 'banned' then
      -- Their refresh tokens stop working, and the token hook refuses new ones.
      delete from auth.sessions where user_id = p_user_id;
    end if;
  else
    update public.listings
       set status = status_before_removal, status_before_removal = null, removed_at = null,
           removed_reason = null, removal_kind = null
     where seller_id = p_user_id and status = 'removed' and removal_kind = 'account';
  end if;

  insert into public.notifications (user_id, kind, title, body)
  values (p_user_id, 'account_status',
          case p_status when 'active' then 'Account reactivated'
                        when 'suspended' then 'Account suspended' else 'Account banned' end,
          left(case p_status
                 when 'active' then 'Your account is active again, and your listings are back up.'
                 when 'suspended' then format(
                   'Your account is suspended: %s You can still read your messages and finish paid orders. To appeal, contact Cirqlu from Settings.',
                   v_reason)
                 else format('Your account is banned: %s', v_reason)
               end, 300));
  perform realtime.send(jsonb_build_object('status', p_status), 'account', 'user:' || p_user_id, true);
  perform private.log_moderation(
    case p_status when 'active' then 'reactivate_user'
                  when 'suspended' then 'suspend_user' else 'ban_user' end,
    v_reason, p_user_id, null, null, p_report_id, null, v_profile.campus_id,
    jsonb_build_object('from', v_profile.status, 'to', p_status));
end;
$$;

-- The signed-in student's account status and, when it isn't active, why.
create function public.my_account_status()
returns table (status public.account_status, reason text, changed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.status, case when p.status <> 'active' then a.reason end, a.created_at
    from public.profiles as p
    left join lateral (
      select m.reason, m.created_at from public.moderation_actions as m
       where m.target_user_id = p.id
         and m.action in ('suspend_user', 'ban_user', 'reactivate_user')
       order by m.id desc
       limit 1
    ) as a on true
   where p.id = auth.uid();
$$;

-- ---------------------------------------------------------------------------------------
-- Orders: handoff holds, disputes and refunds
-- ---------------------------------------------------------------------------------------

-- After five wrong handoff codes an order waits for staff. Unlocking gives the two of
-- them five more tries and at least a day to meet.
create function public.staff_unlock_handoff(p_order_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  perform private.staff_role();
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  if v_order.status <> 'paid' or not v_order.handoff_locked then
    raise exception 'This order isn''t on hold.' using errcode = '22023';
  end if;

  update public.orders
     set handoff_attempts = 0, handoff_locked = false,
         handoff_due_at = greatest(handoff_due_at, now() + interval '24 hours'), updated_at = now()
   where id = p_order_id
  returning * into v_order;
  perform private.log_order_event(p_order_id, auth.uid(), 'handoff_unlocked');
  perform private.notify_order(v_order, v_order.seller_id, 'handoff_unlocked', 'Order off hold',
    format('You can enter the buyer''s code for %s again.', v_order.title));
  perform private.notify_order(v_order, v_order.buyer_id, 'handoff_unlocked', 'Order off hold',
    format('Show the seller your code for %s when you meet.', v_order.title));
  perform private.order_notice(v_order, 'handoff_unlocked',
    'Cirqlu took this order off hold. The seller can enter the code again.');
  perform private.log_moderation('unlock_handoff', nullif(trim(p_note), ''), null, null, null,
    null, p_order_id, v_order.campus_id);
end;
$$;

-- Decides a dispute the buyer opened:
--   'refund'          the buyer gets everything back, fee included
--   'partial_refund'  the buyer gets p_refund_cents back from the seller's share, the
--                     seller is paid the rest, and Cirqlu keeps its fee
--   'release'         the seller is paid in full
-- The admin Edge Function then sends the refund and the transfer. Returns the new status.
create function public.admin_resolve_dispute(
  p_order_id uuid, p_resolution text, p_refund_cents integer default null, p_note text default null
)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_note text := nullif(trim(p_note), '');
  v_order public.orders;
  v_dispute public.disputes;
begin
  perform private.staff_role(true);
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  select * into v_dispute from public.disputes where order_id = p_order_id for update;
  if v_order.status <> 'disputed' or v_dispute.id is null or v_dispute.status <> 'open' then
    raise exception 'This order has no open dispute.' using errcode = '22023';
  end if;
  if v_note is null then
    raise exception 'Write a note on the decision.' using errcode = '22023';
  end if;

  if p_resolution = 'refund' then
    update public.orders
       set status = 'refunded', cancel_reason = 'dispute_refund', refund_cents = total_cents,
           refunded_at = now(), updated_at = now()
     where id = p_order_id
    returning * into v_order;
    perform private.settle_listing(v_order);
    perform private.log_order_event(p_order_id, v_me, 'refunded',
      jsonb_build_object('reason', 'dispute_refund', 'amount_cents', v_order.total_cents));
    perform private.notify_order(v_order, v_order.buyer_id, 'dispute_resolved', 'Refund approved',
      format('Cirqlu refunded your %s for %s. It reaches your card in 5 to 10 days.',
             public.format_usd(v_order.total_cents), v_order.title));
    perform private.notify_order(v_order, v_order.seller_id, 'dispute_resolved', 'Problem report decided',
      format('Cirqlu looked into the problem with %s and refunded the buyer.', v_order.title));
    perform private.order_notice(v_order, 'dispute_resolved',
      'Cirqlu looked into the problem and refunded the buyer.');

  elsif p_resolution = 'partial_refund' then
    if p_refund_cents is null or p_refund_cents < 1 or p_refund_cents >= v_order.seller_payout_cents then
      raise exception 'A partial refund is from $0.01 to %.',
        public.format_usd(v_order.seller_payout_cents - 1) using errcode = '22023';
    end if;
    update public.orders
       set seller_refund_cents = p_refund_cents, refund_cents = p_refund_cents, updated_at = now()
     where id = p_order_id;
    perform private.log_order_event(p_order_id, v_me, 'partial_refund',
      jsonb_build_object('amount_cents', p_refund_cents));
    -- Pays the seller what's left and tells them.
    perform private.release_order(p_order_id, v_me);
    select * into v_order from public.orders where id = p_order_id;
    perform private.notify_order(v_order, v_order.buyer_id, 'dispute_resolved', 'Partial refund approved',
      format('Cirqlu refunded %s of what you paid for %s. It reaches your card in 5 to 10 days.',
             public.format_usd(p_refund_cents), v_order.title));
    perform private.order_notice(v_order, 'dispute_resolved',
      format('Cirqlu looked into the problem: the buyer gets %s back.', public.format_usd(p_refund_cents)));

  elsif p_resolution = 'release' then
    perform private.release_order(p_order_id, v_me);
    select * into v_order from public.orders where id = p_order_id;
    perform private.notify_order(v_order, v_order.buyer_id, 'dispute_resolved', 'Problem report decided',
      format('Cirqlu looked into the problem with %s and released the payment to the seller.',
             v_order.title));

  else
    raise exception 'Choose refund, partial refund or release.' using errcode = '22023';
  end if;

  update public.disputes
     set status = 'resolved', resolution = p_resolution, resolved_by = v_me, resolved_at = now(),
         resolution_note = left(v_note, 1000)
   where id = v_dispute.id;
  perform private.log_moderation('resolve_dispute', v_note, null, v_order.listing_id, null, null,
    p_order_id, v_order.campus_id,
    jsonb_build_object('resolution', p_resolution, 'refund_cents', v_order.refund_cents));
  return v_order.status;
end;
$$;

-- Refunds a paid or handed-off order in full, for example when a handoff is stuck or the
-- seller was banned. Items that never changed hands go back on sale (unless the seller
-- isn't active). The admin Edge Function sends the refund.
create function public.admin_refund_order(p_order_id uuid, p_note text default null)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(trim(p_note), '');
  v_order public.orders;
  v_was public.order_status;
begin
  perform private.staff_role(true);
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  if v_order.status = 'disputed' then
    raise exception 'Decide the dispute instead.' using errcode = '22023';
  end if;
  if v_order.status not in ('paid', 'handed_off') then
    raise exception 'Only paid orders that aren''t finished can be refunded.' using errcode = '22023';
  end if;
  if v_note is null then
    raise exception 'Write a note on why.' using errcode = '22023';
  end if;
  v_was := v_order.status;

  update public.orders
     set status = 'refunded', cancel_reason = 'admin_refund', refund_cents = total_cents,
         refunded_at = now(), updated_at = now()
   where id = p_order_id
  returning * into v_order;
  if v_was = 'paid' then
    perform private.restock(v_order);
    -- A suspended or banned seller's listing stays down.
    update public.listings
       set status_before_removal = status, status = 'removed', removed_at = now(),
           removed_reason = 'The seller''s account isn''t active.', removal_kind = 'account'
     where id = v_order.listing_id and status = 'active'
       and exists (select 1 from public.profiles where id = v_order.seller_id and status <> 'active');
  else
    perform private.settle_listing(v_order);
  end if;

  perform private.log_order_event(p_order_id, auth.uid(), 'refunded',
    jsonb_build_object('reason', 'admin_refund', 'amount_cents', v_order.total_cents));
  perform private.notify_order(v_order, v_order.buyer_id, 'order_refunded', 'Order refunded',
    format('Cirqlu refunded your %s for %s. It reaches your card in 5 to 10 days.',
           public.format_usd(v_order.total_cents), v_order.title));
  perform private.notify_order(v_order, v_order.seller_id, 'order_refunded', 'Order refunded',
    format('Cirqlu refunded the buyer for %s.', v_order.title));
  perform private.order_notice(v_order, 'order_refunded', 'Cirqlu refunded the buyer.');
  perform private.log_moderation('refund_order', v_note, null, v_order.listing_id, null, null,
    p_order_id, v_order.campus_id, jsonb_build_object('was', v_was));
  return v_order.status;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Admin settings: fees and campuses
-- ---------------------------------------------------------------------------------------

-- New fees for a campus, from now on. Orders already made keep theirs.
create function public.admin_set_fees(
  p_campus_id uuid,
  p_buyer_fee_bps integer,
  p_buyer_fee_fixed_cents integer,
  p_promo_fee_bps integer,
  p_protection_hours integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.staff_role(true);
  if not exists (select 1 from public.campuses where id = p_campus_id) then
    raise exception 'Campus not found.' using errcode = 'P0002';
  end if;
  if p_buyer_fee_bps is null or p_buyer_fee_bps not between 0 and 3000 then
    raise exception 'The protection fee is 0%% to 30%% of the price.' using errcode = '22023';
  end if;
  if p_buyer_fee_fixed_cents is null or p_buyer_fee_fixed_cents not between 0 and 1000 then
    raise exception 'The flat part of the fee is $0 to $10.' using errcode = '22023';
  end if;
  if p_promo_fee_bps is null or p_promo_fee_bps not between 0 and 3000 then
    raise exception 'The promotion fee is 0%% to 30%%.' using errcode = '22023';
  end if;
  if p_protection_hours is null or p_protection_hours not between 1 and 720 then
    raise exception 'Buyer protection lasts 1 to 720 hours.' using errcode = '22023';
  end if;

  insert into public.fee_schedules (
    campus_id, buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours, effective_from)
  values (p_campus_id, p_buyer_fee_bps, p_buyer_fee_fixed_cents, p_promo_fee_bps,
          p_protection_hours, now())
  returning id into v_id;
  perform private.log_moderation('update_fees', null, null, null, null, null, null, p_campus_id,
    jsonb_build_object('buyer_fee_bps', p_buyer_fee_bps, 'buyer_fee_fixed_cents', p_buyer_fee_fixed_cents,
                       'promo_fee_bps', p_promo_fee_bps, 'protection_hours', p_protection_hours));
  return v_id;
end;
$$;

-- Creates a campus (p_campus_id null) or changes one. Its email domains decide who can
-- sign up, so a domain can belong to one campus only.
create function public.admin_save_campus(
  p_campus_id uuid,
  p_name text,
  p_slug text,
  p_email_domains text[],
  p_timezone text,
  p_is_active boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_domains text[];
  v_id uuid;
begin
  perform private.staff_role(true);
  select coalesce(array_agg(distinct lower(trim(d))), '{}') into v_domains
    from unnest(coalesce(p_email_domains, '{}')) as d
   where trim(d) <> '';
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 120 then
    raise exception 'Enter the school''s name.' using errcode = '22023';
  end if;
  if coalesce(p_slug, '') !~ '^[a-z0-9-]{2,40}$' then
    raise exception 'The short name is 2-40 lowercase letters, numbers and dashes.' using errcode = '22023';
  end if;
  if cardinality(v_domains) = 0 or not public.valid_domains(v_domains) then
    raise exception 'Enter the school''s email domains, like college.edu.' using errcode = '22023';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Unknown time zone.' using errcode = '22023';
  end if;
  if exists (select 1 from public.campuses
              where id is distinct from p_campus_id and email_domains && v_domains) then
    raise exception 'Another campus already uses one of those domains.' using errcode = '23505';
  end if;
  if exists (select 1 from public.campuses where id is distinct from p_campus_id and slug = p_slug) then
    raise exception 'Another campus already uses that short name.' using errcode = '23505';
  end if;

  if p_campus_id is null then
    insert into public.campuses (name, slug, email_domains, timezone, is_active)
    values (trim(p_name), p_slug, v_domains, p_timezone, coalesce(p_is_active, true))
    returning id into v_id;
  else
    update public.campuses
       set name = trim(p_name), slug = p_slug, email_domains = v_domains, timezone = p_timezone,
           is_active = coalesce(p_is_active, is_active)
     where id = p_campus_id
    returning id into v_id;
    if v_id is null then
      raise exception 'Campus not found.' using errcode = 'P0002';
    end if;
  end if;
  perform private.log_moderation('update_campus', null, null, null, null, null, null, v_id,
    jsonb_build_object('name', trim(p_name), 'slug', p_slug, 'email_domains', v_domains,
                       'timezone', p_timezone, 'is_active', p_is_active));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Admin console reads
-- ---------------------------------------------------------------------------------------

-- Finds accounts by email, name or username (or one account by id), with their email,
-- which only staff can see.
create function public.staff_users(
  p_query text default null, p_user_id uuid default null, p_limit integer default 25
)
returns table (
  id uuid,
  email text,
  display_name text,
  username text,
  avatar_path text,
  campus_id uuid,
  campus_name text,
  role public.app_role,
  status public.account_status,
  created_at timestamptz,
  onboarded_at timestamptz,
  deleted_at timestamptz,
  sales_count integer,
  rating_avg numeric,
  rating_count integer,
  open_reports integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := nullif(lower(trim(p_query)), '');
begin
  perform private.staff_role();
  return query
    select p.id, u.email::text, p.display_name, p.username, p.avatar_path, p.campus_id, c.name,
           p.role, p.status, p.created_at, p.onboarded_at, p.deleted_at, p.sales_count,
           p.rating_avg, p.rating_count,
           (select count(*)::integer from public.reports as r
             where r.reported_user_id = p.id and r.status = 'open')
      from public.profiles as p
      join auth.users as u on u.id = p.id
      left join public.campuses as c on c.id = p.campus_id
     where (p_user_id is null or p.id = p_user_id)
       and (v_query is null
            or lower(u.email) like '%' || v_query || '%'
            or lower(p.display_name) like '%' || v_query || '%'
            or p.username like '%' || v_query || '%')
     order by p.created_at desc
     limit least(greatest(coalesce(p_limit, 25), 1), 100);
end;
$$;

-- Numbers for the console's dashboard over the last p_days days (one campus, or all):
-- gross sales and fees from paid orders that weren't refunded, the take rate, refunds,
-- orders per day (in the campus's time zone, or UTC for all), and what needs attention.
create function public.staff_metrics(p_campus_id uuid default null, p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_zone text := coalesce((select timezone from public.campuses where id = p_campus_id), 'UTC');
  v_today date := (now() at time zone v_zone)::date;
  v_from date := v_today - (v_days - 1);
  v_totals jsonb;
  v_daily jsonb;
  v_attention jsonb;
begin
  perform private.staff_role();

  with paid as (
    select o.* from public.orders as o
     where o.paid_at is not null
       and (o.paid_at at time zone v_zone)::date >= v_from
       and (p_campus_id is null or o.campus_id = p_campus_id)
  ), kept as (
    select * from paid where status <> 'refunded'
  )
  select jsonb_build_object(
    'orders', (select count(*) from kept),
    'gross_sales_cents', (select coalesce(sum(item_cents), 0) from kept),
    'buyer_fees_cents', (select coalesce(sum(buyer_fee_cents), 0) from kept),
    'promo_fees_cents', (select coalesce(sum(promo_fee_cents), 0) from kept),
    'take_rate', (select case when sum(item_cents) > 0
                    then round((sum(buyer_fee_cents) + sum(promo_fee_cents))::numeric / sum(item_cents), 4)
                    else 0 end from kept),
    'refunded_orders', (select count(*) from paid where refund_cents > 0),
    'refunds_cents', (select coalesce(sum(refund_cents), 0) from paid where refund_cents > 0),
    'new_users', (select count(*) from public.profiles
                   where (created_at at time zone v_zone)::date >= v_from
                     and (p_campus_id is null or campus_id = p_campus_id)),
    'active_listings', (select count(*) from public.listings
                         where status = 'active' and (p_campus_id is null or campus_id = p_campus_id))
  ) into v_totals;

  select coalesce(jsonb_agg(jsonb_build_object('day', d.day::date, 'orders', coalesce(t.orders, 0),
                                               'gross_sales_cents', coalesce(t.gross, 0))
                            order by d.day), '[]')
    into v_daily
    from generate_series(v_from, v_today, interval '1 day') as d (day)
    left join (
      select (o.paid_at at time zone v_zone)::date as day, count(*) as orders,
             sum(o.item_cents) as gross
        from public.orders as o
       where o.paid_at is not null and o.status <> 'refunded'
         and (o.paid_at at time zone v_zone)::date >= v_from
         and (p_campus_id is null or o.campus_id = p_campus_id)
       group by 1
    ) as t on t.day = d.day::date;

  select jsonb_build_object(
    'open_reports', (select count(*) from public.reports
                      where status = 'open' and (p_campus_id is null or campus_id = p_campus_id)),
    'flagged_listings', (select count(*) from public.listing_flags
                          where status = 'open' and (p_campus_id is null or campus_id = p_campus_id)),
    'open_disputes', (select count(*) from public.orders
                       where status = 'disputed' and (p_campus_id is null or campus_id = p_campus_id)),
    'held_handoffs', (select count(*) from public.orders
                       where status = 'paid' and handoff_locked
                         and (p_campus_id is null or campus_id = p_campus_id))
  ) into v_attention;

  return jsonb_build_object('days', v_days, 'from', v_from, 'to', v_today, 'time_zone', v_zone,
                            'totals', v_totals, 'daily', v_daily, 'attention', v_attention);
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Account deletion
-- ---------------------------------------------------------------------------------------

-- What stops a student from deleting their account: orders in progress, and money that
-- hasn't reached their bank yet.
create function private.account_deletion_blockers(p_user_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_blockers text[] := array[]::text[];
  v_orders integer;
  v_cents integer;
begin
  select count(*) into v_orders from public.orders
   where p_user_id in (buyer_id, seller_id) and status in ('paid', 'handed_off', 'disputed');
  if v_orders = 1 then
    v_blockers := v_blockers || 'You have an order in progress. Finish or cancel it first.'::text;
  elsif v_orders > 1 then
    v_blockers := v_blockers
      || format('You have %s orders in progress. Finish or cancel them first.', v_orders);
  end if;

  select coalesce((select sum(seller_payout_cents) from public.orders
                    where seller_id = p_user_id and status = 'released'), 0)
       - coalesce((select sum(amount_cents) from public.cashouts
                    where user_id = p_user_id and status in ('pending', 'paid')), 0)
    into v_cents;
  if v_cents > 0 then
    v_blockers := v_blockers
      || format('You have %s in earnings. Cash it out first.', public.format_usd(v_cents));
  end if;
  return v_blockers;
end;
$$;

-- For the app's Delete account screen.
create function public.account_deletion_blockers()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select private.account_deletion_blockers(auth.uid());
$$;

-- Email addresses of accounts deleted while suspended or banned, as SHA-256 hashes.
-- Signing up again with one is refused, so deleting an account doesn't end a suspension.
create table private.closed_account_emails (
  email_hash text primary key,
  status public.account_status not null,
  created_at timestamptz not null default now()
);
alter table private.closed_account_emails enable row level security;
revoke all on private.closed_account_emails from public, anon, authenticated;

create or replace function public.hook_before_user_created(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(event -> 'user' ->> 'email'));
begin
  if public.email_domain(v_email) is null then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Sign up with your school email address.'));
  end if;

  if exists (select 1 from private.closed_account_emails
              where email_hash = encode(sha256(convert_to(v_email, 'UTF8')), 'hex')) then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Cirqlu closed the account that used this email. Contact Cirqlu support for help.'));
  end if;

  if exists (select 1 from public.signup_allowlist where email = v_email)
     or public.campus_id_for_email(v_email) is not null then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Cirqlu isn''t available at your school yet. Join the waitlist in the app.'));
end;
$$;

-- Deletes a student's data and anonymizes their profile. Called by the account Edge
-- Function, which then deletes their photos and their sign-in (which also signs them out
-- everywhere). Chats, orders and reviews stay for the other people in them, under
-- "Deleted user". Running it again does nothing.
create function public.delete_account_data(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_blockers text[];
begin
  select * into v_profile from public.profiles where id = p_user_id for update;
  if v_profile.id is null then
    raise exception 'Account not found.' using errcode = 'P0002';
  end if;
  if v_profile.deleted_at is not null then
    return;
  end if;
  v_blockers := private.account_deletion_blockers(p_user_id);
  if cardinality(v_blockers) > 0 then
    raise exception '%', v_blockers[1] using errcode = '22023';
  end if;

  if v_profile.status <> 'active' then
    insert into private.closed_account_emails (email_hash, status)
    select encode(sha256(convert_to(lower(trim(u.email)), 'UTF8')), 'hex'), v_profile.status
      from auth.users as u
     where u.id = p_user_id and u.email is not null
    on conflict (email_hash) do nothing;
  end if;

  perform private.end_unpaid_orders(
    array(select id from public.orders
           where p_user_id in (buyer_id, seller_id) and status = 'awaiting_payment'),
    'account_closed', p_user_id);
  update public.offers
     set status = 'withdrawn', responded_at = now(), updated_at = now()
   where status = 'pending'
     and conversation_id in (select id from public.conversations
                              where p_user_id in (buyer_id, seller_id));

  -- Listings nobody chatted about or ordered go. The rest are archived, so chats and
  -- orders keep their context. Their photos go either way. Listings Cirqlu took down
  -- stay down, as a record.
  delete from public.listings as l
   where l.seller_id = p_user_id
     and (l.status in ('draft', 'active', 'archived')
          or (l.status = 'removed' and l.removal_kind = 'account'))
     and not exists (select 1 from public.conversations where listing_id = l.id)
     and not exists (select 1 from public.orders where listing_id = l.id);
  update public.listings set status = 'archived' where seller_id = p_user_id and status = 'active';
  delete from public.listing_media
   where listing_id in (select id from public.listings where seller_id = p_user_id);

  delete from public.shops where owner_id = p_user_id;
  delete from public.favorites where user_id = p_user_id;
  delete from public.push_tokens where user_id = p_user_id;
  delete from public.notifications where user_id = p_user_id;
  delete from public.blocks where p_user_id in (blocker_id, blocked_id);

  update public.profiles
     set display_name = 'Deleted user', username = null, avatar_path = null, bio = null,
         grad_year = null, deleted_at = now()
   where id = p_user_id;
end;
$$;

-- The photos that go with an account: everything in the user's folder of the public image
-- buckets. Chat photos stay with the chats they were sent in.
create function public.account_files(p_user_id uuid)
returns table (bucket_id text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.bucket_id, o.name
    from storage.objects as o
   where o.bucket_id in ('avatars', 'listing-media', 'shop-media')
     and o.name like p_user_id::text || '/%'
   order by o.bucket_id, o.name;
$$;

-- Deletions that stopped before the sign-in was deleted (the request failed, or the
-- student gave up). The jobs function finishes them. The account function gets a minute
-- to finish on its own first.
create function public.unfinished_account_deletions(p_limit integer default 50)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id
    from public.profiles as p
    join auth.users as u on u.id = p.id
   where p.deleted_at < now() - interval '1 minute'
     and u.deleted_at is null
   order by p.deleted_at
   limit greatest(p_limit, 1);
$$;

-- ---------------------------------------------------------------------------------------
-- Function privileges (see the note in the first migration)
-- ---------------------------------------------------------------------------------------

revoke execute on function
  public.listings_access_guard(),
  public.prohibited_terms_check(),
  public.listings_screen(),
  public.messages_rate_limit(),
  public.offers_rate_limit(),
  public.conversations_rate_limit(),
  public.orders_hold_limit(),
  public.staff_close_report(uuid, public.report_status, text),
  public.staff_moderate_listing(uuid, text, text, uuid),
  public.staff_remove_message(uuid, text, uuid),
  public.staff_set_account_status(uuid, public.account_status, text, uuid),
  public.my_account_status(),
  public.staff_unlock_handoff(uuid, text),
  public.admin_resolve_dispute(uuid, text, integer, text),
  public.admin_refund_order(uuid, text),
  public.admin_set_fees(uuid, integer, integer, integer, integer),
  public.admin_save_campus(uuid, text, text, text[], text, boolean),
  public.staff_users(text, uuid, integer),
  public.staff_metrics(uuid, integer),
  public.account_deletion_blockers(),
  public.delete_account_data(uuid),
  public.account_files(uuid),
  public.unfinished_account_deletions(integer)
from public, anon, authenticated;

revoke execute on function
  private.log_moderation(text, text, uuid, uuid, uuid, uuid, uuid, uuid, jsonb),
  private.staff_role(boolean),
  private.resolve_reports(uuid[], text),
  private.screen_text(text),
  private.check_message_rate(uuid),
  private.settle_listing(public.orders),
  private.end_unpaid_orders(uuid[], text, uuid),
  private.staff_can_read_conversation(uuid),
  private.account_deletion_blockers(uuid)
from public, anon, authenticated;

-- Called from security invoker code (the messages trigger and RLS policies).
grant execute on function
  private.check_message_rate(uuid),
  private.staff_can_read_conversation(uuid)
to authenticated;

-- Staff functions check the caller's role themselves.
grant execute on function
  public.staff_close_report(uuid, public.report_status, text),
  public.staff_moderate_listing(uuid, text, text, uuid),
  public.staff_remove_message(uuid, text, uuid),
  public.staff_set_account_status(uuid, public.account_status, text, uuid),
  public.staff_unlock_handoff(uuid, text),
  public.admin_resolve_dispute(uuid, text, integer, text),
  public.admin_refund_order(uuid, text),
  public.admin_set_fees(uuid, integer, integer, integer, integer),
  public.admin_save_campus(uuid, text, text, text[], text, boolean),
  public.staff_users(text, uuid, integer),
  public.staff_metrics(uuid, integer),
  public.my_account_status(),
  public.account_deletion_blockers()
to authenticated;

-- The account and jobs Edge Functions.
grant execute on function
  public.delete_account_data(uuid),
  public.account_files(uuid),
  public.unfinished_account_deletions(integer)
to service_role;
