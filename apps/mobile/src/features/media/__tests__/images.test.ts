import { describe, expect, it, jest } from '@jest/globals';

import { base64ToArrayBuffer, fillAtLeast, fitWithin } from '../images';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

describe('fitWithin', () => {
  it('shrinks the longest side and never enlarges', () => {
    expect(fitWithin(4032, 3024, 1600)).toEqual({ width: 1600 });
    expect(fitWithin(3024, 4032, 1600)).toEqual({ height: 1600 });
    expect(fitWithin(1200, 900, 1600)).toBeNull();
    expect(fitWithin(0, 0, 1600)).toBeNull();
  });
});

describe('fillAtLeast', () => {
  it('shrinks the shortest side to the minimum, for sharp square crops', () => {
    expect(fillAtLeast(1600, 1200, 400)).toEqual({ height: 400 });
    expect(fillAtLeast(1200, 1600, 400)).toEqual({ width: 400 });
    expect(fillAtLeast(300, 500, 400)).toBeNull();
  });
});

describe('base64ToArrayBuffer', () => {
  it('decodes bytes exactly', () => {
    const bytes = new Uint8Array(base64ToArrayBuffer('/9j/4AAQ'));
    expect(Array.from(bytes)).toEqual([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  });
});
