-- Cirqlu: orders, payments, Buyer Protection, payouts and reviews.
--
-- An order is one purchase: "Buy now" on an item, or an accepted offer or booking. Money
-- moves through Stripe with separate charges and transfers:
--   awaiting_payment  the listing is held while the buyer pays (30 minutes after Buy now,
--                     up to 12 hours after an accepted offer)
--   paid              Cirqlu holds the money and the buyer has a 6-digit handoff code
--   handed_off        the seller entered the code at the meetup; the protection window runs
--   released          the item price is the seller's (a Stripe transfer to their account)
--   disputed          the buyer reported a problem in the window; an admin decides
--   cancelled         closed before payment
--   refunded          closed after payment; the buyer gets everything back
--
-- Every change goes through a function here that locks the order and checks the rules.
-- Students call some of them. The payments, stripe-webhook and jobs Edge Functions call
-- the rest with the service role and make the Stripe calls. Stripe work still to do (a
-- refund, a transfer, cancelling an unpaid payment) is listed by pending_stripe_actions()
-- and retried by the jobs function until it's done.
--
-- Locks are taken in one order: conversation, offer, listing, then order.

-- ---------------------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------------------

create type public.order_status as enum (
  'awaiting_payment', 'paid', 'handed_off', 'released', 'disputed', 'cancelled', 'refunded');
create type public.ledger_kind as enum ('charge', 'refund', 'transfer');
create type public.cashout_status as enum ('pending', 'paid', 'failed');
create type public.dispute_reason as enum ('not_as_described', 'not_received', 'damaged', 'other');

-- New values can't be used in this transaction, only in function bodies that run later.
alter type public.notification_kind add value 'order_paid';
alter type public.notification_kind add value 'order_cancelled';
alter type public.notification_kind add value 'order_refunded';
alter type public.notification_kind add value 'handoff_confirmed';
alter type public.notification_kind add value 'order_released';
alter type public.notification_kind add value 'order_disputed';
alter type public.notification_kind add value 'review_received';
alter type public.notification_kind add value 'payout_paid';
alter type public.notification_kind add value 'payout_failed';

-- A listing's quantity is now what's left to sell: orders take from it and cancellations
-- put it back. It reaches 0 only while the last one is reserved or once it's sold.
alter table public.listings
  drop constraint listings_quantity_check,
  add constraint listings_quantity_check check (quantity between 0 and 99),
  add constraint listings_in_stock check (quantity > 0 or status in ('reserved', 'sold'));

-- ---------------------------------------------------------------------------------------
-- Stripe accounts
-- ---------------------------------------------------------------------------------------

-- A seller's Stripe Connect Express account. Kept apart from profiles so classmates who
-- can read a profile can't see it. Written by the payments and stripe-webhook functions.
create table public.seller_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  stripe_account_id text not null unique,
  -- The seller finished Stripe's onboarding form.
  details_submitted boolean not null default false,
  -- Cirqlu can send them money, and they can move it to their bank.
  transfers_enabled boolean not null default false,
  payouts_enabled boolean not null default false,
  -- What Stripe still needs from them, e.g. {"external_account"}.
  requirements_due text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Stripe webhook events already handled, so a replayed event changes nothing.
create table public.stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------------------

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null references public.campuses (id),
  listing_id uuid not null references public.listings (id),
  buyer_id uuid not null references public.profiles (id),
  seller_id uuid not null references public.profiles (id),
  conversation_id uuid references public.conversations (id) on delete set null,
  -- The accepted offer or booking this order came from; null for Buy now.
  offer_id uuid references public.offers (id),
  kind public.listing_kind not null,
  -- The listing's title when the order was made.
  title text not null,
  quantity integer not null check (quantity between 1 and 99),
  -- Fixed when the order is made, from the listing or offer and the campus's fee schedule
  -- in force then.
  item_cents integer not null check (item_cents between 100 and 1000000),
  buyer_fee_cents integer not null check (buyer_fee_cents between 0 and 400000),
  -- Taken from the seller's share when a promoted listing sells (promotions come later).
  promo_fee_cents integer not null default 0 check (promo_fee_cents >= 0),
  total_cents integer generated always as (item_cents + buyer_fee_cents) stored,
  seller_payout_cents integer generated always as (item_cents - promo_fee_cents) stored,
  protection_hours integer not null,
  status public.order_status not null default 'awaiting_payment',
  -- Services: the booked start time.
  scheduled_at timestamptz,
  meetup_spot_id uuid references public.meetup_spots (id) on delete set null,
  payment_due_at timestamptz not null,
  handoff_due_at timestamptz,
  protection_ends_at timestamptz,
  stripe_payment_intent_id text,
  stripe_charge_id text,
  stripe_refund_id text,
  stripe_transfer_id text,
  -- What goes back to the buyer once refunded: the whole total unless an admin decides
  -- otherwise.
  refund_cents integer check (refund_cents >= 0),
  cancel_reason text check (cancel_reason in (
    'buyer_cancelled', 'seller_cancelled', 'payment_timeout', 'no_handoff',
    'paid_after_cancel', 'dispute_refund')),
  handoff_attempts smallint not null default 0,
  -- Five wrong codes: the handoff waits for an admin.
  handoff_locked boolean not null default false,
  paid_at timestamptz,
  handed_off_at timestamptz,
  released_at timestamptz,
  cancelled_at timestamptz,
  refunded_at timestamptz,
  -- Stripe work finished after the status changed.
  payment_cancelled_at timestamptz,
  refund_issued_at timestamptz,
  transferred_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_two_people check (buyer_id <> seller_id),
  constraint orders_fees_fit check (promo_fee_cents <= item_cents)
);

create index orders_buyer_idx on public.orders (buyer_id, created_at desc);
create index orders_seller_idx on public.orders (seller_id, created_at desc);
create index orders_listing_idx on public.orders (listing_id);
create index orders_conversation_idx on public.orders (conversation_id, created_at desc);
-- One live order per accepted offer, and one unpaid Buy now per buyer and listing.
create unique index orders_one_per_offer_idx on public.orders (offer_id)
  where offer_id is not null and status <> 'cancelled';
create unique index orders_one_unpaid_idx on public.orders (listing_id, buyer_id)
  where offer_id is null and status = 'awaiting_payment';
-- For advance_orders and pending_stripe_actions.
create index orders_payment_due_idx on public.orders (payment_due_at) where status = 'awaiting_payment';
create index orders_handoff_due_idx on public.orders (handoff_due_at) where status = 'paid';
create index orders_protection_idx on public.orders (protection_ends_at) where status = 'handed_off';
create index orders_stripe_todo_idx on public.orders (seller_id)
  where (status = 'released' and transferred_at is null)
     or (status = 'refunded' and refund_issued_at is null)
     or (status = 'cancelled' and stripe_payment_intent_id is not null and payment_cancelled_at is null);

-- The buyer's handoff code. Only the buyer can read it. The seller types it in at the
-- meetup, which shows the buyer had what they paid for.
create table public.order_secrets (
  order_id uuid primary key references public.orders (id) on delete cascade,
  handoff_code text not null check (handoff_code ~ '^[0-9]{6}$'),
  created_at timestamptz not null default now()
);

