-- Campuses, the sign-up gate, profiles and their RLS.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (inserted as the test runner, which bypasses RLS) ------------------------------
insert into public.campuses (id, name, slug, email_domains, is_active) values
  ('a0000000-0000-4000-8000-00000000000a', 'Test College A', 'test-a', '{test-a.edu}', true),
  ('a0000000-0000-4000-8000-00000000000b', 'Test College B', 'test-b', '{test-b.edu}', true),
  ('a0000000-0000-4000-8000-00000000000c', 'Test B Law School', 'test-b-law', '{law.test-b.edu}', true),
  ('a0000000-0000-4000-8000-00000000000d', 'Closed College', 'closed', '{closed.edu}', false);

insert into public.fee_schedules (campus_id, buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps) values
  ('a0000000-0000-4000-8000-00000000000a', 500, 99, 800),
  ('a0000000-0000-4000-8000-00000000000b', 600, 50, 800);

insert into public.signup_allowlist (email, role, campus_id) values
  ('ops@cirqlu.test', 'admin', null),
  ('reviewer@apple.test', 'user', 'a0000000-0000-4000-8000-00000000000a');

-- Domain matching ---------------------------------------------------------------------------
select is(public.email_domain('Jo@Test-A.EDU'), 'test-a.edu', 'email_domain lowercases the domain');
select is(public.email_domain('  jo@test-a.edu  '), 'test-a.edu', 'email_domain trims whitespace');
select is(public.email_domain('not-an-email'), null, 'email_domain rejects non-emails');
select is(public.email_domain('a@b@test-a.edu'), null, 'email_domain rejects two @ signs');

select is(public.campus_id_for_email('a@test-a.edu'), 'a0000000-0000-4000-8000-00000000000a'::uuid,
  'exact domain matches');
select is(public.campus_id_for_email('a@mail.test-a.edu'), 'a0000000-0000-4000-8000-00000000000a'::uuid,
  'subdomain matches its parent campus');
select is(public.campus_id_for_email('a@eviltest-a.edu'), null,
  'look-alike domain does not match');
select is(public.campus_id_for_email('a@test-a.edu.attacker.com'), null,
  'campus domain as a prefix does not match');
select is(public.campus_id_for_email('a@law.test-b.edu'), 'a0000000-0000-4000-8000-00000000000c'::uuid,
  'most specific campus domain wins');
select is(public.campus_id_for_email('a@closed.edu'), null, 'inactive campus does not match');

select throws_ok(
  $$ insert into public.campuses (name, slug, email_domains) values ('Bad', 'bad', '{Upper.EDU}') $$,
  '23514', null, 'campus domains must be lowercase');

-- Before User Created hook ----------------------------------------------------------------
select is(public.hook_before_user_created('{"user": {"email": "new@test-a.edu"}}'), '{}'::jsonb,
  'hook allows a campus email');
select is(public.hook_before_user_created('{"user": {"email": "New@Mail.Test-A.edu"}}'), '{}'::jsonb,
  'hook allows a campus subdomain email in any case');
select is(public.hook_before_user_created('{"user": {"email": "someone@gmail.com"}}') #>> '{error,http_code}', '403',
  'hook rejects a non-campus email');
select is(public.hook_before_user_created('{"user": {"email": "someone@closed.edu"}}') #>> '{error,http_code}', '403',
  'hook rejects an inactive campus');
select is(public.hook_before_user_created('{"user": {"phone": "15555550123"}}') #>> '{error,http_code}', '403',
  'hook rejects a sign-up without an email');
select is(public.hook_before_user_created('{"user": {"email": "ops@cirqlu.test"}}'), '{}'::jsonb,
  'hook allows an allowlisted address');

-- check_email_domain ---------------------------------------------------------------------
select is(public.check_email_domain('kim@test-a.edu') #>> '{campus,slug}', 'test-a',
  'check_email_domain names the campus');
select is(public.check_email_domain('kim@nowhere.edu') -> 'supported', 'false'::jsonb,
  'check_email_domain reports unsupported schools');
select is(public.check_email_domain('kim@nowhere.edu') ->> 'domain', 'nowhere.edu',
  'check_email_domain returns the unsupported domain');
select is(public.check_email_domain('kim') -> 'valid', 'false'::jsonb,
  'check_email_domain flags invalid addresses');
select is(public.check_email_domain('reviewer@apple.test') #>> '{campus,slug}', 'test-a',
  'check_email_domain places allowlisted review accounts on their campus');

