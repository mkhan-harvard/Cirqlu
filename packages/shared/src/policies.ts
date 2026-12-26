/**
 * The policy pages on the Cirqlu website. apps/site builds one page per slug from the
 * Markdown in docs/policies, and the app links to them, so both use this list.
 */
export const POLICY_PAGES = [
  { slug: 'terms', label: 'Terms of Service' },
  { slug: 'privacy', label: 'Privacy Policy' },
  { slug: 'buyer-protection', label: 'Buyer Protection' },
  { slug: 'prohibited', label: 'Prohibited items' },
  { slug: 'guidelines', label: 'Community guidelines' },
  { slug: 'delete-account', label: 'Delete your account' },
] as const;

export type PolicySlug = (typeof POLICY_PAGES)[number]['slug'];

/** A policy's address on the website, as its static host serves it: with a trailing slash. */
export function policyUrl(websiteUrl: string, slug: PolicySlug): string {
  return `${websiteUrl.replace(/\/+$/, '')}/${slug}/`;
}
