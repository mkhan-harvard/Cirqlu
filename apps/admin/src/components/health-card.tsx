'use client';

import { useQuery } from '@tanstack/react-query';

import { Badge, Card, ErrorState, Notice } from '@/components/ui';
import { checksStopped, fetchHealth, type HealthAlert } from '@/features/health';
import { formatDateTime, timeAgo } from '@/lib/format';

/**
 * Open alerts from the health checks, which pg_cron runs every 5 minutes. They cover all of
 * Cirqlu, so the dashboard shows them above its campus filter. The same alerts go to the
 * team's chat when a webhook is set up (docs/launch/operations.md).
 */
export function HealthCard() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    // Stays current on a console left open.
    refetchInterval: 60_000,
  });

  if (health.isPending) return null;
  if (health.isError) {
    return (
      <Card title="System health" testId="health" className="mb-6">
        <ErrorState error={health.error} onRetry={() => void health.refetch()} />
      </Card>
    );
  }

  const { alerts, checked_at: checkedAt } = health.data;
  return (
    <Card
      title="System health"
      testId="health"
      className="mb-6"
      actions={
        checkedAt ? (
          <p className="text-sm text-zinc-500">Checked {timeAgo(checkedAt)}</p>
        ) : undefined
      }
    >
      {checksStopped(checkedAt) ? (
        <div className="mb-4">
          <Notice
            tone="danger"
            title={
              checkedAt ? 'The health checks have stopped' : "The health checks haven't run yet"
            }
          >
            They run every 5 minutes from pg_cron. Until they run again, this card is out of date
            and no alerts go out. docs/launch/operations.md says where to look.
          </Notice>
        </div>
      ) : null}
      {alerts.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-zinc-700">
          <Badge tone="success">All clear</Badge>
          Every check passed.
        </p>
      ) : (
        <ul className="divide-y divide-zinc-100" aria-label="Open alerts">
          {alerts.map((alert) => (
            <AlertRow key={alert.key} alert={alert} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function AlertRow({ alert }: { alert: HealthAlert }) {
  return (
    <li className="flex gap-3 py-3 first:pt-0 last:pb-0" data-testid="health-alert">
      <div className="w-16 shrink-0 pt-0.5">
        {alert.severity === 'critical' ? (
          <Badge tone="danger">Critical</Badge>
        ) : (
          <Badge tone="warning">Warning</Badge>
        )}
      </div>
      <div className="min-w-0">
        <p className="font-medium text-zinc-900">{alert.title}</p>
        <p className="mt-1 text-sm break-words text-zinc-600">{alert.detail}</p>
        <p className="mt-1 text-xs text-zinc-500">Open since {formatDateTime(alert.opened_at)}</p>
      </div>
    </li>
  );
}
