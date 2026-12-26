import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { Notice } from '../notice';

describe('Notice', () => {
  it('has no close button unless it can be dismissed', async () => {
    await render(<Notice title="Saved" body="Your draft is saved." />);
    expect(screen.getByText('Your draft is saved.')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeOnTheScreen();
  });

  it('calls onDismiss from its close button', async () => {
    const user = userEvent.setup();
    const onDismiss = jest.fn();
    await render(<Notice tone="warning" body="Keep payments in Cirqlu." onDismiss={onDismiss} />);
    await user.press(screen.getByRole('button', { name: 'Dismiss' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
