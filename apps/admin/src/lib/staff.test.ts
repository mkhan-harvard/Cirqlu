import { describe, expect, it } from 'vitest';

import { isStaffRole, tokenRole } from './staff';

function token(payload: object): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.signature`;
}

describe('tokenRole', () => {
  it('reads the role the access token hook added', () => {
    expect(tokenRole(token({ sub: 'u1', app_role: 'admin' }))).toBe('admin');
    expect(tokenRole(token({ sub: 'u1', app_role: 'moderator' }))).toBe('moderator');
    expect(tokenRole(token({ sub: 'u1', app_role: 'user' }))).toBe('user');
  });

  it('decodes payloads with characters outside ASCII', () => {
    expect(tokenRole(token({ name: 'José Müller ✓', app_role: 'admin' }))).toBe('admin');
  });

  it('returns null for anything else', () => {
    expect(tokenRole(token({ sub: 'u1' }))).toBeNull();
    expect(tokenRole(token({ app_role: 'superuser' }))).toBeNull();
    expect(tokenRole('not-a-token')).toBeNull();
    expect(tokenRole('a.%%%.c')).toBeNull();
  });
});

describe('isStaffRole', () => {
  it('lets moderators and admins in, not students', () => {
    expect(isStaffRole('admin')).toBe(true);
    expect(isStaffRole('moderator')).toBe(true);
    expect(isStaffRole('user')).toBe(false);
    expect(isStaffRole(null)).toBe(false);
  });
});
