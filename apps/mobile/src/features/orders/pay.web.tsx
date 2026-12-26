import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import type { Appearance, Stripe } from '@stripe/stripe-js';
import { loadStripe } from '@stripe/stripe-js/pure';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ActivityIndicator, View } from 'react-native';

import type { OrderStatus } from '@cirqlu/shared';

import { Button, Card, Icon, Notice, Text } from '@/components/ui';
import { env } from '@/lib/env';
import { friendlyError } from '@/lib/errors';
import { AppError } from '@/lib/functions';
import { useTheme } from '@/theme';

import { startCheckout } from './api';
import { trackOrderPaid, type PayableOrder } from './funnel';
import { refreshOrder } from './queries';

/** Why this build can't take payments, or null when it can. */
export const paymentsUnavailableReason: string | null = env.stripePublishableKey
  ? null
  : "This build of Cirqlu can't take payments yet.";

/**
 * 'canceled': nothing was paid, and there's nothing to report (the card form shows what to
 * fix). Otherwise the order's status afterwards.
 */
export type PayOutcome = 'canceled' | OrderStatus;

/** The font the web build's text uses, so Stripe's form matches the page. */
const FONT_FAMILY =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

let stripeJs: Promise<Stripe | null> | null = null;

/**
 * Stripe.js, loaded the first time a buyer opens a checkout rather than on every page.
 * Development builds can load a stand-in instead (EXPO_PUBLIC_STRIPE_JS_URL), which
 * @stripe/stripe-js then uses in place of js.stripe.com.
 */
function loadStripeJs(): Promise<Stripe | null> {
  stripeJs ??= (async () => {
    if (env.stripeJsUrl) await addScript(env.stripeJsUrl);
    return loadStripe(env.stripePublishableKey);
  })().catch((error: unknown) => {
    stripeJs = null; // The next checkout tries again.
    throw error;
  });
  return stripeJs;
}

function addScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Couldn't load ${src}`));
    document.head.append(script);
  });
}

type FormState = {
  /** Stripe.js and the payment are ready, so the card form can be shown. */
  loaded: boolean;
  /** The card form is showing, so Pay can be pressed. */
  ready: boolean;
  /** Why the form can't be shown, if it can't. */
  problem: string | null;
  /** What happened on the bank's page, when the buyer was sent there and back. */
  bankMessage: string | null;
  /** Changes when the card form should load again. */
  attempt: number;
  retry: () => void;
  onReady: () => void;
  onLoadError: (message: string) => void;
};

const FormContext = createContext<FormState | null>(null);

/**
 * Sets up the payment for Stripe's card form (the Payment Element): loads Stripe.js and
 * asks the server for the order's PaymentIntent, while `active` (the order can still be
 * paid). Wraps the whole checkout, so its Pay button can confirm what the form holds.
 */
