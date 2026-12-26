import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';

import type { DomainCheck } from '@/features/auth/api';

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
const mockCheck = jest.fn<(email: string) => Promise<DomainCheck>>();
const mockSendCode = jest.fn<(email: string) => Promise<void>>();
const mockPasswordSignIn = jest.fn<(email: string, password: string) => Promise<void>>();
const mockOpenBrowser = jest.fn<(url: string) => Promise<unknown>>();

jest.mock('expo-router', () => ({
  router: { push: (route: unknown) => mockPush(route), back: () => mockBack() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (url: string) => mockOpenBrowser(url) }));
jest.mock('@/lib/env', () => ({ env: { websiteUrl: 'https://cirqlu.example' } }));
jest.mock('@/features/auth/api', () => ({
  checkEmailDomain: (email: string) => mockCheck(email),
  sendSignInCode: (email: string) => mockSendCode(email),
  signInWithPassword: (email: string, password: string) => mockPasswordSignIn(email, password),
}));

// eslint-disable-next-line import/first
import EmailScreen from '@/app/(auth)/email';
// eslint-disable-next-line import/first
import PasswordScreen from '@/app/(auth)/password';

const campus = { id: 'c1', name: 'Demo University', slug: 'demo' };

describe('EmailScreen', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockCheck.mockReset();
    mockSendCode.mockReset().mockResolvedValue(undefined);
    mockOpenBrowser.mockReset().mockResolvedValue({ type: 'opened' });
  });

  it('emails students a code', async () => {
    const user = userEvent.setup();
    mockCheck.mockResolvedValue({ valid: true, supported: true, campus });
    await render(<EmailScreen />);
    await user.type(screen.getByTestId('email-input'), 'kim@demo.edu');
    await user.press(screen.getByRole('button', { name: 'Send code' }));

    expect(mockSendCode).toHaveBeenCalledWith('kim@demo.edu');
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/verify',
      params: { email: 'kim@demo.edu', campus: 'Demo University' },
    });
  });

  it('asks review accounts for their password instead of sending a code', async () => {
    const user = userEvent.setup();
    mockCheck.mockResolvedValue({ valid: true, supported: true, campus, password: true });
    await render(<EmailScreen />);
    await user.type(screen.getByTestId('email-input'), 'review@cirqlu.test');
    await user.press(screen.getByRole('button', { name: 'Send code' }));

    expect(mockSendCode).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/password',
      params: { email: 'review@cirqlu.test', campus: 'Demo University' },
    });
  });

  it('links to the Terms and Privacy Policy it asks people to agree to', async () => {
    const user = userEvent.setup();
    await render(<EmailScreen />);
    expect(screen.getByTestId('terms-notice')).toHaveTextContent(
      "By continuing, you agree to Cirqlu's Terms of Service and Privacy Policy.",
    );

    await user.press(screen.getByText('Terms of Service'));
    expect(mockOpenBrowser).toHaveBeenLastCalledWith('https://cirqlu.example/terms/');
    await user.press(screen.getByText('Privacy Policy'));
    expect(mockOpenBrowser).toHaveBeenLastCalledWith('https://cirqlu.example/privacy/');
  });
});

describe('PasswordScreen', () => {
  beforeEach(() => {
    mockParams = { email: 'review@cirqlu.test', campus: 'Demo University' };
    mockBack.mockReset();
    mockPasswordSignIn.mockReset().mockResolvedValue(undefined);
  });

  it('signs in with the password', async () => {
    const user = userEvent.setup();
    await render(<PasswordScreen />);
    expect(screen.getByText(/is a review account/)).toBeOnTheScreen();
    expect(screen.getByTestId('password-sign-in')).toBeDisabled();

    await user.type(screen.getByTestId('password-input'), 'correct horse');
    await user.press(screen.getByTestId('password-sign-in'));
    expect(mockPasswordSignIn).toHaveBeenCalledWith('review@cirqlu.test', 'correct horse');
  });

  it('says when the password is wrong', async () => {
    const user = userEvent.setup();
    mockPasswordSignIn.mockRejectedValue({
      status: 400,
      code: 'invalid_credentials',
      message: 'Invalid login credentials',
    });
    await render(<PasswordScreen />);
    await user.type(screen.getByTestId('password-input'), 'wrong');
    await user.press(screen.getByTestId('password-sign-in'));
    expect(await screen.findByText("That email and password don't match.")).toBeOnTheScreen();
  });

  it('passes on the server refusing a password for a student address', async () => {
    const user = userEvent.setup();
    mockPasswordSignIn.mockRejectedValue({
      status: 403,
      message: 'Sign in with the code we email to your school address.',
    });
    await render(<PasswordScreen />);
    await user.type(screen.getByTestId('password-input'), 'anything');
    await user.press(screen.getByTestId('password-sign-in'));
    expect(
      await screen.findByText('Sign in with the code we email to your school address.'),
    ).toBeOnTheScreen();
  });

  it('goes back to change the email', async () => {
    const user = userEvent.setup();
    await render(<PasswordScreen />);
    await user.press(screen.getByRole('button', { name: 'Use a different email' }));
    expect(mockBack).toHaveBeenCalled();
  });
});
