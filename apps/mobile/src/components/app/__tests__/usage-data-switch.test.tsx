import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockRead = jest.fn<() => Promise<boolean>>();
const mockSet = jest.fn<(share: boolean) => Promise<void>>();

jest.mock('@/lib/analytics', () => ({
  readSharingUsage: () => mockRead(),
  setSharingUsage: (share: boolean) => mockSet(share),
}));

// eslint-disable-next-line import/first
import { UsageDataSwitch } from '../usage-data-switch';

describe('UsageDataSwitch', () => {
  beforeEach(() => {
    mockRead.mockReset();
    mockSet.mockReset().mockResolvedValue(undefined);
  });

  it('shows the saved choice and changes it', async () => {
    mockRead.mockResolvedValue(false);
    await render(<UsageDataSwitch />);
    const toggle = screen.getByTestId('usage-data-switch');
    await waitFor(() => expect(toggle.props.value).toBe(false));

    fireEvent(toggle, 'valueChange', true);
    expect(mockSet).toHaveBeenCalledWith(true);
    await waitFor(() => expect(screen.getByTestId('usage-data-switch').props.value).toBe(true));
  });

  it('says what is and isn’t shared', async () => {
    mockRead.mockResolvedValue(true);
    await render(<UsageDataSwitch />);
    expect(screen.getByText('Share usage data')).toBeTruthy();
    expect(screen.getByText(/Never your messages, emails or payment details/)).toBeTruthy();
  });
});
