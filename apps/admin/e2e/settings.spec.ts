import { adminClient, publicClient } from '@cirqlu/integration-tests/env';

import { expect, runId, staffState, test } from './helpers';

test.use({ storageState: staffState('admin') });

// A new campus each run, so changing its fees can't change what other tests pay.
test('an admin opens a new campus and sets its fees', async ({ page, browser }) => {
  const run = runId();
  const name = `Test College ${run}`;
  const domain = `${run}.test.edu`;

  await page.goto('/settings/');
  await page.getByRole('button', { name: 'Add a campus' }).click();
  const form = page.getByTestId('campus-form');
  await form.getByLabel('School name').fill(name);
  await form.getByLabel('Short name').fill('Not A Slug!');
  await form.getByLabel('Email domains').fill(domain);
  await form.getByRole('button', { name: 'Add campus' }).click();
  await expect(form.getByRole('alert')).toHaveText(
    'The short name is 2-40 lowercase letters, numbers and dashes.',
  );
  await form.getByLabel('Short name').fill(`test-${run}`);
  await form.getByRole('button', { name: 'Add campus' }).click();

  const campus = page.getByTestId('campus').filter({ hasText: name });
  await expect(campus).toContainText(domain);
  await expect(campus.getByTestId('fees')).toContainText('5% + $0.99');
  await expect(campus.getByTestId('fees')).toContainText('Default fees');
  // Students with that school's email can sign up now.
  const { data: check } = await publicClient().rpc('check_email_domain', {
    p_email: `someone@mail.${domain}`,
  });
  expect(check).toMatchObject({ supported: true, campus: { name } });

  await campus.getByRole('button', { name: 'Change fees' }).click();
  const fees = campus.getByTestId('fee-form');
  await fees.getByLabel('Buyer Protection (%)').fill('6');
  await fees.getByLabel('Plus a flat ($)').fill('0.50');
  await fees.getByLabel('Promotion (%)').fill('10');
  await fees.getByLabel('Protection window (hours)').fill('72');
  // $25.00 + 6% + $0.50
  await expect(fees).toContainText('On a $25.00 sale the buyer pays $27.00.');
  await fees.getByRole('button', { name: 'Save fees' }).click();
  await expect(campus.getByTestId('fees')).toContainText('6% + $0.50');
  await expect(campus.getByTestId('fees')).toContainText('10% of a promoted sale');
  await expect(campus.getByTestId('fees')).toContainText('72 hours after the handoff');
  await page.screenshot({
    path: 'test-results/screens/settings.png',
    fullPage: true,
    animations: 'disabled',
  });

  const { data: campusRow } = await adminClient()
    .from('campuses')
    .select('id, slug, email_domains, is_active')
    .eq('name', name)
    .single();
  expect(campusRow).toMatchObject({
    slug: `test-${run}`,
    email_domains: [domain],
    is_active: true,
  });
  const { data: schedule } = await adminClient()
    .from('fee_schedules')
    .select('buyer_fee_bps, buyer_fee_fixed_cents, promo_fee_bps, protection_hours')
    .eq('campus_id', campusRow!.id);
  expect(schedule).toEqual([
    { buyer_fee_bps: 600, buyer_fee_fixed_cents: 50, promo_fee_bps: 1000, protection_hours: 72 },
  ]);

  // Moderators can read these settings but not change them.
  const moderator = await browser.newContext({ storageState: staffState('moderator') });
  const moderatorPage = await moderator.newPage();
  await moderatorPage.goto('/settings/');
  await expect(moderatorPage.getByText('Only admins can change these')).toBeVisible();
  await expect(moderatorPage.getByTestId('campus').filter({ hasText: name })).toContainText(
    '6% + $0.50',
  );
  await expect(moderatorPage.getByRole('button', { name: 'Change fees' })).toHaveCount(0);
  await expect(moderatorPage.getByRole('button', { name: 'Add a campus' })).toHaveCount(0);
  await moderator.close();

  // Everything staff did shows in the activity log.
  await page.goto('/activity/');
  await expect(page.getByTestId('activity').locator('tbody tr').first()).toContainText(
    'Changed fees',
  );
  await expect(page.getByTestId('activity')).toContainText('Changed a campus');
});
