import { adminClient } from '@cirqlu/integration-tests/env';

import {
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
