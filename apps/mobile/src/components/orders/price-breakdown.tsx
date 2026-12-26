import { View } from 'react-native';

import { formatMoney } from '@cirqlu/shared';

import { Text } from '@/components/ui';
import type { Order } from '@/features/orders/api';
import { useTheme } from '@/theme';

export type OrderAmounts = Pick<
  Order,
  | 'quantity'
  | 'item_cents'
  | 'buyer_fee_cents'
  | 'promo_fee_cents'
  | 'total_cents'
  | 'seller_payout_cents'
>;

/**
 * What the order costs the buyer (price, Buyer Protection, total), or what the seller gets
 * (price, minus a promotion fee if the listing was boosted).
 */
export function PriceBreakdown({
  amounts,
  asSeller,
}: {
  amounts: OrderAmounts;
  asSeller: boolean;
}) {
  const { colors, spacing } = useTheme();
  const price = amounts.quantity > 1 ? `Price (${amounts.quantity})` : 'Price';
  const lines = asSeller
    ? [
        { label: price, value: formatMoney(amounts.item_cents) },
        ...(amounts.promo_fee_cents > 0
          ? [{ label: 'Promotion fee', value: `−${formatMoney(amounts.promo_fee_cents)}` }]
          : []),
      ]
    : [
        { label: price, value: formatMoney(amounts.item_cents) },
        { label: 'Buyer Protection', value: formatMoney(amounts.buyer_fee_cents) },
      ];
  const total = asSeller
    ? { label: 'You get', value: formatMoney(amounts.seller_payout_cents) }
    : { label: 'Total', value: formatMoney(amounts.total_cents) };

  return (
    <View style={{ gap: spacing.sm }} testID="price-breakdown">
      {lines.map((line) => (
        <Line key={line.label} label={line.label} value={line.value} />
      ))}
      <View style={{ height: 1, backgroundColor: colors.border }} />
      <Line label={total.label} value={total.value} strong testID="price-total" />
    </View>
  );
}

function Line({
  label,
  value,
  strong = false,
  testID,
}: {
  label: string;
  value: string;
  strong?: boolean;
  testID?: string;
}) {
  return (
    <View
      style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}
      accessible
      accessibilityLabel={`${label}: ${value}`}
      testID={testID}
    >
      <Text variant={strong ? 'bodyStrong' : 'body'} color={strong ? 'text' : 'textSecondary'}>
        {label}
      </Text>
      <Text variant={strong ? 'bodyStrong' : 'body'}>{value}</Text>
    </View>
  );
}
