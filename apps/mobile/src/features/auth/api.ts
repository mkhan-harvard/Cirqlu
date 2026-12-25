import { supabase } from '@/lib/supabase';

export type DomainCheck =
  | { valid: false; supported: false }
  | { valid: true; supported: false; domain: string }
  | { valid: true; supported: true; campus: { id: string; name: string; slug: string } | null };

/** Asks the server whether this email's school is on Cirqlu, before sending a code. */
export async function checkEmailDomain(email: string): Promise<DomainCheck> {
  const { data, error } = await supabase.rpc('check_email_domain', { p_email: email });
  if (error) throw error;
  return data as DomainCheck;
}

/** Emails a 6-digit sign-in code. Creates the account on first use. */
export async function sendSignInCode(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: true },
  });
  if (error) throw error;
}

export async function verifySignInCode(email: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
  if (error) throw error;
}

export async function joinWaitlist(email: string, schoolName: string | null): Promise<void> {
  const { error } = await supabase.rpc('join_waitlist', {
    p_email: email,
    ...(schoolName ? { p_school_name: schoolName } : {}),
  });
  if (error) throw error;
}
