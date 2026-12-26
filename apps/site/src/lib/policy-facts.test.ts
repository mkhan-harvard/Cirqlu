import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  BUY_NOW_HOLD_MINUTES,
  DEFAULT_BUYER_FEE_BPS,
  DEFAULT_BUYER_FEE_FIXED_CENTS,
  DEFAULT_PROMO_FEE_BPS,
  DEFAULT_PROTECTION_HOURS,
  HANDOFF_CODE_LENGTH,
  ITEM_HANDOFF_DAYS,
  MAX_HANDOFF_ATTEMPTS,
  MIN_CASH_OUT_CENTS,
  OFFER_PAYMENT_HOURS,
  OFFER_TTL_HOURS,
  PROMOTION_DAYS,
  SERVICE_HANDOFF_HOURS,
  formatBps,
  formatPrice,
} from '@cirqlu/shared';

/**
 * The policies promise students specific fees and time limits. These tests read the numbers
 * from the shared package (which mirrors the database's rules) and check that the policies
 * still say the same thing, so changing a rule in code without updating the policies fails CI.
 */
const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../docs/policies');

function read(file: string): string {
  // Join wrapped lines, so a phrase is found wherever the paragraph happens to break.
  return readFileSync(path.join(DIR, file), 'utf8').replace(/\s*\n\s*/g, ' ');
}

const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

const buyerFee = `${formatBps(DEFAULT_BUYER_FEE_BPS)} of the item price plus ${formatPrice(
  DEFAULT_BUYER_FEE_FIXED_CENTS,
)}`;

describe('the policies match the rules in code', () => {
  const terms = read('terms.md');
  const protection = read('buyer-protection.md');

  it('state the Buyer Protection fee', () => {
    expect(terms).toContain(`currently ${buyerFee}`);
    expect(protection).toContain(`currently ${buyerFee}`);
  });

  it('state the protection window', () => {
    expect(terms).toContain(`(${DEFAULT_PROTECTION_HOURS} hours unless the order shows otherwise)`);
    expect(protection).toContain(`For ${DEFAULT_PROTECTION_HOURS} hours after the handoff`);
  });

  it('state the payment deadlines', () => {
    expect(terms).toContain(`${BUY_NOW_HOLD_MINUTES} minutes after Buy now`);
    expect(terms).toContain(`up to ${OFFER_PAYMENT_HOURS} hours after an accepted offer`);
  });

  it('state when offers expire', () => {
    expect(terms).toContain(`Offers expire after ${OFFER_TTL_HOURS} hours`);
  });

  it('state the handoff deadlines that trigger automatic refunds', () => {
    expect(protection).toContain(`within ${ITEM_HANDOFF_DAYS} days of paying for an item`);
    expect(protection).toContain(`within ${SERVICE_HANDOFF_HOURS} hours after the booked time`);
  });

  it('describe the handoff code', () => {
    expect(terms).toContain(`${HANDOFF_CODE_LENGTH}-digit handoff code`);
    expect(protection).toContain(`${HANDOFF_CODE_LENGTH}-digit code`);
    expect(protection).toContain(`After ${WORDS[MAX_HANDOFF_ATTEMPTS]} wrong codes`);
  });

  it('state the promotion terms', () => {
    expect(terms).toContain(`A promotion runs for ${PROMOTION_DAYS} days`);
    expect(terms).toContain(`(currently ${formatBps(DEFAULT_PROMO_FEE_BPS)})`);
  });

  it('state the cash-out minimum', () => {
    expect(terms).toContain(`(the minimum is ${formatPrice(MIN_CASH_OUT_CENTS)})`);
  });
});
