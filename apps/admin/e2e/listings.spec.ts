import { adminClient } from '@cirqlu/integration-tests/env';
import { postItem } from '@cirqlu/integration-tests/fixtures';

import { expect, newStudent, runId, staffState, test } from './helpers';

test.use({ storageState: staffState('moderator') });

test('a moderator clears one flagged listing and takes another down', async ({ page }) => {
  const run = runId();
  const seller = await newStudent(`Fridge Seller ${run}`);
  // Screening flags both when they go live; neither is blocked.
  const fridge = await postItem(seller, {
    title: `Mini fridge, fits beer ${run}`,
    priceCents: 6000,
  });
  const pills = await postItem(seller, { title: `Leftover Adderall ${run}`, priceCents: 1500 });

  await page.goto('/listings/');
  const fridgeFlag = page.getByTestId('flag').filter({ hasText: `Mini fridge, fits beer ${run}` });
  const pillsFlag = page.getByTestId('flag').filter({ hasText: `Leftover Adderall ${run}` });
  await expect(fridgeFlag).toContainText('alcohol');
  await expect(fridgeFlag.locator('code')).toHaveText(['beer']);
  await expect(pillsFlag).toContainText('prescription drugs');
  await expect(pillsFlag).toContainText(`Fridge Seller ${run}`);
  await page.screenshot({
    path: 'test-results/screens/flags.png',
    fullPage: true,
    animations: 'disabled',
  });

  // A fridge that fits beer is fine.
  await fridgeFlag.getByRole('button', { name: 'Clear flag' }).click();
  await expect(fridgeFlag).toHaveCount(0);
  // Prescription drugs aren't.
  await pillsFlag
    .getByLabel('Reason the seller sees')
    .fill("Selling prescription drugs isn't allowed on Cirqlu.");
  await pillsFlag.getByRole('button', { name: 'Take down listing' }).click();
  await expect(pillsFlag).toHaveCount(0);

  await page.getByRole('button', { name: 'Cleared' }).click();
  await expect(
    page.getByTestId('flag').filter({ hasText: `Mini fridge, fits beer ${run}` }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Flagged and taken down' }).click();
  await expect(
    page.getByTestId('flag').filter({ hasText: `Leftover Adderall ${run}` }),
  ).toContainText("Taken down: Selling prescription drugs isn't allowed on Cirqlu.");

  const admin = adminClient();
  const { data: flags } = await admin
    .from('listing_flags')
    .select('listing_id, status')
    .in('listing_id', [fridge.id, pills.id]);
  expect(flags).toEqual(
    expect.arrayContaining([
      { listing_id: fridge.id, status: 'cleared' },
      { listing_id: pills.id, status: 'removed' },
    ]),
  );
  const { data: listings } = await admin
    .from('listings')
    .select('id, status')
    .in('id', [fridge.id, pills.id]);
  expect(listings).toEqual(
    expect.arrayContaining([
      { id: fridge.id, status: 'active' },
      { id: pills.id, status: 'removed' },
    ]),
  );
});
