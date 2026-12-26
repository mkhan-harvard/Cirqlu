import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import {
  test as base,
  expect,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
  type TestInfo,
} from '@playwright/test';

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
const FUNCTIONS_ORIGIN = process.env.FUNCTIONS_ORIGIN ?? 'http://127.0.0.1:54329';

/**
 * The visible element with this test ID. On the web, tabs and screens further back in the
 * stack stay mounted (hidden), so the same test ID can exist more than once.
 */
export function byTestId(page: Page, testId: string) {
  return page.getByTestId(testId).filter({ visible: true });
}

/** A unique tag for this run, so tests can find what they created. */
export function runId(): string {
  return Math.random().toString(36).slice(2, 8);
}

/** The newest email sent to `to`, if any (from the local mail catcher). */
export async function latestEmailId(to: string): Promise<string | null> {
  const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
  const { messages } = (await search.json()) as { messages?: { ID: string }[] };
  return messages?.[0]?.ID ?? null;
}

/**
 * Waits for the sign-in code Supabase emailed to `to`. With `after`, only an email newer
 * than that one counts, so an earlier code isn't used again.
 */
export async function waitForCode(to: string, after: string | null = null): Promise<string> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const search = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
    );
    const { messages } = (await search.json()) as { messages?: { ID: string }[] };
    const latest = messages?.[0];
    if (latest && latest.ID !== after) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${latest.ID}`)).json()) as {
        Text: string;
        HTML: string;
      };
      const code = /\b(\d{6})\b/.exec(message.Text + message.HTML)?.[1];
      if (code) return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No sign-in code arrived for ${to}`);
}

/** Errors React logs in development that point to a real bug, such as invalid HTML nesting. */
const REACT_ERRORS =
  /cannot be a descendant of|cannot contain a nested|unique "key" prop|two children with the same key|Maximum update depth|while rendering a different component/;

let browserErrors: string[] | null = null;

