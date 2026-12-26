import { describe, expect, it } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { testOrder } from '@/test/orders';

import { PriceBreakdown } from '../price-breakdown';

describe('PriceBreakdown', () => {
  it('shows the buyer the price, Buyer Protection and the total', async () => {
    await render(<PriceBreakdown amounts={testOrder()} asSeller={false} />);
    expect(screen.getByLabelText('Price: $25.00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Buyer Protection: $2.24')).toBeOnTheScreen();
    expect(screen.getByLabelText('Total: $27.24')).toBeOnTheScreen();
  });

  it('shows the seller what they get, after any promotion fee', async () => {
    await render(
      <PriceBreakdown
        amounts={testOrder({ quantity: 2, promo_fee_cents: 200, seller_payout_cents: 2300 })}
        asSeller
      />,
    );
    expect(screen.getByLabelText('Price (2): $25.00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Promotion fee: −$2.00')).toBeOnTheScreen();
    expect(screen.getByLabelText('You get: $23.00')).toBeOnTheScreen();
    expect(screen.queryByText('Buyer Protection')).not.toBeOnTheScreen();
  });
});
