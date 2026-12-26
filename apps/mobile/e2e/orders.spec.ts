import { expect, type Page } from '@playwright/test';

import {
  CARDS,
  byTestId,
  fakeStripe,
  payWithCard,
  postItem,
  runId,
  student,
  test,
} from './helpers';

test('a classmate buys with Buy now, the code changes hands at the meetup, and the seller cashes out', async ({
  browser,
}, testInfo) => {
  const tag = runId();
  const title = `Desk lamp ${tag}`;
  const shot = (page: Page, name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`) });

  const seller = await student(browser, `sam.${tag}@college.harvard.edu`, 'Sam Seller');
  const listingId = await postItem(seller, title, '25', testInfo);

  // Bea sees what it costs with Buyer Protection, and buys it.
  const buyer = await student(browser, `bea.${tag}@college.harvard.edu`, 'Bea Buyer');
  await buyer.goto(`/listing/${listingId}`);
  await expect(byTestId(buyer, 'buy-now-total')).toHaveText('$27.24 total with Buyer Protection');
  await byTestId(buyer, 'buy-now').click();
  await expect(byTestId(buyer, 'price-total')).toContainText('$27.24');
  await expect(buyer.getByText(/Held for you: \d+ min left/)).toBeVisible();
  const orderId = new URL(buyer.url()).pathname.split('/').pop()!;

  // They'll meet outside the Science Center.
  await byTestId(buyer, 'meetup-row').click();
  await byTestId(buyer, 'meetup-sheet')
    .getByRole('radio', { name: /Science Center Plaza/ })
    .click();
  await byTestId(buyer, 'save-spot').click();
  await expect(byTestId(buyer, 'meetup-row')).toContainText('Science Center Plaza');
  await expect(buyer.getByTestId('meetup-sheet')).toBeHidden();
  await shot(buyer, '01-checkout');

  // Bea's first card is declined: Stripe's message shows, and nothing is paid.
  await payWithCard(buyer, CARDS.declined);
  await expect(buyer.getByText('Your card was declined.')).toBeVisible();
  await expect(byTestId(buyer, 'pay-button')).toBeEnabled();

  // Another card goes through. Stripe's webhook marks the order paid, and Bea's checkout
  // turns into the order.
  await payWithCard(buyer, CARDS.visa);
  await expect(byTestId(buyer, 'order-guidance')).toContainText('Paid. Now meet Sam');
  await expect(buyer).toHaveURL(new RegExp(`/order/${orderId}$`));

  // The listing is spoken for, and the chat shows the order.
  await seller.goto('/orders');
  await byTestId(seller, `order-${orderId}`).click();
  await expect(byTestId(seller, 'order-guidance')).toContainText('Bea paid. Time to meet');
  await expect(byTestId(seller, 'price-total')).toHaveText(/You get\s*\$25\.00/);
  // Sam hasn't set up payouts, so the order asks now rather than after the handoff.
  await expect(byTestId(seller, 'payout-prompt')).toContainText('your $25.00 reaches you');
  await byTestId(seller, 'message-other').click();
  await expect(byTestId(seller, 'order-banner')).toContainText('Paid, ready to meet');
  await seller.goBack();

  // At the meetup Bea checks the lamp, then shows the code.
  await byTestId(buyer, 'show-code').click();
  const code = (await byTestId(buyer, 'handoff-code').innerText()).replace(/\D/g, '');
  expect(code).toHaveLength(6);
  await shot(buyer, '02-handoff-code');

  // Sam mistypes it once, then gets it right.
  await byTestId(seller, 'handoff-code-input').fill(code === '000000' ? '111111' : '000000');
  await byTestId(seller, 'confirm-handoff').click();
  await expect(seller.getByText("That code isn't right. 4 tries left.")).toBeVisible();
  await byTestId(seller, 'handoff-code-input').fill(code);
  await byTestId(seller, 'confirm-handoff').click();
  await expect(byTestId(seller, 'order-guidance')).toContainText('Handed off');

  // Bea's order updates live. All good: Sam gets paid now rather than in 48 hours.
  await expect(byTestId(buyer, 'order-guidance')).toContainText('All good?');
  await byTestId(buyer, 'confirm-received').click();
  await expect(byTestId(buyer, 'order-guidance')).toContainText('Order complete');
  await expect(byTestId(buyer, 'order-timeline')).toContainText('Handoff confirmed');
  await byTestId(buyer, 'star-5').click();
  await byTestId(buyer, 'review-body').fill('Lamp works great. Easy meetup.');
  await byTestId(buyer, 'submit-review').click();
  await expect(byTestId(buyer, 'my-review')).toBeVisible();
  await shot(buyer, '03-complete');

  // Sam's money waits for payout setup. The web app goes to Stripe's form in the same tab
  // (the fake fills it in), Stripe sends Sam back to Earnings, and the money moves to Sam's
  // account.
  await expect(byTestId(seller, 'order-guidance')).toContainText('You got paid');
  await expect(byTestId(seller, 'payout-prompt')).toBeHidden();
  await byTestId(seller, 'go-to-earnings').click();
  await expect(seller.getByText('Waiting for payout setup')).toBeVisible();
  await expect(byTestId(seller, 'available-balance')).toHaveText('$0.00');
  await byTestId(seller, 'set-up-payouts').click();
  await expect(seller.getByText(/Payouts are set up/)).toBeVisible({ timeout: 60_000 });
  await expect(seller).toHaveURL(/\/earnings$/);
  await expect(byTestId(seller, 'available-balance')).toHaveText('$25.00');
  // The page loaded fresh from Stripe's link, and back still goes somewhere: Home.
  await expect(
    seller.getByRole('link', { name: 'Go back' }).filter({ visible: true }),
  ).toBeVisible();
  await shot(seller, '04-earnings');

  // Sam cashes out, and Stripe reports the payout sent.
  await byTestId(seller, 'cash-out').click();
  await expect(seller.getByText('$25.00 is on its way to your bank.')).toBeVisible();
  await expect(byTestId(seller, 'available-balance')).toHaveText('$0.00');
  expect((await fakeStripe('settle-payouts')).status).toBe(200);
  await seller.reload();
  await expect(seller.getByText('Sent', { exact: true })).toBeVisible();
  await shot(seller, '05-cashed-out');

  // Everyone can see the sale and Bea's review on Sam's profile.
  await buyer.goto(`/listing/${listingId}`);
  await byTestId(buyer, 'seller-card').click();
  await expect(byTestId(buyer, 'profile-reviews')).toContainText('Lamp works great. Easy meetup.');
  await expect(buyer.getByText('1 sale', { exact: true })).toBeVisible();
  await expect(buyer.getByText('5.0 · 1 review')).toBeVisible();
});

test('a buyer who cancels after paying gets a full refund, and the item goes back on sale', async ({
  browser,
}, testInfo) => {
  const tag = runId();
  const title = `Floor lamp ${tag}`;

  const seller = await student(browser, `sol.${tag}@college.harvard.edu`, 'Sol Seller');
  const listingId = await postItem(seller, title, '40', testInfo);

  // Ben starts a Buy now and steps away. The listing now leads back to the checkout.
  const buyer = await student(browser, `ben.${tag}@college.harvard.edu`, 'Ben Buyer');
  await buyer.goto(`/listing/${listingId}`);
  await byTestId(buyer, 'buy-now').click();
  await expect(byTestId(buyer, 'pay-button')).toBeVisible();
  const orderId = new URL(buyer.url()).pathname.split('/').pop()!;
  await buyer.goto(`/listing/${listingId}`);
  await expect(byTestId(buyer, 'my-order-button')).toContainText('Continue to checkout');

  // The order is also under Orders, and pinned in the chat with Sol, ready to pay.
  await buyer.goto('/orders');
  await byTestId(buyer, `order-${orderId}`).click();
  await expect(byTestId(buyer, 'order-guidance')).toContainText('Pay to confirm');
  await byTestId(buyer, 'message-other').click();
  await expect(byTestId(buyer, 'order-banner')).toContainText('Waiting for payment');
  await byTestId(buyer, 'banner-pay').click();

  await payWithCard(buyer);
  await expect(byTestId(buyer, 'order-guidance')).toContainText('Paid. Now meet Sol');

  // Then Ben cancels, and the whole payment goes back to the card.
  await byTestId(buyer, 'cancel-order').click();
  await expect(byTestId(buyer, 'order-guidance')).toContainText(
    'You cancelled, so $42.99 goes back to your card.',
  );
  await expect(byTestId(buyer, 'order-guidance')).toContainText('5 to 10 business days');
  await expect(byTestId(buyer, 'order-timeline')).toContainText('Refund sent to the card');

  // Sol is told, and the lamp is for sale again.
  await seller.goto('/notifications');
  await expect(
    seller.getByText(`Ben Buyer cancelled the order for ${title} and got a refund.`),
  ).toBeVisible();
  await seller.goto(`/orders`);
  await seller.getByRole('tab', { name: 'Past' }).click();
  await expect(byTestId(seller, `order-${orderId}`)).toContainText('Refunded');

  await buyer.goto(`/listing/${listingId}`);
  await expect(byTestId(buyer, 'buy-now')).toBeVisible();
});
