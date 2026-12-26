import { describe, expect, it, jest } from '@jest/globals';
import { useMutation, useQuery } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react-native';
import { useEffect } from 'react';
import { Text } from 'react-native';

import { reportError } from '@/lib/monitoring';

import { QueryProvider } from '../query-provider';

// '@/lib/monitoring' is a mock (jest.setup.ts): reportError decides what reaches Sentry.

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
        <FailingChange error={error} />
      </QueryProvider>,
    );
    await waitFor(() => expect(screen.getByText('failed')).toBeTruthy());
    expect(jest.mocked(reportError)).toHaveBeenCalledWith(error, 'change');
  });
});
