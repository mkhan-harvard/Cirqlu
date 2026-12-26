import { describe, expect, it } from 'vitest';

import { labelledIndexes, niceTicks } from './chart';

describe('niceTicks', () => {
  it('gives an empty chart a 0 to 1 axis', () => {
    expect(niceTicks(0)).toEqual([0, 1]);
  });

  it('counts in whole orders, even for small numbers', () => {
    expect(niceTicks(1)).toEqual([0, 1]);
    expect(niceTicks(3)).toEqual([0, 1, 2, 3]);
  });

  it('steps by 1, 2 or 5 times a power of ten, up to at least the peak', () => {
    expect(niceTicks(7)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(12)).toEqual([0, 5, 10, 15]);
    expect(niceTicks(40)).toEqual([0, 10, 20, 30, 40]);
    expect(niceTicks(41)).toEqual([0, 20, 40, 60]);
  });
});

describe('labelledIndexes', () => {
  it('labels every day of a short period', () => {
    expect([...labelledIndexes(5)]).toEqual([0, 1, 2, 3, 4]);
  });

  it('labels a week every other day, and always the last day', () => {
    expect([...labelledIndexes(7)].sort((a, b) => a - b)).toEqual([0, 2, 4, 6]);
  });

  it('labels at most six days of a month or a quarter, first and last included', () => {
    expect([...labelledIndexes(30)].sort((a, b) => a - b)).toEqual([0, 6, 12, 18, 24, 29]);
    expect([...labelledIndexes(90)].sort((a, b) => a - b)).toEqual([0, 18, 36, 54, 72, 89]);
  });
});
