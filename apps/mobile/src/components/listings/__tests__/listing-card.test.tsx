import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { screen, userEvent } from '@testing-library/react-native';

import type { ListingCardData } from '@/features/listings/api';
import { renderWithQueries } from '@/test/render';

import { cardDetails, ListingCard } from '../listing-card';

const mockPush = jest.fn();
const mockOpened = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/features/promotions/activity', () => ({
  promotionActivity: { opened: (id: string) => mockOpened(id), seen: jest.fn() },
}));
jest.mock('@/lib/supabase', () => ({
  supabase: {
    storage: {
      from: (bucket: string) => ({
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://storage.test/${bucket}/${path}` },
        }),
      }),
    },
  },
}));

const fridge: ListingCardData = {
  id: 'listing-1',
  kind: 'item',
  title: 'Mini fridge, 3.2 cu ft',
  price_cents: 6000,
  price_unit: 'each',
  condition: 'like_new',
  duration_minutes: null,
  negotiable: true,
  cover_thumb_path: null,
  category_id: 'cat-furniture',
  status: 'active',
  seller_id: 'seller-1',
  shop_id: null,
  favorites_count: 0,
  bumped_at: '2026-10-01T12:00:00Z',
};

const haircut: ListingCardData = {
  ...fridge,
  id: 'listing-2',
  kind: 'service',
  title: 'Fade, taper or lineup',
  price_cents: 2000,
  price_unit: 'session',
  condition: null,
  duration_minutes: 45,
  negotiable: false,
  category_id: 'cat-hair',
};

describe('ListingCard', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockOpened.mockReset();
  });

  it('shows the price, title and condition of an item', async () => {
    await renderWithQueries(<ListingCard listing={fridge} />);
    expect(screen.getByText('$60')).toBeOnTheScreen();
    expect(screen.getByText('Mini fridge, 3.2 cu ft')).toBeOnTheScreen();
    expect(screen.getByText('Like new · Negotiable')).toBeOnTheScreen();
  });

  it('shows the rate and length of a service', async () => {
    await renderWithQueries(<ListingCard listing={haircut} />);
    expect(screen.getByText('$20/session')).toBeOnTheScreen();
    expect(screen.getByText('45 min')).toBeOnTheScreen();
  });

  it('opens the listing when pressed', async () => {
    const user = userEvent.setup();
    await renderWithQueries(<ListingCard listing={fridge} />);
    await user.press(screen.getByRole('button', { name: 'Mini fridge, 3.2 cu ft, $60' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/listing/[id]',
      params: { id: 'listing-1' },
    });
  });

  it('shows a status badge on the seller’s own lists only', async () => {
    const sold = { ...fridge, status: 'sold' as const };
    const { rerender } = await renderWithQueries(<ListingCard listing={sold} />);
    expect(screen.queryByText('Sold')).not.toBeOnTheScreen();
    await rerender(<ListingCard listing={sold} showStatus />);
    expect(screen.getByText('Sold')).toBeOnTheScreen();
  });

  it('labels a promoted listing and counts the open for its seller', async () => {
    const user = userEvent.setup();
    await renderWithQueries(<ListingCard listing={fridge} promoted />);
    expect(screen.getByText('Promoted')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Promoted: Mini fridge, 3.2 cu ft, $60' }));
    expect(mockOpened).toHaveBeenCalledWith('listing-1');
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/listing/[id]',
      params: { id: 'listing-1' },
    });
  });

  it('counts nothing when an ordinary card or the seller’s own card is opened', async () => {
    const user = userEvent.setup();
    const { rerender } = await renderWithQueries(<ListingCard listing={fridge} />);
    expect(screen.queryByText('Promoted')).not.toBeOnTheScreen();
    await user.press(screen.getByTestId('listing-card-listing-1'));

    await rerender(<ListingCard listing={fridge} promoted showStatus />);
    expect(screen.getByText('Promoted')).toBeOnTheScreen();
    await user.press(screen.getByTestId('listing-card-listing-1'));

    expect(mockPush).toHaveBeenCalledTimes(2);
    expect(mockOpened).not.toHaveBeenCalled();
  });
});

describe('cardDetails', () => {
  it('leaves out "Negotiable" on free listings', () => {
    expect(cardDetails({ ...fridge, price_cents: 0 })).toBe('Like new');
  });
});
