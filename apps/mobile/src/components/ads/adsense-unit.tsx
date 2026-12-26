import { useEffect, useRef, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components/ui';
import { useAds } from '@/features/ads/ads-provider';
import { adsense, type AdSenseSlot } from '@/features/ads/adsense';
import { useTheme } from '@/theme';

/** What AdSense said about the unit's ad. */
type Fill = 'waiting' | 'shown' | 'empty';

type Props = {
  slot: AdSenseSlot;
  /** AdSense picks a size to fit ("auto"), or a banner shape ("horizontal"). */
  format: 'auto' | 'horizontal';
  testID: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * One AdSense ad unit, labeled "Advertisements" (one of the two labels AdSense allows)
 * once an ad shows. Renders nothing until ads may load, and collapses when AdSense has no
 * ad for it. Web only: it adds AdSense's `<ins>` element to the page.
 */
export function AdSenseUnit({ slot, format, testID, style }: Props) {
  const { spacing } = useTheme();
  const { ready } = useAds();
  const unit = adsense.slots[slot];
  const host = useRef<HTMLDivElement>(null);
  const [fill, setFill] = useState<Fill>('waiting');

  useEffect(() => {
    const parent = host.current;
    if (!ready || !unit || !parent) return;
    // Built here rather than rendered: AdSense fills the element in itself, and each
    // element takes one ad request.
    const ins = document.createElement('ins');
    ins.className = 'adsbygoogle';
    ins.style.display = 'block';
    ins.dataset.adClient = adsense.client;
    ins.dataset.adSlot = unit;
    ins.dataset.adFormat = format;
    ins.dataset.fullWidthResponsive = 'false';
    if (adsense.test) ins.dataset.adtest = 'on';
    parent.appendChild(ins);

    // AdSense marks the unit "filled" or "unfilled". With "Fill empty in-page ads" on,
    // an empty unit can show something else and is marked "unfill-optimized".
    const observer = new MutationObserver(() => {
      const status = ins.getAttribute('data-ad-status');
      if (status === 'unfilled') setFill('empty');
      else if (status) setFill('shown');
    });
    observer.observe(ins, { attributes: true, attributeFilter: ['data-ad-status'] });
    try {
      (window.adsbygoogle ??= [] as object[]).push({});
    } catch {
      // AdSense refused the unit, as when the page has no room for it: there's no ad.
      ins.setAttribute('data-ad-status', 'unfilled');
    }

    return () => {
      observer.disconnect();
      ins.remove();
    };
  }, [ready, unit, format]);

  if (!ready || !unit || fill === 'empty') return null;
  return (
    <View style={[{ gap: spacing.xs }, style]} testID={testID}>
      {fill === 'shown' ? (
        <Text variant="small" color="textMuted">
          Advertisements
        </Text>
      ) : null}
      <div ref={host} />
    </View>
  );
}
