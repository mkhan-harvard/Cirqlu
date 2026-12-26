import { ORDER_STATUS_LABELS, type OrderStatus } from '@cirqlu/shared';

import { Badge } from '@/components/ui';

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral';

const tones: Record<OrderStatus, Tone> = {
  awaiting_payment: 'warning',
  paid: 'primary',
  handed_off: 'primary',
  released: 'success',
  disputed: 'danger',
  cancelled: 'neutral',
  refunded: 'neutral',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge label={ORDER_STATUS_LABELS[status]} tone={tones[status]} />;
}
