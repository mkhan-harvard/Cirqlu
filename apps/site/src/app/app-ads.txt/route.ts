import { siteConfig } from '@/lib/config';

// Written to out/app-ads.txt at build time. AdMob reads it from the developer website listed
// in the App Store and Google Play to check who may sell ads in the app.
export const dynamic = 'force-static';

/** Google's certification authority id, the same for every AdMob publisher. */
const GOOGLE_CERT_ID = 'f08c47fec0942fa0';

export function GET() {
  const id = siteConfig.admobPublisherId;
  const body = id
    ? `google.com, ${id}, DIRECT, ${GOOGLE_CERT_ID}\n`
    : '# Set SITE_ADMOB_PUBLISHER_ID when building the site to publish the AdMob line.\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
