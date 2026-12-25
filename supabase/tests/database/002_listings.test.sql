-- Listings, photos, shops, favorites, search and image uploads, with their RLS.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures (inserted as the test runner, which bypasses RLS) ------------------------------
insert into public.campuses (id, name, slug, email_domains) values
  ('c0000000-0000-4000-8000-00000000000a', 'Listing College A', 'listing-a', '{listing-a.edu}'),
  ('c0000000-0000-4000-8000-00000000000b', 'Listing College B', 'listing-b', '{listing-b.edu}');

insert into auth.users (id, email) values
  ('d0000000-0000-4000-8000-0000000000a1', 'seller@listing-a.edu'),
  ('d0000000-0000-4000-8000-0000000000a2', 'buyer@listing-a.edu'),
  ('d0000000-0000-4000-8000-0000000000a3', 'newbie@listing-a.edu'),
  ('d0000000-0000-4000-8000-0000000000b1', 'other@listing-b.edu');

update public.profiles
   set onboarded_at = now(), username = split_part(display_name, '@', 1) || '_t'
 where id in (
   'd0000000-0000-4000-8000-0000000000a1',
   'd0000000-0000-4000-8000-0000000000a2',
   'd0000000-0000-4000-8000-0000000000b1');

-- Signs in as a student for the statements that follow. Call it as the test runner.
create function pg_temp.act_as(p_user uuid) returns void
language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object(
    'sub', p_user, 'role', 'authenticated', 'app_role', 'user',
    'campus_id', (select campus_id from public.profiles where id = p_user))::text, true);
  select set_config('role', 'authenticated', true);
$$;

create function pg_temp.category(p_slug text) returns uuid
language sql as $$ select id from public.categories where slug = p_slug $$;

-- Remember ids across role switches.
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;

-- Creating listings, as the seller ------------------------------------------------------
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a1');

with created as (
  insert into public.listings (kind, category_id, title, price_cents, condition)
  values ('item', (select id from public.categories where slug = 'electronics'), '  Desk lamp  ', 1500, 'good')
  returning id
)
insert into ids select 'lamp', id from created;

select is(
  (select row(campus_id, seller_id, status, title)::text from public.listings where id = (select id from ids where name = 'lamp')),
  row('c0000000-0000-4000-8000-00000000000a'::uuid, 'd0000000-0000-4000-8000-0000000000a1'::uuid, 'draft'::public.listing_status, 'Desk lamp')::text,
  'a new listing gets the seller''s campus, starts as a draft and has a trimmed title');

select throws_ok(
  $$ insert into public.listings (seller_id, kind, category_id, title, price_cents, condition)
     values ('d0000000-0000-4000-8000-0000000000a2', 'item', (select id from public.categories where slug = 'furniture'), 'Sofa', 100, 'good') $$,
  '42501', null, 'a student cannot list on someone else''s behalf');
select throws_ok(
  $$ insert into public.listings (campus_id, kind, category_id, title, price_cents, condition)
     values ('c0000000-0000-4000-8000-00000000000b', 'item', (select id from public.categories where slug = 'furniture'), 'Sofa', 100, 'good') $$,
  '42501', null, 'a student cannot pick another campus');
select throws_ok(
  $$ insert into public.listings (kind, category_id, title, price_cents, condition, status)
     values ('item', (select id from public.categories where slug = 'furniture'), 'Sofa', 100, 'good', 'active') $$,
  '22023', 'Add at least one photo before posting an item.', 'an item needs a photo to go live');
select throws_ok(
  $$ insert into public.listings (kind, category_id, title, price_cents, condition, status)
     values ('item', (select id from public.categories where slug = 'furniture'), 'Sofa', 100, 'good', 'sold') $$,
  '22023', null, 'a new listing cannot start as sold');
select throws_ok(
  $$ insert into public.listings (kind, category_id, title, price_cents, condition)
     values ('item', (select id from public.categories where slug = 'tutoring'), 'Sofa', 100, 'good') $$,
  '22023', 'Pick a category for this kind of listing.', 'the category must match the kind');
