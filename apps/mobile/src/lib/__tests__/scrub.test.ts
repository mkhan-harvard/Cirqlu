import { describe, expect, it } from '@jest/globals';
import type { Breadcrumb, ErrorEvent } from '@sentry/react-native';

import { redactEmails, scrubBreadcrumb, scrubEvent, stripQuery } from '../scrub';

describe('scrubBreadcrumb', () => {
  it('keeps testIDs and drops labels that could name a person', () => {
    const crumb: Breadcrumb = {
      category: 'touch',
      message: 'Touch event within element: Chat with Pia about Standing desk',
      data: {
        path: [
          { name: 'Pressable', label: 'Chat with Pia about Standing desk' },
          { name: 'ConversationRow', label: 'conversation-row', file: 'inbox.tsx' },
        ],
      },
    };
    expect(scrubBreadcrumb(crumb)).toEqual({
      category: 'touch',
      message: 'Touch event within element: conversation-row',
      data: {
        path: [{ name: 'Pressable' }, { name: 'ConversationRow', label: 'conversation-row' }],
      },
    });
  });

  it('names the component when nothing tapped has a testID', () => {
    const crumb = scrubBreadcrumb({
      category: 'touch',
      data: { path: [{ name: 'MessageBubble', label: 'See you at 5 by the library' }] },
    });
    expect(crumb.message).toBe('Touch event within element: MessageBubble');
    expect(JSON.stringify(crumb)).not.toContain('library');
  });

  it('keeps the count of a rage tap and nothing else', () => {
    const crumb = scrubBreadcrumb({
      category: 'ui.multiClick',
      data: {
        clickCount: 4,
        route: '/chat/1',
        node: { label: 'Send to Sam Lee' },
        path: [{ name: 'Button', label: 'send-message' }],
      },
    });
    expect(crumb.data).toEqual({
      clickCount: 4,
      path: [{ name: 'Button', label: 'send-message' }],
    });
  });

  it('drops query strings from URLs and redacts emails', () => {
    const crumb = scrubBreadcrumb({
      category: 'navigation',
      message: 'Signed in as sam.lee@college.harvard.edu',
      data: {
        from: '/checkout/order-1',
        to: 'cirqlu://stripe-redirect?payment_intent=pi_1&payment_intent_client_secret=pi_1_secret_2',
        method: 'GET',
      },
    });
    expect(crumb).toEqual({
      category: 'navigation',
      message: 'Signed in as [email]',
      data: { from: '/checkout/order-1', to: 'cirqlu://stripe-redirect', method: 'GET' },
    });
  });

  it('leaves ordinary text with a question mark alone', () => {
    expect(scrubBreadcrumb({ category: 'console', data: { note: 'Did it load?' } }).data).toEqual({
      note: 'Did it load?',
    });
  });
});

describe('scrubEvent', () => {
  it('keeps only the account id, and cleans messages, requests and breadcrumbs', () => {
    const event: ErrorEvent = {
      type: undefined,
      message: 'Could not email ana@college.edu',
      user: { id: 'user-1', email: 'ana@college.edu', ip_address: '10.0.0.1', username: 'ana' },
      exception: { values: [{ type: 'Error', value: 'No account for ana@college.edu' }] },
      request: {
        url: 'https://api.cirqlu.app/rest/v1/profiles?email=eq.ana@college.edu',
        query_string: 'email=eq.ana@college.edu',
        cookies: { session: 'x' },
      },
      breadcrumbs: [{ category: 'touch', data: { path: [{ name: 'Row', label: 'Ana Ruiz' }] } }],
    };
    const scrubbed = scrubEvent(event);
    expect(scrubbed.user).toEqual({ id: 'user-1' });
    expect(scrubbed.message).toBe('Could not email [email]');
    expect(scrubbed.exception?.values?.[0]?.value).toBe('No account for [email]');
    expect(scrubbed.request).toEqual({ url: 'https://api.cirqlu.app/rest/v1/profiles' });
    expect(JSON.stringify(scrubbed)).not.toMatch(/ana/i);
  });

  it('drops a user with no id', () => {
    const event: ErrorEvent = { type: undefined, user: { ip_address: '10.0.0.1' } };
    expect(scrubEvent(event)).not.toHaveProperty('user');
  });
});

describe('helpers', () => {
  it('strip query strings and fragments', () => {
    expect(stripQuery('https://x.dev/a?b=1#c')).toBe('https://x.dev/a');
    expect(stripQuery('/listing/1#photos')).toBe('/listing/1');
    expect(stripQuery('/listing/1')).toBe('/listing/1');
  });

  it('redact every email address', () => {
    expect(redactEmails('a@b.co and C.D+tag@mail.college.edu')).toBe('[email] and [email]');
  });
});
