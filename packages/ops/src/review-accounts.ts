import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@cirqlu/shared';

import {
  DEMO_MEETUP_SPOTS,
  DEMO_SELLERS,
  REVIEW_CAMPUS,
  type DemoListing,
  type DemoSeller,
} from './demo-content.ts';

type Admin = SupabaseClient<Database>;

export type Reviewer = {
  /** A mailbox the team reads. Demo sellers get +key addresses in it. */
  email: string;
  /** Goes in App Store Connect and Play Console. Only allowlisted accounts can use one. */
  password: string;
  displayName?: string;
  username?: string;
};

export type ReviewSetup = {
  campusId: string;
  reviewer: Account;
  sellers: Account[];
  listingsCreated: number;
};

type Account = { email: string; userId: string; created: boolean };

export const MIN_REVIEW_PASSWORD_LENGTH = 12;

/**
 * Creates or refreshes the account App Store and Google Play reviewers sign in with, and the
 * campus they land on: closed to sign-ups, with a few demo classmates and their listings.
 * Safe to run again: before each review, or after a reviewer deletes the account (they
 * often try that), run it to get everything back.
 */
export async function setUpReviewAccounts(admin: Admin, reviewer: Reviewer): Promise<ReviewSetup> {
  const email = reviewer.email.trim().toLowerCase();
  if (!/^[^@\s+]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('The review account needs a plain email address, like appreview@example.com.');
  }
  if (reviewer.password.length < MIN_REVIEW_PASSWORD_LENGTH) {
    throw new Error(
      `Use a password of at least ${MIN_REVIEW_PASSWORD_LENGTH} characters for the review account.`,
    );
  }

  const campusId = await ensureCampus(admin);
  await copyLiveFees(admin, campusId);
  await ensureMeetupSpots(admin, campusId);

  const sellers = DEMO_SELLERS.map((seller) => ({ seller, email: sellerEmail(email, seller.key) }));
  await check(
    admin.from('signup_allowlist').upsert(
      [
        {
          email,
          role: 'user' as const,
          campus_id: campusId,
          password_sign_in: true,
          note: 'App Store and Google Play review account',
        },
        ...sellers.map((s) => ({
          email: s.email,
          role: 'user' as const,
          campus_id: campusId,
          password_sign_in: false,
          note: 'Demo seller on the review campus',
        })),
      ],
      { onConflict: 'email' },
    ),
    'add the review accounts to the sign-up allowlist',
  );

  const reviewerAccount = await ensureUser(admin, email, reviewer.password);
  await setProfile(admin, reviewerAccount.userId, campusId, {
    display_name: reviewer.displayName ?? 'Avery Reviewer',
    username: reviewer.username ?? 'demo.reviewer',
    bio: null,
    grad_year: null,
  });

  const sellerAccounts: Account[] = [];
  let listingsCreated = 0;
  for (const { seller, email: address } of sellers) {
    const account = await ensureUser(admin, address);
    await setProfile(admin, account.userId, campusId, {
      display_name: seller.displayName,
      username: seller.username,
      bio: seller.bio,
      grad_year: seller.gradYear,
    });
    const shopId = seller.shop ? await ensureShop(admin, account.userId, seller.shop) : null;
    listingsCreated += await ensureListings(admin, account.userId, shopId, seller.listings);
    sellerAccounts.push(account);
  }

  return { campusId, reviewer: reviewerAccount, sellers: sellerAccounts, listingsCreated };
}

/** appreview@example.com and "jamie" make appreview+jamie@example.com. */
export function sellerEmail(reviewerEmail: string, key: string): string {
  const at = reviewerEmail.lastIndexOf('@');
  const local = reviewerEmail.slice(0, at).split('+')[0];
  return `${local}+${key}@${reviewerEmail.slice(at + 1)}`;
}

type Response = { data: unknown; error: { message: string } | null };

/** A Supabase call's data. Throws, saying what we were doing, when the call fails. */
async function check<R extends Response>(
  request: PromiseLike<R>,
  doing: string,
): Promise<Extract<R, { error: null }>['data']> {
  const result = await request;
  if (result.error) throw new Error(`Couldn't ${doing}: ${result.error.message}`);
  return result.data as Extract<R, { error: null }>['data'];
}

async function ensureCampus(admin: Admin): Promise<string> {
  const existing = await check(
    admin.from('campuses').select('id, is_active').eq('slug', REVIEW_CAMPUS.slug).maybeSingle(),
    'look up the review campus',
  );
  if (existing) {
    // Never open to sign-ups, even if someone switched it on in the admin console.
    if (existing.is_active) {
      await check(
        admin.from('campuses').update({ is_active: false }).eq('id', existing.id),
        'close the review campus to sign-ups',
      );
    }
    return existing.id;
  }
  const created = await check(
    admin
      .from('campuses')
      .insert({
        slug: REVIEW_CAMPUS.slug,
        name: REVIEW_CAMPUS.name,
        email_domains: [REVIEW_CAMPUS.emailDomain],
        timezone: REVIEW_CAMPUS.timezone,
        is_active: false,
      })
      .select('id')
      .single(),
    'create the review campus',
  );
  return created.id;
}

