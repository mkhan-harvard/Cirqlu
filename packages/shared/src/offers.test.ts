import { describe, expect, it } from 'vitest';

import {
  buildTimeSlots,
  expiresIn,
  formatMeetupTime,
  listedTotalCents,
  validateOffer,
  type PricedListing,
} from './offers';

const lamp: PricedListing = {
  kind: 'item',
  price_cents: 2000,
  price_unit: 'each',
  duration_minutes: null,
  negotiable: true,
  quantity: 2,
};
const chair: PricedListing = { ...lamp, price_cents: 4000, negotiable: false, quantity: 1 };
const tutoring: PricedListing = {
  kind: 'service',
  price_cents: 2000,
  price_unit: 'hour',
  duration_minutes: 90,
  negotiable: false,
  quantity: 1,
};

const now = new Date('2027-01-08T15:00:00Z');
const inHours = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();

describe('listedTotalCents', () => {
  it('multiplies item prices by quantity', () => {
    expect(listedTotalCents(lamp, 2)).toBe(4000);
  });

  it('charges hourly services for the session length', () => {
    expect(listedTotalCents(tutoring)).toBe(3000);
    expect(listedTotalCents({ ...tutoring, duration_minutes: null })).toBe(2000);
    expect(listedTotalCents({ ...tutoring, price_cents: 2500, duration_minutes: 45 })).toBe(1875);
  });

  it('charges sessions their price', () => {
    expect(listedTotalCents({ ...tutoring, price_unit: 'session' })).toBe(2000);
  });
});

describe('validateOffer', () => {
  it('accepts a fair offer on a negotiable item', () => {
    expect(validateOffer({ amount: '$15', quantity: 1, times: [] }, lamp, { now })).toEqual({
      ok: true,
      terms: { amountCents: 1500, quantity: 1, times: null },
    });
  });

  it('explains what is wrong', () => {
    expect(validateOffer({ amount: '', quantity: 1, times: [] }, lamp, { now })).toEqual({
      ok: false,
      errors: { amount: 'Enter an amount.' },
    });
    expect(validateOffer({ amount: 'abc', quantity: 1, times: [] }, lamp, { now })).toMatchObject({
      ok: false,
      errors: { amount: expect.stringContaining('Enter an amount like') },
    });
    expect(validateOffer({ amount: '0.50', quantity: 1, times: [] }, lamp, { now })).toEqual({
      ok: false,
      errors: { amount: 'Offers start at $1.' },
    });
    expect(validateOffer({ amount: '30', quantity: 3, times: [] }, lamp, { now })).toEqual({
      ok: false,
      errors: { quantity: 'Choose a quantity from 1 to 2.' },
    });
  });

  it('holds buyers to firm prices but lets sellers name any price', () => {
    expect(validateOffer({ amount: '30', quantity: 1, times: [] }, chair, { now })).toEqual({
      ok: false,
      errors: { amount: 'The price is firm at $40.' },
    });
    expect(
      validateOffer({ amount: '30', quantity: 1, times: [] }, chair, { now, bySeller: true }),
    ).toMatchObject({ ok: true });
  });

  it('needs one to three future times for a service, sorted without repeats', () => {
    const result = validateOffer(
      { amount: '30', quantity: 1, times: [inHours(48), inHours(24), inHours(24)] },
      tutoring,
      { now },
    );
    expect(result).toEqual({
      ok: true,
      terms: { amountCents: 3000, quantity: 1, times: [inHours(24), inHours(48)] },
    });
    expect(
      validateOffer({ amount: '30', quantity: 1, times: [] }, tutoring, { now }),
    ).toMatchObject({
      errors: { times: 'Suggest one to three times.' },
    });
    expect(
      validateOffer(
        { amount: '30', quantity: 1, times: [inHours(1), inHours(2), inHours(3), inHours(4)] },
        tutoring,
        { now },
      ),
    ).toMatchObject({ errors: { times: 'Suggest one to three times.' } });
    expect(
      validateOffer({ amount: '30', quantity: 1, times: [inHours(0.25)] }, tutoring, { now }),
    ).toMatchObject({ errors: { times: 'Pick times at least 30 minutes from now.' } });
    expect(
      validateOffer({ amount: '30', quantity: 1, times: [inHours(24 * 61)] }, tutoring, { now }),
    ).toMatchObject({ errors: { times: 'Pick times within the next 60 days.' } });
  });
});

describe('expiresIn', () => {
  it('counts down in friendly units', () => {
    expect(expiresIn(inHours(48), now)).toBe('Expires in 2 days');
    expect(expiresIn(inHours(47.99), now)).toBe('Expires in 2 days');
    expect(expiresIn(inHours(47.4), now)).toBe('Expires in 47 hr');
    expect(expiresIn(inHours(1.2), now)).toBe('Expires in 1 hr');
    expect(expiresIn(inHours(0.2), now)).toBe('Expires in 12 min');
    expect(expiresIn(inHours(72), now)).toBe('Expires in 3 days');
    expect(expiresIn(inHours(-1), now)).toBe('Expired');
  });
});

describe('time slots', () => {
  // Built from local times, so the labels don't depend on the machine's time zone.
  const friday = new Date(2027, 0, 8, 14, 10);

  it('starts at least 30 minutes ahead and labels the first days', () => {
    const days = buildTimeSlots(friday, { days: 3 });
    expect(days.map((d) => d.label)).toEqual(['Today', 'Tomorrow', 'Sun, Jan 10']);
    expect(days[0]?.slots[0]?.label).toBe('3:00 PM');
    expect(days[0]?.slots.at(-1)?.label).toBe('9:00 PM');
    expect(days[1]?.slots).toHaveLength(27);
    expect(days[1]?.slots[0]?.label).toBe('8:00 AM');
  });

  it('drops a day with no times left', () => {
    const lateNight = new Date(2027, 0, 8, 21, 0);
    expect(buildTimeSlots(lateNight, { days: 2 }).map((d) => d.label)).toEqual(['Tomorrow']);
  });

  it('formats a chosen time', () => {
    expect(formatMeetupTime(new Date(2027, 0, 8, 15, 0).toISOString())).toBe(
      'Fri, Jan 8 at 3:00 PM',
    );
    expect(formatMeetupTime('not a date')).toBe('');
  });
});
