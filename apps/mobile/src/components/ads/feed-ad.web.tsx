import { useTheme } from '@/theme';

import { AdSenseUnit } from './adsense-unit';

/** An AdSense ad across the feed, between rows of listings. Collapses when there's none. */
export function FeedAd() {
  const { spacing } = useTheme();
  return (
    <AdSenseUnit slot="feed" format="auto" testID="feed-ad" style={{ paddingBottom: spacing.xl }} />
  );
}
