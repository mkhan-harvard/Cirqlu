/**
 * What the site fills in: the company behind Cirqlu, how to reach it, where the apps are,
 * and the Google publisher ids for app-ads.txt (AdMob) and ads.txt (AdSense). Everything is read from the build's
 * environment (see .env.example), because the site is static: these values are baked into
 * the HTML when it's built.
 *
 * Until they're set, pages show bracketed placeholders such as "[Company legal name]", which
 * is fine for previews. A release build (`pnpm build:release`, SITE_RELEASE=1) refuses to
 * finish while any required value is missing or malformed.
 */
export type SiteConfig = {
  /** The legal name of the company that runs Cirqlu, such as "Cirqlu, Inc.". */
  company: string;
  /** Its mailing address. */
  address: string;
  /** The state whose law governs the terms. */
  governingState: string;
  /** Where students write to. The app's EXPO_PUBLIC_SUPPORT_EMAIL should match. */
  supportEmail: string;
  /** When this version of the policies takes effect, as words: "September 1, 2027". */
  effectiveDate: string;
  /** The site's own address, without a trailing slash: "https://cirqlu.app". */
  siteUrl: string;
  /** The App Store and Google Play pages, once the apps are listed. */
  appStoreUrl: string | null;
  playStoreUrl: string | null;
  /** The AdMob publisher id ("pub-" and 16 digits), for app-ads.txt. */
  admobPublisherId: string | null;
  /** The AdSense publisher id, for ads.txt, once the website shows ads. */
  adsensePublisherId: string | null;
};

type Env = Record<string, string | undefined>;

/** The values the policies' {{placeholders}} take, by placeholder name. */
export type PolicyValues = {
  company: string;
  address: string;
  governing_state: string;
  support_email: string;
  effective_date: string;
};

const DEFAULTS = {
  company: '[Company legal name]',
  address: '[Mailing address]',
  governingState: '[State]',
  supportEmail: 'support@cirqlu.app',
  effectiveDate: '[Effective date]',
  siteUrl: 'https://cirqlu.app',
} as const;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HTTPS_URL = /^https:\/\/[^\s/]+(\/\S*)?$/;
const PUBLISHER_ID = /^pub-\d{16}$/;

function value(env: Env, name: string): string | null {
  const raw = env[name]?.trim();
  return raw ? raw : null;
}

/** Reads the site's settings. Throws in a release build if anything required is missing. */
export function readConfig(env: Env = process.env): SiteConfig {
  const problems = configProblems(env);
  const release = env.SITE_RELEASE === '1';
  // Malformed values are always wrong; missing ones only matter for a release.
  const blocking = release ? problems : problems.filter((p) => !p.endsWith('is not set.'));
  if (blocking.length > 0) {
    throw new Error(
      `The site's settings aren't ready${release ? ' for a release build' : ''}:\n- ` +
        blocking.join('\n- ') +
        '\nSet them in the build environment (see apps/site/.env.example).',
    );
  }
  return {
    company: value(env, 'SITE_COMPANY') ?? DEFAULTS.company,
    address: value(env, 'SITE_ADDRESS') ?? DEFAULTS.address,
    governingState: value(env, 'SITE_GOVERNING_STATE') ?? DEFAULTS.governingState,
    supportEmail: value(env, 'SITE_SUPPORT_EMAIL') ?? DEFAULTS.supportEmail,
    effectiveDate: value(env, 'SITE_EFFECTIVE_DATE') ?? DEFAULTS.effectiveDate,
    siteUrl: (value(env, 'SITE_URL') ?? DEFAULTS.siteUrl).replace(/\/+$/, ''),
    appStoreUrl: value(env, 'SITE_APP_STORE_URL'),
    playStoreUrl: value(env, 'SITE_PLAY_STORE_URL'),
    admobPublisherId: value(env, 'SITE_ADMOB_PUBLISHER_ID'),
    adsensePublisherId: value(env, 'SITE_ADSENSE_PUBLISHER_ID'),
  };
}

/** Everything wrong with the settings, as sentences. Missing ones end in "is not set.". */
export function configProblems(env: Env): string[] {
  const problems: string[] = [];
  const required = [
    'SITE_COMPANY',
    'SITE_ADDRESS',
    'SITE_GOVERNING_STATE',
    'SITE_SUPPORT_EMAIL',
    'SITE_EFFECTIVE_DATE',
    'SITE_URL',
    'SITE_ADMOB_PUBLISHER_ID',
  ];
  for (const name of required) {
    if (!value(env, name)) problems.push(`${name} is not set.`);
  }
  const email = value(env, 'SITE_SUPPORT_EMAIL');
  if (email && !EMAIL.test(email)) problems.push(`SITE_SUPPORT_EMAIL isn't an email address.`);
  for (const name of ['SITE_URL', 'SITE_APP_STORE_URL', 'SITE_PLAY_STORE_URL']) {
    const url = value(env, name);
    if (url && !HTTPS_URL.test(url)) problems.push(`${name} must be an https:// address.`);
  }
  for (const name of ['SITE_ADMOB_PUBLISHER_ID', 'SITE_ADSENSE_PUBLISHER_ID']) {
    const publisher = value(env, name);
    if (publisher && !PUBLISHER_ID.test(publisher)) {
      problems.push(`${name} must look like pub-0000000000000000.`);
    }
  }
  return problems;
}

export function policyValues(config: SiteConfig): PolicyValues {
  return {
    company: config.company,
    address: config.address,
    governing_state: config.governingState,
    support_email: config.supportEmail,
    effective_date: config.effectiveDate,
  };
}

/** The site's settings for this build. */
export const siteConfig: SiteConfig = readConfig();
