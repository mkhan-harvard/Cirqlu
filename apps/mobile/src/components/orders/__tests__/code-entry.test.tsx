import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

const mockScan = { value: '' };

// The camera can't run under Jest: a button stands in for scanning a QR code.
jest.mock('../code-scanner', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { Pressable, Text } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    canScanCodes: true,
    CodeScanner: ({ visible, onScanned }: { visible: boolean; onScanned: (v: string) => void }) =>
      visible
        ? createElement(
            Pressable,
            { accessibilityRole: 'button', onPress: () => onScanned(mockScan.value) },
            createElement(Text, null, 'Fake scan'),
          )
        : null,
  };
});

// eslint-disable-next-line import/first
import { CodeEntry } from '../code-entry';

const ORDER = '7d3f1c2a-1111-4c8e-9b55-0a1b2c3d4e5f';

describe('CodeEntry', () => {
  let onSubmit: jest.Mock<(code: string) => Promise<string | null>>;
  beforeEach(() => {
    onSubmit = jest.fn<(code: string) => Promise<string | null>>().mockResolvedValue(null);
  });

  it('takes the code however it is typed and sends the digits', async () => {
    const user = userEvent.setup();
    await render(<CodeEntry orderId={ORDER} buyerName="Ana" onSubmit={onSubmit} />);
    const confirm = screen.getByRole('button', { name: 'Confirm handoff' });
    expect(confirm).toBeDisabled();

    await user.type(screen.getByLabelText("Ana's 6-digit code"), '123-456');
    expect(screen.getByLabelText("Ana's 6-digit code")).toHaveDisplayValue('123 456');
    await user.press(confirm);
    expect(onSubmit).toHaveBeenCalledWith('123456');
  });

  it('shows why a code was refused and clears the box', async () => {
    const user = userEvent.setup();
    onSubmit.mockResolvedValue("That code isn't right. 4 tries left.");
    await render(<CodeEntry orderId={ORDER} buyerName="Ana" onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("Ana's 6-digit code"), '111111');
    await user.press(screen.getByRole('button', { name: 'Confirm handoff' }));
    expect(await screen.findByText("That code isn't right. 4 tries left.")).toBeOnTheScreen();
    expect(screen.getByLabelText("Ana's 6-digit code")).toHaveDisplayValue('');
  });

  it("confirms with a scanned QR code, but not another order's", async () => {
    const user = userEvent.setup();
    await render(<CodeEntry orderId={ORDER} buyerName="Ana" onSubmit={onSubmit} />);

    mockScan.value = 'cirqlu://handoff/11111111-2222-4333-8444-555555555555/042917';
    await user.press(screen.getByRole('button', { name: 'Scan their QR code' }));
    await user.press(screen.getByRole('button', { name: 'Fake scan' }));
    expect(screen.getByText('That code is for a different order.')).toBeOnTheScreen();
    expect(onSubmit).not.toHaveBeenCalled();

    mockScan.value = `cirqlu://handoff/${ORDER}/042917`;
    await user.press(screen.getByRole('button', { name: 'Scan their QR code' }));
    await user.press(screen.getByRole('button', { name: 'Fake scan' }));
    expect(onSubmit).toHaveBeenCalledWith('042917');
  });
});
