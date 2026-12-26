import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

const mockOpenBrowser = jest.fn<(url: string) => Promise<unknown>>();

jest.mock('expo-web-browser', () => ({ openBrowserAsync: (url: string) => mockOpenBrowser(url) }));
jest.mock('expo-application', () => ({
  nativeApplicationVersion: '1.2.0',
  nativeBuildVersion: '34',
}));
jest.mock('@/lib/env', () => ({ env: { websiteUrl: 'https://cirqlu.example/' } }));

// eslint-disable-next-line import/first
import LegalScreen from '@/app/account/legal';

describe('LegalScreen', () => {
  beforeEach(() => {
    mockOpenBrowser.mockReset().mockResolvedValue({ type: 'opened' });
  });

  it('lists the policies and opens each on the website', async () => {
    const user = userEvent.setup();
    await render(<LegalScreen />);
    for (const label of [
      'Terms of Service',
      'Privacy Policy',
      'Buyer Protection',
      'Prohibited items',
      'Community guidelines',
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeOnTheScreen();
    }
    // Deleting an account has its own screen in Me.
    expect(screen.queryByText('Delete your account')).not.toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Buyer Protection' }));
    expect(mockOpenBrowser).toHaveBeenCalledWith('https://cirqlu.example/buyer-protection/');
  });

  it('shows the version and that Cirqlu is independent of any school', async () => {
    await render(<LegalScreen />);
    expect(screen.getByText('Version 1.2.0 (34)')).toBeOnTheScreen();
    expect(
      screen.getByText(/isn't affiliated with, endorsed by or sponsored by/),
    ).toBeOnTheScreen();
  });
});
