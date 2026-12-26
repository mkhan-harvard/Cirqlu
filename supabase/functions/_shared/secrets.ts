/** Compares secrets in constant time, so response timing doesn't reveal how much matched. */
export function secretsMatch(given: string, expected: string): boolean {
  const encoder = new TextEncoder();
  const a = encoder.encode(given);
  const b = encoder.encode(expected);
  let difference = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) difference |= (a[i] ?? 0) ^ b[i]!;
  return difference === 0 && b.length > 0;
}

/** The token in an `Authorization: Bearer <token>` header, or an empty string. */
export function bearerToken(header: string | undefined | null): string {
  return header?.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
}
