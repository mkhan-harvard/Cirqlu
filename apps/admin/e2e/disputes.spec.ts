import { adminClient } from '@cirqlu/integration-tests/env';
import { postItem } from '@cirqlu/integration-tests/fixtures';

import {
  callFunction,
  disputedOrder,
  expect,
  fakeStripe,
  newStudent,
  runId,
  setUpPayouts,
  staffState,
  test,
} from './helpers';

test.use({ storageState: staffState('admin') });

test('an admin decides a dispute with a partial refund, and the money moves', async ({
  page,
  browser,
}) => {
  const run = runId();
  const [seller, buyer] = await Promise.all([
    newStudent(`Lamp Seller ${run}`),
    newStudent(`Lamp Buyer ${run}`),
  ]);
  await setUpPayouts(seller);
  const title = `Desk lamp ${run}`;
  // $25.00 plus the $2.24 Buyer Protection fee: the buyer paid $27.24.
  const { orderId } = await disputedOrder(seller, buyer, { title, priceCents: 2500 });

  // A moderator can look, but deciding moves money, so only admins can.
  const moderator = await browser.newContext({ storageState: staffState('moderator') });
  const moderatorPage = await moderator.newPage();
  await moderatorPage.goto(`/orders/?id=${orderId}`);
  await expect(moderatorPage.getByTestId('order-detail')).toContainText(
    'Only admins can decide disputes',
  );
  await expect(moderatorPage.getByTestId('decide-dispute')).toHaveCount(0);
  await moderator.close();

  await page.goto('/orders/');
  await page
    .getByTestId('order-list')
    .getByRole('link', { name: new RegExp(title) })
    .click();
  const detail = page.getByTestId('order-detail');
  await expect(detail.getByTestId('dispute')).toContainText('The shade arrived cracked.');
  await expect(detail.getByTestId('ledger-entry')).toHaveText([/Card charged.*\+\$27\.24/]);
  // The admin reads the chat before deciding.
  await expect(detail.getByRole('heading', { name: 'The chat' })).toBeVisible();

  const decide = detail.getByTestId('decide-dispute');
  await decide.getByLabel(/Partial refund/).check();
  await decide.getByLabel('Refund to the buyer').fill('25');
  await decide.getByLabel('Note both people see').fill('The shade is cracked but the lamp works.');
  await decide.getByRole('button', { name: 'Decide and move the money' }).click();
  // More than the seller's payout isn't a partial refund.
  await expect(decide.getByRole('alert')).toHaveText('Enter an amount from $0.01 to $24.99.');
  await decide.getByLabel('Refund to the buyer').fill('10');
  await decide.getByRole('button', { name: 'Decide and move the money' }).click();

  await expect(detail.getByText('Decided: Partly refunded')).toBeVisible();
  await expect(detail.getByText('Stripe has finished moving the money.')).toBeVisible();
  await expect(detail.getByTestId('dispute')).toContainText('Partly refunded');
  await expect(detail.getByTestId('decide-dispute')).toHaveCount(0);
  // Card charged $27.24; $10.00 back to the buyer; $15.00 to the seller; Cirqlu keeps its fee.
  await expect(detail.getByTestId('ledger-entry')).toHaveText([
    /Card charged.*\+\$27\.24/,
    /Refunded to the buyer.*−\$10\.00/,
    /Paid to the seller.*−\$15\.00/,
  ]);
  await expect(detail.getByTestId('ledger-kept')).toHaveText('+$2.24');
  await expect(detail.getByTestId('money')).toContainText('Seller gets$15.00');
  await expect(detail.getByTestId('order-timeline')).toContainText(
    'Dispute decided: $10.00 refunded, the rest paid out',
  );
  await page.screenshot({
    path: 'test-results/screens/dispute-decided.png',
    fullPage: true,
    animations: 'disabled',
  });

  // Stripe refunded $10.00 of the charge and sent $15.00 to the seller's account.
  expect(await fakeStripe(`order/${orderId}`, 'GET')).toEqual({
    refunds: [{ id: expect.any(String), amount_cents: 1000 }],
    transfers: [{ id: expect.any(String), destination: expect.any(String), amount_cents: 1500 }],
  });
  const { data: order } = await adminClient()
    .from('orders')
    .select('status, refund_cents, seller_payout_cents')
    .eq('id', orderId)
    .single();
  expect(order).toEqual({ status: 'released', refund_cents: 1000, seller_payout_cents: 1500 });
  // The buyer sees the decision and its note in the app.
  const { data: decision } = await buyer.client
    .from('disputes')
    .select('resolution, resolution_note')
    .eq('order_id', orderId)
    .single();
  expect(decision).toEqual({
    resolution: 'partial_refund',
    resolution_note: 'The shade is cracked but the lamp works.',
  });
});

