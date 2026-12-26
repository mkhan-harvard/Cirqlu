import type { ErrorBoundaryProps } from 'expo-router';
import { View } from 'react-native';

import { ErrorState } from '@/components/ui';
import { useTheme } from '@/theme';

/** Shown in place of a screen that crashed while drawing. Sentry gets the error. */
export function ScreenError({ retry }: ErrorBoundaryProps) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }} testID="screen-error">
      <ErrorState
        message="Try again. If it keeps happening, close Cirqlu and open it again."
        onRetry={() => void retry()}
      />
    </View>
  );
}
