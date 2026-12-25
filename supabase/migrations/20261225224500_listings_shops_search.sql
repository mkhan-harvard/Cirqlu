-- Cirqlu: the catalog. Categories, shops, listings and their photos, favorites, search,
-- and the storage buckets for images.
--
-- A listing belongs to its seller's campus, and RLS shows it only on that campus. When a
-- student writes through the API, the database sets the campus and the seller itself and
-- ignores what the client sent. The rules that guard listing changes (allowed status
-- changes, photo needed to post) apply to the API roles. SQL functions that run as their
-- owner, such as the order functions in a later migration, and the service role skip them.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------------------
-- Types and helpers
-- ---------------------------------------------------------------------------------------

create type public.listing_kind as enum ('item', 'service');
create type public.listing_status as enum ('draft', 'active', 'reserved', 'sold', 'archived');
create type public.item_condition as enum ('new', 'like_new', 'good', 'fair', 'poor');
create type public.price_unit as enum ('each', 'session', 'hour');

-- True when the statement comes straight from the app (the anon or authenticated role)
-- rather than from a security definer function, the service role or a migration.
-- Only meaningful in security invoker code.
create function public.is_api_request()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_user in ('anon', 'authenticated');
$$;

-- ---------------------------------------------------------------------------------------
-- Categories (shared by every campus)
-- ---------------------------------------------------------------------------------------

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  kind public.listing_kind not null,
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  name text not null check (char_length(name) between 2 and 40),
  -- Key into the app's icon set.
  icon text not null check (icon ~ '^[a-zA-Z]{2,30}$'),
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.categories (kind, slug, name, icon, sort_order) values
  ('item', 'furniture', 'Furniture', 'furniture', 10),
  ('item', 'textbooks', 'Textbooks', 'textbooks', 20),
  ('item', 'electronics', 'Electronics', 'electronics', 30),
  ('item', 'clothing', 'Clothing & shoes', 'clothing', 40),
  ('item', 'dorm-kitchen', 'Dorm & kitchen', 'kitchen', 50),
  ('item', 'bikes', 'Bikes & transport', 'bike', 60),
  ('item', 'tickets', 'Tickets', 'ticket', 70),
  ('item', 'other-items', 'Other', 'other', 99),
  ('service', 'hair-beauty', 'Haircuts & beauty', 'scissors', 10),
  ('service', 'tutoring', 'Tutoring', 'tutoring', 20),
  ('service', 'moving-errands', 'Moving & errands', 'moving', 30),
  ('service', 'photography', 'Photography', 'camera', 40),
  ('service', 'tech-help', 'Tech help', 'tech', 50),
  ('service', 'other-services', 'Other', 'other', 99);

-- ---------------------------------------------------------------------------------------
-- Shops: an optional storefront, one per student
-- ---------------------------------------------------------------------------------------

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  -- shops_before_write sets the owner and campus. The defaults let the app leave them out.
  owner_id uuid not null unique default auth.uid() references public.profiles (id) on delete cascade,
  campus_id uuid not null default public.auth_campus_id() references public.campuses (id),
  name text not null check (char_length(trim(name)) between 2 and 50),
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  about text check (char_length(about) <= 1000),
  -- Paths in the public 'shop-media' bucket. They must be in the owner's folder.
  logo_path text check (logo_path is null or starts_with(logo_path, owner_id::text || '/')),
  banner_path text check (banner_path is null or starts_with(banner_path, owner_id::text || '/')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campus_id, slug)
);

create function public.shops_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_campus_id uuid;
  v_onboarded_at timestamptz;
begin
  if tg_op = 'INSERT' then
    if public.is_api_request() then
      new.owner_id := auth.uid();
    end if;
    select campus_id, onboarded_at into v_campus_id, v_onboarded_at
      from public.profiles where id = new.owner_id;
    if v_campus_id is null then
      raise exception 'Only students on a campus can open a shop.' using errcode = '42501';
    end if;
    if public.is_api_request() and v_onboarded_at is null then
      raise exception 'Finish setting up your profile first.' using errcode = '42501';
    end if;
    new.campus_id := v_campus_id;
  else
    if new.owner_id <> old.owner_id or new.campus_id <> old.campus_id then
      raise exception 'A shop''s owner and campus can''t change.' using errcode = '22023';
    end if;
    new.updated_at := now();
  end if;

  new.name := trim(new.name);
  new.slug := lower(trim(new.slug));
  new.about := nullif(trim(new.about), '');
  return new;
