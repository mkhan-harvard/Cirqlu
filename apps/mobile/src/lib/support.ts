import * as Linking from 'expo-linking';

import { env } from './env';

export const SUPPORT_EMAIL = env.supportEmail;

/** Opens an email to Cirqlu support. Returns false if this device can't send email. */
export async function contactSupport(subject = 'Cirqlu help'): Promise<boolean> {
  const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
