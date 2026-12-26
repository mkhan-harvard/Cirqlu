import { useQueryClient } from '@tanstack/react-query';

/**
 * After a staff action, everything is read again: one action can change a report, a
 * listing, an account, an order and the queues' sizes at once.
 */
export function useRefreshAll(): () => Promise<void> {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries();
}
