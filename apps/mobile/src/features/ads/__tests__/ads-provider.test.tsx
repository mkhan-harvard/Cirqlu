import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Text } from 'react-native';
import mobileAds, { AdsConsent, MaxAdContentRating } from 'react-native-google-mobile-ads';

const mockRequestTracking = jest.fn<() => Promise<{ status: string }>>();
let mockTracking = 'undetermined';

jest.mock('@/providers/auth-provider', () => ({ useAuth: () => ({ session: { user: {} } }) }));
jest.mock('@/features/profile/queries', () => ({
  useMyProfile: () => ({ data: { onboarded_at: '2026-09-01T00:00:00Z' } }),
}));
jest.mock('expo-tracking-transparency', () => ({
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  isAvailable: () => true,
  getTrackingPermissionsAsync: async () => ({ status: mockTracking }),
  requestTrackingPermissionsAsync: () => mockRequestTracking(),
}));

// eslint-disable-next-line import/first
import { AdsProvider, useAds } from '../ads-provider';

function Probe() {
  const { ready, personalized, openAdChoices } = useAds();
  return (
    <Text testID="probe">
      {[
        ready ? 'ready' : 'off',
        personalized ? 'personalized' : 'general',
        openAdChoices ? 'choices' : 'no-choices',
      ].join(' ')}
    </Text>
  );
}

const consent = jest.mocked(AdsConsent);

describe('AdsProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTracking = 'undetermined';
    mockRequestTracking.mockReset().mockResolvedValue({ status: 'granted' });
    consent.gatherConsent.mockResolvedValue({ canRequestAds: true } as never);
    consent.getConsentInfo.mockResolvedValue({
      canRequestAds: true,
      privacyOptionsRequirementStatus: 'NOT_REQUIRED',
    } as never);
    consent.getGdprApplies.mockResolvedValue(false);
  });

  it('explains before iOS asks about tracking, then starts ads', async () => {
    const user = userEvent.setup();
    await render(
      <AdsProvider>
        <Probe />
      </AdsProvider>,
    );
    expect(await screen.findByText('Ads keep Cirqlu free')).toBeOnTheScreen();
    expect(screen.getByTestId('probe')).toHaveTextContent('off general no-choices');
    expect(mockRequestTracking).not.toHaveBeenCalled();
    expect(mobileAds().initialize).not.toHaveBeenCalled();

    await user.press(screen.getByRole('button', { name: 'Continue' }));
    expect(mockRequestTracking).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('ready personalized choices')).toBeOnTheScreen();
    expect(mobileAds().setRequestConfiguration).toHaveBeenCalledWith({
      maxAdContentRating: MaxAdContentRating.T,
    });
    expect(mobileAds().initialize).toHaveBeenCalledTimes(1);
  });

  it('starts non-personalized ads, without asking, for people who said no before', async () => {
    mockTracking = 'denied';
    await render(
      <AdsProvider>
        <Probe />
      </AdsProvider>,
    );
    expect(await screen.findByText('ready general choices')).toBeOnTheScreen();
    expect(screen.queryByText('Ads keep Cirqlu free')).not.toBeOnTheScreen();
    expect(mockRequestTracking).not.toHaveBeenCalled();
  });

  it('shows no ads where Google’s form rules them out', async () => {
    consent.gatherConsent.mockResolvedValue({ canRequestAds: false } as never);
    await render(
      <AdsProvider>
        <Probe />
      </AdsProvider>,
    );
    // The provider has finished once it reads the consent details for the Ad privacy row.
    await waitFor(() => expect(consent.getConsentInfo).toHaveBeenCalled());
    expect(screen.getByTestId('probe')).toHaveTextContent('off general no-choices');
    expect(screen.queryByText('Ads keep Cirqlu free')).not.toBeOnTheScreen();
    expect(mobileAds().initialize).not.toHaveBeenCalled();
  });
});
