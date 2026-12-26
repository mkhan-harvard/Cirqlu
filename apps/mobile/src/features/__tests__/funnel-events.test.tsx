import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { notifyManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { HandoffResult } from '@/features/orders/api';

// The funnel PostHog follows: listing_created -> offer_sent -> order_paid -> handoff_completed.
// order_paid is checked with the payment sheet in orders/__tests__/pay.test.ts.

const mockTrack = jest.fn();
const mockSaveListing = jest.fn<(input: unknown) => Promise<string>>();
const mockSetListingStatus = jest.fn<() => Promise<void>>();
const mockMakeOffer = jest.fn<() => Promise<string>>();
const mockRespondToOffer = jest.fn<() => Promise<string>>();
const mockConfirmHandoff = jest.fn<() => Promise<HandoffResult>>();

jest.mock('@/lib/analytics', () => ({ track: (...args: unknown[]) => mockTrack(...args) }));
jest.mock('@/lib/env', () => ({
  env: { supabaseUrl: 'http://127.0.0.1:54321', supabaseKey: 'key', functionsUrl: 'http://x' },
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/providers/auth-provider', () => ({
  useAuth: () => ({ session: { user: { id: 'seller-1' } } }),
}));
jest.mock('@/features/listings/save', () => ({
  saveListing: (input: unknown) => mockSaveListing(input),
}));
jest.mock('@/features/listings/api', () => ({
  ...jest.requireActual<object>('@/features/listings/api'),
  setListingStatus: () => mockSetListingStatus(),
}));
jest.mock('@/features/chat/api', () => ({
  ...jest.requireActual<object>('@/features/chat/api'),
  makeOffer: () => mockMakeOffer(),
  respondToOffer: () => mockRespondToOffer(),
}));
jest.mock('@/features/orders/api', () => ({
  ...jest.requireActual<object>('@/features/orders/api'),
  confirmHandoff: () => mockConfirmHandoff(),
}));

/* eslint-disable import/first */
import { useMakeOffer, useRespondToOffer } from '@/features/chat/queries';
import type { SaveListingInput } from '@/features/listings/save';
import { useSaveListing, useSetListingStatus } from '@/features/listings/queries';
import { useConfirmHandoff } from '@/features/orders/queries';
/* eslint-enable import/first */

// Query notifies observers on a timer; in a microtask they land inside act().
notifyManager.setScheduler(queueMicrotask);

// gcTime Infinity: no cache timers left running to keep Jest from exiting.
const client = new QueryClient({
  defaultOptions: { mutations: { retry: 0, gcTime: Infinity }, queries: { gcTime: Infinity } },
});

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

async function hook<T>(use: () => T): Promise<T> {
  const { result } = await renderHook(use, { wrapper });
  return result.current;
}

type SaveInput = Omit<SaveListingInput, 'userId' | 'onProgress'>;

const row = { kind: 'item', category_id: 'furniture', price_cents: 2500 } as SaveInput['row'];
const photos = [{ key: 'a' }, { key: 'b' }] as SaveInput['photos'];

const listingCreated = {
  listing_id: 'listing-1',
  kind: 'item',
  category_id: 'furniture',
  price_cents: 2500,
  photos: 2,
  from_draft: false,
};

beforeEach(() => {
  jest.clearAllMocks();
  client.clear();
  mockSaveListing.mockResolvedValue('listing-1');
  mockSetListingStatus.mockResolvedValue(undefined);
  mockMakeOffer.mockResolvedValue('offer-1');
  mockRespondToOffer.mockResolvedValue('offer-2');
});

describe('listing_created', () => {
  it('counts a listing posted from the sell form', async () => {
    const save = await hook(() => useSaveListing());
    await act(() => save.mutateAsync({ row, photos, publish: true }));
    expect(mockTrack).toHaveBeenCalledWith('listing_created', listingCreated);
  });

  it('counts a saved draft once it is posted, from the form or the listing page', async () => {
    const save = await hook(() => useSaveListing());
    const draft = { id: 'listing-1', status: 'draft' as const, photoIds: [] };
    await act(() => save.mutateAsync({ listing: draft, row, photos, publish: true }));
    expect(mockTrack).toHaveBeenLastCalledWith('listing_created', {
      ...listingCreated,
      from_draft: true,
    });

    const media = [{}, {}, {}] as Parameters<typeof useSetListingStatus>[0]['media'];
    const setStatus = await hook(() =>
      useSetListingStatus({ ...row, id: 'listing-1', status: 'draft', media } as Parameters<
        typeof useSetListingStatus
      >[0]),
    );
    await act(() => setStatus.mutateAsync('active'));
    expect(mockTrack).toHaveBeenLastCalledWith('listing_created', {
      ...listingCreated,
      photos: 3,
      from_draft: true,
    });
    expect(mockTrack).toHaveBeenCalledTimes(2);
  });

  it('skips drafts, edits and relisting', async () => {
    const save = await hook(() => useSaveListing());
    await act(() => save.mutateAsync({ row, photos, publish: false }));
    const live = { id: 'listing-1', status: 'active' as const, photoIds: [] };
    await act(() => save.mutateAsync({ listing: live, row, photos, publish: true }));
    const archived = { id: 'listing-1', status: 'archived' as const, photoIds: [] };
    await act(() => save.mutateAsync({ listing: archived, row, photos, publish: true }));

    const setStatus = await hook(() =>
      useSetListingStatus({ ...row, id: 'listing-1', status: 'archived', media: [] } as Parameters<
        typeof useSetListingStatus
      >[0]),
    );
    await act(() => setStatus.mutateAsync('active'));
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('sends nothing when posting fails', async () => {
    mockSaveListing.mockRejectedValue(new Error('upload failed'));
    const save = await hook(() => useSaveListing());
    await act(() => save.mutateAsync({ row, photos, publish: true }).catch(() => undefined));
    expect(mockTrack).not.toHaveBeenCalled();
  });
});

describe('offer_sent', () => {
  const conversation = { id: 'conversation-1', listing_id: 'listing-1' };

  it('counts offers and counteroffers', async () => {
    const make = await hook(() => useMakeOffer(conversation));
    await act(() => make.mutateAsync({ amountCents: 2000, quantity: 1, times: null }));
    expect(mockTrack).toHaveBeenLastCalledWith('offer_sent', {
      listing_id: 'listing-1',
      amount_cents: 2000,
      counter: false,
    });

    const respond = await hook(() => useRespondToOffer(conversation));
    await act(() =>
      respond.mutateAsync({
        offerId: 'offer-1',
        response: { action: 'counter', amountCents: 2200, times: null },
      }),
    );
    expect(mockTrack).toHaveBeenLastCalledWith('offer_sent', {
      listing_id: 'listing-1',
      amount_cents: 2200,
      counter: true,
    });
  });

  it('skips accepting, declining and failed offers', async () => {
    const respond = await hook(() => useRespondToOffer(conversation));
    await act(() => respond.mutateAsync({ offerId: 'offer-1', response: { action: 'accept' } }));
    await act(() => respond.mutateAsync({ offerId: 'offer-1', response: { action: 'decline' } }));

    mockMakeOffer.mockRejectedValue(new Error('This listing is reserved.'));
    const make = await hook(() => useMakeOffer(conversation));
    await act(() =>
      make.mutateAsync({ amountCents: 2000, quantity: 1, times: null }).catch(() => undefined),
    );
    expect(mockTrack).not.toHaveBeenCalled();
  });
});

describe('handoff_completed', () => {
  const order = {
    id: 'order-1',
    conversation_id: 'conversation-1',
    listing_id: 'listing-1',
    kind: 'item' as const,
    item_cents: 2500,
    promo_fee_cents: 0,
  };

  it('counts only a handoff code the server accepted', async () => {
    mockConfirmHandoff.mockResolvedValueOnce({ confirmed: false, attempts_left: 4, locked: false });
    const confirm = await hook(() => useConfirmHandoff(order));
    await act(() => confirm.mutateAsync('111111'));
    expect(mockTrack).not.toHaveBeenCalled();

    mockConfirmHandoff.mockResolvedValueOnce({ confirmed: true, attempts_left: 4, locked: false });
    await act(() => confirm.mutateAsync('482913'));
    expect(mockTrack).toHaveBeenCalledWith('handoff_completed', {
      listing_id: 'listing-1',
      order_id: 'order-1',
      kind: 'item',
      item_cents: 2500,
      promoted: false,
    });
  });
});
