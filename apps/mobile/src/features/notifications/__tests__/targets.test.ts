import { describe, expect, it } from '@jest/globals';

import { notificationHref, notificationTarget } from '../targets';

describe('notificationTarget', () => {
  it('opens the order for order news, even though it has a chat too', () => {
    const target = notificationTarget({ order_id: 'order-1', conversation_id: 'chat-1' });
    expect(target).toEqual({ kind: 'order', id: 'order-1' });
    expect(notificationHref(target!)).toEqual({
      pathname: '/order/[id]',
      params: { id: 'order-1' },
    });
  });

  it('opens earnings for cash outs and the chat for offers', () => {
    expect(notificationHref(notificationTarget({ cashout_id: 'c-1' })!)).toBe('/earnings');
    expect(notificationTarget({ conversation_id: 'chat-1', kind: 'offer_received' })).toEqual({
      kind: 'chat',
      id: 'chat-1',
    });
  });

  it('opens the listing when Cirqlu took it down or put it back', () => {
    const target = notificationTarget({ listing_id: 'listing-1', report_id: 'report-1' });
    expect(target).toEqual({ kind: 'listing', id: 'listing-1' });
    expect(notificationHref(target!)).toEqual({
      pathname: '/listing/[id]',
      params: { id: 'listing-1' },
    });
  });

  it('ignores data it does not understand', () => {
    expect(notificationTarget(null)).toBeNull();
    expect(notificationTarget(['order_id'])).toBeNull();
    expect(notificationTarget({ order_id: 42 })).toBeNull();
    expect(notificationTarget('order')).toBeNull();
  });
});
