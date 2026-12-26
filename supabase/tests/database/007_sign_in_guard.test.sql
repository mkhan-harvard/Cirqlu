-- Password sign-in is only for allowlisted review accounts (migration sign_in_guard).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures ------------------------------------------------------------------------------------
insert into public.campuses (id, name, slug, email_domains, is_active) values
  ('a7000000-0000-4000-8000-00000000000a', 'Guard College', 'guard', '{guard.edu}', true),
  ('a7000000-0000-4000-8000-00000000000d', 'Guard Demo', 'guard-demo', '{guard-demo.test}', true),
  ('a7000000-0000-4000-8000-00000000000e', 'Guard Closed', 'guard-closed', '{guard-closed.test}', false);

insert into public.signup_allowlist (email, role, campus_id, password_sign_in) values
  ('appreview@guard.test', 'user', 'a7000000-0000-4000-8000-00000000000d', true),
  ('playreview@guard.test', 'user', 'a7000000-0000-4000-8000-00000000000e', true),
  ('staff@guard.test', 'admin', null, false);

insert into auth.users (id, email) values
  ('b7000000-0000-4000-8000-000000000001', 'student@guard.edu'),
  ('b7000000-0000-4000-8000-000000000002', 'AppReview@guard.test'),
  ('b7000000-0000-4000-8000-000000000003', 'staff@guard.test');

create function pg_temp.token(p_user uuid, p_method text, p_amr text default null)
returns jsonb
language sql
as $$
  select public.custom_access_token_hook(jsonb_build_object(
    'user_id', p_user,
    'claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')
              || case when p_amr is null then '{}'::jsonb
                      else jsonb_build_object('amr', jsonb_build_array(
                        jsonb_build_object('method', p_amr, 'timestamp', 1))) end,
    'authentication_method', p_method));
$$;

-- The column ----------------------------------------------------------------------------------
select col_default_is('public', 'signup_allowlist', 'password_sign_in', 'false',
  'allowlisted accounts sign in with a code unless set otherwise');

-- check_email_domain tells the app which addresses use a password ------------------------------
select is(public.check_email_domain('appreview@guard.test') -> 'password', 'true'::jsonb,
  'a review account signs in with a password');
select is(public.check_email_domain('AppReview@Guard.test') #>> '{campus,slug}', 'guard-demo',
  'and lands on its demo campus, whatever the case of the address');
select is(public.check_email_domain('playreview@guard.test') -> 'password', 'true'::jsonb,
  'a review account on an inactive campus still signs in with a password');
select is(public.check_email_domain('student@guard.edu') ? 'password', false,
  'students never get a password option');
select is(public.check_email_domain('staff@guard.test') ? 'password', false,
  'nor do staff, unless set');
select is(public.check_email_domain('kim@nowhere.edu') ? 'password', false,
  'nor unsupported schools');

-- The access token hook ---------------------------------------------------------------------
select is(pg_temp.token('b7000000-0000-4000-8000-000000000001', 'otp') #>> '{claims,campus_id}',
  'a7000000-0000-4000-8000-00000000000a', 'a student signing in with a code gets a token');
select is(pg_temp.token('b7000000-0000-4000-8000-000000000001', 'password') #>> '{error,http_code}',
  '403', 'a student signing in with a password gets none');
select is(pg_temp.token('b7000000-0000-4000-8000-000000000001', 'password') #>> '{error,message}',
  'Sign in with the code we email to your school address.', 'and is told to use the code');
select is(
  pg_temp.token('b7000000-0000-4000-8000-000000000001', 'token_refresh', 'password') #>> '{error,http_code}',
  '403', 'a session that began with a password can''t be refreshed');
select is(
  pg_temp.token('b7000000-0000-4000-8000-000000000001', 'token_refresh', 'otp') #>> '{claims,campus_id}',
  'a7000000-0000-4000-8000-00000000000a', 'a session that began with a code refreshes');
select is(pg_temp.token('b7000000-0000-4000-8000-000000000003', 'password') #>> '{error,http_code}',
  '403', 'staff without password sign-in get no password token');

select is(pg_temp.token('b7000000-0000-4000-8000-000000000002', 'password') #>> '{claims,campus_id}',
  'a7000000-0000-4000-8000-00000000000d', 'a review account signs in with its password');
select is(
  pg_temp.token('b7000000-0000-4000-8000-000000000002', 'token_refresh', 'password') #>> '{claims,campus_id}',
  'a7000000-0000-4000-8000-00000000000d', 'and its session refreshes');

update public.signup_allowlist set password_sign_in = false where email = 'appreview@guard.test';
select is(pg_temp.token('b7000000-0000-4000-8000-000000000002', 'token_refresh', 'password') #>> '{error,http_code}',
  '403', 'turning password sign-in off ends the review account''s password sessions');
update public.signup_allowlist set password_sign_in = true where email = 'appreview@guard.test';

update public.profiles set status = 'banned' where id = 'b7000000-0000-4000-8000-000000000002';
select is(pg_temp.token('b7000000-0000-4000-8000-000000000002', 'password') #>> '{error,message}',
  'This account has been banned.', 'a banned review account still gets no token');

-- Privileges --------------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'private.password_sign_in_allowed(uuid)', 'execute'),
  'students can''t call the password check');
select ok(not has_function_privilege('anon', 'private.password_sign_in_allowed(uuid)', 'execute'),
  'nor can anonymous callers');
select ok(has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'Supabase Auth can still call the token hook');
select ok(has_function_privilege('anon', 'public.check_email_domain(text)', 'execute'),
  'the sign-in screen can still check addresses');

-- Students on a campus closed to sign-ups still see it ----------------------------------
insert into auth.users (id, email) values ('b7000000-0000-4000-8000-000000000004', 'playreview@guard.test');
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', 'b7000000-0000-4000-8000-000000000004', 'role', 'authenticated',
  'campus_id', 'a7000000-0000-4000-8000-00000000000e', 'app_role', 'user')::text, true);
select is((select name from public.campuses where id = 'a7000000-0000-4000-8000-00000000000e'),
  'Guard Closed', 'a student reads their own campus when it''s closed to sign-ups');
select is((select count(*)::int from public.campuses
            where not is_active and id <> 'a7000000-0000-4000-8000-00000000000e'),
  0, 'but no other closed campus');
reset role;

set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select is((select count(*)::int from public.campuses where id = 'a7000000-0000-4000-8000-00000000000e'),
  0, 'visitors don''t see closed campuses');
reset role;

select * from finish();
rollback;
