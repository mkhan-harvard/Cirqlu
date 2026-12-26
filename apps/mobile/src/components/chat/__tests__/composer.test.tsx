import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { Composer } from '../composer';

describe('Composer', () => {
  it('sends the trimmed text and clears the box', async () => {
    const user = userEvent.setup();
    const onSend = jest.fn();
    await render(<Composer onSend={onSend} onPickPhoto={jest.fn()} />);

    const send = screen.getByRole('button', { name: 'Send' });
    expect(send).toBeDisabled();

    await user.type(screen.getByLabelText('Message'), '   ');
    expect(send).toBeDisabled();

    await user.type(screen.getByLabelText('Message'), 'Is it still available?  ');
    await user.press(send);

    expect(onSend).toHaveBeenCalledWith('Is it still available?');
    expect(screen.getByLabelText('Message')).toHaveDisplayValue('');
  });

  it('warns while someone suggests paying outside the app', async () => {
    const user = userEvent.setup();
    await render(<Composer onSend={jest.fn()} onPickPhoto={jest.fn()} />);
    expect(screen.queryByTestId('composer-warning')).not.toBeOnTheScreen();

    await user.type(screen.getByLabelText('Message'), 'Can I just Venmo you?');
    expect(screen.getByTestId('composer-warning')).toHaveTextContent(/Buyer Protection/);
  });

  it('opens the photo picker', async () => {
    const user = userEvent.setup();
    const onPickPhoto = jest.fn();
    await render(<Composer onSend={jest.fn()} onPickPhoto={onPickPhoto} />);
    await user.press(screen.getByRole('button', { name: 'Send a photo' }));
    expect(onPickPhoto).toHaveBeenCalledTimes(1);
  });

  it('does nothing while disabled', async () => {
    const user = userEvent.setup();
    const onSend = jest.fn();
    const onPickPhoto = jest.fn();
    await render(<Composer onSend={onSend} onPickPhoto={onPickPhoto} disabled />);
    await user.press(screen.getByRole('button', { name: 'Send a photo' }));
    await user.press(screen.getByRole('button', { name: 'Send' }));
    expect(onPickPhoto).not.toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();
  });
});
