import { AdSenseUnit } from './adsense-unit';

/** An AdSense banner on a listing's page. Collapses when there's no ad. */
export function ListingBanner() {
  return <AdSenseUnit slot="listing" format="horizontal" testID="listing-ad" />;
}