select throws_ok(
  $$ insert into public.listings (kind, category_id, title, price_cents)
     values ('item', (select id from public.categories where slug = 'furniture'), 'Sofa', 100) $$,
  '23514', null, 'an item needs a condition');
select throws_ok(
  $$ insert into public.listings (kind, category_id, title, price_cents, price_unit, condition)
     values ('service', (select id from public.categories where slug = 'tutoring'), 'Tutoring', 100, 'hour', 'good') $$,
  '23514', null, 'a service has no condition');
select throws_ok(
  $$ insert into public.listings (kind, category_id, title, price_cents, condition)
     values ('item', (select id from public.categories where slug = 'furniture'), 'Sofa', 1000001, 'good') $$,
  '23514', null, 'prices are capped at $10,000');
select throws_ok(
  $$ insert into public.listings (kind, category_id, title, price_cents, condition)
     values ('item', (select id from public.categories where slug = 'furniture'), 'So', 100, 'good') $$,
  '23514', null, 'titles need at least 3 characters');

with created as (
  insert into public.listings (kind, category_id, title, price_cents, price_unit, duration_minutes, status)
  values ('service', (select id from public.categories where slug = 'hair-beauty'), 'Fresh fade', 2000, 'session', 45, 'active')
  returning id
)
insert into ids select 'cuts', id from created;
select ok(
  (select status = 'active' and published_at is not null and bumped_at = published_at
     from public.listings where id = (select id from ids where name = 'cuts')),
  'a service can go live without photos and gets a publish time');

-- Photos -------------------------------------------------------------------------------
select lives_ok(
  $$ insert into public.listing_media (listing_id, path, thumb_path, position)
     values ((select id from ids where name = 'lamp'), 'd0000000-0000-4000-8000-0000000000a1/lamp-2.jpg', 'd0000000-0000-4000-8000-0000000000a1/lamp-2-t.jpg', 1),
            ((select id from ids where name = 'lamp'), 'd0000000-0000-4000-8000-0000000000a1/lamp-1.jpg', 'd0000000-0000-4000-8000-0000000000a1/lamp-1-t.jpg', 0) $$,
  'the seller can add photos from their own folder');
select is(
  (select row(photo_count, cover_thumb_path)::text from public.listings where id = (select id from ids where name = 'lamp')),
  row(2::smallint, 'd0000000-0000-4000-8000-0000000000a1/lamp-1-t.jpg')::text,
  'the listing keeps a photo count and the first photo as its cover');
select throws_ok(
  $$ insert into public.listing_media (listing_id, path, thumb_path)
     values ((select id from ids where name = 'lamp'), 'd0000000-0000-4000-8000-0000000000a2/x.jpg', 'd0000000-0000-4000-8000-0000000000a2/x-t.jpg') $$,
  '42501', null, 'photos must come from the seller''s own folder');
insert into public.listing_media (listing_id, path, thumb_path, position)
select (select id from ids where name = 'lamp'),
       'd0000000-0000-4000-8000-0000000000a1/more-' || n || '.jpg',
       'd0000000-0000-4000-8000-0000000000a1/more-' || n || '-t.jpg', n + 1
  from generate_series(1, 8) as n;
select throws_ok(
  $$ insert into public.listing_media (listing_id, path, thumb_path, position)
     values ((select id from ids where name = 'lamp'), 'd0000000-0000-4000-8000-0000000000a1/11.jpg', 'd0000000-0000-4000-8000-0000000000a1/11-t.jpg', 9) $$,
  '22023', 'A listing can have up to 10 photos.', 'a listing holds at most 10 photos');

-- Going live and status changes -------------------------------------------------------------
select lives_ok(
  $$ update public.listings set status = 'active' where id = (select id from ids where name = 'lamp') $$,
  'an item with a photo can go live');
select ok(
  (select published_at is not null and bumped_at = published_at from public.listings where id = (select id from ids where name = 'lamp')),
  'going live sets the publish and feed times');
