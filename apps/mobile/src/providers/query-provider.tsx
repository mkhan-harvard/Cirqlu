import {
  focusManager,
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';

import { reportError } from '@/lib/monitoring';

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        // Failures the app has no words for go to Sentry, tagged with the feature (the
        // query key's first part). Expected ones, like no signal, don't.
        queryCache: new QueryCache({
          onError: (error, query) => reportError(error, String(query.queryKey[0])),
        }),
        mutationCache: new MutationCache({ onError: (error) => reportError(error, 'change') }),
        defaultOptions: {
          queries: { staleTime: 30_000, retry: 1 },
          mutations: { retry: 0 },
        },
      }),
  );

  // Refetch stale queries when the app returns to the foreground.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (state) => {
      focusManager.setFocused(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
