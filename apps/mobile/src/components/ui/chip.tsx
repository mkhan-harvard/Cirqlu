import { Pressable } from 'react-native';

import { useTheme } from '@/theme';

import { Icon, type IconName } from './icon';
import { Text } from './text';

export function Chip({
  label,
  selected = false,
  icon,
  onPress,
  testID,
}: {
  label: string;
  selected?: boolean;
  icon?: IconName;
  onPress?: () => void;
  testID?: string;
}) {
  const { colors, radii, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      testID={testID}
      hitSlop={4}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xs,
        minHeight: 36,
        paddingHorizontal: spacing.md,
        borderRadius: radii.pill,
        borderWidth: 1,
        borderColor: selected ? colors.primary : colors.border,
        backgroundColor: selected ? colors.primary : pressed ? colors.border : colors.surface,
      })}
    >
      {icon ? (
        <Icon name={icon} size={16} color={selected ? 'onPrimary' : 'textSecondary'} />
      ) : null}
      <Text variant="caption" color={selected ? 'onPrimary' : 'text'}>
        {label}
      </Text>
    </Pressable>
  );
}
