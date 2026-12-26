import { writeFile } from 'node:fs/promises';

import { expect } from '@playwright/test';

import { byTestId, makePng, openTab, runId, signUp, test } from './helpers';

test('a student edits their profile, opens a shop and lists a service in it', async ({
  page,
}, testInfo) => {
  const tag = runId();
  await signUp(page, `shopkeeper.${tag}@college.harvard.edu`, 'Morgan Shopkeeper');

  // Profile: a photo and a bio.
  await openTab(page, 'Me');
  await byTestId(page, 'edit-profile').click();
  const avatar = testInfo.outputPath('avatar.png');
  await writeFile(avatar, makePng(800, 800, [90, 160, 120]));
  const chooser = page.waitForEvent('filechooser');
  await byTestId(page, 'change-avatar').click();
  await (await chooser).setFiles(avatar);
  await byTestId(page, 'bio-input').fill('Junior in Leverett. I cut hair and tutor math.');
  await byTestId(page, 'save-profile').click();
  await expect(page.locator('img[src*="/avatars/"]').filter({ visible: true })).toBeVisible();

  // Shop: the link follows the name.
  await byTestId(page, 'shop-row').click();
  await byTestId(page, 'shop-name-input').fill(`Morgan's Cuts ${tag}`);
  await expect(byTestId(page, 'shop-slug-input')).toHaveValue(`morgans-cuts-${tag}`);
  await byTestId(page, 'shop-about-input').fill('Fades and lineups, evenings in Leverett.');
  await byTestId(page, 'save-shop').click();
  await expect(byTestId(page, 'shop-name')).toHaveText(`Morgan's Cuts ${tag}`);
  await expect(page.getByText('No listings yet')).toBeVisible();

  // New listings go in the shop by default.
  await page.getByRole('link', { name: 'Go back' }).filter({ visible: true }).click();
  await openTab(page, 'Sell');
  await page.getByRole('tab', { name: 'A service' }).click();
  await byTestId(page, 'title-input').fill(`Fade ${tag}`);
  await byTestId(page, 'form-category-hair-beauty').click();
  await byTestId(page, 'price-input').fill('18');
  await expect(page.getByRole('switch', { name: `List in Morgan's Cuts ${tag}` })).toBeChecked();
  await byTestId(page, 'post-listing').click();
  await expect(page.getByText(`From Morgan's Cuts ${tag}`)).toBeVisible();

  await page.getByRole('button', { name: `Visit Morgan's Cuts ${tag}` }).click();
  await expect(byTestId(page, 'shop-name')).toHaveText(`Morgan's Cuts ${tag}`);
  await expect(
    page.getByRole('button', { name: `Fade ${tag}, $18/session` }).filter({ visible: true }),
  ).toBeVisible();

  // The public profile shows the bio and links to the shop.
  await page.getByRole('button', { name: /Run by Morgan Shopkeeper/ }).click();
  await expect(page.getByText('Junior in Leverett. I cut hair and tutor math.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: `Morgan's Cuts ${tag}, Shop` }).filter({ visible: true }),
  ).toBeVisible();
});
