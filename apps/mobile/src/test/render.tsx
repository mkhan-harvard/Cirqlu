import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';

import type { Category } from '@/features/listings/queries';

export const testCategories: Category[] = [
  { id: 'cat-furniture', kind: 'item', slug: 'furniture', name: 'Furniture', icon: 'furniture' },
  { id: 'cat-textbooks', kind: 'item', slug: 'textbooks', name: 'Textbooks', icon: 'textbooks' },
  {
    id: 'cat-hair',
    kind: 'service',
    slug: 'hair-beauty',
    name: 'Haircuts & beauty',
    icon: 'scissors',
  },
  { id: 'cat-tutoring', kind: 'service', slug: 'tutoring', name: 'Tutoring', icon: 'tutoring' },
];

/** Renders with a query client whose cache already holds the categories. */
export function renderWithQueries(ui: ReactElement) {
  const client = new QueryClient({
    // No retries, no refetching, and no garbage-collection timers left running after a test.
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
  client.setQueryData(['categories'], testCategories);
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  }
  return render(ui, { wrapper: Wrapper });
}
