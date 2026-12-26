import { Link, useSegments, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Icon, Logo, Text, type IconName } from '@/components/ui';
import { useUnreadCounts } from '@/features/chat/queries';
import { SIDE_NAV_WIDTH, useTheme } from '@/theme';

export type NavSection = 'home' | 'search' | 'sell' | 'inbox' | 'me';

const ITEMS: {
  section: NavSection;
  label: string;
  href: Href;
  icon: IconName;
  activeIcon: IconName;
}[] = [
  { section: 'home', label: 'Home', href: '/', icon: 'home', activeIcon: 'homeFilled' },
  { section: 'search', label: 'Search', href: '/search', icon: 'search', activeIcon: 'search' },
  { section: 'sell', label: 'Sell', href: '/sell', icon: 'sell', activeIcon: 'sellFilled' },
  { section: 'inbox', label: 'Inbox', href: '/inbox', icon: 'inbox', activeIcon: 'inboxFilled' },
  { section: 'me', label: 'Me', href: '/me', icon: 'person', activeIcon: 'personFilled' },
];

/** Which menu item a screen comes under, from its route segments; null for none. */
export function sectionFor(segments: readonly string[]): NavSection | null {
  const [first, second] = segments;
  if (first === '(tabs)') {
    switch (second) {
      case undefined:
      case 'index':
        return 'home';
      case 'search':
      case 'sell':
      case 'inbox':
      case 'me':
        return second;
      default:
        return null;
    }
  }
  switch (first) {
    case 'chat':
    case 'notifications':
      return 'inbox';
    case 'account':
    case 'orders':
    case 'order':
    case 'checkout':
    case 'earnings':
      return 'me';
    default:
      return null;
  }
}

/**
 * The desktop layout's menu: the tabs, down the left side of every screen. Each item goes
 * back to its tab, closing screens opened on top.
 */
export function SideNav() {
  const { colors, spacing } = useTheme();
  const active = sectionFor(useSegments());
  const unread = useUnreadCounts().data?.conversations ?? 0;

  return (
    <View
      role="navigation"
      aria-label="Cirqlu"
      style={{
        width: SIDE_NAV_WIDTH,
        borderRightWidth: 1,
        borderRightColor: colors.border,
        backgroundColor: colors.background,
        paddingHorizontal: spacing.md,
        paddingTop: spacing.xl,
        gap: spacing.xl,
      }}
      testID="side-nav"
    >
      <Link href="/" dismissTo asChild>
        <Pressable
          accessibilityLabel="Cirqlu home"
          style={{ paddingHorizontal: spacing.md, alignSelf: 'flex-start' }}
        >
          <Logo size={24} />
        </Pressable>
      </Link>
      <View style={{ gap: spacing.xs }}>
        {ITEMS.map((item) => (
          <NavItem
            key={item.section}
            item={item}
            active={active === item.section}
            badge={
              item.section === 'inbox' && unread > 0 ? (unread > 99 ? '99+' : `${unread}`) : null
            }
          />
        ))}
      </View>
    </View>
  );
}

function NavItem({
  item,
  active,
  badge,
}: {
  item: (typeof ITEMS)[number];
  active: boolean;
  badge: string | null;
}) {
  const { colors, radii, spacing } = useTheme();
  const [hovered, setHovered] = useState(false);
  return (
    <Link href={item.href} dismissTo asChild>
      <Pressable
        accessibilityLabel={badge ? `${item.label}, ${badge} unread` : item.label}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
        testID={`nav-${item.section}`}
        // A plain style: Link passes its child an anchor's props, and drops style functions.
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm + 2,
          borderRadius: radii.md,
          backgroundColor: active ? colors.primarySoft : hovered ? colors.surface : 'transparent',
        }}
      >
        <Icon
          name={active ? item.activeIcon : item.icon}
          size={24}
          color={active ? 'primary' : 'textSecondary'}
        />
        <Text
          variant={active ? 'bodyStrong' : 'body'}
          color={active ? 'primary' : 'text'}
          style={{ flex: 1 }}
        >
          {item.label}
        </Text>
        {badge ? (
          <View
            style={{
              minWidth: 22,
              height: 22,
              borderRadius: 11,
              paddingHorizontal: 6,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.accent,
            }}
          >
            <Text variant="small" style={{ color: colors.onAccent, fontWeight: '700' }}>
              {badge}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </Link>
  );
}
