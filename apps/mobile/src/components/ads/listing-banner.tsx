import { useState } from 'react';
import { View } from 'react-native';
import { BannerAd, BannerAdSize } from 'react-native-google-mobile-ads';

import { Text } from '@/components/ui';
import { useAds } from '@/features/ads/ads-provider';
import { adUnits } from '@/features/ads/units';
import { useTheme } from '@/theme';

/** The tallest the banner on a listing's page may be. */
const MAX_HEIGHT = 120;

/**
 * A banner on a listing's page, as wide as the page's content. Collapses when no ad
 * loads.
 */
export function ListingBanner() {
  const { spacing } = useTheme();
  const { ready, personalized } = useAds();
  const [width, setWidth] = useState(0);
  const [state, setState] = useState<'loading' | 'loaded' | 'failed'>('loading');
  if (!ready || state === 'failed') return null;

  return (
    <View
      onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}
      style={{ gap: spacing.xs, alignItems: 'center' }}
      testID="listing-ad"
    >
      {state === 'loaded' ? (
        <Text variant="small" color="textMuted" style={{ alignSelf: 'flex-start' }}>
          Advertisement
        </Text>
      ) : null}
      {width > 0 ? (
        <BannerAd
          unitId={adUnits.banner}
          size={BannerAdSize.INLINE_ADAPTIVE_BANNER}
          width={width}
          maxHeight={MAX_HEIGHT}
          requestOptions={{ requestNonPersonalizedAdsOnly: !personalized }}
          onAdLoaded={() => setState('loaded')}
          onAdFailedToLoad={() => setState('failed')}
        />
      ) : null}
    </View>
  );
}