/** Records uncaught exceptions and React errors on this page, so the test fails on them. */
export function watchForErrors(page: Page) {
  page.on('pageerror', (error) => browserErrors?.push(`Uncaught: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error' && REACT_ERRORS.test(message.text())) {
      browserErrors?.push(message.text());
    }
  });
}

/**
 * Serves the stand-in for Google's AdSense script (fake-adsense.js) to every page in this
 * browser context, so no test reaches Google and ads fill with a plain test box.
 */
export async function fakeAdSense(context: BrowserContext) {
  await context.route('https://pagead2.googlesyndication.com/**', (route) =>
    route.fulfill({
      path: join(__dirname, 'fake-adsense.js'),
      contentType: 'text/javascript',
      // The app loads AdSense's script with crossorigin="anonymous", as Google's tag does.
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
}

/** A page in a new browser context (signed out, its own storage), with the stand-ins. */
export async function freshPage(browser: Browser, options?: BrowserContextOptions) {
  const context = await browser.newContext(options);
  await fakeAdSense(context);
  return context.newPage();
}

/**
 * Playwright's `test`, failing any test whose watched pages logged one of those errors.
 * Its `page` gets the stand-ins too; make other pages with `freshPage`.
 */
export const test = base.extend<{ browserErrors: void }>({
  // (Playwright's `use`, renamed: lint takes `use` for React's hook.)
  context: async ({ context }, provide) => {
    await fakeAdSense(context);
    await provide(context);
  },
  browserErrors: [
    // eslint-disable-next-line no-empty-pattern -- Playwright fixtures must destructure.
    async ({}, use) => {
      browserErrors = [];
      await use();
      const logged = browserErrors;
      browserErrors = null;
      expect(logged, 'Errors in the browser console').toEqual([]);
    },
    { auto: true },
  ],
});

/** Signs up a new student with a campus email and finishes onboarding. */
export async function signUp(page: Page, email: string, name: string) {
  watchForErrors(page);
  await page.goto('/');
  await page
    .getByRole('button', { name: 'Continue with school email' })
    .click({ timeout: 120_000 });
  await page.getByTestId('email-input').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  await page.getByTestId('code-input').fill(await waitForCode(email));

  await expect(page.getByText('Set up your profile')).toBeVisible();
  await page.getByTestId('name-input').fill(name);
  await page.getByTestId('username-input').fill(`e2e_${runId()}`);
  await page.getByRole('button', { name: 'Start exploring' }).click();
  await expect(page.getByText(`Hi ${name.split(' ')[0]}`)).toBeVisible();
}

/** A laptop-sized browser window, which gets the desktop layout. */
export const DESKTOP = { width: 1280, height: 800 };

/**
 * A signed-up student in their own browser, on the campus's time zone. The window is a
 * phone's (playwright.config.ts) unless `viewport` says otherwise.
 */
export async function student(
  browser: Browser,
  email: string,
  name: string,
  viewport?: { width: number; height: number },
) {
  const page = await freshPage(browser, {
    timezoneId: 'America/New_York',
    ...(viewport ? { viewport } : {}),
  });
  // Accept the "Accept this offer?" style confirmations.
  page.on('dialog', (dialog) => void dialog.accept());
  await signUp(page, email, name);
  return page;
}

/** Opens a tab: from the tab bar on a phone, or the side menu in the desktop layout. */
export async function openTab(page: Page, name: 'Home' | 'Search' | 'Sell' | 'Inbox' | 'Me') {
  if (await page.getByTestId('side-nav').isVisible()) {
    await page.getByTestId(`nav-${name === 'Home' ? 'home' : name.toLowerCase()}`).click();
  } else {
    await page.getByRole('tab', { name, exact: true }).click();
  }
}

/** A small solid-color PNG, so tests don't need image files in the repo. */
export function makePng(width: number, height: number, [r, g, b]: [number, number, number]) {
  const row = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x++) row.set([r, g, b], 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));

  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (data: Buffer) => {
    let c = 0xffffffff;
    for (const byte of data) c = crcTable[(c ^ byte) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * Orders run through the payment functions' dev server (supabase/functions/dev-server.ts),
 * which uses a Stripe that lives in memory. These routes act out the rest of Stripe's side:
 * payouts, disputes, the scheduled job, and what Stripe did for an order.
 */
export function fakeStripe(path: string): Promise<Response> {
  return fetch(`${FUNCTIONS_ORIGIN}/__fake-stripe/${path}`, { method: 'POST' });
}

/** Test cards for the dev server's stand-in for Stripe.js (as on Stripe's test page). */
export const CARDS = {
  visa: '4242 4242 4242 4242',
  declined: '4000 0000 0000 0002',
} as const;

/** Pays at checkout: types a card into the card form and presses Pay. */
export async function payWithCard(page: Page, card: string = CARDS.visa) {
  const field = page.getByLabel('Card number').filter({ visible: true });
  await field.fill(card);
  await byTestId(page, 'pay-button').click();
}

/** The seller posts an item with a photo and returns its id. */
export async function postItem(seller: Page, title: string, price: string, testInfo: TestInfo) {
  await openTab(seller, 'Sell');
  await byTestId(seller, 'title-input').fill(title);
  await byTestId(seller, 'form-category-furniture').click();
  await byTestId(seller, 'price-input').fill(price);
  await byTestId(seller, 'condition-good').click();
  const photo = testInfo.outputPath(`${title}.png`);
  await writeFile(photo, makePng(800, 800, [230, 190, 90]));
  const chooser = seller.waitForEvent('filechooser');
  await byTestId(seller, 'add-photos').click();
  await (await chooser).setFiles(photo);
  await expect(byTestId(seller, 'photo-0')).toBeVisible();
  await byTestId(seller, 'post-listing').click();
  await expect(byTestId(seller, 'listing-title')).toHaveText(title, { timeout: 60_000 });
  return new URL(seller.url()).pathname.split('/').pop()!;
}
