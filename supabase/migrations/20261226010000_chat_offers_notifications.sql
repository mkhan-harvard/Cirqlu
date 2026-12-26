-- Cirqlu: chat, offers and service requests, blocking, reports and notifications.
--
-- A conversation is one buyer talking to one seller about one listing, and only those two
-- can read it. Students send text and photos by inserting messages, which RLS limits to
-- their own conversations. Offers, read markers, blocks and reports go through SQL
-- functions that lock the rows they change and check every rule.
--
-- Triggers keep each conversation's inbox summary and unread counts, write notifications,
-- and broadcast changes on private Realtime channels:
--   conversation:<id>  both participants: new messages, offer changes, read markers
--   user:<id>          one student: inbox changes and new notifications
-- RLS on realtime.messages decides who may listen to each channel.
--
-- Push notifications: every new notification asks the `notify` Edge Function to deliver
-- it, through pg_net, once the function's URL and secret are stored in Vault (see
-- private.dispatch_push). Without them, notifications still show up in the app.
--
-- Helpers that policies need but that shouldn't be callable over the API live in the
-- `private` schema, which PostgREST doesn't expose.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------------------
-- Types and helpers
-- ---------------------------------------------------------------------------------------

create type public.message_kind as enum ('text', 'image', 'offer', 'system');
create type public.offer_status as enum (
  'pending', 'accepted', 'declined', 'countered', 'withdrawn', 'expired');
create type public.notification_kind as enum (
  'message', 'offer_received', 'offer_countered', 'offer_accepted', 'offer_declined',
  'offer_withdrawn', 'offer_expired');
create type public.report_reason as enum (
  'scam', 'prohibited', 'harassment', 'spam', 'misleading', 'other');
create type public.report_status as enum ('open', 'resolved', 'dismissed');
create type public.push_platform as enum ('ios', 'android');

-- '$20' or '$20.50', like formatPrice in packages/shared/src/money.ts.
create function public.format_usd(p_cents integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_cents % 100 = 0 then '$' || to_char(p_cents / 100, 'FM999,999,990')
    else '$' || to_char(p_cents / 100.0, 'FM999,999,990.00')
  end;
$$;

-- What a listing costs at its listed price: the item price times the quantity, or for an
-- hourly service the rate times the session length (an hour if none is given). Mirrors
-- listedTotalCents in packages/shared/src/offers.ts.
create function public.listed_total_cents(
  p_kind public.listing_kind,
  p_price_cents integer,
  p_price_unit public.price_unit,
  p_duration_minutes integer,
  p_quantity integer
)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_kind = 'service' and p_price_unit = 'hour'
      then round(p_price_cents * coalesce(p_duration_minutes, 60) / 60.0)::integer
    when p_kind = 'service' then p_price_cents
    else p_price_cents * greatest(coalesce(p_quantity, 1), 1)
  end;
$$;

-- "Fri, Jan 9 at 3:00 PM" in the campus's time zone.
create function public.format_meetup_time(p_time timestamptz, p_timezone text)
returns text
language sql
stable
set search_path = ''
as $$
  select to_char(p_time at time zone coalesce(p_timezone, 'America/New_York'),
                 'Dy, Mon FMDD "at" FMHH12:MI AM');
$$;

-- True when a message suggests paying outside Cirqlu or swapping phone numbers. The app
-- shows a safety reminder next to such messages. Mirrors mentionsOffAppContact in
-- packages/shared/src/chat.ts.
create function public.mentions_off_app_contact(p_text text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    p_text ~* '\m(venmo|zelle|cash ?app|paypal)\M'
    or p_text ~ '(^|[^0-9])(\+?1[ .-]?)?\(?[2-9][0-9]{2}\)?[ .-]?[0-9]{3}[ .-]?[0-9]{4}([^0-9]|$)',
    false);
$$;

-- The uuid in a Realtime topic or storage folder name, or null if it isn't one.
create function private.try_uuid(p_text text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select case
    when p_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then p_text::uuid
  end;
$$;

-- Raises unless the caller is an active, onboarded student on a campus.
create function private.assert_can_trade()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  select * into v_profile from public.profiles where id = auth.uid();
  if v_profile.id is null or v_profile.campus_id is null then
    raise exception 'Only students on a campus can do this.' using errcode = '42501';
  end if;
  if v_profile.status <> 'active' then
    raise exception 'Your account is suspended.' using errcode = '42501';
  end if;
  if v_profile.onboarded_at is null then
    raise exception 'Finish setting up your profile first.' using errcode = '42501';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Blocks
-- ---------------------------------------------------------------------------------------

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint blocks_not_self check (blocker_id <> blocked_id)
);

create index blocks_blocked_idx on public.blocks (blocked_id);

-- Everyone the caller has blocked or been blocked by. Policies call it inside a subquery
-- so it runs once per statement, not once per row.
create function private.blocked_user_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(other_id), '{}')
    from (
      select blocked_id as other_id from public.blocks where blocker_id = auth.uid()
      union
      select blocker_id from public.blocks where blocked_id = auth.uid()
    ) as b;
$$;

-- Whether either of two students has blocked the other. For trusted code only.
create function private.is_blocked_pair(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks
     where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

-- Students don't see listings from people they've blocked or who blocked them.
drop policy "Students see listings on their campus" on public.listings;
create policy "Students see listings on their campus"
  on public.listings for select
  to authenticated
  using (
    seller_id = auth.uid()
    or public.is_staff()
    or (campus_id = public.auth_campus_id()
        and status in ('active', 'reserved', 'sold')
        and seller_id <> all ((select private.blocked_user_ids())::uuid[]))
  );

-- ---------------------------------------------------------------------------------------
-- Conversations, offers and messages
-- ---------------------------------------------------------------------------------------

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null references public.campuses (id),
  listing_id uuid not null references public.listings (id) on delete cascade,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  -- Inbox summary, kept by messages_after_insert.
  last_message_at timestamptz,
  last_message_preview text,
  last_message_sender_id uuid,
  buyer_unread_count integer not null default 0 check (buyer_unread_count >= 0),
  seller_unread_count integer not null default 0 check (seller_unread_count >= 0),
  buyer_last_read_at timestamptz,
  seller_last_read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (listing_id, buyer_id),
  constraint conversations_two_people check (buyer_id <> seller_id)
);

