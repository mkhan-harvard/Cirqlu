import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

const mockPush = jest.fn();
const mockRefetch = jest.fn();
const mockConfirm = jest.fn<(options: { title: string }) => Promise<boolean>>();
const mockDelete = jest.fn<() => Promise<void>>();
let mockBlockers: string[] = [];

jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('@/lib/confirm', () => ({
  confirmAction: (options: { title: string }) => mockConfirm(options),
}));
jest.mock('@/features/account/queries', () => ({
  useDeletionBlockers: () => ({
    isPending: false,
    isError: false,
    data: mockBlockers,
    refetch: mockRefetch,
  }),
  useDeleteAccount: () => ({ mutateAsync: mockDelete, isPending: false }),
}));

// eslint-disable-next-line import/first
import DeleteAccountScreen from '@/app/account/delete';

describe('DeleteAccountScreen', () => {
  beforeEach(() => {
    mockBlockers = [];
    mockPush.mockReset();
    mockRefetch.mockReset();
    mockConfirm.mockReset().mockResolvedValue(true);
    mockDelete.mockReset().mockResolvedValue(undefined);
  });

  it('says what goes and what stays, and deletes after asking', async () => {
    const user = userEvent.setup();
    await render(<DeleteAccountScreen />);
    expect(screen.getByText('Your profile, photo and bio')).toBeOnTheScreen();
    expect(screen.getByText(/stay for the other people in them/)).toBeOnTheScreen();
    expect(screen.queryByTestId('deletion-blockers')).not.toBeOnTheScreen();

    await user.press(screen.getByTestId('confirm-delete-account'));
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Delete your account?' }),
    );
    expect(mockDelete).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the student changes their mind', async () => {
    const user = userEvent.setup();
    mockConfirm.mockResolvedValue(false);
    await render(<DeleteAccountScreen />);
    await user.press(screen.getByTestId('confirm-delete-account'));
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('explains what has to finish first, and blocks deleting until then', async () => {
    const user = userEvent.setup();
    mockBlockers = ['You have an order in progress. Finish or cancel it first.'];
    await render(<DeleteAccountScreen />);
    expect(
      screen.getByText('You have an order in progress. Finish or cancel it first.'),
    ).toBeOnTheScreen();
    expect(screen.getByTestId('confirm-delete-account')).toBeDisabled();

    await user.press(screen.getByRole('button', { name: 'Orders' }));
    expect(mockPush).toHaveBeenCalledWith('/orders');
  });

  it('shows why deleting failed and checks again', async () => {
    const user = userEvent.setup();
    mockDelete.mockRejectedValue(
      Object.assign(new Error('You have money waiting in earnings. Cash it out first.'), {
        name: 'AppError',
      }),
    );
    await render(<DeleteAccountScreen />);
    await user.press(screen.getByTestId('confirm-delete-account'));
    expect(
      await screen.findByText('You have money waiting in earnings. Cash it out first.'),
    ).toBeOnTheScreen();
    expect(mockRefetch).toHaveBeenCalled();
  });
});
