import { adminClient } from '@cirqlu/integration-tests/env';

import { disputedOrder, expect, newStudent, runId, staffState, test } from './helpers';

test.use({ storageState: staffState('admin') });

test('the dashboard shows sales, fees, the queues and orders per day', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('gross-sales')).toContainText('$');
  await expect(page.getByTestId('take-rate')).toContainText('%');
  await expect(page.getByTestId('attention')).toContainText('Open reports');

  // The period changes every number at once; the chart then has one column a day.
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  const chart = page.getByTestId('orders-chart');
  await expect(
    chart.getByRole('list', { name: 'Orders per day' }).getByRole('listitem'),
  ).toHaveCount(7);

  // Each day explains itself on hover and on keyboard focus.
  const today = chart.getByRole('listitem').last().getByRole('button');
  await today.hover();
  await expect(chart.getByRole('tooltip')).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(chart.getByRole('tooltip')).toHaveCount(0);
  await today.focus();
  await expect(chart.getByRole('tooltip')).toBeVisible();

  // The same numbers as a table.
  await chart.getByRole('button', { name: 'Show table' }).click();
  await expect(chart.locator('tbody tr')).toHaveCount(7);
  await chart.getByRole('button', { name: 'Show chart' }).click();

  await page.getByRole('button', { name: 'Last 30 days' }).click();
  await expect(
    chart.getByRole('list', { name: 'Orders per day' }).getByRole('listitem'),
  ).toHaveCount(30);
  await page.screenshot({
    path: 'test-results/screens/dashboard.png',
    fullPage: true,
    animations: 'disabled',
  });

  // The campus filter narrows it to one school.
  await page.getByTestId('campus-filter').selectOption({ label: 'Harvard University' });
  await expect(page.getByText('(America/New_York)')).toBeVisible();
});

test('the health card shows the open alerts from the last check', async ({ page }) => {
  const run = runId();
  const [seller, buyer] = await Promise.all([
    newStudent(`Alert Seller ${run}`),
    newStudent(`Alert Buyer ${run}`),
  ]);
  await disputedOrder(seller, buyer, { title: `Alert lamp ${run}`, priceCents: 2500 });
  // pg_cron runs the checks every 5 minutes; run them now instead of waiting.
  const { error } = await adminClient().rpc('run_health_checks');
  if (error) throw error;

  // Other alerts may be open too (earlier runs leave disputes, and Vault has no webhook
  // here), so look only for this one.
  await page.goto('/');
  const health = page.getByTestId('health');
  await expect(health).toContainText('Checked less than a minute ago');
  const disputes = health
    .getByTestId('health-alert')
    .filter({ hasText: 'Buyer Protection disputes to decide' });
  await expect(disputes).toContainText('Warning');
  await expect(disputes).toContainText('in the console under Orders');
  await expect(disputes).toContainText('Open since');
  await health.screenshot({ path: 'test-results/screens/health.png', animations: 'disabled' });
});
