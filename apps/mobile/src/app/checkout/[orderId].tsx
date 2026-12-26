import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ITEM_HANDOFF_DAYS, formatMeetupTime, formatMoney, timeLeft } from '@cirqlu/shared';

import { PolicyLink } from '@/components/app/policy-link';
import { MeetupSheet } from '@/components/orders/meetup-sheet';
import { OrderSummary } from '@/components/orders/order-summary';
import { PriceBreakdown } from '@/components/orders/price-breakdown';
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
import { firstName } from '@/features/orders/guidance';
import {
  PaymentFields,
  PaymentForm,
  paymentsUnavailableReason,
  usePaymentReady,
  usePayOrder,
} from '@/features/orders/pay';
import {
  refreshOrder,
  useCancelOrder,
  useOrder,
  useSetMeetupSpot,
} from '@/features/orders/queries';
import { confirmAction } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { useAuth } from '@/providers/auth-provider';
import { useTheme } from '@/theme';

export default function CheckoutScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const order = useOrder(orderId);

  if (order.isPending) return <LoadingState />;
  if (order.isError) {
    return <ErrorState message={friendlyError(order.error)} onRetry={() => void order.refetch()} />;
  }
  return <Checkout order={order.data} />;
}

function Checkout({ order }: { order: Order }) {
  const router = useRouter();
  const [now, setNow] = useState(() => new Date());
  const left = timeLeft(order.payment_due_at, now);

  // The countdown moves on its own.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(timer);
  }, []);

  // Paid here, or anywhere else (Stripe tells Cirqlu, and the order updates live): show the
  // order. Sellers never check out.
  const done = order.status !== 'awaiting_payment' || order.is_seller;
  useEffect(() => {
    if (done) router.replace({ pathname: '/order/[id]', params: { id: order.id } });
  }, [done, order.id, router]);
  if (done) return <LoadingState />;

  return (
    <PaymentForm order={order} active={left !== null}>
      <CheckoutForm order={order} left={left} />
    </PaymentForm>
  );
}

function CheckoutForm({ order, left }: { order: Order; left: string | null }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { spacing } = useTheme();
  const { session } = useAuth();
  const pay = usePayOrder();
  const ready = usePaymentReady();
  const cancel = useCancelOrder(order);
  const setSpot = useSetMeetupSpot(order);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pickingSpot, setPickingSpot] = useState(false);
  const seller = firstName(order.other_display_name);
  const service = order.kind === 'service';
  const email = session?.user.email ?? null;

  const onPay = async () => {
    setError(null);
    setPaying(true);
    try {
      const outcome = await pay(order, email);
      if (outcome !== 'canceled') {
        refreshOrder(queryClient, order);
        router.replace({ pathname: '/order/[id]', params: { id: order.id } });
      }
    } catch (e) {
      const message = friendlyError(e);
      // A build that can't take payments already says so above the button.
      if (message !== paymentsUnavailableReason) setError(message);
    } finally {
      setPaying(false);
    }
  };

  const onCancel = async () => {
    const ok = await confirmAction({
      title: 'Cancel this order?',
      message: service
        ? `${seller}'s time goes back to being open to others.`
        : `It goes back on sale for everyone.`,
      confirmLabel: 'Cancel order',
      destructive: true,
    });
    if (!ok) return;
    setError(null);
    try {
      await cancel.mutateAsync(undefined);
      if (router.canGoBack()) router.back();
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  return (
    <Screen
      edges={['bottom']}
      footer={
        <View style={{ gap: spacing.sm }}>
          {error ? (
            <Text variant="caption" color="danger" align="center" accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          <Button
            title={`Pay ${formatMoney(order.total_cents)}`}
            icon={<Icon name="lock" size={18} color="onPrimary" />}
            onPress={() => void onPay()}
            loading={paying}
            disabled={!left || !ready || cancel.isPending}
            testID="pay-button"
          />
          <Button
            title="Cancel order"
            variant="ghost"
            size="md"
            onPress={() => void onCancel()}
            loading={cancel.isPending}
            disabled={paying}
            testID="cancel-order"
          />
        </View>
      }
    >
      <Stack.Screen options={{ title: 'Checkout' }} />

      <OrderSummary {...order} showStatus={false} />

      {left ? (
        <Notice
          tone="warning"
          icon="clock"
          title={`Held for you: ${left}`}
          body={`Pay by ${formatMeetupTime(order.payment_due_at)} or it goes back on sale.`}
        />
      ) : (
        <Notice
          tone="danger"
          title="The hold has ended"
          body="This order wasn't paid in time. Go back to the listing to buy it again."
        />
      )}

      {paymentsUnavailableReason ? (
        <Notice tone="info" icon="card" body={paymentsUnavailableReason} />
      ) : null}

      <Card>
        <PriceBreakdown amounts={order} asSeller={false} />
      </Card>

      <Card>
        {service && order.scheduled_at ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <Icon name="calendar" size={20} color="primary" />
            <Text style={{ flex: 1 }}>{formatMeetupTime(order.scheduled_at)}</Text>
          </View>
        ) : null}
        <ListRow
          icon="location"
          label={order.meetup_spot_name ?? 'Choose where to meet'}
          {...(order.meetup_spot_name ? { value: 'Change' } : {})}
          onPress={() => setPickingSpot(true)}
          testID="meetup-row"
        />
      </Card>

      {left ? <PaymentFields email={email} /> : null}

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Icon name="shield" size={20} color="primary" />
          <Text variant="bodyStrong">Buyer Protection</Text>
        </View>
        <Bullet
          text={`Cirqlu holds your payment. ${seller} gets it only after you hand over your code at the meetup.`}
        />
        <Bullet
          text={
            service
              ? `If ${seller} doesn't show up, you get a full refund automatically.`
              : `No meetup within ${ITEM_HANDOFF_DAYS} days? You get a full refund automatically.`
          }
        />
        <Bullet
          text={`Something wrong after the handoff? Report it within ${order.protection_hours} hours and the payment stays on hold.`}
        />
        <Text variant="caption" color="textSecondary">
          The details are in the{' '}
          <PolicyLink slug="buyer-protection" variant="caption">
            Buyer Protection policy
          </PolicyLink>
          .
        </Text>
      </Card>
      <MeetupSheet
        visible={pickingSpot}
        currentSpotId={order.meetup_spot_id}
        onClose={() => setPickingSpot(false)}
        onSave={async (spotId) => {
          await setSpot.mutateAsync(spotId);
        }}
      />
    </Screen>
  );
}

function Bullet({ text }: { text: string }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm }}>
      <Icon name="check" size={16} color="success" />
      <Text variant="caption" color="textSecondary" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}
