import { describe, expect, it } from 'vitest';

import { centsToInput, formatMoney, formatPrice, parseDollarsToCents } from './money';

describe('formatMoney', () => {
  it('always shows cents', () => {
    expect(formatMoney(2724)).toBe('$27.24');
    expect(formatMoney(2500)).toBe('$25.00');
    expect(formatMoney(0)).toBe('$0.00');
    expect(formatMoney(123456)).toBe('$1,234.56');
  });

  it('rejects fractional cents', () => {
    expect(() => formatMoney(10.5)).toThrow(TypeError);
  });
});

describe('formatPrice', () => {
  it('drops .00 for whole dollars', () => {
    expect(formatPrice(2500)).toBe('$25');
    expect(formatPrice(2550)).toBe('$25.50');
    expect(formatPrice(5)).toBe('$0.05');
  });
});

describe('centsToInput', () => {
  it('formats cents for a price field, round-tripping through the parser', () => {
    expect(centsToInput(2500)).toBe('25');
    expect(centsToInput(2550)).toBe('25.50');
    expect(centsToInput(5)).toBe('0.05');
    expect(centsToInput(0)).toBe('0');
    for (const cents of [0, 1, 99, 100, 2550, 1_000_000]) {
      expect(parseDollarsToCents(centsToInput(cents))).toBe(cents);
    }
  });
});

describe('parseDollarsToCents', () => {
  it.each([
    ['25', 2500],
    ['25.5', 2550],
    ['25.05', 2505],
    ['$25', 2500],
    [' 1,250.00 ', 125000],
    ['0', 0],
    ['0.99', 99],
    ['10000', 1_000_000],
  ])('parses %j as %i cents', (input, cents) => {
    expect(parseDollarsToCents(input)).toBe(cents);
  });

  it.each(['', 'abc', '-5', '1.234', '1e3', '10000.01', '$', '25.5.5'])('rejects %j', (input) => {
    expect(parseDollarsToCents(input)).toBeNull();
  });
});
