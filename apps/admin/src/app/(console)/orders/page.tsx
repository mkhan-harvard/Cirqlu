'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useId, useState, type ReactNode } from 'react';

import {
  DISPUTE_REASON_LABELS,
  DISPUTE_RESOLUTION_LABELS,
  formatMoney,
  friendlyError,
  parseDollarsToCents,
  type DisputeResolution,
} from '@cirqlu/shared';

import { ChatLog } from '@/components/chat-log';
import { OrderStatusBadge, PersonLink } from '@/components/records';
import {
  ActionForm,
  Badge,
  Button,
  Card,
  Details,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  Notice,
  PageHeader,
  Tabs,
  Textarea,
  type Tone,
} from '@/components/ui';
import { cardDisputes, staffEventLabel, type CardDispute } from '@/features/order-events';
import { ACTION_LABELS, fetchActions } from '@/features/moderation';
import {
  closeCardDispute,
  fetchLedger,
  fetchOrder,
  fetchOrderEvents,
  fetchOrders,
  LEDGER_LABELS,
  unlockHandoff,
  type AdminOrder,
  type CardDisputeOutcome,
  type OrderView,
} from '@/features/orders';
import { refundOrder, resolveDispute, type Settlement } from '@/lib/admin-function';
import { useStaff } from '@/lib/auth';
import { formatDateTime } from '@/lib/format';
import { useRefreshAll } from '@/lib/refresh';

export default function OrdersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Orders />
    </Suspense>
  );
}

const VIEWS: { value: OrderView; label: string }[] = [
  { value: 'disputed', label: 'Disputes' },
  { value: 'held', label: 'On hold' },
  { value: 'recent', label: 'Recent' },
];

function parseView(value: string | null): OrderView {
  return VIEWS.some((view) => view.value === value) ? (value as OrderView) : 'disputed';
}

