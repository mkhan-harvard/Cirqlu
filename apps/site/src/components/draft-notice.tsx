import { siteConfig } from '@/lib/config';

/** Preview builds fill the policies with placeholders; say so, so nobody mistakes them. */
export function DraftNotice() {
  const isDraft =
    siteConfig.company.startsWith('[') ||
    siteConfig.address.startsWith('[') ||
    siteConfig.effectiveDate.startsWith('[') ||
    siteConfig.governingState.startsWith('[');
  if (!isDraft) return null;
  return (
    <p className="draft-notice" role="note">
      Draft: this page is a preview and isn&apos;t in effect yet.
    </p>
  );
}
