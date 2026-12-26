import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { MAX_MESSAGE_LENGTH, mentionsOffAppContact } from '@cirqlu/shared';

import { IconButton, Text } from '@/components/ui';
import { useTheme } from '@/theme';

/** The message box: a photo button, the text field and send. */
export function Composer({
  onSend,
  onPickPhoto,
  disabled = false,
}: {
  onSend: (text: string) => void;
  onPickPhoto: () => void;
  disabled?: boolean;
}) {
  const { colors, radii, spacing, typography } = useTheme();
  const [text, setText] = useState('');
  const trimmed = text.trim();
  const offApp = mentionsOffAppContact(text);

  const send = () => {
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setText('');
  };

  return (
    <View style={{ gap: spacing.xs }}>
      {offApp ? (
        <Text variant="small" color="warning" testID="composer-warning">
          Payments outside Cirqlu, like Venmo, Zelle or Cash App, aren't covered by Buyer
          Protection.
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }}>
        <IconButton
          icon="photo"
          label="Send a photo"
          onPress={onPickPhoto}
          disabled={disabled}
          testID="composer-photo"
        />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Message"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={MAX_MESSAGE_LENGTH}
          editable={!disabled}
          accessibilityLabel="Message"
          testID="composer-input"
          style={[
            typography.body,
            {
              flex: 1,
              color: colors.text,
              backgroundColor: colors.surface,
              borderRadius: radii.lg,
              paddingHorizontal: spacing.md,
              paddingTop: spacing.sm,
              paddingBottom: spacing.sm,
              minHeight: 40,
              maxHeight: 120,
            },
          ]}
        />
        <IconButton
          icon="send"
          label="Send"
          onPress={send}
          disabled={disabled || !trimmed}
          color="primary"
          testID="composer-send"
        />
      </View>
    </View>
  );
}
