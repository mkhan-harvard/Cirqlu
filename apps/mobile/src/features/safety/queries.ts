import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ReportReason } from '@cirqlu/shared';

import { chatKeys } from '@/features/chat/queries';
import { listingKeys } from '@/features/listings/queries';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

export const safetyKeys = {
  blocked: (userId: string | undefined) => ['safety', 'blocked', userId] as const,
};

export type BlockedUser = {
  user_id: string;
  display_name: string;
  username: string | null;
  avatar_path: string | null;
  blocked_at: string;
};

export function useBlockedUsers() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: safetyKeys.blocked(userId),
    enabled: !!userId,
    queryFn: async (): Promise<BlockedUser[]> => {
      const { data, error } = await supabase.rpc('my_blocked_users');
      if (error) throw error;
      return data as BlockedUser[];
    },
  });
}

/** True when I have blocked this person (not when they blocked me). */
export function useHaveBlocked(otherUserId: string | undefined) {
  const blocked = useBlockedUsers();
  return !!otherUserId && !!blocked.data?.some((person) => person.user_id === otherUserId);
}

/**
 * Blocks or unblocks someone. Blocking hides each person's listings from the other and
 * stops messages and offers both ways. The blocked person isn't told.
 */
export function useSetBlocked() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ userId, blocked }: { userId: string; blocked: boolean }) => {
      const { error } = blocked
        ? await supabase.rpc('block_user', { p_user_id: userId })
        : await supabase.rpc('unblock_user', { p_user_id: userId });
      if (error) throw error;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['safety'] });
      void queryClient.invalidateQueries({ queryKey: chatKeys.all });
      void queryClient.invalidateQueries({ queryKey: listingKeys.all });
    },
  });
}

export type ReportTarget =
  | { kind: 'user'; userId: string; name: string }
  | { kind: 'listing'; listingId: string; title: string }
  | { kind: 'message'; messageId: string; userId: string; name: string };

export function useReport() {
  return useMutation({
    mutationFn: async ({
      target,
      reason,
      details,
    }: {
      target: ReportTarget;
      reason: ReportReason;
      details: string | null;
    }) => {
      const { error } = await supabase.rpc('report_content', {
        p_reason: reason,
        ...(details ? { p_details: details } : {}),
        ...(target.kind === 'user' ? { p_user_id: target.userId } : {}),
        ...(target.kind === 'listing' ? { p_listing_id: target.listingId } : {}),
        ...(target.kind === 'message' ? { p_message_id: target.messageId } : {}),
      });
      if (error) throw error;
    },
  });
}
