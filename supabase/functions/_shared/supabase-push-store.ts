import type { SupabaseClient } from '@supabase/supabase-js';

import type { ClaimedNotification, PushStore } from './push-delivery.ts';

/**
 * The push queue in Postgres, through claim_push_notifications and
 * finish_push_notifications (migration 0003). Needs a service-role client.
 */
export function supabasePushStore(client: SupabaseClient): PushStore {
  return {
    async claim(ids, limit) {
      const { data, error } = await client.rpc('claim_push_notifications', {
        p_ids: ids,
        p_limit: limit,
      });
      if (error) throw new Error(`Could not claim notifications: ${error.message}`);
      return ((data ?? []) as ClaimedNotification[]).map((row) => ({
        ...row,
        data: row.data ?? {},
        tokens: row.tokens ?? [],
      }));
    },
    async finish(results, deadTokens) {
      const { error } = await client.rpc('finish_push_notifications', {
        p_results: results,
        p_dead_tokens: deadTokens,
      });
      if (error) throw new Error(`Could not record push results: ${error.message}`);
    },
  };
}