/** Reviewers see the fees students pay: the newest schedule of any open campus. */
async function copyLiveFees(admin: Admin, campusId: string): Promise<void> {
  const own = await check(
    admin.from('fee_schedules').select('id').eq('campus_id', campusId).limit(1),
    "read the review campus's fees",
  );
  if (own.length > 0) return;
  const open = await check(
    admin.from('campuses').select('id').eq('is_active', true),
    'list the open campuses',
  );
  if (open.length === 0) return; // Campuses without a schedule use the default fees.
  const [live] = await check(
    admin
      .from('fee_schedules')
      .select('buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours')
      .in(
        'campus_id',
        open.map((c) => c.id),
      )
      .lte('effective_from', new Date().toISOString())
      .order('effective_from', { ascending: false })
      .limit(1),
    "read the open campuses' fees",
  );
  if (!live) return;
  await check(
    admin.from('fee_schedules').insert({ ...live, campus_id: campusId }),
    'copy the fees to the review campus',
  );
}

async function ensureMeetupSpots(admin: Admin, campusId: string): Promise<void> {
  const spots = await check(
    admin.from('meetup_spots').select('id').eq('campus_id', campusId).limit(1),
    "read the review campus's meetup spots",
  );
  if (spots.length > 0) return;
  await check(
    admin.from('meetup_spots').insert(
      DEMO_MEETUP_SPOTS.map((spot) => ({
        campus_id: campusId,
        name: spot.name,
        description: spot.description,
        sort_order: spot.sortOrder,
      })),
    ),
    'add meetup spots to the review campus',
  );
}

/** The account for this address: found and refreshed, or created. Confirmed either way. */
async function ensureUser(admin: Admin, email: string, password?: string): Promise<Account> {
  const existing = await findUserId(admin, email);
  if (existing) {
    const { error } = await admin.auth.admin.updateUserById(existing, {
      email_confirm: true,
      ...(password ? { password } : {}),
    });
    if (error) throw new Error(`Couldn't update the account for ${email}: ${error.message}`);
    return { email, userId: existing, created: false };
  }
  // Demo sellers get no password: only the team can sign in as them, with a code sent to
  // the review mailbox, to answer a reviewer's message.
  const { data, error } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    ...(password ? { password } : {}),
  });
  if (error) throw new Error(`Couldn't create the account for ${email}: ${error.message}`);
  return { email, userId: data.user.id, created: true };
}

async function findUserId(admin: Admin, email: string): Promise<string | null> {
  const perPage = 1000;
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw new Error(`Couldn't list accounts: ${error.message}`);
    const match = data.users.find((user) => user.email?.toLowerCase() === email);
    if (match) return match.id;
    if (data.users.length < perPage) return null;
  }
}

async function setProfile(
  admin: Admin,
  userId: string,
  campusId: string,
  fields: { display_name: string; username: string; bio: string | null; grad_year: number | null },
): Promise<void> {
  await check(
    admin
      .from('profiles')
      .update({ ...fields, campus_id: campusId, status: 'active' })
      .eq('id', userId),
    `set up the profile @${fields.username}`,
  );
  await check(
    admin
      .from('profiles')
      .update({ onboarded_at: new Date().toISOString() })
      .eq('id', userId)
      .is('onboarded_at', null),
    `finish onboarding @${fields.username}`,
  );
}

async function ensureShop(
  admin: Admin,
  ownerId: string,
  shop: NonNullable<DemoSeller['shop']>,
): Promise<string> {
  const existing = await check(
    admin.from('shops').select('id').eq('owner_id', ownerId).maybeSingle(),
    `look up ${shop.name}`,
  );
  if (existing) return existing.id;
  const created = await check(
    admin
      .from('shops')
      .insert({ owner_id: ownerId, name: shop.name, slug: shop.slug, about: shop.about })
      .select('id')
      .single(),
    `open ${shop.name}`,
  );
  return created.id;
}

/** Posts the seller's demo listings that aren't there yet. Returns how many it posted. */
async function ensureListings(
  admin: Admin,
  sellerId: string,
  shopId: string | null,
  listings: DemoListing[],
): Promise<number> {
  const existing = await check(
    admin.from('listings').select('title').eq('seller_id', sellerId),
    'read the demo listings',
  );
  const titles = new Set(existing.map((l) => l.title));
  const missing = listings.filter((l) => !titles.has(l.title));
  if (missing.length === 0) return 0;

  const categories = await check(
    admin.from('categories').select('id, slug'),
    'read the listing categories',
  );
  const categoryId = (slug: string) => {
    const category = categories.find((c) => c.slug === slug);
    if (!category) throw new Error(`There's no listing category "${slug}".`);
    return category.id;
  };

  // Written with the service role, like the seed data, so items can go live without photos.
  // The app shows the category's tile instead.
  const now = new Date().toISOString();
  await check(
    admin.from('listings').insert(
      missing.map((l) => ({
        seller_id: sellerId,
        shop_id: l.kind === 'service' ? shopId : null,
        kind: l.kind,
        category_id: categoryId(l.categorySlug),
        title: l.title,
        description: l.description,
        price_cents: l.priceCents,
        price_unit: l.priceUnit,
        condition: l.condition ?? null,
        negotiable: l.negotiable,
        duration_minutes: l.durationMinutes ?? null,
        location_note: l.locationNote ?? null,
        status: 'active' as const,
        published_at: now,
      })),
    ),
    'post the demo listings',
  );
  return missing.length;
}
