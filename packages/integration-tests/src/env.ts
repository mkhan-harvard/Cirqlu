import { createClient } from '@supabase/supabase-js';

import type { Database } from '@cirqlu/shared';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (global setup should have set it)`);
  return value;
}

export const apiUrl = () => required('SUPABASE_API_URL');
export const publishableKey = () => required('SUPABASE_PUBLISHABLE_KEY');
export const mailpitUrl = () => required('SUPABASE_MAILPIT_URL');

/** A client with the public key, like the mobile app. Sessions stay in memory. */
export function publicClient() {
  return createClient<Database>(apiUrl(), publishableKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Service-role client for setup and cleanup only. */
export function adminClient() {
  return createClient<Database>(apiUrl(), required('SUPABASE_SECRET_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** A unique address on a seeded campus domain, so runs don't collide. */
export function uniqueEmail(domain: string): string {
  return `it.${Date.now().toString(36)}.${Math.random().toString(36).slice(2, 8)}@${domain}`;
}
