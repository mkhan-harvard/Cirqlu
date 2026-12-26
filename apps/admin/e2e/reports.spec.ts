import { adminClient } from '@cirqlu/integration-tests/env';
import { postItem } from '@cirqlu/integration-tests/fixtures';

import { expect, newStudent, runId, staffState, test } from './helpers';

test.use({ storageState: staffState('moderator') });

test('a report about a listing ends with the listing taken down, then put back', async ({
  page,
}) => {
  const run = runId();
  const [seller, reporter] = await Promise.all([
    newStudent(`Lamp Seller ${run}`),
    newStudent(`Careful Reporter ${run}`),
  ]);
  const title = `Desk lamp ${run}`;
  const item = await postItem(seller, { title, priceCents: 2500 });
  const { data: reportId, error } = await reporter.client.rpc('report_content', {
    p_reason: 'prohibited',
    p_details: 'They told me it was taken from the library.',
    p_listing_id: item.id,
  });
  if (error) throw error;

  // The moderator finds it in the queue and reads it.
  await page.goto('/reports/');
  await page
    .getByTestId('report-list')
    .getByRole('link', { name: new RegExp(title) })
    .click();
  const detail = page.getByTestId('report-detail');
  await expect(detail.getByTestId('listing-summary')).toContainText(title);
  await expect(detail).toContainText('They told me it was taken from the library.');
  await expect(detail).toContainText(`Careful Reporter ${run}`);
  await expect(detail).toContainText(`Lamp Seller ${run}`);
  await page.screenshot({
    path: 'test-results/screens/report.png',
    fullPage: true,
    animations: 'disabled',
  });

  // Taking it down needs a reason, because the seller reads it.
  const takeDown = detail.getByTestId('take-down-listing');
  await takeDown.getByRole('button', { name: 'Take down listing' }).click();
  await expect(takeDown.getByRole('alert')).toHaveText('Fill in “Reason the seller sees” first.');
  const reason = "Selling stolen property isn't allowed on Cirqlu.";
  await takeDown.getByLabel('Reason the seller sees').fill(reason);
  await takeDown.getByRole('button', { name: 'Take down listing' }).click();

  // The report closes as resolved, so there's nothing left to do on it.
  await expect(detail.getByText('Resolved', { exact: true })).toBeVisible();
  await expect(detail.getByTestId('listing-summary')).toContainText(`Taken down: ${reason}`);
  await expect(detail.getByTestId('take-down-listing')).toHaveCount(0);

  const admin = adminClient();
  const { data: listing } = await admin
    .from('listings')
    .select('status, removal_kind, removed_reason')
    .eq('id', item.id)
    .single();
  expect(listing).toEqual({
    status: 'removed',
    removal_kind: 'moderation',
    removed_reason: reason,
  });
  const { data: report } = await admin
    .from('reports')
    .select('status')
    .eq('id', reportId!)
    .single();
  expect(report).toEqual({ status: 'resolved' });
  // The seller hears why, and the reporter hears it was handled.
  const { data: notices } = await admin
    .from('notifications')
    .select('user_id, kind')
    .in('user_id', [seller.userId, reporter.userId]);
  expect(notices).toEqual(
    expect.arrayContaining([
      { user_id: seller.userId, kind: 'listing_removed' },
      { user_id: reporter.userId, kind: 'report_resolved' },
    ]),
  );
  // Classmates can't see it any more.
  const { data: visible } = await reporter.client.from('listings').select('id').eq('id', item.id);
  expect(visible).toEqual([]);

  // On second thought, it goes back up from the taken-down list.
  await page.goto('/listings/');
  await page.getByRole('button', { name: 'All taken down' }).click();
  const removed = page.getByTestId('removed-listing').filter({ hasText: title });
  await expect(removed).toContainText(reason);
  await removed.getByRole('button', { name: 'Restore listing' }).click();
  await expect(removed).toHaveCount(0);

  const { data: restored } = await admin
    .from('listings')
    .select('status, removed_reason')
    .eq('id', item.id)
    .single();
  expect(restored).toEqual({ status: 'active', removed_reason: null });
  const { data: log } = await admin
    .from('moderation_actions')
    .select('action, report_id')
    .eq('listing_id', item.id)
    .order('created_at');
  expect(log).toEqual([
    { action: 'remove_listing', report_id: reportId },
    { action: 'restore_listing', report_id: null },
  ]);
});
