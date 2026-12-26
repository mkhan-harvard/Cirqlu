import * as Linking from 'expo-linking';
import {
  getTrackingPermissionsAsync,
  isAvailable,
  PermissionStatus,
  requestTrackingPermissionsAsync,
} from 'expo-tracking-transparency';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import mobileAds, {
  AdsConsent,
  AdsConsentPrivacyOptionsRequirementStatus,
  MaxAdContentRating,
} from 'react-native-google-mobile-ads';

import { TrackingExplainer } from '@/components/ads/tracking-explainer';
import { useMyProfile } from '@/features/profile/queries';
import { useAuth } from '@/providers/auth-provider';

import {
  ADS_OFF,
  allowsTracking,
  prepareAds,
  type AdsContextValue,
  type AdsState,
  type TrackingStatus,
} from './consent';

const AdsContext = createContext<AdsContextValue>({ ...ADS_OFF, openAdChoices: null });

/** Whether ads may load, and whether they may be personalized. */
export function useAds(): AdsContextValue {
  return useContext(AdsContext);
}

function toTrackingStatus(status: PermissionStatus): TrackingStatus {
  if (status === PermissionStatus.GRANTED) return 'granted';
  if (status === PermissionStatus.DENIED) return 'denied';
  return 'undetermined';
}

async function trackingStatus(): Promise<TrackingStatus> {
  if (Platform.OS !== 'ios' || !isAvailable()) return 'unavailable';
  return toTrackingStatus((await getTrackingPermissionsAsync()).status);
}

/** Where Google's form applies, the person's answer to personalized ads. */
async function personalizedAllowed(): Promise<boolean> {
  if (!(await AdsConsent.getGdprApplies())) return true;
  const choices = await AdsConsent.getUserChoices();
  return choices.selectPersonalisedAds && choices.createAPersonalisedAdsProfile;
}

async function startAds() {
  // Students are adults, but it's a campus app: nothing rated for mature audiences.
  await mobileAds().setRequestConfiguration({ maxAdContentRating: MaxAdContentRating.T });
  await mobileAds().initialize();
}

/**
 * Asks for ad consent once a student is signed in, then starts AdMob. Until then, and on
 * the web, no ads load. The tracking question comes after Cirqlu's own explanation.
 */
export function AdsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { data: profile } = useMyProfile();
  const signedIn = !!session && !!profile?.onboarded_at;
  const [ads, setAds] = useState<AdsState>(ADS_OFF);
  const [choicesRequired, setChoicesRequired] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const answer = useRef<((status: TrackingStatus) => void) | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (!signedIn || started.current) return;
    started.current = true;
    prepareAds({
      gatherConsent: () => AdsConsent.gatherConsent(),
      lastConsent: () => AdsConsent.getConsentInfo(),
      personalizedAllowed,
      trackingStatus,
      askTracking: () =>
        new Promise<TrackingStatus>((resolve) => {
          answer.current = resolve;
          setExplaining(true);
        }),
      startAds,
    }).then(
      (state) => {
        setAds(state);
        void AdsConsent.getConsentInfo().then(
          (info) =>
            setChoicesRequired(
              info.privacyOptionsRequirementStatus ===
                AdsConsentPrivacyOptionsRequirementStatus.REQUIRED,
            ),
          () => undefined,
        );
      },
      () => setAds(ADS_OFF),
    );
  }, [signedIn]);

  // Choices can change in Google's privacy options or in iOS Settings: check again when the
  // app comes back.
  const refresh = useCallback(async () => {
    const [form, tracking] = await Promise.all([
      personalizedAllowed().catch(() => false),
      trackingStatus().catch((): TrackingStatus => 'undetermined'),
    ]);
    const personalized = form && allowsTracking(tracking);
    setAds((current) =>
      current.ready && current.personalized !== personalized
        ? { ...current, personalized }
        : current,
    );
  }, []);
  useEffect(() => {
    if (!ads.ready) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => subscription.remove();
  }, [ads.ready, refresh]);

  const decide = (status: TrackingStatus) => {
    setExplaining(false);
    answer.current?.(status);
    answer.current = null;
  };

  const openAdChoices =
    ads.ready && (choicesRequired || Platform.OS === 'ios')
      ? async () => {
          if (choicesRequired) {
            await AdsConsent.showPrivacyOptionsForm();
            await refresh();
          } else {
            await Linking.openSettings();
          }
        }
      : null;

  return (
    <AdsContext.Provider value={{ ...ads, openAdChoices }}>
      {children}
      <TrackingExplainer
        visible={explaining}
        onContinue={() =>
          void requestTrackingPermissionsAsync().then(
            ({ status }) => decide(toTrackingStatus(status)),
            () => decide('undetermined'),
          )
        }
        onClose={() => decide('undetermined')}
      />
    </AdsContext.Provider>
  );
}
