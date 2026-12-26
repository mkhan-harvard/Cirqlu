import { View } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

import { Icon, type IconName } from './icon';
import { IconButton } from './icon-button';
import { Text } from './text';

type Tone = 'info' | 'success' | 'warning' | 'danger';

const tones: Record<Tone, { fg: keyof ColorTokens; bg: keyof ColorTokens; icon: IconName }> = {
  info: { fg: 'primary', bg: 'primarySoft', icon: 'shield' },
  success: { fg: 'success', bg: 'successSoft', icon: 'check' },
  warning: { fg: 'warning', bg: 'warningSoft', icon: 'warning' },
  danger: { fg: 'danger', bg: 'dangerSoft', icon: 'warning' },
};

/** A short message in a tinted box, e.g. "Saved as a draft". */
export function Notice({
  tone = 'info',
  title,
  body,
  icon,
  onDismiss,
}: {
  tone?: Tone;
  title?: string;
  body: string;
  icon?: IconName;
  /** Shows a close button that calls this. */
  onDismiss?: () => void;
}) {
  const { colors, radii, spacing } = useTheme();
  const { fg, bg, icon: defaultIcon } = tones[tone];
  return (
    <View
      accessibilityRole={tone === 'danger' ? 'alert' : undefined}
      style={{
        flexDirection: 'row',
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: radii.md,
        backgroundColor: colors[bg],
      }}
    >
      <Icon name={icon ?? defaultIcon} size={20} color={fg} />
      <View style={{ flex: 1, gap: spacing.xxs }}>
        {title ? <Text variant="bodyStrong">{title}</Text> : null}
        <Text variant="caption" color="textSecondary">
          {body}
        </Text>
      </View>
      {onDismiss ? (
        <View style={{ margin: -spacing.xs }}>
          <IconButton icon="close" label="Dismiss" size={32} onPress={onDismiss} />
        </View>
      ) : null}
    </View>
  );
}
