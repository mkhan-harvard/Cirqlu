import type { Database, Tables } from '@cirqlu/shared';

import {
  CARD_COLUMNS,
  type ListingCardData,
  type ListingSearchParams,
} from '@/features/listings/api';
import { supabase } from '@/lib/supabase';

/**
 * Promoted listings to ask for per feed or search load. The database shuffles them, so
 * which ones take the first places rotates from load to load. Twelve fills the promoted
 * places of the first 70 or so cards.
 */
export const PROMOTED_LIMIT = 12;

type PromotedArgs = Database['public']['Functions']['promoted_listings']['Args'];

/** Arguments for promoted_listings: the same filters as the search, without sort or paging. */
export function promotedArgs(params: ListingSearchParams): PromotedArgs {
  const args: PromotedArgs = { p_limit: PROMOTED_LIMIT };
  const query = params.query?.trim();
  if (query) args.p_query = query;
  if (params.kind) args.p_kind = params.kind;
  if (params.categoryId) args.p_category_id = params.categoryId;
  if (params.minPriceCents !== undefined) args.p_min_price_cents = params.minPriceCents;
  if (params.maxPriceCents !== undefined) args.p_max_price_cents = params.maxPriceCents;
  if (params.conditions && params.conditions.length > 0) args.p_conditions = params.conditions;
  return args;
}

/** Promoted listings that match a feed or search, in a random order. */
export async function fetchPromotedListings(
  params: ListingSearchParams,
): Promise<ListingCardData[]> {
  const { data, error } = await supabase
    .rpc('promoted_listings', promotedArgs(params))
    .select(CARD_COLUMNS);
  if (error) throw error;
  return data;
}

const PROMOTION_COLUMNS = 'id, status, rate_bps, starts_at, ends_at, ended_at, impressions, clicks';

export type Promotion = Pick<
  Tables<'promotions'>,
  'id' | 'status' | 'rate_bps' | 'starts_at' | 'ends_at' | 'ended_at' | 'impressions' | 'clicks'
>;

/**
 * Whether a promotion is running. One past its end can read "active" for a few minutes,
 * until the job that ends promotions gets to it.
 */
export function isRunning(
  promotion: Pick<Promotion, 'status' | 'ends_at'>,
  now: Date = new Date(),
): boolean {
  return promotion.status === 'active' && new Date(promotion.ends_at) > now;
}

/** A listing's latest promotion, running or not. Only its seller can see it. */
export async function fetchListingPromotion(listingId: string): Promise<Promotion | null> {
  const { data, error } = await supabase
    .from('promotions')
    .select(PROMOTION_COLUMNS)
    .eq('listing_id', listingId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Ids of the seller's listings that are promoted right now, for badges on their lists. */
export async function fetchMyPromotedListingIds(userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('promotions')
    .select('listing_id')
    .eq('seller_id', userId)
    .eq('status', 'active')
    .gt('ends_at', new Date().toISOString());
  if (error) throw error;
  return data.map((row) => row.listing_id);
}

export type PromotionQuote = { rate_bps: number; fee_cents: number; days: number };

/** What promoting a listing would cost if it sells: the rate and the fee at today's price. */
export async function fetchPromotionQuote(listingId: string): Promise<PromotionQuote> {
  const { data, error } = await supabase
    .rpc('promotion_quote', { p_listing_id: listingId })
    .single();
  if (error) throw error;
  return data;
}

export async function promoteListing(listingId: string): Promise<string> {
  const { data, error } = await supabase.rpc('promote_listing', { p_listing_id: listingId });
  if (error) throw error;
  return data;
}

export async function stopPromotion(listingId: string): Promise<void> {
  const { error } = await supabase.rpc('stop_promotion', { p_listing_id: listingId });
  if (error) throw error;
}

/** Counts views and opens of promoted listings. The database counts each person once a day. */
export async function recordPromotionActivity(seen: string[], opened: string[]): Promise<void> {
  const { error } = await supabase.rpc('record_promotion_activity', {
    p_seen: seen,
    p_opened: opened,
  });
  if (error) throw error;
}
