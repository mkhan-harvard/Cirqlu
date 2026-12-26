import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { timeAgo, type NotificationKind } from '@cirqlu/shared';

import { EmptyState, ErrorState, Icon, LoadingState, Text, type IconName } from '@/components/ui';
import {
  useMarkNotificationsRead,
  useNotifications,
  type AppNotification,
} from '@/features/notifications/queries';
import { notificationHref, notificationTarget } from '@/features/notifications/targets';
import { friendlyError } from '@/lib/errors';
import { usePullToRefresh } from '@/lib/use-pull-to-refresh';
import { maxContentWidth, useTheme } from '@/theme';

const icons: Record<NotificationKind, IconName> = {
  message: 'chat',
  offer_received: 'offer',
  offer_countered: 'offer',
  offer_accepted: 'check',
  offer_declined: 'close',
  offer_withdrawn: 'close',
  offer_expired: 'clock',
  order_paid: 'card',
  order_cancelled: 'close',
  order_refunded: 'refund',
  handoff_confirmed: 'thumbsUp',
  order_released: 'wallet',
  order_disputed: 'warning',
  review_received: 'star',
  payout_paid: 'bank',
  payout_failed: 'warning',
  listing_removed: 'flag',
  listing_restored: 'check',
  report_resolved: 'shield',
  account_status: 'lock',
  dispute_resolved: 'gavel',
  handoff_unlocked: 'unlock',
  promotion_ended: 'promote',
};

export default function NotificationsScreen() {
  const { colors, spacing } = useTheme();
  const notifications = useNotifications();
  const { mutate: markAllRead } = useMarkNotificationsRead();
  const { refreshing, onRefresh } = usePullToRefresh(notifications.refetch);
  const unseen = notifications.data?.some((n) => !n.read_at) ?? false;

  // Opening the list counts as seeing everything in it. Unread ones keep their dot until
  // the list reloads.
  useEffect(() => {
    if (unseen) markAllRead();
  }, [unseen, markAllRead]);

  return (
    <FlatList
      style={{ backgroundColor: colors.background }}
      data={notifications.data ?? []}
      keyExtractor={(n) => n.id}
      renderItem={({ item }) => <NotificationRow notification={item} />}
      ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: colors.border }} />}
      ListEmptyComponent={
        notifications.isPending ? (
          <LoadingState />
        ) : notifications.isError ? (
          <ErrorState
            message={friendlyError(notifications.error)}
            onRetry={() => void notifications.refetch()}
          />
        ) : (
          <EmptyState
            icon="bell"
            title="You're all caught up"
            body="Offers, orders, payouts and news from Cirqlu show up here. Messages are in your inbox."
          />
        )
      }
      refreshing={refreshing}
      onRefresh={onRefresh}
      contentContainerStyle={{
        flexGrow: 1,
        paddingHorizontal: spacing.xl,
        width: '100%',
        maxWidth: maxContentWidth,
        alignSelf: 'center',
      }}
      testID="notification-list"
    />
  );
}

function NotificationRow({ notification }: { notification: AppNotification }) {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const target = notificationTarget(notification.data);
  const unread = !notification.read_at;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'New. ' : ''}${notification.title}. ${notification.body}. ${timeAgo(notification.created_at)}`}
      disabled={!target}
      onPress={() => target && router.push(notificationHref(target))}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: spacing.md,
        paddingVertical: spacing.lg,
        opacity: pressed ? 0.6 : 1,
      })}
      testID={`notification-${notification.kind}`}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: colors.primarySoft,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={icons[notification.kind]} size={20} color="primary" />
      </View>
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Text variant="bodyStrong">{notification.title}</Text>
        <Text color="textSecondary">{notification.body}</Text>
        <Text variant="small" color="textMuted">
          {timeAgo(notification.created_at)}
        </Text>
      </View>
      {unread ? (
        <View
          accessibilityElementsHidden
          style={{
            width: 10,
            height: 10,
            borderRadius: 5,
            marginTop: 6,
            backgroundColor: colors.accent,
          }}
        />
      ) : null}
    </Pressable>
  );
}