export function PaymentForm({
  order,
  active,
  children,
}: {
  order: PayableOrder;
  active: boolean;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { colors, radii, scheme } = useTheme();
  const enabled = paymentsUnavailableReason === null && active;
  // Stripe adds these to the return URL when a bank's page sends the buyer back.
  const { redirect_status: redirectStatus } = useLocalSearchParams<{
    redirect_status?: string;
  }>();
  // Read once: the parameters leave the address bar straight away.
  const [returnedFromBank] = useState(redirectStatus);
  const bankMessage =
    returnedFromBank === 'failed'
      ? "Your bank didn't approve the payment. Try again, or use another card."
      : null;
  const [elementReady, setElementReady] = useState(false);
  const [elementError, setElementError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const stripe = useQuery({
    queryKey: ['stripe-js'],
    queryFn: loadStripeJs,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    structuralSharing: false,
  });
  // The same PaymentIntent every time for this order, so reloading the page is safe.
  const session = useQuery({
    queryKey: ['checkout-session', order.id],
    queryFn: () => startCheckout(order.id),
    enabled,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });

  // Paid already: on another device, or the bank's page sent the buyer back. Asking for
  // the session recorded the payment; the checkout moves on to the order once it updates.
  const paidStatus =
    session.data && session.data.status !== 'awaiting_payment' ? session.data.status : null;
  const handled = useRef<OrderStatus | null>(null);
  useEffect(() => {
    if (!paidStatus || handled.current === paidStatus) return;
    handled.current = paidStatus;
    if (paidStatus === 'paid' && returnedFromBank === 'succeeded') trackOrderPaid(order);
    refreshOrder(queryClient, order);
  }, [paidStatus, returnedFromBank, order, queryClient]);

  // Keep the client secret out of the address bar once it's been read.
  useEffect(() => {
    if (redirectStatus) {
      router.setParams({
        payment_intent: undefined,
        payment_intent_client_secret: undefined,
        redirect_status: undefined,
      });
    }
  }, [redirectStatus, router]);

  const clientSecret =
    session.data?.status === 'awaiting_payment' ? session.data.client_secret : null;
  const instance = stripe.data ?? null;
  const loaded = instance !== null && clientSecret !== null;

  const appearance = useMemo<Appearance>(
    () => ({
      theme: scheme === 'dark' ? 'night' : 'stripe',
      variables: {
        colorPrimary: colors.primary,
        colorBackground: colors.surface,
        colorText: colors.text,
        colorTextSecondary: colors.textSecondary,
        colorTextPlaceholder: colors.textMuted,
        colorDanger: colors.danger,
        fontFamily: FONT_FAMILY,
        borderRadius: `${radii.md}px`,
      },
      rules: {
        '.Input': { borderColor: colors.border, boxShadow: 'none' },
        '.Input:focus': { borderColor: colors.primary, boxShadow: 'none' },
      },
    }),
    [scheme, colors, radii],
  );
  const options = useMemo(
    () => (clientSecret ? { clientSecret, appearance, loader: 'auto' as const } : undefined),
    [clientSecret, appearance],
  );

  let problem: string | null = null;
  if (stripe.isError) {
    problem = "Couldn't load the payment form. Check your connection, then try again.";
  } else if (session.isError) {
    problem = friendlyError(session.error);
  } else if (elementError) {
    problem = elementError;
  }

  const state: FormState = {
    loaded,
    ready: loaded && elementReady,
    problem,
    bankMessage,
    attempt,
    retry: () => {
      setElementError(null);
      setElementReady(false);
      setAttempt((count) => count + 1);
      if (stripe.isError) void stripe.refetch();
      if (session.isError) void session.refetch();
    },
    onReady: () => setElementReady(true),
    onLoadError: (message) => setElementError(message),
  };

  return (
    <FormContext.Provider value={state}>
      <Elements stripe={loaded ? instance : null} options={options}>
        {children}
      </Elements>
    </FormContext.Provider>
  );
}

/** Stripe's card form, with Apple Pay and Google Pay where the browser has them. */
export function PaymentFields({ email }: { email: string | null }) {
  const form = useContext(FormContext);
  const { spacing } = useTheme();
  if (!form || paymentsUnavailableReason) return null;

  return (
    <Card testID="payment-form">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Icon name="card" size={20} color="primary" />
        <Text variant="bodyStrong" accessibilityRole="header">
          Payment
        </Text>
      </View>
      {form.bankMessage ? <Notice tone="danger" body={form.bankMessage} /> : null}
      {form.problem ? (
        <View style={{ gap: spacing.sm }}>
          <Text color="danger" accessibilityLiveRegion="polite" testID="payment-problem">
            {form.problem}
          </Text>
          <Button
            title="Try again"
            variant="secondary"
            size="md"
            onPress={form.retry}
            testID="payment-retry"
          />
        </View>
      ) : form.loaded ? (
        <PaymentElement
          key={form.attempt}
          options={{
            layout: 'tabs',
            ...(email ? { defaultValues: { billingDetails: { email } } } : {}),
          }}
          onReady={form.onReady}
          onLoadError={(event) =>
            form.onLoadError(event.error.message ?? "Couldn't load the payment form.")
          }
        />
      ) : (
        <ActivityIndicator accessibilityLabel="Loading the payment form" />
      )}
      <Text variant="caption" color="textSecondary">
        Stripe processes the payment. Cirqlu never sees your card number.
      </Text>
    </Card>
  );
}

/** Whether Pay can be pressed: the card form has loaded. */
export function usePaymentReady(): boolean {
  return useContext(FormContext)?.ready ?? false;
}

/**
 * Pays for an order with what the buyer entered in the card form. The amount comes from
 * the order on the server. A bank that wants to check the buyer (3-D Secure) opens in a
 * window on the page; a payment method that leaves the page comes back to the checkout.
 */
export function usePayOrder() {
  const stripe = useStripe();
  const elements = useElements();

  return useCallback(
    async (order: PayableOrder, _email: string | null): Promise<PayOutcome> => {
      if (paymentsUnavailableReason) throw new AppError(paymentsUnavailableReason, 400);
      if (!stripe || !elements) {
        throw new AppError('The payment form is still loading. Try again in a moment.', 409);
      }
      // Checks the form. Anything missing is shown there, next to the field.
      const { error: incomplete } = await elements.submit();
      if (incomplete) return 'canceled';

      const { error, paymentIntent } = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: `${window.location.origin}/checkout/${order.id}` },
        redirect: 'if_required',
      });
      // Declines come with a message written for the buyer.
      if (error) throw new AppError(error.message ?? "The payment didn't go through.", 402);
      if (paymentIntent.status === 'succeeded' || paymentIntent.status === 'processing') {
        trackOrderPaid(order);
      }
      // Paid. Asking again records it now instead of waiting for Stripe's webhook.
      const after = await startCheckout(order.id).catch(() => null);
      return after?.status ?? 'paid';
    },
    [stripe, elements],
  );
}
