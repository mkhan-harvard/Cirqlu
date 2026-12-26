import { FlashList, type ViewToken } from '@shopify/flash-list';
import type { ReactElement } from 'react';
import { ActivityIndicator, RefreshControl, useWindowDimensions, View } from 'react-native';

import { FeedAd } from '@/components/ads/feed-ad';
import { useAds } from '@/features/ads/ads-provider';
import type { ListingCardData } from '@/features/listings/api';
import { promotionActivity } from '@/features/promotions/activity';
import { isDesktopWidth, SIDE_NAV_WIDTH, useTheme } from '@/theme';

import { cardPadding, gridColumns, gridRows, type GridRow } from './grid-rows';
import { ListingCard } from './listing-card';

/** Widest the grid gets on tablets, and in the web app's desktop layout. */
const MAX_GRID_WIDTH = 960;
const MAX_DESKTOP_GRID_WIDTH = 1440;

/** A promoted card counts as seen once half of it has been on screen for half a second. */
const VIEWABILITY = { itemVisiblePercentThreshold: 50, minimumViewTime: 500 };

/**
 * Listing cards with infinite scroll and pull to refresh: two to a row on phones, up to five
 * in a wide browser window.
 */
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
  const { width: windowWidth } = useWindowDimensions();
  const gap = spacing.md;
  // The grid fills the screen beside the side menu (desktop) or on its own.
  const desktop = isDesktopWidth(windowWidth);
  const maxWidth = desktop ? MAX_DESKTOP_GRID_WIDTH : MAX_GRID_WIDTH;
  const available = Math.min(windowWidth - (desktop ? SIDE_NAV_WIDTH : 0), maxWidth);
  const columns = gridColumns(available - spacing.xl * 2, gap);
  const rows = gridRows(listings, ads && ready, columns);

  const onViewableItemsChanged = ({ changed }: { changed: ViewToken<GridRow>[] }) => {
    if (!promotedIds || showStatus) return;
    for (const { isViewable, item } of changed) {
      if (isViewable && item?.type === 'listing' && promotedIds.has(item.listing.id)) {
        promotionActivity.seen(item.listing.id);
      }
    }
  };

  return (
    <View style={{ flex: 1, width: '100%', maxWidth, alignSelf: 'center' }}>
      <FlashList
        // A new list when the number of columns changes (the window was resized).
        key={`columns-${columns}`}
        testID={testID}
        data={rows}
        numColumns={columns}
        keyExtractor={(row) => (row.type === 'ad' ? row.id : row.listing.id)}
        getItemType={(row) => row.type}
        overrideItemLayout={(layout, row) => {
          if (row.type === 'ad') layout.span = columns;
        }}
        renderItem={({ item: row }) =>
          row.type === 'ad' ? (
            <FeedAd />
          ) : (
            <View
              style={{
                flex: 1,
                ...cardPadding(row.column, columns, gap),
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
