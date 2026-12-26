import { useRouter } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { useCallback, useEffect } from 'react';
import type { ColorValue } from 'react-native';

import { Icon, type IconName } from '@/components/ui';
import { useAccountLive } from '@/features/account/queries';
import { useInboxLive, useUnreadCounts } from '@/features/chat/queries';
import {
  configurePushHandling,
  registerForPush,
  useNotificationTaps,
} from '@/features/notifications/push';
import { notificationHref, type NotificationTarget } from '@/features/notifications/targets';
import { useTheme } from '@/theme';

function tabIcon(outline: IconName, filled: IconName) {
  return function TabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return <Icon name={focused ? filled : outline} tintColor={color} size={24} />;
  };
}

export default function TabsLayout() {
  const { colors } = useTheme();
  const router = useRouter();
  const unread = useUnreadCounts();
  const unreadChats = unread.data?.conversations ?? 0;

  // While signed in: keep the inbox, badges and account status live, register this phone
  // for pushes if the person already allowed them (the Inbox asks), and open what a tapped
  // push is about.
  useInboxLive();
  useAccountLive();
  useEffect(() => {
    configurePushHandling();
    void registerForPush().catch(() => undefined);
  }, []);
  const openTarget = useCallback(
    (target: NotificationTarget) => router.push(notificationHref(target)),
    [router],
  );
  useNotificationTaps(openTarget);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.border },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', tabBarIcon: tabIcon('home', 'homeFilled') }}
      />
      <Tabs.Screen
        name="search"
        options={{ title: 'Search', tabBarIcon: tabIcon('search', 'search') }}
      />
      <Tabs.Screen
        name="sell"
        options={{ title: 'Sell', tabBarIcon: tabIcon('sell', 'sellFilled') }}
      />
      <Tabs.Screen
        name="inbox"
        options={{
          title: 'Inbox',
          tabBarIcon: tabIcon('inbox', 'inboxFilled'),
          tabBarBadge: unreadChats > 0 ? (unreadChats > 99 ? '99+' : unreadChats) : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.onAccent },
        }}
      />
      <Tabs.Screen
        name="me"
        options={{ title: 'Me', tabBarIcon: tabIcon('person', 'personFilled') }}
      />
    </Tabs>
  );
}
