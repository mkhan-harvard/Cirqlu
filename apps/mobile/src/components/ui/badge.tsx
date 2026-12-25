import { View } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

import { Icon, type IconName } from './icon';
import { Text } from './text';

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral';

const toneColors: Record<Tone, { fg: keyof ColorTokens; bg: keyof ColorTokens }> = {
  primary: { fg: 'primary', bg: 'primarySoft' },
  success: { fg: 'success', bg: 'successSoft' },
  warning: { fg: 'warning', bg: 'warningSoft' },
  danger: { fg: 'danger', bg: 'dangerSoft' },
  neutral: { fg: 'textSecondary', bg: 'surface' },
};

export function Badge({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: Tone;
  icon?: IconName;
}) {
  const { colors, radii, spacing } = useTheme();
  const { fg, bg } = toneColors[tone];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: spacing.xs,
        backgroundColor: colors[bg],
        borderRadius: radii.pill,
        paddingHorizontal: spacing.sm,
        paddingVertical: spacing.xxs,
      }}
    >
      {icon ? <Icon name={icon} size={14} color={fg} /> : null}
      <Text variant="small" color={fg}>
        {label}
      </Text>
    </View>
  );
}
