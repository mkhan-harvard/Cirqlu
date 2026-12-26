import type { Database, ItemCondition, ListingKind, ListingStatus, Tables } from '@cirqlu/shared';

import { removeImages } from '@/features/media/images';
import { supabase } from '@/lib/supabase';

export const PAGE_SIZE = 20;

/** Columns a listing card shows. */
export const CARD_COLUMNS =
  'id, kind, title, price_cents, price_unit, condition, duration_minutes, negotiable, cover_thumb_path, category_id, status, seller_id, shop_id, favorites_count, bumped_at';

export type ListingCardData = Pick<
  Tables<'listings'>,
  | 'id'
  | 'kind'
  | 'title'
  | 'price_cents'
  | 'price_unit'
  | 'condition'
  | 'duration_minutes'
  | 'negotiable'
  | 'cover_thumb_path'
  | 'category_id'
  | 'status'
  | 'seller_id'
  | 'shop_id'
  | 'favorites_count'
  | 'bumped_at'
>;

export type ListingSort = 'newest' | 'price_asc' | 'price_desc' | 'relevance';

export type ListingSearchParams = {
  query?: string;
  kind?: ListingKind;
  categoryId?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  conditions?: ItemCondition[];
  sort?: ListingSort;
};

type SearchArgs = Database['public']['Functions']['search_listings']['Args'];

/** Arguments for search_listings, leaving out filters that aren't set. */
export function searchArgs(params: ListingSearchParams, offset: number): SearchArgs {
  const args: SearchArgs = {
    p_sort: params.sort ?? 'newest',
    p_limit: PAGE_SIZE,
    p_offset: offset,
  };
  const query = params.query?.trim();
  if (query) args.p_query = query;
  if (params.kind) args.p_kind = params.kind;
  if (params.categoryId) args.p_category_id = params.categoryId;
  if (params.minPriceCents !== undefined) args.p_min_price_cents = params.minPriceCents;
  if (params.maxPriceCents !== undefined) args.p_max_price_cents = params.maxPriceCents;
  if (params.conditions && params.conditions.length > 0) args.p_conditions = params.conditions;
  return args;
}

/**
 * Pages are fetched by offset, so a listing posted while someone scrolls shifts the next
 * page by one and repeats a card. Drop repeats, keeping the first.
 */
export function uniqueById<T extends { id: string }>(pages: readonly (readonly T[])[]): T[] {
  const seen = new Set<string>();
  const items: T[] = [];
  for (const page of pages) {
    for (const item of page) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  }
  return items;
}

/** Live listings on the student's campus: the home feed and search. */
export async function fetchListingPage(
  params: ListingSearchParams,
  offset: number,
): Promise<ListingCardData[]> {
  const { data, error } = await supabase
    .rpc('search_listings', searchArgs(params, offset))
    .select(CARD_COLUMNS);
  if (error) throw error;
  return data;
}

const DETAIL_COLUMNS =
  'id, kind, title, description, price_cents, price_unit, condition, quantity, negotiable, duration_minutes, location_note, status, removed_reason, removal_kind, category_id, seller_id, shop_id, photo_count, favorites_count, published_at, bumped_at, sold_at, created_at, media:listing_media(id, path, thumb_path, width, height, position), seller:profiles!listings_seller_id_fkey(id, display_name, username, avatar_path, grad_year), shop:shops(id, name, slug, logo_path), category:categories(id, slug, name, icon)';

export async function fetchListing(id: string) {
  const { data, error } = await supabase
    .from('listings')
    .select(DETAIL_COLUMNS)
    .eq('id', id)
    .order('position', { referencedTable: 'listing_media', ascending: true })
    .single();
  if (error) throw error;
  return data;
}

export type ListingDetail = Awaited<ReturnType<typeof fetchListing>>;
export type ListingPhoto = ListingDetail['media'][number];

export type MyListingsTab = 'active' | 'draft' | 'sold' | 'archived';

export const MY_LISTINGS_TABS: Record<MyListingsTab, ListingStatus[]> = {
  active: ['active', 'reserved'],
  draft: ['draft'],
  sold: ['sold'],
  // Listings Cirqlu took down show here too, with a badge, so the seller can see why.
  archived: ['archived', 'removed'],
};

export async function fetchMyListings(userId: string, tab: MyListingsTab) {
  const { data, error } = await supabase
    .from('listings')
    .select(CARD_COLUMNS)
    .eq('seller_id', userId)
    .in('status', MY_LISTINGS_TABS[tab])
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data;
}

/** A seller's or a shop's live listings, for their profile and shop pages. */
export async function fetchLiveListings(filter: { sellerId: string } | { shopId: string }) {
  let query = supabase.from('listings').select(CARD_COLUMNS).in('status', ['active', 'reserved']);
  query =
    'sellerId' in filter
      ? query.eq('seller_id', filter.sellerId)
      : query.eq('shop_id', filter.shopId);
  const { data, error } = await query
    .order('bumped_at', { ascending: false, nullsFirst: false })
    .limit(60);
  if (error) throw error;
  return data;
}

/** Listings the student saved, newest first. Ones they can no longer see drop out. */
export async function fetchSavedListings(userId: string): Promise<ListingCardData[]> {
  const { data, error } = await supabase
    .from('favorites')
    .select(`created_at, listing:listings(${CARD_COLUMNS})`)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data.flatMap((row) => (row.listing ? [row.listing] : []));
}

export async function fetchIsSaved(userId: string, listingId: string) {
  const { data, error } = await supabase
    .from('favorites')
    .select('listing_id')
    .eq('user_id', userId)
    .eq('listing_id', listingId)
    .maybeSingle();
  if (error) throw error;
  return data !== null;
}

export async function setSaved(userId: string, listingId: string, saved: boolean) {
  if (saved) {
    const { error } = await supabase.from('favorites').insert({ listing_id: listingId });
    // Already saved (say, from another device): that's the state we wanted.
    if (error && error.code !== '23505') throw error;
  } else {
    const { error } = await supabase
      .from('favorites')
      .delete()
      .eq('user_id', userId)
      .eq('listing_id', listingId);
    if (error) throw error;
  }
}

/** The status changes a seller can make. Orders reserve listings, never the app. */
export type SellerStatusChange = 'active' | 'archived' | 'sold';

export async function setListingStatus(id: string, status: SellerStatusChange) {
  const { error } = await supabase
    .from('listings')
    .update({ status })
    .eq('id', id)
    .select('id')
    .single();
  if (error) throw error;
}

/** Deletes a draft or archived listing and, best effort, its photo files. */
export async function deleteListing(id: string) {
  const { data: media, error: mediaError } = await supabase
    .from('listing_media')
    .select('path, thumb_path')
    .eq('listing_id', id);
  if (mediaError) throw mediaError;

  const { error } = await supabase.from('listings').delete().eq('id', id).select('id').single();
  if (error) throw error;

  await removeImages(
    'listing-media',
    media.flatMap((m) => [m.path, m.thumb_path]),
  );
}
