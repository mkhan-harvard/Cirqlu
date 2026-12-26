import { Platform, useWindowDimensions } from 'react-native';

/**
 * The web app in a browser window at least this wide gets the desktop layout: a side menu
 * instead of tabs, more listings to a row, the inbox beside the chat and a listing's photos
 * beside its details. Phones, and narrower browser windows, keep the phone layout.
 */
export const DESKTOP_MIN_WIDTH = 1024;

/** How wide the side menu is in the desktop layout. */
export const SIDE_NAV_WIDTH = 240;

/** How wide the conversation list is beside a chat in the desktop layout. */
export const INBOX_PANE_WIDTH = 360;

/** Content that has room for two columns (a listing's photos and details) stops here. */
export const MAX_WIDE_CONTENT_WIDTH = 1120;

/** Whether this is the web app in a window wide enough for the desktop layout. */
export function useIsDesktop(): boolean {
  const { width } = useWindowDimensions();
  return isDesktopWidth(width);
}

export function isDesktopWidth(windowWidth: number): boolean {
  return Platform.OS === 'web' && windowWidth >= DESKTOP_MIN_WIDTH;
}
