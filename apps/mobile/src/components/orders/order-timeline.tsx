import { View } from 'react-native';

import { formatMeetupTime, orderEventLabel } from '@cirqlu/shared';

import { Text } from '@/components/ui';
import type { OrderEvent } from '@/features/orders/api';
import { useTheme } from '@/theme';

/** What happened to the order and when, oldest first. Also the record if anyone disputes it. */
export function OrderTimeline({ events, isSeller }: { events: OrderEvent[]; isSeller: boolean }) {
  const { colors, spacing } = useTheme();
  const steps = events.flatMap((event) => {
    const label = orderEventLabel(event.event, isSeller, event.data);
    return label ? [{ id: event.id, label, at: formatMeetupTime(event.created_at) }] : [];
  });
  if (steps.length === 0) return null;

  return (
    <View style={{ gap: spacing.md }} testID="order-timeline">
      {steps.map((step, index) => (
        <View key={step.id} style={{ flexDirection: 'row', gap: spacing.md }}>
          <View style={{ alignItems: 'center', width: 12 }}>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 5,
                marginTop: 6,
                backgroundColor: index === steps.length - 1 ? colors.primary : colors.borderStrong,
              }}
            />
          </View>
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <Text>{step.label}</Text>
            <Text variant="small" color="textMuted">
              {step.at}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}
