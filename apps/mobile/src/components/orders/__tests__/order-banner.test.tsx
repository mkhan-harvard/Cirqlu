import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { testOrder } from '@/test/orders';

import { OrderBanner } from '../order-banner';

describe('OrderBanner', () => {
  it('lets the buyer pay straight from the chat', async () => {
    const user = userEvent.setup();
    const onPay = jest.fn();
    const onOpen = jest.fn();
    await render(<OrderBanner order={testOrder()} onOpen={onOpen} onPay={onPay} />);

    expect(screen.getByText('Waiting for payment')).toBeOnTheScreen();
    expect(screen.getByText('Total $27.24 · Buyer Protection')).toBeOnTheScreen();
    const pay = screen.getByRole('button', { name: 'Pay' });
    // Not nested in the button that opens the order, where screen readers couldn't reach it.
    expect(screen.getByRole('button', { name: /View order/ })).not.toContainElement(pay);
    await user.press(pay);
    expect(onPay).toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('shows the seller what they get, and opens the order', async () => {
    const user = userEvent.setup();
    const onOpen = jest.fn();
    await render(
      <OrderBanner
        order={testOrder({ status: 'paid', is_seller: true })}
        onOpen={onOpen}
        onPay={jest.fn()}
      />,
    );
    expect(screen.getByText('You get $25.00')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Pay' })).not.toBeOnTheScreen();
    await user.press(
      screen.getByRole('button', { name: 'Order: Paid, ready to meet. View order' }),
    );
    expect(onOpen).toHaveBeenCalled();
  });

  it('goes away once an order is cancelled or refunded', async () => {
    for (const status of ['cancelled', 'refunded'] as const) {
      await render(
        <OrderBanner order={testOrder({ status })} onOpen={jest.fn()} onPay={jest.fn()} />,
      );
      expect(screen.queryByTestId('order-banner')).not.toBeOnTheScreen();
    }
  });
});
