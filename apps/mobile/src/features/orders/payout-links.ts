import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

/** How Stripe's payout form ended: finished, its link expired, or the seller closed it. */
export type PayoutSetupEnd = 'done' | 'retry' | 'closed';

/**
 * Opens Stripe's payout setup form in the in-app browser. It ends at
 * <app>://earnings?onboarding=done (or =retry when the link expired), which closes it.
 */
export async function openPayoutSetup(url: string): Promise<PayoutSetupEnd> {
  const result = await WebBrowser.openAuthSessionAsync(url, Linking.createURL('earnings'));
  if (result.type !== 'success') return 'closed';
  return result.url.includes('onboarding=retry') ? 'retry' : 'done';
}

/** Opens the seller's Stripe Express dashboard, from a link made for this one visit. */
export async function openPayoutDashboard(link: () => Promise<{ url: string }>): Promise<void> {
  const { url } = await link();
  await WebBrowser.openBrowserAsync(url);
}
