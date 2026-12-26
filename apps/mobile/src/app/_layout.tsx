import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { ScreenError } from '@/components/app/screen-error';
import { SideNav } from '@/components/app/side-nav';
import { ErrorState } from '@/components/ui';
import { useAccountLive } from '@/features/account/queries';
import { AdsProvider } from '@/features/ads/ads-provider';
import { useInboxLive } from '@/features/chat/queries';
import { useOrdersLive } from '@/features/orders/queries';
import { useMyProfile } from '@/features/profile/queries';
import { startAnalytics } from '@/lib/analytics';
import { friendlyError } from '@/lib/errors';
import { startMonitoring, withMonitoring, wrapErrorBoundary } from '@/lib/monitoring';
import { useScreenTracking, useTelemetryIdentity } from '@/lib/use-telemetry';
import { AuthProvider, useAuth } from '@/providers/auth-provider';
import { PaymentsProvider } from '@/providers/payments-provider';
import { QueryProvider } from '@/providers/query-provider';
import { useIsDesktop, useTheme } from '@/theme';

// Both send nothing unless this build has their keys (see .env.example).
startMonitoring();
startAnalytics();
void SplashScreen.preventAutoHideAsync();

/** What shows when a screen crashes while drawing, instead of a blank app. */
export const ErrorBoundary = wrapErrorBoundary(ScreenError);

/**
 * A page opened straight from a link (a shared listing, a notification, a reload in the
 * web app, Stripe sending someone back) has the tabs under it, so back goes to Home.
 */
export const unstable_settings = { anchor: '(tabs)' };

export default withMonitoring(RootLayout);

function RootLayout() {
  return (
    <GestureHandlerRootView style={styles.fill}>
      <QueryProvider>
        <AuthProvider>
          <PaymentsProvider>
            <AdsProvider>
              <NavigationTheme>
                <RootNavigator />
              </NavigationTheme>
            </AdsProvider>
          </PaymentsProvider>
        </AuthProvider>
      </QueryProvider>
    </GestureHandlerRootView>
  );
}

function NavigationTheme({ children }: { children: React.ReactNode }) {
  const theme = useTheme();
  const navigationTheme = useMemo(() => {
    const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: theme.colors.primary,
        background: theme.colors.background,
        card: theme.colors.background,
        text: theme.colors.text,
        border: theme.colors.border,
      },
    };
  }, [theme]);
  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {children}
    </ThemeProvider>
  );
}

/**
 * Decides which part of the app a person can reach:
 * signed out -> sign-in screens; signed in but new -> onboarding; otherwise the tabs.
 */
function RootNavigator() {
  const { session, isLoading, signOut } = useAuth();
  const profile = useMyProfile();
  const desktop = useIsDesktop();
  // Orders change from both sides (and from Stripe), and the inbox, badges and account
  // status change from elsewhere, so they stay live on every screen while signed in,
  // including one opened straight from a link.
  useOrdersLive();
  useInboxLive();
  useAccountLive();
  useTelemetryIdentity(profile.data);
  useScreenTracking();
  const ready = !isLoading && (!session || !profile.isPending);

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  // The account was deleted on the server: drop the stale session.
  const profileMissing = (profile.error as { code?: string } | null)?.code === 'PGRST116';
  useEffect(() => {
    if (profileMissing) void signOut();
  }, [profileMissing, signOut]);

  if (!ready) return null;

  if (session && profile.isError && !profileMissing) {
    return (
      <ErrorState message={friendlyError(profile.error)} onRetry={() => void profile.refetch()} />
    );
  }

  const onboarded = !!profile.data?.onboarded_at;
  // In a wide browser window the tabs become a menu beside every screen. The stack stays in
  // the same place in the tree either way, so resizing the window doesn't reset it.
  return (
    <View style={styles.row}>
      {desktop && session && onboarded ? <SideNav /> : null}
      <View style={styles.fill}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Protected guard={!session}>
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
          <Stack.Protected guard={!!session && !onboarded}>
            <Stack.Screen name="onboarding" />
          </Stack.Protected>
          <Stack.Protected guard={!!session && onboarded}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="listing/[id]/index" options={{ ...pushed, title: '' }} />
            <Stack.Screen name="listing/[id]/edit" options={{ ...pushed, title: 'Edit listing' }} />
            <Stack.Screen name="user/[id]" options={{ ...pushed, title: '' }} />
            <Stack.Screen name="shop/[slug]" options={{ ...pushed, title: '' }} />
            <Stack.Screen name="account/listings" options={{ ...pushed, title: 'Your listings' }} />
            <Stack.Screen name="account/saved" options={{ ...pushed, title: 'Saved' }} />
            <Stack.Screen name="account/profile" options={{ ...pushed, title: 'Edit profile' }} />
            <Stack.Screen name="account/shop" options={{ ...pushed, title: 'Your shop' }} />
            <Stack.Screen name="account/blocked" options={{ ...pushed, title: 'Blocked people' }} />
            <Stack.Screen name="account/delete" options={{ ...pushed, title: 'Delete account' }} />
            <Stack.Screen
              name="account/legal"
              options={{ ...pushed, title: 'Policies and legal' }}
            />
            <Stack.Screen name="chat/[id]" options={{ ...pushed, title: '' }} />
            <Stack.Screen name="notifications" options={{ ...pushed, title: 'Notifications' }} />
            <Stack.Screen name="checkout/[orderId]" options={{ ...pushed, title: 'Checkout' }} />
            <Stack.Screen name="order/[id]" options={{ ...pushed, title: 'Order' }} />
            <Stack.Screen name="orders" options={{ ...pushed, title: 'Orders' }} />
            <Stack.Screen name="earnings" options={{ ...pushed, title: 'Earnings' }} />
          </Stack.Protected>
          {/* Where a bank's 3-D Secure page returns to; it steps straight back. */}
          <Stack.Screen name="stripe-redirect" options={{ animation: 'none' }} />
        </Stack>
      </View>
    </View>
  );
}

/** Screens pushed on top of the tabs get a header with a back button. */
const pushed = { headerShown: true, headerBackTitle: 'Back', headerShadowVisible: false } as const;

const styles = StyleSheet.create({ fill: { flex: 1 }, row: { flex: 1, flexDirection: 'row' } });
