import type { NotificationTarget } from '@/features/notifications/targets';

// Web builds (used for automated tests) have no push notifications.
export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export function configurePushHandling() {}

export async function getPushPermission(): Promise<PushPermission> {
  return 'unsupported';
}

export async function registerForPush(_options?: { ask?: boolean }): Promise<PushPermission> {
  return 'unsupported';
}

export async function unregisterPush() {}

export function useNotificationTaps(_open: (target: NotificationTarget) => void) {}
