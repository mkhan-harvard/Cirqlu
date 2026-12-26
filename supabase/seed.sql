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
-- The review account signs in with a password (review-local-password), like the accounts
-- App Review and Google Play reviewers get in production.
insert into public.signup_allowlist (email, role, campus_id, note, password_sign_in) values
  ('admin@cirqlu.test', 'admin', null, 'Local admin for the admin console', false),
  ('review@cirqlu.test', 'user', '00000000-0000-4000-8000-000000000002', 'App Review demo account', true);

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
  ('10000000-0000-4000-8000-000000000003'::uuid, 'jordan@college.harvard.edu'),
  ('10000000-0000-4000-8000-000000000004'::uuid, 'review@cirqlu.test')
) as u (id, email);

update auth.users
   set encrypted_password = extensions.crypt('review-local-password', extensions.gen_salt('bf'))
 where id = '10000000-0000-4000-8000-000000000004';

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select
  gen_random_uuid(), u.id, u.id::text, 'email',
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  now(), now(), now()
from auth.users as u
where u.id in (
  '10000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000002',
  '10000000-0000-4000-8000-000000000003',
  '10000000-0000-4000-8000-000000000004'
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
    ('10000000-0000-4000-8000-000000000003'::uuid, 'Jordan Lee', 'jordan', 2026::smallint, null),
    ('10000000-0000-4000-8000-000000000004'::uuid, 'Avery Reviewer', 'appreview', null, null)
  ) as v (id, display_name, username, grad_year, bio)
 where p.id = v.id;

-- Shops and listings --------------------------------------------------------------------
-- Inserted directly, so they skip the rules the app is held to (items without photos can
-- be live here). The app shows a category tile when a listing has no photo.
insert into public.shops (id, owner_id, name, slug, about) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002',
   'Sam''s Cuts', 'sams-cuts',
   'Fades, tapers and lineups in the Student Union. Weekends only, message me to book.');

insert into public.listings (
  seller_id, shop_id, kind, category_id, title, description, price_cents, price_unit,
  condition, negotiable, duration_minutes, location_note, status, published_at
)
select
  v.seller_id, v.shop_id, v.kind::public.listing_kind, c.id, v.title, v.description,
  v.price_cents, v.price_unit::public.price_unit, v.condition::public.item_condition,
  v.negotiable, v.duration_minutes, v.location_note, 'active', now() - v.age
from (values
  -- Demo University
  ('10000000-0000-4000-8000-000000000002'::uuid, '20000000-0000-4000-8000-000000000001'::uuid,
   'service', 'hair-beauty', 'Fade, taper or lineup',
   'Clean fades and tapers with clippers and scissors. Bring a reference photo if you have one.',
   2000, 'session', null, false, 45, 'Student Union, lower level', interval '2 hours'),
  ('10000000-0000-4000-8000-000000000002', null,
   'service', 'tutoring', 'Calculus I and II tutoring',
   'Math major, TA for Calc II last spring. Problem sets, exam prep, office-hours style.',
   2500, 'hour', null, true, 60, 'Library study rooms', interval '1 day'),
  ('10000000-0000-4000-8000-000000000001', null,
   'item', 'dorm-kitchen', 'Mini fridge, 3.2 cu ft',
   'Works perfectly, has a freezer compartment. Defrosted and cleaned. Pick up from East Hall.',
   6000, 'each', 'like_new', true, null, 'East Hall', interval '3 hours'),
  ('10000000-0000-4000-8000-000000000001', null,
   'item', 'textbooks', 'Intro to Psychology textbook, 9th edition',
   'Some highlighting in the first three chapters. No missing pages.',
   3500, 'each', 'good', true, null, null, interval '2 days'),
  ('10000000-0000-4000-8000-000000000001', null,
   'item', 'furniture', 'Desk chair with lumbar support',
   'Adjustable height. One armrest is a little loose.',
   2500, 'each', 'fair', true, null, null, interval '5 days'),
  -- Harvard
  ('10000000-0000-4000-8000-000000000003', null,
   'item', 'electronics', 'Desk lamp with USB charging',
   'LED, three brightness levels, USB port in the base.',
   1000, 'each', 'good', false, null, 'Smith Campus Center', interval '6 hours'),
  ('10000000-0000-4000-8000-000000000003', null,
   'item', 'bikes', 'Road bike, 54 cm frame',
   'New tires and chain in September. U-lock included.',
   18000, 'each', 'good', true, null, null, interval '1 day')
) as v (
  seller_id, shop_id, kind, category_slug, title, description, price_cents, price_unit,
  condition, negotiable, duration_minutes, location_note, age
)
join public.categories as c on c.slug = v.category_slug;
