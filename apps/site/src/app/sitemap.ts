import type { MetadataRoute } from 'next';

import { siteConfig } from '@/lib/config';
import { POLICIES, policyPath } from '@/lib/policies';

export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ['/', '/support/', ...POLICIES.map((p) => policyPath(p.slug))];
  return paths.map((path) => ({ url: `${siteConfig.siteUrl}${path}` }));
}
