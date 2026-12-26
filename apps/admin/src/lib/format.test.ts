import { describe, expect, it } from 'vitest';

import { bpsToPercent, excerpt, formatDay, formatPercent, percentToBps, timeAgo } from './format';

describe('formatDay', () => {
  it('shows a calendar day without shifting it by time zone', () => {
    expect(formatDay('2026-12-08')).toBe('Dec 8');
    expect(formatDay('2027-01-01')).toBe('Jan 1');
  });
});

describe('percentages', () => {
  it('drops trailing zeros', () => {
    expect(formatPercent(0.0896)).toBe('8.96%');
    expect(formatPercent(0.05)).toBe('5%');
    expect(formatPercent(0.105)).toBe('10.5%');
    expect(formatPercent(0)).toBe('0%');
    expect(bpsToPercent(500)).toBe('5%');
    expect(bpsToPercent(1250)).toBe('12.5%');
  });

  it('reads what an admin types as basis points', () => {
    expect(percentToBps('5')).toBe(500);
    expect(percentToBps(' 5.25 ')).toBe(525);
    expect(percentToBps('8%')).toBe(800);
    expect(percentToBps('100')).toBe(10_000);
  });

  it('refuses anything that is not a percentage from 0 to 100', () => {
    expect(percentToBps('')).toBeNull();
    expect(percentToBps('abc')).toBeNull();
    expect(percentToBps('-1')).toBeNull();
    expect(percentToBps('5.255')).toBeNull();
    expect(percentToBps('101')).toBeNull();
  });
});

describe('excerpt', () => {
  it('collapses whitespace and keeps short text whole', () => {
    expect(excerpt('Mini  fridge\nfor sale ')).toBe('Mini fridge for sale');
    expect(excerpt(null)).toBe('');
  });

  it('cuts long text at a word', () => {
    expect(excerpt('word '.repeat(50), 20)).toBe('word word word word…');
  });
});

describe('timeAgo', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');

  it('says how long ago, in the largest unit that fits', () => {
    expect(timeAgo('2026-12-26T11:59:30Z', now)).toBe('less than a minute ago');
    expect(timeAgo('2026-12-26T11:59:00Z', now)).toBe('1 minute ago');
    expect(timeAgo('2026-12-26T11:15:10Z', now)).toBe('44 minutes ago');
    expect(timeAgo('2026-12-26T11:00:00Z', now)).toBe('1 hour ago');
    expect(timeAgo('2026-12-24T12:00:01Z', now)).toBe('47 hours ago');
    expect(timeAgo('2026-12-23T12:00:00Z', now)).toBe('3 days ago');
  });

  it('treats a clock slightly ahead of the browser as just now', () => {
    expect(timeAgo('2026-12-26T12:00:05Z', now)).toBe('less than a minute ago');
  });
});
