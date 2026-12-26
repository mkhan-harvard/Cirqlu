import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ErrorState, Icon, LoadingState, Notice, Screen, Text } from '@/components/ui';
import { useDeleteAccount, useDeletionBlockers } from '@/features/account/queries';
import { confirmAction } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

const GOES = [
  'Your profile, photo and bio',
  'Your listings, their photos and your shop',
  'Your saved listings, blocks and notifications',
];

const STAYS = [
  'Chats, orders and reviews stay for the other people in them, under "Deleted user".',
  'Cirqlu keeps its records of payments, for taxes and card disputes.',
];

export default function DeleteAccountScreen() {
  const router = useRouter();
  const { spacing } = useTheme();
  const blockers = useDeletionBlockers();
  const remove = useDeleteAccount();
  const [error, setError] = useState<string | null>(null);

  if (blockers.isPending) return <LoadingState />;
  if (blockers.isError) {
    return (
      <ErrorState message={friendlyError(blockers.error)} onRetry={() => void blockers.refetch()} />
    );
  }
  const blocked = blockers.data.length > 0;

  const deleteIt = async () => {
    setError(null);
    const ok = await confirmAction({
      title: 'Delete your account?',
      message: "This can't be undone. You can sign up again later with the same email.",
      confirmLabel: 'Delete account',
      destructive: true,
    });
    if (!ok) return;
    try {
      // Signing out takes the app back to the welcome screen, which says it's done.
      await remove.mutateAsync();
    } catch (e) {
      setError(friendlyError(e));
      void blockers.refetch();
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Text color="textSecondary">
        Deleting your account signs you out on every device and can&apos;t be undone.
      </Text>

      {blocked ? (
        <View style={{ gap: spacing.sm }} testID="deletion-blockers">
          {blockers.data.map((reason) => (
            <Notice key={reason} tone="warning" title="Not yet" body={reason} />
          ))}
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <View style={{ flex: 1 }}>
              <Button
                title="Orders"
                variant="secondary"
                size="md"
                onPress={() => router.push('/orders')}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Earnings"
                variant="secondary"
                size="md"
                onPress={() => router.push('/earnings')}
              />
            </View>
          </View>
        </View>
      ) : null}

      <Section title="What's deleted" icon="trash" items={GOES} />
      <Section title="What stays" icon="lock" items={STAYS} />

      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <Button
        title="Delete account"
        variant="danger"
        onPress={() => void deleteIt()}
        loading={remove.isPending}
        disabled={blocked || remove.isPending}
        testID="confirm-delete-account"
      />
    </Screen>
  );
}

function Section({
  title,
  icon,
  items,
}: {
  title: string;
  icon: 'trash' | 'lock';
  items: string[];
}) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Text variant="bodyStrong">{title}</Text>
      {items.map((item) => (
        <View key={item} style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Icon name={icon} size={16} color="textSecondary" />
          <Text color="textSecondary" style={{ flex: 1 }}>
            {item}
          </Text>
        </View>
      ))}
    </View>
  );
}
