import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@cirqlu/shared';

import { env } from './env';

let client: SupabaseClient<Database> | null = null;

/**
 * The browser's Supabase client, signed in as the staff member. Made on first use: pages
 * are prerendered at build time, where there's no browser storage to keep a session in.
 */
export function supabase(): SupabaseClient<Database> {
  client ??= createClient<Database>(env.supabaseUrl, env.supabaseKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      // Kept apart from anything else on the same origin, such as the web build of the app.
      storageKey: 'cirqlu-console-auth',
    },
  });
  return client;
}

/** A public URL in one of the image buckets (listing photos, avatars, shop images). */
export function publicImageUrl(bucket: 'listing-media' | 'avatars' | 'shop-media', path: string) {
  return supabase().storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
