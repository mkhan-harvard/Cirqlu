import { useState } from 'react';
import { View } from 'react-native';

import { reviewSchema } from '@cirqlu/shared';

import { Button, Text, TextField } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

import { StarRating } from './star-rating';

/** Rates the other person once the order is complete. Reviews show on their profile. */
export function ReviewForm({
  otherName,
  onSubmit,
}: {
  otherName: string;
  onSubmit: (input: { rating: number; body?: string }) => Promise<void>;
}) {
  const { spacing } = useTheme();
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const send = async () => {
    const parsed = reviewSchema.safeParse({ rating, body: body.trim() || undefined });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check your review.');
      return;
    }
    setError(null);
    setSending(true);
    try {
      await onSubmit(
        parsed.data.body
          ? { rating: parsed.data.rating, body: parsed.data.body }
          : { rating: parsed.data.rating },
      );
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={{ gap: spacing.md }} testID="review-form">
      <Text variant="bodyStrong">How was it with {otherName}?</Text>
      <StarRating value={rating} onChange={setRating} size={32} />
      <TextField
        label="Add a few words (optional)"
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={1000}
        style={{ minHeight: 88, paddingTop: 12, textAlignVertical: 'top' }}
        testID="review-body"
      />
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <Button
        title="Post review"
        size="md"
        onPress={() => void send()}
        disabled={rating === 0}
        loading={sending}
        testID="submit-review"
      />
    </View>
  );
}
