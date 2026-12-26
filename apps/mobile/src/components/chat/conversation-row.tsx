import { Pressable, View } from 'react-native';

import { timeAgo } from '@cirqlu/shared';

import { ListingImage } from '@/components/listings/listing-image';
import { Text } from '@/components/ui';
import type { ConversationSummary } from '@/features/chat/api';
import { useTheme } from '@/theme';

/** One conversation in the inbox: the listing, the other person and the latest message. */
export function ConversationRow({
  conversation,
  me,
  onPress,
  selected,
}: {
  conversation: ConversationSummary;
  me: string;
  onPress: () => void;
  /** Beside an open chat (the desktop layout): whether this is the one open. */
  selected?: boolean;
}) {
  const { colors, radii, spacing } = useTheme();
  const unread = conversation.unread_count;
  const preview = conversation.last_message_preview ?? 'No messages yet';
  const fromMe = conversation.last_message_sender_id === me;
  const when = conversation.last_message_at ? timeAgo(conversation.last_message_at) : '';
  const label = [
    `${conversation.other_display_name}, about ${conversation.listing_title}`,
    `${fromMe ? 'You: ' : ''}${preview}`,
    unread > 0 ? `${unread} unread` : null,
    when,
  ]
    .filter(Boolean)
    .join('. ');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={`conversation-${conversation.id}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.md,
        ...(selected === undefined
          ? {}
          : {
              paddingHorizontal: spacing.sm,
              borderRadius: radii.md,
              backgroundColor: selected ? colors.primarySoft : 'transparent',
            }),
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <ListingImage
        path={conversation.listing_cover_thumb_path}
        fallbackIcon={conversation.listing_kind === 'service' ? 'calendar' : 'tag'}
        style={{ width: 56, height: 56, borderRadius: radii.md }}
      />
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
            {conversation.other_display_name}
          </Text>
          <Text variant="small" color="textMuted">
            {when}
          </Text>
        </View>
        <Text variant="small" color="textSecondary" numberOfLines={1}>
          {conversation.is_seller ? 'Selling' : 'Buying'} · {conversation.listing_title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text
            variant="caption"
            color={unread > 0 ? 'text' : 'textSecondary'}
            numberOfLines={1}
            style={{ flex: 1, fontWeight: unread > 0 ? '700' : '500' }}
          >
            {fromMe ? `You: ${preview}` : preview}
          </Text>
          {unread > 0 ? (
            <View
              style={{
                minWidth: 20,
                height: 20,
                borderRadius: 10,
                paddingHorizontal: 6,
                backgroundColor: colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text variant="small" color="onPrimary">
                {unread > 99 ? '99+' : unread}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}
