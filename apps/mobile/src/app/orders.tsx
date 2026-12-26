import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';

import { OrderRow } from '@/components/orders/order-row';
import { EmptyState, ErrorState, LoadingState, SegmentedControl } from '@/components/ui';
import { useOrders } from '@/features/orders/queries';
import { friendlyError } from '@/lib/errors';
import { usePullToRefresh } from '@/lib/use-pull-to-refresh';
import { maxContentWidth, useTheme } from '@/theme';

type Tab = 'open' | 'past';

const tabs = [
  { value: 'open', label: 'Active' },
  { value: 'past', label: 'Past' },
] as const;

/** Everything you're buying and selling: active orders first, finished ones under Past. */
export default function OrdersScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const [tab, setTab] = useState<Tab>('open');
  const orders = useOrders(tab === 'open');
  const { refreshing, onRefresh } = usePullToRefresh(orders.refetch);
  const [now, setNow] = useState(() => new Date());

  // Deadlines count down while the list is open.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <FlatList
      style={{ backgroundColor: colors.background }}
      data={orders.data ?? []}
      keyExtractor={(order) => order.id}
      renderItem={({ item }) => (
        <OrderRow
          order={item}
          now={now}
          onPress={() => router.push({ pathname: '/order/[id]', params: { id: item.id } })}
        />
      )}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border }} />}
      ListHeaderComponent={
        <View style={{ paddingVertical: spacing.lg }}>
          <SegmentedControl options={tabs} value={tab} onChange={setTab} testID="orders-tabs" />
        </View>
      }
      ListEmptyComponent={
        orders.isPending ? (
          <LoadingState />
        ) : orders.isError ? (
          <ErrorState message={friendlyError(orders.error)} onRetry={() => void orders.refetch()} />
        ) : tab === 'open' ? (
          <EmptyState
            icon="bag"
            title="No active orders"
            body="When you buy with Buy now or an offer is accepted, the order shows up here."
          />
        ) : (
          <EmptyState icon="history" title="No past orders yet" />
        )
      }
      refreshing={refreshing}
      onRefresh={onRefresh}
      contentContainerStyle={{
        flexGrow: 1,
        paddingHorizontal: spacing.xl,
        paddingBottom: spacing.xl,
        width: '100%',
        maxWidth: maxContentWidth,
        alignSelf: 'center',
      }}
      testID="order-list"
    />
  );
}
