import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { unregisterPush } from '@/features/notifications/push';
import { resetUser } from '@/lib/analytics';
import { setMonitoringUser } from '@/lib/monitoring';
import { leaveAllTopics } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';

type AuthContextValue = {
  session: Session | null;
  /** True until the stored session has been read on startup. */
  isLoading: boolean;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setIsLoading(false);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setIsLoading(false);
      // Never show one person's cached data to the next person on this device.
      if (event === 'SIGNED_OUT') {
        leaveAllTopics();
        queryClient.clear();
        resetUser();
        setMonitoringUser(null);
      }
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [queryClient]);

  const signOut = useCallback(async () => {
    // Stop pushes for this account to this phone while still allowed to.
    await unregisterPush().catch(() => undefined);
    await supabase.auth.signOut();
  }, []);

  const value = useMemo(() => ({ session, isLoading, signOut }), [session, isLoading, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
