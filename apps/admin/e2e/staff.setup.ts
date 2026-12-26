import { test as setup, expect } from '@playwright/test';

import { adminClient, uniqueEmail } from '@cirqlu/integration-tests/env';
import { waitForOtp } from '@cirqlu/integration-tests/mail';

import { staffState, type StaffRole } from './helpers';

// A new moderator and admin each run, put on the staff allowlist and signed in through the
// console's own sign-in page, so this is their first code: Supabase sends one a minute.
for (const role of ['moderator', 'admin'] satisfies StaffRole[]) {
  setup(`a new ${role} signs in to the console`, async ({ page }) => {
    const email = uniqueEmail('staff.cirqlu.test');
    const { error } = await adminClient()
      .from('signup_allowlist')
      .insert({ email, role, note: 'Console end-to-end test' });
    if (error) throw error;

    await page.goto('/');
    // Signed out, every page sends you to sign in.
    await expect(page).toHaveURL(/\/sign-in\/$/);
    await page.getByTestId('email-input').fill(email);
    await page.getByRole('button', { name: 'Send code' }).click();
    await page.getByTestId('code-input').fill(await waitForOtp(email));
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    await page.context().storageState({ path: staffState(role) });
  });
}
