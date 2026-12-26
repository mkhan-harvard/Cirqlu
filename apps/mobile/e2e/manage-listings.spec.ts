import { writeFile } from 'node:fs/promises';

import { expect, type Page } from '@playwright/test';

import { byTestId, makePng, openTab, runId, signUp, test } from './helpers';

async function addPhotos(page: Page, files: string[]) {
  const chooser = page.waitForEvent('filechooser');
  await byTestId(page, 'add-photos').click();
  await (await chooser).setFiles(files);
}

test('a seller drafts a service, posts it, edits its photos and price, then sells it', async ({
  page,
}, testInfo) => {
  page.on('dialog', (dialog) => void dialog.accept());
  const tag = runId();
  const title = `Calculus tutoring ${tag}`;
  await signUp(page, `tutor.${tag}@college.harvard.edu`, 'Taylor Tutor');

  // A service needs no photo, and can be saved as a draft first.
  await openTab(page, 'Sell');
  await page.getByRole('tab', { name: 'A service' }).click();
  await byTestId(page, 'title-input').fill(title);
  await byTestId(page, 'form-category-tutoring').click();
  await byTestId(page, 'price-input').fill('25');
  await page.getByRole('tab', { name: 'Per hour' }).click();
  await byTestId(page, 'duration-input').fill('60');
  await byTestId(page, 'save-draft').click();

  await expect(byTestId(page, 'listing-title')).toHaveText(title);
  await expect(page.getByText('Only you can see this.')).toBeVisible();
  await byTestId(page, 'publish-listing').click();
  await expect(page.getByText('Only you can see this.')).toBeHidden();
  await expect(byTestId(page, 'listing-price')).toHaveText('$25/hr');

  // Edit: add two photos, make the second the cover, raise the price.
  const square = testInfo.outputPath('square.png');
  const wide = testInfo.outputPath('wide.png');
  await writeFile(square, makePng(1000, 1000, [220, 60, 60]));
  await writeFile(wide, makePng(1200, 800, [60, 90, 220]));
  await byTestId(page, 'edit-listing').click();
  await addPhotos(page, [square, wide]);
  await expect(byTestId(page, 'photo-1')).toBeVisible();
  await page.getByRole('button', { name: 'Make photo 2 the cover' }).click();
  await byTestId(page, 'price-input').fill('30');
  await byTestId(page, 'save-listing').click();

  await expect(byTestId(page, 'listing-price')).toHaveText('$30/hr');
  const photos = page.locator('img[src*="/listing-media/"]:not([src*="_thumb"])');
  await expect(photos).toHaveCount(2);
  // The wide photo is now first.
  await expect(photos.first()).toBeVisible();
  // Polled: naturalWidth stays 0 until the image has loaded.
  await expect
    .poll(() => photos.first().evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1200);

  // Remove the cover photo: the square one becomes the cover.
  await byTestId(page, 'edit-listing').click();
  await byTestId(page, 'remove-photo-0').click();
  await expect(byTestId(page, 'photo-1')).toBeHidden();
  await byTestId(page, 'save-listing').click();
  await expect(photos).toHaveCount(1);
  await expect(photos.first()).toBeVisible();
  await expect
    .poll(() => photos.first().evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1000);

  // Archive, relist, then mark it sold.
  await byTestId(page, 'archive-listing').click();
  await expect(page.getByText("Classmates can't see this.")).toBeVisible();
  await byTestId(page, 'relist-listing').click();
  await expect(byTestId(page, 'mark-sold')).toBeVisible();
  await byTestId(page, 'mark-sold').click();
  await expect(page.getByText(/You marked this sold/)).toBeVisible();

  // It shows under Sold in the seller's listings.
  await page.goto('/account/listings');
  await page.getByRole('tab', { name: 'Sold' }).click();
  await expect(
    byTestId(page, 'my-listings').getByRole('button', { name: `${title}, $30/hr` }),
  ).toBeVisible();
});

test('a seller deletes a draft', async ({ page }) => {
  page.on('dialog', (dialog) => void dialog.accept());
  const tag = runId();
  await signUp(page, `drafter.${tag}@college.harvard.edu`, 'Drew Drafter');

  await openTab(page, 'Sell');
  await byTestId(page, 'title-input').fill(`Old couch ${tag}`);
  await byTestId(page, 'form-category-furniture').click();
  await byTestId(page, 'price-input').fill('0');
  await byTestId(page, 'condition-fair').click();
  await byTestId(page, 'save-draft').click();
  await expect(byTestId(page, 'listing-price')).toHaveText('Free');
  const url = page.url();

  await byTestId(page, 'delete-listing').click();
  await expect(byTestId(page, 'listing-title')).toBeHidden();
  await page.goto(url);
  await expect(page.getByText("We couldn't find that.")).toBeVisible();
});