end;
$$;

create trigger shops_before_write
  before insert or update on public.shops
  for each row execute function public.shops_before_write();

-- ---------------------------------------------------------------------------------------
-- Listings
-- ---------------------------------------------------------------------------------------

create table public.listings (
  id uuid primary key default gen_random_uuid(),
  -- listings_before_write sets the seller and campus. The defaults let the app leave them out.
  campus_id uuid not null default public.auth_campus_id() references public.campuses (id),
  seller_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  shop_id uuid references public.shops (id) on delete set null,
  kind public.listing_kind not null,
  category_id uuid not null references public.categories (id),
  title text not null check (char_length(title) between 3 and 80),
  description text not null default '' check (char_length(description) <= 2000),
  -- 0 means free. The cap matches MAX_PRICE_CENTS in packages/shared/src/money.ts.
  price_cents integer not null check (price_cents between 0 and 1000000),
  price_unit public.price_unit not null default 'each',
  condition public.item_condition,
  quantity integer not null default 1 check (quantity between 1 and 99),
  negotiable boolean not null default false,
  duration_minutes integer check (duration_minutes between 15 and 600),
  location_note text check (char_length(location_note) <= 80),
  status public.listing_status not null default 'draft',
  -- Kept up to date by triggers. The app can read these but never write them.
  photo_count smallint not null default 0,
  cover_thumb_path text,
  favorites_count integer not null default 0,
  search tsvector,
  published_at timestamptz,
  bumped_at timestamptz,
  sold_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint listings_item_fields check (
    kind <> 'item' or (condition is not null and price_unit = 'each' and duration_minutes is null)),
  constraint listings_service_fields check (
    kind <> 'service' or (condition is null and price_unit in ('session', 'hour') and quantity = 1))
);

create index listings_feed_idx on public.listings (campus_id, status, bumped_at desc, id desc);
create index listings_seller_idx on public.listings (seller_id, status);
create index listings_category_idx on public.listings (category_id);
create index listings_shop_idx on public.listings (shop_id) where shop_id is not null;
create index listings_search_idx on public.listings using gin (search);
create index listings_title_trgm_idx on public.listings using gin (title extensions.gin_trgm_ops);

-- Title counts most, then the category name, then the description.
create function public.listing_search_vector(p_title text, p_description text, p_category_id uuid)
returns tsvector
language sql
stable
set search_path = ''
as $$
  select setweight(to_tsvector('english', coalesce(p_title, '')), 'A')
      || setweight(to_tsvector('english', coalesce(
           (select c.name from public.categories as c where c.id = p_category_id), '')), 'B')
      || setweight(to_tsvector('english', coalesce(p_description, '')), 'C');
$$;

-- Runs as the caller, so is_api_request() can tell app requests from trusted code.
create function public.listings_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_api boolean := public.is_api_request();
  v_campus_id uuid;
  v_onboarded_at timestamptz;
  v_category_kind public.listing_kind;
