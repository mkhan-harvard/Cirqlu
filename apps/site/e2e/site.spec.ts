import { expect, test } from '@playwright/test';

const POLICIES = [
  { path: '/terms/', title: 'Terms of Service' },
  { path: '/privacy/', title: 'Privacy Policy' },
  { path: '/buyer-protection/', title: 'Buyer Protection Policy' },
  { path: '/prohibited/', title: 'Prohibited Items and Services' },
  { path: '/guidelines/', title: 'Community Guidelines' },
  { path: '/delete-account/', title: 'Deleting your Cirqlu account' },
];

test('the home page explains Cirqlu, its fees and where to get it', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Cirqlu: the marketplace for your campus');
  await expect(
    page.getByRole('heading', { level: 1, name: 'The marketplace for your campus.' }),
  ).toBeVisible();
  await expect(page.getByText('5% + $0.99 per order')).toBeVisible();
  // Only the store that has a listing gets a button.
  await expect(page.getByRole('link', { name: 'Get it on Google Play' })).toHaveAttribute(
    'href',
    'https://play.google.com/store/apps/details?id=com.cirqlu.app',
  );
  await expect(page.getByRole('link', { name: 'Download on the App Store' })).toHaveCount(0);
  await expect(page.getByText('not affiliated with, endorsed by or sponsored by')).toBeVisible();
});

for (const policy of POLICIES) {
  test(`${policy.title} is published with the release settings filled in`, async ({ page }) => {
    const response = await page.goto(policy.path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: policy.title })).toBeVisible();
    await expect(page).toHaveTitle(`${policy.title} | Cirqlu`);
    const text = await page.locator('main').innerText();
    expect(text).toContain('Last updated: September 1, 2027');
    expect(text).not.toMatch(/\{\{|\[Company legal name\]|\[Effective date\]/);
    // Release settings, so no draft warning.
    await expect(page.getByText('Draft: this page is a preview')).toHaveCount(0);
  });
}

test('the footer links to every policy, and policies link to each other', async ({ page }) => {
  await page.goto('/');
  const footer = page.getByRole('navigation', { name: 'Policies' });
  await footer.getByRole('link', { name: 'Terms of Service' }).click();
  await expect(page).toHaveURL(/\/terms\/$/);
  await expect(page.getByText('Example Marketplace, Inc., 1 Example St')).toBeVisible();

  // Section 1 links to the Buyer Protection Policy.
  await page.locator('main').getByRole('link', { name: 'Buyer Protection Policy' }).first().click();
  await expect(page).toHaveURL(/\/buyer-protection\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Buyer Protection Policy');
});

test('long policies list their sections, and the list jumps to them', async ({ page }) => {
  await page.goto('/terms/');
  const toc = page.getByRole('navigation', { name: 'On this page' });
  await toc.getByRole('link', { name: '6. Selling' }).click();
  await expect(page).toHaveURL(/#6-selling$/);
  await expect(page.getByRole('heading', { level: 2, name: '6. Selling' })).toBeInViewport();
});

test('support answers common questions and gives the support address', async ({ page }) => {
  await page.goto('/support/');
  await expect(page.getByRole('link', { name: 'help@example.com' }).first()).toHaveAttribute(
    'href',
    'mailto:help@example.com',
  );
  await page.getByText("I didn't get my sign-in code.").click();
  await expect(page.getByText('work for 10 minutes')).toBeVisible();
});

test('app-ads.txt names the AdMob publisher', async ({ request }) => {
  const response = await request.get('/app-ads.txt');
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe(
    'google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n',
  );
});

test('ads.txt names the AdSense publisher', async ({ request }) => {
  const response = await request.get('/ads.txt');
  expect(response.status()).toBe(200);
  expect(await response.text()).toBe(
    'google.com, pub-6543210987654321, DIRECT, f08c47fec0942fa0\n',
  );
});

test('robots.txt and the sitemap use the site address', async ({ request }) => {
  expect(await (await request.get('/robots.txt')).text()).toContain(
    'Sitemap: https://example.com/sitemap.xml',
  );
  const sitemap = await (await request.get('/sitemap.xml')).text();
  expect(sitemap).toContain('<loc>https://example.com/delete-account/</loc>');
});

test('unknown pages are a 404', async ({ page }) => {
  const response = await page.goto('/not-a-page/');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
});
