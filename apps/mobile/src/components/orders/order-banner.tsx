import { Pressable, View } from 'react-native';

import { ORDER_STATUS_LABELS, formatMoney, isOpenOrder } from '@cirqlu/shared';

import { Button, Icon, Text } from '@/components/ui';
import type { Order } from '@/features/orders/api';
import { useTheme } from '@/theme';

/**
 * The chat's latest order, pinned under the listing: its status and the next step (pay, or
 * open the order). Hidden once the order is closed, so old chats stay clean.
 */
export function OrderBanner({
  order,
  onOpen,
  onPay,
}: {
  order: Order;
  onOpen: () => void;
  onPay: () => void;
}) {
  const { colors, spacing } = useTheme();
  if (!isOpenOrder(order.status) && order.status !== 'released') return null;
  const needsPayment = order.status === 'awaiting_payment' && !order.is_seller;

  // The Pay button sits beside the pressable part, not inside it: a button inside a button is
  // invalid on the web, and screen readers can't reach the inner one.
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.sm,
        backgroundColor: colors.primarySoft,
      }}
      testID="order-banner"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Order: ${ORDER_STATUS_LABELS[order.status]}. View order`}
        onPress={onOpen}
        style={({ pressed }) => ({
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          opacity: pressed ? 0.7 : 1,
        })}
        testID="banner-open"
      >
        <Icon name="bag" size={20} color="primary" />
        <View style={{ flex: 1 }}>
          <Text variant="caption">{ORDER_STATUS_LABELS[order.status]}</Text>
          <Text variant="small" color="textSecondary">
            {order.is_seller
              ? `You get ${formatMoney(order.seller_payout_cents)}`
              : `Total ${formatMoney(order.total_cents)} · Buyer Protection`}
          </Text>
        </View>
        {needsPayment ? null : <Icon name="chevronRight" size={16} color="textMuted" />}
      </Pressable>
      {needsPayment ? (
        <Button title="Pay" size="md" fullWidth={false} onPress={onPay} testID="banner-pay" />
      ) : null}
    </View>
  );
}