-- Each order's timeline. It is also the record if a buyer later disputes the card payment.
create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  -- Null for automatic steps: a deadline passing, a Stripe webhook.
  actor_id uuid references public.profiles (id) on delete set null,
  event text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default clock_timestamp()
);

create index order_events_order_idx on public.order_events (order_id, id);

-- Money in and out of Cirqlu's Stripe balance, to reconcile with Stripe. Amounts are seen
-- from Cirqlu's side: a charge adds, refunds and transfers take away.
create table public.ledger_entries (
  id bigint generated always as identity primary key,
  order_id uuid references public.orders (id) on delete set null,
  -- The buyer for charges and refunds, the seller for transfers.
  user_id uuid references public.profiles (id) on delete set null,
  kind public.ledger_kind not null,
  amount_cents integer not null,
  stripe_object_id text not null,
  created_at timestamptz not null default now(),
  unique (kind, stripe_object_id)
);

create index ledger_entries_order_idx on public.ledger_entries (order_id);

-- A seller moving earnings to their bank: a Stripe payout from their account.
create table public.cashouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  status public.cashout_status not null default 'pending',
  stripe_payout_id text unique,
  failure_message text check (char_length(failure_message) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index cashouts_user_idx on public.cashouts (user_id, created_at desc);

create table public.disputes (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id) on delete cascade,
  opened_by uuid not null references public.profiles (id) on delete cascade,
  reason public.dispute_reason not null,
  details text not null check (char_length(details) between 10 and 2000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  resolution text check (resolution in ('refund', 'partial_refund', 'release')),
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  campus_id uuid not null references public.campuses (id),
  reviewer_id uuid not null references public.profiles (id) on delete cascade,
  reviewee_id uuid not null references public.profiles (id) on delete cascade,
  -- Whether the reviewer was the buyer.
  by_buyer boolean not null,
  rating smallint not null check (rating between 1 and 5),
  body text check (char_length(body) <= 1000),
  created_at timestamptz not null default now(),
  unique (order_id, reviewer_id)
);

create index reviews_reviewee_idx on public.reviews (reviewee_id, created_at desc);

-- ---------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------

-- The campus's current fees. Campuses without a schedule use the defaults: 5% + $0.99,
-- an 8% promotion fee and a 48-hour protection window.
create function private.fee_terms(
  p_campus_id uuid,
  out buyer_fee_bps integer,
  out buyer_fee_fixed_cents integer,
  out promo_fee_bps integer,
  out protection_hours integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  select f.buyer_fee_bps, f.buyer_fee_fixed_cents, f.promo_fee_bps, f.protection_hours
    into buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours
    from public.fee_schedules as f
   where f.campus_id = p_campus_id and f.effective_from <= now()
   order by f.effective_from desc
   limit 1;
  if not found then
    buyer_fee_bps := 500;
    buyer_fee_fixed_cents := 99;
    promo_fee_bps := 800;
    protection_hours := 48;
  end if;
end;
$$;

-- The buyer protection fee on an item price. Mirrors buyerFeeCents in
-- packages/shared/src/orders.ts.
create function public.buyer_fee_cents(p_item_cents integer, p_bps integer, p_fixed_cents integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select (round(p_item_cents::numeric * p_bps / 10000) + p_fixed_cents)::integer;
$$;

-- Six random digits from a secure source.
create function private.new_handoff_code()
returns text
language sql
volatile
set search_path = ''
as $$
  select lpad(((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint)
               % 1000000)::text, 6, '0');
$$;

create function private.log_order_event(
  p_order_id uuid, p_actor_id uuid, p_event text, p_data jsonb default '{}'
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.order_events (order_id, actor_id, event, data)
  values (p_order_id, p_actor_id, p_event, coalesce(p_data, '{}'));
$$;

-- Tells one person about their order. Tapping the notification opens it.
create function private.notify_order(
  p_order public.orders, p_recipient uuid, p_kind text, p_title text, p_body text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications (user_id, kind, title, body, data)
  values (p_recipient, p_kind::public.notification_kind, left(p_title, 120), left(p_body, 300),
          jsonb_build_object('order_id', p_order.id, 'conversation_id', p_order.conversation_id));
end;
$$;

-- A notice in the order's chat, so both people see what happened where they talk.
create function private.order_notice(p_order public.orders, p_event text, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_order.conversation_id is not null then
    insert into public.messages (conversation_id, sender_id, kind, body, meta)
    values (p_order.conversation_id, null, 'system', p_body,
            jsonb_build_object('event', p_event, 'order_id', p_order.id));
  end if;
end;
$$;

create function private.display_name(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select display_name from public.profiles where id = p_user_id), 'Someone');
$$;

-- Puts items back on sale after an order that ended before the handoff.
create function private.restock(p_order public.orders)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_order.kind = 'item' then
    update public.listings
       set quantity = least(quantity + p_order.quantity, 99),
           status = case when status = 'reserved' then 'active'::public.listing_status else status end
     where id = p_order.listing_id;
  end if;
end;
$$;

-- Opens an order and holds the listing. The caller has checked who is buying; this locks
-- the listing, checks it and fixes the amounts. p_item_cents is the agreed price, or null
-- for the listed price.
create function private.open_order(
  p_listing_id uuid,
  p_buyer_id uuid,
  p_quantity integer,
  p_item_cents integer,
  p_offer_id uuid,
  p_conversation_id uuid,
  p_scheduled_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_listing public.listings;
  v_terms record;
  v_item_cents integer;
  v_due timestamptz;
  v_conversation_id uuid := p_conversation_id;
  v_order_id uuid;
begin
  select * into v_listing from public.listings where id = p_listing_id for update;
  if v_listing.id is null or v_listing.status <> 'active' then
    raise exception 'This listing isn''t available anymore.' using errcode = '22023';
  end if;
  if v_listing.kind = 'item' and v_listing.quantity < p_quantity then
    raise exception 'Only % left.', v_listing.quantity using errcode = '22023';
  end if;
  v_item_cents := coalesce(p_item_cents, v_listing.price_cents * p_quantity);
  if v_item_cents < 100 then
    raise exception 'Payments start at $1.' using errcode = '22023';
  end if;
  if v_item_cents > 1000000 then
    raise exception 'Orders can be up to $10,000.' using errcode = '22023';
  end if;

  select * into v_terms from private.fee_terms(v_listing.campus_id);

  if p_offer_id is null then
    v_due := now() + interval '30 minutes';
  elsif v_listing.kind = 'service' and p_scheduled_at is not null then
    -- Pay before the appointment, with at least 30 minutes to do it.
    v_due := least(now() + interval '12 hours',
                   greatest(p_scheduled_at, now() + interval '30 minutes'));
  else
    v_due := now() + interval '12 hours';
  end if;

  if v_conversation_id is null then
    insert into public.conversations (campus_id, listing_id, buyer_id, seller_id)
    values (v_listing.campus_id, v_listing.id, p_buyer_id, v_listing.seller_id)
    on conflict (listing_id, buyer_id) do nothing;
    select id into v_conversation_id
      from public.conversations where listing_id = v_listing.id and buyer_id = p_buyer_id;
  end if;

  insert into public.orders (
    campus_id, listing_id, buyer_id, seller_id, conversation_id, offer_id, kind, title,
    quantity, item_cents, buyer_fee_cents, protection_hours, scheduled_at, payment_due_at)
  values (
    v_listing.campus_id, v_listing.id, p_buyer_id, v_listing.seller_id, v_conversation_id,
    p_offer_id, v_listing.kind, v_listing.title, p_quantity, v_item_cents,
    public.buyer_fee_cents(v_item_cents, v_terms.buyer_fee_bps, v_terms.buyer_fee_fixed_cents),
    v_terms.protection_hours, p_scheduled_at, v_due)
  returning id into v_order_id;

  if v_listing.kind = 'item' then
    update public.listings
       set quantity = quantity - p_quantity,
           status = case when quantity - p_quantity = 0
                         then 'reserved'::public.listing_status else status end
     where id = v_listing.id;
  end if;

  perform private.log_order_event(v_order_id, p_buyer_id, 'created',
    jsonb_build_object('offer_id', p_offer_id, 'payment_due_at', v_due));
  return v_order_id;
end;
$$;

-- Locks an order the caller is part of, or raises "not found".
create function private.lock_my_order(p_order_id uuid)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or auth.uid() is null
     or auth.uid() not in (v_order.buyer_id, v_order.seller_id) then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  return v_order;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Opening orders
-- ---------------------------------------------------------------------------------------

-- What Buy now costs, for the listing page. The app never computes a price.
create function public.quote_checkout(p_listing_id uuid, p_quantity integer default 1)
returns table (item_cents integer, buyer_fee_cents integer, total_cents integer, protection_hours integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_listing public.listings;
  v_terms record;
  v_item integer;
  v_fee integer;
begin
  select * into v_listing from public.listings where id = p_listing_id;
  if v_listing.id is null or v_listing.campus_id is distinct from public.auth_campus_id()
     or v_listing.kind <> 'item' then
    raise exception 'Listing not found.' using errcode = 'P0002';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > greatest(v_listing.quantity, 1) then
    raise exception 'Choose a quantity from 1 to %.', greatest(v_listing.quantity, 1)
      using errcode = '22023';
  end if;
  select * into v_terms from private.fee_terms(v_listing.campus_id);
  v_item := v_listing.price_cents * p_quantity;
  v_fee := public.buyer_fee_cents(v_item, v_terms.buyer_fee_bps, v_terms.buyer_fee_fixed_cents);
  return query select v_item, v_fee, v_item + v_fee, v_terms.protection_hours;
end;
$$;

-- Buy now: holds the item for 30 minutes while the buyer pays, and returns the order.
-- Asking again for the same listing returns the order that's already waiting.
create function public.create_order(p_listing_id uuid, p_quantity integer default 1)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_listing public.listings;
  v_existing uuid;
begin
  perform private.assert_can_trade();

  select * into v_listing from public.listings where id = p_listing_id;
  if v_listing.id is null or v_listing.campus_id is distinct from public.auth_campus_id()
     or private.is_blocked_pair(v_me, v_listing.seller_id) then
    raise exception 'Listing not found.' using errcode = 'P0002';
  end if;
  if v_listing.seller_id = v_me then
    raise exception 'You can''t buy your own listing.' using errcode = '22023';
  end if;
  if v_listing.kind = 'service' then
    raise exception 'Request a time to book a service.' using errcode = '22023';
  end if;
  if v_listing.price_cents = 0 then
    raise exception 'This one is free. Message the seller to pick it up.' using errcode = '22023';
  end if;

  select id into v_existing from public.orders
   where listing_id = p_listing_id and buyer_id = v_me and offer_id is null
     and status = 'awaiting_payment';
  if v_existing is not null then
    return v_existing;
  end if;

  if p_quantity is null or p_quantity < 1 or p_quantity > 99 then
    raise exception 'Choose a quantity from 1 to %.', greatest(v_listing.quantity, 1)
      using errcode = '22023';
  end if;
  if (select count(*) from public.orders
       where buyer_id = v_me and offer_id is null and status = 'awaiting_payment') >= 3 then
    raise exception 'Finish or cancel your other checkouts first.' using errcode = '22023';
  end if;

  return private.open_order(p_listing_id, v_me, p_quantity, null, null, null, null);
end;
$$;

-- Same as in the chat migration, except that accepting locks the listing and opens the
-- order: for an item offer of $1 or more, or a booking. Under $1 (a free item) there's
-- nothing to pay, and the two arrange it in the chat.
create or replace function public.respond_to_offer(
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

  if p_action = 'accept' then
    -- The order takes stock from the listing, so accepts on one listing go one at a time.
    select * into v_listing from public.listings where id = v_offer.listing_id for update;
  else
    select * into v_listing from public.listings where id = v_offer.listing_id for share;
  end if;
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

  if p_action = 'accept' and v_offer.amount_cents >= 100 then
    perform private.open_order(v_listing.id, v_conversation.buyer_id, v_offer.quantity,
                               v_offer.amount_cents, v_offer.id, v_conversation.id,
                               v_offer.accepted_time);
  end if;
  return v_offer.id;
end;
$$;

-- Picks or changes where to meet, until the handoff.
create function public.set_meetup_spot(p_order_id uuid, p_spot_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders := private.lock_my_order(p_order_id);
begin
  if v_order.status not in ('awaiting_payment', 'paid') then
    raise exception 'The meetup spot can''t change now.' using errcode = '22023';
  end if;
  if p_spot_id is not null and not exists (
    select 1 from public.meetup_spots
     where id = p_spot_id and campus_id = v_order.campus_id and is_active
  ) then
    raise exception 'Pick one of the meetup spots on your campus.' using errcode = '22023';
  end if;
  if v_order.meetup_spot_id is not distinct from p_spot_id then
    return;
  end if;
  update public.orders set meetup_spot_id = p_spot_id, updated_at = now() where id = p_order_id;
  perform private.log_order_event(p_order_id, auth.uid(), 'meetup_spot',
    jsonb_build_object('meetup_spot_id', p_spot_id));
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Payment (payments and stripe-webhook functions)
-- ---------------------------------------------------------------------------------------

-- Remembers the PaymentIntent made for an order.
create function public.attach_payment_intent(p_order_id uuid, p_payment_intent_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  if v_order.stripe_payment_intent_id = p_payment_intent_id then
    return;
  end if;
  if v_order.status <> 'awaiting_payment' or v_order.stripe_payment_intent_id is not null then
    raise exception 'This order isn''t waiting for payment.' using errcode = '22023';
  end if;
  update public.orders
     set stripe_payment_intent_id = p_payment_intent_id, updated_at = now()
   where id = p_order_id;
end;
$$;

-- payment_intent.succeeded. Returns 'paid'; 'already_paid' for a repeat; or 'refund' when
-- the money arrived after the order closed, and the caller then refunds it.
create function public.mark_order_paid(
  p_order_id uuid, p_payment_intent_id text, p_charge_id text, p_amount_cents integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_buyer text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  if v_order.stripe_payment_intent_id is not null
     and v_order.stripe_payment_intent_id <> p_payment_intent_id then
    raise exception 'Payment % isn''t this order''s.', p_payment_intent_id using errcode = '22023';
  end if;
  if v_order.stripe_charge_id is not null then
    return 'already_paid';
  end if;
  if p_amount_cents <> v_order.total_cents then
    raise exception 'Paid % but the order is %.', p_amount_cents, v_order.total_cents
      using errcode = '22023';
  end if;

  insert into public.ledger_entries (order_id, user_id, kind, amount_cents, stripe_object_id)
  values (p_order_id, v_order.buyer_id, 'charge', p_amount_cents, p_charge_id);

  if v_order.status <> 'awaiting_payment' then
    -- Paid after the hold ended or someone cancelled: give it all back.
    update public.orders
       set status = 'refunded', cancel_reason = coalesce(cancel_reason, 'paid_after_cancel'),
           refunded_at = now(), refund_cents = p_amount_cents,
           stripe_payment_intent_id = p_payment_intent_id, stripe_charge_id = p_charge_id,
           paid_at = now(), updated_at = now()
     where id = p_order_id;
    perform private.log_order_event(p_order_id, null, 'paid_after_cancel');
    return 'refund';
  end if;

  update public.orders
     set status = 'paid', paid_at = now(), stripe_payment_intent_id = p_payment_intent_id,
         stripe_charge_id = p_charge_id,
         handoff_due_at = case when kind = 'service' and scheduled_at is not null
                               then greatest(scheduled_at, now()) + interval '24 hours'
                               else now() + interval '7 days' end,
         updated_at = now()
   where id = p_order_id
  returning * into v_order;

  insert into public.order_secrets (order_id, handoff_code)
  values (p_order_id, private.new_handoff_code());

  perform private.log_order_event(p_order_id, null, 'paid');
  v_buyer := private.display_name(v_order.buyer_id);
  perform private.notify_order(v_order, v_order.seller_id, 'order_paid',
    'Paid: ' || v_order.title,
    format('%s paid. When you meet, ask for their 6-digit code to get your %s.',
           v_buyer, public.format_usd(v_order.seller_payout_cents)));
  perform private.order_notice(v_order, 'order_paid',
    format('%s paid %s. Cirqlu holds the payment until the handoff.', v_buyer,
           public.format_usd(v_order.total_cents)));
  return 'paid';
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Cancelling, the handoff and release (students)
-- ---------------------------------------------------------------------------------------

-- Either person can back out before the handoff. Before payment the order just closes;
-- after it the buyer gets everything back, fee included. Returns the new status, so the
-- caller knows whether there's a refund to send.
create function public.cancel_order(p_order_id uuid)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_order public.orders := private.lock_my_order(p_order_id);
  v_by_buyer boolean := v_me = v_order.buyer_id;
  v_name text := private.display_name(v_me);
  v_reason text := case when v_me = v_order.buyer_id then 'buyer_cancelled' else 'seller_cancelled' end;
begin
  if v_order.status = 'awaiting_payment' then
    update public.orders
       set status = 'cancelled', cancel_reason = v_reason, cancelled_at = now(), updated_at = now()
     where id = p_order_id
    returning * into v_order;
    perform private.restock(v_order);
    perform private.log_order_event(p_order_id, v_me, 'cancelled');
    perform private.notify_order(v_order,
      case when v_by_buyer then v_order.seller_id else v_order.buyer_id end,
      'order_cancelled', 'Order cancelled',
      format('%s cancelled the order for %s.', v_name, v_order.title));
    perform private.order_notice(v_order, 'order_cancelled', format('%s cancelled the order.', v_name));
  elsif v_order.status = 'paid' then
    if v_order.handoff_locked then
      raise exception 'This order is on hold. Contact support.' using errcode = '22023';
    end if;
    update public.orders
       set status = 'refunded', cancel_reason = v_reason, refunded_at = now(),
           refund_cents = total_cents, updated_at = now()
     where id = p_order_id
    returning * into v_order;
    perform private.restock(v_order);
    perform private.log_order_event(p_order_id, v_me, 'refunded');
    if v_by_buyer then
      perform private.notify_order(v_order, v_order.seller_id, 'order_cancelled', 'Order cancelled',
        format('%s cancelled the order for %s and got a refund.', v_name, v_order.title));
    else
      perform private.notify_order(v_order, v_order.buyer_id, 'order_refunded', 'Order cancelled',
        format('%s cancelled. Your %s goes back to your card in 5 to 10 days.',
               v_name, public.format_usd(v_order.total_cents)));
    end if;
    perform private.order_notice(v_order, 'order_refunded',
      format('%s cancelled the order. The buyer gets a full refund.', v_name));
  else
    raise exception 'This order can''t be cancelled now.' using errcode = '22023';
  end if;
  return v_order.status;
end;
$$;

-- The seller enters the buyer's code at the meetup. A wrong code counts as an attempt,
-- and after five the order waits for an admin. Returns {confirmed, attempts_left, locked}.
create function public.confirm_handoff(p_order_id uuid, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders := private.lock_my_order(p_order_id);
  v_code text;
  v_attempts integer;
begin
  if auth.uid() <> v_order.seller_id then
    raise exception 'Only the seller enters the code.' using errcode = '42501';
  end if;
  if v_order.status <> 'paid' then
    raise exception 'This order isn''t waiting for a handoff.' using errcode = '22023';
  end if;
  if v_order.handoff_locked then
    raise exception 'Too many wrong codes. This order is on hold; contact support.'
      using errcode = '22023';
  end if;

  select handoff_code into v_code from public.order_secrets where order_id = p_order_id;
  if v_code is null or regexp_replace(coalesce(p_code, ''), '\D', '', 'g') <> v_code then
    v_attempts := v_order.handoff_attempts + 1;
    update public.orders
       set handoff_attempts = v_attempts, handoff_locked = v_attempts >= 5, updated_at = now()
     where id = p_order_id;
    perform private.log_order_event(p_order_id, auth.uid(), 'wrong_code',
      jsonb_build_object('attempts', v_attempts));
    if v_attempts >= 5 then
      perform private.log_order_event(p_order_id, null, 'handoff_locked');
    end if;
    return jsonb_build_object('confirmed', false, 'attempts_left', greatest(5 - v_attempts, 0),
                              'locked', v_attempts >= 5);
  end if;

  update public.orders
     set status = 'handed_off', handed_off_at = now(),
         protection_ends_at = now() + make_interval(hours => protection_hours), updated_at = now()
   where id = p_order_id
  returning * into v_order;
  perform private.log_order_event(p_order_id, auth.uid(), 'handed_off');
  perform private.notify_order(v_order, v_order.buyer_id, 'handoff_confirmed', 'Handoff confirmed',
    format('If something''s wrong with %s, report it in the next %s hours. Otherwise %s gets paid then.',
           v_order.title, v_order.protection_hours, private.display_name(v_order.seller_id)));
  perform private.order_notice(v_order, 'handed_off',
    format('Handoff confirmed. The seller gets paid when the buyer says all is good, or in %s hours.',
           v_order.protection_hours));
  return jsonb_build_object('confirmed', true, 'attempts_left', 5 - v_order.handoff_attempts,
                            'locked', false);
end;
$$;

-- Releases an order's money to the seller, when the buyer confirms, the protection window
-- ends or an admin decides. The Stripe transfer follows (pending_stripe_actions).
create function private.release_order(p_order_id uuid, p_actor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_ready boolean;
begin
  update public.orders
     set status = 'released', released_at = now(), updated_at = now()
   where id = p_order_id
  returning * into v_order;

  if v_order.kind = 'item' then
    update public.listings
       set status = 'sold'
     where id = v_order.listing_id and status = 'reserved' and quantity = 0
       and not exists (
         select 1 from public.orders
          where listing_id = v_order.listing_id and id <> v_order.id
            and status in ('awaiting_payment', 'paid', 'handed_off', 'disputed'));
  end if;
  update public.profiles set sales_count = sales_count + 1 where id = v_order.seller_id;

  perform private.log_order_event(p_order_id, p_actor_id, 'released');
  select transfers_enabled into v_ready from public.seller_accounts where user_id = v_order.seller_id;
  perform private.notify_order(v_order, v_order.seller_id, 'order_released', 'You got paid',
    case when coalesce(v_ready, false)
      then format('%s for %s is in your earnings.',
                  public.format_usd(v_order.seller_payout_cents), v_order.title)
      else format('%s for %s is waiting for you. Set up payouts to get it.',
                  public.format_usd(v_order.seller_payout_cents), v_order.title)
    end);
  perform private.order_notice(v_order, 'released', 'Order complete. The seller got paid.');
end;
$$;

-- The buyer says all is well, which pays the seller now.
create function public.confirm_received(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders := private.lock_my_order(p_order_id);
begin
  if auth.uid() <> v_order.buyer_id then
    raise exception 'Only the buyer can confirm.' using errcode = '42501';
  end if;
  if v_order.status <> 'handed_off' then
    raise exception 'This order isn''t waiting for you to confirm.' using errcode = '22023';
  end if;
  perform private.release_order(p_order_id, auth.uid());
end;
$$;

-- The buyer reports a problem during the protection window. The payment stays held until
-- an admin decides.
create function public.open_dispute(
  p_order_id uuid, p_reason public.dispute_reason, p_details text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders := private.lock_my_order(p_order_id);
  v_id uuid;
begin
  if auth.uid() <> v_order.buyer_id then
    raise exception 'Only the buyer can report a problem with an order.' using errcode = '42501';
  end if;
  if v_order.status <> 'handed_off' or v_order.protection_ends_at <= now() then
    raise exception 'Problems can be reported until the protection window ends.'
      using errcode = '22023';
  end if;
  if p_reason is null then
    raise exception 'Pick what went wrong.' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_details, ''))) < 10 then
    raise exception 'Tell us what happened in a sentence or two.' using errcode = '22023';
  end if;

  insert into public.disputes (order_id, opened_by, reason, details)
  values (p_order_id, auth.uid(), p_reason, left(trim(p_details), 2000))
  returning id into v_id;
  update public.orders set status = 'disputed', updated_at = now() where id = p_order_id
  returning * into v_order;
  perform private.log_order_event(p_order_id, auth.uid(), 'disputed',
    jsonb_build_object('reason', p_reason));
  perform private.notify_order(v_order, v_order.seller_id, 'order_disputed', 'Problem reported',
    format('%s reported a problem with %s. The payment is on hold while Cirqlu looks into it.',
           private.display_name(v_order.buyer_id), v_order.title));
  perform private.order_notice(v_order, 'disputed',
    'The buyer reported a problem. Cirqlu holds the payment while we look into it.');
  return v_id;
end;
$$;

-- After a completed order, each person can review the other once.
create function public.submit_review(p_order_id uuid, p_rating integer, p_body text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders := private.lock_my_order(p_order_id);
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if v_order.status <> 'released' then
    raise exception 'You can leave a review once the order is complete.' using errcode = '22023';
  end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    raise exception 'Pick one to five stars.' using errcode = '22023';
  end if;
  if char_length(p_body) > 1000 then
    raise exception 'Keep your review under 1,000 characters.' using errcode = '22023';
  end if;
  if exists (select 1 from public.reviews where order_id = p_order_id and reviewer_id = v_me) then
    raise exception 'You already reviewed this order.' using errcode = '22023';
  end if;

  insert into public.reviews (order_id, campus_id, reviewer_id, reviewee_id, by_buyer, rating, body)
  values (p_order_id, v_order.campus_id, v_me,
          case when v_me = v_order.buyer_id then v_order.seller_id else v_order.buyer_id end,
          v_me = v_order.buyer_id, p_rating, nullif(trim(p_body), ''))
  returning id into v_id;
  return v_id;
end;
$$;

-- Keeps ratings on profiles current and tells the person reviewed.
create function public.reviews_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  update public.profiles as p
     set rating_count = s.n, rating_avg = round(s.average, 2)
    from (select count(*)::integer as n, avg(rating) as average
            from public.reviews where reviewee_id = new.reviewee_id) as s
   where p.id = new.reviewee_id;
  select * into v_order from public.orders where id = new.order_id;
  perform private.notify_order(v_order, new.reviewee_id, 'review_received', 'New review',
    format('%s gave you %s %s.', private.display_name(new.reviewer_id), new.rating,
           case when new.rating = 1 then 'star' else 'stars' end));
  return null;
end;
$$;

create trigger reviews_after_insert
  after insert on public.reviews
  for each row execute function public.reviews_after_insert();

-- The caller's orders, newest first, with what the order screens show. Filter to one
-- order, one conversation's orders, or the open (p_open true) or finished ones.
create function public.my_orders(
  p_order_id uuid default null,
  p_conversation_id uuid default null,
  p_open boolean default null,
  p_before timestamptz default null,
  p_limit integer default 30
)
returns table (
  id uuid,
  status public.order_status,
  kind public.listing_kind,
  title text,
  quantity integer,
  item_cents integer,
  buyer_fee_cents integer,
  promo_fee_cents integer,
  total_cents integer,
  seller_payout_cents integer,
  refund_cents integer,
  protection_hours integer,
  scheduled_at timestamptz,
  meetup_spot_id uuid,
  meetup_spot_name text,
  payment_due_at timestamptz,
  handoff_due_at timestamptz,
  protection_ends_at timestamptz,
  cancel_reason text,
  handoff_attempts smallint,
  handoff_locked boolean,
  paid_at timestamptz,
  handed_off_at timestamptz,
  released_at timestamptz,
  cancelled_at timestamptz,
  refunded_at timestamptz,
  refund_issued_at timestamptz,
  transferred_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz,
  listing_id uuid,
  listing_cover_thumb_path text,
  conversation_id uuid,
  offer_id uuid,
  is_seller boolean,
  other_user_id uuid,
  other_display_name text,
  other_username text,
  other_avatar_path text,
  my_rating smallint,
  dispute_reason public.dispute_reason,
  dispute_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, o.status, o.kind, o.title, o.quantity, o.item_cents, o.buyer_fee_cents,
         o.promo_fee_cents, o.total_cents, o.seller_payout_cents, o.refund_cents,
         o.protection_hours, o.scheduled_at, o.meetup_spot_id, m.name, o.payment_due_at,
         o.handoff_due_at, o.protection_ends_at, o.cancel_reason, o.handoff_attempts,
         o.handoff_locked, o.paid_at, o.handed_off_at, o.released_at, o.cancelled_at,
         o.refunded_at, o.refund_issued_at, o.transferred_at, o.created_at, o.updated_at,
         o.listing_id, l.cover_thumb_path, o.conversation_id, o.offer_id,
         o.seller_id = auth.uid(),
         p.id, p.display_name, p.username, p.avatar_path,
         r.rating, d.reason, d.status
    from public.orders as o
    join public.listings as l on l.id = o.listing_id
    join public.profiles as p
      on p.id = case when o.seller_id = auth.uid() then o.buyer_id else o.seller_id end
    left join public.meetup_spots as m on m.id = o.meetup_spot_id
    left join public.reviews as r on r.order_id = o.id and r.reviewer_id = auth.uid()
    left join public.disputes as d on d.order_id = o.id
   where auth.uid() in (o.buyer_id, o.seller_id)
     and (p_order_id is null or o.id = p_order_id)
     and (p_conversation_id is null or o.conversation_id = p_conversation_id)
     and (p_open is null
          or (o.status in ('awaiting_payment', 'paid', 'handed_off', 'disputed')) = p_open)
     and (p_before is null or o.created_at < p_before)
   order by o.created_at desc, o.id desc
   limit least(greatest(coalesce(p_limit, 30), 1), 100);
$$;

-- ---------------------------------------------------------------------------------------
-- Deadlines and Stripe follow-up (jobs function)
-- ---------------------------------------------------------------------------------------

-- Stripe work still to do: cancel the PaymentIntent of a closed unpaid order, refund a
-- refunded order, or send a released order's money to a seller who can receive it.
create function public.pending_stripe_actions(p_order_id uuid default null, p_seller_id uuid default null)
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
   where o.status = 'refunded' and o.refund_issued_at is null and o.stripe_charge_id is not null
     and (p_order_id is null or o.id = p_order_id) and (p_seller_id is null or o.seller_id = p_seller_id)
  union all
  select o.id, 'transfer', o.stripe_payment_intent_id, o.stripe_charge_id, o.seller_payout_cents,
         a.stripe_account_id
    from public.orders as o
    join public.seller_accounts as a on a.user_id = o.seller_id and a.transfers_enabled
   where o.status = 'released' and o.transferred_at is null and o.stripe_charge_id is not null
     and (p_order_id is null or o.id = p_order_id) and (p_seller_id is null or o.seller_id = p_seller_id);
$$;

-- Moves orders whose deadlines passed: unpaid holds end, paid orders with no handoff are
-- refunded, and handed-off orders past the protection window are released. Returns the
-- Stripe work that's now due.
create function public.advance_orders()
returns table (
  order_id uuid,
  action text,
  payment_intent_id text,
  charge_id text,
  amount_cents integer,
  destination text
)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_order public.orders;
begin
  for v_order in
    select * from public.orders
     where status = 'awaiting_payment' and payment_due_at <= now()
     order by payment_due_at
     limit 500
     for update skip locked
  loop
    update public.orders
       set status = 'cancelled', cancel_reason = 'payment_timeout', cancelled_at = now(),
           updated_at = now()
     where id = v_order.id
    returning * into v_order;
    perform private.restock(v_order);
    perform private.log_order_event(v_order.id, null, 'payment_timeout');
    perform private.notify_order(v_order, v_order.buyer_id, 'order_cancelled', 'Hold ended',
      format('You didn''t pay for %s in time, so it''s available to others again.', v_order.title));
    perform private.order_notice(v_order, 'order_cancelled', 'The hold ended before payment.');
  end loop;

  for v_order in
    select * from public.orders
     where status = 'paid' and handoff_due_at <= now() and not handoff_locked
     order by handoff_due_at
     limit 500
     for update skip locked
  loop
    update public.orders
       set status = 'refunded', cancel_reason = 'no_handoff', refunded_at = now(),
           refund_cents = total_cents, updated_at = now()
     where id = v_order.id
    returning * into v_order;
    perform private.restock(v_order);
    perform private.log_order_event(v_order.id, null, 'no_handoff');
    perform private.notify_order(v_order, v_order.buyer_id, 'order_refunded', 'Refund on its way',
      format('The handoff for %s didn''t happen in time, so your %s goes back to your card.',
             v_order.title, public.format_usd(v_order.total_cents)));
    perform private.notify_order(v_order, v_order.seller_id, 'order_cancelled', 'Order cancelled',
      format('The handoff for %s didn''t happen in time, so the buyer got a refund.', v_order.title));
    perform private.order_notice(v_order, 'order_refunded',
      'The handoff didn''t happen in time. The buyer gets a full refund.');
  end loop;

  for v_order in
    select * from public.orders
     where status = 'handed_off' and protection_ends_at <= now()
     order by protection_ends_at
     limit 500
     for update skip locked
  loop
    perform private.release_order(v_order.id, null);
  end loop;

  return query select * from public.pending_stripe_actions();
end;
$$;

create function public.record_payment_cancelled(p_order_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.orders set payment_cancelled_at = now(), updated_at = now()
   where id = p_order_id and status = 'cancelled' and payment_cancelled_at is null;
$$;

create function public.record_refund(p_order_id uuid, p_refund_id text, p_amount_cents integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.status is distinct from 'refunded' or v_order.refund_issued_at is not null then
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

create function public.record_transfer(p_order_id uuid, p_transfer_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.status is distinct from 'released' or v_order.transferred_at is not null then
    return;
  end if;
  update public.orders
     set transferred_at = now(), stripe_transfer_id = p_transfer_id, updated_at = now()
   where id = p_order_id;
  insert into public.ledger_entries (order_id, user_id, kind, amount_cents, stripe_object_id)
  values (p_order_id, v_order.seller_id, 'transfer', -v_order.seller_payout_cents, p_transfer_id)
  on conflict do nothing;
  perform private.log_order_event(p_order_id, null, 'transferred');
end;
$$;

-- A card dispute (chargeback) on an order's payment. Money not yet sent to the seller
-- stays with Cirqlu until an admin decides.
create function public.record_chargeback(p_order_id uuid, p_dispute_id text, p_amount_cents integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null or exists (
    select 1 from public.order_events
     where order_id = p_order_id and event = 'chargeback' and data ->> 'dispute_id' = p_dispute_id
  ) then
    return;
  end if;
  -- Released money still waiting for the seller's payout setup is held too.
  if v_order.status in ('paid', 'handed_off')
     or (v_order.status = 'released' and v_order.transferred_at is null) then
    update public.orders set status = 'disputed', updated_at = now() where id = p_order_id;
  end if;
  perform private.log_order_event(p_order_id, null, 'chargeback',
    jsonb_build_object('dispute_id', p_dispute_id, 'amount_cents', p_amount_cents));
end;
$$;

-- Every 5 minutes. With the jobs function's URL and secret in Vault (as for notify), it
-- moves orders along and does the Stripe follow-up:
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1/jobs', 'jobs_function_url');
--   select vault.create_secret('<random secret>', 'jobs_function_secret');
-- Without them (local development) deadlines still move orders; Stripe work waits.
create function private.run_order_jobs()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'jobs_function_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'jobs_function_secret';
  if v_url is null or v_secret is null then
    perform public.advance_orders();
  else
    perform net.http_post(
      url := v_url,
      body := '{}'::jsonb,
      headers := jsonb_build_object('Content-Type', 'application/json',
                                    'Authorization', 'Bearer ' || v_secret),
      timeout_milliseconds := 30000);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Stripe accounts, webhooks and cash outs
-- ---------------------------------------------------------------------------------------

-- Marks a webhook event handled. True the first time.
create function public.record_stripe_event(p_id text, p_type text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.stripe_events (id, type) values (p_id, p_type) on conflict (id) do nothing;
  return found;
end;
$$;

-- account.updated: stores what the seller can do now. Returns the seller, or null for an
-- account Cirqlu doesn't know.
create function public.update_seller_account(
  p_account_id text,
  p_details_submitted boolean,
  p_transfers_enabled boolean,
  p_payouts_enabled boolean,
  p_requirements_due text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
begin
  update public.seller_accounts
     set details_submitted = p_details_submitted, transfers_enabled = p_transfers_enabled,
         payouts_enabled = p_payouts_enabled, requirements_due = coalesce(p_requirements_due, '{}'),
         updated_at = now()
   where stripe_account_id = p_account_id
  returning user_id into v_user_id;
  return v_user_id;
end;
$$;

-- What a seller has earned: held (paid, not released yet), on its way (released, not yet
-- in their Stripe account), available to cash out, cashing out and cashed out.
create function public.my_earnings()
returns table (
  held_cents integer,
  pending_cents integer,
  available_cents integer,
  cashing_out_cents integer,
  cashed_out_cents integer,
  has_account boolean,
  details_submitted boolean,
  payouts_enabled boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select o.status, o.transferred_at, o.seller_payout_cents
      from public.orders as o where o.seller_id = auth.uid()
  ),
  cash as (
    select coalesce(sum(c.amount_cents) filter (where c.status = 'pending'), 0) as pending,
           coalesce(sum(c.amount_cents) filter (where c.status = 'paid'), 0) as paid
      from public.cashouts as c where c.user_id = auth.uid()
  )
  select
    coalesce((select sum(seller_payout_cents) from mine
               where status in ('paid', 'handed_off', 'disputed')), 0)::integer,
    coalesce((select sum(seller_payout_cents) from mine
               where status = 'released' and transferred_at is null), 0)::integer,
    (coalesce((select sum(seller_payout_cents) from mine
                where status = 'released' and transferred_at is not null), 0)
      - cash.pending - cash.paid)::integer,
    cash.pending::integer,
    cash.paid::integer,
    a.user_id is not null,
    coalesce(a.details_submitted, false),
    coalesce(a.payouts_enabled and a.transfers_enabled, false)
  from cash
  left join public.seller_accounts as a on a.user_id = auth.uid();
$$;

-- Starts a cash out of everything available, up to what Stripe says has cleared in the
-- seller's account (p_cleared_cents). The payments function then asks Stripe for the
-- payout and calls finish_cashout.
create function public.begin_cashout(p_user_id uuid, p_cleared_cents integer)
returns table (cashout_id uuid, amount_cents integer, stripe_account_id text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_account public.seller_accounts;
  v_available integer;
  v_amount integer;
  v_id uuid;
begin
  select * into v_account from public.seller_accounts where user_id = p_user_id for update;
  if v_account.user_id is null or not (v_account.payouts_enabled and v_account.transfers_enabled) then
    raise exception 'Set up payouts first.' using errcode = '22023';
  end if;
  select coalesce((select sum(o.seller_payout_cents) from public.orders as o
                    where o.seller_id = p_user_id and o.status = 'released'
                      and o.transferred_at is not null), 0)
       - coalesce((select sum(c.amount_cents) from public.cashouts as c
                    where c.user_id = p_user_id and c.status in ('pending', 'paid')), 0)
    into v_available;
  if v_available < 100 then
    raise exception 'You can cash out once you have $1 or more.' using errcode = '22023';
  end if;
  v_amount := least(v_available, greatest(coalesce(p_cleared_cents, 0), 0));
  if v_amount < 100 then
    raise exception 'Your latest earnings are still clearing. You can cash out in a day or two.'
      using errcode = '22023';
  end if;
  insert into public.cashouts (user_id, amount_cents) values (p_user_id, v_amount)
  returning id into v_id;
  return query select v_id, v_amount, v_account.stripe_account_id;
end;
$$;

-- The payout was created (and is on its way), or Stripe refused it.
create function public.finish_cashout(
  p_cashout_id uuid, p_payout_id text, p_failure_message text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.cashouts
     set stripe_payout_id = coalesce(p_payout_id, stripe_payout_id),
         status = case when p_failure_message is null then status else 'failed' end,
         failure_message = left(p_failure_message, 300),
         updated_at = now()
   where id = p_cashout_id and status = 'pending';
$$;

-- Cash outs whose payout request never got an answer from Stripe (a timeout). The jobs
-- function asks again with the same idempotency key, which finds the payout if Stripe made it.
create function public.stale_cashouts()
returns table (cashout_id uuid, amount_cents integer, stripe_account_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.amount_cents, a.stripe_account_id
    from public.cashouts as c
    join public.seller_accounts as a on a.user_id = c.user_id
   where c.status = 'pending' and c.stripe_payout_id is null
     and c.created_at < now() - interval '10 minutes'
   order by c.created_at
   limit 100;
$$;

-- payout.paid and payout.failed from a seller's account. The payout's metadata names the
-- cash out, in case its id was never recorded. A paid payout can still fail later (the bank
-- sends it back); the money is then back in the seller's Stripe balance to cash out again.
create function public.update_cashout(
  p_payout_id text, p_paid boolean, p_failure_message text default null, p_cashout_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cashout public.cashouts;
begin
  update public.cashouts
     set status = case when p_paid then 'paid'::public.cashout_status else 'failed' end,
         stripe_payout_id = coalesce(stripe_payout_id, p_payout_id),
         failure_message = case when p_paid then null else left(p_failure_message, 300) end,
         updated_at = now()
   where (status = 'pending' or (status = 'paid' and not p_paid))
     and (stripe_payout_id = p_payout_id or (p_cashout_id is not null and id = p_cashout_id))
  returning * into v_cashout;
  if v_cashout.id is null then
    return;
  end if;
  insert into public.notifications (user_id, kind, title, body, data)
  values (v_cashout.user_id,
          (case when p_paid then 'payout_paid' else 'payout_failed' end)::public.notification_kind,
          case when p_paid then 'Cash out sent' else 'Cash out failed' end,
          case when p_paid
            then format('%s is on its way to your bank.', public.format_usd(v_cashout.amount_cents))
            else format('Your %s cash out didn''t go through. Check your payout details and try again.',
                        public.format_usd(v_cashout.amount_cents)) end,
          jsonb_build_object('cashout_id', v_cashout.id));
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Realtime: both people hear about every change to their order
-- ---------------------------------------------------------------------------------------

create function public.orders_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payload jsonb := jsonb_build_object('id', new.id, 'status', new.status,
                                        'conversation_id', new.conversation_id);
begin
  perform realtime.send(v_payload, 'order', 'user:' || new.buyer_id, true);
  perform realtime.send(v_payload, 'order', 'user:' || new.seller_id, true);
  return null;
end;
$$;

create trigger orders_after_write
  after insert or update on public.orders
  for each row execute function public.orders_after_write();

select cron.schedule('advance-orders', '*/5 * * * *', 'select private.run_order_jobs()');

-- ---------------------------------------------------------------------------------------
-- Row level security and privileges
-- ---------------------------------------------------------------------------------------

alter table public.seller_accounts enable row level security;
alter table public.stripe_events enable row level security;
alter table public.orders enable row level security;
alter table public.order_secrets enable row level security;
alter table public.order_events enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.cashouts enable row level security;
alter table public.disputes enable row level security;
alter table public.reviews enable row level security;

revoke all on table
  public.seller_accounts,
  public.stripe_events,
  public.orders,
  public.order_secrets,
  public.order_events,
  public.ledger_entries,
  public.cashouts,
  public.disputes,
  public.reviews
from anon, authenticated;

-- Orders: the buyer and the seller, without the Stripe ids. Changes go through the
-- functions above.
grant select (
  id, campus_id, listing_id, buyer_id, seller_id, conversation_id, offer_id, kind, title,
  quantity, item_cents, buyer_fee_cents, promo_fee_cents, total_cents, seller_payout_cents,
  protection_hours, status, scheduled_at, meetup_spot_id, payment_due_at, handoff_due_at,
  protection_ends_at, refund_cents, cancel_reason, handoff_attempts, handoff_locked, paid_at,
  handed_off_at, released_at, cancelled_at, refunded_at, refund_issued_at, transferred_at,
  created_at, updated_at
) on public.orders to authenticated;
create policy "Buyers and sellers see their orders"
  on public.orders for select
  to authenticated
  using ((select auth.uid()) in (buyer_id, seller_id));

grant select on public.order_secrets to authenticated;
create policy "Buyers see their handoff code"
  on public.order_secrets for select
  to authenticated
  using (exists (
    select 1 from public.orders as o
     where o.id = order_id and o.buyer_id = (select auth.uid())
  ));

grant select on public.order_events to authenticated;
create policy "Buyers and sellers see their order timeline"
  on public.order_events for select
  to authenticated
  using (exists (
    select 1 from public.orders as o
     where o.id = order_id and (select auth.uid()) in (o.buyer_id, o.seller_id)
  ));

grant select on public.seller_accounts to authenticated;
create policy "Sellers see their payout account"
  on public.seller_accounts for select
  to authenticated
  using (user_id = (select auth.uid()));

grant select on public.cashouts to authenticated;
create policy "Sellers see their cash outs"
  on public.cashouts for select
  to authenticated
  using (user_id = (select auth.uid()));

grant select on public.disputes to authenticated;
create policy "Buyers and sellers see disputes on their orders"
  on public.disputes for select
  to authenticated
  using (exists (
    select 1 from public.orders as o
     where o.id = order_id and (select auth.uid()) in (o.buyer_id, o.seller_id)
  ));

grant select on public.reviews to authenticated;
create policy "Students see reviews on their campus"
  on public.reviews for select
  to authenticated
  using (campus_id = (select public.auth_campus_id()));

-- stripe_events and ledger_entries: the service role only.

-- Function privileges (see the note in the first migration). respond_to_offer keeps the
-- grants it had.
revoke execute on function
  public.buyer_fee_cents(integer, integer, integer),
  public.quote_checkout(uuid, integer),
  public.create_order(uuid, integer),
  public.set_meetup_spot(uuid, uuid),
  public.attach_payment_intent(uuid, text),
  public.mark_order_paid(uuid, text, text, integer),
  public.cancel_order(uuid),
  public.confirm_handoff(uuid, text),
  public.confirm_received(uuid),
  public.open_dispute(uuid, public.dispute_reason, text),
  public.submit_review(uuid, integer, text),
  public.reviews_after_insert(),
  public.my_orders(uuid, uuid, boolean, timestamptz, integer),
  public.pending_stripe_actions(uuid, uuid),
  public.advance_orders(),
  public.record_payment_cancelled(uuid),
  public.record_refund(uuid, text, integer),
  public.record_transfer(uuid, text),
  public.record_chargeback(uuid, text, integer),
  public.record_stripe_event(text, text),
  public.update_seller_account(text, boolean, boolean, boolean, text[]),
  public.my_earnings(),
  public.begin_cashout(uuid, integer),
  public.finish_cashout(uuid, text, text),
  public.update_cashout(text, boolean, text, uuid),
  public.stale_cashouts(),
  public.orders_after_write()
from public, anon, authenticated;

revoke execute on function
  private.fee_terms(uuid),
  private.new_handoff_code(),
  private.log_order_event(uuid, uuid, text, jsonb),
  private.notify_order(public.orders, uuid, text, text, text),
  private.order_notice(public.orders, text, text),
  private.display_name(uuid),
  private.restock(public.orders),
  private.open_order(uuid, uuid, integer, integer, uuid, uuid, timestamptz),
  private.lock_my_order(uuid),
  private.release_order(uuid, uuid),
  private.run_order_jobs()
from public, anon, authenticated;

grant execute on function
  public.quote_checkout(uuid, integer),
  public.create_order(uuid, integer),
  public.set_meetup_spot(uuid, uuid),
  public.cancel_order(uuid),
  public.confirm_handoff(uuid, text),
  public.confirm_received(uuid),
  public.open_dispute(uuid, public.dispute_reason, text),
  public.submit_review(uuid, integer, text),
  public.my_orders(uuid, uuid, boolean, timestamptz, integer),
  public.my_earnings()
to authenticated;

-- The payments, stripe-webhook and jobs functions. The payments function cancels orders
-- and reads earnings with the student's own token, so the checks above apply to it too.
grant execute on function
  public.attach_payment_intent(uuid, text),
  public.mark_order_paid(uuid, text, text, integer),
  public.pending_stripe_actions(uuid, uuid),
  public.advance_orders(),
  public.record_payment_cancelled(uuid),
  public.record_refund(uuid, text, integer),
  public.record_transfer(uuid, text),
  public.record_chargeback(uuid, text, integer),
  public.record_stripe_event(text, text),
  public.update_seller_account(text, boolean, boolean, boolean, text[]),
  public.begin_cashout(uuid, integer),
  public.finish_cashout(uuid, text, text),
  public.update_cashout(text, boolean, text, uuid),
  public.stale_cashouts()
to service_role;
