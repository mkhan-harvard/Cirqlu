import type { ListingStatus } from '@cirqlu/shared';

import { Badge } from '@/components/ui';

const labels: Record<
  Exclude<ListingStatus, 'active'>,
  { label: string; tone: 'neutral' | 'warning' | 'success' | 'danger' }
> = {
  draft: { label: 'Draft', tone: 'neutral' },
  reserved: { label: 'Reserved', tone: 'warning' },
  sold: { label: 'Sold', tone: 'success' },
  archived: { label: 'Archived', tone: 'neutral' },
  removed: { label: 'Taken down', tone: 'danger' },
};

/** Nothing for live listings; a badge for every other status. */
export function StatusBadge({ status }: { status: ListingStatus }) {
  if (status === 'active') return null;
  const { label, tone } = labels[status];
  return <Badge label={label} tone={tone} />;
}