begin
  if tg_op = 'INSERT' then
    if v_api then
      new.seller_id := auth.uid();
      new.photo_count := 0;
      new.cover_thumb_path := null;
      new.favorites_count := 0;
      new.published_at := null;
      new.bumped_at := null;
      new.sold_at := null;
      if new.status not in ('draft', 'active') then
        raise exception 'A new listing starts as a draft or goes live.' using errcode = '22023';
      end if;
    end if;

    select campus_id, onboarded_at into v_campus_id, v_onboarded_at
      from public.profiles where id = new.seller_id;
    if v_campus_id is null then
      raise exception 'Only students on a campus can list.' using errcode = '42501';
    end if;
    if v_api and v_onboarded_at is null then
      raise exception 'Finish setting up your profile first.' using errcode = '42501';
    end if;
    new.campus_id := v_campus_id;
  else
    if new.seller_id <> old.seller_id or new.campus_id <> old.campus_id or new.kind <> old.kind then
      raise exception 'A listing''s seller, campus and kind can''t change.' using errcode = '22023';
    end if;

    if v_api then
      if old.status in ('reserved', 'sold') then
        raise exception 'This listing can''t be changed while it''s reserved or after it''s sold.'
          using errcode = '42501';
      end if;
      if new.status <> old.status and not (
           (old.status = 'draft' and new.status in ('active', 'archived'))
        or (old.status = 'active' and new.status in ('archived', 'sold'))
        or (old.status = 'archived' and new.status = 'active')
      ) then
        raise exception 'A listing can''t go from % to %.', old.status, new.status using errcode = '22023';
      end if;
    end if;
  end if;

  new.title := trim(new.title);
  new.description := trim(coalesce(new.description, ''));
  new.location_note := nullif(trim(new.location_note), '');

  select kind into v_category_kind from public.categories where id = new.category_id;
  if v_category_kind is distinct from new.kind then
    raise exception 'Pick a category for this kind of listing.' using errcode = '22023';
  end if;

  if new.shop_id is not null and not exists (
    select 1 from public.shops where id = new.shop_id and owner_id = new.seller_id
  ) then
    raise exception 'You can only list under your own shop.' using errcode = '42501';
  end if;

  -- Going live.
  if new.status = 'active' and (tg_op = 'INSERT' or old.status <> 'active') then
    if v_api and new.kind = 'item' and new.photo_count = 0 then
      raise exception 'Add at least one photo before posting an item.' using errcode = '22023';
    end if;
    new.published_at := coalesce(new.published_at, now());
    -- Only the first time a listing goes live puts it at the top of the feed. Relisting
    -- an archived listing doesn't.
    new.bumped_at := coalesce(new.bumped_at, new.published_at);
  end if;

  if new.status = 'sold' and (tg_op = 'INSERT' or old.status <> 'sold') then
    new.sold_at := now();
  end if;

  if tg_op = 'INSERT'
     or (new.title, new.description, new.category_id)
        is distinct from (old.title, old.description, old.category_id) then
    new.search := public.listing_search_vector(new.title, new.description, new.category_id);
  end if;

  -- Counters kept by triggers (photos, favorites) don't count as an edit.
  if tg_op = 'UPDATE' and (
    new.shop_id, new.category_id, new.title, new.description, new.price_cents, new.price_unit,
    new.condition, new.quantity, new.negotiable, new.duration_minutes, new.location_note, new.status
  ) is distinct from (
    old.shop_id, old.category_id, old.title, old.description, old.price_cents, old.price_unit,
    old.condition, old.quantity, old.negotiable, old.duration_minutes, old.location_note, old.status
  ) then
    new.updated_at := now();
  end if;

  return new;
end;
$$;

create trigger listings_before_write
  before insert or update on public.listings
  for each row execute function public.listings_before_write();

-- ---------------------------------------------------------------------------------------
-- Listing photos
-- ---------------------------------------------------------------------------------------

create table public.listing_media (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  -- Paths in the public 'listing-media' bucket. They must be in the seller's folder.
  path text not null check (char_length(path) <= 200),
  thumb_path text not null check (char_length(thumb_path) <= 200),
  width integer check (width between 1 and 10000),
  height integer check (height between 1 and 10000),
  position smallint not null default 0 check (position between 0 and 9),
  created_at timestamptz not null default now()
);

create index listing_media_listing_idx on public.listing_media (listing_id, position);

create function public.listing_media_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seller_id uuid;
begin
  -- Lock the listing so two uploads at once can't both take the tenth slot.
  select seller_id into v_seller_id from public.listings where id = new.listing_id for update;

  if not (starts_with(new.path, v_seller_id::text || '/')
          and starts_with(new.thumb_path, v_seller_id::text || '/')) then
    raise exception 'Photos must be in the seller''s own folder.' using errcode = '42501';
  end if;
  if (select count(*) from public.listing_media where listing_id = new.listing_id) >= 10 then
    raise exception 'A listing can have up to 10 photos.' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger listing_media_before_insert
  before insert on public.listing_media
  for each row execute function public.listing_media_before_insert();

-- Copies the photo count and the first photo's thumbnail onto the listing, so feeds don't
-- need a join.
create function public.sync_listing_photos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_listing_id uuid := case when tg_op = 'DELETE' then old.listing_id else new.listing_id end;
begin
  update public.listings as l
     set photo_count = s.photo_count,
         cover_thumb_path = s.cover_thumb_path
    from (
      select count(*)::smallint as photo_count,
             (array_agg(m.thumb_path order by m.position, m.created_at))[1] as cover_thumb_path
        from public.listing_media as m
       where m.listing_id = v_listing_id
    ) as s
   where l.id = v_listing_id;
  return null;
end;
$$;

create trigger listing_media_sync
  after insert or update of position or delete on public.listing_media
  for each row execute function public.sync_listing_photos();

-- ---------------------------------------------------------------------------------------
-- Favorites
-- ---------------------------------------------------------------------------------------

