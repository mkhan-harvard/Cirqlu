-- Cirqlu: launch readiness, part 1. Only App Review accounts may sign in with a password.
--
-- Students sign in with a 6-digit code emailed to their school address. Receiving that code
-- is what proves they study there. Supabase Auth also accepts passwords on the same email
-- provider, and there's no setting that turns them off on their own: anyone could sign up
-- with someone else's school address and a password and, without email confirmations, get a
-- session for it straight away. With confirmations on, they could still leave a password on
-- the account for later. (Accounts made by the code flow get a random password too, so the
-- database can't simply refuse rows that have one.)
--
-- So the access token hook now refuses a token to any session that began with a password,
-- unless the address is on the sign-up allowlist with password_sign_in set. Those are the
-- App Store and Google Play review accounts: reviewers can't receive our emails, and the
-- stores require a way for them to sign in. check_email_domain tells the app which addresses
-- sign in with a password, so it can ask for one instead of sending a code.
--
-- Review accounts belong on a campus that is closed to sign-ups (packages/ops sets it up), so
-- students can now read their own campus even when it isn't active.

alter table public.signup_allowlist
  add column password_sign_in boolean not null default false;

comment on column public.signup_allowlist.password_sign_in is
  'Signs in with a password instead of an emailed code. Only for app-store review accounts, '
  'which belong on a demo campus.';

-- Whether this account may hold a session that began with a password.
create function private.password_sign_in_allowed(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from auth.users as u
      join public.signup_allowlist as a on a.email = lower(trim(u.email))
     where u.id = p_user_id and a.password_sign_in
  );
$$;

-- As before, and sessions that began with a password get no token unless the account may use
-- one. The method is in the event for new sign-ins and in the token's amr claim for refreshes.
create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_claims jsonb := event -> 'claims';
  v_user_id uuid := (event ->> 'user_id')::uuid;
  v_amr jsonb := case when jsonb_typeof(event -> 'claims' -> 'amr') = 'array'
                      then event -> 'claims' -> 'amr' else '[]'::jsonb end;
  v_profile record;
begin
  if (event ->> 'authentication_method' = 'password'
      or exists (select 1 from jsonb_array_elements(v_amr) as m where m ->> 'method' = 'password'))
     and not private.password_sign_in_allowed(v_user_id) then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Sign in with the code we email to your school address.'));
  end if;

  select p.campus_id, p.role, p.status, p.deleted_at
    into v_profile
    from public.profiles as p
   where p.id = v_user_id;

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

-- As before, plus "password": true for addresses that sign in with a password, so the app
-- asks for it instead of sending a code. Students' addresses never have it.
create or replace function public.check_email_domain(p_email text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_domain text := public.email_domain(v_email);
  v_allowed public.signup_allowlist;
  v_campus record;
  v_result jsonb;
begin
  if v_domain is null then
    return jsonb_build_object('valid', false, 'supported', false);
  end if;

  select * into v_allowed from public.signup_allowlist as a where a.email = v_email;

  select c.id, c.name, c.slug
    into v_campus
    from public.campuses as c
   where c.is_active
     and c.id = coalesce(v_allowed.campus_id, public.campus_id_for_email(v_email));

  if found then
    v_result := jsonb_build_object(
      'valid', true,
      'supported', true,
      'campus', jsonb_build_object('id', v_campus.id, 'name', v_campus.name, 'slug', v_campus.slug));
  elsif v_allowed.email is not null then
    v_result := jsonb_build_object('valid', true, 'supported', true, 'campus', null);
  else
    return jsonb_build_object('valid', true, 'supported', false, 'domain', v_domain);
  end if;

  if v_allowed.password_sign_in then
    v_result := v_result || jsonb_build_object('password', true);
  end if;
  return v_result;
end;
$$;

revoke execute on function private.password_sign_in_allowed(uuid) from public, anon, authenticated;

-- Students can read their own campus even when it's closed to new sign-ups: the App Review
-- campus never opens, and a campus that pauses sign-ups keeps its students' Me screen.
drop policy "Anyone can read active campuses" on public.campuses;
create policy "Anyone can read active campuses, and students their own"
  on public.campuses for select
  to anon, authenticated
  using (is_active or id = public.auth_campus_id() or public.is_staff());
