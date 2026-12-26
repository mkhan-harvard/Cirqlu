import { View } from 'react-native';
import {
  NativeAdView,
  NativeAsset,
  NativeAssetType,
  NativeMediaView,
  useNativeAd,
} from 'react-native-google-mobile-ads';

import { Badge, Text } from '@/components/ui';
import { useAds } from '@/features/ads/ads-provider';
import { adUnits } from '@/features/ads/units';
import { useTheme } from '@/theme';

/**
 * A native ad between listings in the feed, styled like the feed and marked Ad. Renders
 * nothing until an ad loads, or at all when there's no ad to show.
 */
export function FeedAd() {
  const { colors, radii, spacing } = useTheme();
  const { ready, personalized } = useAds();
  const ad = useNativeAd({
    adUnitId: adUnits.feed,
    requestOptions: { requestNonPersonalizedAdsOnly: !personalized },
    autoLoad: ready,
  });
  if (ad.status !== 'loaded') return null;
  const { nativeAd } = ad;

  return (
    <View style={{ paddingBottom: spacing.xl }}>
      <NativeAdView
        nativeAd={nativeAd}
        testID="feed-ad"
        style={{
          gap: spacing.sm,
          padding: spacing.md,
          borderRadius: radii.lg,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceRaised,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Badge label="Ad" />
          {nativeAd.advertiser ? (
            <NativeAsset assetType={NativeAssetType.ADVERTISER}>
              <Text variant="small" color="textSecondary" numberOfLines={1} style={{ flex: 1 }}>
                {nativeAd.advertiser}
              </Text>
            </NativeAsset>
          ) : null}
        </View>
        <NativeMediaView resizeMode="cover" style={{ width: '100%', borderRadius: radii.md }} />
        <NativeAsset assetType={NativeAssetType.HEADLINE}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {nativeAd.headline}
          </Text>
        </NativeAsset>
        {nativeAd.body ? (
          <NativeAsset assetType={NativeAssetType.BODY}>
            <Text variant="caption" color="textSecondary" numberOfLines={2}>
              {nativeAd.body}
            </Text>
          </NativeAsset>
        ) : null}
        {nativeAd.callToAction ? (
          <NativeAsset assetType={NativeAssetType.CALL_TO_ACTION}>
            <Text
              variant="caption"
              color="primary"
              style={{
                alignSelf: 'flex-start',
                paddingHorizontal: spacing.lg,
                paddingVertical: spacing.sm,
                borderRadius: radii.pill,
                backgroundColor: colors.primarySoft,
                overflow: 'hidden',
              }}
            >
              {nativeAd.callToAction}
            </Text>
          </NativeAsset>
        ) : null}
      </NativeAdView>
    </View>
  );
}
