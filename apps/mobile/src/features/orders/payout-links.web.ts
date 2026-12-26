/** How Stripe's payout form ended: finished, its link expired, or the seller closed it. */
export type PayoutSetupEnd = 'done' | 'retry' | 'closed';

/**
 * Goes to Stripe's payout setup form in this tab, as Stripe recommends for websites. The
 * form sends the seller back to /earnings?onboarding=done (or =retry), and the earnings
 * page checks how it went. Never settles: the page is leaving.
 */
export function openPayoutSetup(url: string): Promise<PayoutSetupEnd> {
  window.location.assign(url);
  return new Promise(() => {});
}

/**
 * Opens the seller's Stripe Express dashboard in a new tab. The tab opens before the link
 * is ready, while the click still counts, so browsers don't block it as a popup.
 */
export async function openPayoutDashboard(link: () => Promise<{ url: string }>): Promise<void> {
  const tab = window.open('', '_blank');
  try {
    const { url } = await link();
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else {
      window.location.assign(url);
    }
  } catch (error) {
    tab?.close();
    throw error;
  }
}
