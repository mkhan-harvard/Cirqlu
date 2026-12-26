const dateTime = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

/** "Dec 8, 2026, 3:00 PM" in the staff member's time zone. */
export function formatDateTime(iso: string | null | undefined): string {
  return iso ? dateTime.format(new Date(iso)) : '';
}

/** "Dec 8", for a calendar day like "2026-12-08" (not shifted by time zone). */
export function formatDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  return shortDate.format(new Date(Date.UTC(year!, month! - 1, date!, 12)));
}

/** A share like 0.0896 as "8.96%". */
export function formatPercent(fraction: number): string {
  return `${(fraction * 100).toFixed(2).replace(/\.?0+$/, '')}%`;
}

/** Basis points as a percentage: 500 -> "5%". */
export function bpsToPercent(bps: number): string {
  return formatPercent(bps / 10_000);
}

/** "5" or "5.25" (percent) to basis points, or null if it isn't a number from 0 to 100. */
export function percentToBps(input: string): number | null {
  const value = input.trim().replace(/%$/, '');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) return null;
  const bps = Math.round(Number(value) * 100);
  return bps <= 10_000 ? bps : null;
}

/** Up to `max` characters of text, cut at a word, with an ellipsis if cut. */
export function excerpt(text: string | null | undefined, max = 140): string {
  const clean = (text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).trimEnd()}…`;
}
