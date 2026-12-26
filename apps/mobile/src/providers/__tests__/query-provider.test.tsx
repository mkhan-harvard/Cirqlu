import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { reportError } from '@/lib/monitoring';

import { QueryProvider } from '../query-provider';

// '@/lib/monitoring' is a mock (jest.setup.ts): reportError decides what reaches Sentry.

/** The provider's own client, kept so each test can empty it afterwards. */
const kept: { client?: QueryClient } = {};
function KeepClient() {
  const client = useQueryClient();
  useEffect(() => {
    kept.client = client;
  }, [client]);
  return null;
}

afterEach(async () => {
  // Unmounting starts a 5-minute timer for each unused query and change, which would keep
  // Jest running. Unmount first, then clear(), which stops those timers.
  await cleanup();
  kept.client?.clear();
  kept.client = undefined;
});

function FailingQuery({ error }: { error: unknown }) {
  const query = useQuery({
    queryKey: ['orders', 'order-1'],
    queryFn: () => Promise.reject(error),
    retry: false,
  });
  return <Text>{query.isError ? 'failed' : 'loading'}</Text>;
}

function FailingChange({ error }: { error: unknown }) {
  const { mutate, isError } = useMutation({ mutationFn: () => Promise.reject(error) });
  useEffect(() => mutate(), [mutate]);
  return <Text>{isError ? 'failed' : 'saving'}</Text>;
}

describe('QueryProvider', () => {
  it('hands failed queries to reportError with their feature', async () => {
    const error = new Error('boom');
    await render(
      <QueryProvider>
        <KeepClient />
        <FailingQuery error={error} />
      </QueryProvider>,
    );
    await waitFor(() => expect(screen.getByText('failed')).toBeTruthy());
    expect(reportError).toHaveBeenCalledWith(error, 'orders');
  });

  it('hands failed changes to reportError', async () => {
    const error = new Error('boom');
    await render(
      <QueryProvider>
        <KeepClient />
        <FailingChange error={error} />
      </QueryProvider>,
    );
    await waitFor(() => expect(screen.getByText('failed')).toBeTruthy());
    expect(jest.mocked(reportError)).toHaveBeenCalledWith(error, 'change');
  });
});
