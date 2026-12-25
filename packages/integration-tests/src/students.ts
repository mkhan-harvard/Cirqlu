import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@cirqlu/shared';

import { publicClient, uniqueEmail } from './env';
import { waitForOtp } from './mail';

export type Student = { client: SupabaseClient<Database>; userId: string; email: string };

/** Signs up a new student on the campus for `domain` and finishes onboarding. */
export async function signUpStudent(domain: string, name: string): Promise<Student> {
  const client = publicClient();
  const email = uniqueEmail(domain);
  const { error: sendError } = await client.auth.signInWithOtp({ email });
  if (sendError) throw sendError;
  const { data, error } = await client.auth.verifyOtp({
    email,
    token: await waitForOtp(email),
    type: 'email',
  });
  if (error) throw error;

  const username = `it_${Math.random().toString(36).slice(2, 12)}`;
  const { error: onboardError } = await client.rpc('complete_onboarding', {
    p_display_name: name,
    p_username: username,
  });
  if (onboardError) throw onboardError;

  // Refresh so the access token carries the onboarded profile's claims.
  const { error: refreshError } = await client.auth.refreshSession();
  if (refreshError) throw refreshError;
  return { client, userId: data.user!.id, email };
}
