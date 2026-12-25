import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { ListingGrid } from '@/components/listings/listing-grid';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useSavedListings } from '@/features/listings/queries';
import { friendlyError } from '@/lib/errors';
import { usePullToRefresh } from '@/lib/use-pull-to-refresh';
import { useTheme } from '@/theme';

export default function SavedScreen() {
  const router = useRouter();
  const { spacing } = useTheme();
  const saved = useSavedListings();
  const { refreshing, onRefresh } = usePullToRefresh(saved.refetch);

  return (
    <ListingGrid
      listings={saved.data ?? []}
      showStatus
      header={<View style={{ height: spacing.lg }} />}
      empty={
        saved.isPending ? (
          <LoadingState />
        ) : saved.isError ? (
          <ErrorState message={friendlyError(saved.error)} onRetry={() => void saved.refetch()} />
        ) : (
          <EmptyState
            icon="heart"
            title="Nothing saved yet"
            body="Tap Save on a listing to keep an eye on it."
            actionLabel="Browse listings"
            onAction={() => router.navigate('/')}
          />
        )
      }
      refreshing={refreshing}
      onRefresh={onRefresh}
      testID="saved-listings"
    />
  );
}
