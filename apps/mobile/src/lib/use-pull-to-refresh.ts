import { useCallback, useState } from 'react';

/**
 * Pull-to-refresh state. Only the person's pull shows the spinner, not background
 * refetches when the app returns to the foreground.
 */
export function usePullToRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  }, [refetch]);
  return { refreshing, onRefresh };
}