test("a card dispute holds the seller's money until an admin records the bank's decision", async ({
  page,
}) => {
  const run = runId();
  const [seller, buyer] = await Promise.all([
    newStudent(`Lock Seller ${run}`),
    newStudent(`Lock Buyer ${run}`),
  ]);
  const title = `Bike lock ${run}`;
  // Paid ($27.24 with the fee) and handed over with the buyer's code.
  const item = await postItem(seller, { title, priceCents: 2500 });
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
  // Instead of reporting a problem in the app, the buyer goes to their bank.
  await fakeStripe(`dispute-order/${orderId}`);

  await page.goto(`/orders/?id=${orderId}`);
  const detail = page.getByTestId('order-detail');
  const card = detail.getByTestId('card-dispute');
  await expect(card).toContainText('With the bank');
  await expect(card).toContainText("The seller isn't paid until the bank decides.");
  // There's no problem report to decide, and the chat is evidence for the bank.
  await expect(detail.getByTestId('decide-dispute')).toHaveCount(0);
  await expect(detail.getByRole('heading', { name: 'The chat' })).toBeVisible();
  await card.screenshot({ path: 'test-results/screens/card-dispute.png', animations: 'disabled' });

  const form = card.getByTestId('close-card-dispute');
  await form.getByRole('button', { name: "Record the bank's decision" }).click();
  await expect(form.getByRole('alert')).toHaveText('Choose who the bank sided with.');
  await form.getByRole('radio', { name: /The bank sided with the buyer/ }).check();
  await form
    .getByLabel('Note for the record')
    .fill('Stripe reported the bank decided for the buyer.');
  await form.getByRole('button', { name: "Record the bank's decision" }).click();

  await expect(detail.getByText('Recorded: the bank sided with the buyer')).toBeVisible();
  await expect(card).toContainText('Buyer won');
  await expect(card.getByTestId('close-card-dispute')).toHaveCount(0);
  await expect(detail.getByTestId('order-timeline')).toContainText(
    'Card dispute closed: the bank returned $27.24 to the buyer',
  );
  // The bank took the $27.24 back from Cirqlu, and the seller isn't paid.
  await expect(detail.getByTestId('ledger-entry')).toHaveText([
    /Card charged.*\+\$27\.24/,
    /Refunded to the buyer.*−\$27\.24/,
  ]);
  await expect(detail.getByTestId('ledger-kept')).toHaveText('+$0.00');
  await expect(detail.getByTestId('money')).toContainText('Seller gets$0.00');

  // Cirqlu sends no refund of its own, even after the jobs run.
  await fakeStripe('run-jobs');
  expect(await fakeStripe(`order/${orderId}`, 'GET')).toEqual({ refunds: [], transfers: [] });
  const { data: order } = await adminClient()
    .from('orders')
    .select('status, cancel_reason, refund_cents')
    .eq('id', orderId)
    .single();
  expect(order).toEqual({
    status: 'refunded',
    cancel_reason: 'chargeback_lost',
    refund_cents: 2724,
  });
});
