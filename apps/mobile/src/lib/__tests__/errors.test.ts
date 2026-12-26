import { describe, expect, it } from '@jest/globals';

import { friendlyError } from '../errors';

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
