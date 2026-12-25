import { Pressable } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

import { Icon, type IconName } from './icon';

/** A round button with just an icon. `label` is read by screen readers. */
export function IconButton({
  icon,
  label,
  onPress,
  color = 'text',
  size = 40,
  filled = false,
  disabled,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: keyof ColorTokens;
  size?: number;
  /** A solid background, for buttons that sit on top of photos. */
  filled?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      testID={testID}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.5 : 1,
        backgroundColor: filled ? colors.surfaceRaised : pressed ? colors.surface : 'transparent',
        borderWidth: filled ? 1 : 0,
        borderColor: colors.border,
      })}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} color={color} />
    </Pressable>
  );
}
