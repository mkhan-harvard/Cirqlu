import type { ListingKind, ListingStatus, PriceUnit, Tables } from '@cirqlu/shared';

import { uploadChatPhoto, type LocalImage } from '@/features/media/images';
import { supabase } from '@/lib/supabase';

/** One row of the inbox, or the header of a chat: what my_conversations returns. */
export type ConversationSummary = {
  id: string;
  listing_id: string;
  listing_title: string;
  listing_kind: ListingKind;
  listing_status: ListingStatus;
  listing_price_cents: number;
  listing_price_unit: PriceUnit;
  listing_negotiable: boolean;
  listing_quantity: number;
  listing_duration_minutes: number | null;
  listing_cover_thumb_path: string | null;
  is_seller: boolean;
  other_user_id: string;
  other_display_name: string;
  other_username: string | null;
  other_avatar_path: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  last_message_sender_id: string | null;
  unread_count: number;
  /** When the other person last read the chat, for "Seen". */
  other_last_read_at: string | null;
  /** Either person has blocked the other. */
  is_blocked: boolean;
  created_at: string;
};

export const MESSAGE_COLUMNS =
  'id, conversation_id, sender_id, kind, body, image_path, image_width, image_height, offer_id, meta, safety_flag, created_at';

export type Message = Pick<
  Tables<'messages'>,
  | 'id'
  | 'conversation_id'
  | 'sender_id'
  | 'kind'
  | 'body'
  | 'image_path'
  | 'image_width'
  | 'image_height'
  | 'offer_id'
  | 'meta'
  | 'safety_flag'
  | 'created_at'
>;

/** A message as the chat shows it: possibly still sending, or failed to send. */
export type ChatMessage = Message & {
  status?: 'sending' | 'failed';
  /** The photo on this device, shown until the upload finishes. */
  localUri?: string;
};

export const OFFER_COLUMNS =
  'id, conversation_id, listing_id, created_by, parent_offer_id, amount_cents, quantity, proposed_times, accepted_time, status, expires_at, responded_at, created_at';

export type Offer = Pick<
  Tables<'offers'>,
  | 'id'
  | 'conversation_id'
  | 'listing_id'
  | 'created_by'
  | 'parent_offer_id'
  | 'amount_cents'
  | 'quantity'
  | 'proposed_times'
  | 'accepted_time'
  | 'status'
  | 'expires_at'
  | 'responded_at'
  | 'created_at'
>;

export type OfferAction = 'accept' | 'decline' | 'counter' | 'withdraw';

export const MESSAGE_PAGE_SIZE = 40;
export const INBOX_LIMIT = 100;

/** The same shape PostgREST uses for "no rows", so friendlyError explains it. */
function notFound() {
  return Object.assign(new Error('Not found'), { code: 'PGRST116' });
}

export async function fetchInbox(): Promise<ConversationSummary[]> {
  const { data, error } = await supabase.rpc('my_conversations', { p_limit: INBOX_LIMIT });
  if (error) throw error;
  return data as ConversationSummary[];
}

export async function fetchConversation(id: string): Promise<ConversationSummary> {
  const { data, error } = await supabase.rpc('my_conversations', { p_conversation_id: id });
  if (error) throw error;
  const row = (data as ConversationSummary[])[0];
  if (!row) throw notFound();
  return row;
}

/** A page of messages, newest first, older than `before` when given. */
export async function fetchMessages(conversationId: string, before: string | null) {
  let query = supabase
    .from('messages')
    .select(MESSAGE_COLUMNS)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(MESSAGE_PAGE_SIZE);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query;
  if (error) throw error;
  return data as Message[];
}

/** Every offer in a conversation, oldest first. A conversation has a handful at most. */
export async function fetchOffers(conversationId: string) {
  const { data, error } = await supabase
    .from('offers')
    .select(OFFER_COLUMNS)
    .eq('conversation_id', conversationId)
    .order('created_at');
  if (error) throw error;
  return data as Offer[];
}

async function fetchMessage(id: string) {
  const { data, error } = await supabase
    .from('messages')
    .select(MESSAGE_COLUMNS)
    .eq('id', id)
    .single();
  if (error) throw error;
  return data as Message;
}

type NewMessage =
  | { kind: 'text'; body: string }
  | { kind: 'image'; image_path: string; image_width: number; image_height: number };

/**
 * Sends a message with an id made on the phone, so sending again after a lost response
 * can't post it twice: the second insert hits the primary key and we fetch the first.
 */
async function insertMessage(id: string, conversationId: string, message: NewMessage) {
  const { data, error } = await supabase
    .from('messages')
    .insert({ id, conversation_id: conversationId, ...message })
    .select(MESSAGE_COLUMNS)
    .single();
  if (error?.code === '23505') return fetchMessage(id);
  if (error) throw error;
  return data as Message;
}

export function sendTextMessage(id: string, conversationId: string, body: string) {
  return insertMessage(id, conversationId, { kind: 'text', body });
}

export async function sendPhotoMessage(
  id: string,
  conversationId: string,
  userId: string,
  image: LocalImage,
) {
  const photo = await uploadChatPhoto(conversationId, userId, image);
  return insertMessage(id, conversationId, {
    kind: 'image',
    image_path: photo.path,
    image_width: photo.width,
    image_height: photo.height,
  });
}

/** Opens the buyer's conversation about a listing, creating it the first time. */
export async function startConversation(listingId: string) {
  const { data, error } = await supabase.rpc('start_conversation', { p_listing_id: listingId });
  if (error) throw error;
  return data;
}

export type OfferRequest = {
  amountCents: number;
  quantity: number;
  /** ISO start times, for services. */
  times: string[] | null;
};

export async function makeOffer(conversationId: string, offer: OfferRequest) {
  const { data, error } = await supabase.rpc('make_offer', {
    p_conversation_id: conversationId,
    p_amount_cents: offer.amountCents,
    p_quantity: offer.quantity,
    ...(offer.times ? { p_proposed_times: offer.times } : {}),
  });
  if (error) throw error;
  return data;
}

export type OfferResponse =
  | { action: 'accept'; acceptedTime?: string | null }
  | { action: 'decline' | 'withdraw' }
  | { action: 'counter'; amountCents: number; times: string[] | null };

export async function respondToOffer(offerId: string, response: OfferResponse) {
  const { data, error } = await supabase.rpc('respond_to_offer', {
    p_offer_id: offerId,
    p_action: response.action,
    ...(response.action === 'counter'
      ? {
          p_amount_cents: response.amountCents,
          ...(response.times ? { p_proposed_times: response.times } : {}),
        }
      : {}),
    ...(response.action === 'accept' && response.acceptedTime
      ? { p_accepted_time: response.acceptedTime }
      : {}),
  });
  if (error) throw error;
  return data;
}

export async function markConversationRead(conversationId: string) {
  const { error } = await supabase.rpc('mark_read', { p_conversation_id: conversationId });
  if (error) throw error;
}

export type UnreadCounts = { conversations: number; notifications: number };

export async function fetchUnreadCounts(): Promise<UnreadCounts> {
  const { data, error } = await supabase.rpc('unread_counts');
  if (error) throw error;
  return data[0] ?? { conversations: 0, notifications: 0 };
}

/** A short-lived link to a chat photo; the bucket is private. */
export async function signedChatImageUrl(path: string) {
  const { data, error } = await supabase.storage.from('chat-media').createSignedUrl(path, 60 * 60);
  if (error) throw error;
  return data.signedUrl;
}
