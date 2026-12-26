import type { AccountStatus as Status } from '@cirqlu/shared';

import { callFunction } from '@/lib/functions';
import { supabase } from '@/lib/supabase';

export type AccountStatus = {
  status: Status;
  /** Why the account isn't active, as the moderator wrote it. Null for active accounts. */
  reason: string | null;
  changed_at: string | null;
};

export async function fetchAccountStatus(): Promise<AccountStatus> {
  const { data, error } = await supabase.rpc('my_account_status').maybeSingle();
  if (error) throw error;
  return (data as AccountStatus | null) ?? { status: 'active', reason: null, changed_at: null };
}

/** What stops the student from deleting their account right now, in words to show them. */
export async function fetchDeletionBlockers(): Promise<string[]> {
  const { data, error } = await supabase.rpc('account_deletion_blockers');
  if (error) throw error;
  return data ?? [];
}

/**
 * Deletes the signed-in student's account through the account function, which also
 * signs them out everywhere. The caller then drops the session on this phone.
 */
export async function deleteAccount(): Promise<void> {
  await callFunction<{ deleted: true }>('account', 'delete');
}
