import { afterAll, describe, expect, it } from 'vitest';

import { adminClient, publicClient, uniqueEmail } from './env';
import { decodeJwt } from './jwt';
import { waitForOtp } from './mail';
import { signInWithCode } from './students';

const HARVARD_CAMPUS_ID = '00000000-0000-4000-8000-000000000001';
const DEMO_CAMPUS_ID = '00000000-0000-4000-8000-000000000002';
const USE_THE_CODE = 'Sign in with the code we email to your school address.';
const createdUserIds: string[] = [];
const allowlisted: string[] = [];

afterAll(async () => {
  const admin = adminClient();
  for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
  if (allowlisted.length) await admin.from('signup_allowlist').delete().in('email', allowlisted);
});

const password = () => `It-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;

describe('campus email sign-in', () => {
  it('tells the app which schools are supported', async () => {
    const supabase = publicClient();
    const { data: supported } = await supabase.rpc('check_email_domain', {
      p_email: 'someone@college.harvard.edu',
    });
    expect(supported).toMatchObject({ supported: true, campus: { slug: 'harvard' } });

    const { data: unsupported } = await supabase.rpc('check_email_domain', {
      p_email: 'someone@gmail.com',
    });
    expect(unsupported).toMatchObject({ supported: false, domain: 'gmail.com' });
  });

  it('refuses to create accounts for non-campus emails', async () => {
    const { error } = await publicClient().auth.signInWithOtp({ email: uniqueEmail('gmail.com') });
    expect(error?.status).toBe(403);
    expect(error?.message).toMatch(/isn.t available at your school/i);
  });

  it('signs a student in with an emailed code and scopes them to their campus', async () => {
    const supabase = publicClient();
    const email = uniqueEmail('college.harvard.edu');

    const { error: sendError } = await supabase.auth.signInWithOtp({ email });
    expect(sendError).toBeNull();

    const token = await waitForOtp(email);
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    expect(error).toBeNull();
    const session = data.session!;
    createdUserIds.push(session.user.id);

    const claims = decodeJwt(session.access_token);
    expect(claims).toMatchObject({
      campus_id: HARVARD_CAMPUS_ID,
      app_role: 'user',
      account_status: 'active',
    });

    // Only Harvard profiles are visible: their own and the seeded Harvard student.
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, campus_id');
    expect(profilesError).toBeNull();
    expect(profiles!.length).toBeGreaterThanOrEqual(2);
    expect(new Set(profiles!.map((p) => p.campus_id))).toEqual(new Set([HARVARD_CAMPUS_ID]));

    const username = `it_${Date.now().toString(36)}`.slice(0, 20);
    const { data: onboarded, error: onboardError } = await supabase.rpc('complete_onboarding', {
      p_display_name: 'Integration Test',
      p_username: username,
      p_grad_year: 2028,
    });
    expect(onboardError).toBeNull();
    expect(onboarded).toMatchObject({ username, display_name: 'Integration Test' });
    expect(onboarded?.onboarded_at).toBeTruthy();
  });

  it('lets visitors join the waitlist without signing in', async () => {
    const { error } = await publicClient().rpc('join_waitlist', {
      p_email: uniqueEmail('nowhere.edu'),
      p_school_name: 'Nowhere College',
    });
    expect(error).toBeNull();
  });
});

describe('password sign-in', () => {
  it('gives no session to a password sign-up with a campus address', async () => {
    const email = uniqueEmail('college.harvard.edu');
    const secret = password();
    const { data, error } = await publicClient().auth.signUp({ email, password: secret });
    expect(error).toBeNull();
    expect(data.session).toBeNull();

    // All it does is email the address's owner a code, which signs them in as usual...
    const owner = publicClient();
    const { data: verified, error: verifyError } = await owner.auth.verifyOtp({
      email,
      token: await waitForOtp(email),
      type: 'email',
    });
    expect(verifyError).toBeNull();
    createdUserIds.push(verified.user!.id);
    expect(decodeJwt(verified.session!.access_token)).toMatchObject({
      campus_id: HARVARD_CAMPUS_ID,
    });

    // ...and the password left on the account never works.
    const again = await publicClient().auth.signInWithPassword({ email, password: secret });
    expect(again.error?.status).toBe(403);
    expect(again.data.session).toBeNull();
  });

  it("won't sign a student in with a password they set themselves", async () => {
    const email = uniqueEmail('college.harvard.edu');
    const { client, userId } = await signInWithCode(email);
    createdUserIds.push(userId);
    const secret = password();
    const { error: setError } = await client.auth.updateUser({ password: secret });
    expect(setError).toBeNull();

    const { data, error } = await publicClient().auth.signInWithPassword({
      email,
      password: secret,
    });
    expect(error?.status).toBe(403);
    expect(error?.message).toBe(USE_THE_CODE);
    expect(data.session).toBeNull();

    // Their code session is unaffected.
    const { error: refreshError } = await client.auth.refreshSession();
    expect(refreshError).toBeNull();
  });

  it('signs an allowlisted review account in with its password', async () => {
    const admin = adminClient();
    const email = uniqueEmail('review.cirqlu.test');
    const secret = password();
    const { error: allowError } = await admin.from('signup_allowlist').insert({
      email,
      role: 'user',
      campus_id: DEMO_CAMPUS_ID,
      password_sign_in: true,
      note: 'Integration test',
    });
    expect(allowError).toBeNull();
    allowlisted.push(email);
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password: secret,
      email_confirm: true,
    });
    expect(createError).toBeNull();
    createdUserIds.push(created.user!.id);

    const supabase = publicClient();
    const { data: check } = await supabase.rpc('check_email_domain', { p_email: email });
    expect(check).toMatchObject({ supported: true, password: true, campus: { slug: 'demo' } });

    const { data, error } = await supabase.auth.signInWithPassword({ email, password: secret });
    expect(error).toBeNull();
    expect(decodeJwt(data.session!.access_token)).toMatchObject({
      campus_id: DEMO_CAMPUS_ID,
      app_role: 'user',
    });
    const { error: refreshError } = await supabase.auth.refreshSession();
    expect(refreshError).toBeNull();

    // Taking the account off password sign-in ends it at the next refresh.
    await admin.from('signup_allowlist').update({ password_sign_in: false }).eq('email', email);
    const { error: refusedError } = await supabase.auth.refreshSession();
    expect(refusedError?.message).toBe(USE_THE_CODE);
  });

  it('never offers students a password', async () => {
    const { data } = await publicClient().rpc('check_email_domain', {
      p_email: 'someone@college.harvard.edu',
    });
    expect(data).not.toHaveProperty('password');
  });
});
