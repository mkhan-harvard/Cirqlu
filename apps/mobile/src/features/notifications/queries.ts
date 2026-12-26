import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { NotificationKind, Tables } from '@cirqlu/shared';

import { chatKeys } from '@/features/chat/queries';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

export type AppNotification = Pick<
  Tables<'notifications'>,
  'id' | 'kind' | 'title' | 'body' | 'data' | 'read_at' | 'created_at'
>;

export const notificationKeys = {
  list: (userId: string | undefined) => ['notifications', userId] as const,
};

/** Chat messages live in the inbox; the notification list is for everything else. */
const LISTED_KINDS: NotificationKind[] = [
  'offer_received',
  'offer_countered',
  'offer_accepted',
  'offer_declined',
  'offer_withdrawn',
  'offer_expired',
];

export function useNotifications() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: notificationKeys.list(userId),
    enabled: !!userId,
    queryFn: async (): Promise<AppNotification[]> => {
      const { data, error } = await supabase
        .from('notifications')
        .select('id, kind, title, body, data, read_at, created_at')
        .in('kind', LISTED_KINDS)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });
}

/** Marks everything in the notification list read. */
export function useMarkNotificationsRead() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id;
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('mark_notifications_read', {});
      if (error) throw error;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chatKeys.unread(userId) });
    },
  });
}

/** The conversation a notification is about, if any. */
export function notificationConversationId(
  notification: Pick<AppNotification, 'data'>,
): string | null {
  const data = notification.data;
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const id = (data as Record<string, unknown>).conversation_id;
    if (typeof id === 'string') return id;
  }
  return null;
}
