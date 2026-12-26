import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { unregisterPush } from '@/features/notifications/push';
import { listingKeys } from '@/features/listings/queries';
import { profileKeys } from '@/features/profile/queries';
import { listenToTopic } from '@/lib/realtime';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

import {
  deleteAccount,
  fetchAccountStatus,
  fetchDeletionBlockers,
  type AccountStatus,
} from './api';
import { setSignedOutNotice } from './signed-out-notice';

export const accountKeys = {
  status: (userId: string | undefined) => ['account', 'status', userId] as const,
  blockers: (userId: string | undefined) => ['account', 'blockers', userId] as const,
};

export function useAccountStatus() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: accountKeys.status(userId),
    enabled: !!userId,
    queryFn: fetchAccountStatus,
  });
}

/** The account's status when it isn't active (the student can read but not post, chat or buy). */
export function useSuspension(): AccountStatus | null {
  const { data } = useAccountStatus();
  return data && data.status !== 'active' ? data : null;
}

export const BANNED_NOTICE =
  'Cirqlu banned this account for breaking the community guidelines. Contact Cirqlu support if you think this is a mistake.';

/**
 * Keeps the account's status current while the app is open: a moderator's decision shows
 * at once, and a banned account is signed out.
 */
export function useAccountLive() {
  const queryClient = useQueryClient();
  const { session, signOut } = useAuth();
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) return;
    return listenToTopic(`user:${userId}`, (event, payload) => {
      if (event !== 'account') return;
      if (payload.status === 'banned') {
        setSignedOutNotice(BANNED_NOTICE);
        void signOut();
        return;
      }
      void queryClient.invalidateQueries({ queryKey: accountKeys.status(userId) });
      void queryClient.invalidateQueries({ queryKey: profileKeys.me(userId) });
      // Listings come down with a suspension and go back up with reactivation.
      void queryClient.invalidateQueries({ queryKey: listingKeys.all });
    });
  }, [userId, queryClient, signOut]);
}

export function useDeletionBlockers() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: accountKeys.blockers(userId),
    enabled: !!userId,
    queryFn: fetchDeletionBlockers,
    // Orders and earnings change elsewhere; check again each time the screen opens.
    staleTime: 0,
  });
}

/**
 * Deletes the account, then forgets the session on this phone. The account function has
 * already signed the student out everywhere, so there's nothing to tell the server.
 */
export function useDeleteAccount() {
  return useMutation({
    mutationFn: async () => {
      await unregisterPush().catch(() => undefined);
      await deleteAccount();
      setSignedOutNotice('Your account was deleted. Thanks for using Cirqlu.');
      await supabase.auth.signOut({ scope: 'local' });
    },
  });
}
