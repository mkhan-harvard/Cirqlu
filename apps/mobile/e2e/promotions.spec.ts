import { expect, type Page } from '@playwright/test';

import { byTestId, openTab, payInStripe, postItem, runId, student, test } from './helpers';

test('a promoted listing shows labeled in search, and its sale pays the promotion fee', async ({
  browser,
}, testInfo) => {
  const tag = runId();
  const desk = `Standing desk ${tag}`;
  const chair = `Desk chair ${tag}`;
  const shot = (page: Page, name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`) });

  // Pia posts a desk and promotes it: she pays 8% only if it sells while promoted.
  const seller = await student(browser, `pia.${tag}@college.harvard.edu`, 'Pia Seller');
  const deskId = await postItem(seller, desk, '25', testInfo);
  await expect(byTestId(seller, 'promote-card')).toContainText(
    'You pay 8% only if it sells while promoted.',
  );
  await byTestId(seller, 'promote-listing').click();
  await expect(byTestId(seller, 'promote-sheet')).toContainText('$2.00 at this price');
  await shot(seller, '01-promote-sheet');
  await byTestId(seller, 'confirm-promote').click();
  await expect(seller.getByTestId('promote-sheet')).toBeHidden();
  await expect(byTestId(seller, 'promotion-time-left')).toHaveText('7 days left');
  await shot(seller, '02-promoted');

  // Then a chair, which she doesn't promote.
  await seller.goto('/');
  await expect(seller.getByText('Hi Pia')).toBeVisible();
  const chairId = await postItem(seller, chair, '40', testInfo);
  await expect(byTestId(seller, 'promote-card')).toBeVisible();

  // Quinn searches, newest first. The chair is newer, but the desk takes the promoted
  // spot, second, labeled.
  const buyer = await student(browser, `quinn.${tag}@college.harvard.edu`, 'Quinn Buyer');
  await openTab(buyer, 'Search');
  await byTestId(buyer, 'search-input').fill(tag);
  await byTestId(buyer, 'open-filters').click();
  await byTestId(buyer, 'sort-newest').click();
  await byTestId(buyer, 'apply-filters').click();
  // The sheet slides away before the results show.
  await expect(buyer.locator('[aria-modal="true"]')).toHaveCount(0);
  const results = byTestId(buyer, 'search-results');
  const cards = results.locator('[data-testid^="listing-card-"]');
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toHaveAttribute('data-testid', `listing-card-${chairId}`);
  await expect(cards.nth(1)).toHaveAttribute('data-testid', `listing-card-${deskId}`);
  await expect(cards.nth(1)).toContainText('Promoted');
  await expect(cards.nth(0)).not.toContainText('Promoted');
  await shot(buyer, '03-search');

  // Quinn opens the desk. Pia's stats count the view and the open.
  await cards.nth(1).click();
  await expect(byTestId(buyer, 'listing-title')).toHaveText(desk);
  await expect(byTestId(buyer, 'promote-card')).toHaveCount(0);
  await expect
    .poll(
      async () => {
        await seller.goto(`/listing/${deskId}`);
        await expect(byTestId(seller, 'promotion-running')).toBeVisible();
        return [
          await byTestId(seller, 'promotion-views').getAttribute('aria-label'),
          await byTestId(seller, 'promotion-opens').getAttribute('aria-label'),
        ];
      },
      { timeout: 30_000 },
    )
    .toEqual(['1 views', '1 opens']);
  await shot(seller, '04-stats');

  // Quinn buys it. Buyer Protection costs what it always does: the total is $27.24.
  await expect(byTestId(buyer, 'buy-now-total')).toHaveText('$27.24 total with Buyer Protection');
  await byTestId(buyer, 'buy-now').click();
  await expect(byTestId(buyer, 'pay-button')).toBeVisible();
  const orderId = new URL(buyer.url()).pathname.split('/').pop()!;
  await byTestId(buyer, 'pay-button').click();
  await payInStripe(orderId);
  await expect(byTestId(buyer, 'order-guidance')).toContainText('Paid. Now meet Pia');

  // Pia's share is the price less the 8% promotion fee.
  await seller.goto(`/order/${orderId}`);
  await expect(byTestId(seller, 'price-breakdown')).toContainText('Promotion fee');
  await expect(byTestId(seller, 'price-breakdown')).toContainText('−$2.00');
  await expect(byTestId(seller, 'price-total')).toHaveText(/You get\s*\$23\.00/);
  await shot(seller, '05-seller-order');

  // The handoff, and Quinn says all good.
  await byTestId(buyer, 'show-code').click();
  const code = (await byTestId(buyer, 'handoff-code').innerText()).replace(/\D/g, '');
  await byTestId(seller, 'handoff-code-input').fill(code);
  await byTestId(seller, 'confirm-handoff').click();
  await expect(byTestId(seller, 'order-guidance')).toContainText('Handed off');
  await expect(byTestId(buyer, 'order-guidance')).toContainText('All good?');
  await byTestId(buyer, 'confirm-received').click();
  await expect(byTestId(buyer, 'order-guidance')).toContainText('Order complete');

  // Once Pia sets up payouts, the transfer reaches her: $23.00.
  await expect(byTestId(seller, 'order-guidance')).toContainText('You got paid');
  await byTestId(seller, 'go-to-earnings').click();
  const popup = seller.waitForEvent('popup');
  await byTestId(seller, 'set-up-payouts').click();
  await (await popup).waitForEvent('close', { timeout: 60_000 });
  await expect(byTestId(seller, 'available-balance')).toHaveText('$23.00');

  // The sale ended the promotion.
  await seller.goto(`/listing/${deskId}`);
  await expect(byTestId(seller, 'listing-title')).toHaveText(desk);
  await expect(seller.getByText('Sold', { exact: true })).toBeVisible();
  await expect(byTestId(seller, 'promotion-running')).toHaveCount(0);
  await expect(byTestId(seller, 'promote-card')).toHaveCount(0);
});
