import { afterAll, describe, expect, it } from 'vitest';

import { adminClient, publicClient, uniqueEmail } from './env';
import { decodeJwt } from './jwt';
import { waitForOtp } from './mail';

const HARVARD_CAMPUS_ID = '00000000-0000-4000-8000-000000000001';
const createdUserIds: string[] = [];

afterAll(async () => {
  const admin = adminClient();
  for (const id of createdUserIds) await admin.auth.admin.deleteUser(id);
});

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
