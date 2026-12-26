import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { maxContentWidth, useTheme } from '@/theme';

import { IconButton } from './icon-button';
import { Text } from './text';

/**
 * A page sheet that slides up over the screen, with a title, a close button, scrolling
 * content and an optional footer (usually the main button). Its content is mounted only
 * while open, so each opening starts fresh.
 */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  footer,
  testID,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  testID?: string;
}) {
  const { colors, spacing } = useTheme();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {visible ? (
        <SafeAreaView
          edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']}
          style={{ flex: 1, backgroundColor: colors.background }}
          testID={testID}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: spacing.xl,
                paddingVertical: spacing.md,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
              }}
            >
              <Text variant="heading" style={{ flex: 1 }} accessibilityRole="header">
                {title}
              </Text>
              <IconButton icon="close" label="Close" onPress={onClose} />
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                padding: spacing.xl,
                gap: spacing.xl,
                width: '100%',
                maxWidth: maxContentWidth,
                alignSelf: 'center',
              }}
            >
              {children}
            </ScrollView>
            {footer ? (
              <View
                style={{
                  paddingHorizontal: spacing.xl,
                  paddingVertical: spacing.md,
                  borderTopWidth: 1,
                  borderTopColor: colors.border,
                  width: '100%',
                  maxWidth: maxContentWidth,
                  alignSelf: 'center',
                  gap: spacing.sm,
                }}
              >
                {footer}
              </View>
            ) : null}
          </KeyboardAvoidingView>
        </SafeAreaView>
      ) : null}
    </Modal>
  );
}
