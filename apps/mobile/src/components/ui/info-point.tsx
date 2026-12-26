import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Icon, type IconName } from './icon';
import { Text } from './text';

/** An icon beside a short title and a sentence or two, for explaining a feature in steps. */
export function InfoPoint({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md }}>
      <Icon name={icon} size={22} color="primary" />
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="caption" color="textSecondary">
          {body}
        </Text>
      </View>
    </View>
  );
}
