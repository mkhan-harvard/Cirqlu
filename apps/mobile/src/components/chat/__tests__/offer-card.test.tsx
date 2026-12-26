import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import type { Offer } from '@/features/chat/api';

import { OfferCard, offerTitle, type OfferListing } from '../offer-card';

const now = new Date('2026-12-01T15:00:00.000Z');
const hoursFromNow = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();

const lamp: OfferListing = {
  title: 'Desk lamp',
  kind: 'item',
  price_cents: 2000,
  price_unit: 'each',
  duration_minutes: null,
  negotiable: true,
  quantity: 1,
};

const haircut: OfferListing = {
  title: 'Fade and lineup',
  kind: 'service',
  price_cents: 2500,
  price_unit: 'session',
  duration_minutes: 45,
  negotiable: false,
  quantity: 1,
};

function offer(overrides: Partial<Offer> = {}): Offer {
  return {
    id: 'offer-1',
    conversation_id: 'conv-1',
    listing_id: 'listing-1',
    created_by: 'buyer-1',
    parent_offer_id: null,
    amount_cents: 1500,
    quantity: 1,
    proposed_times: null,
    accepted_time: null,
    status: 'pending',
    expires_at: hoursFromNow(48),
    responded_at: null,
    created_at: now.toISOString(),
    ...overrides,
  };
}

async function renderCard(
  props: Partial<Parameters<typeof OfferCard>[0]> & { offer: Offer; listing?: OfferListing },
) {
  const handlers = {
    onAccept: jest.fn(),
    onCounter: jest.fn(),
    onDecline: jest.fn(),
    onWithdraw: jest.fn(),
  };
  await render(
    <OfferCard
      listing={lamp}
      mine={false}
      otherName="Bea"
      busy={false}
      now={now}
      {...handlers}
      {...props}
    />,
  );
  return handlers;
}

describe('OfferCard', () => {
  it('lets the other person accept, counter or decline an open offer', async () => {
    const user = userEvent.setup();
    const { onAccept, onCounter, onDecline } = await renderCard({ offer: offer() });
    await screen.findByText('$15');

    expect(screen.getByText('Listed at $20')).toBeOnTheScreen();
    expect(screen.getByText('Expires in 2 days')).toBeOnTheScreen();
    expect(screen.getByText('Bea · Offer')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Accept' }));
    await user.press(screen.getByRole('button', { name: 'Counter' }));
    await user.press(screen.getByRole('button', { name: 'Decline' }));
    expect(onAccept).toHaveBeenCalledWith(null);
    expect(onCounter).toHaveBeenCalledTimes(1);
    expect(onDecline).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Withdraw' })).not.toBeOnTheScreen();
  });

  it('lets whoever made the offer withdraw it, and nothing else', async () => {
    const user = userEvent.setup();
    const { onWithdraw } = await renderCard({ offer: offer(), mine: true });
    await screen.findByText('You · Offer');

    expect(screen.getByText('Waiting for Bea to reply.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Withdraw' }));
    expect(onWithdraw).toHaveBeenCalledTimes(1);
  });

  it('has no actions once answered', async () => {
    await render(
      <OfferCard
        offer={offer({ status: 'accepted', parent_offer_id: 'offer-0' })}
        listing={lamp}
        mine={false}
        otherName="Sam"
        busy={false}
        now={now}
        onAccept={jest.fn()}
        onCounter={jest.fn()}
        onDecline={jest.fn()}
        onWithdraw={jest.fn()}
      />,
    );
    expect(screen.getByText('Sam · Counteroffer')).toBeOnTheScreen();
    expect(screen.getByText('Accepted')).toBeOnTheScreen();
    expect(screen.queryByRole('button')).not.toBeOnTheScreen();
  });

  it('shows a lapsed offer as expired before the server catches up', async () => {
    await renderCard({ offer: offer({ expires_at: hoursFromNow(-0.1) }) });
    await screen.findByText('Expired');
    expect(screen.queryByText('Waiting for a reply')).not.toBeOnTheScreen();
    expect(screen.queryByRole('button')).not.toBeOnTheScreen();
  });

  it('turns off the buttons while an answer is being sent', async () => {
    await renderCard({ offer: offer(), busy: true });
    expect(await screen.findByRole('button', { name: 'Accept' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Counter' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Decline' })).toBeDisabled();
  });

  it('makes the provider pick one of the requested times to confirm a booking', async () => {
    const user = userEvent.setup();
    const past = hoursFromNow(-2);
    const tomorrow = hoursFromNow(20);
    const later = hoursFromNow(24);
    const { onAccept } = await renderCard({
      offer: offer({ amount_cents: 2500, proposed_times: [past, tomorrow, later] }),
      listing: haircut,
    });

    const confirm = await screen.findByRole('button', { name: 'Confirm time' });
    expect(screen.getByText('Pick a time that works')).toBeOnTheScreen();
    expect(screen.queryByText(/Listed at/)).not.toBeOnTheScreen();
    expect(confirm).toBeDisabled();

    const [first, second, third] = screen.getAllByRole('radio');
    expect(first).toBeDisabled();
    await user.press(second!);
    await user.press(third!);
    await user.press(confirm);
    expect(onAccept).toHaveBeenCalledWith(later);
  });

  it('picks the only time that is still ahead', async () => {
    const user = userEvent.setup();
    const time = hoursFromNow(3);
    const { onAccept } = await renderCard({
      offer: offer({ amount_cents: 2500, proposed_times: [hoursFromNow(-1), time] }),
      listing: haircut,
    });
    await user.press(await screen.findByRole('button', { name: 'Confirm time' }));
    expect(onAccept).toHaveBeenCalledWith(time);
  });
});

describe('offerTitle', () => {
  it('names offers and booking requests', () => {
    expect(offerTitle({ parent_offer_id: null }, 'item')).toBe('Offer');
    expect(offerTitle({ parent_offer_id: 'o1' }, 'item')).toBe('Counteroffer');
    expect(offerTitle({ parent_offer_id: null }, 'service')).toBe('Booking request');
    expect(offerTitle({ parent_offer_id: 'o1' }, 'service')).toBe('New times');
  });
});
