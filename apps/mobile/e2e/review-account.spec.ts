import { expect } from '@playwright/test';

import { byTestId, openTab, test, watchForErrors } from './helpers';

// App Store and Google Play reviewers can't receive our emails, so their accounts sign in
// with a password (seeded locally as review@cirqlu.test). Students never can.
test('an App Review account signs in with its password and finds the policies', async ({
  page,
}, testInfo) => {
  watchForErrors(page);
  // The policies open on the website. Stand in for it, so the test needs no network.
  await page
    .context()
    .route('https://cirqlu.app/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<h1>Cirqlu policy</h1>' }),
    );

  await page.goto('/');
  await page
    .getByRole('button', { name: 'Continue with school email' })
    .click({ timeout: 120_000 });
  await expect(page.getByTestId('terms-notice')).toHaveText(
    "By continuing, you agree to Cirqlu's Terms of Service and Privacy Policy.",
  );
  const terms = page.waitForEvent('popup');
  await page.getByTestId('policy-link-terms').click();
  expect((await terms).url()).toBe('https://cirqlu.app/terms/');
  await (await terms).close();

  await page.getByTestId('email-input').fill('review@cirqlu.test');
  await page.getByRole('button', { name: 'Send code' }).click();

  await expect(page.getByText('Enter your password')).toBeVisible();
  await page.getByTestId('password-input').fill('not-the-password');
  await page.getByTestId('password-sign-in').click();
  await expect(page.getByText("That email and password don't match.")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('review-password.png') });

  await page.getByTestId('password-input').fill('review-local-password');
  await page.getByTestId('password-sign-in').click();
  await expect(page.getByText('Hi Avery')).toBeVisible({ timeout: 30_000 });

  // The demo campus has listings to look at.
  await expect(
    page.locator('[data-testid^="listing-card-"]').filter({ visible: true }).first(),
  ).toBeVisible();

  await openTab(page, 'Me');
  await expect(page.getByText('Demo University')).toBeVisible();
  await byTestId(page, 'legal-row').click();
  await expect(byTestId(page, 'policy-row-terms')).toBeVisible();
  await expect(byTestId(page, 'policy-row-delete-account')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('policies-and-legal.png') });
  const protection = page.waitForEvent('popup');
  await byTestId(page, 'policy-row-buyer-protection').click();
  expect((await protection).url()).toBe('https://cirqlu.app/buyer-protection/');
});

test('a student address never gets a password prompt', async ({ page }) => {
  watchForErrors(page);
  await page.goto('/');
  await page
    .getByRole('button', { name: 'Continue with school email' })
    .click({ timeout: 120_000 });
  await page.getByTestId('email-input').fill(`pw.${Date.now().toString(36)}@college.harvard.edu`);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  await expect(page.getByText('Enter your password')).toHaveCount(0);
});
