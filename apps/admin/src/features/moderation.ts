import type { QueryData } from '@supabase/supabase-js';

import type { AccountStatus, ReportStatus } from '@cirqlu/shared';

import { supabase } from '@/lib/supabase';

// Reports ------------------------------------------------------------------------------------

const PERSON = 'id, display_name, username, status, deleted_at';

function reportsQuery() {
  return supabase().from('reports').select(`
    id, reason, details, status, created_at, resolved_at, resolution_note, campus_id,
    listing_id, message_id, conversation_id,
    reporter:profiles!reports_reporter_id_fkey(${PERSON}),
    reported:profiles!reports_reported_user_id_fkey(${PERSON}),
    listing:listings(id, title, status, kind, price_cents, price_unit, cover_thumb_path,
                     removed_reason, removal_kind),
    message:messages(id, kind, body, image_path, sender_id, created_at, conversation_id)
  `);
}

export type Report = QueryData<ReturnType<typeof reportsQuery>>[number];
export type Person = NonNullable<Report['reporter']>;

/** Open reports oldest first, so the longest waiting are handled first; closed ones newest first. */
export async function fetchReports(status: ReportStatus): Promise<Report[]> {
  const { data, error } = await reportsQuery()
    .eq('status', status)
    .order('created_at', { ascending: status === 'open' })
    .limit(100);
  if (error) throw error;
  return data;
}

export async function fetchReport(id: string): Promise<Report | null> {
  const { data, error } = await reportsQuery().eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export type ChatMessage = {
  id: string;
  kind: string;
  body: string | null;
  image_path: string | null;
  sender_id: string | null;
  created_at: string;
};

/**
 * The messages around a reported one, or the end of a chat. Staff can read a chat only
 * while it's part of a report, a dispute or an order on hold.
 */
export async function fetchChat(
  conversationId: string,
  around?: string | null,
  limit = 30,
): Promise<ChatMessage[]> {
  let query = supabase()
    .from('messages')
    .select('id, kind, body, image_path, sender_id, created_at')
    .eq('conversation_id', conversationId);
  if (around) query = query.lte('created_at', around);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return data.reverse();
}

/** A short-lived link to a chat photo (the bucket is private). */
export async function chatPhotoUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase().storage.from('chat-media').createSignedUrl(path, 300);
  if (error) return null;
  return data.signedUrl;
}

export async function closeReport(
  reportId: string,
  status: Exclude<ReportStatus, 'open'>,
  note: string,
) {
  const { error } = await supabase().rpc('staff_close_report', {
    p_report_id: reportId,
    p_status: status,
    p_note: note,
  });
  if (error) throw error;
}

// Listings -----------------------------------------------------------------------------------

export type ListingAction = 'remove' | 'restore' | 'clear_flag';

/** Takes a listing down, puts it back, or clears its screening flag. */
export async function moderateListing(
  listingId: string,
  action: ListingAction,
  reason: string,
  reportId?: string,
) {
  const { error } = await supabase().rpc('staff_moderate_listing', {
    p_listing_id: listingId,
    p_action: action,
    p_reason: reason,
    ...(reportId ? { p_report_id: reportId } : {}),
  });
  if (error) throw error;
}

function flagsQuery() {
  return supabase().from('listing_flags').select(`
    id, categories, matches, status, created_at, reviewed_at,
    listing:listings(id, title, description, status, kind, price_cents, price_unit,
                     cover_thumb_path, removed_reason, removal_kind,
                     seller:profiles!listings_seller_id_fkey(${PERSON}))
  `);
}

export type Flag = QueryData<ReturnType<typeof flagsQuery>>[number];

export async function fetchFlags(status: 'open' | 'cleared' | 'removed'): Promise<Flag[]> {
  const { data, error } = await flagsQuery()
    .eq('status', status)
    .order('created_at', { ascending: status === 'open' })
    .limit(100);
  if (error) throw error;
  return data;
}

function listingsQuery() {
  return supabase().from('listings').select(`
    id, title, description, status, kind, price_cents, price_unit, cover_thumb_path,
    removed_at, removed_reason, removal_kind, created_at,
    seller:profiles!listings_seller_id_fkey(${PERSON})
  `);
}

export type ModeratedListing = QueryData<ReturnType<typeof listingsQuery>>[number];

/** Listings a moderator took down, newest first. They can be put back. */
export async function fetchRemovedListings(): Promise<ModeratedListing[]> {
  const { data, error } = await listingsQuery()
    .eq('status', 'removed')
    .eq('removal_kind', 'moderation')
    .order('removed_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return data;
}

export async function fetchUserListings(userId: string): Promise<ModeratedListing[]> {
  const { data, error } = await listingsQuery()
    .eq('seller_id', userId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return data;
}

// Messages and accounts -------------------------------------------------------------------

export async function removeMessage(messageId: string, reason: string, reportId?: string) {
  const { error } = await supabase().rpc('staff_remove_message', {
    p_message_id: messageId,
    p_reason: reason,
    ...(reportId ? { p_report_id: reportId } : {}),
  });
  if (error) throw error;
}

export async function setAccountStatus(
  userId: string,
  status: AccountStatus,
  reason: string,
  reportId?: string,
) {
  const { error } = await supabase().rpc('staff_set_account_status', {
    p_user_id: userId,
    p_status: status,
    p_reason: reason,
    ...(reportId ? { p_report_id: reportId } : {}),
  });
  if (error) throw error;
}

// The moderation log ----------------------------------------------------------------------

function actionsQuery() {
  return supabase().from('moderation_actions').select(`
    id, action, reason, data, created_at, listing_id, order_id, report_id, message_id,
    actor:profiles!moderation_actions_actor_id_fkey(id, display_name),
    target:profiles!moderation_actions_target_user_id_fkey(id, display_name)
  `);
}

export type ModerationAction = QueryData<ReturnType<typeof actionsQuery>>[number];

export async function fetchActions(filter: {
  userId?: string;
  orderId?: string;
  limit?: number;
}): Promise<ModerationAction[]> {
  let query = actionsQuery();
  if (filter.userId) query = query.eq('target_user_id', filter.userId);
  if (filter.orderId) query = query.eq('order_id', filter.orderId);
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(filter.limit ?? 100);
  if (error) throw error;
  return data;
}

export const ACTION_LABELS: Record<string, string> = {
  close_report: 'Closed a report',
  remove_listing: 'Took down a listing',
  restore_listing: 'Restored a listing',
  clear_flag: 'Cleared a flag',
  remove_message: 'Removed a message',
  suspend_user: 'Suspended an account',
  ban_user: 'Banned an account',
  reactivate_user: 'Reactivated an account',
  unlock_handoff: 'Took an order off hold',
  resolve_dispute: 'Decided a dispute',
  refund_order: 'Refunded an order',
  close_chargeback: "Recorded the bank's decision on a card dispute",
  update_fees: 'Changed fees',
  update_campus: 'Changed a campus',
};
