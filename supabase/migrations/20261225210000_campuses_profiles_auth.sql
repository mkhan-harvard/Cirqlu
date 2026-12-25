-- Cirqlu: campuses, profiles and the sign-up gate.
--
-- Every student belongs to exactly one campus, derived from their school email domain.
-- Marketplace tables added later carry campus_id, and RLS shows a row only to people on
-- the same campus. The caller's campus comes from the `campus_id` claim that
-- custom_access_token_hook adds to every access token.
--
-- Privileges are granted explicitly: each table starts with everything revoked from the
-- API roles, then gets exactly the grants it needs. RLS is enabled on every table.

-- ---------------------------------------------------------------------------------------
-- Types and shared helpers
-- ---------------------------------------------------------------------------------------

create type public.app_role as enum ('user', 'moderator', 'admin');
create type public.account_status as enum ('active', 'suspended', 'banned');

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Lowercase domain part of an email address, or null if the text isn't an email address.
create function public.email_domain(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when trim(p_email) ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
      then lower(split_part(trim(p_email), '@', 2))
    else null
  end;
$$;

-- True when every domain in the array is lowercase, trimmed and looks like a domain.
create function public.valid_domains(p_domains text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(bool_and(d ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'), false)
  from unnest(p_domains) as d;
$$;

-- ---------------------------------------------------------------------------------------
-- Campuses
-- ---------------------------------------------------------------------------------------

create table public.campuses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,40}$'),
  -- Email domains whose addresses belong to this campus. Subdomains match too:
  -- 'harvard.edu' covers 'college.harvard.edu' but not 'evilharvard.edu'.
  email_domains text[] not null check (cardinality(email_domains) > 0 and public.valid_domains(email_domains)),
  timezone text not null default 'America/New_York',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger campuses_set_updated_at
  before update on public.campuses
  for each row execute function public.set_updated_at();

-- Active campus for an email address, or null. If several campuses match, the most
-- specific domain wins (a campus on 'law.example.edu' beats one on 'example.edu').
create function public.campus_id_for_email(p_email text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select c.id
  from public.campuses as c
  cross join lateral unnest(c.email_domains) as d (domain)
  cross join lateral (select public.email_domain(p_email) as domain) as e
  where c.is_active
    and e.domain is not null
    and (e.domain = d.domain or right(e.domain, char_length(d.domain) + 1) = '.' || d.domain)
  order by char_length(d.domain) desc
  limit 1;
$$;

-- Fees, per campus. Orders copy the schedule in force when they're created, so changing
-- fees never changes an existing order.
create table public.fee_schedules (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null references public.campuses (id) on delete cascade,
  -- Buyer protection fee = item price * buyer_fee_bps / 10000 + buyer_fee_fixed_cents.
  buyer_fee_bps integer not null check (buyer_fee_bps between 0 and 3000),
  buyer_fee_fixed_cents integer not null check (buyer_fee_fixed_cents between 0 and 1000),
  -- Share of the item price a seller pays when a promoted listing sells.
  promo_fee_bps integer not null check (promo_fee_bps between 0 and 3000),
  -- How long a buyer can open a dispute after the handoff.
  protection_hours integer not null default 48 check (protection_hours between 1 and 720),
  effective_from timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (campus_id, effective_from)
);

-- Public, well-lit places on campus suggested for meetups.
create table public.meetup_spots (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null references public.campuses (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  description text check (char_length(description) <= 280),
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index meetup_spots_campus_id_idx on public.meetup_spots (campus_id);

-- ---------------------------------------------------------------------------------------
-- Sign-up allowlist and waitlist
-- ---------------------------------------------------------------------------------------

-- Accounts that may sign up without a campus email: staff, admins and app-store review
-- accounts. A review account has role 'user' and must be placed on a campus.
create table public.signup_allowlist (
  email text primary key check (email = lower(email) and public.email_domain(email) is not null),
  role public.app_role not null default 'user',
  campus_id uuid references public.campuses (id) on delete cascade,
  note text,
  created_at timestamptz not null default now(),
  constraint signup_allowlist_user_needs_campus check (role <> 'user' or campus_id is not null)
);

-- Students from schools Cirqlu doesn't serve yet.
create table public.waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email) and public.email_domain(email) is not null),
  domain text not null,
  school_name text check (char_length(school_name) <= 120),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  -- Null only for staff accounts that don't belong to a campus.
  campus_id uuid references public.campuses (id),
  display_name text not null check (char_length(trim(display_name)) between 1 and 50),
  username text unique check (username ~ '^[a-z0-9_.]{3,20}$'),
  -- Path inside the public 'avatars' bucket. Must sit in the user's own folder.
  avatar_path text check (avatar_path is null or starts_with(avatar_path, id::text || '/')),
  bio text check (char_length(bio) <= 280),
  grad_year smallint check (grad_year between 1950 and 2100),
  role public.app_role not null default 'user',
  status public.account_status not null default 'active',
  onboarded_at timestamptz,
  rating_avg numeric(3, 2) not null default 0,
  rating_count integer not null default 0 check (rating_count >= 0),
  sales_count integer not null default 0 check (sales_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_student_needs_campus check (campus_id is not null or role <> 'user')
);

create index profiles_campus_id_idx on public.profiles (campus_id);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Creates the profile when Supabase Auth creates a user. The campus comes from the
-- allowlist entry if there is one, otherwise from the email domain. Raising here aborts
-- the sign-up, which backs up hook_before_user_created.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_campus_id uuid;
  v_role public.app_role := 'user';
  v_allowed public.signup_allowlist%rowtype;
begin
  select * into v_allowed from public.signup_allowlist where email = lower(new.email);
  if found then
    v_campus_id := v_allowed.campus_id;
    v_role := v_allowed.role;
  else
    v_campus_id := public.campus_id_for_email(new.email);
  end if;

  if v_campus_id is null and v_role = 'user' then
    raise exception 'No active campus for email domain %', coalesce(public.email_domain(new.email), '(none)')
      using errcode = 'check_violation';
  end if;

  insert into public.profiles (id, campus_id, display_name, role)
  values (new.id, v_campus_id, left(split_part(new.email, '@', 1), 50), v_role);

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------------------
-- Auth hooks (wired up in supabase/config.jsonc and in the dashboard for hosted projects)
-- ---------------------------------------------------------------------------------------

-- Before User Created hook: only campus emails and allowlisted addresses may sign up.
create function public.hook_before_user_created(event jsonb)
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

  if exists (select 1 from public.signup_allowlist where email = v_email)
     or public.campus_id_for_email(v_email) is not null then
    return '{}'::jsonb;
  end if;

  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'Cirqlu isn''t available at your school yet. Join the waitlist in the app.'));
end;
$$;

-- Custom Access Token hook: adds campus_id, app_role and account_status claims, and
-- refuses to issue tokens to banned accounts (which also stops their refresh tokens).
create function public.custom_access_token_hook(event jsonb)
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
  select p.campus_id, p.role, p.status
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

  v_claims := v_claims || jsonb_build_object(
    'campus_id', v_profile.campus_id,
    'app_role', v_profile.role,
    'account_status', v_profile.status);

  return jsonb_build_object('claims', v_claims);
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Helpers for RLS policies
-- ---------------------------------------------------------------------------------------

-- The caller's campus from the access token; null for anonymous callers and campus-less staff.
create function public.auth_campus_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(auth.jwt() ->> 'campus_id', '')::uuid;
$$;

-- The caller's role from the access token. Changes apply when the token is next refreshed.
create function public.auth_app_role()
returns public.app_role
language sql
stable
set search_path = ''
as $$
  select coalesce(nullif(auth.jwt() ->> 'app_role', '')::public.app_role, 'user'::public.app_role);
$$;

create function public.is_staff()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.auth_app_role() in ('moderator', 'admin');
$$;

-- Reads the live account status (not the token's copy), so write policies take effect
-- as soon as a moderator suspends someone.
create function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and status = 'active'
  );
$$;

-- ---------------------------------------------------------------------------------------
-- RPCs called by the app
-- ---------------------------------------------------------------------------------------

-- Lets the sign-in screen tell a student whether their school is on Cirqlu before it
-- sends a code. Never reveals anything beyond the campus name.
create function public.check_email_domain(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_domain text := public.email_domain(v_email);
  v_campus record;
begin
  if v_domain is null then
    return jsonb_build_object('valid', false, 'supported', false);
  end if;

  select c.id, c.name, c.slug
    into v_campus
    from public.campuses as c
   where c.is_active
     and c.id = coalesce(
       (select a.campus_id from public.signup_allowlist as a where a.email = v_email),
       public.campus_id_for_email(v_email));

  if found then
    return jsonb_build_object(
      'valid', true,
      'supported', true,
      'campus', jsonb_build_object('id', v_campus.id, 'name', v_campus.name, 'slug', v_campus.slug));
  end if;

  if exists (select 1 from public.signup_allowlist as a where a.email = v_email) then
    return jsonb_build_object('valid', true, 'supported', true, 'campus', null);
  end if;

  return jsonb_build_object('valid', true, 'supported', false, 'domain', v_domain);
end;
$$;

create function public.join_waitlist(p_email text, p_school_name text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_domain text := public.email_domain(v_email);
begin
  if v_domain is null then
    raise exception 'Enter a valid email address.' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_school_name, ''))) > 120 then
    raise exception 'School name is too long.' using errcode = '22023';
  end if;

  insert into public.waitlist (email, domain, school_name)
  values (v_email, v_domain, nullif(trim(p_school_name), ''))
  on conflict (email) do nothing;
end;
$$;

-- Saves the onboarding answers and marks the profile as onboarded.
create function public.complete_onboarding(
  p_display_name text,
  p_username text,
  p_grad_year smallint default null
)
returns public.profiles
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
begin
  if auth.uid() is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_display_name, ''))) not between 1 and 50 then
    raise exception 'Enter a name between 1 and 50 characters.' using errcode = '22023';
  end if;
  if lower(trim(coalesce(p_username, ''))) !~ '^[a-z0-9_.]{3,20}$' then
    raise exception 'Usernames are 3-20 characters: letters, numbers, dots and underscores.'
      using errcode = '22023';
  end if;
  if exists (
    select 1 from public.profiles
     where username = lower(trim(p_username)) and id <> auth.uid()
  ) then
    raise exception 'That username is taken.' using errcode = '23505';
  end if;

  update public.profiles
     set display_name = trim(p_display_name),
         username = lower(trim(p_username)),
         grad_year = p_grad_year,
         onboarded_at = coalesce(onboarded_at, now())
   where id = auth.uid()
  returning * into v_profile;

  return v_profile;
