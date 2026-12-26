// Deno entry point. Supabase sets SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for every
// function; set NOTIFY_SECRET (and EXPO_ACCESS_TOKEN if the Expo project requires it) with
// `supabase secrets set`.
import { createClient } from '@supabase/supabase-js';

import { sendExpoPushBatch } from '../_shared/expo-push.ts';
import { supabasePushStore } from '../_shared/supabase-push-store.ts';
import { createNotifyApp } from './app.ts';

function required(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const client = createClient(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});
const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');

const app = createNotifyApp({
  secret: required('NOTIFY_SECRET'),
  store: supabasePushStore(client),
  send: (messages) => sendExpoPushBatch(messages, { fetch, accessToken }),
});

Deno.serve(app.fetch);
