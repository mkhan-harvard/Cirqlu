import { Pressable, View } from 'react-native';

import { Icon, Text } from '@/components/ui';
import { useTheme } from '@/theme';

const STARS = [1, 2, 3, 4, 5] as const;

/** Five stars to show a rating, or to pick one when `onChange` is given. */
export function StarRating({
  value,
  onChange,
  size = 20,
}: {
  value: number;
  onChange?: (rating: number) => void;
  size?: number;
}) {
  const { spacing } = useTheme();
  if (!onChange) {
    return (
      <View
        style={{ flexDirection: 'row', gap: spacing.xxs }}
        accessible
        accessibilityLabel={`${value} out of 5 stars`}
      >
        {STARS.map((star) => (
          <Icon
            key={star}
            name={star <= Math.round(value) ? 'star' : 'starOutline'}
            size={size}
            color={star <= Math.round(value) ? 'warning' : 'textMuted'}
          />
        ))}
      </View>
    );
  }
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm }} accessibilityRole="radiogroup">
      {STARS.map((star) => (
        <Pressable
          key={star}
          accessibilityRole="radio"
          accessibilityLabel={star === 1 ? '1 star' : `${star} stars`}
          accessibilityState={{ checked: value === star }}
          onPress={() => onChange(star)}
          hitSlop={4}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, padding: spacing.xxs })}
          testID={`star-${star}`}
        >
          <Icon
            name={star <= value ? 'star' : 'starOutline'}
            size={size}
            color={star <= value ? 'warning' : 'textMuted'}
          />
        </Pressable>
      ))}
    </View>
  );
}

/** "4.8 ★ · 12 reviews", or null before the first review. */
export function RatingLine({ average, count }: { average: number; count: number }) {
  const { spacing } = useTheme();
  if (count === 0) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      <Icon name="star" size={14} color="warning" />
      <Text variant="caption">
        {average.toFixed(1)} · {count === 1 ? '1 review' : `${count} reviews`}
      </Text>
    </View>
  );
}
