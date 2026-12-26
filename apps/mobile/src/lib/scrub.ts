import type { Breadcrumb, ErrorEvent } from '@sentry/react-native';

/**
 * Error reports leave the phone, so they must not carry what students share with each
 * other: names, emails, chat text. Sentry already leaves out IP addresses, screenshots and
 * view trees (see monitoring.ts). These functions clean what's left: the labels Sentry reads
 * off tapped controls, URLs with query strings (a 3-D Secure return URL carries a payment
 * secret) and email addresses in messages.
 */

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Our testIDs are kebab-case names for controls ("promote-listing"). Any other label, like
// an accessibility label, can hold a classmate's name or a listing's title.
const TEST_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// A URL or a path, whose query string and fragment are dropped.
const URL_LIKE = /^(?:[a-z][a-z0-9+.-]*:|\/)/i;

export function redactEmails(text: string): string {
  return text.replace(EMAIL, '[email]');
}

export function stripQuery(url: string): string {
  const end = url.search(/[?#]/);
  return end === -1 ? url : url.slice(0, end);
}

type TouchStep = { name?: unknown; label?: unknown };

function cleanString(value: string): string {
  return redactEmails(URL_LIKE.test(value) ? stripQuery(value) : value);
}

/** Keeps a breadcrumb's shape and drops anything personal from it. */
export function scrubBreadcrumb(crumb: Breadcrumb): Breadcrumb {
  const category = crumb.category ?? '';
  if (category === 'touch' || category.startsWith('ui.')) {
    const path = Array.isArray(crumb.data?.path) ? (crumb.data.path as TouchStep[]) : [];
    const steps = path.map((step) => ({
      ...(typeof step.name === 'string' ? { name: step.name } : {}),
      ...(typeof step.label === 'string' && TEST_ID.test(step.label) ? { label: step.label } : {}),
    }));
    const target = steps.find((step) => step.label)?.label ?? steps[0]?.name ?? 'unknown';
    const clickCount = crumb.data?.clickCount;
    return {
      ...crumb,
      message: `Touch event within element: ${target}`,
      data: { path: steps, ...(typeof clickCount === 'number' ? { clickCount } : {}) },
    };
  }

  const scrubbed: Breadcrumb = { ...crumb };
  if (crumb.message) scrubbed.message = redactEmails(crumb.message);
  if (crumb.data) {
    scrubbed.data = Object.fromEntries(
      Object.entries(crumb.data).map(([key, value]) => [
        key,
        typeof value === 'string' ? cleanString(value) : value,
      ]),
    );
  }
  return scrubbed;
}

/** Cleans an error report before it's sent. The account shows up by its id alone. */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const scrubbed: ErrorEvent = { ...event };
  if (event.user) {
    if (event.user.id) scrubbed.user = { id: event.user.id };
    else delete scrubbed.user;
  }
  if (event.message) scrubbed.message = redactEmails(event.message);
  if (event.exception?.values) {
    scrubbed.exception = {
      ...event.exception,
      values: event.exception.values.map((value) =>
        value.value ? { ...value, value: redactEmails(value.value) } : value,
      ),
    };
  }
  if (event.request) {
    const { query_string: _query, cookies: _cookies, ...request } = event.request;
    scrubbed.request = request.url ? { ...request, url: stripQuery(request.url) } : request;
  }
  if (event.breadcrumbs) scrubbed.breadcrumbs = event.breadcrumbs.map(scrubBreadcrumb);
  return scrubbed;
}
