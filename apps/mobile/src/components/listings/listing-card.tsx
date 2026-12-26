import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { CONDITION_LABELS, formatDuration, formatListingPrice } from '@cirqlu/shared';

import { Badge, Text } from '@/components/ui';
import type { ListingCardData } from '@/features/listings/api';
import { categoryIcon, useCategoryMap } from '@/features/listings/queries';
import { promotionActivity } from '@/features/promotions/activity';
import { useTheme } from '@/theme';

import { ListingImage } from './listing-image';
import { StatusBadge } from './status-badge';

/** "Like new", "45 min", "Negotiable": the details under a card's title. */
export function cardDetails(listing: ListingCardData): string {
  const details: string[] = [];
  if (listing.kind === 'item' && listing.condition)
    details.push(CONDITION_LABELS[listing.condition]);
  if (listing.kind === 'service' && listing.duration_minutes) {
    details.push(formatDuration(listing.duration_minutes));
  }
  if (listing.negotiable && listing.price_cents > 0) details.push('Negotiable');
  return details.join(' · ');
}

export function ListingCard({
  listing,
  showStatus = false,
  promoted = false,
}: {
  listing: ListingCardData;
  /** Show Draft, Sold and similar badges (on the seller's own lists). */
  showStatus?: boolean;
  /** Label the card "Promoted". Outside the seller's own lists, opening it counts as a click. */
  promoted?: boolean;
}) {
  const router = useRouter();
  const { radii, spacing } = useTheme();
  const category = useCategoryMap().get(listing.category_id);
  const price = formatListingPrice(listing.price_cents, listing.price_unit);
  const details = cardDetails(listing);
  const status = showStatus && listing.status !== 'active';

  const open = () => {
    if (promoted && !showStatus) promotionActivity.opened(listing.id);
    router.push({ pathname: '/listing/[id]', params: { id: listing.id } });
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${promoted ? 'Promoted: ' : ''}${listing.title}, ${price}`}
      onPress={open}
      testID={`listing-card-${listing.id}`}
      style={({ pressed }) => ({ gap: spacing.sm, opacity: pressed ? 0.75 : 1 })}
    >
      <View>
        <ListingImage
          path={listing.cover_thumb_path}
          fallbackIcon={categoryIcon(category)}
          recyclingKey={listing.id}
          style={{ width: '100%', aspectRatio: 1, borderRadius: radii.lg }}
        />
        {status || promoted ? (
          <View
            style={{
              position: 'absolute',
              top: spacing.sm,
              left: spacing.sm,
              right: spacing.sm,
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: spacing.xs,
            }}
          >
            {status ? <StatusBadge status={listing.status} /> : null}
            {promoted ? <Badge label="Promoted" tone="primary" icon="promote" /> : null}
          </View>
        ) : null}
      </View>
      <View style={{ gap: spacing.xxs }}>
        <Text variant="bodyStrong">{price}</Text>
        <Text variant="caption" numberOfLines={2}>
          {listing.title}
        </Text>
        {details ? (
          <Text variant="small" color="textMuted" numberOfLines={1}>
            {details}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
