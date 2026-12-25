import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { maxContentWidth, useTheme } from '@/theme';

export type ScreenProps = {
  children: ReactNode;
  /** Scrolls the content; turn off for screens that manage their own lists. */
  scroll?: boolean;
  /** Pinned below the content, above the keyboard (e.g. a primary button). */
  footer?: ReactNode;
  edges?: Edge[];
  padded?: boolean;
};

export function Screen({
  children,
  scroll = true,
  footer,
  edges = ['top', 'bottom'],
  padded = true,
}: ScreenProps) {
  const { colors, spacing } = useTheme();
  const padding = padded ? spacing.xl : 0;

  const content = <View style={[styles.content, { padding, gap: spacing.lg }]}>{children}</View>;

  return (
    <SafeAreaView edges={edges} style={[styles.fill, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        style={styles.fill}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {scroll ? (
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
          >
            {content}
          </ScrollView>
        ) : (
          content
        )}
        {footer ? (
          <View
            style={[
              styles.footer,
              { paddingHorizontal: padding || spacing.xl, paddingBottom: spacing.lg },
            ]}
          >
            {footer}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  footer: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', paddingTop: 8 },
});
