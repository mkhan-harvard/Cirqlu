import * as Sentry from '@sentry/react-native';
import type { ComponentType } from 'react';

import { env } from './env';
import { describeError } from './errors';
import { scrubBreadcrumb, scrubEvent } from './scrub';

/** Error reporting runs only in builds given a Sentry DSN. Without one nothing is sent. */
export const monitoringEnabled = env.sentryDsn !== '';

export function startMonitoring(): void {
  if (!monitoringEnabled) return;
  Sentry.init({
    dsn: env.sentryDsn,
    environment: env.appEnv,
    // No IP addresses, screenshots or view trees: they could show classmates' names and
    // chats. scrub.ts cleans breadcrumbs and messages.
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    // Performance traces (app start, screen loads) for a tenth of production sessions.
    tracesSampleRate: env.appEnv === 'production' ? 0.1 : 1,
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
    beforeSend: (event) => scrubEvent(event),
  });
}

/** Wraps the root component so Sentry can time app start and record taps by testID. */
export function withMonitoring<P extends Record<string, unknown>>(
  Root: ComponentType<P>,
): ComponentType<P> {
  if (!monitoringEnabled) return Root;
  return Sentry.wrap(Root, {
    touchEventBoundaryProps: { labelName: 'testID', extractTextFromChildren: false },
  });
}

/** Ties reports to the signed-in account by its id alone. null on sign-out. */
export function setMonitoringUser(user: { id: string; campusId: string | null } | null): void {
  if (!monitoringEnabled) return;
  Sentry.setUser(user ? { id: user.id } : null);
  Sentry.setTag('campus', user?.campusId ?? undefined);
}

/**
 * Reports an error the app didn't expect. Errors people and networks cause (no signal, a
 * wrong code, input our rules turn down) aren't bugs, so they stay out of Sentry.
 */
export function reportError(error: unknown, feature?: string): void {
  if (!monitoringEnabled || describeError(error).expected) return;
  Sentry.captureException(asError(error), feature ? { tags: { feature } } : undefined);
}

/**
 * Sentry would send every field of a plain object, and a database error's details can
 * quote the row (a message, say). An Error goes as its message and stack.
 */
function asError(error: unknown): Error {
  if (error instanceof Error) return error;
  const message = (error as { message?: unknown } | null)?.message;
  return new Error(typeof message === 'string' ? message : 'A value that is not an Error');
}

/** Wraps Expo Router's per-screen error fallback so what it catches is reported. */
export const wrapErrorBoundary = Sentry.wrapExpoRouterErrorBoundary;
