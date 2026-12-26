import { View } from 'react-native';

import { timeAgo } from '@cirqlu/shared';

import { Avatar, Text } from '@/components/ui';
import { publicImageUrl } from '@/features/media/images';
import type { Review } from '@/features/orders/api';
import { useTheme } from '@/theme';

import { StarRating } from './star-rating';

/** One review on a profile: who wrote it, whether they bought or sold, stars and words. */
export function ReviewItem({ review }: { review: Review }) {
  const { spacing } = useTheme();
  const name = review.reviewer?.display_name ?? 'A student';
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md }} testID="review-item">
      <Avatar
        name={name}
        uri={publicImageUrl('avatars', review.reviewer?.avatar_path ?? null)}
        size={36}
      />
      <View style={{ flex: 1, gap: spacing.xs }}>
        <StarRating value={review.rating} size={14} />
        {review.body ? <Text>{review.body}</Text> : null}
        <Text variant="small" color="textMuted">
          {name} · {review.by_buyer ? 'Buyer' : 'Seller'} · {timeAgo(review.created_at)}
        </Text>
      </View>
    </View>
  );
}
