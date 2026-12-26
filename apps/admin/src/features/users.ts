import type { Database } from '@cirqlu/shared';

import { supabase } from '@/lib/supabase';

import type { Report } from './moderation';

export type StaffUser = Database['public']['Functions']['staff_users']['Returns'][number];

/** Accounts whose email, name or username contains the text, newest first. */
export async function searchUsers(query: string): Promise<StaffUser[]> {
  const { data, error } = await supabase().rpc('staff_users', {
    p_query: query.trim(),
    p_limit: 50,
  });
  if (error) throw error;
  return data;
}

export async function fetchUser(userId: string): Promise<StaffUser | null> {
  const { data, error } = await supabase().rpc('staff_users', { p_user_id: userId });
  if (error) throw error;
  return data[0] ?? null;
}

export type UserReport = Pick<Report, 'id' | 'reason' | 'details' | 'status' | 'created_at'>;

/** Reports about an account, newest first. */
export async function fetchReportsAbout(userId: string): Promise<UserReport[]> {
  const { data, error } = await supabase()
    .from('reports')
    .select('id, reason, details, status, created_at')
    .eq('reported_user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data;
}
