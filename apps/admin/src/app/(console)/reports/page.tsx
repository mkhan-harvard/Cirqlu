'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type ReactNode } from 'react';

import { friendlyError, type ReportStatus } from '@cirqlu/shared';

import { ChatLog } from '@/components/chat-log';
import {
  ListingSummary,
  PersonLink,
  ReportStatusBadge,
  reportReasonLabel,
} from '@/components/records';
import {
  ActionForm,
  Button,
  Card,
  Details,
  EmptyState,
  ErrorState,
  Field,
  Loading,
  PageHeader,
  Tabs,
  Textarea,
} from '@/components/ui';
import {
  closeReport,
  fetchReport,
  fetchReports,
  moderateListing,
  removeMessage,
  setAccountStatus,
  type Report,
} from '@/features/moderation';
import { useStaff } from '@/lib/auth';
import { excerpt, formatDateTime } from '@/lib/format';
import { useRefreshAll } from '@/lib/refresh';

export default function ReportsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Reports />
    </Suspense>
  );
}

const VIEWS: { value: ReportStatus; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
];

function Reports() {
  const selectedId = useSearchParams().get('id');
  const [status, setStatus] = useState<ReportStatus>('open');
  const reports = useQuery({
    queryKey: ['reports', status],
    queryFn: () => fetchReports(status),
  });

  return (
    <>
      <title>Reports · Cirqlu console</title>
      <PageHeader
        title="Reports"
        description="What students reported: listings, messages and people. Oldest first."
      />
      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <div className="space-y-3">
          <Tabs label="Show reports" tabs={VIEWS} value={status} onChange={setStatus} />
          {reports.isPending ? (
            <Loading />
          ) : reports.isError ? (
            <ErrorState error={reports.error} onRetry={() => void reports.refetch()} />
          ) : reports.data.length === 0 ? (
            <EmptyState title={status === 'open' ? 'No open reports' : 'Nothing here yet'}>
              {status === 'open' ? 'New reports show up here.' : null}
            </EmptyState>
          ) : (
            <ul className="space-y-2" data-testid="report-list">
              {reports.data.map((report) => (
                <li key={report.id}>
                  <ReportRow report={report} selected={report.id === selectedId} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          {selectedId ? (
            <ReportDetail id={selectedId} />
          ) : (
            <EmptyState title="Pick a report">
              Its details and what you can do show here.
            </EmptyState>
          )}
        </div>
      </div>
    </>
  );
}

function reportTarget(report: Report): string {
  if (report.message) return 'Message';
  if (report.listing) return 'Listing';
  if (report.conversation_id) return 'Chat';
  return 'Account';
}

function ReportRow({ report, selected }: { report: Report; selected: boolean }) {
  return (
    <Link
      href={{ pathname: '/reports', query: { id: report.id } }}
      aria-current={selected ? 'true' : undefined}
      className={`block rounded-xl border bg-white p-4 text-sm transition-colors ${
        selected
          ? 'border-brand-600 ring-1 ring-brand-600'
          : 'border-zinc-200 hover:border-zinc-300'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-zinc-900">{reportReasonLabel(report.reason)}</span>
        <span className="text-xs text-zinc-500">{reportTarget(report)}</span>
      </div>
      <p className="mt-1 text-zinc-600">
        {report.listing?.title ||
          excerpt(report.message?.body, 60) ||
          report.reported?.display_name ||
          ''}
      </p>
      <p className="mt-1 text-xs text-zinc-500">{formatDateTime(report.created_at)}</p>
    </Link>
  );
}

function ReportDetail({ id }: { id: string }) {
  const staff = useStaff();
  const refresh = useRefreshAll();
  const report = useQuery({ queryKey: ['report', id], queryFn: () => fetchReport(id) });

  if (report.isPending) return <Loading />;
  if (report.isError)
    return <ErrorState error={report.error} onRetry={() => void report.refetch()} />;
  const data = report.data;
  if (!data) return <EmptyState title="Report not found" />;

  const open = data.status === 'open';
  const { listing, message, reported } = data;
  const names: Record<string, string> = {};
  if (data.reporter) names[data.reporter.id] = data.reporter.display_name;
  if (reported) names[reported.id] = reported.display_name;
  const conversationId = message?.conversation_id ?? data.conversation_id;

  return (
    <div className="space-y-4" data-testid="report-detail">
      <Card
        title={reportReasonLabel(data.reason)}
        actions={<ReportStatusBadge status={data.status} />}
      >
        <Details
          items={[
            ['Reported by', <PersonLink key="reporter" person={data.reporter} />],
            ['About', <PersonLink key="reported" person={reported} />],
            ['When', formatDateTime(data.created_at)],
            ['What they said', data.details || <span className="text-zinc-500">Nothing</span>],
            ...(!open
              ? ([
                  ['Closed', formatDateTime(data.resolved_at)],
                  ['Note', data.resolution_note || <span className="text-zinc-500">None</span>],
                ] as [string, ReactNode][])
              : []),
          ]}
        />
      </Card>

      {listing ? (
        <Card title="The listing">
          <ListingSummary listing={listing} />
        </Card>
      ) : null}

      {conversationId ? (
        <Card title={message ? 'The message, in its chat' : 'The chat'}>
          <ChatLog
            conversationId={conversationId}
            upTo={message?.created_at}
            highlightId={message?.id}
            names={names}
          />
        </Card>
      ) : null}

      {open ? (
        <Card title="What to do">
          <div className="space-y-6 divide-y divide-zinc-100 [&>*+*]:pt-6">
            {listing && listing.status !== 'removed' ? (
              <ActionForm
                title="Take the listing down"
                description="It's hidden from everyone but the seller, its unpaid orders and offers end, and the seller is told why. Reports about it are resolved."
                noteLabel="Reason the seller sees"
                notePlaceholder="Selling prescription drugs isn't allowed on Cirqlu."
                submitLabel="Take down listing"
                variant="danger"
                testId="take-down-listing"
                onSubmit={async (note) => {
                  await moderateListing(listing.id, 'remove', note, data.id);
                  await refresh();
                }}
              />
            ) : null}
            {message && (message.kind === 'text' || message.kind === 'image') ? (
              <ActionForm
                title="Remove the message"
                description="Both people see that Cirqlu removed it. The moderation log keeps what it said."
                noteLabel="Note for the record"
                submitLabel="Remove message"
                variant="danger"
                testId="remove-message"
                onSubmit={async (note) => {
                  await removeMessage(message.id, note, data.id);
                  await refresh();
                }}
              />
            ) : null}
            {reported && reported.status === 'active' && !reported.deleted_at ? (
              <ActionForm
                title={`Suspend ${reported.display_name}`}
                description="They can still read their messages and finish paid orders, but can't post, chat or buy. Their live listings come down until you reactivate the account."
                noteLabel="Reason they see"
                submitLabel="Suspend account"
                variant="danger"
                testId="suspend-account"
                onSubmit={async (note) => {
                  await setAccountStatus(reported.id, 'suspended', note, data.id);
                  await refresh();
                }}
              />
            ) : null}
            {staff.role === 'admin' &&
            reported &&
            reported.status !== 'banned' &&
            !reported.deleted_at ? (
              <ActionForm
                title={`Ban ${reported.display_name}`}
                description="They're signed out everywhere and can't sign back in or sign up again with the same email."
                noteLabel="Reason they see"
                submitLabel="Ban account"
                variant="danger"
                testId="ban-account"
                onSubmit={async (note) => {
                  await setAccountStatus(reported.id, 'banned', note, data.id);
                  await refresh();
                }}
              />
            ) : null}
            <CloseReport
              onClose={async (status, note) => {
                await closeReport(data.id, status, note);
                await refresh();
              }}
            />
          </div>
        </Card>
      ) : null}
    </div>
  );
}

/** Closes a report without acting on it: handled another way, or nothing wrong. */
function CloseReport({
  onClose,
}: {
  onClose: (status: 'resolved' | 'dismissed', note: string) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'resolved' | 'dismissed' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function close(status: 'resolved' | 'dismissed') {
    setError(null);
    setBusy(status);
    try {
      await onClose(status, note.trim());
      setNote('');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3" data-testid="close-report">
      <div>
        <h3 className="text-sm font-semibold text-zinc-900">Close without acting</h3>
        <p className="mt-0.5 text-sm text-zinc-500">
          Resolve it if you handled it another way, such as by email. Dismiss it if nothing&apos;s
          wrong. The reporter is thanked only when it&apos;s resolved.
        </p>
      </div>
      <Field label="Note for the record (the reporter doesn't see it)">
        {(fieldId) => (
          <Textarea
            id={fieldId}
            value={note}
            maxLength={1000}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          loading={busy === 'resolved'}
          disabled={!!busy}
          onClick={() => void close('resolved')}
        >
          Resolve
        </Button>
        <Button
          loading={busy === 'dismissed'}
          disabled={!!busy}
          onClick={() => void close('dismissed')}
        >
          Dismiss
        </Button>
      </div>
    </div>
  );
}
