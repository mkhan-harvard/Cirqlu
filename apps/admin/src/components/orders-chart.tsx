'use client';

import { useState } from 'react';

import { formatMoney } from '@cirqlu/shared';

import { labelledIndexes, niceTicks } from '@/lib/chart';
import { formatDay } from '@/lib/format';

export type Day = { day: string; orders: number; gross_sales_cents: number };

const PLOT_HEIGHT = 200;

/**
 * Orders per day as columns: one series in Cirqlu's violet, a hairline grid, the peak
 * labelled, a tooltip on hover and focus, and the same numbers as a table.
 */
export function OrdersChart({ daily, dimmed = false }: { daily: Day[]; dimmed?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const ticks = niceTicks(Math.max(0, ...daily.map((day) => day.orders)));
  const top = ticks[ticks.length - 1]!;
  const peak = daily.reduce(
    (best, day, index) => (day.orders > (daily[best]?.orders ?? 0) ? index : best),
    0,
  );
  const labelled = labelledIndexes(daily.length);

  return (
    <figure
      className={`transition-opacity ${dimmed ? 'opacity-60' : ''}`}
      data-testid="orders-chart"
    >
      <div className="mb-4 flex items-start justify-between gap-4">
        <figcaption>
          <p className="text-base font-semibold text-zinc-900">Orders per day</p>
          <p className="text-sm text-[#666666]">Paid orders that weren&apos;t refunded</p>
        </figcaption>
        <button
          type="button"
          className="text-sm font-medium text-brand-700 hover:underline"
          aria-pressed={asTable}
          onClick={() => setAsTable((value) => !value)}
        >
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      </div>

      {asTable ? (
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-white text-left text-[#666666]">
              <tr>
                <th className="py-1.5 font-medium">Day</th>
                <th className="py-1.5 text-right font-medium">Orders</th>
                <th className="py-1.5 text-right font-medium">Gross sales</th>
              </tr>
            </thead>
            <tbody>
              {daily.map((day) => (
                <tr key={day.day} className="border-t border-[#e7e7e7]">
                  <td className="py-1.5">{formatDay(day.day)}</td>
                  <td className="py-1.5 text-right">{day.orders}</td>
                  <td className="py-1.5 text-right">{formatMoney(day.gross_sales_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="flex gap-2">
          {/* Y axis: round counts, aligned to the gridlines. */}
          <div
            className="relative w-8 shrink-0 text-right text-xs text-[#666666] tabular-nums"
            style={{ height: PLOT_HEIGHT }}
            aria-hidden
          >
            {ticks.map((tick) => (
              <span
                key={tick}
                className="absolute right-0 -translate-y-1/2"
                style={{ top: PLOT_HEIGHT - (tick / top) * PLOT_HEIGHT }}
              >
                {tick}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <div className="relative" style={{ height: PLOT_HEIGHT }}>
              {ticks.map((tick) => (
                <div
                  key={tick}
                  aria-hidden
                  className={`absolute inset-x-0 h-px ${tick === 0 ? 'bg-[#c2c2c2]' : 'bg-[#e7e7e7]'}`}
                  style={{ top: PLOT_HEIGHT - (tick / top) * PLOT_HEIGHT }}
                />
              ))}
              <ol className="absolute inset-0 flex" aria-label="Orders per day">
                {daily.map((day, index) => {
                  const height = (day.orders / top) * PLOT_HEIGHT;
                  const label = `${formatDay(day.day)}: ${day.orders} ${
                    day.orders === 1 ? 'order' : 'orders'
                  }, ${formatMoney(day.gross_sales_cents)}`;
                  return (
                    <li key={day.day} className="relative flex flex-1 justify-center">
                      {/* The whole column is the hover and focus target, not just the bar. */}
                      <button
                        type="button"
                        aria-label={label}
                        className="absolute inset-0 focus-visible:outline-2 focus-visible:outline-brand-600"
                        onPointerEnter={() => setActive(index)}
                        onPointerLeave={() => setActive(null)}
                        onFocus={() => setActive(index)}
                        onBlur={() => setActive(null)}
                      />
                      {day.orders > 0 ? (
                        <div
                          aria-hidden
                          className={`pointer-events-none absolute bottom-0 rounded-t-[4px] ${
                            active === index ? 'bg-brand-500' : 'bg-brand-600'
                          }`}
                          // At most 24px wide, with at least 2px of air between columns.
                          style={{ height, width: 'min(24px, calc(100% - 2px))' }}
                        />
                      ) : null}
                      {index === peak && day.orders > 0 ? (
                        <span
                          aria-hidden
                          className="pointer-events-none absolute text-xs font-medium text-zinc-900 tabular-nums"
                          style={{ bottom: height + 4 }}
                        >
                          {day.orders}
                        </span>
                      ) : null}
                      {active === index ? (
                        <div
                          role="tooltip"
                          className="pointer-events-none absolute z-10 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs whitespace-nowrap shadow-md"
                          style={{ bottom: Math.min(height + 24, PLOT_HEIGHT - 8) }}
                        >
                          <p className="text-sm font-semibold text-zinc-900">
                            {day.orders} {day.orders === 1 ? 'order' : 'orders'}
                          </p>
                          <p className="text-[#666666]">
                            {formatMoney(day.gross_sales_cents)} · {formatDay(day.day)}
                          </p>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            </div>
            {/* X axis: a few days, so the labels never crowd. */}
            <div className="mt-2 flex text-xs text-[#666666]" aria-hidden>
              {daily.map((day, index) => (
                <span key={day.day} className="relative flex flex-1 justify-center">
                  {labelled.has(index) ? (
                    <span className="absolute whitespace-nowrap">{formatDay(day.day)}</span>
                  ) : null}
                </span>
              ))}
            </div>
            <div className="h-4" />
          </div>
        </div>
      )}
    </figure>
  );
}