create index conversations_buyer_idx on public.conversations (buyer_id, last_message_at desc);
create index conversations_seller_idx on public.conversations (seller_id, last_message_at desc);

-- Whether the caller is one of the two people in a conversation.
create function private.is_conversation_participant(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations
     where id = p_conversation_id and auth.uid() in (buyer_id, seller_id)
  );
$$;

create table public.offers (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  -- The buyer makes the first offer; after that either side can counter.
  created_by uuid not null references public.profiles (id) on delete cascade,
  parent_offer_id uuid references public.offers (id) on delete set null,
  -- The total for `quantity` units of an item, or for one booking of a service.
  amount_cents integer not null check (amount_cents between 0 and 1000000),
  quantity integer not null default 1 check (quantity between 1 and 99),
  -- Services only: one to three start times. Whoever accepts picks one.
  proposed_times timestamptz[]
    check (proposed_times is null or cardinality(proposed_times) between 1 and 3),
  accepted_time timestamptz,
  status public.offer_status not null default 'pending',
  expires_at timestamptz not null default now() + interval '48 hours',
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index offers_conversation_idx on public.offers (conversation_id, created_at desc);
create index offers_listing_idx on public.offers (listing_id);
-- One offer at a time waits for a reply in each conversation.
create unique index offers_one_pending_idx on public.offers (conversation_id) where status = 'pending';
create index offers_expiry_idx on public.offers (expires_at) where status = 'pending';

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  -- Set by messages_before_insert for messages from the app. Null for automatic notices.
  sender_id uuid default auth.uid() references public.profiles (id) on delete set null,
  kind public.message_kind not null default 'text',
  body text check (char_length(body) <= 2000),
  -- Path in the private 'chat-media' bucket: '<conversation id>/<sender id>/<file>'.
  image_path text check (char_length(image_path) <= 200),
  image_width integer check (image_width between 1 and 10000),
  image_height integer check (image_height between 1 and 10000),
  offer_id uuid references public.offers (id) on delete cascade,
  -- Notices about offers: {"event": "offer_accepted", "offer_id": "..."}.
  meta jsonb,
  -- The text mentions paying outside Cirqlu or a phone number. The app shows a reminder.
  safety_flag boolean not null default false,
  -- Clock time, so notices written in one transaction keep their order.
  created_at timestamptz not null default clock_timestamp(),
  constraint messages_kind_fields check (
    case kind
      when 'text' then body is not null and image_path is null and offer_id is null
      when 'image' then image_path is not null and offer_id is null
      when 'offer' then offer_id is not null and image_path is null
      when 'system' then meta is not null and image_path is null
    end
  )
);

create index messages_conversation_idx on public.messages (conversation_id, created_at desc, id desc);
create index messages_offer_idx on public.messages (offer_id) where offer_id is not null;

-- Runs as the caller, so is_api_request() can tell app requests from trusted code.
create function public.messages_before_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_buyer_id uuid;
  v_seller_id uuid;
begin
  if public.is_api_request() then
    new.sender_id := auth.uid();
    new.meta := null;
    new.offer_id := null;
    if new.kind not in ('text', 'image') then
      raise exception 'Use the offer buttons to make or answer offers.' using errcode = '42501';
    end if;

    -- RLS shows students only their own conversations.
    select buyer_id, seller_id into v_buyer_id, v_seller_id
      from public.conversations where id = new.conversation_id;
    if v_buyer_id is null then
      raise exception 'Conversation not found.' using errcode = 'P0002';
    end if;
    if (case when new.sender_id = v_buyer_id then v_seller_id else v_buyer_id end)
       = any ((select private.blocked_user_ids())::uuid[]) then
      raise exception 'You can''t message this person.' using errcode = '42501';
    end if;
  end if;

  if new.kind = 'text' then
    new.body := trim(new.body);
    if coalesce(new.body, '') = '' then
      raise exception 'Write a message first.' using errcode = '22023';
    end if;
  elsif new.kind = 'image' then
    new.body := null;
    if not starts_with(new.image_path, new.conversation_id::text || '/' || new.sender_id::text || '/') then
      raise exception 'Photos must be uploaded to this conversation.' using errcode = '42501';
    end if;
  end if;

  new.safety_flag := new.kind = 'text' and public.mentions_off_app_contact(new.body);
  return new;
end;
$$;

create trigger messages_before_insert
  before insert on public.messages
  for each row execute function public.messages_before_insert();

-- Updates the inbox summary and unread counts, notifies the other person about chat
-- messages (offer functions write their own notifications) and broadcasts the message.
create function public.messages_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversation public.conversations;
  v_preview text;
  v_sender_name text;
