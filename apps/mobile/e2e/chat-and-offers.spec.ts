import { writeFile } from 'node:fs/promises';

import { expect, type Browser, type Page } from '@playwright/test';

import { byTestId, makePng, openTab, runId, signUp, test } from './helpers';

/** A signed-up student in their own browser, on the campus's time zone. */
async function student(browser: Browser, email: string, name: string) {
  const context = await browser.newContext({ timezoneId: 'America/New_York' });
  const page = await context.newPage();
  // Accept the "Accept this offer?" style confirmations.
  page.on('dialog', (dialog) => void dialog.accept());
  await signUp(page, email, name);
  return page;
}

test('two classmates haggle over an item in real time, and nobody else can open the chat', async ({
  browser,
}, testInfo) => {
  const tag = runId();
  const title = `Mini fridge ${tag}`;
  const shot = (page: Page, name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`) });

  // Sam posts a fridge that's open to offers.
  const seller = await student(browser, `sam.${tag}@college.harvard.edu`, 'Sam Seller');
  await openTab(seller, 'Sell');
  await byTestId(seller, 'title-input').fill(title);
  await byTestId(seller, 'form-category-dorm-kitchen').click();
  await byTestId(seller, 'price-input').fill('40');
  await byTestId(seller, 'condition-good').click();
  await seller.getByRole('switch', { name: 'Open to offers' }).click();
  const photo = testInfo.outputPath('fridge.png');
  await writeFile(photo, makePng(800, 800, [90, 160, 220]));
  const chooser = seller.waitForEvent('filechooser');
  await byTestId(seller, 'add-photos').click();
  await (await chooser).setFiles(photo);
  await expect(byTestId(seller, 'photo-0')).toBeVisible();
  await byTestId(seller, 'post-listing').click();
  await expect(byTestId(seller, 'listing-title')).toHaveText(title, { timeout: 60_000 });
  const listingId = new URL(seller.url()).pathname.split('/').pop()!;

  // Bea asks about it from the listing page.
  const buyer = await student(browser, `bea.${tag}@college.harvard.edu`, 'Bea Buyer');
  await buyer.goto(`/listing/${listingId}`);
  await byTestId(buyer, 'message-button').click();
  await expect(buyer.getByText('Say hi to Sam')).toBeVisible();
  const chatPath = new URL(buyer.url()).pathname;
  await byTestId(buyer, 'composer-input').fill('Hi! Is the fridge still available?');
  await byTestId(buyer, 'composer-send').click();
  await expect(byTestId(buyer, 'message-mine')).toContainText('Is the fridge still available?');

  // Sam finds an unread chat in the inbox.
  await seller.goto('/inbox');
  const row = byTestId(seller, 'inbox-list').getByRole('button', {
    name: new RegExp(`Bea Buyer, about ${title}.*1 unread`),
  });
  await expect(row).toBeVisible();
  await shot(seller, '01-inbox');
  await row.click();
  await expect(byTestId(seller, 'message-theirs')).toContainText('Is the fridge still available?');

  // Bea sees that Sam read it, and Sam's reply arrives without a reload.
  await expect(byTestId(buyer, 'seen-label')).toBeVisible();
  await byTestId(seller, 'composer-input').fill("Yes! It's still here.");
  await byTestId(seller, 'composer-send').click();
  await expect(byTestId(buyer, 'message-theirs')).toContainText("Yes! It's still here.");

  // Bea sends a photo. It's stored privately and reaches Sam through a signed link.
  const snapshot = testInfo.outputPath('dent.png');
  await writeFile(snapshot, makePng(1200, 900, [200, 120, 80]));
  const picker = buyer.waitForEvent('filechooser');
  await byTestId(buyer, 'composer-photo').click();
  await (await picker).setFiles(snapshot);
  const received = seller.locator('img[src*="/object/sign/chat-media/"]').first();
  await expect(received).toBeVisible();
  await expect
    .poll(() => received.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1200);
  // Bea's copy switches from the file on her device to the saved one.
  await expect(buyer.locator('img[src*="/object/sign/chat-media/"]').first()).toBeVisible();

  // Bringing up Venmo warns while typing and puts a banner on the chat for both.
  await byTestId(buyer, 'composer-input').fill('Can I just Venmo you?');
  await expect(byTestId(buyer, 'composer-warning')).toBeVisible();
  await byTestId(buyer, 'composer-send').click();
  await expect(byTestId(buyer, 'safety-banner')).toBeVisible();
  await expect(byTestId(seller, 'safety-banner')).toBeVisible();
  // Sam has read it and closes it.
  await byTestId(seller, 'safety-banner').getByRole('button', { name: 'Dismiss' }).click();
  await expect(byTestId(seller, 'safety-banner')).toBeHidden();

  // Bea offers $30.
  await byTestId(buyer, 'make-offer').click();
  await expect(byTestId(buyer, 'offer-amount')).toHaveValue('40');
  await byTestId(buyer, 'offer-amount').fill('30');
  await byTestId(buyer, 'offer-submit').click();
  await expect(byTestId(buyer, 'offer-pending')).toContainText('$30');
  await expect(byTestId(buyer, 'make-offer')).toBeHidden();

  // Sam gets it live and counters with $35.
  const offer = byTestId(seller, 'offer-pending');
  await expect(offer).toContainText('$30');
  await expect(offer).toContainText('Listed at $40');
  await shot(seller, '02-offer-received');
  await offer.getByTestId('offer-counter').click();
  await expect(byTestId(seller, 'offer-amount')).toHaveValue('30');
  await byTestId(seller, 'offer-amount').fill('35');
  await byTestId(seller, 'offer-submit').click();

  // Bea sees the counteroffer replace her offer, and accepts it.
  await expect(byTestId(buyer, 'offer-countered')).toContainText('$30');
  const counter = byTestId(buyer, 'offer-pending');
  await expect(counter).toContainText('Counteroffer');
  await expect(counter).toContainText('$35');
  await shot(buyer, '03-counteroffer');
  await counter.getByTestId('offer-accept').click();
  await expect(byTestId(buyer, 'offer-accepted')).toContainText('$35');
  await expect(
    byTestId(seller, 'system-message').filter({ hasText: 'Offer accepted: $35' }),
  ).toBeVisible();
  await expect(byTestId(seller, 'offer-accepted')).toContainText('$35');
  await shot(seller, '04-accepted');

  // Sam's notification center has the offer and the acceptance.
  await seller.goto('/notifications');
  await expect(seller.getByText(`Bea Buyer offered $30 for ${title}`)).toBeVisible();
  await expect(seller.getByText(`Bea Buyer accepted your $35 offer for ${title}`)).toBeVisible();
  await shot(seller, '05-notifications');

  // A classmate who isn't in the conversation can't open it.
  const classmate = await student(browser, `cal.${tag}@college.harvard.edu`, 'Cal Classmate');
  await classmate.goto(chatPath);
  await expect(classmate.getByText("We couldn't find that.")).toBeVisible();
});

test('a student requests times for a haircut, the barber confirms one, then blocks and reports them', async ({
  browser,
}, testInfo) => {
  const tag = runId();
  const title = `Fade and lineup ${tag}`;
  const shot = (page: Page, name: string) =>
    page.screenshot({ path: testInfo.outputPath(`${name}.png`) });

  // Bo offers haircuts at a firm $25 a session.
  const barber = await student(browser, `bo.${tag}@college.harvard.edu`, 'Bo Barber');
  await openTab(barber, 'Sell');
  await barber.getByRole('tab', { name: 'A service' }).click();
  await byTestId(barber, 'title-input').fill(title);
  await byTestId(barber, 'form-category-hair-beauty').click();
  await byTestId(barber, 'price-input').fill('25');
  await byTestId(barber, 'duration-input').fill('45');
  await byTestId(barber, 'post-listing').click();
  await expect(byTestId(barber, 'listing-title')).toHaveText(title, { timeout: 60_000 });
  const listingId = new URL(barber.url()).pathname.split('/').pop()!;

  // Cleo asks for tomorrow at 10:00 AM or 2:00 PM. The price is firm.
  const client = await student(browser, `cleo.${tag}@college.harvard.edu`, 'Cleo Client');
  await client.goto(`/listing/${listingId}`);
  await byTestId(client, 'offer-button').click();
  await expect(byTestId(client, 'offer-sheet')).toBeVisible();
  await expect(byTestId(client, 'offer-amount')).toHaveValue('25');
  await expect(byTestId(client, 'offer-amount')).not.toBeEditable();
  await client.getByRole('button', { name: 'Tomorrow', exact: true }).click();
  await byTestId(client, 'slot-1000AM').click();
  await byTestId(client, 'slot-200PM').click();
  await expect(byTestId(client, 'picked-times')).toContainText('10:00 AM');
  await expect(byTestId(client, 'picked-times')).toContainText('2:00 PM');
  await shot(client, '06-request-times');
  await byTestId(client, 'offer-submit').click();
  const request = byTestId(client, 'offer-pending');
  await expect(request).toContainText('Booking request');
  await expect(request).toContainText('$25');

  // Bo picks 2:00 PM and confirms.
  await barber.goto('/inbox');
  await byTestId(barber, 'inbox-list')
    .getByRole('button', { name: new RegExp(`Cleo Client, about ${title}`) })
    .click();
  const booking = byTestId(barber, 'offer-pending');
  await expect(booking).toContainText('Pick a time that works');
  await expect(booking.getByTestId('offer-accept')).toBeDisabled();
  await booking.getByTestId('offer-time-1').click();
  await shot(barber, '07-booking-request');
  await booking.getByTestId('offer-accept').click();
  const confirmed = /Booking confirmed for .+ at 2:00 PM/;
  await expect(byTestId(barber, 'system-message').filter({ hasText: confirmed })).toBeVisible();

  // Cleo sees the booking confirmed live, and in her notifications.
  await expect(byTestId(client, 'offer-accepted')).toContainText('2:00 PM');
  await expect(byTestId(client, 'system-message').filter({ hasText: confirmed })).toBeVisible();
  await shot(client, '08-booking-confirmed');
  const chatPath = new URL(client.url()).pathname;
  await client.goto('/notifications');
  await expect(client.getByText('Booking confirmed', { exact: true })).toBeVisible();

  // Bo reports Cleo from the chat menu.
  await byTestId(barber, 'chat-menu').click();
  await barber.getByRole('menuitem', { name: 'Report Cleo' }).click();
  await byTestId(barber, 'report-reason-harassment').click();
  await byTestId(barber, 'report-details').fill('Testing the report flow.');
  await byTestId(barber, 'report-submit').click();
  await expect(barber.getByText('Thanks for telling us')).toBeVisible();
  await byTestId(barber, 'report-done').click();

  // Then blocks her: neither of them can write in the chat any more.
  await byTestId(barber, 'chat-menu').click();
  await barber.getByRole('menuitem', { name: 'Block Cleo' }).click();
  await expect(barber.getByText('You blocked Cleo.', { exact: false })).toBeVisible();
  await expect(byTestId(barber, 'composer-input')).toBeHidden();
  await expect(barber.getByRole('menu')).toBeHidden();
  await shot(barber, '09-blocked');

  await client.goto(chatPath);
  await expect(client.getByText("You can't reply to this conversation.")).toBeVisible();
  await expect(byTestId(client, 'composer-input')).toBeHidden();

  // Bo can undo it from his blocked list.
  await barber.goto('/account/blocked');
  const blocked = byTestId(barber, 'blocked-list');
  await expect(blocked.getByText('Cleo Client')).toBeVisible();
  await blocked.getByRole('button', { name: 'Unblock', exact: true }).click();
  await expect(barber.getByText('No one blocked')).toBeVisible();
});
