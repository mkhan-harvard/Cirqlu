'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { ListingSummary, PersonLink } from '@/components/records';
import {
  ActionForm,
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
  Tabs,
} from '@/components/ui';
import {
  fetchFlags,
  fetchRemovedListings,
  moderateListing,
  type Flag,
  type ModeratedListing,
} from '@/features/moderation';
import { formatDateTime } from '@/lib/format';
import { useRefreshAll } from '@/lib/refresh';

type View = 'open' | 'cleared' | 'removed' | 'taken_down';

const VIEWS: { value: View; label: string }[] = [
  { value: 'open', label: 'Waiting' },
  { value: 'cleared', label: 'Cleared' },
  { value: 'removed', label: 'Flagged and taken down' },
  { value: 'taken_down', label: 'All taken down' },
];

export default function ListingsPage() {
  const [view, setView] = useState<View>('open');

  return (
    <>
      <title>Flagged listings · Cirqlu console</title>
      <PageHeader
        title="Flagged listings"
        description="Listings whose words matched the prohibited list, and every listing staff took down."
      />
      <div className="space-y-4">
        <Tabs label="Show listings" tabs={VIEWS} value={view} onChange={setView} />
        {view === 'taken_down' ? <TakenDown /> : <Flags status={view} />}
      </div>
    </>
  );
}

function Flags({ status }: { status: Exclude<View, 'taken_down'> }) {
  const flags = useQuery({ queryKey: ['flags', status], queryFn: () => fetchFlags(status) });
  if (flags.isPending) return <Loading />;
  if (flags.isError) return <ErrorState error={flags.error} onRetry={() => void flags.refetch()} />;
  if (flags.data.length === 0) {
    return (
      <EmptyState title={status === 'open' ? 'Nothing waiting' : 'Nothing here yet'}>
        {status === 'open'
          ? 'When a new listing matches the prohibited list, it shows up here.'
          : null}
      </EmptyState>
    );
  }
  return (
    <ul className="space-y-4" data-testid="flag-list">
      {flags.data.map((flag) => (
        <li key={flag.id}>
          <FlagCard flag={flag} />
        </li>
      ))}
    </ul>
  );
}

function FlagCard({ flag }: { flag: Flag }) {
  const refresh = useRefreshAll();
  const listing = flag.listing;
  if (!listing) return null;
  const waiting = flag.status === 'open';

  return (
    <Card testId="flag">
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <ListingSummary listing={listing} />
          <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-zinc-500">Seller</dt>
            <dd>
              <PersonLink person={listing.seller} />
            </dd>
            <dt className="text-zinc-500">Matched</dt>
            <dd className="flex flex-wrap gap-1.5">
              {flag.categories.map((category) => (
                <Badge key={category} tone="warning">
                  {category.replaceAll('_', ' ')}
                </Badge>
              ))}
              {flag.matches.map((term) => (
                <code
                  key={term}
                  className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-800"
                >
                  {term}
                </code>
              ))}
            </dd>
            <dt className="text-zinc-500">Flagged</dt>
            <dd>{formatDateTime(flag.created_at)}</dd>
            {flag.reviewed_at ? (
              <>
                <dt className="text-zinc-500">Reviewed</dt>
                <dd>{formatDateTime(flag.reviewed_at)}</dd>
              </>
            ) : null}
          </dl>
        </div>
        {waiting ? (
          <div className="space-y-6 border-zinc-100 lg:border-l lg:pl-6 [&>*+*]:border-t [&>*+*]:border-zinc-100 [&>*+*]:pt-6">
            {listing.status !== 'removed' ? (
              <ActionForm
                title="Take it down"
                description="Hidden from everyone but the seller, and the seller is told why."
                noteLabel="Reason the seller sees"
                submitLabel="Take down listing"
                variant="danger"
                testId="take-down-flagged"
                onSubmit={async (note) => {
                  await moderateListing(listing.id, 'remove', note);
                  await refresh();
                }}
              />
            ) : null}
            <ActionForm
              title="It's fine"
              description="Clears the flag. The listing stays up."
              noteLabel="Note for the record (optional)"
              noteRequired={false}
              submitLabel="Clear flag"
              variant="secondary"
              testId="clear-flag"
              onSubmit={async (note) => {
                await moderateListing(listing.id, 'clear_flag', note);
                await refresh();
              }}
            />
          </div>
        ) : null}
      </div>
    </Card>
  );
}

function TakenDown() {
  const listings = useQuery({ queryKey: ['removed-listings'], queryFn: fetchRemovedListings });
  if (listings.isPending) return <Loading />;
  if (listings.isError) {
    return <ErrorState error={listings.error} onRetry={() => void listings.refetch()} />;
  }
  if (listings.data.length === 0) return <EmptyState title="No listings taken down" />;
  return (
    <ul className="space-y-4" data-testid="removed-list">
      {listings.data.map((listing) => (
        <li key={listing.id}>
          <RemovedCard listing={listing} />
        </li>
      ))}
    </ul>
  );
}

function RemovedCard({ listing }: { listing: ModeratedListing }) {
  const refresh = useRefreshAll();
  const sellerActive = listing.seller?.status === 'active' && !listing.seller.deleted_at;
  return (
    <Card testId="removed-listing">
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-4">
          <ListingSummary listing={listing} />
          <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-zinc-500">Seller</dt>
            <dd>
              <PersonLink person={listing.seller} />
            </dd>
            <dt className="text-zinc-500">Taken down</dt>
            <dd>{formatDateTime(listing.removed_at)}</dd>
          </dl>
        </div>
        <div className="border-zinc-100 lg:border-l lg:pl-6">
          {sellerActive ? (
            <ActionForm
              title="Put it back"
              description="It goes back to how it was, and the seller is told."
              noteLabel="Note for the record (optional)"
              noteRequired={false}
              submitLabel="Restore listing"
              variant="secondary"
              testId="restore-listing"
              onSubmit={async (note) => {
                await moderateListing(listing.id, 'restore', note);
                await refresh();
              }}
            />
          ) : (
            <p className="text-sm text-zinc-500">
              The seller&apos;s account isn&apos;t active, so this listing can&apos;t go back up.
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
