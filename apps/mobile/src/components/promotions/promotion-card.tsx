import { useState } from 'react';
import { View } from 'react-native';

import {
  formatBps,
  formatMoney,
  PROMOTION_DAYS,
  promotionStats,
  promotionTimeLeft,
} from '@cirqlu/shared';

import { Badge, Button, Card, Icon, InfoPoint, Sheet, Text, type IconName } from '@/components/ui';
import type { ListingDetail } from '@/features/listings/api';
import { isRunning, type Promotion, type PromotionQuote } from '@/features/promotions/api';
import {
  useListingPromotion,
  usePromoteListing,
  usePromotionQuote,
  useStopPromotion,
} from '@/features/promotions/queries';
import { confirmAction } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

/** Listings under $1 can't be promoted. */
const MIN_PRICE_CENTS = 100;

type PromotableListing = Pick<ListingDetail, 'id' | 'status' | 'price_cents'>;

/**
 * The seller's promotion controls on their listing page: an offer to promote a live
 * listing, or how its promotion is doing, with a way to stop it.
 */
export function PromotionCard({ listing }: { listing: PromotableListing }) {
  const live = listing.status === 'active' || listing.status === 'reserved';
  const canPromote = listing.status === 'active' && listing.price_cents >= MIN_PRICE_CENTS;
  const promotion = useListingPromotion(listing.id, { enabled: live });
  const quote = usePromotionQuote(listing.id, { enabled: canPromote });
  const [sheetOpen, setSheetOpen] = useState(false);

  // Promotions are extra: if they don't load, the page works without them.
  if (!live || !promotion.isSuccess) return null;
  const latest = promotion.data;
  if (latest && isRunning(latest)) {
    return <RunningPromotion listingId={listing.id} promotion={latest} />;
  }
  if (!canPromote || !quote.data) return null;

  return (
    <>
      <OfferToPromote quote={quote.data} lastTime={latest} onPromote={() => setSheetOpen(true)} />
      <PromoteSheet
        visible={sheetOpen}
        listingId={listing.id}
        quote={quote.data}
        onClose={() => setSheetOpen(false)}
      />
    </>
  );
}

function OfferToPromote({
  quote,
  lastTime,
  onPromote,
}: {
  quote: PromotionQuote;
  lastTime: Promotion | null;
  onPromote: () => void;
}) {
  const { spacing } = useTheme();
  return (
    <Card testID="promote-card">
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Icon name="promote" size={22} color="primary" />
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <Text variant="bodyStrong">Get it seen sooner</Text>
          <Text variant="caption" color="textSecondary">
            Promote it near the top of the feed and matching searches for {quote.days} days. You pay{' '}
            {formatBps(quote.rate_bps)} only if it sells while promoted.
          </Text>
          {lastTime ? (
            <Text variant="small" color="textMuted">
              Last time: {promotionStats(lastTime.impressions, lastTime.clicks).toLowerCase()}
            </Text>
          ) : null}
        </View>
      </View>
      <Button
        title={lastTime ? 'Promote again' : 'Promote'}
        variant="secondary"
        size="md"
        onPress={onPromote}
        testID="promote-listing"
      />
    </Card>
  );
}

function PromoteSheet({
  visible,
  listingId,
  quote,
  onClose,
}: {
  visible: boolean;
  listingId: string;
  quote: PromotionQuote;
  onClose: () => void;
}) {
  const promote = usePromoteListing(listingId);
  const [error, setError] = useState<string | null>(null);
  const rate = formatBps(quote.rate_bps);
  const days = quote.days || PROMOTION_DAYS;

  const close = () => {
    setError(null);
    onClose();
  };

  const confirm = async () => {
    setError(null);
    try {
      await promote.mutateAsync();
      onClose();
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  return (
    <Sheet
      visible={visible}
      title="Promote this listing"
      onClose={close}
      testID="promote-sheet"
      footer={
        <>
          {error ? (
            <Text variant="caption" color="danger" align="center" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          <Button
            title={`Promote for ${days} days`}
            onPress={() => void confirm()}
            loading={promote.isPending}
            testID="confirm-promote"
          />
        </>
      }
    >
      <InfoPoint
        icon="promote"
        title="Shown near the top"
        body={`For ${days} days it appears among the first listings in the campus feed and in searches it matches, labeled Promoted.`}
      />
      <InfoPoint
        icon="offer"
        title="Pay only if it sells"
        body={`If it sells while promoted, ${rate} of the sale comes out of your payout: ${formatMoney(quote.fee_cents)} at this price. If it doesn't sell, you pay nothing.`}
      />
      <InfoPoint
        icon="eye"
        title="See how it does"
        body="This page shows how many classmates saw it and opened it."
      />
      <InfoPoint
        icon="close"
        title="Stop anytime"
        body="Stopping is free. Orders placed after you stop don't pay the fee."
      />
    </Sheet>
  );
}

function RunningPromotion({ listingId, promotion }: { listingId: string; promotion: Promotion }) {
  const { spacing } = useTheme();
  const stop = useStopPromotion(listingId);
  const [error, setError] = useState<string | null>(null);

  const stopIt = async () => {
    setError(null);
    const ok = await confirmAction({
      title: 'Stop promoting?',
      message: 'It leaves the promoted spots now. You can promote it again later.',
      confirmLabel: 'Stop',
    });
    if (!ok) return;
    try {
      await stop.mutateAsync();
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  return (
    <Card testID="promotion-running">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Badge label="Promoted" tone="primary" icon="promote" />
        <Text variant="small" color="textSecondary" testID="promotion-time-left">
          {promotionTimeLeft(promotion.ends_at)}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Stat icon="eye" value={promotion.impressions} label="Views" testID="promotion-views" />
        <Stat icon="pointer" value={promotion.clicks} label="Opens" testID="promotion-opens" />
      </View>
      <Text variant="caption" color="textSecondary">
        If it sells before the promotion ends, {formatBps(promotion.rate_bps)} of the sale comes out
        of your payout. Views and opens count each classmate once a day.
      </Text>
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <Button
        title="Stop promotion"
        variant="ghost"
        size="md"
        onPress={() => void stopIt()}
        loading={stop.isPending}
        testID="stop-promotion"
      />
    </Card>
  );
}

function Stat({
  icon,
  value,
  label,
  testID,
}: {
  icon: IconName;
  value: number;
  label: string;
  testID: string;
}) {
  const { colors, radii, spacing } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${value} ${label.toLowerCase()}`}
      testID={testID}
      style={{
        flex: 1,
        gap: spacing.xxs,
        padding: spacing.md,
        borderRadius: radii.md,
        backgroundColor: colors.surface,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
        <Icon name={icon} size={16} color="textSecondary" />
        <Text variant="small" color="textSecondary">
          {label}
        </Text>
      </View>
      <Text variant="heading">{value.toLocaleString('en-US')}</Text>
    </View>
  );
}
