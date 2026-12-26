import { Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { Icon, type IconName } from './icon';
import { Text } from './text';

/** A tappable row with an icon, a label and an optional value, for menus. */
export function ListRow({
  icon,
  label,
  value,
  onPress,
  destructive = false,
  testID,
}: {
  icon: IconName;
  label: string;
  value?: string;
  onPress: () => void;
  /** For rows that lead to something that can't be undone, like deleting the account. */
  destructive?: boolean;
  testID?: string;
}) {
  const { colors, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        minHeight: 48,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: destructive ? colors.dangerSoft : colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icon} size={18} color={destructive ? 'danger' : 'primary'} />
      </View>
      <Text variant="bodyStrong" color={destructive ? 'danger' : 'text'} style={{ flex: 1 }}>
        {label}
      </Text>
      {value ? <Text color="textSecondary">{value}</Text> : null}
      <Icon name="chevronRight" size={16} color="textMuted" />
    </Pressable>
  );
}
