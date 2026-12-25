import { describe, expect, it } from 'vitest';

import { timeAgo } from './time';

describe('timeAgo', () => {
  const now = new Date('2026-10-15T12:00:00Z');
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();

  it('describes recent times in minutes and hours', () => {
    expect(timeAgo(ago(20_000), now)).toBe('just now');
    expect(timeAgo(ago(5 * 60_000), now)).toBe('5 min ago');
    expect(timeAgo(ago(3 * 3_600_000 + 59_000), now)).toBe('3 hr ago');
  });

  it('uses days for the last week', () => {
    expect(timeAgo(ago(26 * 3_600_000), now)).toBe('yesterday');
    expect(timeAgo(ago(3 * 86_400_000), now)).toBe('3 days ago');
  });

  it('shows a date after a week, with the year only when it differs', () => {
    expect(timeAgo('2026-09-01T12:00:00Z', now)).toBe('Sep 1');
    expect(timeAgo('2025-12-30T12:00:00Z', now)).toBe('Dec 30, 2025');
  });

  it('returns an empty string for an invalid date', () => {
    expect(timeAgo('not a date', now)).toBe('');
  });
});
