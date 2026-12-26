import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConversationRow } from '@/components/chat/conversation-row';
import {
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingState,
  Notice,
  SegmentedControl,
  Text,
} from '@/components/ui';
import { useInbox, useUnreadCounts } from '@/features/chat/queries';
import {
  getPushPermission,
  registerForPush,
  type PushPermission,
} from '@/features/notifications/push';
import { friendlyError } from '@/lib/errors';
import { usePullToRefresh } from '@/lib/use-pull-to-refresh';
import { useAuth } from '@/providers/auth-provider';
import { maxContentWidth, useTheme } from '@/theme';

const filters = [
  { value: 'all', label: 'All' },
  { value: 'buying', label: 'Buying' },
  { value: 'selling', label: 'Selling' },
] as const;

type Filter = (typeof filters)[number]['value'];

export default function InboxScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const { session } = useAuth();
  const inbox = useInbox();
  const unread = useUnreadCounts();
  const { refreshing, onRefresh } = usePullToRefresh(inbox.refetch);
  const [filter, setFilter] = useState<Filter>('all');

  const rows = (inbox.data ?? []).filter((row) =>
    filter === 'all' ? true : filter === 'selling' ? row.is_seller : !row.is_seller,
  );
  const activity = unread.data?.notifications ?? 0;

  const header = (
    <View style={{ gap: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text variant="title" style={{ flex: 1 }} accessibilityRole="header">
          Inbox
        </Text>
        <View>
          <IconButton
            icon={activity > 0 ? 'bellFilled' : 'bell'}
            label={activity > 0 ? `Notifications, ${activity} new` : 'Notifications'}
            onPress={() => router.push('/notifications')}
            testID="inbox-notifications"
          />
          {activity > 0 ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 6,
                right: 6,
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: colors.accent,
              }}
            />
          ) : null}
        </View>
      </View>
      <PushPrompt />
      <SegmentedControl
        options={filters}
        value={filter}
        onChange={setFilter}
        testID="inbox-filter"
      />
    </View>
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.id}
        renderItem={({ item }) => (
          <ConversationRow
            conversation={item}
            me={session?.user.id ?? ''}
            onPress={() => router.push({ pathname: '/chat/[id]', params: { id: item.id } })}
          />
        )}
        ItemSeparatorComponent={() => (
          <View style={{ height: 1, backgroundColor: colors.border }} />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          inbox.isPending ? (
            <LoadingState />
          ) : inbox.isError ? (
            <ErrorState message={friendlyError(inbox.error)} onRetry={() => void inbox.refetch()} />
          ) : (
            <EmptyState
              icon="inbox"
              title={
                filter === 'all'
                  ? 'No messages yet'
                  : `Nothing ${filter === 'buying' ? 'bought' : 'sold'} yet`
              }
              body={
                filter === 'selling'
                  ? 'When classmates message you about your listings, the chats show up here.'
                  : 'Message a seller from any listing to ask a question or make an offer.'
              }
              {...(filter === 'selling'
                ? {}
                : { actionLabel: 'Browse listings', onAction: () => router.navigate('/') })}
            />
          )
        }
        refreshing={refreshing}
        onRefresh={onRefresh}
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: spacing.xl,
          paddingBottom: spacing.xl,
          width: '100%',
          maxWidth: maxContentWidth,
          alignSelf: 'center',
        }}
        testID="inbox-list"
      />
    </SafeAreaView>
  );
}

/** Asks once, in context, before the system prompt for notifications. */
function PushPrompt() {
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void getPushPermission()
      .then(setPermission)
      .catch(() => setPermission('unsupported'));
  }, []);

  if (permission !== 'undetermined') return null;
  return (
    <View style={{ gap: 8 }}>
      <Notice
        icon="bell"
        title="Know when they reply"
        body="Get a notification for new messages and offers. You can change this in Settings."
      />
      <Button
        title="Turn on notifications"
        variant="secondary"
        size="md"
        onPress={() =>
          void registerForPush({ ask: true })
            .then(setPermission)
            .catch((e: unknown) => setError(friendlyError(e)))
        }
      />
      {error ? (
        <Text variant="small" color="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
