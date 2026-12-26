import { z } from 'zod';

import type { Enums } from './db';

export type MessageKind = Enums<'message_kind'>;
export type NotificationKind = Enums<'notification_kind'>;
export type ReportReason = Enums<'report_reason'>;

export const MAX_MESSAGE_LENGTH = 2000;

export const messageTextSchema = z
  .string()
  .trim()
  .min(1, 'Write a message first.')
  .max(MAX_MESSAGE_LENGTH, `Keep messages under ${MAX_MESSAGE_LENGTH} characters.`);

const PAYMENT_APPS = /\b(venmo|zelle|cash ?app|paypal)\b/i;
const PHONE_NUMBER =
  /(^|[^0-9])(\+?1[ .-]?)?\(?[2-9][0-9]{2}\)?[ .-]?[0-9]{3}[ .-]?[0-9]{4}([^0-9]|$)/;

/**
 * True when a message suggests paying outside Cirqlu or swapping phone numbers, so the app
 * can remind people that only payments in the app are protected. Mirrors
 * public.mentions_off_app_contact, which flags messages in the database.
 */
export function mentionsOffAppContact(text: string): boolean {
  return PAYMENT_APPS.test(text) || PHONE_NUMBER.test(text);
}

export const REPORT_REASONS: readonly { value: ReportReason; label: string }[] = [
  { value: 'scam', label: 'Scam or fraud' },
  { value: 'prohibited', label: 'Prohibited item or service' },
  { value: 'harassment', label: 'Harassment or hate' },
  { value: 'misleading', label: 'Misleading or fake listing' },
  { value: 'spam', label: 'Spam' },
  { value: 'other', label: 'Something else' },
];

export const reportSchema = z.object({
  reason: z.enum(['scam', 'prohibited', 'harassment', 'spam', 'misleading', 'other']),
  details: z.string().trim().max(1000, 'Keep it under 1,000 characters.'),
});

export type ReportValues = z.output<typeof reportSchema>;
