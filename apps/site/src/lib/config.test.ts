import { describe, expect, it } from 'vitest';

import { configProblems, policyValues, readConfig } from './config';

const complete = {
  SITE_COMPANY: 'Cirqlu, Inc.',
  SITE_ADDRESS: '1 Main St, Cambridge, MA 02138',
  SITE_GOVERNING_STATE: 'Massachusetts',
  SITE_SUPPORT_EMAIL: 'support@example.com',
  SITE_EFFECTIVE_DATE: 'September 1, 2027',
  SITE_URL: 'https://example.com/',
  SITE_ADMOB_PUBLISHER_ID: 'pub-1234567890123456',
};

describe('readConfig', () => {
  it('uses placeholders for a preview build', () => {
    const config = readConfig({});
    expect(config.company).toBe('[Company legal name]');
    expect(config.effectiveDate).toBe('[Effective date]');
    expect(config.supportEmail).toBe('support@cirqlu.app');
    expect(config.admobPublisherId).toBeNull();
    expect(config.adsensePublisherId).toBeNull();
    expect(config.appStoreUrl).toBeNull();
  });

  it('reads the settings and trims the site address', () => {
    const config = readConfig({ ...complete, SITE_RELEASE: '1' });
    expect(config.siteUrl).toBe('https://example.com');
    expect(policyValues(config)).toEqual({
      company: 'Cirqlu, Inc.',
      address: '1 Main St, Cambridge, MA 02138',
      governing_state: 'Massachusetts',
      support_email: 'support@example.com',
      effective_date: 'September 1, 2027',
    });
  });

  it('refuses a release build with anything missing', () => {
    const withoutCompany = { ...complete, SITE_COMPANY: '  ', SITE_RELEASE: '1' };
    expect(() => readConfig(withoutCompany)).toThrow('SITE_COMPANY is not set.');
  });

  it('refuses malformed values in any build', () => {
    expect(() => readConfig({ SITE_SUPPORT_EMAIL: 'support' })).toThrow('email address');
    expect(() => readConfig({ SITE_URL: 'http://example.com' })).toThrow('https://');
    expect(() => readConfig({ SITE_ADMOB_PUBLISHER_ID: 'ca-app-pub-123' })).toThrow('pub-0000');
    expect(() => readConfig({ SITE_ADSENSE_PUBLISHER_ID: 'ca-pub-1234567890123456' })).toThrow(
      'SITE_ADSENSE_PUBLISHER_ID must look like pub-0000',
    );
  });
});

describe('configProblems', () => {
  it('finds nothing wrong with complete settings', () => {
    expect(configProblems(complete)).toEqual([]);
  });

  it('lists every missing setting', () => {
    expect(configProblems({})).toHaveLength(7);
  });
});