select throws_ok(
  $$ update public.listings set status = 'reserved' where id = (select id from ids where name = 'lamp') $$,
  '22023', null, 'a seller cannot reserve a listing by hand');
select throws_ok(
  $$ update public.listings set seller_id = 'd0000000-0000-4000-8000-0000000000a2' where id = (select id from ids where name = 'lamp') $$,
  '42501', null, 'a seller cannot hand a listing to someone else');
select throws_ok(
  $$ update public.listings set favorites_count = 99 where id = (select id from ids where name = 'lamp') $$,
  '42501', null, 'a seller cannot set the favorites count');

reset role;
update public.listings set bumped_at = now() - interval '1 day' where id = (select id from ids where name = 'lamp');
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a1');
update public.listings set status = 'archived' where id = (select id from ids where name = 'lamp');
update public.listings set status = 'active' where id = (select id from ids where name = 'lamp');
select ok(
  (select bumped_at < now() - interval '23 hours' from public.listings where id = (select id from ids where name = 'lamp')),
  'relisting an archived listing does not move it to the top of the feed');

-- What other students can see ---------------------------------------------------------------
with created as (
  insert into public.listings (kind, category_id, title, price_cents, condition)
  values ('item', (select id from public.categories where slug = 'textbooks'), 'Unfinished draft', 500, 'good')
  returning id
)
insert into ids select 'draft', id from created;

reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a2');
select ok(exists (select 1 from public.listings where id = (select id from ids where name = 'lamp')),
  'a classmate sees a live listing');
select ok(not exists (select 1 from public.listings where id = (select id from ids where name = 'draft')),
  'a classmate cannot see a draft');
select is((select count(*)::int from public.listing_media where listing_id = (select id from ids where name = 'lamp')), 10,
  'a classmate sees the photos of a live listing');
update public.listings set price_cents = 1 where id = (select id from ids where name = 'lamp');
delete from public.listings where id = (select id from ids where name = 'lamp');
select throws_ok(
  $$ insert into public.listing_media (listing_id, path, thumb_path)
     values ((select id from ids where name = 'cuts'), 'd0000000-0000-4000-8000-0000000000a1/y.jpg', 'd0000000-0000-4000-8000-0000000000a1/y-t.jpg') $$,
  '42501', 'new row violates row-level security policy for table "listing_media"',
  'a classmate cannot add photos to someone else''s listing');

reset role;
select is((select price_cents from public.listings where id = (select id from ids where name = 'lamp')), 1500,
  'a classmate cannot edit someone else''s listing');
select ok(exists (select 1 from public.listings where id = (select id from ids where name = 'lamp')),
  'a classmate cannot delete someone else''s listing');

select pg_temp.act_as('d0000000-0000-4000-8000-0000000000b1');
select ok(not exists (select 1 from public.listings where id = (select id from ids where name = 'lamp')),
  'a student at another campus cannot see the listing');
select is((select count(*)::int from public.listing_media where listing_id = (select id from ids where name = 'lamp')), 0,
  'a student at another campus cannot see its photos');

reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a3');
select throws_ok(
  $$ insert into public.listings (kind, category_id, title, price_cents, condition)
     values ('item', (select id from public.categories where slug = 'furniture'), 'Sofa', 100, 'good') $$,
  '42501', 'Finish setting up your profile first.', 'a student must finish onboarding before listing');

-- Favorites -------------------------------------------------------------------------------
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a2');
select lives_ok(
  $$ insert into public.favorites (listing_id) values ((select id from ids where name = 'lamp')) $$,
  'a classmate can save a live listing');
select throws_ok(
  $$ insert into public.favorites (listing_id) values ((select id from ids where name = 'draft')) $$,
  '42501', null, 'nobody can save a draft they cannot see');
select is((select favorites_count from public.listings where id = (select id from ids where name = 'lamp')), 1,
  'saving a listing counts it');

reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a1');
select is((select count(*)::int from public.favorites), 0, 'the seller cannot see who saved their listing');

reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000b1');
select throws_ok(
  $$ insert into public.favorites (listing_id) values ((select id from ids where name = 'lamp')) $$,
  '42501', null, 'a student at another campus cannot save the listing');

reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a2');
delete from public.favorites where listing_id = (select id from ids where name = 'lamp');
select is((select favorites_count from public.listings where id = (select id from ids where name = 'lamp')), 0,
  'unsaving a listing uncounts it');

-- Selling, editing after the sale, deleting -------------------------------------------------
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a1');
select lives_ok(
  $$ update public.listings set status = 'sold' where id = (select id from ids where name = 'lamp') $$,
  'the seller can mark a listing as sold');
select ok((select sold_at is not null from public.listings where id = (select id from ids where name = 'lamp')),
  'selling records the time');
select throws_ok(
  $$ update public.listings set price_cents = 100 where id = (select id from ids where name = 'lamp') $$,
  '42501', null, 'a sold listing cannot be edited');
delete from public.listings where id = (select id from ids where name = 'lamp');
select ok(exists (select 1 from public.listings where id = (select id from ids where name = 'lamp')),
  'a sold listing cannot be deleted');
select lives_ok(
  $$ delete from public.listings where id = (select id from ids where name = 'draft') $$,
  'the seller can delete a draft');
select ok(not exists (select 1 from public.listings where id = (select id from ids where name = 'draft')),
  'the draft is gone');

-- Shops -------------------------------------------------------------------------------------
with created as (
  insert into public.shops (name, slug, about) values ('  Lamp Land ', 'Lamp-Land', 'Lamps.')
  returning id
)
insert into ids select 'shop', id from created;
select is(
  (select row(owner_id, campus_id, name, slug)::text from public.shops where id = (select id from ids where name = 'shop')),
  row('d0000000-0000-4000-8000-0000000000a1'::uuid, 'c0000000-0000-4000-8000-00000000000a'::uuid, 'Lamp Land', 'lamp-land')::text,
  'a shop belongs to its owner and their campus, with a tidy name and slug');
select throws_ok(
  $$ insert into public.shops (name, slug) values ('Second shop', 'second-shop') $$,
  '23505', null, 'a student has at most one shop');
select lives_ok(
  $$ update public.listings set shop_id = (select id from ids where name = 'shop') where id = (select id from ids where name = 'cuts') $$,
  'the owner can list under their shop');

reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a2');
select throws_ok(
  $$ insert into public.listings (shop_id, kind, category_id, title, price_cents, price_unit, status)
     values ((select id from ids where name = 'shop'), 'service', (select id from public.categories where slug = 'tutoring'), 'Tutoring', 1000, 'hour', 'active') $$,
  '42501', 'You can only list under your own shop.', 'nobody else can list under a shop');
select ok(exists (select 1 from public.shops where id = (select id from ids where name = 'shop')),
  'a classmate can see the shop');

reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000b1');
select ok(not exists (select 1 from public.shops where id = (select id from ids where name = 'shop')),
  'a student at another campus cannot see the shop');

-- Image uploads --------------------------------------------------------------------------------
reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a1');
select lives_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id)
     values ('listing-media', 'd0000000-0000-4000-8000-0000000000a1/photo.jpg',
             'd0000000-0000-4000-8000-0000000000a1', 'd0000000-0000-4000-8000-0000000000a1') $$,
  'a student can upload into their own folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id)
     values ('listing-media', 'd0000000-0000-4000-8000-0000000000a2/photo.jpg',
             'd0000000-0000-4000-8000-0000000000a1', 'd0000000-0000-4000-8000-0000000000a1') $$,
  '42501', null, 'a student cannot upload into someone else''s folder');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name, owner, owner_id)
     values ('some-other-bucket', 'd0000000-0000-4000-8000-0000000000a1/photo.jpg',
             'd0000000-0000-4000-8000-0000000000a1', 'd0000000-0000-4000-8000-0000000000a1') $$,
  '42501', null, 'a student cannot upload into other buckets');

