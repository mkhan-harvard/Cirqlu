-- Cirqlu: promoted listings.
--
-- A seller promotes a live listing for 7 days. The campus's promotion fee (8% by default)
-- is paid only if the listing sells while promoted: an order opened during the promotion
-- takes the fee from the seller's share (orders.promo_fee_cents), and the transfer to the
-- seller is smaller by that much. Nothing is charged up front, so there is no in-app
-- purchase.
--
-- The app places promoted listings at fixed positions in the feed and search, labeled
-- "Promoted", and rotates them: promoted_listings returns the ones that match the same
-- filters, in random order. Sellers see how often classmates saw and opened theirs,
-- counted once per person per day.

-- ---------------------------------------------------------------------------------------
-- Promotions
-- ---------------------------------------------------------------------------------------

-- 'active' until its 7 days pass ('ended'), the listing stops being live ('ended') or the
-- seller stops it ('stopped').
create type public.promotion_status as enum ('active', 'ended', 'stopped');

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null references public.campuses (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  -- The campus's promotion fee when the promotion started, in basis points of the item
  -- price. A sale during the promotion pays this rate even if the campus's fee changes.
  rate_bps integer not null check (rate_bps between 0 and 3000),
  status public.promotion_status not null default 'active',
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  -- When it stopped running: its end, the seller stopping it, or the listing coming down.
  ended_at timestamptz,
  -- Classmates who saw it in the feed or search, and who opened it from there. Each person
  -- counts once a day, and the seller doesn't count.
  impressions integer not null default 0 check (impressions >= 0),
  clicks integer not null default 0 check (clicks >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promotions_ends_after_start check (ends_at > starts_at),
  constraint promotions_ended_at check ((status = 'active') = (ended_at is null))
);

create unique index promotions_one_running_idx on public.promotions (listing_id)
  where status = 'active';
create index promotions_campus_running_idx on public.promotions (campus_id, ends_at)
  where status = 'active';
create index promotions_seller_idx on public.promotions (seller_id, created_at desc);

create trigger promotions_set_updated_at
  before update on public.promotions
  for each row execute function public.set_updated_at();

-- The promotion an order came from. Its fee is in promo_fee_cents.
alter table public.orders
  add column promotion_id uuid references public.promotions (id) on delete set null;
create index orders_promotion_idx on public.orders (promotion_id) where promotion_id is not null;

-- Who saw or opened a promoted listing on a given day, so that each person counts once a
-- day. Only the counting function touches it, and rows older than a day are deleted, so it
-- never becomes a record of what someone browsed. The totals stay on the promotion.
create table private.promotion_views (
  promotion_id uuid not null references public.promotions (id) on delete cascade,
  viewer_id uuid not null,
  kind text not null check (kind in ('impression', 'click')),
  day date not null,
  primary key (promotion_id, viewer_id, kind, day)
);

-- How long a promotion runs.
create function private.promotion_length()
returns interval
language sql
immutable
set search_path = ''
as $$
  select interval '7 days';
$$;

-- The running promotion on a listing, if any.
create function private.running_promotion(p_listing_id uuid)
returns public.promotions
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.promotions
   where listing_id = p_listing_id and status = 'active' and ends_at > now();
$$;

-- Listings with a running promotion on the caller's campus. promoted_listings runs as the
-- caller, who can't read other sellers' promotions, so it asks this.
create function private.promoted_listing_ids()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(listing_id), '{}')
    from public.promotions
   where campus_id = public.auth_campus_id() and status = 'active' and ends_at > now();
$$;

