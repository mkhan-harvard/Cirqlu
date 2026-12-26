import { FlashList, type ViewToken } from '@shopify/flash-list';
import type { ReactElement } from 'react';
import { ActivityIndicator, RefreshControl, View } from 'react-native';

import { FeedAd } from '@/components/ads/feed-ad';
import { useAds } from '@/features/ads/ads-provider';
import type { ListingCardData } from '@/features/listings/api';
import { promotionActivity } from '@/features/promotions/activity';
import { useTheme } from '@/theme';

import { gridRows, type GridRow } from './grid-rows';
import { ListingCard } from './listing-card';

/** Widest the grid gets on tablets and the web. */
const MAX_GRID_WIDTH = 960;

/** A promoted card counts as seen once half of it has been on screen for half a second. */
const VIEWABILITY = { itemVisiblePercentThreshold: 50, minimumViewTime: 500 };

/** Two columns of listing cards with infinite scroll and pull to refresh. */
export function ListingGrid({
  listings,
  promotedIds,
  ads = false,
  header,
  empty,
  onEndReached,
  loadingMore = false,
  refreshing = false,
  onRefresh,
  showStatus = false,
  testID,
}: {
  listings: ListingCardData[];
  /** Listings shown as promoted: labeled, with their views and opens counted for the seller. */
  promotedIds?: ReadonlySet<string>;
  /** Show an ad between every few rows (the home feed), once ads may load. */
  ads?: boolean;
  header?: ReactElement;
  /** Shown when there are no listings: a loading, empty or error state. */
  empty?: ReactElement;
  onEndReached?: () => void;
  loadingMore?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** The seller's own lists: status badges, and promotions labeled but not counted. */
  showStatus?: boolean;
  testID?: string;
}) {
  const { colors, spacing } = useTheme();
  const { ready } = useAds();
  const gap = spacing.md;
  const rows = gridRows(listings, ads && ready);

  const onViewableItemsChanged = ({ changed }: { changed: ViewToken<GridRow>[] }) => {
    if (!promotedIds || showStatus) return;
    for (const { isViewable, item } of changed) {
      if (isViewable && item?.type === 'listing' && promotedIds.has(item.listing.id)) {
        promotionActivity.seen(item.listing.id);
      }
    }
  };

  return (
    <View style={{ flex: 1, width: '100%', maxWidth: MAX_GRID_WIDTH, alignSelf: 'center' }}>
      <FlashList
        testID={testID}
        data={rows}
        numColumns={2}
        keyExtractor={(row) => (row.type === 'ad' ? row.id : row.listing.id)}
        getItemType={(row) => row.type}
        overrideItemLayout={(layout, row) => {
          if (row.type === 'ad') layout.span = 2;
        }}
        renderItem={({ item: row }) =>
          row.type === 'ad' ? (
            <FeedAd />
          ) : (
            <View
              style={{
                flex: 1,
                paddingLeft: row.column === 0 ? 0 : gap / 2,
                paddingRight: row.column === 0 ? gap / 2 : 0,
                paddingBottom: spacing.xl,
              }}
            >
              <ListingCard
                listing={row.listing}
                showStatus={showStatus}
                promoted={promotedIds?.has(row.listing.id) ?? false}
              />
            </View>
          )
        }
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.lg }} />
          ) : null
        }
        contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl }}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.6}
        viewabilityConfig={VIEWABILITY}
        onViewableItemsChanged={onViewableItemsChanged}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.primary}
            />
          ) : undefined
        }
      />
    </View>
  );
}
