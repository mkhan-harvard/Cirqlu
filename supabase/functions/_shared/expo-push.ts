/**
 * Minimal client for Expo's push service, which forwards notifications to Apple and Google.
 * https://docs.expo.dev/push-notifications/sending-notifications/
 */

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
/** Expo accepts at most this many messages per request. */
export const EXPO_BATCH_SIZE = 100;

export type ExpoPushMessage = {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
  /** Android notification channel; the app creates the channels it uses. */
  channelId?: string;
  priority?: 'default' | 'normal' | 'high';
};

export type ExpoPushTicket =
  { status: 'ok'; id: string } | { status: 'error'; message: string; details?: { error?: string } };

export class ExpoPushError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** True when sending again later may work (rate limits, outages). */
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ExpoPushError';
  }
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/**
 * Sends up to 100 messages in one request. Returns one ticket per message, in the same
 * order. Throws ExpoPushError when Expo rejects the whole request.
 */
export async function sendExpoPushBatch(
  messages: readonly ExpoPushMessage[],
  options: { fetch: Fetch; accessToken?: string | undefined },
): Promise<ExpoPushTicket[]> {
  if (messages.length === 0) return [];
  if (messages.length > EXPO_BATCH_SIZE) {
    throw new Error(`Send at most ${EXPO_BATCH_SIZE} push messages per request.`);
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  // Needed only when "enhanced push security" is turned on for the Expo project.
  if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;

  const response = await options.fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify(messages),
  });
  const payload = (await response.json().catch(() => null)) as {
    data?: ExpoPushTicket[];
    errors?: { code?: string; message?: string }[];
  } | null;

  if (!response.ok) {
    const reason = payload?.errors?.[0]?.message ?? `Expo returned ${response.status}`;
    throw new ExpoPushError(
      reason,
      response.status,
      response.status === 429 || response.status >= 500,
    );
  }
  if (!Array.isArray(payload?.data) || payload.data.length !== messages.length) {
    throw new ExpoPushError('Expo returned an unexpected response', response.status, true);
  }
  return payload.data;
}
