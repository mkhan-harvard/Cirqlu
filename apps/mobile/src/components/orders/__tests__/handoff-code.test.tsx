import { describe, expect, it } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { HandoffCode } from '../handoff-code';

describe('HandoffCode', () => {
  it('keeps the code hidden until the buyer asks for it', async () => {
    const user = userEvent.setup();
    await render(
      <HandoffCode
        orderId="7d3f1c2a-1111-4c8e-9b55-0a1b2c3d4e5f"
        code="042917"
        sellerName="Sam"
        service={false}
      />,
    );
    expect(screen.queryByTestId('handoff-code')).not.toBeOnTheScreen();
    expect(screen.getByText(/once you've checked the item/)).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Show my code' }));
    expect(screen.getByTestId('handoff-code')).toHaveTextContent('042 917');
    expect(screen.getByLabelText('QR code with your handoff code')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Hide code' }));
    expect(screen.queryByTestId('handoff-code')).not.toBeOnTheScreen();
  });
});