begin
  v_preview := case new.kind
    when 'text' then left(regexp_replace(new.body, '\s+', ' ', 'g'), 140)
    when 'image' then 'Photo'
    when 'offer' then (
      select case
               when l.kind = 'service' then 'Booking request: '
               when o.parent_offer_id is null then 'Offer: '
               else 'Counteroffer: '
             end || public.format_usd(o.amount_cents)
        from public.offers as o
        join public.listings as l on l.id = o.listing_id
       where o.id = new.offer_id)
    else coalesce(new.body, 'Update')
  end;

  update public.conversations as c
     set last_message_at = new.created_at,
         last_message_preview = v_preview,
         last_message_sender_id = new.sender_id,
         buyer_unread_count = case
           when new.sender_id is distinct from c.buyer_id then c.buyer_unread_count + 1 else 0 end,
         seller_unread_count = case
           when new.sender_id is distinct from c.seller_id then c.seller_unread_count + 1 else 0 end,
         buyer_last_read_at = case
           when new.sender_id = c.buyer_id then new.created_at else c.buyer_last_read_at end,
         seller_last_read_at = case
           when new.sender_id = c.seller_id then new.created_at else c.seller_last_read_at end,
         updated_at = now()
   where c.id = new.conversation_id
  returning c.* into v_conversation;

  if new.kind in ('text', 'image') then
    select display_name into v_sender_name from public.profiles where id = new.sender_id;
    insert into public.notifications (user_id, kind, title, body, data)
    values (
      case when new.sender_id = v_conversation.buyer_id
        then v_conversation.seller_id else v_conversation.buyer_id end,
      'message',
      left(coalesce(v_sender_name, 'New message'), 120),
      v_preview,
      jsonb_build_object('conversation_id', new.conversation_id, 'message_id', new.id));
  end if;

  perform realtime.send(to_jsonb(new), 'message', 'conversation:' || new.conversation_id, true);
  perform realtime.send(jsonb_build_object('conversation_id', new.conversation_id),
                        'inbox', 'user:' || v_conversation.buyer_id, true);
  perform realtime.send(jsonb_build_object('conversation_id', new.conversation_id),
                        'inbox', 'user:' || v_conversation.seller_id, true);
  return null;
end;
$$;

create trigger messages_after_insert
  after insert on public.messages
  for each row execute function public.messages_after_insert();

create function public.offers_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(to_jsonb(new), 'offer', 'conversation:' || new.conversation_id, true);
  return null;
end;
$$;

create trigger offers_after_write
  after insert or update on public.offers
  for each row execute function public.offers_after_write();

-- ---------------------------------------------------------------------------------------
-- Notifications and push tokens
-- ---------------------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind public.notification_kind not null,
  title text not null check (char_length(title) <= 120),
  body text not null check (char_length(body) <= 300),
  -- What tapping it opens, e.g. {"conversation_id": "..."}.
  data jsonb not null default '{}',
  read_at timestamptz,
  -- Push delivery, managed by the notify Edge Function.
  push_status text not null default 'pending'
    check (push_status in ('pending', 'sending', 'sent', 'skipped', 'failed')),
  push_attempts smallint not null default 0,
  push_attempted_at timestamptz,
  push_error text check (char_length(push_error) <= 500),
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_push_idx on public.notifications (created_at)
  where push_status in ('pending', 'sending');

-- Expo push tokens, one row per device. A token moves to whoever signs in on the device.
create table public.push_tokens (
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,100}\]$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  platform public.push_platform not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index push_tokens_user_idx on public.push_tokens (user_id);

-- Asks the notify Edge Function to deliver these notifications. Does nothing until both
-- Vault secrets exist, which is the case in production and not in local development:
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1/notify', 'notify_function_url');
--   select vault.create_secret('<random secret>', 'notify_function_secret');
-- The function's NOTIFY_SECRET environment variable must hold the same secret.
create function private.dispatch_push(p_notification_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if coalesce(cardinality(p_notification_ids), 0) = 0 then
    return;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'notify_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_function_secret';
  if v_url is null or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('notification_ids', p_notification_ids),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_secret),
    timeout_milliseconds := 10000);
end;
$$;

create function public.notifications_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(jsonb_build_object('id', new.id, 'kind', new.kind),
                        'notification', 'user:' || new.user_id, true);
  if new.push_status = 'pending' then
    perform private.dispatch_push(array[new.id]);
  end if;
  return null;
end;
$$;

create trigger notifications_after_insert
  after insert on public.notifications
  for each row execute function public.notifications_after_insert();

-- Writes the notification for an offer event, worded for the person who receives it.
create function private.notify_offer(p_offer_id uuid, p_kind public.notification_kind)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_offer public.offers;
  v_conversation public.conversations;
  v_listing public.listings;
  v_actor uuid;
  v_actor_name text;
  v_recipient uuid;
  v_amount text;
  v_title text;
  v_body text;
  v_timezone text;
begin
  select * into v_offer from public.offers where id = p_offer_id;
  select * into v_conversation from public.conversations where id = v_offer.conversation_id;
  select * into v_listing from public.listings where id = v_offer.listing_id;
  select timezone into v_timezone from public.campuses where id = v_conversation.campus_id;
  v_amount := public.format_usd(v_offer.amount_cents);

  -- Who acted, and who hears about it.
  if p_kind in ('offer_received', 'offer_countered', 'offer_withdrawn') then
    v_actor := v_offer.created_by;
  elsif p_kind in ('offer_accepted', 'offer_declined') then
    v_actor := case when v_offer.created_by = v_conversation.buyer_id
      then v_conversation.seller_id else v_conversation.buyer_id end;
  end if;
  v_recipient := case
    when p_kind = 'offer_expired' then v_offer.created_by
    when v_actor = v_conversation.buyer_id then v_conversation.seller_id
    else v_conversation.buyer_id
  end;
  select display_name into v_actor_name from public.profiles where id = v_actor;

  case p_kind
    when 'offer_received' then
      if v_listing.kind = 'service' then
        v_title := 'Booking request';
        v_body := format('%s wants to book %s for %s', v_actor_name, v_listing.title, v_amount);
      else
        v_title := 'New offer';
        v_body := format('%s offered %s for %s', v_actor_name, v_amount, v_listing.title);
      end if;
    when 'offer_countered' then
      v_title := 'Counteroffer';
      v_body := format('%s countered with %s for %s', v_actor_name, v_amount, v_listing.title);
    when 'offer_accepted' then
      if v_listing.kind = 'service' then
        v_title := 'Booking confirmed';
        v_body := format('%s confirmed %s for %s', v_actor_name, v_listing.title,
                         public.format_meetup_time(v_offer.accepted_time, v_timezone));
      else
        v_title := 'Offer accepted';
        v_body := format('%s accepted your %s offer for %s', v_actor_name, v_amount, v_listing.title);
      end if;
    when 'offer_declined' then
      v_title := 'Offer declined';
      v_body := format('%s declined your %s offer for %s', v_actor_name, v_amount, v_listing.title);
    when 'offer_withdrawn' then
      v_title := 'Offer withdrawn';
      v_body := format('%s withdrew their %s offer for %s', v_actor_name, v_amount, v_listing.title);
    when 'offer_expired' then
      v_title := 'Offer expired';
      v_body := format('Your %s offer for %s expired without a reply', v_amount, v_listing.title);
    else
      raise exception 'Not an offer notification: %', p_kind;
  end case;

  insert into public.notifications (user_id, kind, title, body, data)
  values (v_recipient, p_kind, v_title, left(v_body, 300), jsonb_build_object(
    'conversation_id', v_offer.conversation_id,
    'offer_id', v_offer.id,
    'listing_id', v_offer.listing_id));
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------------------

