import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useEffect } from 'react';

import type { LocalImage } from '@/features/media/images';
import { track } from '@/lib/analytics';
import { listenToTopic } from '@/lib/realtime';
import { useAuth } from '@/providers/auth-provider';

import {
  fetchConversation,
  fetchInbox,
  fetchMessages,
  fetchOffers,
  fetchUnreadCounts,
  makeOffer,
  markConversationRead,
  MESSAGE_PAGE_SIZE,
  respondToOffer,
  sendPhotoMessage,
  sendTextMessage,
  signedChatImageUrl,
  startConversation,
  type ChatMessage,
  type ConversationSummary,
  type Offer,
  type OfferRequest,
  type OfferResponse,
} from './api';
import {
  isMessage,
  isOffer,
  markMessageFailed,
  upsertMessage,
  upsertOffer,
  type MessagePages,
} from './cache';

export const chatKeys = {
  all: ['chat'] as const,
  inbox: (userId: string | undefined) => ['chat', 'inbox', userId] as const,
  unread: (userId: string | undefined) => ['chat', 'unread', userId] as const,
  conversation: (id: string) => ['chat', 'conversation', id] as const,
  messages: (id: string) => ['chat', 'messages', id] as const,
  offers: (id: string) => ['chat', 'offers', id] as const,
  image: (path: string) => ['chat', 'image', path] as const,
};

// Reading ------------------------------------------------------------------------------------

export function useInbox() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({ queryKey: chatKeys.inbox(userId), enabled: !!userId, queryFn: fetchInbox });
}

export function useUnreadCounts() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: chatKeys.unread(userId),
    enabled: !!userId,
    queryFn: fetchUnreadCounts,
  });
}

export function useConversation(id: string | undefined) {
  return useQuery({
    queryKey: chatKeys.conversation(id ?? ''),
    enabled: !!id,
    queryFn: () => fetchConversation(id!),
  });
}

export function useMessages(conversationId: string | undefined) {
  return useInfiniteQuery({
    queryKey: chatKeys.messages(conversationId ?? ''),
    enabled: !!conversationId,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }): Promise<ChatMessage[]> => fetchMessages(conversationId!, pageParam),
    getNextPageParam: (lastPage) =>
      lastPage.length < MESSAGE_PAGE_SIZE
        ? undefined
        : (lastPage[lastPage.length - 1]?.created_at ?? undefined),
  });
}

export function useOffers(conversationId: string | undefined) {
  return useQuery({
    queryKey: chatKeys.offers(conversationId ?? ''),
    enabled: !!conversationId,
    queryFn: () => fetchOffers(conversationId!),
  });
}

/** A signed link to a chat photo, refreshed before it expires. */
export function useChatImageUrl(path: string | null) {
  return useQuery({
    queryKey: chatKeys.image(path ?? ''),
    enabled: !!path,
    queryFn: () => signedChatImageUrl(path!),
    staleTime: 50 * 60 * 1000,
    gcTime: 55 * 60 * 1000,
  });
}

// Live updates -------------------------------------------------------------------------------

function refreshConversation(queryClient: QueryClient, id: string) {
  void queryClient.invalidateQueries({ queryKey: chatKeys.messages(id) });
  void queryClient.invalidateQueries({ queryKey: chatKeys.offers(id) });
  void queryClient.invalidateQueries({ queryKey: chatKeys.conversation(id) });
}

/** Keeps an open chat current: new messages, offer changes and read receipts. */
export function useConversationLive(conversationId: string | undefined) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const me = session?.user.id;

  useEffect(() => {
    if (!conversationId) return;
    return listenToTopic(
      `conversation:${conversationId}`,
      (event, payload) => {
        if (event === 'message' && isMessage(payload)) {
          queryClient.setQueryData<MessagePages>(chatKeys.messages(conversationId), (data) =>
            upsertMessage(data, payload),
          );
        } else if (event === 'offer' && isOffer(payload)) {
          queryClient.setQueryData<Offer[]>(chatKeys.offers(conversationId), (offers) =>
            upsertOffer(offers, payload),
          );
        } else if (
          event === 'read' &&
          payload.user_id !== me &&
          typeof payload.read_at === 'string'
        ) {
          const readAt = payload.read_at;
          queryClient.setQueryData<ConversationSummary>(
            chatKeys.conversation(conversationId),
            (conversation) =>
              conversation ? { ...conversation, other_last_read_at: readAt } : conversation,
          );
        }
      },
      () => refreshConversation(queryClient, conversationId),
    );
  }, [conversationId, me, queryClient]);
}

/**
 * Keeps the inbox, the unread badges and the notification list current. Mounted once,
 * while signed in.
 */
