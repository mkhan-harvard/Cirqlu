'use client';

import Link from 'next/link';

import {
  ACCOUNT_STATUS_LABELS,
  formatListingPrice,
  ORDER_STATUS_LABELS,
  REPORT_REASONS,
  type AccountStatus,
  type ListingStatus,
  type OrderStatus,
  type PriceUnit,
  type ReportReason,
  type ReportStatus,
} from '@cirqlu/shared';

import { publicImageUrl } from '@/lib/supabase';

import { Badge, type Tone } from './ui';

// Badges ------------------------------------------------------------------------------------

const LISTING_STATUS: Record<ListingStatus, { label: string; tone: Tone }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  active: { label: 'Live', tone: 'success' },
  reserved: { label: 'Reserved', tone: 'brand' },
  sold: { label: 'Sold', tone: 'neutral' },
  archived: { label: 'Archived', tone: 'neutral' },
  removed: { label: 'Taken down', tone: 'danger' },
};

export function ListingStatusBadge({ status }: { status: ListingStatus }) {
  const { label, tone } = LISTING_STATUS[status];
  return <Badge tone={tone}>{label}</Badge>;
}

const ACCOUNT_TONES: Record<AccountStatus, Tone> = {
  active: 'success',
  suspended: 'warning',
  banned: 'danger',
};

export function AccountBadge({
  status,
  deleted = false,
}: {
  status: AccountStatus;
  deleted?: boolean;
}) {
  if (deleted) return <Badge>Deleted</Badge>;
  return <Badge tone={ACCOUNT_TONES[status]}>{ACCOUNT_STATUS_LABELS[status]}</Badge>;
}

const REPORT_TONES: Record<ReportStatus, Tone> = {
  open: 'warning',
  resolved: 'success',
  dismissed: 'neutral',
};

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  return <Badge tone={REPORT_TONES[status]}>{status[0]!.toUpperCase() + status.slice(1)}</Badge>;
}

export function reportReasonLabel(reason: ReportReason): string {
  return REPORT_REASONS.find((item) => item.value === reason)?.label ?? reason;
}

const ORDER_TONES: Record<OrderStatus, Tone> = {
  awaiting_payment: 'neutral',
  paid: 'brand',
  handed_off: 'brand',
  released: 'success',
  disputed: 'warning',
  cancelled: 'neutral',
  refunded: 'neutral',
};

export function OrderStatusBadge({
  status,
  held = false,
}: {
  status: OrderStatus;
  held?: boolean;
}) {
  if (held) return <Badge tone="danger">On hold</Badge>;
  return <Badge tone={ORDER_TONES[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}

// People and listings -------------------------------------------------------------------------

export type PersonSummary = {
  id: string;
  display_name: string;
  username: string | null;
  status: AccountStatus;
  deleted_at: string | null;
};

/** A student's name, linking to their account page, and their status when it isn't active. */
export function PersonLink({ person }: { person: PersonSummary | null }) {
  if (!person) return <span className="text-zinc-500">No one</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Link
        href={{ pathname: '/users', query: { id: person.id } }}
        className="font-medium text-brand-700 hover:underline"
      >
        {person.display_name}
      </Link>
      {person.username ? <span className="text-zinc-500">@{person.username}</span> : null}
      {person.deleted_at || person.status !== 'active' ? (
        <AccountBadge status={person.status} deleted={!!person.deleted_at} />
      ) : null}
    </span>
  );
}

export type ListingSummaryData = {
  id: string;
  title: string;
  status: ListingStatus;
  price_cents: number;
  price_unit: PriceUnit;
  cover_thumb_path: string | null;
  removed_reason?: string | null;
  description?: string | null;
};

export function ListingSummary({ listing }: { listing: ListingSummaryData }) {
  return (
    <div className="flex gap-4" data-testid="listing-summary">
      {listing.cover_thumb_path ? (
        <img
          src={publicImageUrl('listing-media', listing.cover_thumb_path)}
          alt=""
          className="size-20 shrink-0 rounded-lg border border-zinc-200 object-cover"
        />
      ) : (
        <div className="size-20 shrink-0 rounded-lg bg-zinc-100" aria-hidden />
      )}
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-medium text-zinc-900">{listing.title}</p>
          <ListingStatusBadge status={listing.status} />
        </div>
        <p className="text-sm text-zinc-600">
          {formatListingPrice(listing.price_cents, listing.price_unit)}
        </p>
        {listing.description ? (
          <p className="text-sm whitespace-pre-line text-zinc-600">{listing.description}</p>
        ) : null}
        {listing.status === 'removed' && listing.removed_reason ? (
          <p className="text-sm text-red-700">Taken down: {listing.removed_reason}</p>
        ) : null}
      </div>
    </div>
  );
}
