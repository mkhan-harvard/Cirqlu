import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import type { Promotion, PromotionQuote } from '@/features/promotions/api';

let mockPromotion: { isSuccess: boolean; data: Promotion | null };
let mockQuote: { data: PromotionQuote | undefined };
const mockPromote = jest.fn<() => Promise<string>>();
const mockStop = jest.fn<() => Promise<void>>();
const mockConfirm = jest.fn<(options: { title: string }) => Promise<boolean>>();

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/confirm', () => ({
  confirmAction: (options: { title: string }) => mockConfirm(options),
}));
jest.mock('@/features/promotions/queries', () => ({
  useListingPromotion: () => mockPromotion,
  usePromotionQuote: () => mockQuote,
  usePromoteListing: () => ({ mutateAsync: mockPromote, isPending: false }),
  useStopPromotion: () => ({ mutateAsync: mockStop, isPending: false }),
}));

// eslint-disable-next-line import/first
import { PromotionCard } from '../promotion-card';

const desk = { id: 'listing-1', status: 'active' as const, price_cents: 2500 };
const inDays = (days: number) => new Date(Date.now() + days * 86_400_000 + 60_000).toISOString();

const running: Promotion = {
  id: 'promotion-1',
  status: 'active',
  rate_bps: 800,
  starts_at: new Date().toISOString(),
  ends_at: inDays(6),
  ended_at: null,
  impressions: 41,
  clicks: 3,
};

describe('PromotionCard', () => {
  beforeEach(() => {
    mockPromotion = { isSuccess: true, data: null };
    mockQuote = { data: { rate_bps: 800, fee_cents: 200, days: 7 } };
    mockPromote.mockReset().mockResolvedValue('promotion-1');
    mockStop.mockReset().mockResolvedValue(undefined);
    mockConfirm.mockReset().mockResolvedValue(true);
  });

  it('offers to promote a live listing and says the seller pays only on a sale', async () => {
    const user = userEvent.setup();
    await render(<PromotionCard listing={desk} />);
    expect(screen.getByText(/You pay 8% only if it sells while promoted/)).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Promote' }));
    expect(
      screen.getByText(/8% of the sale comes out of your payout: \$2\.00 at this price/),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Promote for 7 days' }));
    expect(mockPromote).toHaveBeenCalledTimes(1);
  });

  it('shows why promoting failed and keeps the sheet open', async () => {
    const user = userEvent.setup();
    mockPromote.mockRejectedValue(
      Object.assign(new Error('You can promote up to 10 listings at a time.'), { code: '22023' }),
    );
    await render(<PromotionCard listing={desk} />);
    await user.press(screen.getByRole('button', { name: 'Promote' }));
    await user.press(screen.getByRole('button', { name: 'Promote for 7 days' }));
    expect(
      await screen.findByText('You can promote up to 10 listings at a time.'),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Promote for 7 days' })).toBeOnTheScreen();
  });

  it('shows how a running promotion is doing, and stops it after asking', async () => {
    const user = userEvent.setup();
    mockPromotion = { isSuccess: true, data: running };
    await render(<PromotionCard listing={desk} />);
    expect(screen.getByText('6 days left')).toBeOnTheScreen();
    expect(screen.getByLabelText('41 views')).toBeOnTheScreen();
    expect(screen.getByLabelText('3 opens')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Promote' })).not.toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Stop promotion' }));
    expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Stop promoting?' }));
    expect(mockStop).toHaveBeenCalledTimes(1);
  });

  it('offers to promote again after a promotion ends, with how the last one did', async () => {
    mockPromotion = {
      isSuccess: true,
      data: { ...running, status: 'ended', ended_at: running.ends_at, impressions: 12, clicks: 1 },
    };
    await render(<PromotionCard listing={desk} />);
    expect(screen.getByText('Last time: seen 12 times · opened once')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Promote again' })).toBeOnTheScreen();
  });

  it('treats a promotion past its end as over, even before the job marks it ended', async () => {
    mockPromotion = { isSuccess: true, data: { ...running, ends_at: inDays(-1) } };
    await render(<PromotionCard listing={desk} />);
    expect(screen.getByRole('button', { name: 'Promote again' })).toBeOnTheScreen();
  });

  it('shows nothing for listings that can’t be promoted', async () => {
    const { rerender } = await render(<PromotionCard listing={{ ...desk, status: 'sold' }} />);
    expect(screen.toJSON()).toBeNull();
    await rerender(<PromotionCard listing={{ ...desk, price_cents: 50 }} />);
    expect(screen.toJSON()).toBeNull();
    await rerender(<PromotionCard listing={{ ...desk, status: 'draft' }} />);
    expect(screen.toJSON()).toBeNull();
  });
});
