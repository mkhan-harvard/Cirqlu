import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { maxContentWidth, useIsDesktop, useTheme } from '@/theme';

import { IconButton } from './icon-button';
import { Text } from './text';

/** How wide a sheet is when it opens as a dialog in a desktop window. */
const DIALOG_WIDTH = 560;

/**
 * A page sheet that slides up over the screen, with a title, a close button, scrolling
 * content and an optional footer (usually the main button). In the desktop layout it opens
 * as a dialog in the middle of the window instead. The modal unmounts its content once it
 * has closed, so each opening starts fresh.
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
  const { colors, radii, spacing } = useTheme();
  const desktop = useIsDesktop();

  const content = (
    <>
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
    </>
  );

  if (desktop) {
    // On the web the modal itself is the dialog (role, aria-modal, Escape closes it); it
    // takes its name from the title.
    return (
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={onClose}
        aria-label={title}
      >
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            padding: spacing.xl,
            backgroundColor: colors.overlay,
          }}
        >
          {/* Clicking outside closes it. Screen readers and keyboards use the close button. */}
          <Pressable
            aria-hidden
            focusable={false}
            onPress={onClose}
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
          />
          <View
            style={{
              width: '100%',
              maxWidth: DIALOG_WIDTH,
              maxHeight: '90%',
              borderRadius: radii.xl,
              backgroundColor: colors.background,
              overflow: 'hidden',
            }}
            testID={testID}
          >
            {content}
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView
        edges={Platform.OS === 'ios' ? ['bottom'] : ['top', 'bottom']}
        style={{ flex: 1, backgroundColor: colors.background }}
        testID={testID}
      >
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          {content}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
