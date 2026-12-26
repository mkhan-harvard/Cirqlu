import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { ListingKind } from '@cirqlu/shared';

import { CategoryChips } from '@/components/listings/category-chips';
import { ListingGrid } from '@/components/listings/listing-grid';
import {
  Badge,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Logo,
  SegmentedControl,
  Text,
} from '@/components/ui';
import { useUnreadCounts } from '@/features/chat/queries';
import { useListingSearch } from '@/features/listings/queries';
import { useMyProfile } from '@/features/profile/queries';
import { usePlacedListings } from '@/features/promotions/queries';
import { friendlyError } from '@/lib/errors';
import { usePullToRefresh } from '@/lib/use-pull-to-refresh';
import { useIsDesktop, useTheme } from '@/theme';

const kinds = [
  { value: 'item', label: 'Items' },
  { value: 'service', label: 'Services' },
] as const;

export default function HomeScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const desktop = useIsDesktop();
  const { data: profile } = useMyProfile();
  const { data: unread } = useUnreadCounts();
  const activity = unread?.notifications ?? 0;
  const firstName = profile?.display_name.split(' ')[0] ?? '';

  const [kind, setKind] = useState<ListingKind>('item');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const params = useMemo(
    () => ({ kind, sort: 'newest' as const, ...(categoryId ? { categoryId } : {}) }),
    [kind, categoryId],
  );
  const feed = useListingSearch(params);
  const { listings, promotedIds, refetchPromoted } = usePlacedListings(params, feed.data);
  const { refreshing, onRefresh } = usePullToRefresh(() =>
    Promise.all([feed.refetch(), refetchPromoted()]),
  );

  const header = (
    <View style={{ gap: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.xl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        {/* On desktop the logo heads the side menu instead. */}
        {desktop ? null : <Logo size={24} />}
        <View style={{ flex: 1 }} />
        <IconButton
          icon="search"
          label="Search"
          onPress={() => router.navigate('/search')}
          testID="home-search"
        />
        <IconButton
          icon={activity > 0 ? 'bellFilled' : 'bell'}
          label={activity > 0 ? `Notifications, ${activity} new` : 'Notifications'}
          color={activity > 0 ? 'accent' : 'text'}
          onPress={() => router.push('/notifications')}
          testID="home-notifications"
        />
      </View>
      <View style={{ gap: spacing.xs }}>
        <Text variant="title">Hi {firstName}</Text>
        {profile?.campus ? (
          <Badge label={profile.campus.name} tone="primary" icon="school" />
        ) : null}
      </View>
      <View style={desktop ? { width: 360 } : undefined}>
        <SegmentedControl
          options={kinds}
          value={kind}
          onChange={(next) => {
            setKind(next);
            setCategoryId(null);
          }}
          testID="feed-kind"
        />
      </View>
      <CategoryChips
        kind={kind}
        value={categoryId}
        onChange={setCategoryId}
        allLabel="All"
        testID="feed-category"
      />
    </View>
  );

  const empty = feed.isPending ? (
    <View style={{ paddingVertical: spacing.xxxl }}>
      <LoadingState />
    </View>
  ) : feed.isError ? (
    <ErrorState message={friendlyError(feed.error)} onRetry={() => void feed.refetch()} />
  ) : (
    <EmptyState
      icon={kind === 'item' ? 'tag' : 'scissors'}
      title={categoryId ? 'Nothing here yet' : kind === 'item' ? 'No items yet' : 'No services yet'}
      body={
        kind === 'item'
          ? 'When classmates post things for sale, they show up here.'
          : 'Haircuts, tutoring, moving help: when classmates offer services, they show up here.'
      }
      actionLabel="Post a listing"
      onAction={() => router.navigate('/sell')}
    />
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <ListingGrid
        listings={listings}
        promotedIds={promotedIds}
        ads
        header={header}
        empty={empty}
        onEndReached={() => {
          if (feed.hasNextPage && !feed.isFetchingNextPage) void feed.fetchNextPage();
        }}
        loadingMore={feed.isFetchingNextPage}
        refreshing={refreshing}
        onRefresh={onRefresh}
        testID="feed"
      />
    </SafeAreaView>
  );
}
