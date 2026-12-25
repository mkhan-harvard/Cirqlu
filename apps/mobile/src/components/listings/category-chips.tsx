import { ScrollView } from 'react-native';

import type { ListingKind } from '@cirqlu/shared';

import { Chip } from '@/components/ui';
import { categoryIcon, useCategories } from '@/features/listings/queries';
import { useTheme } from '@/theme';

/** A scrolling row of categories for one kind of listing. */
export function CategoryChips({
  kind,
  value,
  onChange,
  allLabel,
  wrap = false,
  testID = 'category',
}: {
  kind: ListingKind;
  value: string | null;
  onChange: (categoryId: string | null) => void;
  /** Adds a first chip that clears the choice, e.g. "All". */
  allLabel?: string;
  /** Wrap onto several lines instead of scrolling sideways (for forms). */
  wrap?: boolean;
  /** Chips get test IDs like `${testID}-furniture`. */
  testID?: string;
}) {
  const { spacing } = useTheme();
  const { data: categories = [] } = useCategories();
  const chips = categories.filter((category) => category.kind === kind);

  const content = (
    <>
      {allLabel ? (
        <Chip label={allLabel} selected={value === null} onPress={() => onChange(null)} />
      ) : null}
      {chips.map((category) => (
        <Chip
          key={category.id}
          label={category.name}
          icon={categoryIcon(category)}
          selected={value === category.id}
          onPress={() => onChange(value === category.id && allLabel ? null : category.id)}
          testID={`${testID}-${category.slug}`}
        />
      ))}
    </>
  );

  if (wrap) {
    return (
      <ScrollView
        scrollEnabled={false}
        contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}
      >
        {content}
      </ScrollView>
    );
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.xl }}
      style={{ marginHorizontal: -spacing.xl, flexGrow: 0 }}
    >
      {content}
    </ScrollView>
  );
}
