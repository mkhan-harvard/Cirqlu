import type { Enums } from './db';

export type AccountStatus = Enums<'account_status'>;
export type AppRole = Enums<'app_role'>;
export type ReportStatus = Enums<'report_status'>;

/** How an admin settles a disputed order (the admin function's resolve-dispute). */
export type DisputeResolution = 'refund' | 'partial_refund' | 'release';

/** Cirqlu's decision on a disputed order, as the buyer, the seller and staff see it. */
export const DISPUTE_RESOLUTION_LABELS: Record<DisputeResolution, string> = {
  refund: 'Refunded in full',
  partial_refund: 'Partly refunded',
  release: 'Paid to the seller',
};

export const ACCOUNT_STATUS_LABELS: Record<AccountStatus, string> = {
  active: 'Active',
  suspended: 'Suspended',
  banned: 'Banned',
};
