import { adminClient } from '@cirqlu/integration-tests/env';
import { postItem } from '@cirqlu/integration-tests/fixtures';

import { expect, newStudent, runId, staffState, test } from './helpers';

test.use({ storageState: staffState('moderator') });

test('a moderator suspends an account, and reactivates it', async ({ page }) => {
  const run = runId();
  const name = `Pushy Seller ${run}`;
  const student = await newStudent(name);
  const title = `Mini fridge ${run}`;
  const item = await postItem(student, { title, priceCents: 4000 });
  const admin = adminClient();

  await page.goto('/users/');
  await page.getByTestId('user-search').fill(student.email);
  await page
    .getByTestId('user-list')
    .getByRole('link', { name: new RegExp(name) })
    .click();
  const detail = page.getByTestId('user-detail');
  await expect(detail).toContainText(student.email);
  await expect(detail).toContainText(title);
  // Only admins can ban.
  await expect(detail.getByTestId('ban-account')).toHaveCount(0);

  const suspend = detail.getByTestId('suspend-account');
  await suspend.getByLabel('Reason they see').fill('Repeated spam messages to other students.');
  await suspend.getByRole('button', { name: 'Suspend account' }).click();
  await expect(detail.getByTestId('reactivate-account')).toBeVisible();
  await expect(detail.getByText('Suspended', { exact: true })).toBeVisible();
  await expect(detail.getByTestId('user-history')).toContainText('Suspended an account');
  await expect(detail.getByTestId('user-history')).toContainText(
    'Repeated spam messages to other students.',
  );
  await page.screenshot({
    path: 'test-results/screens/account.png',
    fullPage: true,
    animations: 'disabled',
  });

  // Their live listing comes down with the account.
  const profile = () => admin.from('profiles').select('status').eq('id', student.userId).single();
  const listing = () =>
    admin.from('listings').select('status, removal_kind').eq('id', item.id).single();
  expect((await profile()).data).toEqual({ status: 'suspended' });
  expect((await listing()).data).toEqual({ status: 'removed', removal_kind: 'account' });

  await detail
    .getByTestId('reactivate-account')
    .getByRole('button', { name: 'Reactivate account' })
    .click();
  await expect(detail.getByTestId('suspend-account')).toBeVisible();
  await expect(detail.getByTestId('user-history')).toContainText('Reactivated an account');
  expect((await profile()).data).toEqual({ status: 'active' });
  expect((await listing()).data).toEqual({ status: 'active', removal_kind: null });
});
