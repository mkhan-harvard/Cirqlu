import { describe, expect, it } from 'vitest';

import { mentionsOffAppContact, messageTextSchema, reportSchema } from './chat';

describe('mentionsOffAppContact', () => {
  it.each([
    'Can you Venmo me instead?',
    'zelle works',
    'cash app or CashApp',
    'PayPal is fine',
    'text me at (617) 555-0123',
    'call 617.555.0123',
    '+1 617 555 0123',
    'my number is 6175550123',
  ])('flags %j', (text) => {
    expect(mentionsOffAppContact(text)).toBe(true);
  });

  it.each([
    'Is $20 ok?',
    "I'm in room 1203",
    'Pick up at 5:30 tomorrow',
    'I love venmosaur',
    'The bike is 54 cm',
  ])('leaves %j alone', (text) => {
    expect(mentionsOffAppContact(text)).toBe(false);
  });
});

describe('messageTextSchema', () => {
  it('trims and accepts normal messages', () => {
    expect(messageTextSchema.parse('  Still available?  ')).toBe('Still available?');
  });

  it('refuses blank and very long messages', () => {
    expect(messageTextSchema.safeParse('   ').success).toBe(false);
    expect(messageTextSchema.safeParse('a'.repeat(2001)).success).toBe(false);
  });
});

describe('reportSchema', () => {
  it('needs a known reason and keeps details short', () => {
    expect(reportSchema.parse({ reason: 'scam', details: '  asked for a deposit ' })).toEqual({
      reason: 'scam',
      details: 'asked for a deposit',
    });
    expect(reportSchema.safeParse({ reason: 'rude', details: '' }).success).toBe(false);
    expect(reportSchema.safeParse({ reason: 'spam', details: 'x'.repeat(1001) }).success).toBe(
      false,
    );
  });
});
