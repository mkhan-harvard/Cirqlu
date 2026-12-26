import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  DISPUTE_REASON_LABELS,
  DISPUTE_RESOLUTION_LABELS,
  formatMeetupTime,
  formatMoney,
  type DisputeResolution,
} from '@cirqlu/shared';

import { CodeEntry } from '@/components/orders/code-entry';
import { DisputeSheet } from '@/components/orders/dispute-sheet';
import { HandoffCode } from '@/components/orders/handoff-code';
import { MeetupSheet } from '@/components/orders/meetup-sheet';
import { OrderSummary } from '@/components/orders/order-summary';
import { OrderTimeline } from '@/components/orders/order-timeline';
import { PriceBreakdown } from '@/components/orders/price-breakdown';
import { ReviewForm } from '@/components/orders/review-form';
import { StarRating } from '@/components/orders/star-rating';
import {
  Button,
  Card,
  ErrorState,
  Icon,
  ListRow,
  LoadingState,
  Notice,
  Screen,
  Text,
} from '@/components/ui';
import type { Order } from '@/features/orders/api';
import { firstName, orderGuidance } from '@/features/orders/guidance';
import {
  useCancelOrder,
  useConfirmHandoff,
  useConfirmReceived,
  useDisputeDecision,
  useEarnings,
  useHandoffCode,
  useOpenDispute,
  useOrder,
  useOrderEvents,
  useSetMeetupSpot,
  useSubmitReview,
} from '@/features/orders/queries';
import { confirmAction } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const order = useOrder(id);

  if (order.isPending) return <LoadingState />;
  if (order.isError) {
    return <ErrorState message={friendlyError(order.error)} onRetry={() => void order.refetch()} />;
  }
  return <OrderView order={order.data} />;
}

