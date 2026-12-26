import { describe, expect, it } from '@jest/globals';

import { describeError, friendlyError } from '../errors';

describe('friendlyError', () => {
  it('explains network failures', () => {
    expect(friendlyError(new TypeError('Network request failed'))).toMatch(/connection/);
    expect(friendlyError({ message: 'Failed to fetch' })).toMatch(/connection/);
  });

  it('explains rate limits', () => {
    expect(friendlyError({ status: 429, message: 'x' })).toMatch(/Too many attempts/);
    expect(friendlyError({ code: 'over_email_send_rate_limit', message: 'x' })).toMatch(
      /Too many attempts/,
    );
  });

  it('explains wrong or expired codes', () => {
    expect(
      friendlyError({ code: 'otp_expired', message: 'Token has expired or is invalid' }),
    ).toMatch(/wrong or has expired/);
  });

  it('explains a wrong review-account password', () => {
    expect(
      friendlyError({
        status: 400,
        code: 'invalid_credentials',
        message: 'Invalid login credentials',
      }),
    ).toBe("That email and password don't match.");
    expect(describeError({ code: 'invalid_credentials', message: 'x' }).expected).toBe(true);
  });

  it('passes through messages from our auth hooks', () => {
    const message = "Cirqlu isn't available at your school yet. Join the waitlist in the app.";
    expect(friendlyError({ status: 403, message })).toBe(message);
  });

  it('passes through messages we raise on purpose in SQL', () => {
    expect(friendlyError({ code: '22023', message: 'Enter your name.' })).toBe('Enter your name.');
    expect(friendlyError({ code: '23505', message: 'That username is taken.' })).toBe(
      'That username is taken.',
    );
    expect(friendlyError({ code: 'P0002', message: 'Conversation not found.' })).toBe(
      'Conversation not found.',
    );
    expect(friendlyError({ code: '42501', message: "You can't message this seller." })).toBe(
      "You can't message this seller.",
    );
  });

  it('passes through what our Edge Functions answer', () => {
    const error = Object.assign(new Error('You have an order in progress.'), {
      name: 'AppError',
      status: 400,
    });
    expect(friendlyError(error)).toBe('You have an order in progress.');
  });

  it('hides raw database messages', () => {
    expect(
      friendlyError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "profiles_username_key"',
      }),
    ).toBe("That's already taken.");
    expect(friendlyError({ code: '42501', message: 'permission denied for table profiles' })).toBe(
      "You don't have access to that.",
    );
    expect(friendlyError({ code: 'XX000', message: 'internal error: something leaked' })).toBe(
      'Something went wrong. Please try again.',
    );
  });

  it('copes with values that are not errors', () => {
    expect(friendlyError(undefined)).toBe('Something went wrong. Please try again.');
    expect(friendlyError('boom')).toBe('Something went wrong. Please try again.');
  });
});

describe('describeError', () => {
  const expected = (error: unknown) => describeError(error).expected;

  it('treats what people and networks cause as expected', () => {
    expect(expected(new TypeError('Network request failed'))).toBe(true);
    expect(expected({ status: 429, message: 'x' })).toBe(true);
    expect(expected({ code: 'otp_expired', message: 'x' })).toBe(true);
    expect(expected({ code: '22023', message: 'Enter a price.' })).toBe(true);
    expect(expected({ code: '23505', message: 'duplicate key value violates…' })).toBe(true);
    expect(expected({ code: '42501', message: "You can't message this seller." })).toBe(true);
    expect(expected({ code: 'PGRST116', message: 'x' })).toBe(true);
    expect(expected({ name: 'AppError', status: 409, message: 'That listing sold.' })).toBe(true);
  });

  it('flags what points to a bug in Cirqlu', () => {
    expect(expected({ code: 'XX000', message: 'internal error' })).toBe(false);
    expect(expected({ code: '42501', message: 'permission denied for table offers' })).toBe(false);
    expect(expected({ name: 'AppError', status: 500, message: 'Something went wrong.' })).toBe(
      false,
    );
    expect(expected(new Error('undefined is not a function'))).toBe(false);
    expect(expected(undefined)).toBe(false);
  });

  it('gives the same message as friendlyError', () => {
    const error = { code: '42501', message: 'permission denied for table offers' };
    expect(describeError(error).message).toBe(friendlyError(error));
  });
});