-- Profiles are created by the auth.users trigger ----------------------------------------------
insert into auth.users (id, email) values
  ('b0000000-0000-4000-8000-0000000000a1', 'a1@test-a.edu'),
  ('b0000000-0000-4000-8000-0000000000a2', 'a2@mail.test-a.edu'),
  ('b0000000-0000-4000-8000-0000000000b1', 'b1@test-b.edu'),
  ('b0000000-0000-4000-8000-0000000000c1', 'ops@cirqlu.test');

select is((select campus_id from public.profiles where id = 'b0000000-0000-4000-8000-0000000000a1'),
  'a0000000-0000-4000-8000-00000000000a'::uuid, 'new user lands on their campus');
select is((select campus_id from public.profiles where id = 'b0000000-0000-4000-8000-0000000000a2'),
  'a0000000-0000-4000-8000-00000000000a'::uuid, 'subdomain user lands on the parent campus');
select is((select display_name from public.profiles where id = 'b0000000-0000-4000-8000-0000000000a1'),
  'a1', 'display name defaults to the email local part');
select is((select role::text from public.profiles where id = 'b0000000-0000-4000-8000-0000000000c1'),
  'admin', 'allowlisted staff get their role');
select is((select campus_id from public.profiles where id = 'b0000000-0000-4000-8000-0000000000c1'),
  null, 'campus-less staff have no campus');

select throws_ok(
  $$ insert into auth.users (id, email) values ('b0000000-0000-4000-8000-0000000000ff', 'x@gmail.com') $$,
  '23514', null, 'creating a user without a campus fails');

-- Custom Access Token hook ---------------------------------------------------------------------
select is(
  public.custom_access_token_hook(jsonb_build_object(
    'user_id', 'b0000000-0000-4000-8000-0000000000a1',
    'claims', jsonb_build_object('sub', 'b0000000-0000-4000-8000-0000000000a1', 'role', 'authenticated'),
    'authentication_method', 'otp')) #>> '{claims,campus_id}',
  'a0000000-0000-4000-8000-00000000000a', 'token gets the campus_id claim');
select is(
  public.custom_access_token_hook(jsonb_build_object(
    'user_id', 'b0000000-0000-4000-8000-0000000000a1',
    'claims', jsonb_build_object('sub', 'b0000000-0000-4000-8000-0000000000a1', 'role', 'authenticated'),
    'authentication_method', 'otp')) #>> '{claims,role}',
  'authenticated', 'token keeps its standard claims');
select is(
  public.custom_access_token_hook(jsonb_build_object(
    'user_id', 'b0000000-0000-4000-8000-0000000000c1',
    'claims', jsonb_build_object('sub', 'b0000000-0000-4000-8000-0000000000c1'),
    'authentication_method', 'otp')) #>> '{claims,app_role}',
  'admin', 'token gets the app_role claim');

update public.profiles set status = 'banned' where id = 'b0000000-0000-4000-8000-0000000000b1';
select is(
  public.custom_access_token_hook(jsonb_build_object(
    'user_id', 'b0000000-0000-4000-8000-0000000000b1',
    'claims', '{}'::jsonb,
    'authentication_method', 'token_refresh')) #>> '{error,http_code}',
  '403', 'banned users get no token');
update public.profiles set status = 'active' where id = 'b0000000-0000-4000-8000-0000000000b1';

-- Function privileges ------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.hook_before_user_created(jsonb)', 'execute'),
  'anon cannot call the sign-up hook');
select ok(not has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'authenticated cannot call the token hook');
select ok(has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'execute'),
  'Supabase Auth can call the token hook');
select ok(not has_function_privilege('anon', 'public.campus_id_for_email(text)', 'execute'),
  'anon cannot call campus_id_for_email directly');
select ok(has_function_privilege('anon', 'public.check_email_domain(text)', 'execute'),
  'anon can check an email domain');
select ok(not has_function_privilege('anon', 'public.complete_onboarding(text, text, smallint)', 'execute'),
  'anon cannot complete onboarding');

-- RLS as a1 (Test College A) ---------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', 'b0000000-0000-4000-8000-0000000000a1', 'role', 'authenticated',
  'campus_id', 'a0000000-0000-4000-8000-00000000000a', 'app_role', 'user')::text, true);

select ok(exists (select 1 from public.profiles where id = 'b0000000-0000-4000-8000-0000000000a1'),
  'a student sees their own profile');
select ok(exists (select 1 from public.profiles where id = 'b0000000-0000-4000-8000-0000000000a2'),
  'a student sees classmates on their campus');
