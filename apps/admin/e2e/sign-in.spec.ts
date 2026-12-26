import { uniqueEmail } from '@cirqlu/integration-tests/env';
import { waitForOtp } from '@cirqlu/integration-tests/mail';

import { expect, test } from './helpers';

test('a student signing in is told the console is for staff', async ({ page }) => {
  // A new campus address: its first code, so Supabase's one-a-minute limit doesn't apply.
  const email = uniqueEmail('college.harvard.edu');

  await page.goto('/reports/');
  await expect(page).toHaveURL(/\/sign-in\/$/);
  await page.getByTestId('email-input').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByTestId('code-input').fill(await waitForOtp(email));
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page.getByText("This account can't use the console")).toBeVisible();
  await expect(page.getByText(`${email} isn't a Cirqlu moderator or admin.`)).toBeVisible();
  // The console's pages stay closed to them.
  await page.goto('/reports/');
  await expect(page).toHaveURL(/\/sign-in\/$/);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByTestId('email-input')).toBeVisible();
});
