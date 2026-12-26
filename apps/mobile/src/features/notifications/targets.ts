import type { Href } from 'expo-router';

/** What a notification is about, and so where tapping it goes. */
export type NotificationTarget =
  { kind: 'order'; id: string } | { kind: 'earnings' } | { kind: 'chat'; id: string };

/**
 * Reads a notification's data (also a push's data): an order opens the order, a cash out
 * opens earnings, and anything else with a conversation opens the chat.
 */
export function notificationTarget(data: unknown): NotificationTarget | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const { order_id, cashout_id, conversation_id } = data as Record<string, unknown>;
  if (typeof order_id === 'string') return { kind: 'order', id: order_id };
  if (typeof cashout_id === 'string') return { kind: 'earnings' };
  if (typeof conversation_id === 'string') return { kind: 'chat', id: conversation_id };
  return null;
}

export function notificationHref(target: NotificationTarget): Href {
  switch (target.kind) {
    case 'order':
      return { pathname: '/order/[id]', params: { id: target.id } };
    case 'earnings':
      return '/earnings';
    case 'chat':
      return { pathname: '/chat/[id]', params: { id: target.id } };
  }
}