end;
$$;

-- ---------------------------------------------------------------------------------------
-- Row level security and privileges
-- ---------------------------------------------------------------------------------------

alter table public.campuses enable row level security;
alter table public.fee_schedules enable row level security;
alter table public.meetup_spots enable row level security;
alter table public.signup_allowlist enable row level security;
alter table public.waitlist enable row level security;
alter table public.profiles enable row level security;

revoke all on table
  public.campuses,
  public.fee_schedules,
  public.meetup_spots,
  public.signup_allowlist,
  public.waitlist,
  public.profiles
from anon, authenticated;

-- Campus names are public: the sign-in screen and website can list supported schools.
grant select on public.campuses to anon, authenticated;
create policy "Anyone can read active campuses"
  on public.campuses for select
  to anon, authenticated
  using (is_active or public.is_staff());

grant select on public.fee_schedules to authenticated;
create policy "Students read their campus's fees"
  on public.fee_schedules for select
  to authenticated
  using (campus_id = public.auth_campus_id() or public.is_staff());

grant select on public.meetup_spots to authenticated;
create policy "Students read their campus's meetup spots"
  on public.meetup_spots for select
  to authenticated
  using ((is_active and campus_id = public.auth_campus_id()) or public.is_staff());

-- signup_allowlist and waitlist: no API access. Only security definer functions and the
-- service role touch them.

