import { View } from 'react-native';

import { useTheme } from '@/theme';

import { Text } from './text';

/** Wordmark: a ring for the "circle" of verified classmates, then the name. */
export function Logo({ size = 28 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.3 }}
      accessibilityRole="header"
      accessibilityLabel="Cirqlu"
    >
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: size * 0.2,
          borderColor: colors.primary,
        }}
      />
      <Text
        style={{ fontSize: size, lineHeight: size * 1.15, fontWeight: '800', letterSpacing: -0.5 }}
      >
        cirqlu
      </Text>
    </View>
  );
}