select ok(not exists (select 1 from public.profiles where id = 'b0000000-0000-4000-8000-0000000000b1'),
  'a student cannot see students at another campus');
select is((select count(*)::int from public.fee_schedules), 1, 'a student sees only their campus fees');
select ok(not exists (select 1 from public.campuses where slug = 'closed'),
  'inactive campuses are hidden');

select lives_ok(
  $$ update public.profiles set display_name = 'Avery A.', bio = 'Hi!' where id = 'b0000000-0000-4000-8000-0000000000a1' $$,
  'a student can edit their own profile');
select throws_ok(
  $$ update public.profiles set role = 'admin' where id = 'b0000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'a student cannot change their role');
select throws_ok(
  $$ update public.profiles set campus_id = 'a0000000-0000-4000-8000-00000000000b' where id = 'b0000000-0000-4000-8000-0000000000a1' $$,
  '42501', null, 'a student cannot change their campus');
update public.profiles set display_name = 'hacked' where id = 'b0000000-0000-4000-8000-0000000000a2';
select throws_ok(
  $$ update public.profiles set avatar_path = 'b0000000-0000-4000-8000-0000000000a2/me.jpg' where id = 'b0000000-0000-4000-8000-0000000000a1' $$,
  '23514', null, 'avatar must live in the user''s own folder');
select throws_ok($$ select * from public.waitlist $$, '42501', null, 'students cannot read the waitlist');
select throws_ok($$ select * from public.signup_allowlist $$, '42501', null, 'students cannot read the allowlist');

select is((public.complete_onboarding('Avery Adams', 'Avery_A', 2027::smallint)).username, 'avery_a',
  'onboarding saves a lowercase username');
select ok((select onboarded_at is not null from public.profiles where id = 'b0000000-0000-4000-8000-0000000000a1'),
  'onboarding marks the profile as onboarded');
select throws_ok($$ select public.complete_onboarding('Avery', 'no spaces!', null) $$,
  '22023', null, 'onboarding rejects an invalid username');
select throws_ok($$ select public.complete_onboarding('', 'avery_a', null) $$,
  '22023', null, 'onboarding requires a name');

reset role;
select set_config('request.jwt.claims', '', true);
select is((select display_name from public.profiles where id = 'b0000000-0000-4000-8000-0000000000a2'),
  'a2', 'a student cannot edit someone else''s profile');
select throws_ok(
  $$ select public.complete_onboarding('Other', 'avery_a', null) $$,
  '42501', null, 'onboarding requires a signed-in user');

-- Username collisions, as a2 -------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', 'b0000000-0000-4000-8000-0000000000a2', 'role', 'authenticated',
  'campus_id', 'a0000000-0000-4000-8000-00000000000a', 'app_role', 'user')::text, true);
select throws_ok($$ select public.complete_onboarding('Other', 'AVERY_A', null) $$,
  '23505', null, 'usernames are unique regardless of case');
reset role;

-- Suspended accounts can't edit -----------------------------------------------------------
update public.profiles set status = 'suspended' where id = 'b0000000-0000-4000-8000-0000000000a2';
set local role authenticated;
select set_config('request.jwt.claims', jsonb_build_object(
  'sub', 'b0000000-0000-4000-8000-0000000000a2', 'role', 'authenticated',
  'campus_id', 'a0000000-0000-4000-8000-00000000000a', 'app_role', 'user')::text, true);
update public.profiles set bio = 'still here' where id = 'b0000000-0000-4000-8000-0000000000a2';
reset role;
select is((select bio from public.profiles where id = 'b0000000-0000-4000-8000-0000000000a2'), null,
  'a suspended student cannot edit their profile');

-- Waitlist, as an anonymous visitor -----------------------------------------------------------
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select lives_ok($$ select public.join_waitlist('Pat@Nowhere.edu', 'Nowhere College') $$,
  'a visitor can join the waitlist');
select lives_ok($$ select public.join_waitlist('pat@nowhere.edu', null) $$,
  'joining twice is harmless');
select throws_ok($$ select public.join_waitlist('pat', null) $$, '22023', null,
  'the waitlist rejects invalid emails');
select ok(exists (select 1 from public.campuses where slug = 'test-a'), 'visitors can list campuses');
select throws_ok($$ select * from public.profiles $$, '42501', null, 'visitors cannot read profiles');
reset role;

select is((select count(*)::int from public.waitlist where email = 'pat@nowhere.edu'), 1,
  'the waitlist stores one lowercase entry per email');

select * from finish();
rollback;