export function useInboxLive() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) return;
    const refresh = (what: 'inbox' | 'notification' | 'all') => {
      void queryClient.invalidateQueries({ queryKey: chatKeys.unread(userId) });
      if (what !== 'notification')
        void queryClient.invalidateQueries({ queryKey: chatKeys.inbox(userId) });
      if (what !== 'inbox')
        void queryClient.invalidateQueries({ queryKey: ['notifications', userId] });
    };
    return listenToTopic(
      `user:${userId}`,
      (event) => {
        if (event === 'inbox') refresh('inbox');
        else if (event === 'notification') refresh('notification');
      },
      () => refresh('all'),
    );
  }, [userId, queryClient]);
}

// Sending ------------------------------------------------------------------------------------

function optimisticMessage(
  conversationId: string,
  senderId: string,
  fields: Partial<ChatMessage> & Pick<ChatMessage, 'id' | 'kind'>,
): ChatMessage {
  return {
    conversation_id: conversationId,
    sender_id: senderId,
    body: null,
    image_path: null,
    image_width: null,
    image_height: null,
    offer_id: null,
    meta: null,
    safety_flag: false,
    created_at: new Date().toISOString(),
    status: 'sending',
    ...fields,
  };
}

/**
 * Sends a text message. It shows at once and turns into the saved message when the
 * server answers; if sending fails it stays, marked, so it can be tried again with the
 * same id.
 */
export function useSendText(conversationId: string) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const key = chatKeys.messages(conversationId);

  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      sendTextMessage(id, conversationId, body),
    onMutate: async ({ id, body }) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<MessagePages>(key, (data) =>
        upsertMessage(
          data,
          optimisticMessage(conversationId, session!.user.id, { id, kind: 'text', body }),
        ),
      );
    },
    onSuccess: (message) =>
      queryClient.setQueryData<MessagePages>(key, (data) => upsertMessage(data, message)),
    onError: (_error, { id }) =>
      queryClient.setQueryData<MessagePages>(key, (data) => markMessageFailed(data, id)),
  });
}

/** Sends a photo, shown from the device while it uploads. */
export function useSendPhoto(conversationId: string) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const key = chatKeys.messages(conversationId);

  return useMutation({
    mutationFn: ({ id, image }: { id: string; image: LocalImage }) =>
      sendPhotoMessage(id, conversationId, session!.user.id, image),
    onMutate: async ({ id, image }) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<MessagePages>(key, (data) =>
        upsertMessage(
          data,
          optimisticMessage(conversationId, session!.user.id, {
            id,
            kind: 'image',
            image_width: image.width,
            image_height: image.height,
            localUri: image.uri,
          }),
        ),
      );
    },
    onSuccess: (message) =>
      queryClient.setQueryData<MessagePages>(key, (data) => upsertMessage(data, message)),
    onError: (_error, { id }) =>
      queryClient.setQueryData<MessagePages>(key, (data) => markMessageFailed(data, id)),
  });
}

/** A fresh id for a message, made on the phone so a retry can't send it twice. */
export const newMessageId = () => randomUUID();

function useRefreshAfterOffer(conversationId: string) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  return () => {
    // Realtime normally delivers these first; this covers a dropped connection.
    refreshConversation(queryClient, conversationId);
    void queryClient.invalidateQueries({ queryKey: chatKeys.inbox(session?.user.id) });
  };
}

type ConversationRef = Pick<ConversationSummary, 'id' | 'listing_id'>;

export function useMakeOffer(conversation: ConversationRef) {
  const refresh = useRefreshAfterOffer(conversation.id);
  return useMutation({
    mutationFn: (offer: OfferRequest) => makeOffer(conversation.id, offer),
    onSuccess: (_data, offer) =>
      track('offer_sent', {
        listing_id: conversation.listing_id,
        amount_cents: offer.amountCents,
        counter: false,
      }),
    onSettled: refresh,
  });
}

export function useRespondToOffer(conversation: ConversationRef) {
  const refresh = useRefreshAfterOffer(conversation.id);
  return useMutation({
    mutationFn: ({ offerId, response }: { offerId: string; response: OfferResponse }) =>
      respondToOffer(offerId, response),
    onSuccess: (_data, { response }) => {
      // A counter is a new offer from the other side.
      if (response.action === 'counter') {
        track('offer_sent', {
          listing_id: conversation.listing_id,
          amount_cents: response.amountCents,
          counter: true,
        });
      }
    },
    onSettled: refresh,
  });
}

/** Clears the unread count for a conversation and tells the other person it was seen. */
export function useMarkRead(conversationId: string) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id;
  return useMutation({
    mutationFn: () => markConversationRead(conversationId),
    onMutate: () => {
      queryClient.setQueryData<ConversationSummary[]>(chatKeys.inbox(userId), (rows) =>
        rows?.map((row) => (row.id === conversationId ? { ...row, unread_count: 0 } : row)),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: chatKeys.unread(userId) });
      void queryClient.invalidateQueries({ queryKey: ['notifications', userId] });
    },
  });
}

export function useStartConversation() {
  return useMutation({ mutationFn: startConversation });
}
