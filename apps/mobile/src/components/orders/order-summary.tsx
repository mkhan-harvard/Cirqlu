import { View } from 'react-native';

import { ListingImage } from '@/components/listings/listing-image';
import { Text } from '@/components/ui';
import type { Order } from '@/features/orders/api';
import { useTheme } from '@/theme';

import { OrderStatusBadge } from './order-status-badge';

export type OrderSummaryProps = Pick<
  Order,
  'title' | 'kind' | 'is_seller' | 'other_display_name' | 'listing_cover_thumb_path' | 'status'
> & { showStatus?: boolean };

/** The listing photo, its title, who's on the other side and the order's status. */
export function OrderSummary({
  title,
  kind,
  is_seller,
  other_display_name,
  listing_cover_thumb_path,
  status,
  showStatus = true,
}: OrderSummaryProps) {
  const { radii, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <ListingImage
        path={listing_cover_thumb_path}
        fallbackIcon={kind === 'service' ? 'scissors' : 'tag'}
        style={{ width: 56, height: 56, borderRadius: radii.md }}
      />
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        <Text variant="caption" color="textSecondary" numberOfLines={1}>
          {is_seller ? `Buyer: ${other_display_name}` : `Seller: ${other_display_name}`}
        </Text>
        {showStatus ? <OrderStatusBadge status={status} /> : null}
      </View>
    </View>
  );
}
