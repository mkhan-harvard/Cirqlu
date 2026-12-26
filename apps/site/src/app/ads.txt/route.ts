import { siteConfig } from '@/lib/config';

// Written to out/ads.txt at build time. AdSense reads it from this domain to check who may
// sell the ads on Cirqlu's website, the web app included when it's on a subdomain.
export const dynamic = 'force-static';

/** Google's certification authority id, the same for every Google publisher. */
const GOOGLE_CERT_ID = 'f08c47fec0942fa0';

export function GET() {
  const id = siteConfig.adsensePublisherId;
  const body = id
    ? `google.com, ${id}, DIRECT, ${GOOGLE_CERT_ID}\n`
    : '# Set SITE_ADSENSE_PUBLISHER_ID when building the site to publish the AdSense line.\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
