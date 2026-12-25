import { describe, expect, it } from 'vitest';

import {
  emailDomain,
  emailSchema,
  onboardingSchema,
  otpSchema,
  suggestUsername,
  usernameSchema,
} from './validation';

describe('emailSchema', () => {
  it('trims and lowercases', () => {
    expect(emailSchema.parse('  Jo.Smith@College.Harvard.EDU ')).toBe(
      'jo.smith@college.harvard.edu',
    );
  });

  it('rejects non-emails', () => {
    expect(emailSchema.safeParse('jo').success).toBe(false);
    expect(emailSchema.safeParse('jo@').success).toBe(false);
  });
});

describe('otpSchema', () => {
  it('accepts exactly six digits', () => {
    expect(otpSchema.parse(' 012345 ')).toBe('012345');
    expect(otpSchema.safeParse('12345').success).toBe(false);
    expect(otpSchema.safeParse('12345a').success).toBe(false);
  });
});

describe('usernameSchema', () => {
  it('lowercases valid usernames', () => {
    expect(usernameSchema.parse('Avery_A')).toBe('avery_a');
  });

  it.each(['ab', 'has space', 'way_too_long_username_here', 'emoji😀'])('rejects %j', (name) => {
    expect(usernameSchema.safeParse(name).success).toBe(false);
  });
});

describe('onboardingSchema', () => {
  it('makes the grad year optional', () => {
    expect(onboardingSchema.parse({ displayName: ' Avery ', username: 'avery' })).toEqual({
      displayName: 'Avery',
      username: 'avery',
    });
  });
});

describe('emailDomain', () => {
  it('matches public.email_domain()', () => {
    expect(emailDomain('Jo@Test-A.EDU')).toBe('test-a.edu');
    expect(emailDomain('not-an-email')).toBeNull();
    expect(emailDomain('a@b@c.edu')).toBeNull();
  });
});

describe('suggestUsername', () => {
  it('keeps the allowed characters of the local part', () => {
    expect(suggestUsername('Jo.Smith-2@college.harvard.edu')).toBe('jo.smith2');
  });

  it('caps the length at 20', () => {
    expect(suggestUsername('averyveryverylongname1234@x.edu')).toBe('averyveryverylongnam');
  });

  it('returns an empty string when the result would be invalid', () => {
    expect(suggestUsername('a@x.edu')).toBe('');
    expect(suggestUsername('')).toBe('');
  });
});
