/** What the app says about an error, and whether it points to a bug. */
export type DescribedError = {
  /** One short sentence a person can act on. */
  message: string;
  /**
   * True for errors people and networks cause: no signal, a wrong code, input our rules
   * turn down. False when Cirqlu itself misbehaved (a raw database error, an Edge Function
   * failing with a 5xx, anything we have no words for). Those are worth reporting.
   */
  expected: boolean;
};

const SOMETHING_WENT_WRONG = 'Something went wrong. Please try again.';

/**
 * Turns errors from Supabase Auth, PostgREST and the network into one short sentence a
 * person can act on. Messages we raise on purpose in SQL (invalid input, taken usernames)
 * pass through; raw database messages never do.
 */
export function describeError(error: unknown): DescribedError {
  const e = (error ?? {}) as { status?: number; code?: string; message?: string; name?: string };
  const message = typeof e.message === 'string' ? e.message : '';
  const expected = (text: string): DescribedError => ({ message: text, expected: true });

  if (/network request failed|failed to fetch|load failed|fetch failed/i.test(message)) {
    return expected("Can't reach Cirqlu right now. Check your connection and try again.");
  }
  if (e.status === 429 || /rate.?limit|too many/i.test(message) || e.code?.startsWith('over_')) {
    return expected('Too many attempts. Wait a minute, then try again.');
  }
  if (e.code === 'otp_expired' || /expired or is invalid/i.test(message)) {
    return expected('That code is wrong or has expired. Check your email or send a new one.');
  }
  // Only App Review accounts have passwords (see the sign_in_guard migration).
  if (e.code === 'invalid_credentials' || /invalid login credentials/i.test(message)) {
    return expected("That email and password don't match.");
  }
  // Supabase Auth hooks return the message we wrote in SQL (e.g. unsupported school).
  if (e.status === 403 && message) return expected(message);
  // The Edge Functions, and the phone's payment sheet, word their errors for people.
  if (e.name === 'AppError' && message) return { message, expected: (e.status ?? 0) < 500 };

  switch (e.code) {
    case '22023': // invalid_parameter_value, raised by our RPCs with a readable message
    case 'P0001':
      return expected(message || 'Please check what you entered.');
    case 'P0002': // no_data_found, raised by our RPCs ("Conversation not found.")
      return expected(message || "We couldn't find that.");
    case '23505':
      return expected(message.startsWith('duplicate key') ? "That's already taken." : message);
    case '42501':
      // Our policies raise readable messages; a raw one means a grant is missing.
      return message.startsWith('permission denied')
        ? { message: "You don't have access to that.", expected: false }
        : expected(message);
    case 'PGRST116':
      return expected("We couldn't find that.");
    default:
      return { message: SOMETHING_WENT_WRONG, expected: false };
  }
}

/** The sentence describeError gives: what the app shows when something fails. */
export function friendlyError(error: unknown): string {
  return describeError(error).message;
}
