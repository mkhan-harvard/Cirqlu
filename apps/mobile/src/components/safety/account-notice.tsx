import { View } from 'react-native';

import { Button, Notice } from '@/components/ui';
import { useSuspension } from '@/features/account/queries';
import { contactSupport } from '@/lib/support';
import { useTheme } from '@/theme';

/** What a suspended student is told: why, what they can still do, and how to appeal. */
export function suspensionMessage(reason: string | null): string {
  const why = reason ? `${reason.trim().replace(/([^.!?])$/, '$1.')} ` : '';
  return `${why}You can still read your messages and finish paid orders, but you can't post, chat or buy until Cirqlu lifts it.`;
}

/** Shown on screens a suspended student can't use. Nothing while the account is active. */
export function AccountNotice({ action }: { action?: string }) {
  const { spacing } = useTheme();
  const suspension = useSuspension();
  if (!suspension) return null;
  return (
    <View style={{ gap: spacing.sm }} testID="account-notice">
      <Notice
        tone="warning"
        icon="lock"
        title={
          action ? `Your account is suspended, so you can't ${action}` : 'Your account is suspended'
        }
        body={suspensionMessage(suspension.reason)}
      />
      <Button
        title="Contact support"
        variant="secondary"
        size="md"
        onPress={() => void contactSupport('Suspended account')}
        testID="contact-support"
      />
    </View>
  );
}
