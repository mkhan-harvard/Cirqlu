import { describe, expect, it } from 'vitest';

import {
  formatBps,
  isPromotedPosition,
  placePromoted,
  promotionStats,
  promotionTimeLeft,
} from './promotions';

const items = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}${index + 1}` }));

/** The order of a placement, with promoted listings starred: "r1 *p1 r2". */
const layout = (placed: { listing: { id: string }; promoted: boolean }[]) =>
  placed.map(({ listing, promoted }) => (promoted ? `*${listing.id}` : listing.id)).join(' ');

describe('isPromotedPosition', () => {
  it('marks the 2nd card and every 6th after it', () => {
    const positions = Array.from({ length: 20 }, (_, index) => index).filter(isPromotedPosition);
    expect(positions).toEqual([1, 7, 13, 19]);
  });
});

describe('placePromoted', () => {
  it('puts promoted listings at the 2nd, 8th and 14th places', () => {
    expect(layout(placePromoted(items('r', 15), items('p', 3)))).toBe(
      'r1 *p1 r2 r3 r4 r5 r6 *p2 r7 r8 r9 r10 r11 *p3 r12 r13 r14 r15',
    );
  });

  it('leaves results alone when nothing is promoted', () => {
    expect(layout(placePromoted(items('r', 4), []))).toBe('r1 r2 r3 r4');
  });

  it('fills only the places it has listings for', () => {
    expect(layout(placePromoted(items('r', 10), items('p', 1)))).toBe(
      'r1 *p1 r2 r3 r4 r5 r6 r7 r8 r9 r10',
    );
  });

  it('shows a listing once when it is both promoted and a result', () => {
    const results = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    // "b" is promoted and placed second, so it isn't repeated as a result.
    expect(layout(placePromoted(results, [{ id: 'b' }]))).toBe('a *b c d');
    // "a" already showed as the first result, so the promoted place goes to the next one.
    expect(layout(placePromoted(results, [{ id: 'a' }, { id: 'd' }]))).toBe('a *d b c');
  });

  it('keeps earlier places when more results load', () => {
    const promoted = items('p', 2);
    const firstPage = layout(placePromoted(items('r', 6), promoted));
    const twoPages = layout(placePromoted(items('r', 12), promoted));
    expect(twoPages.startsWith(`${firstPage} `)).toBe(true);
  });

  it('places nothing without results', () => {
    expect(placePromoted([], items('p', 2))).toEqual([]);
  });
});

describe('formatBps', () => {
  it('shows basis points as a percentage', () => {
    expect(formatBps(800)).toBe('8%');
    expect(formatBps(850)).toBe('8.5%');
    expect(formatBps(1234)).toBe('12.34%');
    expect(formatBps(0)).toBe('0%');
  });
});

describe('promotionTimeLeft', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const later = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();

  it('counts days to the nearest day, then hours', () => {
    expect(promotionTimeLeft(later(7 * 24), now)).toBe('7 days left');
    expect(promotionTimeLeft(later(7 * 24 - 0.01), now)).toBe('7 days left');
    expect(promotionTimeLeft(later(36), now)).toBe('2 days left');
    expect(promotionTimeLeft(later(30), now)).toBe('1 day left');
    expect(promotionTimeLeft(later(23.5), now)).toBe('23 hours left');
    expect(promotionTimeLeft(later(1.2), now)).toBe('1 hour left');
    expect(promotionTimeLeft(later(0.5), now)).toBe('Ends soon');
    expect(promotionTimeLeft(later(-1), now)).toBe('Ended');
  });
});

describe('promotionStats', () => {
  it('words the counts', () => {
    expect(promotionStats(41, 1)).toBe('Seen 41 times · Opened once');
    expect(promotionStats(0, 0)).toBe('Seen 0 times · Opened 0 times');
    expect(promotionStats(1200, 3)).toBe('Seen 1,200 times · Opened 3 times');
  });
});
