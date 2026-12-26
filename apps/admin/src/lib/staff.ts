import type { AppRole } from '@cirqlu/shared';

export type StaffRole = Exclude<AppRole, 'user'>;

/**
 * The role in an access token, as the console's menus use it. The database and the admin
 * function check the live role on every action, so a stale or edited token gains nothing.
 */
export function tokenRole(accessToken: string): AppRole | null {
  const payload = accessToken.split('.')[1];
  if (!payload) return null;
  try {
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))),
    ) as { app_role?: unknown };
    const role = json.app_role;
    return role === 'user' || role === 'moderator' || role === 'admin' ? role : null;
  } catch {
    return null;
  }
}

export function isStaffRole(role: AppRole | null): role is StaffRole {
  return role === 'moderator' || role === 'admin';
}
