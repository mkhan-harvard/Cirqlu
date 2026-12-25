import { mailpitUrl } from './env';

type MailpitSearch = { messages: { ID: string; Created: string }[] };
type MailpitMessage = { Text: string; HTML: string };

/** Waits for the newest email to `to` in the local mail catcher and returns the 6-digit code. */
export async function waitForOtp(to: string, timeoutMs = 15_000): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const search = (await (
      await fetch(`${mailpitUrl()}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)
    ).json()) as MailpitSearch;
    const newest = search.messages?.[0];
    if (newest) {
      const message = (await (
        await fetch(`${mailpitUrl()}/api/v1/message/${newest.ID}`)
      ).json()) as MailpitMessage;
      const code = /\b(\d{6})\b/.exec(`${message.Text}\n${message.HTML}`)?.[1];
      if (code) return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`No sign-in code arrived for ${to}`);
}
