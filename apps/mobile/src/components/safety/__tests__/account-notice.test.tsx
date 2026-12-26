import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import type { AccountStatus } from '@/features/account/api';

const mockSuspension = jest.fn<() => AccountStatus | null>();
const mockContactSupport = jest.fn<(subject?: string) => Promise<boolean>>();

jest.mock('@/features/account/queries', () => ({ useSuspension: () => mockSuspension() }));
jest.mock('@/lib/support', () => ({
  contactSupport: (subject?: string) => mockContactSupport(subject),
}));

// eslint-disable-next-line import/first
import { AccountNotice, suspensionMessage } from '../account-notice';

const suspended: AccountStatus = {
  status: 'suspended',
  reason: 'Selling fake IDs',
  changed_at: '2026-12-01T15:00:00.000Z',
};

describe('suspensionMessage', () => {
  it('gives the reason as a sentence, then what the student can still do', () => {
    expect(suspensionMessage('Selling fake IDs')).toBe(
      "Selling fake IDs. You can still read your messages and finish paid orders, but you can't post, chat or buy until Cirqlu lifts it.",
    );
    expect(suspensionMessage('  Spam!  ')).toMatch(/^Spam! You can still/);
    expect(suspensionMessage(null)).toMatch(/^You can still read your messages/);
  });
});

describe('AccountNotice', () => {
  beforeEach(() => {
    mockSuspension.mockReset();
    mockContactSupport.mockReset().mockResolvedValue(true);
  });

  it('shows nothing while the account is active', async () => {
    mockSuspension.mockReturnValue(null);
    await render(<AccountNotice action="post listings" />);
    expect(screen.queryByTestId('account-notice')).not.toBeOnTheScreen();
  });

  it('says what the suspension stops, and why', async () => {
    mockSuspension.mockReturnValue(suspended);
    await render(<AccountNotice action="post listings" />);
    expect(
      screen.getByText("Your account is suspended, so you can't post listings"),
    ).toBeOnTheScreen();
    expect(screen.getByText(/^Selling fake IDs\. You can still read/)).toBeOnTheScreen();
  });

  it('opens an email to support', async () => {
    const user = userEvent.setup();
    mockSuspension.mockReturnValue(suspended);
    await render(<AccountNotice />);
    expect(screen.getByText('Your account is suspended')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Contact support' }));
    expect(mockContactSupport).toHaveBeenCalledWith('Suspended account');
  });
});
