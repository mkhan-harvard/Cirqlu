import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@cirqlu/shared';

import { adminClient, publicClient, uniqueEmail } from './env';
import { newestEmailId, waitForOtp } from './mail';

export type Student = { client: SupabaseClient<Database>; userId: string; email: string };

/** Signs in with the code Supabase emails, like the app. Returns the signed-in client. */
export async function signInWithCode(email: string) {
  const client = publicClient();
  const earlier = await newestEmailId(email);
  const { error: sendError } = await client.auth.signInWithOtp({ email });
  if (sendError) throw sendError;
  const { data, error } = await client.auth.verifyOtp({
    email,
    token: await waitForOtp(email, 15_000, earlier),
    type: 'email',
  });
  if (error) throw error;
  return { client, userId: data.user!.id };
}

/** Signs up a new student on the campus for `domain` and finishes onboarding. */
export async function signUpStudent(domain: string, name: string): Promise<Student> {
  const email = uniqueEmail(domain);
  const { client, userId } = await signInWithCode(email);

  const username = `it_${Math.random().toString(36).slice(2, 12)}`;
  const { error: onboardError } = await client.rpc('complete_onboarding', {
    p_display_name: name,
    p_username: username,
  });
  if (onboardError) throw onboardError;

  // Refresh so the access token carries the onboarded profile's claims.
  const { error: refreshError } = await client.auth.refreshSession();
  if (refreshError) throw refreshError;
  return { client, userId, email };
}

/** Signs up a Cirqlu staff member: an allowlisted address that belongs to no campus. */
export async function signUpStaff(role: 'moderator' | 'admin'): Promise<Student> {
  const email = uniqueEmail('staff.cirqlu.test');
  const { error } = await adminClient()
    .from('signup_allowlist')
    .insert({ email, role, note: 'Integration test' });
  if (error) throw error;
  const { client, userId } = await signInWithCode(email);
  return { client, userId, email };
}
