import { mailpitUrl } from './env';

type MailpitSearch = { messages: { ID: string; Created: string }[] | null };
type MailpitMessage = { Text: string; HTML: string };

/** The id of the newest email to `to` in the local mail catcher, if there is one. */
export async function newestEmailId(to: string): Promise<string | null> {
  const search = (await (
    await fetch(`${mailpitUrl()}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)
  ).json()) as MailpitSearch;
  return search.messages?.[0]?.ID ?? null;
}

/**
 * Waits for the newest email to `to` in the local mail catcher and returns the 6-digit code.
 * Pass the id of an email that was already there to wait for a newer one.
 */
export async function waitForOtp(
  to: string,
  timeoutMs = 15_000,
  olderThan: string | null = null,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const newest = await newestEmailId(to);
    if (newest && newest !== olderThan) {
      const message = (await (
        await fetch(`${mailpitUrl()}/api/v1/message/${newest}`)
      ).json()) as MailpitMessage;
      const code = /\b(\d{6})\b/.exec(`${message.Text}\n${message.HTML}`)?.[1];
      if (code) return code;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`No sign-in code arrived for ${to}`);
}
