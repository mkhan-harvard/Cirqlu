import { deflateSync } from 'node:zlib';

import { expect, type Page } from '@playwright/test';

const MAILPIT = process.env.MAILPIT_URL ?? 'http://127.0.0.1:54324';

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

/** Waits for the sign-in code Supabase emailed to `to` (via the local mail catcher). */
async function waitForCode(to: string): Promise<string> {
  for (let attempt = 0; attempt < 60; attempt++) {
    const search = await fetch(
      `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
    );
    const { messages } = (await search.json()) as { messages?: { ID: string }[] };
    const latest = messages?.[0];
    if (latest) {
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

/** Signs up a new student with a campus email and finishes onboarding. */
export async function signUp(page: Page, email: string, name: string) {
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

export async function openTab(page: Page, name: 'Home' | 'Search' | 'Sell' | 'Inbox' | 'Me') {
  await page.getByRole('tab', { name, exact: true }).click();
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
