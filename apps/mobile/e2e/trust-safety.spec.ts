import { expect } from '@playwright/test';

import { byTestId, latestEmailId, openTab, runId, student, test, waitForCode } from './helpers';

test('a student deletes their account from Me, and can sign up again with the same email', async ({
  browser,
}, testInfo) => {
  const email = `del.${runId()}@college.harvard.edu`;
  const page = await student(browser, email, 'Dee Leaving');

  await openTab(page, 'Me');
  await expect(byTestId(page, 'support-row')).toContainText('Help and support');
  await byTestId(page, 'delete-account-row').click();

  await expect(page.getByText("What's deleted")).toBeVisible();
  await expect(
    page.getByText(/stay for the other people in them, under "Deleted user"/),
  ).toBeVisible();
  await expect(byTestId(page, 'deletion-blockers')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('delete-account.png') });
  // The confirmation dialog is accepted by student().
  await byTestId(page, 'confirm-delete-account').click();

  // Back at the start, told why.
  await expect(byTestId(page, 'signed-out-notice')).toContainText(
    'Your account was deleted. Thanks for using Cirqlu.',
    { timeout: 30_000 },
  );
  await page.screenshot({ path: testInfo.outputPath('deleted.png') });

  // The same email starts over as a new account.
  const before = await latestEmailId(email);
  await page.getByRole('button', { name: 'Continue with school email' }).click();
  await page.getByTestId('email-input').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByTestId('code-input').fill(await waitForCode(email, before));
  await expect(page.getByText('Set up your profile')).toBeVisible();
});
