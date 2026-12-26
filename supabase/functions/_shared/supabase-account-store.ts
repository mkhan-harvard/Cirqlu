import type { SupabaseClient } from '@supabase/supabase-js';

import type { AccountStore } from './accounts.ts';
import { DatabaseError } from './order-store.ts';

/** Files removed per Storage request. */
const BATCH = 100;

/**
 * Account deletion against Supabase: the functions from migration 0005, Storage and the
 * Auth admin API. Needs a service-role client.
 */
export function supabaseAccountStore(client: SupabaseClient): AccountStore {
  async function rpc<T>(fn: string, args: Record<string, unknown>, what: string): Promise<T> {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new DatabaseError(error.message || `Could not ${what}.`, error.code ?? null);
    return data as T;
  }

  return {
    async deleteAccountData(userId) {
      await rpc('delete_account_data', { p_user_id: userId }, 'delete the account');
    },

    async deleteFiles(userId) {
      const files =
        (await rpc<{ bucket_id: string; name: string }[] | null>(
          'account_files',
          { p_user_id: userId },
          "list the account's photos",
        )) ?? [];
      const byBucket = new Map<string, string[]>();
      for (const file of files) {
        byBucket.set(file.bucket_id, [...(byBucket.get(file.bucket_id) ?? []), file.name]);
      }
      for (const [bucket, names] of byBucket) {
        for (let start = 0; start < names.length; start += BATCH) {
          const { error } = await client.storage
            .from(bucket)
            .remove(names.slice(start, start + BATCH));
          if (error) throw new Error(`Could not delete photos in ${bucket}: ${error.message}`);
        }
      }
      return files.length;
    },

    async deleteSignIn(userId) {
      // A soft delete keeps the user's id, which orders and chats point to, and frees the
      // email address. Auth signs the user out everywhere.
      const { error } = await client.auth.admin.deleteUser(userId, true);
      if (error && error.status !== 404) {
        throw new Error(`Could not delete the sign-in: ${error.message}`);
      }
    },

    async unfinishedDeletions() {
      return (
        (await rpc<string[] | null>('unfinished_account_deletions', {}, 'list deletions')) ?? []
      );
    },
  };
}
