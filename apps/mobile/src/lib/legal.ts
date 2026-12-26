import * as WebBrowser from 'expo-web-browser';

import { POLICY_PAGES, policyUrl, type PolicySlug } from '@cirqlu/shared';

import { env } from './env';

/** The policies Me > Policies and legal lists. Deleting an account has its own screen. */
export const LEGAL_PAGES = POLICY_PAGES.filter((page) => page.slug !== 'delete-account');

/** Opens one of Cirqlu's policies, from the website, in the in-app browser. */
export async function openPolicy(slug: PolicySlug): Promise<void> {
  await WebBrowser.openBrowserAsync(policyUrl(env.websiteUrl, slug));
}
