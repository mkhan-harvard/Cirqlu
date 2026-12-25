import { FlashList } from '@shopify/flash-list';
import type { ReactElement } from 'react';
import { ActivityIndicator, RefreshControl, View } from 'react-native';

import type { ListingCardData } from '@/features/listings/api';
import { useTheme } from '@/theme';

import { ListingCard } from './listing-card';

/** Widest the grid gets on tablets and the web. */
const MAX_GRID_WIDTH = 960;

/** Two columns of listing cards with infinite scroll and pull to refresh. */
export function ListingGrid({
  listings,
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
  header?: ReactElement;
  /** Shown when there are no listings: a loading, empty or error state. */
  empty?: ReactElement;
  onEndReached?: () => void;
  loadingMore?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  showStatus?: boolean;
  testID?: string;
}) {
  const { colors, spacing } = useTheme();
  const gap = spacing.md;

  return (
    <View style={{ flex: 1, width: '100%', maxWidth: MAX_GRID_WIDTH, alignSelf: 'center' }}>
      <FlashList
        testID={testID}
        data={listings}
        numColumns={2}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <View
            style={{
              flex: 1,
              paddingLeft: index % 2 === 0 ? 0 : gap / 2,
              paddingRight: index % 2 === 0 ? gap / 2 : 0,
              paddingBottom: spacing.xl,
            }}
          >
            <ListingCard listing={item} showStatus={showStatus} />
          </View>
        )}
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
