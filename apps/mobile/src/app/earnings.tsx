import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { MIN_CASH_OUT_CENTS, formatMoney, timeAgo } from '@cirqlu/shared';

import {
  Badge,
  Button,
  Card,
  ErrorState,
  Icon,
  LoadingState,
  Notice,
  Screen,
  Text,
} from '@/components/ui';
import {
  payoutDashboard,
  startPayoutSetup,
  type Cashout,
  type Earnings,
} from '@/features/orders/api';
import { useCashOut, useCashouts, useEarnings, useRefreshPayouts } from '@/features/orders/queries';
import { confirmAction } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

// On the web, Stripe's form opens in a popup that comes back to this page: this hands the
// result to the window that opened it. It does nothing in the apps.
WebBrowser.maybeCompleteAuthSession();

/**
 * What a seller has earned and where it is, payout setup (Stripe Connect Express) and
 * cashing out. Stripe's setup form sends people back to cirqlu://earnings?onboarding=done
 * (or =retry when the link expired).
 */
export default function EarningsScreen() {
  const earnings = useEarnings();
  if (earnings.isPending) return <LoadingState />;
  if (earnings.isError) {
    return (
      <ErrorState message={friendlyError(earnings.error)} onRetry={() => void earnings.refetch()} />
    );
  }
  return <EarningsView earnings={earnings.data} />;
}