grant select on public.profiles to authenticated;
grant update (display_name, username, avatar_path, bio, grad_year) on public.profiles to authenticated;

create policy "Students see profiles on their campus"
  on public.profiles for select
  to authenticated
  using (id = auth.uid() or campus_id = public.auth_campus_id() or public.is_staff());

create policy "Users update their own profile"
  on public.profiles for update
  to authenticated
  using (id = auth.uid() and public.is_active_user())
  with check (id = auth.uid());

-- Function privileges. Postgres lets PUBLIC execute new functions, and Supabase also
-- grants anon and authenticated by default, so lock everything down and open only what
-- the app calls.
revoke execute on function
  public.set_updated_at(),
  public.email_domain(text),
  public.valid_domains(text[]),
  public.campus_id_for_email(text),
  public.handle_new_user(),
  public.hook_before_user_created(jsonb),
  public.custom_access_token_hook(jsonb),
  public.auth_campus_id(),
  public.auth_app_role(),
  public.is_staff(),
  public.is_active_user(),
  public.check_email_domain(text),
  public.join_waitlist(text, text),
  public.complete_onboarding(text, text, smallint)
from public, anon, authenticated;

grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

-- Used inside RLS policies, so the API roles need to be able to call them.
grant execute on function
  public.email_domain(text),
  public.valid_domains(text[]),
  public.auth_campus_id(),
  public.auth_app_role(),
  public.is_staff(),
  public.is_active_user()
to anon, authenticated;

grant execute on function public.check_email_domain(text) to anon, authenticated;
grant execute on function public.join_waitlist(text, text) to anon, authenticated;
grant execute on function public.complete_onboarding(text, text, smallint) to authenticated;