-- The moderation queue and the admin console that works it come in a later migration.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid references public.campuses (id),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  reported_user_id uuid references public.profiles (id) on delete set null,
  listing_id uuid references public.listings (id) on delete set null,
  conversation_id uuid references public.conversations (id) on delete set null,
  message_id uuid references public.messages (id) on delete set null,
  reason public.report_reason not null,
  details text check (char_length(details) <= 1000),
  status public.report_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reports_open_idx on public.reports (campus_id, created_at) where status = 'open';
create index reports_reporter_idx on public.reports (reporter_id, created_at desc);

create trigger reports_set_updated_at
  before update on public.reports
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------------------
-- RPCs called by the app
-- ---------------------------------------------------------------------------------------

-- Opens the caller's conversation with a listing's seller, creating it the first time.
create function public.start_conversation(p_listing_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_listing public.listings;
  v_id uuid;
begin
  perform private.assert_can_trade();

  select id into v_id from public.conversations where listing_id = p_listing_id and buyer_id = v_me;
  if v_id is not null then
    return v_id;
  end if;

  select * into v_listing from public.listings where id = p_listing_id;
  if v_listing.id is null
     or v_listing.campus_id is distinct from public.auth_campus_id()
     or v_listing.status not in ('active', 'reserved') then
    raise exception 'This listing isn''t available.' using errcode = 'P0002';
  end if;
  if v_listing.seller_id = v_me then
    raise exception 'This is your own listing.' using errcode = '22023';
  end if;
  if private.is_blocked_pair(v_me, v_listing.seller_id) then
    raise exception 'You can''t message this seller.' using errcode = '42501';
  end if;

  insert into public.conversations (campus_id, listing_id, buyer_id, seller_id)
  values (v_listing.campus_id, v_listing.id, v_me, v_listing.seller_id)
  on conflict (listing_id, buyer_id) do nothing
  returning id into v_id;
  if v_id is null then
    -- Another request created it a moment ago.
    select id into v_id from public.conversations where listing_id = p_listing_id and buyer_id = v_me;
  end if;
  return v_id;
end;
$$;

-- The caller's conversations for the inbox, newest first, or one conversation for the
-- chat screen. Listing details come with each row even if the listing has since been
-- archived, so old chats keep their context.
create function public.my_conversations(
  p_conversation_id uuid default null,
  p_before timestamptz default null,
  p_limit integer default 30
)
returns table (
  id uuid,
  listing_id uuid,
  listing_title text,
  listing_kind public.listing_kind,
  listing_status public.listing_status,
  listing_price_cents integer,
  listing_price_unit public.price_unit,
  listing_negotiable boolean,
  listing_quantity integer,
  listing_duration_minutes integer,
  listing_cover_thumb_path text,
  is_seller boolean,
  other_user_id uuid,
  other_display_name text,
  other_username text,
  other_avatar_path text,
  last_message_at timestamptz,
  last_message_preview text,
  last_message_sender_id uuid,
  unread_count integer,
  other_last_read_at timestamptz,
  is_blocked boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, l.id, l.title, l.kind, l.status, l.price_cents, l.price_unit, l.negotiable,
         l.quantity, l.duration_minutes, l.cover_thumb_path,
         c.seller_id = auth.uid(),
         o.id, o.display_name, o.username, o.avatar_path,
         c.last_message_at, c.last_message_preview, c.last_message_sender_id,
         case when c.seller_id = auth.uid() then c.seller_unread_count else c.buyer_unread_count end,
         case when c.seller_id = auth.uid() then c.buyer_last_read_at else c.seller_last_read_at end,
         private.is_blocked_pair(c.buyer_id, c.seller_id),
         c.created_at
    from public.conversations as c
    join public.listings as l on l.id = c.listing_id
    join public.profiles as o
      on o.id = case when c.seller_id = auth.uid() then c.buyer_id else c.seller_id end
   where auth.uid() in (c.buyer_id, c.seller_id)
     and case
           when p_conversation_id is not null then c.id = p_conversation_id
           else c.last_message_at is not null and (p_before is null or c.last_message_at < p_before)
         end
   order by c.last_message_at desc nulls last, c.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

-- Validates the terms of an offer or counteroffer against the listing and returns the
-- proposed times, sorted and without repeats. Sellers may name any price; buyers must
-- offer the listed price when it is firm.
create function private.check_offer_terms(
  p_listing public.listings,
  p_amount_cents integer,
  p_quantity integer,
  p_times timestamptz[],
  p_by_seller boolean
)
returns timestamptz[]
language plpgsql
stable
set search_path = ''
as $$
declare
  v_listed integer;
  v_times timestamptz[];
begin
  if p_listing.status <> 'active' then
    raise exception 'This listing isn''t available anymore.' using errcode = '22023';
  end if;

  if p_listing.kind = 'item' then
    if p_quantity is null or p_quantity < 1 or p_quantity > p_listing.quantity then
      raise exception 'Choose a quantity from 1 to %.', p_listing.quantity using errcode = '22023';
    end if;
    if p_times is not null then
      raise exception 'Times are only for services.' using errcode = '22023';
    end if;
  else
    if p_quantity is distinct from 1 then
      raise exception 'Book one session at a time.' using errcode = '22023';
    end if;
    select array_agg(t order by t) into v_times
      from (select distinct unnest(p_times) as t) as d
     where t is not null;
    if coalesce(cardinality(v_times), 0) = 0 or cardinality(v_times) > 3 then
      raise exception 'Suggest one to three times.' using errcode = '22023';
    end if;
    if v_times[1] < now() + interval '30 minutes' then
      raise exception 'Pick times at least 30 minutes from now.' using errcode = '22023';
    end if;
    if v_times[cardinality(v_times)] > now() + interval '60 days' then
      raise exception 'Pick times within the next 60 days.' using errcode = '22023';
    end if;
  end if;

  if p_amount_cents is null or p_amount_cents < 0 or p_amount_cents > 1000000 then
    raise exception 'Enter an amount up to $10,000.' using errcode = '22023';
  end if;
  v_listed := public.listed_total_cents(
    p_listing.kind, p_listing.price_cents, p_listing.price_unit, p_listing.duration_minutes, p_quantity);
  if not p_by_seller and not p_listing.negotiable and p_amount_cents <> v_listed then
    raise exception 'The price is firm at %.', public.format_usd(v_listed) using errcode = '22023';
  end if;
  if p_listing.price_cents > 0 and p_amount_cents < 100 then
    raise exception 'Offers start at $1.' using errcode = '22023';
  end if;
  return v_times;
end;
$$;

-- The buyer offers a price (and, for a service, suggests times). One offer at a time can
-- wait for a reply in a conversation.
create function public.make_offer(
  p_conversation_id uuid,
  p_amount_cents integer,
  p_quantity integer default 1,
  p_proposed_times timestamptz[] default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_conversation public.conversations;
  v_listing public.listings;
  v_times timestamptz[];
  v_offer_id uuid;
begin
  perform private.assert_can_trade();

  -- Offers in a conversation are serialized on the conversation row.
  select * into v_conversation from public.conversations where id = p_conversation_id for update;
  if v_conversation.id is null or v_me not in (v_conversation.buyer_id, v_conversation.seller_id) then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;
  if v_me <> v_conversation.buyer_id then
    raise exception 'Only the buyer can start an offer. Counter theirs instead.' using errcode = '42501';
  end if;
  if private.is_blocked_pair(v_conversation.buyer_id, v_conversation.seller_id) then
    raise exception 'You can''t make offers to this person.' using errcode = '42501';
  end if;
  if exists (select 1 from public.offers where conversation_id = p_conversation_id and status = 'pending') then
    raise exception 'An offer is already waiting for a reply.' using errcode = '22023';
  end if;

  select * into v_listing from public.listings where id = v_conversation.listing_id for share;
  v_times := private.check_offer_terms(v_listing, p_amount_cents, p_quantity, p_proposed_times, false);

  insert into public.offers (conversation_id, listing_id, created_by, amount_cents, quantity, proposed_times)
  values (p_conversation_id, v_listing.id, v_me, p_amount_cents, p_quantity, v_times)
  returning id into v_offer_id;

  insert into public.messages (conversation_id, sender_id, kind, offer_id)
  values (p_conversation_id, v_me, 'offer', v_offer_id);

  perform private.notify_offer(v_offer_id, 'offer_received');
  return v_offer_id;
end;
$$;

-- Accept, decline or counter the other person's offer, or withdraw your own. Returns the
-- offer's id, or the new offer's id for a counter.
create function public.respond_to_offer(
  p_offer_id uuid,
  p_action text,
  p_amount_cents integer default null,
  p_proposed_times timestamptz[] default null,
  p_accepted_time timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_conversation_id uuid;
  v_conversation public.conversations;
  v_offer public.offers;
  v_listing public.listings;
  v_times timestamptz[];
  v_new_id uuid;
  v_event public.notification_kind;
  v_notice text;
  v_timezone text;
begin
  perform private.assert_can_trade();
  if p_action is null or p_action not in ('accept', 'decline', 'counter', 'withdraw') then
    raise exception 'Unknown action.' using errcode = '22023';
  end if;

  -- Lock the conversation before the offer, in the same order as make_offer.
  select conversation_id into v_conversation_id from public.offers where id = p_offer_id;
  select * into v_conversation from public.conversations where id = v_conversation_id for update;
  if v_conversation.id is null or v_me not in (v_conversation.buyer_id, v_conversation.seller_id) then
    raise exception 'Offer not found.' using errcode = 'P0002';
  end if;
  select * into v_offer from public.offers where id = p_offer_id for update;

  if v_offer.status <> 'pending' then
    raise exception 'This offer is no longer open.' using errcode = '22023';
  end if;
  if v_offer.expires_at <= now() then
    raise exception 'This offer has expired.' using errcode = '22023';
  end if;
  if p_action = 'withdraw' and v_offer.created_by <> v_me then
    raise exception 'Only the person who made an offer can withdraw it.' using errcode = '42501';
  end if;
  if p_action <> 'withdraw' and v_offer.created_by = v_me then
    raise exception 'Wait for the other person to reply to your offer.' using errcode = '42501';
  end if;
  if p_action in ('accept', 'counter')
     and private.is_blocked_pair(v_conversation.buyer_id, v_conversation.seller_id) then
    raise exception 'You can''t trade with this person.' using errcode = '42501';
  end if;

  select * into v_listing from public.listings where id = v_offer.listing_id for share;
  select timezone into v_timezone from public.campuses where id = v_conversation.campus_id;

  if p_action = 'counter' then
    v_times := p_proposed_times;
    if v_listing.kind = 'service' and p_proposed_times is null then
      -- Keep the suggested times that are still far enough ahead.
      select array_agg(t order by t) into v_times
        from unnest(v_offer.proposed_times) as t
       where t >= now() + interval '30 minutes';
    end if;
    v_times := private.check_offer_terms(
      v_listing, p_amount_cents, v_offer.quantity, v_times, v_me = v_conversation.seller_id);

    update public.offers set status = 'countered', responded_at = now(), updated_at = now()
     where id = v_offer.id;
    insert into public.offers (
      conversation_id, listing_id, created_by, parent_offer_id, amount_cents, quantity, proposed_times)
    values (
      v_offer.conversation_id, v_offer.listing_id, v_me, v_offer.id, p_amount_cents, v_offer.quantity, v_times)
    returning id into v_new_id;
    insert into public.messages (conversation_id, sender_id, kind, offer_id)
    values (v_offer.conversation_id, v_me, 'offer', v_new_id);
    perform private.notify_offer(v_new_id, 'offer_countered');
    return v_new_id;
  end if;

  if p_action = 'accept' then
    if v_listing.status <> 'active' then
      raise exception 'This listing isn''t available anymore.' using errcode = '22023';
    end if;
    if v_listing.kind = 'item' and v_offer.quantity > v_listing.quantity then
      raise exception 'Only % left.', v_listing.quantity using errcode = '22023';
    end if;
    if v_listing.kind = 'service' then
      if p_accepted_time is null or not (p_accepted_time = any (v_offer.proposed_times)) then
        raise exception 'Pick one of the suggested times.' using errcode = '22023';
      end if;
      if p_accepted_time < now() then
        raise exception 'That time has passed. Counter with new times.' using errcode = '22023';
      end if;
    end if;
    update public.offers
       set status = 'accepted',
           accepted_time = case when v_listing.kind = 'service' then p_accepted_time end,
           responded_at = now(),
           updated_at = now()
     where id = v_offer.id
    returning * into v_offer;
    v_event := 'offer_accepted';
    v_notice := case
      when v_listing.kind = 'service'
        then 'Booking confirmed for ' || public.format_meetup_time(v_offer.accepted_time, v_timezone)
      else 'Offer accepted: ' || public.format_usd(v_offer.amount_cents)
    end;
  elsif p_action = 'decline' then
    update public.offers set status = 'declined', responded_at = now(), updated_at = now()
     where id = v_offer.id;
    v_event := 'offer_declined';
    v_notice := 'Offer declined';
  else
    update public.offers set status = 'withdrawn', responded_at = now(), updated_at = now()
     where id = v_offer.id;
    v_event := 'offer_withdrawn';
    v_notice := 'Offer withdrawn';
  end if;

  insert into public.messages (conversation_id, sender_id, kind, body, meta)
  values (v_offer.conversation_id, v_me, 'system', v_notice,
          jsonb_build_object('event', v_event, 'offer_id', v_offer.id));
  perform private.notify_offer(v_offer.id, v_event);
  return v_offer.id;
end;
$$;

-- Clears the caller's unread count, marks the conversation's notifications read and tells
-- the other person (for "Seen").
create function public.mark_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_found boolean;
begin
  update public.conversations as c
     set buyer_unread_count = case when c.buyer_id = v_me then 0 else c.buyer_unread_count end,
         seller_unread_count = case when c.seller_id = v_me then 0 else c.seller_unread_count end,
         buyer_last_read_at = case when c.buyer_id = v_me then now() else c.buyer_last_read_at end,
         seller_last_read_at = case when c.seller_id = v_me then now() else c.seller_last_read_at end
   where c.id = p_conversation_id and v_me in (c.buyer_id, c.seller_id)
  returning true into v_found;
  if v_found is null then
    raise exception 'Conversation not found.' using errcode = 'P0002';
  end if;

  update public.notifications set read_at = now()
   where user_id = v_me and read_at is null and data ->> 'conversation_id' = p_conversation_id::text;

  perform realtime.send(jsonb_build_object('user_id', v_me, 'read_at', now()),
                        'read', 'conversation:' || p_conversation_id, true);
  perform realtime.send(jsonb_build_object('conversation_id', p_conversation_id),
                        'inbox', 'user:' || v_me, true);
end;
$$;

-- Unread conversations (for the Inbox tab) and unread notifications (for the bell).
-- Runs as the caller, so RLS limits both counts to their own rows.
create function public.unread_counts()
returns table (conversations integer, notifications integer)
language sql
stable
set search_path = ''
as $$
  select
    (select count(*)::integer from public.conversations as c
      where c.last_message_at is not null
        and ((c.buyer_id = auth.uid() and c.buyer_unread_count > 0)
          or (c.seller_id = auth.uid() and c.seller_unread_count > 0))),
    (select count(*)::integer from public.notifications as n
      where n.user_id = auth.uid() and n.read_at is null and n.kind <> 'message');
$$;

-- Marks the given notifications read, or all of the caller's when p_ids is null.
create function public.mark_notifications_read(p_ids uuid[] default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notifications set read_at = now()
   where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
$$;

create function public.block_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'Person not found.' using errcode = 'P0002';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You can''t block yourself.' using errcode = '22023';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (auth.uid(), p_user_id)
  on conflict do nothing;
end;
$$;

create function public.unblock_user(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.blocks where blocker_id = auth.uid() and blocked_id = p_user_id;
$$;

-- People the caller has blocked, for the settings screen.
create function public.my_blocked_users()
returns table (user_id uuid, display_name text, username text, avatar_path text, blocked_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.display_name, p.username, p.avatar_path, b.created_at
    from public.blocks as b
    join public.profiles as p on p.id = b.blocked_id
   where b.blocker_id = auth.uid()
   order by b.created_at desc;
$$;

-- Reports a person, a listing or a message. The reporter must be able to see it.
create function public.report_content(
  p_reason public.report_reason,
  p_details text default null,
  p_user_id uuid default null,
  p_listing_id uuid default null,
  p_message_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_campus_id uuid := public.auth_campus_id();
  v_reported uuid := p_user_id;
  v_conversation_id uuid;
  v_id uuid;
begin
  perform private.assert_can_trade();
  if p_reason is null or num_nonnulls(p_user_id, p_listing_id, p_message_id) <> 1 then
    raise exception 'Report one person, listing or message at a time.' using errcode = '22023';
  end if;
  if (select count(*) from public.reports
       where reporter_id = v_me and created_at > now() - interval '1 day') >= 20 then
    raise exception 'You''ve sent a lot of reports today. Try again tomorrow.' using errcode = 'P0001';
  end if;

  if p_listing_id is not null then
    select seller_id into v_reported from public.listings
     where id = p_listing_id and campus_id = v_campus_id and status <> 'draft';
    if v_reported is null then
      raise exception 'Listing not found.' using errcode = 'P0002';
    end if;
  elsif p_message_id is not null then
    select m.sender_id, m.conversation_id into v_reported, v_conversation_id
      from public.messages as m
      join public.conversations as c on c.id = m.conversation_id
     where m.id = p_message_id and v_me in (c.buyer_id, c.seller_id);
    if v_conversation_id is null then
      raise exception 'Message not found.' using errcode = 'P0002';
    end if;
    if v_reported is null then
      raise exception 'Report the person instead.' using errcode = '22023';
    end if;
  elsif not exists (select 1 from public.profiles where id = p_user_id and campus_id = v_campus_id) then
    raise exception 'Person not found.' using errcode = 'P0002';
  end if;
  if v_reported = v_me then
    raise exception 'You can''t report yourself.' using errcode = '22023';
  end if;

  insert into public.reports (
    campus_id, reporter_id, reported_user_id, listing_id, conversation_id, message_id, reason, details)
  values (
    v_campus_id, v_me, v_reported, p_listing_id, v_conversation_id, p_message_id, p_reason,
    nullif(trim(p_details), ''))
  returning id into v_id;
  return v_id;
end;
$$;

-- Saves this device's Expo push token for the caller. A token already saved for someone
-- else moves to the caller: whoever is signed in on a phone gets its notifications.
create function public.register_push_token(p_token text, p_platform public.push_platform)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.assert_can_trade();
  insert into public.push_tokens (token, user_id, platform)
  values (p_token, auth.uid(), p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now();
end;
$$;

create function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------------------
-- Push delivery (called by the notify Edge Function with the service role)
-- ---------------------------------------------------------------------------------------

-- Claims up to p_limit pending notifications (only p_ids, when given) and returns them
-- with their recipients' push tokens. Concurrent calls never claim the same row.
create function public.claim_push_notifications(p_ids uuid[] default null, p_limit integer default 100)
returns table (
  id uuid, user_id uuid, kind public.notification_kind, title text, body text, data jsonb, tokens text[])
language sql
security definer
set search_path = ''
as $$
  with claimed as (
    update public.notifications as n
       set push_status = 'sending', push_attempts = n.push_attempts + 1, push_attempted_at = now()
     where n.id in (
       select p.id from public.notifications as p
        where p.push_status = 'pending' and (p_ids is null or p.id = any (p_ids))
        order by p.created_at
        limit least(greatest(coalesce(p_limit, 100), 1), 500)
        for update skip locked)
    returning n.id, n.user_id, n.kind, n.title, n.body, n.data
  )
  select c.id, c.user_id, c.kind, c.title, c.body, c.data,
         coalesce((select array_agg(t.token order by t.last_seen_at desc)
                     from public.push_tokens as t where t.user_id = c.user_id), '{}')
    from claimed as c;
$$;

-- Records what happened to claimed notifications and forgets tokens Expo says are dead.
-- p_results: [{"id": "...", "status": "sent" | "skipped" | "failed" | "retry", "error": "..."}].
-- "retry" puts a notification back in the queue, up to three attempts.
create function public.finish_push_notifications(p_results jsonb, p_dead_tokens text[] default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notifications as n
     set push_status = case
           when r.status = 'retry' and n.push_attempts < 3 then 'pending'
           when r.status = 'retry' then 'failed'
           else r.status
         end,
         push_error = left(r.error, 500)
    from jsonb_to_recordset(coalesce(p_results, '[]')) as r (id uuid, status text, error text)
   where n.id = r.id and n.push_status = 'sending';

  delete from public.push_tokens where token = any (coalesce(p_dead_tokens, '{}'));
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Scheduled jobs
-- ---------------------------------------------------------------------------------------

-- Expires offers nobody answered within 48 hours and tells whoever made them.
create function private.expire_offers()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_candidate record;
  v_offer_id uuid;
  v_count integer := 0;
begin
  for v_candidate in
    select id, conversation_id from public.offers
     where status = 'pending' and expires_at <= now()
     order by expires_at
     limit 500
  loop
    -- Same lock order as the offer functions: conversation, then offer.
    perform 1 from public.conversations where id = v_candidate.conversation_id for update;
    update public.offers set status = 'expired', updated_at = now()
     where id = v_candidate.id and status = 'pending' and expires_at <= now()
    returning id into v_offer_id;
    if v_offer_id is not null then
      insert into public.messages (conversation_id, sender_id, kind, body, meta)
      values (v_candidate.conversation_id, null, 'system', 'Offer expired',
              jsonb_build_object('event', 'offer_expired', 'offer_id', v_offer_id));
      perform private.notify_offer(v_offer_id, 'offer_expired');
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

-- Re-sends pushes the Edge Function never picked up (it was down, or pg_net failed), and
-- gives up on deliveries stuck halfway for 15 minutes.
create function private.retry_pending_pushes()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  update public.notifications
     set push_status = case when push_attempts < 3 then 'pending' else 'failed' end,
         push_error = 'Delivery timed out'
   where push_status = 'sending' and push_attempted_at < now() - interval '15 minutes';

  select array_agg(id) into v_ids
    from (
      select id from public.notifications
       where push_status = 'pending'
         and created_at < now() - interval '1 minute'
         and created_at > now() - interval '1 day'
       order by created_at
       limit 500
    ) as p;
  perform private.dispatch_push(v_ids);
end;
$$;

select cron.schedule('expire-offers', '*/5 * * * *', 'select private.expire_offers()');
select cron.schedule('retry-pending-pushes', '* * * * *', 'select private.retry_pending_pushes()');

-- ---------------------------------------------------------------------------------------
-- Row level security and privileges
-- ---------------------------------------------------------------------------------------

alter table public.blocks enable row level security;
alter table public.conversations enable row level security;
alter table public.offers enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;
alter table public.reports enable row level security;

revoke all on table
  public.blocks,
  public.conversations,
  public.offers,
  public.messages,
  public.notifications,
  public.push_tokens,
  public.reports
from anon, authenticated;

-- Blocks: students see whom they blocked. Changes go through block_user and unblock_user.
grant select on public.blocks to authenticated;
create policy "Students see whom they blocked"
  on public.blocks for select
  to authenticated
  using (blocker_id = auth.uid());

-- Conversations and offers are read directly; every change goes through the RPCs above.
grant select on public.conversations to authenticated;
create policy "Participants see their conversations"
  on public.conversations for select
  to authenticated
  using (auth.uid() in (buyer_id, seller_id));

grant select on public.offers to authenticated;
create policy "Participants see offers in their conversations"
  on public.offers for select
  to authenticated
  using (private.is_conversation_participant(conversation_id));

-- Messages: participants read them and send text and photos. The id may come from the
-- app, so a retried send can't post twice.
grant select on public.messages to authenticated;
grant insert (id, conversation_id, kind, body, image_path, image_width, image_height)
  on public.messages to authenticated;

create policy "Participants read messages"
  on public.messages for select
  to authenticated
  using (private.is_conversation_participant(conversation_id));

create policy "Participants send messages"
  on public.messages for insert
  to authenticated
  with check (
    sender_id = auth.uid()
    and kind in ('text', 'image')
    and private.is_conversation_participant(conversation_id)
    and public.is_active_user()
  );

-- Notifications are private. They're marked read through RPCs.
grant select on public.notifications to authenticated;
create policy "Students see their notifications"
  on public.notifications for select
  to authenticated
  using (user_id = auth.uid());

-- push_tokens and reports: no direct API access. The RPCs and the service role use them.

-- Function privileges (see the note in the first migration).
revoke execute on function
  public.format_usd(integer),
  public.listed_total_cents(public.listing_kind, integer, public.price_unit, integer, integer),
  public.format_meetup_time(timestamptz, text),
  public.mentions_off_app_contact(text),
  public.messages_before_insert(),
  public.messages_after_insert(),
  public.offers_after_write(),
  public.notifications_after_insert(),
  public.start_conversation(uuid),
  public.my_conversations(uuid, timestamptz, integer),
  public.make_offer(uuid, integer, integer, timestamptz[]),
  public.respond_to_offer(uuid, text, integer, timestamptz[], timestamptz),
  public.mark_read(uuid),
  public.unread_counts(),
  public.mark_notifications_read(uuid[]),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.my_blocked_users(),
  public.report_content(public.report_reason, text, uuid, uuid, uuid),
  public.register_push_token(text, public.push_platform),
  public.unregister_push_token(text),
  public.claim_push_notifications(uuid[], integer),
  public.finish_push_notifications(jsonb, text[])
from public, anon, authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;

-- Called from security invoker code (the messages trigger and RLS policies), so the app's
-- role needs them. They live in `private`, so the API doesn't expose them.
grant execute on function
  private.blocked_user_ids(),
  private.is_conversation_participant(uuid),
  private.try_uuid(text)
to authenticated;
grant execute on function public.mentions_off_app_contact(text) to authenticated;

grant execute on function
  public.start_conversation(uuid),
  public.my_conversations(uuid, timestamptz, integer),
  public.make_offer(uuid, integer, integer, timestamptz[]),
  public.respond_to_offer(uuid, text, integer, timestamptz[], timestamptz),
  public.mark_read(uuid),
  public.unread_counts(),
  public.mark_notifications_read(uuid[]),
  public.block_user(uuid),
  public.unblock_user(uuid),
  public.my_blocked_users(),
  public.report_content(public.report_reason, text, uuid, uuid, uuid),
  public.register_push_token(text, public.push_platform),
  public.unregister_push_token(text)
to authenticated;

grant execute on function
  public.claim_push_notifications(uuid[], integer),
  public.finish_push_notifications(jsonb, text[])
to service_role;

-- ---------------------------------------------------------------------------------------
-- Realtime: who may listen on which channel
-- ---------------------------------------------------------------------------------------

create function private.can_listen(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_topic = 'user:' || auth.uid()::text then true
    when starts_with(p_topic, 'conversation:')
      then private.is_conversation_participant(private.try_uuid(substr(p_topic, 14)))
    else false
  end;
$$;

revoke execute on function private.can_listen(text) from public, anon;
grant execute on function private.can_listen(text) to authenticated;

create policy "Students listen to their own channels"
  on realtime.messages for select
  to authenticated
  using (extension = 'broadcast' and private.can_listen((select realtime.topic())));

-- ---------------------------------------------------------------------------------------
-- Storage: chat photos, private to the conversation. Files live under
-- '<conversation id>/<sender id>/...'; the app shows them through signed URLs.
-- ---------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('chat-media', 'chat-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "Participants upload chat photos"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'chat-media'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and private.is_conversation_participant(private.try_uuid((storage.foldername(name))[1]))
    and public.is_active_user()
  );

create policy "Participants see chat photos"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'chat-media'
    and private.is_conversation_participant(private.try_uuid((storage.foldername(name))[1]))
  );
