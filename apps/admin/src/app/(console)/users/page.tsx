'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type ReactNode } from 'react';

import { formatListingPrice } from '@cirqlu/shared';

import {
  AccountBadge,
  ListingStatusBadge,
  ReportStatusBadge,
  reportReasonLabel,
} from '@/components/records';
import {
  ActionForm,
  Badge,
  Card,
  Details,
  EmptyState,
  ErrorState,
  Input,
  Loading,
  PageHeader,
} from '@/components/ui';
import {
  ACTION_LABELS,
  fetchActions,
  fetchUserListings,
  setAccountStatus,
} from '@/features/moderation';
import { fetchReportsAbout, fetchUser, searchUsers, type StaffUser } from '@/features/users';
import { useStaff } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { useRefreshAll } from '@/lib/refresh';

export default function UsersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Users />
    </Suspense>
  );
}

function Users() {
  const selectedId = useSearchParams().get('id');
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  // Searches once typing pauses, not on every key.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const results = useQuery({
    queryKey: ['users', search],
    queryFn: () => searchUsers(search),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <title>Accounts · Cirqlu console</title>
      <PageHeader
        title="Accounts"
        description="Find a student by email, name or username to see their listings, reports and history."
      />
      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <div className="space-y-3">
          <Input
            type="search"
            aria-label="Search accounts"
            placeholder="Email, name or username"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            data-testid="user-search"
          />
          {results.isPending ? (
            <Loading />
          ) : results.isError ? (
            <ErrorState error={results.error} onRetry={() => void results.refetch()} />
          ) : results.data.length === 0 ? (
            <EmptyState title="No accounts match">Try part of their email or name.</EmptyState>
          ) : (
            <ul
              className={`space-y-2 transition-opacity ${results.isPlaceholderData ? 'opacity-60' : ''}`}
              data-testid="user-list"
            >
              {results.data.map((user) => (
                <li key={user.id}>
                  <UserRow user={user} selected={user.id === selectedId} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          {selectedId ? (
            <UserDetail id={selectedId} />
          ) : (
            <EmptyState title="Pick an account">
              Its details and what you can do show here.
            </EmptyState>
          )}
        </div>
      </div>
    </>
  );
}

function UserRow({ user, selected }: { user: StaffUser; selected: boolean }) {
  return (
    <Link
      href={{ pathname: '/users', query: { id: user.id } }}
      aria-current={selected ? 'true' : undefined}
      className={`block rounded-xl border bg-white p-4 text-sm transition-colors ${
        selected
          ? 'border-brand-600 ring-1 ring-brand-600'
          : 'border-zinc-200 hover:border-zinc-300'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-medium text-zinc-900">{user.display_name}</span>
        <AccountBadge status={user.status} deleted={!!user.deleted_at} />
      </div>
      <p className="mt-1 truncate text-zinc-600">{user.email}</p>
      <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-zinc-500">
        <span>{user.campus_name ?? 'No campus'}</span>
        {user.role !== 'user' ? <span className="capitalize">{user.role}</span> : null}
        {user.open_reports > 0 ? (
          <span className="text-amber-800">
            {user.open_reports} open {user.open_reports === 1 ? 'report' : 'reports'}
          </span>
        ) : null}
      </p>
    </Link>
  );
}

function UserDetail({ id }: { id: string }) {
  const user = useQuery({ queryKey: ['user', id], queryFn: () => fetchUser(id) });

  if (user.isPending) return <Loading />;
  if (user.isError) return <ErrorState error={user.error} onRetry={() => void user.refetch()} />;
  const data = user.data;
  if (!data) return <EmptyState title="Account not found" />;

  const rating =
    data.rating_count > 0
      ? `${Number(data.rating_avg).toFixed(1)} from ${data.rating_count} ${
          data.rating_count === 1 ? 'review' : 'reviews'
        }`
      : 'No reviews yet';

  return (
    <div className="space-y-4" data-testid="user-detail">
      <Card
        title={data.display_name}
        actions={
          <span className="flex gap-2">
            {data.role !== 'user' ? <Badge tone="brand">{data.role}</Badge> : null}
            <AccountBadge status={data.status} deleted={!!data.deleted_at} />
          </span>
        }
      >
        <Details
          items={[
            ['Email', data.email],
            ['Username', data.username ? `@${data.username}` : null],
            ['Campus', data.campus_name],
            ['Joined', formatDateTime(data.created_at)],
            ['Sales', String(data.sales_count)],
            ['Rating', rating],
            ...(data.deleted_at
              ? ([['Deleted', formatDateTime(data.deleted_at)]] as [string, ReactNode][])
              : []),
          ]}
        />
      </Card>

      <AccountActions user={data} />
      <UserListings userId={id} />
      <ReportsAbout userId={id} />
      <History userId={id} />
    </div>
  );
}

function AccountActions({ user }: { user: StaffUser }) {
  const staff = useStaff();
  const refresh = useRefreshAll();
  const admin = staff.role === 'admin';

  let reason: string | null = null;
  if (user.deleted_at) reason = 'This account was deleted.';
  else if (user.id === staff.userId)
    reason = 'This is your account. Another staff member can change it.';
  else if (user.role !== 'user' && !admin) reason = 'Only admins can change staff accounts.';
  else if (user.status === 'banned' && !admin) reason = 'Only admins can lift a ban.';
  if (reason) {
    return (
      <Card title="What to do">
        <p className="text-sm text-zinc-500">{reason}</p>
      </Card>
    );
  }

  return (
    <Card title="What to do">
      <div className="space-y-6 [&>*+*]:border-t [&>*+*]:border-zinc-100 [&>*+*]:pt-6">
        {/* Keyed, so the reactivate form doesn't inherit the suspend form's state. */}
        {user.status === 'active' ? (
          <ActionForm
            key="suspend"
            title="Suspend"
            description="They can still read their messages and finish paid orders, but can't post, chat or buy. Their live listings come down until you reactivate the account."
            noteLabel="Reason they see"
            submitLabel="Suspend account"
            variant="danger"
            testId="suspend-account"
            onSubmit={async (note) => {
              await setAccountStatus(user.id, 'suspended', note);
              await refresh();
            }}
          />
        ) : (
          <ActionForm
            key="reactivate"
            title="Reactivate"
            description="They can use Cirqlu again, and the listings that came down with the account go back up."
            noteLabel="Note for the record (optional)"
            noteRequired={false}
            submitLabel="Reactivate account"
            variant="secondary"
            testId="reactivate-account"
            onSubmit={async (note) => {
              await setAccountStatus(user.id, 'active', note);
              await refresh();
            }}
          />
        )}
        {admin && user.status !== 'banned' ? (
          <ActionForm
            title="Ban"
            description="They're signed out everywhere and can't sign back in or sign up again with the same email."
            noteLabel="Reason they see"
            submitLabel="Ban account"
            variant="danger"
            testId="ban-account"
            onSubmit={async (note) => {
              await setAccountStatus(user.id, 'banned', note);
              await refresh();
            }}
          />
        ) : null}
      </div>
    </Card>
  );
}

function UserListings({ userId }: { userId: string }) {
  const listings = useQuery({
    queryKey: ['user-listings', userId],
    queryFn: () => fetchUserListings(userId),
  });
  return (
    <Card title="Listings">
      {listings.isPending ? (
        <Loading />
      ) : listings.isError ? (
        <ErrorState error={listings.error} onRetry={() => void listings.refetch()} />
      ) : listings.data.length === 0 ? (
        <p className="text-sm text-zinc-500">No listings.</p>
      ) : (
        <ul className="divide-y divide-zinc-100 text-sm">
          {listings.data.map((listing) => (
            <li key={listing.id} className="flex items-center justify-between gap-4 py-2.5">
              <span className="min-w-0">
                <span className="block truncate font-medium text-zinc-900">{listing.title}</span>
                <span className="text-zinc-500">
                  {formatListingPrice(listing.price_cents, listing.price_unit)}
                  {listing.removed_reason ? ` · Taken down: ${listing.removed_reason}` : ''}
                </span>
              </span>
              <ListingStatusBadge status={listing.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ReportsAbout({ userId }: { userId: string }) {
  const reports = useQuery({
    queryKey: ['reports-about', userId],
    queryFn: () => fetchReportsAbout(userId),
  });
  return (
    <Card title="Reports about them">
      {reports.isPending ? (
        <Loading />
      ) : reports.isError ? (
        <ErrorState error={reports.error} onRetry={() => void reports.refetch()} />
      ) : reports.data.length === 0 ? (
        <p className="text-sm text-zinc-500">No one has reported them.</p>
      ) : (
        <ul className="divide-y divide-zinc-100 text-sm">
          {reports.data.map((report) => (
            <li key={report.id}>
              <Link
                href={{ pathname: '/reports', query: { id: report.id } }}
                className="flex items-center justify-between gap-4 py-2.5 hover:text-brand-700"
              >
                <span className="min-w-0">
                  <span className="block font-medium">{reportReasonLabel(report.reason)}</span>
                  <span className="text-zinc-500">{formatDateTime(report.created_at)}</span>
                </span>
                <ReportStatusBadge status={report.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function History({ userId }: { userId: string }) {
  const actions = useQuery({
    queryKey: ['actions', { userId }],
    queryFn: () => fetchActions({ userId, limit: 50 }),
  });
  return (
    <Card title="What staff did">
      {actions.isPending ? (
        <Loading />
      ) : actions.isError ? (
        <ErrorState error={actions.error} onRetry={() => void actions.refetch()} />
      ) : actions.data.length === 0 ? (
        <p className="text-sm text-zinc-500">Nothing yet.</p>
      ) : (
        <ol className="divide-y divide-zinc-100 text-sm" data-testid="user-history">
          {actions.data.map((action) => (
            <li key={action.id} className="py-2.5">
              <p className="font-medium text-zinc-900">
                {ACTION_LABELS[action.action] ?? action.action}
              </p>
              {action.reason ? <p className="text-zinc-700">{action.reason}</p> : null}
              <p className="text-xs text-zinc-500">
                {action.actor?.display_name ?? 'Cirqlu'} · {formatDateTime(action.created_at)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
