import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { placePromoted } from '@cirqlu/shared';

import type { ListingCardData, ListingSearchParams } from '@/features/listings/api';
import { useAuth } from '@/providers/auth-provider';

import {
  fetchListingPromotion,
  fetchMyPromotedListingIds,
  fetchPromotedListings,
  fetchPromotionQuote,
  promoteListing,
  stopPromotion,
} from './api';

export const promotionKeys = {
  all: ['promotions'] as const,
  placed: (params: ListingSearchParams) => ['promotions', 'placed', params] as const,
  listing: (listingId: string) => ['promotions', 'listing', listingId] as const,
  quote: (listingId: string) => ['promotions', 'quote', listingId] as const,
  mine: (userId: string | undefined) => ['promotions', 'mine', userId] as const,
};

/**
 * Promoted listings for a feed or search. They're fetched once per load and kept for a few
 * minutes, so cards don't jump around while someone scrolls; pulling to refresh reshuffles.
 */
export function usePromotedListings(params: ListingSearchParams, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: promotionKeys.placed(params),
    enabled: options?.enabled ?? true,
    staleTime: 5 * 60 * 1000,
    queryFn: () => fetchPromotedListings(params),
  });
}

/**
 * Feed or search results with promoted listings in their places. If the promoted listings
 * fail to load, the results show on their own: promotions never hold up the feed.
 */
export function usePlacedListings(
  params: ListingSearchParams,
  results: ListingCardData[] | undefined,
  options?: { enabled?: boolean },
) {
  const promoted = usePromotedListings(params, options);
  const placed = placePromoted(results ?? [], promoted.data ?? []);
  return {
    listings: placed.map(({ listing }) => listing),
    promotedIds: new Set(placed.filter((place) => place.promoted).map(({ listing }) => listing.id)),
    refetchPromoted: promoted.refetch,
  };
}

/** The listing's latest promotion, for its seller. */
export function useListingPromotion(listingId: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: promotionKeys.listing(listingId),
    enabled: options?.enabled ?? true,
    queryFn: () => fetchListingPromotion(listingId),
  });
}

export function usePromotionQuote(listingId: string, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: promotionKeys.quote(listingId),
    enabled: options?.enabled ?? true,
    queryFn: () => fetchPromotionQuote(listingId),
  });
}

/** Ids of the signed-in seller's promoted listings. */
export function useMyPromotedListingIds() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: promotionKeys.mine(userId),
    enabled: !!userId,
    queryFn: () => fetchMyPromotedListingIds(userId!),
    select: (ids) => new Set(ids),
  });
}

function useRefreshAfterChange() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: promotionKeys.all });
}

export function usePromoteListing(listingId: string) {
  const refresh = useRefreshAfterChange();
  return useMutation({
    mutationFn: () => promoteListing(listingId),
    onSettled: refresh,
  });
}

export function useStopPromotion(listingId: string) {
  const refresh = useRefreshAfterChange();
  return useMutation({
    mutationFn: () => stopPromotion(listingId),
    onSettled: refresh,
  });
}
