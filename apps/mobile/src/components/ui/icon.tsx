import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

import { useTheme, type ColorTokens } from '@/theme';

import { filledSymbols } from './filled-symbols';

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
  chevronLeft: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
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
  // Listing and shop actions.
  heart: { ios: 'heart', android: 'favorite_border', web: 'favorite_border' },
  heartFilled: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  share: { ios: 'square.and.arrow.up', android: 'share', web: 'share' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  trash: { ios: 'trash', android: 'delete', web: 'delete' },
  addPhoto: { ios: 'photo.badge.plus', android: 'add_photo_alternate', web: 'add_photo_alternate' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  filter: { ios: 'slider.horizontal.3', android: 'tune', web: 'tune' },
  storefront: { ios: 'storefront', android: 'storefront', web: 'storefront' },
  clock: { ios: 'clock', android: 'schedule', web: 'schedule' },
  location: { ios: 'mappin.and.ellipse', android: 'location_on', web: 'location_on' },
  archive: { ios: 'archivebox', android: 'inventory_2', web: 'inventory_2' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
  history: { ios: 'clock.arrow.circlepath', android: 'history', web: 'history' },
  soldOut: { ios: 'checkmark.seal', android: 'verified', web: 'verified' },
  // Chat, offers and safety.
  send: { ios: 'arrow.up', android: 'send', web: 'send' },
  photo: { ios: 'photo', android: 'image', web: 'image' },
  more: { ios: 'ellipsis', android: 'more_vert', web: 'more_horiz' },
  bell: { ios: 'bell', android: 'notifications', web: 'notifications' },
  bellFilled: { ios: 'bell.fill', android: 'notifications', web: 'notifications' },
  block: { ios: 'hand.raised', android: 'block', web: 'block' },
  flag: { ios: 'flag', android: 'flag', web: 'flag' },
  calendar: { ios: 'calendar', android: 'calendar_month', web: 'calendar_month' },
  offer: { ios: 'dollarsign.circle', android: 'paid', web: 'paid' },
  chat: { ios: 'bubble.left', android: 'chat_bubble', web: 'chat_bubble' },
  minus: { ios: 'minus', android: 'remove', web: 'remove' },
  radioOn: {
    ios: 'largecircle.fill.circle',
    android: 'radio_button_checked',
    web: 'radio_button_checked',
  },
  radioOff: { ios: 'circle', android: 'radio_button_unchecked', web: 'radio_button_unchecked' },
  retry: { ios: 'arrow.clockwise', android: 'refresh', web: 'refresh' },
  // Orders, payments and payouts.
  starOutline: { ios: 'star', android: 'star_border', web: 'star_border' },
  bag: { ios: 'bag', android: 'shopping_bag', web: 'shopping_bag' },
  card: { ios: 'creditcard', android: 'credit_card', web: 'credit_card' },
  wallet: {
    ios: 'wallet.bifold',
    android: 'account_balance_wallet',
    web: 'account_balance_wallet',
  },
  bank: { ios: 'building.columns', android: 'account_balance', web: 'account_balance' },
  qr: { ios: 'qrcode', android: 'qr_code', web: 'qr_code' },
  refund: { ios: 'arrow.uturn.backward.circle', android: 'undo', web: 'undo' },
  thumbsUp: { ios: 'hand.thumbsup', android: 'thumb_up', web: 'thumb_up' },
  // Categories: the keys match categories.icon in the database.
  furniture: { ios: 'sofa', android: 'chair', web: 'chair' },
  textbooks: { ios: 'book.closed', android: 'menu_book', web: 'menu_book' },
  electronics: { ios: 'laptopcomputer', android: 'devices', web: 'devices' },
  clothing: { ios: 'tshirt', android: 'checkroom', web: 'checkroom' },
  kitchen: { ios: 'cup.and.saucer', android: 'coffee', web: 'coffee' },
  bike: { ios: 'bicycle', android: 'pedal_bike', web: 'pedal_bike' },
  ticket: { ios: 'ticket', android: 'confirmation_number', web: 'confirmation_number' },
  other: { ios: 'square.grid.2x2', android: 'category', web: 'category' },
  tutoring: { ios: 'graduationcap', android: 'school', web: 'school' },
  moving: { ios: 'shippingbox', android: 'local_shipping', web: 'local_shipping' },
  camera: { ios: 'camera', android: 'photo_camera', web: 'photo_camera' },
  tech: { ios: 'wrench.and.screwdriver', android: 'build', web: 'build' },
  help: { ios: 'questionmark.circle', android: 'help', web: 'help' },
  document: { ios: 'doc.text', android: 'description', web: 'description' },
  gavel: { ios: 'hammer', android: 'gavel', web: 'gavel' },
  unlock: { ios: 'lock.open', android: 'lock_open', web: 'lock_open' },
  promote: { ios: 'megaphone', android: 'campaign', web: 'campaign' },
  eye: { ios: 'eye', android: 'visibility', web: 'visibility' },
  pointer: { ios: 'hand.tap', android: 'touch_app', web: 'touch_app' },
} satisfies Record<string, SymbolViewProps['name']>;

export type IconName = keyof typeof icons;

/** Icons drawn filled: `.fill` SF Symbols on iOS, and Material's filled font elsewhere. */
const filledIcons = new Set<IconName>([
  'homeFilled',
  'sellFilled',
  'inboxFilled',
  'personFilled',
  'check',
  'star',
  'heartFilled',
  'bellFilled',
]);

export function isIconName(value: string): value is IconName {
  return Object.prototype.hasOwnProperty.call(icons, value);
}

export type IconProps = {
  name: IconName;
  size?: number;
  color?: keyof ColorTokens;
  /** Overrides `color` with a raw color value, e.g. a tab bar tint. */
  tintColor?: ColorValue;
};

export function Icon({ name, size = 22, color = 'text', tintColor }: IconProps) {
  const theme = useTheme();
  const filled =
    filledSymbols && filledIcons.has(name)
      ? { ios: 'unspecified' as const, android: filledSymbols }
      : undefined;
  return (
    <SymbolView
      // SymbolView loads its font once, on mount, so switching fonts needs a new one.
      key={filled ? 'filled' : 'outlined'}
      name={icons[name]}
      weight={filled}
      size={size}
      tintColor={tintColor ?? theme.colors[color]}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
