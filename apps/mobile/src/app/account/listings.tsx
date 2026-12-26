import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ListingGrid } from '@/components/listings/listing-grid';
import { EmptyState, ErrorState, LoadingState, SegmentedControl } from '@/components/ui';
import type { MyListingsTab } from '@/features/listings/api';
import { useMyListings } from '@/features/listings/queries';
import { useMyPromotedListingIds } from '@/features/promotions/queries';
import { friendlyError } from '@/lib/errors';
import { usePullToRefresh } from '@/lib/use-pull-to-refresh';
import { useTheme } from '@/theme';

const tabs = [
  { value: 'active', label: 'Live' },
  { value: 'draft', label: 'Drafts' },
  { value: 'sold', label: 'Sold' },
  { value: 'archived', label: 'Archived' },
] as const;

const emptyCopy: Record<MyListingsTab, { title: string; body: string }> = {
  active: { title: 'Nothing live', body: 'Post something and it shows up here.' },
  draft: { title: 'No drafts', body: 'Listings you save without posting wait here.' },
  sold: { title: 'Nothing sold yet', body: 'When you mark a listing sold, it moves here.' },
  archived: { title: 'Nothing archived', body: 'Archive a listing to take it down for a while.' },
};

export default function MyListingsScreen() {
  const router = useRouter();
  const { spacing } = useTheme();
  const [tab, setTab] = useState<MyListingsTab>('active');
  const listings = useMyListings(tab);
  const promoted = useMyPromotedListingIds();
  const { refreshing, onRefresh } = usePullToRefresh(() =>
    Promise.all([listings.refetch(), promoted.refetch()]),
  );

  return (
    <ListingGrid
      listings={listings.data ?? []}
      promotedIds={promoted.data}
      showStatus
      header={
        <View style={{ paddingVertical: spacing.lg }}>
          <SegmentedControl
            options={tabs}
            value={tab}
            onChange={setTab}
            testID="my-listings-tabs"
          />
        </View>
      }
      empty={
        listings.isPending ? (
          <LoadingState />
        ) : listings.isError ? (
          <ErrorState
            message={friendlyError(listings.error)}
            onRetry={() => void listings.refetch()}
          />
        ) : (
          <EmptyState
            icon="tag"
            title={emptyCopy[tab].title}
            body={emptyCopy[tab].body}
            {...(tab === 'active'
              ? { actionLabel: 'Post a listing', onAction: () => router.navigate('/sell') }
              : {})}
          />
        )
      }
      refreshing={refreshing}
      onRefresh={onRefresh}
      testID="my-listings"
    />
  );
}
