import { describe, expect, it } from 'vitest';

import { checksStopped } from './health';

describe('checksStopped', () => {
  const now = Date.parse('2026-12-26T12:00:00Z');

  it('is false while the checks run every 5 minutes', () => {
    expect(checksStopped('2026-12-26T11:56:00Z', now)).toBe(false);
    expect(checksStopped('2026-12-26T11:45:00Z', now)).toBe(false);
  });

  it('is true once they have missed a few runs, or never ran', () => {
    expect(checksStopped('2026-12-26T11:44:59Z', now)).toBe(true);
    expect(checksStopped(null, now)).toBe(true);
  });
});
