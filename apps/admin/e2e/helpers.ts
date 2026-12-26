import { fileURLToPath } from 'node:url';

import { test as base, expect } from '@playwright/test';

import { publishableKey } from '@cirqlu/integration-tests/env';
import { postItem } from '@cirqlu/integration-tests/fixtures';
import { signUpStudent, type Student } from '@cirqlu/integration-tests/students';

export { expect };
export type { Student };

const FUNCTIONS_ORIGIN = process.env.FUNCTIONS_ORIGIN ?? 'http://127.0.0.1:54329';

export type StaffRole = 'moderator' | 'admin';

/** Where the staff setup saves a moderator's or an admin's signed-in session. */
export function staffState(role: StaffRole): string {
  return fileURLToPath(new URL(`./.auth/${role}.json`, import.meta.url));
}

/** A tag for this run, so a test finds what it made among earlier runs' data. */
export function runId(): string {
  return Math.random().toString(36).slice(2, 8);
}

/** A new student at the pilot campus, onboarded and signed in through the API. */
export function newStudent(name: string): Promise<Student> {
  return signUpStudent('college.harvard.edu', name);
}

/** Calls a function on the dev server as a student, the way the app does. */
export async function callFunction(
  student: Student,
  path: string,
  body: unknown = {},
): Promise<Record<string, unknown>> {
  const { data } = await student.client.auth.getSession();
  const response = await fetch(`${FUNCTIONS_ORIGIN}/functions/v1/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${data.session!.access_token}`,
      apikey: publishableKey(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = (await response.json()) as Record<string, unknown>;
  if (!response.ok) throw new Error(`${path} answered ${response.status}: ${JSON.stringify(json)}`);
  return json;
}

/** Acts out Stripe's side, or reads it, through the dev server's fake Stripe. */
export async function fakeStripe(
  path: string,
  method: 'GET' | 'POST' = 'POST',
): Promise<Record<string, unknown>> {
  const response = await fetch(`${FUNCTIONS_ORIGIN}/__fake-stripe/${path}`, { method });
  const json = (await response.json()) as Record<string, unknown>;
  if (!response.ok) throw new Error(`${path} answered ${response.status}: ${JSON.stringify(json)}`);
  return json;
}

/** The seller fills in Stripe's payout form, so money released to them goes straight out. */
export async function setUpPayouts(seller: Student): Promise<void> {
  const { url } = await callFunction(seller, 'payments/payouts/onboarding');
  const response = await fetch(url as string, { redirect: 'manual' });
  if (response.status !== 302) throw new Error(`Stripe's form answered ${response.status}`);
}

/**
 * An item the buyer bought from the seller: paid, handed over with the buyer's code, and
 * then reported as damaged, so it waits for Cirqlu to decide.
 */
export async function disputedOrder(
  seller: Student,
  buyer: Student,
  values: { title: string; priceCents: number },
): Promise<{ orderId: string; listingId: string }> {
  const item = await postItem(seller, values);
  const { data: orderId, error } = await buyer.client.rpc('create_order', {
    p_listing_id: item.id,
  });
  if (error) throw error;
  await callFunction(buyer, 'payments/checkout', { order_id: orderId });
  await fakeStripe(`pay-order/${orderId}`);

  const { data: secret, error: secretError } = await buyer.client
    .from('order_secrets')
    .select('handoff_code')
    .eq('order_id', orderId)
    .single();
  if (secretError) throw secretError;
  const { error: handoffError } = await seller.client.rpc('confirm_handoff', {
    p_order_id: orderId,
    p_code: secret.handoff_code,
  });
  if (handoffError) throw handoffError;
  const { error: disputeError } = await buyer.client.rpc('open_dispute', {
    p_order_id: orderId,
    p_reason: 'damaged',
    p_details: 'The shade arrived cracked.',
  });
  if (disputeError) throw disputeError;
  return { orderId, listingId: item.id };
}

/** React's development warnings that point to a real bug, such as a missing key. */
const REACT_ERRORS =
  /cannot be a descendant of|cannot contain a nested|unique "key" prop|two children with the same key|Maximum update depth|while rendering a different component|hydration/i;

/** Every test fails if the console throws, or React warns about a real bug. */
export const test = base.extend<{ browserErrors: string[] }>({
  browserErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(`Uncaught: ${error.message}`));
      page.on('console', (message) => {
        if (message.type() === 'error' && REACT_ERRORS.test(message.text())) {
          errors.push(message.text());
        }
      });
      await use(errors);
      expect(errors, 'errors in the console').toEqual([]);
    },
    { auto: true },
  ],
});
