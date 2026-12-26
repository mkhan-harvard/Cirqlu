import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { renderHook } from '@testing-library/react-native';

type SheetResult = { error?: { code: string; message: string; localizedMessage?: string } };

const mockInitPaymentSheet = jest.fn<(params: Record<string, unknown>) => Promise<SheetResult>>();
const mockPresentPaymentSheet = jest.fn<() => Promise<SheetResult>>();
const mockStartCheckout = jest.fn<(orderId: string) => Promise<unknown>>();
const mockTrack = jest.fn();

jest.mock('@stripe/stripe-react-native', () => ({
  useStripe: () => ({
    initPaymentSheet: mockInitPaymentSheet,
    presentPaymentSheet: mockPresentPaymentSheet,
  }),
}));
jest.mock('expo-linking', () => ({ createURL: (path: string) => `cirqlu://${path}` }));
jest.mock('@/lib/env', () => ({ env: { stripePublishableKey: 'pk_test_123' } }));
jest.mock('@/lib/analytics', () => ({
  track: (...args: unknown[]) => mockTrack(...args),
}));
jest.mock('../api', () => ({
  startCheckout: (orderId: string) => mockStartCheckout(orderId),
}));
jest.mock('@/lib/functions', () => ({
  AppError: class AppError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.name = 'AppError';
      this.status = status;
    }
  },
}));

// eslint-disable-next-line import/first
import { usePayOrder } from '../pay';

const awaitingPayment = {
  status: 'awaiting_payment',
  payment_intent_id: 'pi_123',
  client_secret: 'pi_123_secret_abc',
  amount_cents: 2724,
  payment_due_at: '2026-12-01T15:30:00.000Z',
};

const order = {
  id: 'order-1',
  listing_id: 'listing-1',
  kind: 'item' as const,
  item_cents: 2500,
  buyer_fee_cents: 224,
  total_cents: 2724,
  promo_fee_cents: 200,
  offer_id: null,
};

async function payHook() {
  const { result } = await renderHook(() => usePayOrder());
  return result.current;
}

describe('usePayOrder', () => {
  beforeEach(() => {
    mockInitPaymentSheet.mockReset().mockResolvedValue({});
    mockPresentPaymentSheet.mockReset().mockResolvedValue({});
    mockStartCheckout.mockReset();
    mockTrack.mockReset();
  });

  it('pays with PaymentSheet, then records the payment', async () => {
    mockStartCheckout
      .mockResolvedValueOnce(awaitingPayment)
      .mockResolvedValueOnce({ status: 'paid' });
    const pay = await payHook();

    await expect(pay(order, 'sam@college.edu')).resolves.toBe('paid');
    expect(mockStartCheckout).toHaveBeenCalledTimes(2);
    expect(mockStartCheckout).toHaveBeenCalledWith('order-1');
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith('order_paid', {
      listing_id: 'listing-1',
      order_id: 'order-1',
      kind: 'item',
      item_cents: 2500,
      buyer_fee_cents: 224,
      total_cents: 2724,
      promoted: true,
      from_offer: false,
    });
    expect(mockInitPaymentSheet).toHaveBeenCalledWith(
      expect.objectContaining({
        merchantDisplayName: 'Cirqlu',
        paymentIntentClientSecret: 'pi_123_secret_abc',
        primaryButtonLabel: 'Pay $27.24',
        returnURL: 'cirqlu://stripe-redirect',
        defaultBillingDetails: { email: 'sam@college.edu' },
        googlePay: expect.objectContaining({ testEnv: true, currencyCode: 'USD' }),
      }),
    );
  });

  it('reports a closed sheet as canceled without asking again', async () => {
    mockStartCheckout.mockResolvedValue(awaitingPayment);
    mockPresentPaymentSheet.mockResolvedValue({
      error: { code: 'Canceled', message: 'The payment flow has been canceled' },
    });
    const pay = await payHook();

    await expect(pay(order, null)).resolves.toBe('canceled');
    expect(mockStartCheckout).toHaveBeenCalledTimes(1);
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it("skips the sheet when the order doesn't need paying anymore", async () => {
    mockStartCheckout.mockResolvedValue({ status: 'paid' });
    const pay = await payHook();

    await expect(pay(order, null)).resolves.toBe('paid');
    expect(mockInitPaymentSheet).not.toHaveBeenCalled();
    // Paid earlier (another tap, another phone): that payment was already counted.
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it("shows Stripe's message when the card is declined", async () => {
    mockStartCheckout.mockResolvedValue(awaitingPayment);
    mockPresentPaymentSheet.mockResolvedValue({
      error: {
        code: 'Failed',
        message: 'card_declined',
        localizedMessage: 'Your card was declined.',
      },
    });
    const pay = await payHook();

    await expect(pay(order, null)).rejects.toThrow('Your card was declined.');
    expect(mockTrack).not.toHaveBeenCalled();
  });
});
