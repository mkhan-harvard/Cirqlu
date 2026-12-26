'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import {
  buyerFeeCents,
  centsToInput,
  formatMoney,
  friendlyError,
  parseDollarsToCents,
} from '@cirqlu/shared';

import {
  Badge,
  Button,
  Card,
  Details,
  ErrorState,
  Field,
  Input,
  Loading,
  Notice,
  PageHeader,
  Select,
  Textarea,
} from '@/components/ui';
import {
  fetchCampuses,
  fetchCurrentFees,
  saveCampus,
  setFees,
  type Campus,
  type FeeSchedule,
} from '@/features/campuses';
import { useStaff } from '@/lib/auth';
import { bpsToPercent, formatDateTime, percentToBps } from '@/lib/format';
import { useRefreshAll } from '@/lib/refresh';

/** What checkout charges on a campus that has no fee schedule (see private.fee_terms). */
const DEFAULT_FEES = {
  buyer_fee_bps: 500,
  buyer_fee_fixed_cents: 99,
  promo_fee_bps: 800,
  protection_hours: 48,
} as const;

type Fees = Pick<
  FeeSchedule,
  'buyer_fee_bps' | 'buyer_fee_fixed_cents' | 'promo_fee_bps' | 'protection_hours'
>;

export default function SettingsPage() {
  const staff = useStaff();
  const admin = staff.role === 'admin';
  const [adding, setAdding] = useState(false);
  const campuses = useQuery({ queryKey: ['campuses'], queryFn: fetchCampuses });
  const fees = useQuery({ queryKey: ['fees'], queryFn: fetchCurrentFees });

  return (
    <>
      <title>Campuses and fees · Cirqlu console</title>
      <PageHeader
        title="Campuses and fees"
        description="Which schools can sign up, and what Cirqlu charges on each campus."
        actions={
          admin && !adding ? (
            <Button variant="primary" onClick={() => setAdding(true)}>
              Add a campus
            </Button>
          ) : null
        }
      />
      {!admin ? (
        <div className="mb-4">
          <Notice title="Only admins can change these">You can see them as a moderator.</Notice>
        </div>
      ) : null}
      {adding ? (
        <div className="mb-6">
          <Card title="New campus">
            <CampusForm campus={null} onDone={() => setAdding(false)} />
          </Card>
        </div>
      ) : null}
      {campuses.isPending || fees.isPending ? (
        <Loading />
      ) : campuses.isError || fees.isError ? (
        <ErrorState
          error={campuses.error ?? fees.error}
          onRetry={() => {
            void campuses.refetch();
            void fees.refetch();
          }}
        />
      ) : (
        <ul className="space-y-4">
          {campuses.data.map((campus) => (
            <li key={campus.id}>
              <CampusCard campus={campus} fees={fees.data.get(campus.id) ?? null} admin={admin} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function CampusCard({
  campus,
  fees,
  admin,
}: {
  campus: Campus;
  fees: FeeSchedule | null;
  admin: boolean;
}) {
  const [editing, setEditing] = useState<'campus' | 'fees' | null>(null);
  const current: Fees = fees ?? DEFAULT_FEES;

  return (
    <Card
      testId="campus"
      title={campus.name}
      actions={
        campus.is_active ? <Badge tone="success">Open</Badge> : <Badge>Closed to sign-ups</Badge>
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-zinc-900">Campus</h3>
          {editing === 'campus' ? (
            <CampusForm campus={campus} onDone={() => setEditing(null)} />
          ) : (
            <>
              <Details
                items={[
                  ['Short name', campus.slug],
                  [
                    'Email domains',
                    <span key="domains" className="flex flex-wrap gap-1.5">
                      {campus.email_domains.map((domain) => (
                        <code key={domain} className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs">
                          {domain}
                        </code>
                      ))}
                    </span>,
                  ],
                  ['Time zone', campus.timezone],
                ]}
              />
              {admin ? (
                <Button size="sm" onClick={() => setEditing('campus')}>
                  Edit campus
                </Button>
              ) : null}
            </>
          )}
        </div>
        <div className="space-y-3" data-testid="fees">
          <h3 className="text-sm font-semibold text-zinc-900">Fees</h3>
          {editing === 'fees' ? (
            <FeeForm campusId={campus.id} current={current} onDone={() => setEditing(null)} />
          ) : (
            <>
              <Details
                items={[
                  [
                    'Buyer Protection',
                    `${bpsToPercent(current.buyer_fee_bps)} + ${formatMoney(current.buyer_fee_fixed_cents)}`,
                  ],
                  ['Promotion', `${bpsToPercent(current.promo_fee_bps)} of a promoted sale`],
                  ['Protection window', `${current.protection_hours} hours after the handoff`],
                  ['Since', fees ? formatDateTime(fees.effective_from) : 'Default fees'],
                ]}
              />
              {admin ? (
                <Button size="sm" onClick={() => setEditing('fees')}>
                  Change fees
                </Button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </Card>
  );
}

function timeZones(): string[] {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'UTC'];
  }
}

function CampusForm({ campus, onDone }: { campus: Campus | null; onDone: () => void }) {
  const refresh = useRefreshAll();
  const [name, setName] = useState(campus?.name ?? '');
  const [slug, setSlug] = useState(campus?.slug ?? '');
  const [domains, setDomains] = useState(campus?.email_domains.join('\n') ?? '');
  const [timezone, setTimezone] = useState(campus?.timezone ?? 'America/New_York');
  const [active, setActive] = useState(campus?.is_active ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const zones = timeZones();

  async function save() {
    setError(null);
    setBusy(true);
    try {
      await saveCampus({
        id: campus?.id ?? null,
        name,
        slug: slug.trim().toLowerCase(),
        emailDomains: domains
          .split(/[\s,]+/)
          .map((domain) => domain.trim().toLowerCase().replace(/^@/, ''))
          .filter(Boolean),
        timezone,
        isActive: active,
      });
      await refresh();
      onDone();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-3"
      data-testid="campus-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <Field label="School name">
        {(id) => <Input id={id} value={name} onChange={(event) => setName(event.target.value)} />}
      </Field>
      <Field label="Short name" hint="Lowercase letters, numbers and dashes, like state-u.">
        {(id) => <Input id={id} value={slug} onChange={(event) => setSlug(event.target.value)} />}
      </Field>
      <Field
        label="Email domains"
        hint="One per line. Subdomains count too: college.edu also lets in mail.college.edu."
      >
        {(id) => (
          <Textarea id={id} value={domains} onChange={(event) => setDomains(event.target.value)} />
        )}
      </Field>
      <Field label="Time zone">
        {(id) => (
          <Select id={id} value={timezone} onChange={(event) => setTimezone(event.target.value)}>
            {zones.includes(timezone) ? null : <option value={timezone}>{timezone}</option>}
            {zones.map((zone) => (
              <option key={zone} value={zone}>
                {zone}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <label className="flex items-center gap-2 text-sm text-zinc-800">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => setActive(event.target.checked)}
          className="accent-brand-600"
        />
        Open to sign-ups
      </label>
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" loading={busy}>
          {campus ? 'Save campus' : 'Add campus'}
        </Button>
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function FeeForm({
  campusId,
  current,
  onDone,
}: {
  campusId: string;
  current: Fees;
  onDone: () => void;
}) {
  const refresh = useRefreshAll();
  const [buyerPercent, setBuyerPercent] = useState(String(current.buyer_fee_bps / 100));
  const [flat, setFlat] = useState(centsToInput(current.buyer_fee_fixed_cents));
  const [promoPercent, setPromoPercent] = useState(String(current.promo_fee_bps / 100));
  const [hours, setHours] = useState(String(current.protection_hours));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buyerBps = percentToBps(buyerPercent);
  const flatCents = parseDollarsToCents(flat);
  const example =
    buyerBps !== null && flatCents !== null ? buyerFeeCents(2500, buyerBps, flatCents) : null;

  async function save() {
    setError(null);
    const promoBps = percentToBps(promoPercent);
    const protectionHours = /^\d+$/.test(hours.trim()) ? Number(hours) : null;
    if (buyerBps === null || promoBps === null) {
      setError('Enter the fees as percentages, like 5 or 5.5.');
      return;
    }
    if (flatCents === null) {
      setError('Enter the flat part as dollars, like 0.99.');
      return;
    }
    if (protectionHours === null) {
      setError('Enter the protection window in whole hours.');
      return;
    }
    setBusy(true);
    try {
      await setFees({
        campusId,
        buyerFeeBps: buyerBps,
        buyerFeeFixedCents: flatCents,
        promoFeeBps: promoBps,
        protectionHours,
      });
      await refresh();
      onDone();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-3"
      data-testid="fee-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Buyer Protection (%)">
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              value={buyerPercent}
              onChange={(event) => setBuyerPercent(event.target.value)}
            />
          )}
        </Field>
        <Field label="Plus a flat ($)">
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              value={flat}
              onChange={(event) => setFlat(event.target.value)}
            />
          )}
        </Field>
        <Field label="Promotion (%)">
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              value={promoPercent}
              onChange={(event) => setPromoPercent(event.target.value)}
            />
          )}
        </Field>
        <Field label="Protection window (hours)">
          {(id) => (
            <Input
              id={id}
              inputMode="numeric"
              value={hours}
              onChange={(event) => setHours(event.target.value)}
            />
          )}
        </Field>
      </div>
      <p className="text-sm text-zinc-600">
        {example !== null
          ? `On a $25.00 sale the buyer pays ${formatMoney(2500 + example)}. Orders already placed keep the fees they had.`
          : 'Orders already placed keep the fees they had.'}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" loading={busy}>
          Save fees
        </Button>
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
