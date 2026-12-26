import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { ReviewForm } from '../review-form';

describe('ReviewForm', () => {
  it('needs stars, then sends them with any words', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn<(input: { rating: number; body?: string }) => Promise<void>>();
    onSubmit.mockResolvedValue(undefined);
    await render(<ReviewForm otherName="Sam" onSubmit={onSubmit} />);

    const post = screen.getByRole('button', { name: 'Post review' });
    expect(post).toBeDisabled();
    await user.press(screen.getByRole('radio', { name: '4 stars' }));
    expect(screen.getByRole('radio', { name: '4 stars' })).toBeChecked();
    await user.type(screen.getByLabelText('Add a few words (optional)'), '  Easy pickup. ');
    await user.press(post);

    expect(onSubmit).toHaveBeenCalledWith({ rating: 4, body: 'Easy pickup.' });
  });

  it('leaves out an empty review body', async () => {
    const user = userEvent.setup();
    const onSubmit = jest.fn<(input: { rating: number; body?: string }) => Promise<void>>();
    onSubmit.mockResolvedValue(undefined);
    await render(<ReviewForm otherName="Sam" onSubmit={onSubmit} />);

    await user.press(screen.getByRole('radio', { name: '1 star' }));
    await user.press(screen.getByRole('button', { name: 'Post review' }));
    expect(onSubmit).toHaveBeenCalledWith({ rating: 1 });
  });
});
