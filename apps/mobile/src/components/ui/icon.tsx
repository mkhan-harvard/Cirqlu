import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

/**
 * App icons. Each entry maps to an SF Symbol on iOS and a Material Symbol on Android and web,
 * so every platform gets its native icon style.
 */
const icons = {
  home: { ios: 'house', android: 'home', web: 'home' },
  homeFilled: { ios: 'house.fill', android: 'home', web: 'home' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  sell: { ios: 'plus.circle', android: 'add_circle', web: 'add_circle' },
  sellFilled: { ios: 'plus.circle.fill', android: 'add_circle', web: 'add_circle' },
  inbox: { ios: 'bubble.left.and.bubble.right', android: 'forum', web: 'forum' },
  inboxFilled: { ios: 'bubble.left.and.bubble.right.fill', android: 'forum', web: 'forum' },
  person: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  personFilled: {
    ios: 'person.crop.circle.fill',
    android: 'account_circle',
    web: 'account_circle',
  },
  shield: { ios: 'checkmark.shield', android: 'verified_user', web: 'verified_user' },
  mail: { ios: 'envelope', android: 'mail', web: 'mail' },
  school: { ios: 'graduationcap', android: 'school', web: 'school' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  back: { ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' },
  logout: {
    ios: 'rectangle.portrait.and.arrow.right',
    android: 'logout',
    web: 'logout',
  },
  check: { ios: 'checkmark.circle.fill', android: 'check_circle', web: 'check_circle' },
  warning: { ios: 'exclamationmark.triangle', android: 'warning', web: 'warning' },
  tag: { ios: 'tag', android: 'sell', web: 'sell' },
  scissors: { ios: 'scissors', android: 'content_cut', web: 'content_cut' },
  lock: { ios: 'lock', android: 'lock', web: 'lock' },
  star: { ios: 'star.fill', android: 'star', web: 'star' },
} satisfies Record<string, SymbolViewProps['name']>;

export type IconName = keyof typeof icons;

export type IconProps = {
  name: IconName;
  size?: number;
  color?: keyof ColorTokens;
  /** Overrides `color` with a raw color value, e.g. a tab bar tint. */
  tintColor?: ColorValue;
};

export function Icon({ name, size = 22, color = 'text', tintColor }: IconProps) {
  const theme = useTheme();
  return (
    <SymbolView
      name={icons[name]}
      size={size}
      tintColor={tintColor ?? theme.colors[color]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
