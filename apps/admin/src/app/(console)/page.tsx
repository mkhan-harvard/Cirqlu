'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';

import { formatMoney } from '@cirqlu/shared';

import { HealthCard } from '@/components/health-card';
import { OrdersChart } from '@/components/orders-chart';
import { Badge, Card, ErrorState, Field, Loading, PageHeader, Select, Tabs } from '@/components/ui';
import { fetchCampuses } from '@/features/campuses';
import { fetchMetrics, type Metrics } from '@/features/metrics';
import { formatDay, formatPercent } from '@/lib/format';

const PERIODS = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
] as const;

type Period = (typeof PERIODS)[number]['value'];

export default function DashboardPage() {
  const [campusId, setCampusId] = useState<string>('');
  const [period, setPeriod] = useState<Period>('30');
  const campuses = useQuery({ queryKey: ['campuses'], queryFn: fetchCampuses });
  const metrics = useQuery({
    queryKey: ['metrics', campusId || null, Number(period)],
    queryFn: () => fetchMetrics(campusId || null, Number(period)),
    // A new campus or period keeps the last numbers on screen, dimmed, until it loads.
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <title>Dashboard · Cirqlu console</title>
      <PageHeader
        title="Dashboard"
        description="How Cirqlu is doing, and what's waiting for staff."
      />

      {/* Alerts cover all of Cirqlu, so they sit above the filters. */}
      <HealthCard />

      {/* One row of filters, above everything they scope. */}
      <div className="mb-6 flex flex-wrap items-end gap-4">
        <Tabs label="Period" tabs={[...PERIODS]} value={period} onChange={setPeriod} />
        <div className="w-60">
          <Field label="Campus">
            {(id) => (
              <Select
                id={id}
                value={campusId}
                onChange={(event) => setCampusId(event.target.value)}
                data-testid="campus-filter"
              >
                <option value="">All campuses</option>
                {campuses.data?.map((campus) => (
                  <option key={campus.id} value={campus.id}>
                    {campus.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      </div>

      {metrics.isPending ? (
        <Loading />
      ) : metrics.isError ? (
        <ErrorState error={metrics.error} onRetry={() => void metrics.refetch()} />
      ) : (
        <Overview metrics={metrics.data} dimmed={metrics.isPlaceholderData} />
      )}
    </>
  );
}

function Overview({ metrics, dimmed }: { metrics: Metrics; dimmed: boolean }) {
  const { totals, attention } = metrics;
  return (
    <div className={`space-y-6 transition-opacity ${dimmed ? 'opacity-60' : ''}`}>
      <p className="text-sm text-zinc-500">
        {formatDay(metrics.from)} to {formatDay(metrics.to)} ({metrics.time_zone})
      </p>
      <div className="grid gap-4 lg:grid-cols-[minmax(16rem,1fr)_2fr]">
        <Card testId="gross-sales">
          <p className="text-sm text-zinc-500">Gross sales</p>
          <p className="mt-2 text-5xl font-semibold tracking-tight text-zinc-900">
            {formatMoney(totals.gross_sales_cents)}
          </p>
          <p className="mt-2 text-sm text-zinc-500">
            from {totals.orders} paid {totals.orders === 1 ? 'order' : 'orders'}. Orders refunded in
            full aren&apos;t counted.
          </p>
        </Card>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          <Stat label="Take rate" value={formatPercent(totals.take_rate)} testId="take-rate">
            Fees as a share of sales
          </Stat>
          <Stat label="Buyer Protection fees" value={formatMoney(totals.buyer_fees_cents)} />
          <Stat label="Promotion fees" value={formatMoney(totals.promo_fees_cents)} />
          <Stat label="Refunded" value={formatMoney(totals.refunds_cents)}>
            {totals.refunded_orders} {totals.refunded_orders === 1 ? 'order' : 'orders'}
          </Stat>
          <Stat label="New students" value={totals.new_users.toLocaleString('en-US')} />
          <Stat label="Live listings" value={totals.active_listings.toLocaleString('en-US')}>
            Right now
          </Stat>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <Card>
          <OrdersChart daily={metrics.daily} />
        </Card>
        <Card title="Waiting for staff" testId="attention">
          <ul className="divide-y divide-zinc-100">
            <Waiting href="/reports" label="Open reports" count={attention.open_reports} />
            <Waiting href="/listings" label="Flagged listings" count={attention.flagged_listings} />
            <Waiting href="/orders" label="Open disputes" count={attention.open_disputes} />
            <Waiting href="/orders" label="Orders on hold" count={attention.held_handoffs} />
          </ul>
        </Card>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  children,
  testId,
}: {
  label: string;
  value: string;
  children?: ReactNode;
  testId?: string;
}) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4" data-testid={testId}>
      <p className="text-sm text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-zinc-900">{value}</p>
      {children ? <p className="mt-1 text-xs text-zinc-500">{children}</p> : null}
    </div>
  );
}

function Waiting({
  href,
  label,
  count,
}: {
  href: '/reports' | '/listings' | '/orders';
  label: string;
  count: number;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex items-center justify-between py-3 text-sm hover:text-brand-700"
      >
        <span>{label}</span>
        <span className="flex items-center gap-2">
          <span className="font-semibold tabular-nums">{count}</span>
          {count > 0 ? <Badge tone="warning">Waiting</Badge> : <Badge tone="success">Clear</Badge>}
        </span>
      </Link>
    </li>
  );
}
