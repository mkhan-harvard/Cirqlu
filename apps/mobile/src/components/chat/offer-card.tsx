import { useState } from 'react';
import { View } from 'react-native';

import {
  expiresIn,
  formatMeetupTime,
  formatPrice,
  listedTotalCents,
  OFFER_STATUS_LABELS,
  type OfferStatus,
  type PricedListing,
} from '@cirqlu/shared';

import { Badge, Button, Icon, RadioRow, Text } from '@/components/ui';
import type { Offer } from '@/features/chat/api';
import { useTheme } from '@/theme';

const statusTone: Record<OfferStatus, 'primary' | 'success' | 'danger' | 'neutral'> = {
  pending: 'primary',
  accepted: 'success',
  declined: 'danger',
  countered: 'neutral',
  withdrawn: 'neutral',
  expired: 'neutral',
};

export type OfferListing = PricedListing & { title: string };

export function offerTitle(offer: Pick<Offer, 'parent_offer_id'>, kind: PricedListing['kind']) {
  if (kind === 'service') return offer.parent_offer_id ? 'New times' : 'Booking request';
  return offer.parent_offer_id ? 'Counteroffer' : 'Offer';
}

/**
 * An offer or booking request in the chat. Whoever didn't make it can accept, counter or
 * decline it while it's open; whoever made it can withdraw it.
 */
export function OfferCard({
  offer,
  listing,
  mine,
  otherName,
  busy,
  now,
  onAccept,
  onCounter,
  onDecline,
  onWithdraw,
}: {
  offer: Offer;
  listing: OfferListing;
  mine: boolean;
  otherName: string;
  busy: boolean;
  now: Date;
  onAccept: (acceptedTime: string | null) => void;
  onCounter: () => void;
  onDecline: () => void;
  onWithdraw: () => void;
}) {
  const { colors, radii, spacing } = useTheme();
  const service = listing.kind === 'service';
  const open = offer.status === 'pending' && Date.parse(offer.expires_at) > now.getTime();
  // The server marks lapsed offers expired every 5 minutes; show it right away.
  const status: OfferStatus = offer.status === 'pending' && !open ? 'expired' : offer.status;
  const times = offer.proposed_times ?? [];
  const upcoming = times.filter((time) => Date.parse(time) > now.getTime());
  const [picked, setPicked] = useState<string | null>(upcoming.length === 1 ? upcoming[0]! : null);
  const listed = listedTotalCents(listing, offer.quantity);
  const title = offerTitle(offer, listing.kind);
  const from = mine ? 'You' : otherName;
  const canAnswer = open && !mine;

  return (
    <View
      style={{ alignItems: mine ? 'flex-end' : 'flex-start', paddingVertical: spacing.xs }}
      testID={`offer-${offer.status}`}
    >
      <View
        accessibilityLabel={`${title} from ${from}: ${formatPrice(offer.amount_cents)}, ${OFFER_STATUS_LABELS[status]}`}
        style={{
          width: '85%',
          maxWidth: 360,
          gap: spacing.sm,
          padding: spacing.lg,
          borderRadius: radii.lg,
          borderWidth: 1.5,
          borderColor: open ? colors.primary : colors.border,
          backgroundColor: colors.surfaceRaised,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Icon name={service ? 'calendar' : 'offer'} size={18} color="primary" />
          <Text variant="small" color="textSecondary" style={{ flex: 1 }}>
            {from} · {title}
          </Text>
          <Badge label={OFFER_STATUS_LABELS[status]} tone={statusTone[status]} />
        </View>

        <View>
          <Text variant="title" testID="offer-amount-label">
            {formatPrice(offer.amount_cents)}
          </Text>
          {offer.quantity > 1 ? (
            <Text variant="small" color="textSecondary">
              For {offer.quantity}
            </Text>
          ) : null}
          {offer.amount_cents !== listed ? (
            <Text variant="small" color="textMuted">
              Listed at {formatPrice(listed)}
            </Text>
          ) : null}
        </View>

        {service && offer.status === 'accepted' && offer.accepted_time ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Icon name="check" size={18} color="success" />
            <Text variant="bodyStrong">{formatMeetupTime(offer.accepted_time)}</Text>
          </View>
        ) : null}

        {service && offer.status !== 'accepted' && times.length > 0 ? (
          <View accessibilityRole={canAnswer ? 'radiogroup' : undefined}>
            <Text variant="small" color="textSecondary">
              {canAnswer ? 'Pick a time that works' : 'Suggested times'}
            </Text>
            {times.map((time, index) =>
              canAnswer ? (
                <RadioRow
                  key={time}
                  label={formatMeetupTime(time)}
                  selected={picked === time}
                  disabled={Date.parse(time) <= now.getTime()}
                  onPress={() => setPicked(time)}
                  testID={`offer-time-${index}`}
                />
              ) : (
                <Text key={time} style={{ paddingVertical: spacing.xxs }}>
                  {formatMeetupTime(time)}
                </Text>
              ),
            )}
          </View>
        ) : null}

        {open ? (
          <Text variant="small" color="textMuted">
            {expiresIn(offer.expires_at, now)}
          </Text>
        ) : null}

        {canAnswer ? (
          <View style={{ gap: spacing.sm }}>
            <Button
              title={service ? 'Confirm time' : 'Accept'}
              size="md"
              onPress={() => onAccept(service ? picked : null)}
              disabled={busy || (service && !picked)}
              testID="offer-accept"
            />
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button
                  title={service ? 'New times' : 'Counter'}
                  variant="secondary"
                  size="md"
                  onPress={onCounter}
                  disabled={busy}
                  testID="offer-counter"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title="Decline"
                  variant="secondary"
                  size="md"
                  onPress={onDecline}
                  disabled={busy}
                  testID="offer-decline"
                />
              </View>
            </View>
          </View>
        ) : null}

        {open && mine ? (
          <View style={{ gap: spacing.sm }}>
            <Text variant="small" color="textSecondary">
              Waiting for {otherName} to reply.
            </Text>
            <Button
              title="Withdraw"
              variant="secondary"
              size="md"
              onPress={onWithdraw}
              disabled={busy}
              testID="offer-withdraw"
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}
