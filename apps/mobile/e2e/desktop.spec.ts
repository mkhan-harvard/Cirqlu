import { expect, type Locator, type Page } from '@playwright/test';

import { byTestId, DESKTOP, openTab, payWithCard, postItem, runId, student, test } from './helpers';

/** Where an element is on the page. */
async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error('Not on screen');
  return found;
}

test('on a laptop the web app has a side menu, a wide grid, the inbox beside the chat, photos beside details, and card checkout', async ({
  browser,
}, testInfo) => {
  const tag = runId();
  const title = `Bookshelf ${tag}`;
  const shot = (page: Page, name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`) });

  // Sam posts from a laptop: the menu is down the side, and there's no tab bar.
  const seller = await student(browser, `sam.${tag}@college.harvard.edu`, 'Sam Seller', DESKTOP);
  await expect(byTestId(seller, 'side-nav')).toBeVisible();
  await expect(seller.getByRole('tab', { name: 'Home', exact: true })).toHaveCount(0);
  const listingId = await postItem(seller, title, '45', testInfo);

  // A listing's photos sit beside its details, with the buttons near the top.
  const photos = await box(byTestId(seller, 'photo-carousel'));
  const details = await box(byTestId(seller, 'listing-details'));
  expect(details.x).toBeGreaterThan(photos.x + photos.width - 1);
  expect(Math.abs(details.y - photos.y)).toBeLessThan(40);
  await expect(byTestId(seller, 'edit-listing')).toBeVisible();
  await shot(seller, '01-listing');

  // The feed has four listings to a row in a window this wide: each card takes a quarter of
  // it. (Measured on one card, so the test doesn't depend on how many listings exist.)
  await openTab(seller, 'Home');
  const feed = await box(byTestId(seller, 'feed'));
  const card = await box(
    byTestId(seller, 'feed')
      .locator('[data-testid^="listing-card-"]')
      .filter({ visible: true })
      .first(),
  );
  expect(feed.width / card.width).toBeGreaterThan(3.5);
  expect(feed.width / card.width).toBeLessThan(4.5);
  await shot(seller, '02-feed');

  // Bea messages Sam from her laptop. The inbox stays on the left of the chat.
  const buyer = await student(browser, `bea.${tag}@college.harvard.edu`, 'Bea Buyer', DESKTOP);
  await buyer.goto(`/listing/${listingId}`);
  await byTestId(buyer, 'message-button').click();
  await expect(buyer).toHaveURL(/\/chat\//);
  await byTestId(buyer, 'composer-input').fill('Hi! Is the bookshelf still available?');
  await byTestId(buyer, 'composer-send').click();
  const list = byTestId(buyer, 'inbox-list');
  await expect(list).toBeVisible();
  await expect(list).toContainText('Is the bookshelf still available?');
  const pane = await box(list);
  const thread = await box(byTestId(buyer, 'message-list'));
  expect(thread.x).toBeGreaterThan(pane.x + pane.width - 1);
  await shot(buyer, '03-chat');

  // Sam's Inbox shows the conversation beside an empty pane; opening it keeps the list.
  await openTab(seller, 'Inbox');
  await expect(byTestId(seller, 'inbox-placeholder')).toBeVisible();
  await expect(byTestId(seller, 'nav-inbox')).toHaveAccessibleName(/Inbox, 1 unread/);
  await byTestId(seller, 'inbox-list').getByText('Bea Buyer').click();
  await expect(byTestId(seller, 'message-list')).toContainText(
    'Hi! Is the bookshelf still available?',
  );
  await expect(byTestId(seller, 'inbox-list')).toBeVisible();
  await byTestId(seller, 'composer-input').fill('Yes it is. Want to see it tomorrow?');
  await byTestId(seller, 'composer-send').click();
  await expect(byTestId(buyer, 'message-list')).toContainText('Want to see it tomorrow?');
  await shot(seller, '04-inbox');

  // The side menu goes back to a tab from anywhere, closing what was open on top.
  await openTab(seller, 'Me');
  await expect(seller).toHaveURL(/\/me$/);
  await openTab(seller, 'Home');
  await expect(seller.getByText('Hi Sam')).toBeVisible();

  // Sheets open as dialogs in the middle of the window.
  await buyer.goto(`/listing/${listingId}`);
  await byTestId(buyer, 'report-listing').click();
  const dialog = buyer.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(/^Report/);
  const panel = await box(byTestId(buyer, 'report-sheet'));
  expect(panel.width).toBeLessThanOrEqual(560);
  expect(panel.x).toBeGreaterThan(200);
  // Let the fade-in finish before the picture.
  await buyer.waitForTimeout(400);
  await shot(buyer, '05-dialog');
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();

  // Bea buys it in the web app: the card form is on the checkout page.
  await byTestId(buyer, 'buy-now').click();
  await expect(byTestId(buyer, 'payment-form')).toBeVisible();
  await expect(byTestId(buyer, 'pay-button')).toBeEnabled();
  await shot(buyer, '06-checkout');
  await payWithCard(buyer);
  await expect(byTestId(buyer, 'order-guidance')).toContainText('Paid. Now meet Sam');
  await shot(buyer, '07-order');
});
