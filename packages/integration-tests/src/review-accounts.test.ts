import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { sellerEmail, setUpReviewAccounts } from '@cirqlu/ops/review-accounts';

import { adminClient, publicClient } from './env';
import { decodeJwt } from './jwt';

// Fixed addresses, so running the tests again finds the same accounts (as the real script
// does before each review). Cleaned up at the end.
const REVIEWER = 'appreview@ops.cirqlu.test';
const FIRST_PASSWORD = 'first-review-password';
const SECOND_PASSWORD = 'second-review-password';

async function removeReviewSetup() {
  const admin = adminClient();
  const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
  for (const user of data?.users ?? []) {
    if (user.email?.endsWith('@ops.cirqlu.test')) await admin.auth.admin.deleteUser(user.id);
  }
  await admin.from('signup_allowlist').delete().like('email', '%@ops.cirqlu.test');
  await admin.from('campuses').delete().eq('slug', 'app-review');
}

// Also before, in case the script was tried out locally with these addresses.
beforeAll(removeReviewSetup);
afterAll(removeReviewSetup);

describe('review account setup (packages/ops)', () => {
  it('names demo sellers after the review mailbox', () => {
    expect(sellerEmail('appreview@example.com', 'jamie')).toBe('appreview+jamie@example.com');
    expect(sellerEmail('appreview+old@example.com', 'jamie')).toBe('appreview+jamie@example.com');
  });

  it('refuses weak passwords and tagged addresses', async () => {
    await expect(
      setUpReviewAccounts(adminClient(), { email: REVIEWER, password: 'short' }),
    ).rejects.toThrow(/at least 12 characters/);
    await expect(
      setUpReviewAccounts(adminClient(), {
        email: 'appreview+x@ops.cirqlu.test',
        password: FIRST_PASSWORD,
      }),
    ).rejects.toThrow(/plain email address/);
  });

  it('sets up a closed campus with demo sellers, and a reviewer who signs in with a password', async () => {
    const admin = adminClient();
    const setup = await setUpReviewAccounts(admin, { email: REVIEWER, password: FIRST_PASSWORD });
    expect(setup.reviewer).toMatchObject({ email: REVIEWER, created: true });
    expect(setup.sellers.map((s) => s.email)).toEqual([
      'appreview+jamie@ops.cirqlu.test',
      'appreview+marcus@ops.cirqlu.test',
      'appreview+priya@ops.cirqlu.test',
    ]);
    expect(setup.listingsCreated).toBe(6);

    const { data: campus } = await admin
      .from('campuses')
      .select('name, is_active')
      .eq('id', setup.campusId)
      .single();
    expect(campus).toEqual({ name: 'Cirqlu Demo', is_active: false });

    // Its fees are the live ones: the newest schedule of an open campus. That isn't always the
    // seeded 5% + $0.99; the console's end-to-end tests open a campus with other fees each run.
    const columns = 'buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours';
    const { data: open } = await admin.from('campuses').select('id').eq('is_active', true);
    const { data: live } = await admin
      .from('fee_schedules')
      .select(columns)
      .in(
        'campus_id',
        open!.map((c) => c.id),
      )
      .lte('effective_from', new Date().toISOString())
      .order('effective_from', { ascending: false })
      .limit(1)
      .single();
    const { data: fees } = await admin
      .from('fee_schedules')
      .select(columns)
      .eq('campus_id', setup.campusId);
    expect(fees).toEqual([live]);

    // Nobody can join it; the app asks the reviewer for a password.
    const visitor = publicClient();
    const { data: closed } = await visitor.rpc('check_email_domain', {
      p_email: 'someone@app-review.invalid',
    });
    expect(closed).toMatchObject({ supported: false });
    const { data: check } = await visitor.rpc('check_email_domain', { p_email: REVIEWER });
    expect(check).toMatchObject({ supported: true, password: true });

    const reviewer = publicClient();
    const { data, error } = await reviewer.auth.signInWithPassword({
      email: REVIEWER,
      password: FIRST_PASSWORD,
    });
    expect(error).toBeNull();
    expect(decodeJwt(data.session!.access_token)).toMatchObject({ campus_id: setup.campusId });

    const { data: me } = await reviewer
      .from('profiles')
      .select('display_name, onboarded_at, campus:campuses(name)')
      .eq('id', data.user!.id)
      .single();
    expect(me).toMatchObject({ display_name: 'Avery Reviewer', campus: { name: 'Cirqlu Demo' } });
    expect(me?.onboarded_at).toBeTruthy();

    const { data: listings } = await reviewer
      .from('listings')
      .select('title, status')
      .eq('campus_id', setup.campusId);
    expect(listings).toHaveLength(6);
    expect(new Set(listings!.map((l) => l.status))).toEqual(new Set(['active']));
    const { data: spots } = await reviewer.from('meetup_spots').select('name');
    expect(spots!.map((s) => s.name)).toEqual(
      expect.arrayContaining(['Student Center lobby', 'Main library entrance']),
    );

    // Demo sellers have no password.
    const seller = await publicClient().auth.signInWithPassword({
      email: 'appreview+jamie@ops.cirqlu.test',
      password: FIRST_PASSWORD,
    });
    expect(seller.error?.status).toBe(400);
  });

  it('runs again without duplicating anything, and changes the password', async () => {
    const admin = adminClient();
    const again = await setUpReviewAccounts(admin, { email: REVIEWER, password: SECOND_PASSWORD });
    expect(again.reviewer.created).toBe(false);
    expect(again.sellers.every((s) => !s.created)).toBe(true);
    expect(again.listingsCreated).toBe(0);
    const { count } = await admin
      .from('listings')
      .select('id', { count: 'exact', head: true })
      .eq('campus_id', again.campusId);
    expect(count).toBe(6);

    const old = await publicClient().auth.signInWithPassword({
      email: REVIEWER,
      password: FIRST_PASSWORD,
    });
    expect(old.error?.status).toBe(400);
    const fresh = await publicClient().auth.signInWithPassword({
      email: REVIEWER,
      password: SECOND_PASSWORD,
    });
    expect(fresh.error).toBeNull();
  });
});