function EarningsView({ earnings }: { earnings: Earnings }) {
  const { spacing } = useTheme();
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const cashouts = useCashouts();
  const refreshPayouts = useRefreshPayouts();
  const cashOut = useCashOut();
  const [busy, setBusy] = useState<'setup' | 'dashboard' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const ready = earnings.payouts_enabled;
  const canCashOut = ready && earnings.available_cents >= MIN_CASH_OUT_CENTS;

  // Arriving from Stripe's form through a link: ask Stripe how setup went.
  const handled = useRef<string | null>(null);
  const { mutate: refresh } = refreshPayouts;
  useEffect(() => {
    if (!onboarding || handled.current === onboarding) return;
    handled.current = onboarding;
    refresh();
  }, [onboarding, refresh]);

  const setUpPayouts = async () => {
    setError(null);
    setNotice(null);
    setBusy('setup');
    try {
      const { url } = await startPayoutSetup();
      const result = await WebBrowser.openAuthSessionAsync(url, Linking.createURL('earnings'));
      const status = await refreshPayouts.mutateAsync();
      if (status.has_account && status.payouts_enabled) {
        setNotice('Payouts are set up. You can cash out your earnings.');
      } else if (result.type === 'success' && result.url.includes('onboarding=retry')) {
        setError('That setup link expired. Tap Continue setup to get a new one.');
      } else if (status.has_account && status.details_submitted) {
        setNotice('Thanks! Stripe is checking your details. This usually takes a few minutes.');
      }
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  const openDashboard = async () => {
    setError(null);
    setBusy('dashboard');
    try {
      const { url } = await payoutDashboard();
      await WebBrowser.openBrowserAsync(url);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(null);
    }
  };

  const onCashOut = async () => {
    const ok = await confirmAction({
      title: `Cash out ${formatMoney(earnings.available_cents)}?`,
      message: 'Stripe sends it to your bank. It usually arrives within a few business days.',
      confirmLabel: 'Cash out',
    });
    if (!ok) return;
    setError(null);
    setNotice(null);
    try {
      const result = await cashOut.mutateAsync();
      setNotice(`${formatMoney(result.amount_cents)} is on its way to your bank.`);
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  return (
    <Screen edges={['bottom']}>
      <Card>
        <Text variant="caption" color="textSecondary">
          Available to cash out
        </Text>
        <Text variant="display" testID="available-balance">
          {formatMoney(earnings.available_cents)}
        </Text>
        {canCashOut ? (
          <Button
            title={`Cash out ${formatMoney(earnings.available_cents)}`}
            icon={<Icon name="bank" size={18} color="onPrimary" />}
            onPress={() => void onCashOut()}
            loading={cashOut.isPending}
            testID="cash-out"
          />
        ) : ready && earnings.available_cents > 0 ? (
          <Text variant="caption" color="textSecondary">
            You can cash out once you have at least {formatMoney(MIN_CASH_OUT_CENTS)}.
          </Text>
        ) : null}
      </Card>

      {notice ? <Notice tone="success" body={notice} onDismiss={() => setNotice(null)} /> : null}
      {error ? (
        <Text variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <Card>
        <Amount
          label="Held until handoff"
          hint="Paid by buyers. Yours once they get what they paid for."
          cents={earnings.held_cents}
        />
        <Amount
          label={ready ? 'On its way to your account' : 'Waiting for payout setup'}
          hint={
            ready
              ? 'Released to you and moving to your Stripe account.'
              : 'Released to you. Set up payouts to receive it.'
          }
          cents={earnings.pending_cents}
        />
        <Amount label="Cashing out" cents={earnings.cashing_out_cents} />
        <Amount label="Cashed out so far" cents={earnings.cashed_out_cents} />
      </Card>

      <PayoutSetup
        earnings={earnings}
        busy={busy}
        refreshing={refreshPayouts.isPending}
        onSetUp={() => void setUpPayouts()}
        onDashboard={() => void openDashboard()}
      />

      {cashouts.data && cashouts.data.length > 0 ? (
        <Card>
          <Text variant="bodyStrong">Cash outs</Text>
          {cashouts.data.map((cashout) => (
            <CashoutRow key={cashout.id} cashout={cashout} />
          ))}
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Icon name="lock" size={14} color="textMuted" />
        <Text variant="small" color="textMuted" style={{ flex: 1 }}>
          Payouts are handled by Stripe. Cirqlu never sees your bank details.
        </Text>
      </View>
    </Screen>
  );
}

function PayoutSetup({
  earnings,
  busy,
  refreshing,
  onSetUp,
  onDashboard,
}: {
  earnings: Earnings;
  busy: 'setup' | 'dashboard' | null;
  refreshing: boolean;
  onSetUp: () => void;
  onDashboard: () => void;
}) {
  const { spacing } = useTheme();

  if (earnings.payouts_enabled) {
    return (
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Icon name="bank" size={20} color="primary" />
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            Payouts
          </Text>
          <Badge label="Ready" tone="success" icon="check" />
        </View>
        <Button
          title="Bank details and tax forms"
          variant="secondary"
          size="md"
          onPress={onDashboard}
          loading={busy === 'dashboard'}
          testID="payout-dashboard"
        />
      </Card>
    );
  }

  const started = earnings.has_account;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Icon name="bank" size={20} color="primary" />
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          Payouts
        </Text>
        {started && earnings.details_submitted ? (
          <Badge label="Being checked" tone="warning" />
        ) : null}
      </View>
      <Text color="textSecondary">
        {started && earnings.details_submitted
          ? 'Stripe is checking your details. If it asks for more, continue setup.'
          : 'Add your bank account with Stripe to get paid for what you sell. It takes about five minutes.'}
      </Text>
      <Button
        title={started ? 'Continue setup' : 'Set up payouts'}
        onPress={onSetUp}
        loading={busy === 'setup' || refreshing}
        disabled={busy !== null}
        testID="set-up-payouts"
      />
    </Card>
  );
}

function Amount({ label, hint, cents }: { label: string; hint?: string; cents: number }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md }}>
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Text>{label}</Text>
        {hint ? (
          <Text variant="small" color="textMuted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Text variant="bodyStrong">{formatMoney(cents)}</Text>
    </View>
  );
}

const cashoutLabels: Record<string, { label: string; tone: 'warning' | 'success' | 'danger' }> = {
  pending: { label: 'On its way', tone: 'warning' },
  paid: { label: 'Sent', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
};

function CashoutRow({ cashout }: { cashout: Cashout }) {
  const { spacing } = useTheme();
  const status = cashoutLabels[cashout.status] ?? { label: cashout.status, tone: 'warning' };
  return (
    <View style={{ gap: spacing.xxs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {formatMoney(cashout.amount_cents)}
        </Text>
        <Badge label={status.label} tone={status.tone} />
      </View>
      <Text variant="small" color="textMuted">
        {timeAgo(cashout.created_at)}
      </Text>
      {cashout.status === 'failed' && cashout.failure_message ? (
        <Text variant="small" color="danger">
          {cashout.failure_message}
        </Text>
      ) : null}
    </View>
  );
}
