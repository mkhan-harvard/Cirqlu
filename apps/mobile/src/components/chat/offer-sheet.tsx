import { useState } from 'react';
import { View } from 'react-native';

import {
  centsToInput,
  formatDuration,
  formatListingPrice,
  formatPrice,
  listedTotalCents,
  MIN_LEAD_MINUTES,
  validateOffer,
  type OfferErrors,
  type OfferTerms,
} from '@cirqlu/shared';

import { Button, IconButton, Notice, Sheet, Text, TextField } from '@/components/ui';
import type { Offer } from '@/features/chat/api';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

import type { OfferListing } from './offer-card';
import { TimeSlotPicker } from './time-slot-picker';

export type OfferSheetMode = { type: 'new' } | { type: 'counter'; offer: Offer };

/** Make an offer or booking request, or answer one with a counteroffer. */
export function OfferSheet({
  mode,
  listing,
  bySeller,
  onClose,
  onSubmit,
}: {
  /** Null while closed. */
  mode: OfferSheetMode | null;
  listing: OfferListing;
  bySeller: boolean;
  onClose: () => void;
  onSubmit: (terms: OfferTerms) => Promise<void>;
}) {
  if (!mode) return null;
  return (
    <OfferSheetBody
      mode={mode}
      listing={listing}
      bySeller={bySeller}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  );
}

function OfferSheetBody({
  mode,
  listing,
  bySeller,
  onClose,
  onSubmit,
}: {
  mode: OfferSheetMode;
  listing: OfferListing;
  bySeller: boolean;
  onClose: () => void;
  onSubmit: (terms: OfferTerms) => Promise<void>;
}) {
  const { spacing } = useTheme();
  const service = listing.kind === 'service';
  const countering = mode.type === 'counter' ? mode.offer : null;
  const firm = !listing.negotiable && !bySeller;

  const [quantity, setQuantity] = useState(countering?.quantity ?? 1);
  const listed = listedTotalCents(listing, quantity);
  const [amount, setAmount] = useState(centsToInput(countering?.amount_cents ?? listed));
  const [times, setTimes] = useState<string[]>(() => {
    const earliest = Date.now() + MIN_LEAD_MINUTES * 60_000;
    return (countering?.proposed_times ?? []).filter((time) => Date.parse(time) >= earliest);
  });
  const [errors, setErrors] = useState<OfferErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const title = service
    ? countering
      ? 'Suggest new times'
      : 'Request a time'
    : countering
      ? 'Counteroffer'
      : 'Make an offer';
  const submitLabel = service ? 'Send request' : countering ? 'Send counteroffer' : 'Send offer';
  const listedLine = service
    ? `${formatListingPrice(listing.price_cents, listing.price_unit)}${
        listing.duration_minutes ? ` · ${formatDuration(listing.duration_minutes)}` : ''
      }`
    : quantity > 1
      ? `${formatPrice(listing.price_cents)} each, ${formatPrice(listed)} for ${quantity}`
      : `Listed at ${formatPrice(listed)}`;

  const changeQuantity = (next: number) => {
    setQuantity(next);
    // Keep the offer in step with the total while they haven't typed their own amount.
    if (amount === centsToInput(listed)) setAmount(centsToInput(listedTotalCents(listing, next)));
  };

  const submit = async () => {
    setServerError(null);
    const result = validateOffer(
      { amount: firm ? centsToInput(listed) : amount, quantity, times },
      listing,
      { bySeller },
    );
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSending(true);
    try {
      await onSubmit(result.terms);
      onClose();
    } catch (error) {
      setServerError(friendlyError(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet
      visible
      title={title}
      onClose={onClose}
      testID="offer-sheet"
      footer={
        <Button
          title={submitLabel}
          onPress={() => void submit()}
          loading={sending}
          disabled={sending}
          testID="offer-submit"
        />
      }
    >
      <View style={{ gap: spacing.xs }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {listing.title}
        </Text>
        <Text color="textSecondary">{listedLine}</Text>
      </View>

      {!service && listing.quantity > 1 && !countering ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Text style={{ flex: 1 }}>How many?</Text>
          <IconButton
            icon="minus"
            label="One fewer"
            onPress={() => changeQuantity(Math.max(1, quantity - 1))}
            disabled={quantity <= 1}
            filled
          />
          <Text variant="heading" testID="offer-quantity">
            {quantity}
          </Text>
          <IconButton
            icon="plus"
            label="One more"
            onPress={() => changeQuantity(Math.min(listing.quantity, quantity + 1))}
            disabled={quantity >= listing.quantity}
            filled
          />
        </View>
      ) : null}
      {errors.quantity ? (
        <Text variant="small" color="danger">
          {errors.quantity}
        </Text>
      ) : null}

      <TextField
        label={service ? 'Price' : countering ? 'Your counteroffer' : 'Your offer'}
        value={firm ? centsToInput(listed) : amount}
        onChangeText={setAmount}
        editable={!firm}
        keyboardType="decimal-pad"
        inputMode="decimal"
        error={errors.amount}
        hint={firm ? 'The price is firm.' : undefined}
        testID="offer-amount"
      />

      {service ? <TimeSlotPicker value={times} onChange={setTimes} error={errors.times} /> : null}

      {serverError ? <Notice tone="danger" body={serverError} /> : null}

      <Text variant="small" color="textMuted">
        {service
          ? 'Nothing is booked until they confirm a time. Requests expire after 48 hours.'
          : 'Offers expire after 48 hours. Accepting one is a promise to buy or sell at that price.'}
      </Text>
    </Sheet>
  );
}
