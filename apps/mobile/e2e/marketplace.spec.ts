import { writeFile } from 'node:fs/promises';

import { expect } from '@playwright/test';

import { byTestId, makePng, openTab, runId, signUp, test } from './helpers';

test('a student posts an item, a classmate finds and saves it, another campus cannot see it', async ({
  browser,
}, testInfo) => {
  const tag = runId();
  const title = `Desk lamp ${tag}`;
  const shot = (page: import('@playwright/test').Page, name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`) });

  // The seller posts an item with a photo.
  const seller = await (await browser.newContext()).newPage();
  await signUp(seller, `seller.${tag}@college.harvard.edu`, 'Sasha Seller');
  await openTab(seller, 'Sell');
  await expect(seller.getByText('Sell something')).toBeVisible();

  await byTestId(seller, 'title-input').fill(title);
  await byTestId(seller, 'form-category-electronics').click();
  await byTestId(seller, 'price-input').fill('15');
  await byTestId(seller, 'condition-good').click();
  await byTestId(seller, 'description-input').fill('Warm light, USB port on the base.');
  await byTestId(seller, 'location-input').fill('Science Center plaza');

  // Items need a photo before they go live.
  await byTestId(seller, 'post-listing').click();
  await expect(seller.getByText('Add at least one photo before posting an item.')).toBeVisible();

  const photo = testInfo.outputPath('lamp.png');
  await writeFile(photo, makePng(2400, 1800, [240, 180, 60]));
  const chooser = seller.waitForEvent('filechooser');
  await byTestId(seller, 'add-photos').click();
  await (await chooser).setFiles(photo);
  await expect(byTestId(seller, 'photo-0')).toBeVisible();
  await shot(seller, '01-sell-form');

  await byTestId(seller, 'post-listing').click();
  await expect(byTestId(seller, 'listing-title')).toHaveText(title, { timeout: 60_000 });
  await expect(byTestId(seller, 'listing-price')).toHaveText('$15');
  // The photo was resized to 1600 px on the phone before upload, and served from storage.
  const fullPhoto = seller.locator('img[src*="/listing-media/"]:not([src*="_thumb"])');
  await expect(fullPhoto).toBeVisible();
  // Polled: naturalWidth stays 0 until the image has loaded.
  await expect
    .poll(() => fullPhoto.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1600);
  await shot(seller, '02-listing-owner');
  const listingId = new URL(seller.url()).pathname.split('/').pop()!;

  // A classmate sees it in the feed, finds it by search and saves it.
  const buyer = await (await browser.newContext()).newPage();
  await signUp(buyer, `buyer.${tag}@college.harvard.edu`, 'Blake Buyer');
  const cardName = `${title}, $15`;
  const card = byTestId(buyer, 'feed').getByRole('button', { name: cardName });
  await expect(card).toBeVisible();
  // Cards load the 400 px thumbnail, not the full photo.
  const thumb = card.locator('img[src*="_thumb"]');
  await expect(thumb).toBeVisible();
  expect(await thumb.evaluate((img: HTMLImageElement) => img.naturalHeight)).toBe(400);
  await shot(buyer, '03-feed');

  await openTab(buyer, 'Search');
  await byTestId(buyer, 'search-input').fill(tag);
  // Both tabs stay mounted on the web, so look inside the search results.
  const result = byTestId(buyer, 'search-results').getByRole('button', { name: cardName });
  await expect(result).toBeVisible();
  await shot(buyer, '04-search');
  await result.click();
  await expect(byTestId(buyer, 'listing-title')).toHaveText(title);
  await byTestId(buyer, 'save-button').click();
  await expect(byTestId(buyer, 'save-button')).toContainText('Saved');
  await expect(buyer.getByText('1 save')).toBeVisible();
  await shot(buyer, '05-listing-buyer');

  await buyer.goto('/account/saved');
  await expect(
    byTestId(buyer, 'saved-listings').getByRole('button', { name: cardName }),
  ).toBeVisible();

  // A student at another school can't find it or open it.
  const outsider = await (await browser.newContext()).newPage();
  await signUp(outsider, `visitor.${tag}@demo.edu`, 'Dana Demo');
  await openTab(outsider, 'Search');
  await byTestId(outsider, 'search-input').fill(tag);
  await expect(outsider.getByText('No matches')).toBeVisible();
  await outsider.goto(`/listing/${listingId}`);
  await expect(outsider.getByText("We couldn't find that.")).toBeVisible();
});
