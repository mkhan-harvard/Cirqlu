import { Pressable, View } from 'react-native';

import { Icon, Text } from '@/components/ui';
import type { ChatMessage } from '@/features/chat/api';
import { useTheme } from '@/theme';

import { ChatImage } from './chat-image';

const clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

export function messageTime(iso: string) {
  return clock.format(new Date(iso)).replace(/[\u202f\u00a0]/g, ' ');
}

/** An update from the app in the middle of the chat: "Offer accepted: $18". */
export function SystemNotice({ message }: { message: ChatMessage }) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View
      style={{ alignItems: 'center', paddingVertical: spacing.sm }}
      testID="system-message"
      accessibilityLabel={`${message.body ?? ''}, ${messageTime(message.created_at)}`}
    >
      <View
        style={{
          backgroundColor: colors.surface,
          borderRadius: radii.pill,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.xs,
        }}
      >
        <Text variant="small" color="textSecondary" align="center">
          {message.body} · {messageTime(message.created_at)}
        </Text>
      </View>
    </View>
  );
}

/** A text or photo message. Mine sit on the right in the brand color. */
export function MessageBubble({
  message,
  mine,
  senderName,
  showTime,
  seen,
  onRetry,
}: {
  message: ChatMessage;
  mine: boolean;
  senderName: string;
  showTime: boolean;
  seen: boolean;
  onRetry?: () => void;
}) {
  const { colors, radii, spacing } = useTheme();
  const failed = message.status === 'failed';
  const sending = message.status === 'sending';
  const footer = failed
    ? 'Not sent. Tap to try again.'
    : sending
      ? 'Sending…'
      : seen
        ? `Seen · ${messageTime(message.created_at)}`
        : showTime
          ? messageTime(message.created_at)
          : null;
  const who = mine ? 'You' : senderName;
  const content =
    message.kind === 'image' ? (
      <ChatImage
        path={message.image_path}
        localUri={message.localUri}
        width={message.image_width}
        height={message.image_height}
        label={`Photo from ${who}`}
      />
    ) : (
      <View
        style={{
          backgroundColor: mine ? colors.primary : colors.surface,
          borderRadius: radii.lg,
          borderBottomRightRadius: mine ? radii.sm : radii.lg,
          borderBottomLeftRadius: mine ? radii.lg : radii.sm,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          opacity: sending ? 0.7 : 1,
        }}
      >
        <Text color={mine ? 'onPrimary' : 'text'} selectable>
          {message.body}
        </Text>
      </View>
    );

  return (
    <View
      style={{ alignItems: mine ? 'flex-end' : 'flex-start', paddingVertical: spacing.xxs }}
      testID={mine ? 'message-mine' : 'message-theirs'}
    >
      <Pressable
        disabled={!failed}
        onPress={onRetry}
        accessibilityRole={failed ? 'button' : undefined}
        accessibilityLabel={
          message.kind === 'image' ? `Photo from ${who}` : `${who}: ${message.body ?? ''}`
        }
        accessibilityHint={failed ? 'Sends the message again' : undefined}
        style={{ maxWidth: '80%' }}
      >
        {content}
      </Pressable>
      {footer ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
            marginTop: spacing.xxs,
          }}
        >
          {failed ? <Icon name="retry" size={14} color="danger" /> : null}
          <Text
            variant="small"
            color={failed ? 'danger' : 'textMuted'}
            testID={seen ? 'seen-label' : undefined}
          >
            {footer}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