function OrderView({ order }: { order: Order }) {
  const router = useRouter();
  const { spacing } = useTheme();
  const isBuyer = !order.is_seller;
  const other = firstName(order.other_display_name);
  const service = order.kind === 'service';
  const guidance = orderGuidance(order);

  const events = useOrderEvents(order.id);
  const code = useHandoffCode(order.id, isBuyer && order.status === 'paid');
  const decision = useDisputeDecision(order.id, order.dispute_status === 'resolved').data;
  // A seller with money on the way who can't be paid yet is asked to set up payouts now,
  // so the money doesn't wait for them after the handoff.
  const moneyComing = order.status === 'paid' || order.status === 'handed_off';
  const earnings = useEarnings(!isBuyer && moneyComing);
  const askForPayouts = !isBuyer && moneyComing && earnings.data?.payouts_enabled === false;
  const cancel = useCancelOrder(order);
  const confirmHandoff = useConfirmHandoff(order);
  const confirmReceived = useConfirmReceived(order);
  const openDispute = useOpenDispute(order);
  const submitReview = useSubmitReview(order);
  const setSpot = useSetMeetupSpot(order);
  const [sheet, setSheet] = useState<'spot' | 'dispute' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const open = order.status === 'awaiting_payment' || order.status === 'paid';
  const canCancel =
    order.status === 'awaiting_payment' || (order.status === 'paid' && !order.handoff_locked);

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  const onCancel = () =>
    void run(async () => {
      const paid = order.status === 'paid';
      const ok = await confirmAction({
        title: 'Cancel this order?',
        message: !paid
          ? 'Nothing has been paid yet.'
          : isBuyer
            ? `You get a full refund of ${formatMoney(order.total_cents)}.`
            : `${other} gets a full refund, and your listing goes back up.`,
        confirmLabel: 'Cancel order',
        destructive: true,
      });
      if (ok) await cancel.mutateAsync(undefined);
    });

  const onConfirmReceived = () =>
    void run(async () => {
      const ok = await confirmAction({
        title: `Pay ${other} now?`,
        message: `Only if everything is as expected. You can't report a problem after this.`,
        confirmLabel: 'All good',
      });
      if (ok) await confirmReceived.mutateAsync(undefined);
    });

  const submitCode = async (value: string): Promise<string | null> => {
    const result = await confirmHandoff.mutateAsync(value);
    if (result.confirmed) return null;
    if (result.locked) {
      return 'Too many wrong codes. The order is on hold until Cirqlu support looks at it.';
    }
    const tries = result.attempts_left === 1 ? '1 try' : `${result.attempts_left} tries`;
    return `That code isn't right. ${tries} left.`;
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Order' }} />

      <OrderSummary {...order} />
      <View testID="order-guidance">
        <Notice tone={guidance.tone} title={guidance.title} body={guidance.body} />
      </View>

      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      {/* The next step for whoever is looking. */}
      {isBuyer && order.status === 'awaiting_payment' ? (
        <Button
          title={`Pay ${formatMoney(order.total_cents)}`}
          icon={<Icon name="lock" size={18} color="onPrimary" />}
          onPress={() =>
            router.push({ pathname: '/checkout/[orderId]', params: { orderId: order.id } })
          }
          testID="go-to-checkout"
        />
      ) : null}

      {isBuyer && order.status === 'paid' && !order.handoff_locked ? (
        <Card>
          {code.data ? (
            <HandoffCode orderId={order.id} code={code.data} sellerName={other} service={service} />
          ) : code.isError ? (
            <ErrorState message={friendlyError(code.error)} onRetry={() => void code.refetch()} />
          ) : (
            <LoadingState />
          )}
        </Card>
      ) : null}

      {!isBuyer && order.status === 'paid' && !order.handoff_locked ? (
        <Card>
          <CodeEntry orderId={order.id} buyerName={other} onSubmit={submitCode} />
        </Card>
      ) : null}

      {askForPayouts ? (
        <Card>
          <View style={{ gap: spacing.sm }} testID="payout-prompt">
            <Text variant="bodyStrong">Get ready to be paid</Text>
            <Text variant="small" color="textSecondary">
              Set up payouts with Stripe now, so your {formatMoney(order.seller_payout_cents)}{' '}
              reaches you as soon as {other} confirms. It takes a few minutes.
            </Text>
            <Button
              title="Set up payouts"
              variant="secondary"
              size="md"
              icon={<Icon name="bank" size={18} color="text" />}
              onPress={() => router.push('/earnings')}
              testID="order-set-up-payouts"
            />
          </View>
        </Card>
      ) : null}

      {isBuyer && order.status === 'handed_off' ? (
        <View style={{ gap: spacing.sm }}>
          <Button
            title={`All good, pay ${other}`}
            icon={<Icon name="thumbsUp" size={18} color="onPrimary" />}
            onPress={onConfirmReceived}
            loading={confirmReceived.isPending}
            testID="confirm-received"
          />
          <Button
            title="Report a problem"
            variant="secondary"
            onPress={() => setSheet('dispute')}
            testID="report-problem"
          />
        </View>
      ) : null}

      {order.status === 'disputed' && order.dispute_reason ? (
        <Card>
          <Text variant="caption" color="textSecondary">
            Reported problem
          </Text>
          <Text variant="bodyStrong">{DISPUTE_REASON_LABELS[order.dispute_reason]}</Text>
        </Card>
      ) : null}

      {decision?.resolution ? (
        <Card testID="dispute-decision">
          <Text variant="caption" color="textSecondary">
            Cirqlu's decision
          </Text>
          <Text variant="bodyStrong">
            {DISPUTE_RESOLUTION_LABELS[decision.resolution as DisputeResolution]}
          </Text>
          {decision.resolution_note ? <Text>{decision.resolution_note}</Text> : null}
        </Card>
      ) : null}

      {!isBuyer && order.status === 'released' ? (
        <Button
          title="Go to earnings"
          variant="secondary"
          icon={<Icon name="wallet" size={18} color="text" />}
          onPress={() => router.push('/earnings')}
          testID="go-to-earnings"
        />
      ) : null}

      {order.status === 'released' ? (
        <Card>
          {order.my_rating ? (
            <View style={{ gap: spacing.sm }} testID="my-review">
              <Text variant="bodyStrong">Your review of {other}</Text>
              <StarRating value={order.my_rating} />
            </View>
          ) : (
            <ReviewForm
              otherName={other}
              onSubmit={async (input) => {
                await submitReview.mutateAsync(input);
              }}
            />
          )}
        </Card>
      ) : null}

      {/* Where and when. */}
      {(service && order.scheduled_at) || order.meetup_spot_name || open ? (
        <Card>
          {service && order.scheduled_at ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <Icon name="calendar" size={20} color="primary" />
              <Text style={{ flex: 1 }}>{formatMeetupTime(order.scheduled_at)}</Text>
            </View>
          ) : null}
          {open ? (
            <ListRow
              icon="location"
              label={order.meetup_spot_name ?? 'Choose where to meet'}
              {...(order.meetup_spot_name ? { value: 'Change' } : {})}
              onPress={() => setSheet('spot')}
              testID="meetup-row"
            />
          ) : order.meetup_spot_name ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <Icon name="location" size={20} color="primary" />
              <Text style={{ flex: 1 }}>{order.meetup_spot_name}</Text>
            </View>
          ) : null}
        </Card>
      ) : null}

      <Card>
        <PriceBreakdown amounts={order} asSeller={order.is_seller} />
      </Card>

      {events.data && events.data.length > 0 ? (
        <Card>
          <Text variant="bodyStrong">Timeline</Text>
          <OrderTimeline events={events.data} isSeller={order.is_seller} />
        </Card>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        {order.conversation_id ? (
          <Button
            title={`Message ${other}`}
            variant="secondary"
            icon={<Icon name="chat" size={18} color="text" />}
            onPress={() =>
              router.push({ pathname: '/chat/[id]', params: { id: order.conversation_id! } })
            }
            testID="message-other"
          />
        ) : null}
        <Button
          title="View listing"
          variant="ghost"
          size="md"
          onPress={() =>
            router.push({ pathname: '/listing/[id]', params: { id: order.listing_id } })
          }
        />
        {canCancel ? (
          <Button
            title="Cancel order"
            variant="danger"
            size="md"
            onPress={onCancel}
            loading={cancel.isPending}
            testID="cancel-order"
          />
        ) : null}
      </View>

      <MeetupSheet
        visible={sheet === 'spot'}
        currentSpotId={order.meetup_spot_id}
        onClose={() => setSheet(null)}
        onSave={async (spotId) => {
          await setSpot.mutateAsync(spotId);
        }}
      />
      <DisputeSheet
        visible={sheet === 'dispute'}
        onClose={() => setSheet(null)}
        onSubmit={async (input) => {
          await openDispute.mutateAsync(input);
        }}
      />
    </Screen>
  );
}
