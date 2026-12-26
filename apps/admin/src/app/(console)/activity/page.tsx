'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';

import { Card, EmptyState, ErrorState, Loading, PageHeader } from '@/components/ui';
import { ACTION_LABELS, fetchActions, type ModerationAction } from '@/features/moderation';
import { formatDateTime } from '@/lib/format';

export default function ActivityPage() {
  const actions = useQuery({ queryKey: ['actions', 'all'], queryFn: () => fetchActions({}) });

  return (
    <>
      <title>Activity · Cirqlu console</title>
      <PageHeader
        title="Activity"
        description="Everything staff did, newest first: the last 100 actions. It can't be edited."
      />
      {actions.isPending ? (
        <Loading />
      ) : actions.isError ? (
        <ErrorState error={actions.error} onRetry={() => void actions.refetch()} />
      ) : actions.data.length === 0 ? (
        <EmptyState title="Nothing yet">Staff actions show up here.</EmptyState>
      ) : (
        <Card>
          <table className="w-full text-sm" data-testid="activity">
            <thead className="text-left text-zinc-500">
              <tr>
                <th className="pb-2 font-medium">When</th>
                <th className="pb-2 font-medium">Who</th>
                <th className="pb-2 font-medium">What</th>
                <th className="pb-2 font-medium">Why</th>
              </tr>
            </thead>
            <tbody>
              {actions.data.map((action) => (
                <tr key={action.id} className="border-t border-zinc-100 align-top">
                  <td className="py-2 pr-4 whitespace-nowrap text-zinc-500 tabular-nums">
                    {formatDateTime(action.created_at)}
                  </td>
                  <td className="py-2 pr-4">{action.actor?.display_name ?? 'Cirqlu'}</td>
                  <td className="py-2 pr-4">
                    <p className="font-medium text-zinc-900">
                      {ACTION_LABELS[action.action] ?? action.action}
                    </p>
                    <Subject action={action} />
                  </td>
                  <td className="py-2 text-zinc-700">{action.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}

/** Links to what the action was about: the account, the order or the report. */
function Subject({ action }: { action: ModerationAction }) {
  const links = [];
  if (action.target) {
    links.push(
      <Link
        key="user"
        href={{ pathname: '/users', query: { id: action.target.id } }}
        className="text-brand-700 hover:underline"
      >
        {action.target.display_name}
      </Link>,
    );
  }
  if (action.order_id) {
    links.push(
      <Link
        key="order"
        href={{ pathname: '/orders', query: { view: 'recent', id: action.order_id } }}
        className="text-brand-700 hover:underline"
      >
        Order
      </Link>,
    );
  }
  if (action.report_id) {
    links.push(
      <Link
        key="report"
        href={{ pathname: '/reports', query: { id: action.report_id } }}
        className="text-brand-700 hover:underline"
      >
        Report
      </Link>,
    );
  }
  if (links.length === 0) return null;
  return <p className="flex flex-wrap gap-x-3 text-xs">{links}</p>;
}
