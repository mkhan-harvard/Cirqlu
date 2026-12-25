import { useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { CONDITION_LABELS, formatDuration, formatListingPrice } from '@cirqlu/shared';

import { Text } from '@/components/ui';
import type { ListingCardData } from '@/features/listings/api';
import { categoryIcon, useCategoryMap } from '@/features/listings/queries';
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
}: {
  listing: ListingCardData;
  /** Show Draft, Sold and similar badges (on the seller's own lists). */
  showStatus?: boolean;
}) {
  const router = useRouter();
  const { radii, spacing } = useTheme();
  const category = useCategoryMap().get(listing.category_id);
  const price = formatListingPrice(listing.price_cents, listing.price_unit);
  const details = cardDetails(listing);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${listing.title}, ${price}`}
      onPress={() => router.push({ pathname: '/listing/[id]', params: { id: listing.id } })}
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
        {showStatus && listing.status !== 'active' ? (
          <View style={{ position: 'absolute', top: spacing.sm, left: spacing.sm }}>
            <StatusBadge status={listing.status} />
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