create table public.favorites (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create index favorites_listing_idx on public.favorites (listing_id);

create function public.sync_favorites_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.listings set favorites_count = favorites_count + 1 where id = new.listing_id;
  else
    update public.listings set favorites_count = greatest(favorites_count - 1, 0) where id = old.listing_id;
  end if;
  return null;
end;
$$;

create trigger favorites_sync_count
  after insert or delete on public.favorites
  for each row execute function public.sync_favorites_count();

-- ---------------------------------------------------------------------------------------
-- Search
-- ---------------------------------------------------------------------------------------

-- Live listings on the caller's campus. Matches whole words (with stemming) in the title,
-- category and description, and also titles that are close to the query, so a typo like
-- "texbook" still finds "textbook". Pages are offset-based; the app drops repeats.
--
-- The typo threshold is 0.52 rather than pg_trgm's default 0.6: real typos ("texbook",
-- "calclus") score about 0.55, unrelated short words ("cat" vs "Calculus") 0.5.
create function public.search_listings(
  p_query text default null,
  p_kind public.listing_kind default null,
  p_category_id uuid default null,
  p_min_price_cents integer default null,
  p_max_price_cents integer default null,
  p_conditions public.item_condition[] default null,
  p_sort text default 'newest',
  p_limit integer default 20,
  p_offset integer default 0
)
returns setof public.listings
language plpgsql
stable
set search_path = ''
set pg_trgm.word_similarity_threshold = 0.52
as $$
declare
  v_query text := nullif(trim(p_query), '');
  v_tsquery tsquery;
begin
  if p_sort not in ('newest', 'price_asc', 'price_desc', 'relevance') then
    raise exception 'Unknown sort order.' using errcode = '22023';
  end if;
  if char_length(v_query) > 100 then
    raise exception 'Search for something shorter.' using errcode = '22023';
  end if;
  if v_query is not null then
    v_tsquery := websearch_to_tsquery('english', v_query);
  end if;

  return query
    select l.*
      from public.listings as l
     where l.campus_id = public.auth_campus_id()
       and l.status = 'active'
       and (p_kind is null or l.kind = p_kind)
       and (p_category_id is null or l.category_id = p_category_id)
       and (p_min_price_cents is null or l.price_cents >= p_min_price_cents)
       and (p_max_price_cents is null or l.price_cents <= p_max_price_cents)
       and (p_conditions is null or l.condition = any (p_conditions))
       and (v_query is null
            or l.search @@ v_tsquery
            or v_query operator(extensions.<%) l.title)
     order by
       case when p_sort = 'relevance' and v_query is not null
         then ts_rank(l.search, v_tsquery) + extensions.word_similarity(v_query, l.title)
       end desc nulls last,
       case when p_sort = 'price_asc' then l.price_cents end asc,
       case when p_sort = 'price_desc' then l.price_cents end desc,
       l.bumped_at desc,
       l.id desc
     limit least(greatest(coalesce(p_limit, 20), 1), 50)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Row level security and privileges
-- ---------------------------------------------------------------------------------------

alter table public.categories enable row level security;
alter table public.shops enable row level security;
alter table public.listings enable row level security;
alter table public.listing_media enable row level security;
alter table public.favorites enable row level security;

revoke all on table
  public.categories,
  public.shops,
  public.listings,
  public.listing_media,
  public.favorites
from anon, authenticated;

grant select on public.categories to authenticated;
create policy "Students read active categories"
  on public.categories for select
  to authenticated
  using (is_active or public.is_staff());

-- Shops. The owner and campus are set by shops_before_write.
grant select, delete on public.shops to authenticated;
grant insert (name, slug, about, logo_path, banner_path) on public.shops to authenticated;
grant update (name, slug, about, logo_path, banner_path, is_active) on public.shops to authenticated;

create policy "Students see shops on their campus"
  on public.shops for select
  to authenticated
  using (owner_id = auth.uid() or (is_active and campus_id = public.auth_campus_id()) or public.is_staff());

create policy "Students open their own shop"
  on public.shops for insert
  to authenticated
  with check (owner_id = auth.uid() and public.is_active_user());

create policy "Owners update their shop"
  on public.shops for update
  to authenticated
  using (owner_id = auth.uid() and public.is_active_user())
  with check (owner_id = auth.uid());

create policy "Owners close their shop"
  on public.shops for delete
  to authenticated
  using (owner_id = auth.uid());