-- Search -------------------------------------------------------------------------------------
reset role;
insert into public.listings (seller_id, kind, category_id, title, description, price_cents, price_unit, condition, status, published_at)
values
  ('d0000000-0000-4000-8000-0000000000a1', 'item', pg_temp.category('textbooks'), 'Calculus textbook', 'Stewart, 8th edition.', 3000, 'each', 'good', 'active', now() - interval '3 hours'),
  ('d0000000-0000-4000-8000-0000000000a1', 'service', pg_temp.category('tutoring'), 'Calculus tutoring', 'Calc I and II.', 2500, 'hour', null, 'active', now() - interval '2 hours'),
  ('d0000000-0000-4000-8000-0000000000a1', 'item', pg_temp.category('dorm-kitchen'), 'Electric kettle', 'Boils fast.', 1200, 'each', 'like_new', 'active', now() - interval '1 hour'),
  ('d0000000-0000-4000-8000-0000000000a1', 'item', pg_temp.category('textbooks'), 'Calculus answer key', 'Draft.', 500, 'each', 'good', 'draft', null),
  ('d0000000-0000-4000-8000-0000000000b1', 'item', pg_temp.category('textbooks'), 'Calculus textbook B', 'Other campus.', 2000, 'each', 'good', 'active', now());

select pg_temp.act_as('d0000000-0000-4000-8000-0000000000a2');
select results_eq(
  $$ select title from public.search_listings(p_query => 'calculus') order by title $$,
  $$ values ('Calculus textbook'), ('Calculus tutoring') $$,
  'search matches titles on the student''s own campus, live listings only');
select results_eq(
  $$ select title from public.search_listings(p_query => 'texbook') $$,
  $$ values ('Calculus textbook') $$,
  'search tolerates a typo');
select is((select count(*)::int from public.search_listings(p_query => 'cat')), 0,
  'search does not match unrelated short words');
select results_eq(
  $$ select title from public.search_listings(p_query => 'haircut') $$,
  $$ values ('Fresh fade') $$,
  'search matches the category name');
select results_eq(
  $$ select title from public.search_listings(p_query => 'stewart') $$,
  $$ values ('Calculus textbook') $$,
  'search matches the description');
select results_eq(
  $$ select title from public.search_listings(p_query => 'calculus', p_kind => 'service') $$,
  $$ values ('Calculus tutoring') $$,
  'search filters by kind');
select results_eq(
  $$ select title from public.search_listings(p_max_price_cents => 1500, p_kind => 'item') $$,
  $$ values ('Electric kettle') $$,
  'search filters by price');
select results_eq(
  $$ select title from public.search_listings(p_conditions => '{like_new}') $$,
  $$ values ('Electric kettle') $$,
  'search filters by condition');
select results_eq(
  $$ select title from public.search_listings(p_category_id => (select id from public.categories where slug = 'textbooks')) $$,
  $$ values ('Calculus textbook') $$,
  'search filters by category');
select results_eq(
  $$ select title from public.search_listings(p_sort => 'price_asc', p_limit => 2) $$,
  $$ values ('Electric kettle'), ('Fresh fade') $$,
  'search sorts by price and pages');
select results_eq(
  $$ select title from public.search_listings(p_limit => 2) $$,
  $$ values ('Fresh fade'), ('Electric kettle') $$,
  'the feed shows the newest listings first');
select throws_ok($$ select * from public.search_listings(p_sort => 'random') $$, '22023', null,
  'search rejects unknown sort orders');

reset role;
select pg_temp.act_as('d0000000-0000-4000-8000-0000000000b1');
select results_eq(
  $$ select title from public.search_listings(p_query => 'calculus') $$,
  $$ values ('Calculus textbook B') $$,
  'another campus only finds its own listings');

-- Visitors who aren't signed in ---------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select throws_ok($$ select * from public.listings $$, '42501', null, 'visitors cannot read listings');
select throws_ok($$ select * from public.search_listings() $$, '42501', null, 'visitors cannot search');
reset role;

select * from finish();
rollback;
