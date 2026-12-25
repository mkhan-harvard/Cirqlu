-- Local development data. `supabase db reset` loads this after the migrations.
-- It never runs against a hosted project: production campuses are added by an admin.

-- Campuses ------------------------------------------------------------------------------
insert into public.campuses (id, name, slug, email_domains, timezone) values
  ('00000000-0000-4000-8000-000000000001', 'Harvard University', 'harvard', '{harvard.edu}', 'America/New_York'),
  ('00000000-0000-4000-8000-000000000002', 'Demo University', 'demo', '{demo.edu}', 'America/New_York');

-- 5% + $0.99 buyer protection fee, 8% promotion fee, 48 h protection window.
insert into public.fee_schedules
  (campus_id, buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours, effective_from)
values
  ('00000000-0000-4000-8000-000000000001', 500, 99, 800, 48, '2026-01-01T00:00:00Z'),
  ('00000000-0000-4000-8000-000000000002', 500, 99, 800, 48, '2026-01-01T00:00:00Z');

insert into public.meetup_spots (campus_id, name, description, sort_order) values
  ('00000000-0000-4000-8000-000000000001', 'Smith Campus Center', 'Ground-floor lobby, open late.', 1),
  ('00000000-0000-4000-8000-000000000001', 'Science Center Plaza', 'Outside the main entrance.', 2),
  ('00000000-0000-4000-8000-000000000001', 'Widener Library steps', 'Harvard Yard.', 3),
  ('00000000-0000-4000-8000-000000000002', 'Student Union lobby', 'Main entrance, staffed desk.', 1),
  ('00000000-0000-4000-8000-000000000002', 'Library front steps', 'Well lit at night.', 2);

-- Staff and App Review accounts (local addresses only) ----------------------------------
insert into public.signup_allowlist (email, role, campus_id, note) values
  ('admin@cirqlu.test', 'admin', null, 'Local admin for the admin console'),
  ('review@cirqlu.test', 'user', '00000000-0000-4000-8000-000000000002', 'App Review demo account');

-- Demo users ----------------------------------------------------------------------------
-- Sign in as any of them with the email code flow; codes land in the local mail catcher
-- (http://127.0.0.1:54324). The on_auth_user_created trigger creates their profiles.
insert into auth.users (
  instance_id, id, aud, role, email, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select
  '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email, now(),
  '{"provider": "email", "providers": ["email"]}', '{}', now(), now(),
  '', '', '', ''
from (values
  ('10000000-0000-4000-8000-000000000001'::uuid, 'alex@demo.edu'),
  ('10000000-0000-4000-8000-000000000002'::uuid, 'sam@demo.edu'),
  ('10000000-0000-4000-8000-000000000003'::uuid, 'jordan@college.harvard.edu')
) as u (id, email);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select
  gen_random_uuid(), u.id, u.id::text, 'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  now(), now(), now()
from auth.users as u
where u.id in (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003'
);

update public.profiles as p
   set display_name = v.display_name,
       username = v.username,
       grad_year = v.grad_year,
       bio = v.bio,
       onboarded_at = now()
  from (values
    ('10000000-0000-4000-8000-000000000001'::uuid, 'Alex Rivera', 'alex', 2027::smallint, 'Selling my dorm stuff before I move off campus.'),
    ('10000000-0000-4000-8000-000000000002'::uuid, 'Sam Chen', 'sam', 2028::smallint, 'Barber on weekends. DM to book.'),
    ('10000000-0000-4000-8000-000000000003'::uuid, 'Jordan Lee', 'jordan', 2026::smallint, null)
  ) as v (id, display_name, username, grad_year, bio)
 where p.id = v.id;
