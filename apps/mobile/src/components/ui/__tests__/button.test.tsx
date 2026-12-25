import { describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import { Button } from '../button';
import { TextField } from '../text-field';

describe('Button', () => {
  it('calls onPress', async () => {
    const user = userEvent.setup();
    const onPress = jest.fn();
    await render(<Button title="Send code" onPress={onPress} />);
    await user.press(screen.getByRole('button', { name: 'Send code' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('ignores presses while loading and says it is busy', async () => {
    const user = userEvent.setup();
    const onPress = jest.fn();
    await render(<Button title="Send code" loading onPress={onPress} />);
    const button = screen.getByRole('button');
    await user.press(button);
    expect(onPress).not.toHaveBeenCalled();
    expect(button).toBeDisabled();
    expect(button).toBeBusy();
    expect(screen.queryByText('Send code')).not.toBeOnTheScreen();
  });

  it('ignores presses when disabled', async () => {
    const user = userEvent.setup();
    const onPress = jest.fn();
    await render(<Button title="Sign in" disabled onPress={onPress} />);
    await user.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('TextField', () => {
  it('is labelled for screen readers and reports typing', async () => {
    const user = userEvent.setup();
    const onChangeText = jest.fn();
    await render(<TextField label="Username" onChangeText={onChangeText} />);
    await user.type(screen.getByLabelText('Username'), 'riley');
    expect(onChangeText).toHaveBeenLastCalledWith('riley');
  });

  it('shows the error instead of the hint', async () => {
    await render(
      <TextField label="Username" hint="3-20 letters" error="That username is taken." />,
    );
    expect(screen.getByText('That username is taken.')).toBeOnTheScreen();
    expect(screen.queryByText('3-20 letters')).not.toBeOnTheScreen();
  });

  it('shows the hint when there is no error', async () => {
    await render(<TextField label="Username" hint="3-20 letters" />);
    expect(screen.getByText('3-20 letters')).toBeOnTheScreen();
  });
});
