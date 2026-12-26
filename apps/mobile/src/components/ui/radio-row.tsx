import { Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { Icon } from './icon';
import { Text } from './text';

/** One choice in a list where only one can be picked. */
export function RadioRow({
  label,
  hint,
  selected,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={hint ? `${label}, ${hint}` : label}
      accessibilityState={{ checked: selected, disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        minHeight: 44,
        paddingVertical: spacing.xs,
        opacity: disabled ? 0.5 : pressed ? 0.6 : 1,
        backgroundColor: 'transparent',
        borderColor: colors.border,
      })}
    >
      <Icon
        name={selected ? 'radioOn' : 'radioOff'}
        size={22}
        color={selected ? 'primary' : 'textMuted'}
      />
      <View style={{ flex: 1 }}>
        <Text>{label}</Text>
        {hint ? (
          <Text variant="small" color="textSecondary">
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
