import {
  EXPO_BATCH_SIZE,
  ExpoPushError,
  type ExpoPushMessage,
  type ExpoPushTicket,
} from './expo-push.ts';

/** A notification claimed for delivery, with every push token its recipient has. */
export type ClaimedNotification = {
  id: string;
  user_id: string;
  kind: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  tokens: string[];
};

export type PushOutcome = 'sent' | 'skipped' | 'failed' | 'retry';
export type PushResult = { id: string; status: PushOutcome; error?: string };

/** Where notifications come from and where results go: the database, or a fake in tests. */
export interface PushStore {
  /** Marks pending notifications as sending and returns them. Null ids: any pending. */
  claim(ids: string[] | null, limit: number): Promise<ClaimedNotification[]>;
  /** Records each notification's outcome and forgets tokens that no longer work. */
  finish(results: PushResult[], deadTokens: string[]): Promise<void>;
}

export type SendBatch = (messages: ExpoPushMessage[]) => Promise<ExpoPushTicket[]>;

export type DeliverySummary = Record<PushOutcome, number> & { claimed: number };

/** Chat messages and marketplace activity use separate Android channels. */
export function channelFor(kind: string): string {
  return kind === 'message' ? 'messages' : 'activity';
}

export function toExpoMessage(notification: ClaimedNotification, token: string): ExpoPushMessage {
  return {
    to: token,
    title: notification.title,
    body: notification.body,
    data: { ...notification.data, notification_id: notification.id, kind: notification.kind },
    sound: 'default',
    priority: 'high',
    channelId: channelFor(notification.kind),
  };
}

// Ticket errors worth retrying. DeviceNotRegistered means the app was uninstalled or the
// token changed; the others are permanent problems with the message or credentials.
const RETRYABLE_TICKET_ERRORS = new Set(['MessageRateExceeded']);

type Attempt = { delivered: number; errors: string[]; retryable: boolean };

/**
 * Claims pending notifications, sends one push per device, and records the outcome:
 * "sent" if any device accepted it, "skipped" if the person has no devices, "retry" if
 * every failure was temporary, otherwise "failed". Always records outcomes, even if
 * sending throws halfway, so nothing stays claimed.
 */
export async function deliverPushes(
  store: PushStore,
  send: SendBatch,
  options: { ids?: string[] | null; limit?: number } = {},
): Promise<DeliverySummary> {
  const claimed = await store.claim(options.ids ?? null, options.limit ?? 100);
  const attempts = new Map<string, Attempt>();
  const deadTokens = new Set<string>();
  const queue: { notificationId: string; token: string; message: ExpoPushMessage }[] = [];

  for (const notification of claimed) {
    attempts.set(notification.id, { delivered: 0, errors: [], retryable: true });
    for (const token of new Set(notification.tokens)) {
      queue.push({
        notificationId: notification.id,
        token,
        message: toExpoMessage(notification, token),
      });
    }
  }

  let results: PushResult[] = [];
  try {
    for (let start = 0; start < queue.length; start += EXPO_BATCH_SIZE) {
      const batch = queue.slice(start, start + EXPO_BATCH_SIZE);
      let tickets: ExpoPushTicket[];
      try {
        tickets = await send(batch.map((entry) => entry.message));
      } catch (error) {
        const retryable = error instanceof ExpoPushError ? error.retryable : true;
        const message = error instanceof Error ? error.message : String(error);
        for (const entry of batch) {
          const attempt = attempts.get(entry.notificationId)!;
          attempt.errors.push(message);
          attempt.retryable &&= retryable;
        }
        continue;
      }

      batch.forEach((entry, index) => {
        const attempt = attempts.get(entry.notificationId)!;
        const ticket = tickets[index];
        if (ticket?.status === 'ok') {
          attempt.delivered += 1;
          return;
        }
        const code = ticket?.details?.error ?? 'Unknown';
        if (code === 'DeviceNotRegistered') deadTokens.add(entry.token);
        attempt.errors.push(ticket?.message ?? code);
        attempt.retryable &&= RETRYABLE_TICKET_ERRORS.has(code);
      });
    }
  } finally {
    results = claimed.map((notification): PushResult => {
      const attempt = attempts.get(notification.id)!;
      if (notification.tokens.length === 0) {
        return { id: notification.id, status: 'skipped', error: 'No devices' };
      }
      if (attempt.delivered > 0) return { id: notification.id, status: 'sent' };
      const error = [...new Set(attempt.errors)].join('; ').slice(0, 500) || 'Not delivered';
      // Every device is gone: there is nobody left to retry for.
      const allDead = notification.tokens.every((token) => deadTokens.has(token));
      if (allDead) return { id: notification.id, status: 'skipped', error };
      return { id: notification.id, status: attempt.retryable ? 'retry' : 'failed', error };
    });
    await store.finish(results, [...deadTokens]);
  }
  return results.reduce<DeliverySummary>(
    (totals, result) => ({ ...totals, [result.status]: totals[result.status] + 1 }),
    { claimed: claimed.length, sent: 0, skipped: 0, failed: 0, retry: 0 },
  );
}
