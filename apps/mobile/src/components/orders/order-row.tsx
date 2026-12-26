import { Pressable, View } from 'react-native';

import { formatMoney, isOpenOrder, timeLeft } from '@cirqlu/shared';

import { Icon, Text } from '@/components/ui';
import type { Order } from '@/features/orders/api';
import { useTheme } from '@/theme';

import { OrderSummary } from './order-summary';

/** One order in the Orders list: what, with whom, its status and the amount. */
export function OrderRow({
  order,
  onPress,
  now,
}: {
  order: Order;
  onPress: () => void;
  now: Date;
}) {
  const { spacing } = useTheme();
  const amount = order.is_seller ? order.seller_payout_cents : order.total_cents;
  const due =
    order.status === 'awaiting_payment'
      ? timeLeft(order.payment_due_at, now)
      : order.status === 'paid'
        ? timeLeft(order.handoff_due_at, now)
        : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens the order"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: spacing.md,
        opacity: pressed ? 0.6 : 1,
      })}
      testID={`order-${order.id}`}
    >
      <View style={{ flex: 1 }}>
        <OrderSummary {...order} />
      </View>
      <View style={{ alignItems: 'flex-end', gap: spacing.xxs }}>
        <Text variant="bodyStrong">{formatMoney(amount)}</Text>
        {due && isOpenOrder(order.status) ? (
          <Text variant="small" color="warning">
            {due}
          </Text>
        ) : null}
      </View>
      <Icon name="chevronRight" size={16} color="textMuted" />
    </Pressable>
  );
}
