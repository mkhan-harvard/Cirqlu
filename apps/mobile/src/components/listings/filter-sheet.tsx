import { useState } from 'react';
import { Modal, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CONDITION_LABELS, ITEM_CONDITIONS, type ListingKind } from '@cirqlu/shared';

import { Button, Chip, IconButton, SegmentedControl, Text, TextField } from '@/components/ui';
import type { ListingSort } from '@/features/listings/api';
import {
  DEFAULT_FILTERS,
  priceRangeError,
  SORT_LABELS,
  type SearchFilters,
} from '@/features/listings/filters';
import { maxContentWidth, useTheme } from '@/theme';

import { CategoryChips } from './category-chips';

const kinds = [
  { value: 'all', label: 'Everything' },
  { value: 'item', label: 'Items' },
  { value: 'service', label: 'Services' },
] as const;

const sorts = Object.keys(SORT_LABELS) as ListingSort[];

export function FilterSheet({
  visible,
  filters,
  onApply,
  onClose,
}: {
  visible: boolean;
  filters: SearchFilters;
  onApply: (filters: SearchFilters) => void;
  onClose: () => void;
}) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {/* Mounted only while open, so each opening starts from the applied filters. */}
      {visible ? <FilterSheetBody filters={filters} onApply={onApply} onClose={onClose} /> : null}
    </Modal>
  );
}

function FilterSheetBody({
  filters,
  onApply,
  onClose,
}: {
  filters: SearchFilters;
  onApply: (filters: SearchFilters) => void;
  onClose: () => void;
}) {
  const { colors, spacing } = useTheme();
  const [draft, setDraft] = useState(filters);
  const [priceError, setPriceError] = useState<string | null>(null);
  const update = (changes: Partial<SearchFilters>) => setDraft((d) => ({ ...d, ...changes }));

  const apply = () => {
    const error = priceRangeError(draft);
    setPriceError(error);
    if (!error) onApply(draft);
  };

  return (
    <SafeAreaView
      edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: spacing.xl,
          paddingVertical: spacing.md,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        }}
      >
        <Text variant="heading" style={{ flex: 1 }}>
          Filters
        </Text>
        <IconButton icon="close" label="Close filters" onPress={onClose} />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: spacing.xl,
          gap: spacing.xl,
          width: '100%',
          maxWidth: maxContentWidth,
          alignSelf: 'center',
        }}
      >
        <Section title="Show">
          <SegmentedControl
            options={kinds}
            value={draft.kind ?? 'all'}
            onChange={(value) =>
              update({
                kind: value === 'all' ? null : (value as ListingKind),
                categoryId: null,
              })
            }
            testID="filter-kind"
          />
        </Section>

        {draft.kind ? (
          <Section title="Category">
            <CategoryChips
              kind={draft.kind}
              value={draft.categoryId}
              onChange={(categoryId) => update({ categoryId })}
              allLabel="Any"
              wrap
              testID="filter-category"
            />
          </Section>
        ) : null}

        <Section title="Price">
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Min"
                placeholder="$0"
                value={draft.minPrice}
                onChangeText={(minPrice) => update({ minPrice })}
                keyboardType="decimal-pad"
                testID="filter-min-price"
              />
            </View>
            <View style={{ flex: 1 }}>
              <TextField
                label="Max"
                placeholder="Any"
                value={draft.maxPrice}
                onChangeText={(maxPrice) => update({ maxPrice })}
                keyboardType="decimal-pad"
                testID="filter-max-price"
              />
            </View>
          </View>
          {priceError ? (
            <Text variant="small" color="danger">
              {priceError}
            </Text>
          ) : null}
        </Section>

        {draft.kind !== 'service' ? (
          <Section title="Condition">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {ITEM_CONDITIONS.map((condition) => {
                const selected = draft.conditions.includes(condition);
                return (
                  <Chip
                    key={condition}
                    label={CONDITION_LABELS[condition]}
                    selected={selected}
                    onPress={() =>
                      update({
                        conditions: selected
                          ? draft.conditions.filter((c) => c !== condition)
                          : [...draft.conditions, condition],
                      })
                    }
                  />
                );
              })}
            </View>
          </Section>
        ) : null}

        <Section title="Sort by">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {sorts.map((sort) => (
              <Chip
                key={sort}
                label={SORT_LABELS[sort]}
                selected={draft.sort === sort}
                onPress={() => update({ sort })}
                testID={`sort-${sort}`}
              />
            ))}
          </View>
        </Section>
      </ScrollView>

      <View
        style={{
          flexDirection: 'row',
          gap: spacing.md,
          paddingHorizontal: spacing.xl,
          paddingTop: spacing.md,
          paddingBottom: spacing.lg,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <View style={{ flex: 1 }}>
          <Button
            title="Reset"
            variant="secondary"
            onPress={() => {
              setDraft(DEFAULT_FILTERS);
              setPriceError(null);
            }}
          />
        </View>
        <View style={{ flex: 2 }}>
          <Button title="Show results" onPress={apply} testID="apply-filters" />
        </View>
      </View>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="bodyStrong">{title}</Text>
      {children}
    </View>
  );
}