-- Listings. The seller and campus are set by listings_before_write.
grant select, delete on public.listings to authenticated;
grant insert (
  shop_id, kind, category_id, title, description, price_cents, price_unit, condition,
  quantity, negotiable, duration_minutes, location_note, status
) on public.listings to authenticated;
grant update (
  shop_id, category_id, title, description, price_cents, price_unit, condition,
  quantity, negotiable, duration_minutes, location_note, status
) on public.listings to authenticated;

create policy "Students see listings on their campus"
  on public.listings for select
  to authenticated
  using (
    seller_id = auth.uid()
    or public.is_staff()
    or (campus_id = public.auth_campus_id() and status in ('active', 'reserved', 'sold'))
  );

create policy "Students create their own listings"
  on public.listings for insert
  to authenticated
  with check (seller_id = auth.uid() and campus_id = public.auth_campus_id() and public.is_active_user());

create policy "Sellers update their own listings"
  on public.listings for update
  to authenticated
  using (seller_id = auth.uid() and public.is_active_user())
  with check (seller_id = auth.uid());

create policy "Sellers delete drafts and archived listings"
  on public.listings for delete
  to authenticated
  using (seller_id = auth.uid() and status in ('draft', 'archived'));

-- Photos follow their listing.
grant select, delete on public.listing_media to authenticated;
grant insert (listing_id, path, thumb_path, width, height, position) on public.listing_media to authenticated;
grant update (position) on public.listing_media to authenticated;

create policy "Students see photos of listings they can see"
  on public.listing_media for select
  to authenticated
  using (exists (select 1 from public.listings as l where l.id = listing_media.listing_id));

create policy "Sellers add photos to their listings"
  on public.listing_media for insert
  to authenticated
  with check (
    public.is_active_user()
    and exists (
      select 1 from public.listings as l
       where l.id = listing_media.listing_id
         and l.seller_id = auth.uid()
         and l.status in ('draft', 'active', 'archived')
    )
  );

create policy "Sellers reorder their photos"
  on public.listing_media for update
  to authenticated
  using (
    exists (
      select 1 from public.listings as l
       where l.id = listing_media.listing_id
         and l.seller_id = auth.uid()
         and l.status in ('draft', 'active', 'archived')
    )
  );

create policy "Sellers remove their photos"
  on public.listing_media for delete
  to authenticated
  using (
    exists (
      select 1 from public.listings as l
       where l.id = listing_media.listing_id
         and l.seller_id = auth.uid()
         and l.status in ('draft', 'active', 'archived')
    )
  );

-- Favorites are private to the student who saved them.
grant select, delete on public.favorites to authenticated;
grant insert (listing_id) on public.favorites to authenticated;

create policy "Students see their own favorites"
  on public.favorites for select
  to authenticated
  using (user_id = auth.uid());

create policy "Students save listings they can see"
  on public.favorites for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.listings as l
       where l.id = favorites.listing_id and l.status <> 'draft'
    )
  );

create policy "Students unsave listings"
  on public.favorites for delete
  to authenticated
  using (user_id = auth.uid());

-- Function privileges (see the note in the first migration).
revoke execute on function
  public.is_api_request(),
  public.shops_before_write(),
  public.listing_search_vector(text, text, uuid),
  public.listings_before_write(),
  public.listing_media_before_insert(),
  public.sync_listing_photos(),
  public.sync_favorites_count(),
  public.search_listings(text, public.listing_kind, uuid, integer, integer, public.item_condition[], text, integer, integer)
from public, anon, authenticated;

-- Called from the security invoker triggers above, so the app's role needs them.
grant execute on function
  public.is_api_request(),
  public.listing_search_vector(text, text, uuid)
to authenticated;

grant execute on function
  public.search_listings(text, public.listing_kind, uuid, integer, integer, public.item_condition[], text, integer, integer)
to authenticated;

-- ---------------------------------------------------------------------------------------
-- Storage: public image buckets. Files live under '<user id>/...', and only that user can
-- add or remove them. Paths use random UUIDs, so they can't be guessed.
-- ---------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('listing-media', 'listing-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('shop-media', 'shop-media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "Students upload images to their own folder"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id in ('listing-media', 'shop-media', 'avatars')
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_active_user()
  );

create policy "Students see their own uploads"
  on storage.objects for select
  to authenticated
  using (
    bucket_id in ('listing-media', 'shop-media', 'avatars')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Students delete their own uploads"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id in ('listing-media', 'shop-media', 'avatars')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
