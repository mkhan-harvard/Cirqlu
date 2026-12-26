import { Pressable, View } from 'react-native';

import { formatListingPrice } from '@cirqlu/shared';

import { ListingImage } from '@/components/listings/listing-image';
import { Badge, Icon, Text } from '@/components/ui';
import type { ConversationSummary } from '@/features/chat/api';
import { useTheme } from '@/theme';

const statusBadges = {
  reserved: { label: 'Reserved', tone: 'warning' },
  sold: { label: 'Sold', tone: 'success' },
  archived: { label: 'No longer listed', tone: 'neutral' },
  draft: { label: 'No longer listed', tone: 'neutral' },
  removed: { label: 'No longer listed', tone: 'neutral' },
} as const;

/** The listing a chat is about, pinned above the messages. */
export function ListingStrip({
  conversation,
  onPress,
}: {
  conversation: ConversationSummary;
  onPress: () => void;
}) {
  const { colors, radii, spacing } = useTheme();
  const status =
    conversation.listing_status === 'active' ? null : statusBadges[conversation.listing_status];
  const price = formatListingPrice(
    conversation.listing_price_cents,
    conversation.listing_price_unit,
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View listing: ${conversation.listing_title}, ${price}`}
      onPress={onPress}
      testID="chat-listing"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
        backgroundColor: pressed ? colors.surface : colors.background,
      })}
    >
      <ListingImage
        path={conversation.listing_cover_thumb_path}
        fallbackIcon={conversation.listing_kind === 'service' ? 'calendar' : 'tag'}
        style={{ width: 44, height: 44, borderRadius: radii.sm }}
      />
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Text variant="caption" numberOfLines={1}>
          {conversation.listing_title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="caption" color="primary">
            {price}
          </Text>
          {status ? <Badge label={status.label} tone={status.tone} /> : null}
        </View>
      </View>
      <Icon name="chevronRight" size={16} color="textMuted" />
    </Pressable>
  );
}
