/**
 * Turns errors from Supabase Auth, PostgREST and the network into one short sentence a
 * person can act on. Messages we raise on purpose in SQL (invalid input, taken usernames)
 * pass through; raw database messages never do.
 */
export function friendlyError(error: unknown): string {
  const e = (error ?? {}) as { status?: number; code?: string; message?: string; name?: string };
  const message = typeof e.message === 'string' ? e.message : '';

  if (/network request failed|failed to fetch|load failed|fetch failed/i.test(message)) {
    return "Can't reach Cirqlu right now. Check your connection and try again.";
  }
  if (e.status === 429 || /rate.?limit|too many/i.test(message) || e.code?.startsWith('over_')) {
    return 'Too many attempts. Wait a minute, then try again.';
  }
  if (e.code === 'otp_expired' || /expired or is invalid/i.test(message)) {
    return 'That code is wrong or has expired. Check your email or send a new one.';
  }
  // Supabase Auth hooks return the message we wrote in SQL (e.g. unsupported school).
  if (e.status === 403 && message) return message;
  // The Edge Functions, and the phone's payment sheet, word their errors for people.
  if (e.name === 'AppError' && message) return message;

  switch (e.code) {
    case '22023': // invalid_parameter_value, raised by our RPCs with a readable message
    case 'P0001':
      return message || 'Please check what you entered.';
    case 'P0002': // no_data_found, raised by our RPCs ("Conversation not found.")
      return message || "We couldn't find that.";
    case '23505':
      return message.startsWith('duplicate key') ? "That's already taken." : message;
    case '42501':
      return message.startsWith('permission denied') ? "You don't have access to that." : message;
    case 'PGRST116':
      return "We couldn't find that.";
    default:
      return 'Something went wrong. Please try again.';
  }
}
