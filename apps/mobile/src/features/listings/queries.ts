import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useState } from 'react';

import type { ListingKind } from '@cirqlu/shared';

import type { IconName } from '@/components/ui';
import { isIconName } from '@/components/ui/icon';
import { promotionKeys } from '@/features/promotions/queries';
import { track } from '@/lib/analytics';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

import {
  deleteListing,
  fetchIsSaved,
  fetchListing,
  fetchListingPage,
  fetchLiveListings,
  fetchMyListings,
  fetchSavedListings,
  PAGE_SIZE,
  setListingStatus,
  setSaved,
  uniqueById,
  type ListingCardData,
  type ListingDetail,
  type ListingSearchParams,
  type MyListingsTab,
  type SellerStatusChange,
} from './api';
import { saveListing, type SaveListingInput } from './save';

export const listingKeys = {
  all: ['listings'] as const,
  search: (params: ListingSearchParams) => ['listings', 'search', params] as const,
  detail: (id: string) => ['listings', 'detail', id] as const,
  mine: (userId: string | undefined, tab: MyListingsTab) =>
    ['listings', 'mine', userId, tab] as const,
  live: (filter: { sellerId: string } | { shopId: string }) =>
    ['listings', 'live', filter] as const,
  saved: (userId: string | undefined) => ['listings', 'saved', userId] as const,
  isSaved: (userId: string | undefined, listingId: string) =>
    ['listings', 'is-saved', userId, listingId] as const,
};

// Categories -------------------------------------------------------------------------------

export type Category = { id: string; kind: ListingKind; slug: string; name: string; icon: string };

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    staleTime: 60 * 60 * 1000,
    queryFn: async (): Promise<Category[]> => {
      const { data, error } = await supabase
        .from('categories')
        .select('id, kind, slug, name, icon')
        .order('kind')
        .order('sort_order');
      if (error) throw error;
      return data;
    },
  });
}

/** Categories by id, for labels and placeholder icons. */
export function useCategoryMap(): Map<string, Category> {
  const { data } = useCategories();
  const [cache] = useState(() => new WeakMap<Category[], Map<string, Category>>());
  if (!data) return new Map();
  let map = cache.get(data);
  if (!map) {
    map = new Map(data.map((category) => [category.id, category]));
    cache.set(data, map);
  }
  return map;
}

export function categoryIcon(category: Pick<Category, 'icon'> | undefined | null): IconName {
  return category && isIconName(category.icon) ? category.icon : 'other';
}

// Feed and search --------------------------------------------------------------------------

/** Live listings on the student's campus, in pages, for the feed and search. */
export function useListingSearch(params: ListingSearchParams, options?: { enabled?: boolean }) {
  return useInfiniteQuery({
    queryKey: listingKeys.search(params),
    enabled: options?.enabled ?? true,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => fetchListingPage(params, pageParam),
    getNextPageParam: (lastPage, _pages, lastOffset) =>
      lastPage.length < PAGE_SIZE ? undefined : lastOffset + PAGE_SIZE,
    select: (data: InfiniteData<ListingCardData[], number>) => uniqueById(data.pages),
  });
}

// One listing ------------------------------------------------------------------------------

export function useListing(id: string | undefined) {
  return useQuery({
    queryKey: listingKeys.detail(id ?? ''),
    enabled: !!id,
    queryFn: () => fetchListing(id!),
  });
}

export function useIsSaved(listingId: string) {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: listingKeys.isSaved(userId, listingId),
    enabled: !!userId,
    queryFn: () => fetchIsSaved(userId!, listingId),
  });
}

/** Saves or unsaves a listing. The heart and the count change at once. */
export function useToggleSaved(listingId: string) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  const savedKey = listingKeys.isSaved(userId, listingId);
  const detailKey = listingKeys.detail(listingId);

  return useMutation({
    mutationFn: (saved: boolean) => setSaved(userId!, listingId, saved),
    onMutate: async (saved) => {
      await queryClient.cancelQueries({ queryKey: savedKey });
      await queryClient.cancelQueries({ queryKey: detailKey });
      const previousSaved = queryClient.getQueryData<boolean>(savedKey);
      const previousDetail = queryClient.getQueryData<ListingDetail>(detailKey);
      queryClient.setQueryData(savedKey, saved);
      if (previousDetail && previousSaved !== saved) {
        queryClient.setQueryData<ListingDetail>(detailKey, {
          ...previousDetail,
          favorites_count: Math.max(0, previousDetail.favorites_count + (saved ? 1 : -1)),
        });
      }
      return { previousSaved, previousDetail };
    },
    onError: (_error, _saved, context) => {
      queryClient.setQueryData(savedKey, context?.previousSaved);
      if (context?.previousDetail) queryClient.setQueryData(detailKey, context.previousDetail);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: savedKey });
      void queryClient.invalidateQueries({ queryKey: listingKeys.saved(userId) });
    },
  });
}

// Lists ------------------------------------------------------------------------------------

export function useMyListings(tab: MyListingsTab) {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: listingKeys.mine(userId, tab),
    enabled: !!userId,
    queryFn: () => fetchMyListings(userId!, tab),
  });
}

export function useLiveListings(filter: { sellerId: string } | { shopId: string } | null) {
  return useQuery({
    queryKey: listingKeys.live(filter ?? { sellerId: '' }),
    enabled: filter !== null,
    queryFn: () => fetchLiveListings(filter!),
  });
}

export function useSavedListings() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: listingKeys.saved(userId),
    enabled: !!userId,
    queryFn: () => fetchSavedListings(userId!),
  });
}

// Changes ----------------------------------------------------------------------------------

/** Creates or edits a listing with its photos. `progress` says which step is running. */
export function useSaveListing() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (input: Omit<SaveListingInput, 'userId' | 'onProgress'>) =>
      saveListing({ ...input, userId: session!.user.id, onProgress: setProgress }),
    onSuccess: (listingId, input) => {
      // A listing counts once, when it first goes up. Relisting doesn't count again.
      const firstPost = !input.listing || input.listing.status === 'draft';
      if (input.publish && firstPost) {
        track('listing_created', {
          listing_id: listingId,
          kind: input.row.kind,
          category_id: input.row.category_id,
          price_cents: input.row.price_cents,
          photos: input.photos.length,
          from_draft: !!input.listing,
        });
      }
    },
    onSettled: () => {
      setProgress(null);
      return queryClient.invalidateQueries({ queryKey: listingKeys.all });
    },
  });
  return { ...mutation, progress };
}

export function useSetListingStatus(
  listing: Pick<ListingDetail, 'id' | 'status' | 'kind' | 'category_id' | 'price_cents' | 'media'>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (status: SellerStatusChange) => setListingStatus(listing.id, status),
    onSuccess: (_data, status) => {
      // Posting a saved draft is when it first goes up.
      if (status === 'active' && listing.status === 'draft') {
        track('listing_created', {
          listing_id: listing.id,
          kind: listing.kind,
          category_id: listing.category_id,
          price_cents: listing.price_cents,
          photos: listing.media.length,
          from_draft: true,
        });
      }
    },
    // Selling, archiving or unposting a listing ends its promotion.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: listingKeys.all }),
        queryClient.invalidateQueries({ queryKey: promotionKeys.all }),
      ]),
  });
}

export function useDeleteListing(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deleteListing(id),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: listingKeys.detail(id) });
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: listingKeys.all }),
        queryClient.invalidateQueries({ queryKey: promotionKeys.all }),
      ]);
    },
  });
}
