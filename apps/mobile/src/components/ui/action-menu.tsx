import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { maxContentWidth, useIsDesktop, useTheme } from '@/theme';

import { Icon, type IconName } from './icon';
import { Text } from './text';

/** How wide the menu is when it opens in the middle of a desktop window. */
const DIALOG_WIDTH = 420;

export type MenuAction = {
  label: string;
  icon: IconName;
  onPress: () => void;
  destructive?: boolean;
  testID?: string;
};

/**
 * A list of actions that slides up from the bottom, like a native action sheet. In the
 * desktop layout it opens in the middle of the window.
 */
export function ActionMenu({
  visible,
  actions,
  onClose,
}: {
  visible: boolean;
  actions: readonly MenuAction[];
  onClose: () => void;
}) {
  const { colors, radii, spacing } = useTheme();
  const desktop = useIsDesktop();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={{
          flex: 1,
          backgroundColor: colors.overlay,
          justifyContent: desktop ? 'center' : 'flex-end',
        }}
      >
        {/* Behind the menu rather than around it, so its buttons aren't nested in this one. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close menu"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />
        <SafeAreaView
          edges={['bottom']}
          style={{
            width: '100%',
            maxWidth: desktop ? DIALOG_WIDTH : maxContentWidth,
            alignSelf: 'center',
          }}
        >
          <View
            accessibilityRole="menu"
            style={{
              margin: spacing.md,
              borderRadius: radii.lg,
              backgroundColor: colors.surfaceRaised,
              overflow: 'hidden',
            }}
          >
            {actions.map((action, index) => (
              <Pressable
                key={action.label}
                accessibilityRole="menuitem"
                accessibilityLabel={action.label}
                testID={action.testID}
                onPress={() => {
                  onClose();
                  action.onPress();
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  paddingHorizontal: spacing.lg,
                  minHeight: 56,
                  backgroundColor: pressed ? colors.surface : 'transparent',
                  borderTopWidth: index === 0 ? 0 : 1,
                  borderTopColor: colors.border,
                })}
              >
                <Icon name={action.icon} size={20} color={action.destructive ? 'danger' : 'text'} />
                <Text color={action.destructive ? 'danger' : 'text'} variant="bodyStrong">
                  {action.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            onPress={onClose}
            style={({ pressed }) => ({
              marginHorizontal: spacing.md,
              marginBottom: spacing.md,
              minHeight: 56,
              borderRadius: radii.lg,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? colors.surface : colors.surfaceRaised,
            })}
          >
            <Text variant="bodyStrong">Cancel</Text>
          </Pressable>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