function Orders() {
  const params = useSearchParams();
  const router = useRouter();
  const view = parseView(params.get('view'));
  const selectedId = params.get('id');
  const orders = useQuery({ queryKey: ['orders', view], queryFn: () => fetchOrders(view) });

  return (
    <>
      <title>Orders · Cirqlu console</title>
      <PageHeader
        title="Orders"
        description="Problems buyers reported, orders on hold after wrong handoff codes, and the latest orders."
      />
      <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
        <div className="space-y-3">
          <Tabs
            label="Show orders"
            tabs={VIEWS}
            value={view}
            onChange={(next) => router.push(`/orders?view=${next}`)}
          />
          {orders.isPending ? (
            <Loading />
          ) : orders.isError ? (
            <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />
          ) : orders.data.length === 0 ? (
            <EmptyState
              title={
                view === 'disputed'
                  ? 'No open disputes'
                  : view === 'held'
                    ? 'Nothing on hold'
                    : 'No orders yet'
              }
            />
          ) : (
            <ul className="space-y-2" data-testid="order-list">
              {orders.data.map((order) => (
                <li key={order.id}>
                  <OrderRow order={order} view={view} selected={order.id === selectedId} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          {selectedId ? (
            <OrderDetail key={selectedId} id={selectedId} />
          ) : (
            <EmptyState title="Pick an order">
              Its money, timeline and what you can do show here.
            </EmptyState>
          )}
        </div>
      </div>
    </>
  );
}

function isHeld(order: Pick<AdminOrder, 'status' | 'handoff_locked'>): boolean {
  return order.status === 'paid' && order.handoff_locked;
}

function OrderRow({
  order,
  view,
  selected,
}: {
  order: AdminOrder;
  view: OrderView;
  selected: boolean;
}) {
  return (
    <Link
      href={{ pathname: '/orders', query: { view, id: order.id } }}
      aria-current={selected ? 'true' : undefined}
      className={`block rounded-xl border bg-white p-4 text-sm transition-colors ${
        selected
          ? 'border-brand-600 ring-1 ring-brand-600'
          : 'border-zinc-200 hover:border-zinc-300'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-medium text-zinc-900">{order.title}</span>
        <OrderStatusBadge status={order.status} held={isHeld(order)} />
      </div>
      <p className="mt-1 truncate text-zinc-600">
        {order.buyer?.display_name ?? 'Deleted account'} from{' '}
        {order.seller?.display_name ?? 'Deleted account'}
      </p>
      <p className="mt-1 flex justify-between text-xs text-zinc-500">
        <span>{formatDateTime(order.dispute?.created_at ?? order.created_at)}</span>
        <span className="tabular-nums">{formatMoney(order.total_cents)}</span>
      </p>
    </Link>
  );
}

type Outcome = { tone: Tone; title: string; body: string };

/** What staff see after the admin function answers. */
function outcomeOf(settlement: Settlement, done: string): Outcome {
  return settlement.settled
    ? { tone: 'success', title: done, body: 'Stripe has finished moving the money.' }
    : {
        tone: 'warning',
        title: done,
        body: "Stripe hasn't finished yet. The jobs runner retries it every few minutes; the ledger fills in when it does.",
      };
}

function OrderDetail({ id }: { id: string }) {
  const staff = useStaff();
  const refresh = useRefreshAll();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const order = useQuery({ queryKey: ['order', id], queryFn: () => fetchOrder(id) });
  // The timeline below shares this query.
  const events = useQuery({ queryKey: ['order-events', id], queryFn: () => fetchOrderEvents(id) });

  if (order.isPending) return <Loading />;
  if (order.isError) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  const data = order.data;
  if (!data) return <EmptyState title="Order not found" />;

  const admin = staff.role === 'admin';
  const held = isHeld(data);
  const bankDisputes = cardDisputes(events.data ?? []);
  // The database closes the newest open one.
  const openBankDispute = bankDisputes.findLast((dispute) => dispute.outcome === null);
  // Staff can read the chat only while the order has a dispute or is on hold, or when the
  // buyer disputed the card payment: the chat is evidence for the bank.
  const chatOpen =
    !!data.dispute || data.handoff_locked || data.status === 'disputed' || bankDisputes.length > 0;
  const names: Record<string, string> = {};
  if (data.buyer) names[data.buyer.id] = data.buyer.display_name;
  if (data.seller) names[data.seller.id] = data.seller.display_name;

  return (
    <div className="space-y-4" data-testid="order-detail">
      {outcome ? (
        <Notice tone={outcome.tone} title={outcome.title}>
          {outcome.body}
        </Notice>
      ) : null}

      <Card title={data.title} actions={<OrderStatusBadge status={data.status} held={held} />}>
        <Details
          items={[
            ['Buyer', <PersonLink key="buyer" person={data.buyer} />],
            ['Seller', <PersonLink key="seller" person={data.seller} />],
            ['Kind', data.kind === 'service' ? 'Service' : `Item × ${data.quantity}`],
            ['Placed', formatDateTime(data.created_at)],
            ...(data.paid_at
              ? ([['Paid', formatDateTime(data.paid_at)]] as [string, ReactNode][])
              : []),
            ...(data.handed_off_at
              ? ([['Handed off', formatDateTime(data.handed_off_at)]] as [string, ReactNode][])
              : []),
            ...(held
              ? ([['On hold', `${data.handoff_attempts} wrong handoff codes`]] as [
                  string,
                  ReactNode,
                ][])
              : []),
          ]}
        />
      </Card>

      <MoneyCard order={data} />

      {data.dispute ? (
        <Card
          title="The buyer's problem"
          testId="dispute"
          actions={
            data.dispute.status === 'resolved' ? (
              <Badge tone="success">Decided</Badge>
            ) : (
              <Badge tone="warning">Open</Badge>
            )
          }
        >
          <Details
            items={[
              ['Reason', DISPUTE_REASON_LABELS[data.dispute.reason]],
              [
                'What they said',
                data.dispute.details || <span className="text-zinc-500">Nothing</span>,
              ],
              ['Opened', formatDateTime(data.dispute.created_at)],
              ...(data.dispute.resolution
                ? ([
                    [
                      'Decision',
                      DISPUTE_RESOLUTION_LABELS[data.dispute.resolution as DisputeResolution],
                    ],
                    ['Note', data.dispute.resolution_note],
                    ['Decided', formatDateTime(data.dispute.resolved_at)],
                  ] as [string, ReactNode][])
                : []),
            ]}
          />
        </Card>
      ) : null}

      {bankDisputes.map((dispute, index) => (
        <CardDisputeCard
          key={dispute.disputeId ?? index}
          order={data}
          dispute={dispute}
          decide={dispute === openBankDispute ? (admin ? 'admin' : 'moderator') : null}
          onDecided={async (outcome) => {
            setOutcome(
              outcome === 'won'
                ? {
                    tone: 'success',
                    title: 'Recorded: the bank sided with Cirqlu',
                    body: 'The payment stands, and the order picks up where it stopped.',
                  }
                : {
                    tone: 'success',
                    title: 'Recorded: the bank sided with the buyer',
                    body: "The ledger has the money the bank took back. The seller isn't paid for an order the card dispute held.",
                  },
            );
            await refresh();
          }}
        />
      ))}

      {data.status === 'disputed' && data.dispute?.status === 'open' ? (
        <Card title="Decide">
          {openBankDispute ? (
            <p className="text-sm text-zinc-600">
              The buyer&apos;s bank is deciding a card dispute on this payment, so record the
              bank&apos;s decision first. Stripe can&apos;t refund a disputed payment, and the bank
              can take back money paid to the seller.
            </p>
          ) : admin ? (
            <DecideDispute
              order={data}
              onDecided={async (settlement, resolution) => {
                setOutcome(
                  outcomeOf(settlement, `Decided: ${DISPUTE_RESOLUTION_LABELS[resolution]}`),
                );
                await refresh();
              }}
            />
          ) : (
            <p className="text-sm text-zinc-500">
              Only admins can decide disputes, because a decision moves money.
            </p>
          )}
        </Card>
      ) : null}

      {held ? (
        <Card title="Take it off hold">
          <ActionForm
            title="Let the seller try the code again"
            description="Do this once you've checked with both people, for example that the buyer has the right code. The attempt count starts over."
            noteLabel="Note for the record"
            submitLabel="Take off hold"
            testId="unlock-handoff"
            onSubmit={async (note) => {
              await unlockHandoff(data.id, note);
              setOutcome({
                tone: 'success',
                title: 'Taken off hold',
                body: 'The seller can enter the code again.',
              });
              await refresh();
            }}
          />
        </Card>
      ) : null}

      {admin && (data.status === 'paid' || data.status === 'handed_off') ? (
        <Card title="Refund">
          <ActionForm
            title={`Refund ${formatMoney(data.total_cents)} in full`}
            description="The order ends, the buyer gets everything back, and the seller isn't paid. Use it when the sale can't go ahead, for example after a ban."
            noteLabel="Note both people see"
            submitLabel="Refund in full"
            variant="danger"
            testId="refund-order"
            onSubmit={async (note) => {
              const settlement = await refundOrder({ orderId: data.id, note });
              setOutcome(outcomeOf(settlement, 'Refunded in full'));
              await refresh();
            }}
          />
        </Card>
      ) : null}

      <Timeline order={data} />
      <Ledger orderId={data.id} />

      {chatOpen && data.conversation_id ? (
        <Card title="The chat">
          <ChatLog conversationId={data.conversation_id} names={names} />
        </Card>
      ) : null}

      <OrderActions orderId={data.id} />
    </div>
  );
}

const BANK_OUTCOMES: {
  value: CardDisputeOutcome;
  title: string;
  describe: (order: AdminOrder, dispute: CardDispute) => string;
}[] = [
  {
    value: 'won',
    title: 'The bank sided with Cirqlu',
    describe: (order) => {
      if (order.status !== 'disputed') return 'The payment stands. Nothing else changes.';
      if (order.dispute?.status === 'open') {
        return "The payment stands, and the buyer's problem report waits for your decision.";
      }
      if (order.released_at) {
        return `The payment stands, and the seller is sent their ${formatMoney(order.seller_payout_cents)}.`;
      }
      if (order.handed_off_at) {
        return 'The payment stands. The order goes back to its protection window, and the seller is paid when it ends.';
      }
      return 'The payment stands. The order goes back to waiting for the handoff.';
    },
  },
  {
    value: 'lost',
    title: 'The bank sided with the buyer',
    describe: (order, dispute) => {
      const amount = formatMoney(dispute.amountCents ?? order.total_cents);
      return order.status === 'disputed'
        ? `The bank gave the buyer ${amount} back from Cirqlu's Stripe balance. The order ends refunded, the seller isn't paid, and Stripe has nothing left to refund.`
        : `The bank gave the buyer ${amount} back from Cirqlu's Stripe balance. The seller was already paid, so Cirqlu bears the loss.`;
    },
  },
];

/**
 * A card dispute (chargeback): the buyer asked their bank to reverse the payment. Staff
 * answer it in Stripe's Dashboard; when Stripe reports the bank's decision, an admin
 * records it here.
 */
function CardDisputeCard({
  order,
  dispute,
  decide,
  onDecided,
}: {
  order: AdminOrder;
  dispute: CardDispute;
  /** Who may record the decision on this one, or null when it isn't the one to record. */
  decide: 'admin' | 'moderator' | null;
  onDecided: (outcome: CardDisputeOutcome) => Promise<void>;
}) {
  return (
    <Card
      title="Card dispute"
      testId="card-dispute"
      actions={
        dispute.outcome === null ? (
          <Badge tone="warning">With the bank</Badge>
        ) : dispute.outcome === 'won' ? (
          <Badge tone="success">Cirqlu won</Badge>
        ) : (
          <Badge tone="neutral">Buyer won</Badge>
        )
      }
    >
      <Details
        items={[
          ['Opened', formatDateTime(dispute.openedAt)],
          [
            'Amount',
            dispute.amountCents === null ? (
              <span className="text-zinc-500">Not reported</span>
            ) : (
              formatMoney(dispute.amountCents)
            ),
          ],
          ['Stripe dispute', dispute.disputeId],
          ...(dispute.outcome && dispute.closedAt
            ? ([
                [
                  'Decision',
                  dispute.outcome === 'won'
                    ? 'The bank sided with Cirqlu'
                    : 'The bank sided with the buyer',
                ],
                ['Recorded', formatDateTime(dispute.closedAt)],
              ] as [string, ReactNode][])
            : []),
        ]}
      />
      {dispute.outcome === null ? (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-zinc-600">
            The buyer asked their bank to reverse the card payment.{' '}
            {order.status === 'disputed' ? "The seller isn't paid until the bank decides. " : ''}
            Answer it in Stripe&apos;s Dashboard under Disputes before its deadline: the handoff
            time, the timeline and the chat on this page are the evidence.
          </p>
          {decide === 'admin' ? (
            <CloseCardDispute order={order} dispute={dispute} onDecided={onDecided} />
          ) : decide === 'moderator' ? (
            <p className="text-sm text-zinc-500">
              When Stripe reports the bank&apos;s decision, an admin records it here, because it
              decides who keeps the money.
            </p>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

function CloseCardDispute({
  order,
  dispute,
  onDecided,
}: {
  order: AdminOrder;
  dispute: CardDispute;
  onDecided: (outcome: CardDisputeOutcome) => Promise<void>;
}) {
  const name = useId();
  const [outcome, setOutcome] = useState<CardDisputeOutcome | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function record() {
    setError(null);
    if (!outcome) {
      setError('Choose who the bank sided with.');
      return;
    }
    if (!note.trim()) {
      setError('Write a note for the record, such as what Stripe reported.');
      return;
    }
    setBusy(true);
    try {
      await closeCardDispute(order.id, outcome, note.trim());
      await onDecided(outcome);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-4"
      data-testid="close-card-dispute"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void record();
      }}
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium text-zinc-800">What Stripe reported</legend>
        {BANK_OUTCOMES.map((option) => (
          <label
            key={option.value}
            className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${
              outcome === option.value ? 'border-brand-600 bg-brand-50/50' : 'border-zinc-200'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={outcome === option.value}
              onChange={() => setOutcome(option.value)}
              className="mt-0.5 accent-brand-600"
            />
            <span>
              <span className="block font-medium text-zinc-900">{option.title}</span>
              <span className="text-zinc-600">{option.describe(order, dispute)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Field label="Note for the record">
        {(id) => (
          <Textarea
            id={id}
            value={note}
            maxLength={1000}
            placeholder="Stripe emailed on Jan 20: the bank decided for the cardholder."
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" loading={busy}>
        Record the bank&apos;s decision
      </Button>
    </form>
  );
}

function MoneyCard({ order }: { order: AdminOrder }) {
  // A full refund or a cancellation pays the seller nothing. The payout column already
  // takes out the seller's share of a partial refund.
  const sellerGets =
    order.status === 'refunded' || order.status === 'cancelled' ? 0 : order.seller_payout_cents;
  const rows: [string, number, string?][] = [
    ['Item price', order.item_cents],
    ['Buyer Protection fee', order.buyer_fee_cents],
    ['Buyer paid', order.total_cents, 'font-semibold'],
  ];
  if (order.promo_fee_cents > 0) {
    rows.push(["Promotion fee, from the seller's share", order.promo_fee_cents]);
  }
  rows.push(['Seller gets', sellerGets, 'font-semibold']);
  if (order.refund_cents > 0) rows.push(['Refunded to the buyer', order.refund_cents]);

  return (
    <Card title="Money" testId="money">
      <table className="w-full text-sm">
        <tbody>
          {rows.map(([label, cents, className]) => (
            <tr key={label} className="border-t border-zinc-100 first:border-0">
              <td className={`py-1.5 text-zinc-600 ${className ?? ''}`}>{label}</td>
              <td className={`py-1.5 text-right tabular-nums ${className ?? ''}`}>
                {formatMoney(cents)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

const RESOLUTIONS: {
  value: DisputeResolution;
  title: string;
  describe: (order: AdminOrder) => string;
}[] = [
  {
    value: 'refund',
    title: 'Refund in full',
    describe: (order) =>
      `The buyer gets all ${formatMoney(order.total_cents)} back, fee included. The seller isn't paid.`,
  },
  {
    value: 'partial_refund',
    title: 'Partial refund',
    describe: (order) =>
      `The buyer gets part of the price back and the seller is paid the rest of their ${formatMoney(order.seller_payout_cents)}. Cirqlu keeps its fee.`,
  },
  {
    value: 'release',
    title: 'Pay the seller',
    describe: (order) =>
      `The seller gets ${formatMoney(order.seller_payout_cents)}. The buyer gets nothing back.`,
  },
];

function DecideDispute({
  order,
  onDecided,
}: {
  order: AdminOrder;
  onDecided: (settlement: Settlement, resolution: DisputeResolution) => Promise<void>;
}) {
  const name = useId();
  const [resolution, setResolution] = useState<DisputeResolution>('refund');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const most = order.seller_payout_cents - 1;

  async function decide() {
    setError(null);
    let refundCents: number | undefined;
    if (resolution === 'partial_refund') {
      const cents = parseDollarsToCents(amount);
      if (cents === null || cents < 1 || cents > most) {
        setError(`Enter an amount from $0.01 to ${formatMoney(most)}.`);
        return;
      }
      refundCents = cents;
    }
    if (!note.trim()) {
      setError('Write a note on the decision. Both people see it.');
      return;
    }
    setBusy(true);
    try {
      const settlement = await resolveDispute({
        orderId: order.id,
        resolution,
        ...(refundCents !== undefined ? { refundCents } : {}),
        note: note.trim(),
      });
      await onDecided(settlement, resolution);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="space-y-4"
      data-testid="decide-dispute"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void decide();
      }}
    >
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium text-zinc-800">Decision</legend>
        {RESOLUTIONS.map((option) => (
          <label
            key={option.value}
            className={`flex cursor-pointer gap-3 rounded-lg border p-3 text-sm ${
              resolution === option.value ? 'border-brand-600 bg-brand-50/50' : 'border-zinc-200'
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={resolution === option.value}
              onChange={() => setResolution(option.value)}
              className="mt-0.5 accent-brand-600"
            />
            <span>
              <span className="block font-medium text-zinc-900">{option.title}</span>
              <span className="text-zinc-600">{option.describe(order)}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {resolution === 'partial_refund' ? (
        <Field label="Refund to the buyer" hint={`From $0.01 to ${formatMoney(most)}.`}>
          {(id) => (
            <Input
              id={id}
              inputMode="decimal"
              placeholder="$10.00"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="max-w-40"
            />
          )}
        </Field>
      ) : null}
      <Field label="Note both people see">
        {(id) => (
          <Textarea
            id={id}
            value={note}
            maxLength={1000}
            placeholder="The photos show the base was cracked, so the buyer gets part of the price back."
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" loading={busy}>
        Decide and move the money
      </Button>
    </form>
  );
}

function Timeline({ order }: { order: AdminOrder }) {
  const events = useQuery({
    queryKey: ['order-events', order.id],
    queryFn: () => fetchOrderEvents(order.id),
  });

  function actor(actorId: string | null): string {
    if (!actorId) return 'Cirqlu';
    if (actorId === order.buyer?.id) return `${order.buyer.display_name} (buyer)`;
    if (actorId === order.seller?.id) return `${order.seller.display_name} (seller)`;
    return 'Cirqlu staff';
  }

  return (
    <Card title="Timeline">
      {events.isPending ? (
        <Loading />
      ) : events.isError ? (
        <ErrorState error={events.error} onRetry={() => void events.refetch()} />
      ) : (
        <ol className="space-y-3 text-sm" data-testid="order-timeline">
          {events.data.map((event) => (
            <li key={event.id} className="flex gap-3">
              <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-zinc-300" />
              <span>
                <span className="block text-zinc-900">
                  {staffEventLabel(event.event, event.data)}
                </span>
                <span className="text-xs text-zinc-500">
                  {actor(event.actor_id)} · {formatDateTime(event.created_at)}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Ledger({ orderId }: { orderId: string }) {
  const ledger = useQuery({ queryKey: ['ledger', orderId], queryFn: () => fetchLedger(orderId) });
  if (ledger.isPending) return <Loading />;
  if (ledger.isError)
    return <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />;
  const kept = ledger.data.reduce((sum, entry) => sum + entry.amount_cents, 0);

  return (
    <Card title="Ledger" testId="ledger">
      {ledger.data.length === 0 ? (
        <p className="text-sm text-zinc-500">No money has moved yet.</p>
      ) : (
        <table className="w-full text-sm tabular-nums">
          <thead className="text-left text-zinc-500">
            <tr>
              <th className="pb-1.5 font-medium">What</th>
              <th className="pb-1.5 font-medium">When</th>
              <th className="pb-1.5 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {ledger.data.map((entry) => (
              <tr key={entry.id} className="border-t border-zinc-100" data-testid="ledger-entry">
                <td className="py-1.5">{LEDGER_LABELS[entry.kind]}</td>
                <td className="py-1.5 text-zinc-500">{formatDateTime(entry.created_at)}</td>
                <td className="py-1.5 text-right">{signed(entry.amount_cents)}</td>
              </tr>
            ))}
            <tr className="border-t border-zinc-300 font-semibold">
              <td className="py-1.5" colSpan={2}>
                Left with Cirqlu
              </td>
              <td className="py-1.5 text-right" data-testid="ledger-kept">
                {signed(kept)}
              </td>
            </tr>
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** Money in as "+$27.24", money out as "−$10.00" (a real minus sign). */
function signed(cents: number): string {
  if (cents < 0) return `−${formatMoney(-cents)}`;
  return `+${formatMoney(cents)}`;
}

function OrderActions({ orderId }: { orderId: string }) {
  const actions = useQuery({
    queryKey: ['actions', { orderId }],
    queryFn: () => fetchActions({ orderId, limit: 20 }),
  });
  if (!actions.data || actions.data.length === 0) return null;
  return (
    <Card title="What staff did">
      <ol className="divide-y divide-zinc-100 text-sm">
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
    </Card>
  );
}
