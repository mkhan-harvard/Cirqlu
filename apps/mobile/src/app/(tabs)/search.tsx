import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FilterSheet } from '@/components/listings/filter-sheet';
import { ListingGrid } from '@/components/listings/listing-grid';
import {
  Button,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  Text,
} from '@/components/ui';
import {
  countFilters,
  DEFAULT_FILTERS,
  filtersToParams,
  SORT_LABELS,
  type SearchFilters,
} from '@/features/listings/filters';
import { categoryIcon, useCategories, useListingSearch } from '@/features/listings/queries';
import { useRecentSearches } from '@/features/listings/recent-searches';
import { usePlacedListings } from '@/features/promotions/queries';
import { friendlyError } from '@/lib/errors';
import { usePullToRefresh } from '@/lib/use-pull-to-refresh';
import { maxContentWidth, useTheme } from '@/theme';

/** Wait this long after the last keystroke before searching. */
const DEBOUNCE_MS = 300;

export default function SearchScreen() {
  const { colors, radii, spacing, typography } = useTheme();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [sheetOpen, setSheetOpen] = useState(false);
  const recent = useRecentSearches();

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  // Remember what the person searched for when they leave the tab.
  const queryRef = useRef(query);
  useEffect(() => {
    queryRef.current = query;
  }, [query]);
  const { add: addRecent } = recent;
  useFocusEffect(
    useCallback(
      () => () => {
        if (queryRef.current) addRecent(queryRef.current);
      },
      [addRecent],
    ),
  );

  const filterCount = countFilters(filters);
  const searching = query !== '' || filterCount > 0;
  const params = useMemo(() => filtersToParams(query, filters), [query, filters]);
  const results = useListingSearch(params, { enabled: searching });
  const { listings, promotedIds, refetchPromoted } = usePlacedListings(params, results.data, {
    enabled: searching,
  });
  const { refreshing, onRefresh } = usePullToRefresh(() =>
    Promise.all([results.refetch(), refetchPromoted()]),
  );

  const runSearch = (value: string) => {
    setText(value);
    setQuery(value.trim());
    addRecent(value);
  };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.xl,
          paddingVertical: spacing.md,
          width: '100%',
          maxWidth: maxContentWidth,
          alignSelf: 'center',
        }}
      >
        <View
          style={{
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            minHeight: 44,
            paddingHorizontal: spacing.md,
            borderRadius: radii.md,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Icon name="search" size={18} color="textMuted" />
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => runSearch(text)}
            placeholder="Search textbooks, haircuts, bikes…"
            placeholderTextColor={colors.textMuted}
            accessibilityLabel="Search listings"
            returnKeyType="search"
            autoCorrect={false}
            maxLength={100}
            style={[typography.body, { flex: 1, color: colors.text, paddingVertical: spacing.sm }]}
            testID="search-input"
          />
          {text ? (
            <IconButton
              icon="close"
              label="Clear search"
              size={28}
              color="textMuted"
              onPress={() => {
                setText('');
                setQuery('');
              }}
            />
          ) : null}
        </View>
        <View>
          <IconButton
            icon="filter"
            label={filterCount > 0 ? `Filters, ${filterCount} on` : 'Filters'}
            onPress={() => setSheetOpen(true)}
            filled
            size={44}
            testID="open-filters"
          />
          {filterCount > 0 ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: -4,
                right: -4,
                minWidth: 18,
                height: 18,
                borderRadius: 9,
                paddingHorizontal: 4,
                backgroundColor: colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text variant="small" color="onPrimary">
                {filterCount}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {searching ? (
        <ListingGrid
          listings={listings}
          promotedIds={promotedIds}
          header={
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: spacing.md,
              }}
            >
              <Text variant="caption" color="textSecondary">
                {query ? `Results for “${query}”` : 'Filtered listings'}
              </Text>
              <Text variant="small" color="textMuted">
                {SORT_LABELS[filters.sort]}
              </Text>
            </View>
          }
          empty={
            results.isPending ? (
              <View style={{ paddingVertical: spacing.xxxl }}>
                <LoadingState />
              </View>
            ) : results.isError ? (
              <ErrorState
                message={friendlyError(results.error)}
                onRetry={() => void results.refetch()}
              />
            ) : (
              <EmptyState
                icon="search"
                title="No matches"
                body="Try other words, or loosen your filters."
                {...(filterCount > 0
                  ? { actionLabel: 'Clear filters', onAction: () => setFilters(DEFAULT_FILTERS) }
                  : {})}
              />
            )
          }
          onEndReached={() => {
            if (results.hasNextPage && !results.isFetchingNextPage) void results.fetchNextPage();
          }}
          loadingMore={results.isFetchingNextPage}
          refreshing={refreshing}
          onRefresh={onRefresh}
          testID="search-results"
        />
      ) : (
        <Browse
          recent={recent.items}
          onPickRecent={runSearch}
          onClearRecent={recent.clear}
          onPickCategory={(kind, categoryId) =>
            setFilters({ ...DEFAULT_FILTERS, kind, categoryId, sort: 'newest' })
          }
        />
      )}

      <FilterSheet
        visible={sheetOpen}
        filters={filters}
        onApply={(next) => {
          setFilters(next);
          setSheetOpen(false);
        }}
        onClose={() => setSheetOpen(false)}
      />
    </SafeAreaView>
  );
}

/** What the tab shows before a search: recent searches and every category. */
function Browse({
  recent,
  onPickRecent,
  onClearRecent,
  onPickCategory,
}: {
  recent: string[];
  onPickRecent: (query: string) => void;
  onClearRecent: () => void;
  onPickCategory: (kind: 'item' | 'service', categoryId: string) => void;
}) {
  const { spacing } = useTheme();
  const { data: categories = [] } = useCategories();

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerStyle={{
        padding: spacing.xl,
        paddingTop: spacing.sm,
        gap: spacing.xl,
        width: '100%',
        maxWidth: maxContentWidth,
        alignSelf: 'center',
      }}
    >
      {recent.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="heading" style={{ flex: 1 }}>
              Recent
            </Text>
            <Button
              title="Clear"
              variant="ghost"
              size="md"
              fullWidth={false}
              onPress={onClearRecent}
            />
          </View>
          {recent.map((item) => (
            <Pressable
              key={item}
              accessibilityRole="button"
              accessibilityLabel={`Search for ${item}`}
              onPress={() => onPickRecent(item)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                minHeight: 40,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Icon name="history" size={18} color="textMuted" />
              <Text style={{ flex: 1 }} numberOfLines={1}>
                {item}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {(['item', 'service'] as const).map((kind) => (
        <View key={kind} style={{ gap: spacing.md }}>
          <Text variant="heading">{kind === 'item' ? 'Shop items' : 'Book services'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {categories
              .filter((category) => category.kind === kind)
              .map((category) => (
                <Chip
                  key={category.id}
                  label={category.name}
                  icon={categoryIcon(category)}
                  onPress={() => onPickCategory(kind, category.id)}
                  testID={`browse-${category.slug}`}
                />
              ))}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
