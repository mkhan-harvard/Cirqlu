import 'react-native-url-polyfill/auto';

import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import type { Database } from '@cirqlu/shared';

import { env } from './env';
import { sessionStorage } from './session-storage';

export const supabase = createClient<Database>(env.supabaseUrl, env.supabaseKey, {
  auth: {
    ...(sessionStorage ? { storage: sessionStorage } : {}),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// Native apps don't get browser visibility events, so refresh tokens only while in the
// foreground. Supabase recommends this to avoid refreshing in the background.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      void supabase.auth.startAutoRefresh();
    } else {
      void supabase.auth.stopAutoRefresh();
    }
  });
}
