import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import type { DisputeReason } from '@cirqlu/shared';

import { DisputeSheet } from '../dispute-sheet';

type Input = { reason: DisputeReason; details: string };

describe('DisputeSheet', () => {
  it('asks what went wrong before reporting it', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn<(input: Input) => Promise<void>>().mockResolvedValue(undefined);
    const onClose = jest.fn();
    await render(<DisputeSheet visible onClose={onClose} onSubmit={onSubmit} />);

    await user.press(screen.getByRole('button', { name: 'Report problem' }));
    expect(screen.getByText('Pick what went wrong.')).toBeOnTheScreen();
    expect(screen.getByText('Tell us what happened in a sentence or two.')).toBeOnTheScreen();
    expect(onSubmit).not.toHaveBeenCalled();

    await user.press(screen.getByRole('radio', { name: 'Damaged or broken' }));
    await user.type(screen.getByLabelText('What happened?'), 'The lamp switch is broken.');
    await user.press(screen.getByRole('button', { name: 'Report problem' }));

    expect(onSubmit).toHaveBeenCalledWith({
      reason: 'damaged',
      details: 'The lamp switch is broken.',
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps the sheet open and shows the error when reporting fails', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn<(input: Input) => Promise<void>>().mockRejectedValue(
      Object.assign(new Error('Problems can be reported until the protection window ends.'), {
        code: '22023',
      }),
    );
    const onClose = jest.fn();
    await render(<DisputeSheet visible onClose={onClose} onSubmit={onSubmit} />);

    await user.press(screen.getByRole('radio', { name: "I didn't get it" }));
    await user.type(screen.getByLabelText('What happened?'), 'Never showed up at all.');
    await user.press(screen.getByRole('button', { name: 'Report problem' }));

    expect(
      await screen.findByText('Problems can be reported until the protection window ends.'),
    ).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
  });
});