-- Ends promotions whose 7 days are up (all of them, or one listing's) and tells each seller
-- how it went. Runs every 10 minutes, and before a listing is promoted again.
create function private.end_promotions(p_listing_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with ended as (
    update public.promotions
       set status = 'ended', ended_at = ends_at
     where status = 'active' and ends_at <= now()
       and (p_listing_id is null or listing_id = p_listing_id)
    returning listing_id, seller_id, impressions, clicks
  ),
  notified as (
    insert into public.notifications (user_id, kind, title, body, data)
    select e.seller_id, 'promotion_ended', 'Promotion ended',
           left(format('Your promotion of "%s" ended. Classmates saw it %s and opened it %s. Promote it again from the listing.',
                       l.title,
                       case e.impressions when 1 then 'once' else e.impressions || ' times' end,
                       case e.clicks when 1 then 'once' else e.clicks || ' times' end), 300),
           jsonb_build_object('listing_id', e.listing_id)
      from ended as e
      join public.listings as l on l.id = e.listing_id
    returning 1
  )
  select count(*) into v_count from ended;

  -- Yesterday's counts are final; who saw what isn't kept.
  delete from private.promotion_views
   where day < (now() at time zone 'utc')::date - 1;
  return v_count;
end;
$$;

select cron.schedule('end-promotions', '*/10 * * * *', 'select private.end_promotions()');

-- What promoting a listing would cost if it sold at its current price.
create function public.promotion_quote(p_listing_id uuid)
returns table (rate_bps integer, fee_cents integer, days integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_listing public.listings;
  v_terms record;
begin
  select * into v_listing from public.listings where id = p_listing_id;
  if v_listing.id is null or v_listing.seller_id is distinct from auth.uid() then
    raise exception 'Listing not found.' using errcode = 'P0002';
  end if;
  select * into v_terms from private.fee_terms(v_listing.campus_id);
  return query
    select v_terms.promo_fee_bps,
           round(v_listing.price_cents::numeric * v_terms.promo_fee_bps / 10000)::integer,
           extract(day from private.promotion_length())::integer;
end;
$$;

-- Promotes one of the caller's live listings for 7 days. Returns the promotion.
create function public.promote_listing(p_listing_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_listing public.listings;
  v_terms record;
  v_id uuid;
begin
  perform private.assert_can_trade();
  select * into v_listing from public.listings where id = p_listing_id for update;
  if v_listing.id is null or v_listing.seller_id is distinct from v_me then
    raise exception 'Listing not found.' using errcode = 'P0002';
  end if;
  if v_listing.status <> 'active' then
    raise exception 'Only live listings can be promoted.' using errcode = '22023';
  end if;
  if v_listing.price_cents < 100 then
    raise exception 'Listings under $1 can''t be promoted.' using errcode = '22023';
  end if;

  perform private.end_promotions(p_listing_id);
  if exists (select 1 from public.promotions where listing_id = p_listing_id and status = 'active') then
    raise exception 'This listing is already promoted.' using errcode = '22023';
  end if;
  if (select count(*) from public.promotions
       where seller_id = v_me and status = 'active' and ends_at > now()) >= 10 then
    raise exception 'You can promote up to 10 listings at a time.' using errcode = '22023';
  end if;

  select * into v_terms from private.fee_terms(v_listing.campus_id);
  insert into public.promotions (campus_id, listing_id, seller_id, rate_bps, ends_at)
  values (v_listing.campus_id, v_listing.id, v_me, v_terms.promo_fee_bps,
          now() + private.promotion_length())
  returning id into v_id;
  return v_id;
end;
$$;

-- Stops the caller's promotion of a listing early. Orders opened from now on pay no fee.
create function public.stop_promotion(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.promotions
     set status = 'stopped', ended_at = now()
   where listing_id = p_listing_id and seller_id = auth.uid() and status = 'active';
  if not found then
    raise exception 'This listing isn''t promoted.' using errcode = '22023';
  end if;
end;
$$;

-- A promotion ends when its listing stops being live: sold, archived, taken down or back
-- to a draft. While the listing is reserved it keeps running, in case the order is
-- cancelled and the listing opens again.
create function public.listings_end_promotion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('sold', 'archived', 'removed', 'draft') then
    update public.promotions
       set status = 'ended', ended_at = least(now(), ends_at)
     where listing_id = new.id and status = 'active';
  end if;
  return null;
end;
$$;

create trigger listings_end_promotion
  after update of status on public.listings
  for each row
  when (old.status is distinct from new.status)
  execute function public.listings_end_promotion();

-- ---------------------------------------------------------------------------------------
-- Placement in the feed and search
-- ---------------------------------------------------------------------------------------

-- Promoted listings that match the same filters as search_listings, in random order, for
-- the app to place at fixed positions. Runs as the caller, so row-level security keeps
-- other campuses and blocked sellers out, as in search.
create function public.promoted_listings(
  p_query text default null,
  p_kind public.listing_kind default null,
  p_category_id uuid default null,
  p_min_price_cents integer default null,
  p_max_price_cents integer default null,
  p_conditions public.item_condition[] default null,
  p_limit integer default 12
)
returns setof public.listings
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_query text := nullif(trim(p_query), '');
  v_tsquery tsquery;
begin
  if char_length(v_query) > 100 then
    raise exception 'Search for something shorter.' using errcode = '22023';
  end if;
  if v_query is not null then
    v_tsquery := websearch_to_tsquery('english', v_query);
  end if;

  return query
    select l.*
      from public.listings as l
     where l.id = any ((select private.promoted_listing_ids())::uuid[])
       and l.campus_id = public.auth_campus_id()
       and l.status = 'active'
       and (p_kind is null or l.kind = p_kind)
       and (p_category_id is null or l.category_id = p_category_id)
       and (p_min_price_cents is null or l.price_cents >= p_min_price_cents)
       and (p_max_price_cents is null or l.price_cents <= p_max_price_cents)
       and (p_conditions is null or l.condition = any (p_conditions))
       -- search_listings' match: full text, or a title word close to the query (its <%
       -- operator with a 0.52 threshold). The threshold is spelled out because a migration
       -- can't set pg_trgm's setting before the extension is loaded in its session.
       and (v_query is null
            or l.search @@ v_tsquery
            or extensions.word_similarity(v_query, l.title) >= 0.52)
     order by random()
     limit least(greatest(coalesce(p_limit, 12), 1), 24);
end;
$$;

-- Counts classmates seeing promoted listings in the feed or search (p_seen) and opening them
-- from there (p_opened), by listing id. Each person counts once per promotion per day, and
-- sellers don't count on their own listings. Ids that aren't promoted are ignored.
create function public.record_promotion_activity(
  p_seen uuid[] default '{}', p_opened uuid[] default '{}'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_seen uuid[] := coalesce(p_seen, '{}');
  v_opened uuid[] := coalesce(p_opened, '{}');
begin
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if cardinality(v_seen) > 50 or cardinality(v_opened) > 50 then
    raise exception 'Send at most 50 listings at a time.' using errcode = '22023';
  end if;

  with running as (
    select p.id, p.listing_id
      from public.promotions as p
     where p.listing_id = any (v_seen || v_opened)
       and p.status = 'active' and p.ends_at > now()
       and p.campus_id = public.auth_campus_id()
       and p.seller_id <> v_me
  ),
  wanted as (
    select r.id, 'impression' as kind from running as r where r.listing_id = any (v_seen)
    union
    select r.id, 'click' from running as r where r.listing_id = any (v_opened)
  ),
  added as (
    insert into private.promotion_views (promotion_id, viewer_id, kind, day)
    select w.id, v_me, w.kind, (now() at time zone 'utc')::date from wanted as w
    on conflict do nothing
    returning promotion_id, kind
  )
  update public.promotions as p
     set impressions = p.impressions + a.impressions,
         clicks = p.clicks + a.clicks
    from (select promotion_id,
                 count(*) filter (where kind = 'impression')::integer as impressions,
                 count(*) filter (where kind = 'click')::integer as clicks
            from added
           group by promotion_id) as a
   where p.id = a.promotion_id;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Orders opened during a promotion pay its fee
-- ---------------------------------------------------------------------------------------

-- As in the orders migration, plus: if the listing is promoted when the order opens, the
-- order records the promotion and its fee, which comes out of the seller's share.
create or replace function private.open_order(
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
  v_promotion public.promotions;
  v_item_cents integer;
  v_promo_fee_cents integer := 0;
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
  v_promotion := private.running_promotion(v_listing.id);
  if v_promotion.id is not null then
    v_promo_fee_cents := round(v_item_cents::numeric * v_promotion.rate_bps / 10000)::integer;
  end if;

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
    quantity, item_cents, buyer_fee_cents, promo_fee_cents, promotion_id, protection_hours,
    scheduled_at, payment_due_at)
  values (
    v_listing.campus_id, v_listing.id, p_buyer_id, v_listing.seller_id, v_conversation_id,
    p_offer_id, v_listing.kind, v_listing.title, p_quantity, v_item_cents,
    public.buyer_fee_cents(v_item_cents, v_terms.buyer_fee_bps, v_terms.buyer_fee_fixed_cents),
    v_promo_fee_cents, v_promotion.id, v_terms.protection_hours, p_scheduled_at, v_due)
  returning id into v_order_id;

  if v_listing.kind = 'item' then
    update public.listings
       set quantity = quantity - p_quantity,
           status = case when quantity - p_quantity = 0
                         then 'reserved'::public.listing_status else status end
     where id = v_listing.id;
  end if;

  perform private.log_order_event(v_order_id, p_buyer_id, 'created',
    jsonb_build_object('offer_id', p_offer_id, 'payment_due_at', v_due,
                       'promoted', v_promotion.id is not null));
  return v_order_id;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Row level security and privileges
-- ---------------------------------------------------------------------------------------

alter table public.promotions enable row level security;
revoke all on table public.promotions from anon, authenticated;
grant select on public.promotions to authenticated;

-- Classmates only learn that a listing is promoted from promoted_listings, never its rate
-- or numbers.
create policy "Sellers see their promotions"
  on public.promotions for select
  to authenticated
  using (seller_id = auth.uid() or (select public.is_staff()));

grant select (promotion_id) on public.orders to authenticated;

revoke all on table private.promotion_views from public, anon, authenticated;

revoke execute on function
  private.promotion_length(),
  private.running_promotion(uuid),
  private.promoted_listing_ids(),
  private.end_promotions(uuid),
  private.open_order(uuid, uuid, integer, integer, uuid, uuid, timestamptz),
  public.listings_end_promotion()
from public, anon, authenticated;

revoke execute on function
  public.promotion_quote(uuid),
  public.promote_listing(uuid),
  public.stop_promotion(uuid),
  public.promoted_listings(text, public.listing_kind, uuid, integer, integer, public.item_condition[], integer),
  public.record_promotion_activity(uuid[], uuid[])
from public, anon;

-- promoted_listings runs as the caller and asks this.
grant execute on function private.promoted_listing_ids() to authenticated;

grant execute on function
  public.promotion_quote(uuid),
  public.promote_listing(uuid),
  public.stop_promotion(uuid),
  public.promoted_listings(text, public.listing_kind, uuid, integer, integer, public.item_condition[], integer),
  public.record_promotion_activity(uuid[], uuid[])
to authenticated;
