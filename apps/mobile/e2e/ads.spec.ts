import { expect } from '@playwright/test';

import { byTestId, openTab, postItem, runId, student, test } from './helpers';

declare global {
  interface Window {
    /** Set by a test: the stand-in for AdSense says the GDPR applies (fake-adsense.js). */
    __fakeGdprApplies?: boolean;
    /** How many times the stand-in was asked to show Google's consent message again. */
    __adChoicesShown?: number;
  }
}

test('the web app shows labeled test ads, and Ad privacy where the GDPR applies', async ({
  browser,
}, testInfo) => {
  const tag = runId();
  const seller = await student(browser, `ada.${tag}@college.harvard.edu`, 'Ada Seller');
  const listingId = await postItem(seller, `Desk lamp ${tag}`, '15', testInfo);

  const buyer = await student(browser, `abe.${tag}@college.harvard.edu`, 'Abe Buyer');
  await buyer.goto(`/listing/${listingId}`);
  const ad = byTestId(buyer, 'listing-ad');
  await expect(ad.getByText('Advertisements', { exact: true })).toBeVisible();
  await expect(ad.getByText('Test ad')).toBeVisible();
  const unit = ad.locator('ins.adsbygoogle');
  await expect(unit).toHaveAttribute('data-ad-client', 'ca-pub-0000000000000000');
  await expect(unit).toHaveAttribute('data-ad-slot', '2222222222');
  // Builds other than production ask for test ads, which AdSense doesn't count or pay for.
  await expect(unit).toHaveAttribute('data-adtest', 'on');
  await ad.scrollIntoViewIfNeeded();
  await testInfo.attach('listing-ad', { body: await buyer.screenshot(), contentType: 'image/png' });

  // Outside the GDPR's reach, Google's own messages carry the choices: Me has no Ad privacy.
  await buyer.getByRole('link', { name: 'Go back' }).click();
  await openTab(buyer, 'Me');
  await expect(byTestId(buyer, 'support-row')).toBeVisible();
  await expect(byTestId(buyer, 'ad-privacy-row')).toHaveCount(0);

  // Where it applies, Ad privacy shows Google's consent message again.
  await buyer.addInitScript(() => {
    window.__fakeGdprApplies = true;
  });
  await buyer.reload();
  await byTestId(buyer, 'ad-privacy-row').click();
  await expect.poll(() => buyer.evaluate(() => window.__adChoicesShown)).toBe(1);
});
