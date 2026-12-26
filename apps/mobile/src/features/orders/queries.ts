import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import type { DisputeReason } from '@cirqlu/shared';

import { listenToTopic } from '@/lib/realtime';
import { useAuth } from '@/providers/auth-provider';

import {
  cancelOrder,
  cashOut,
  confirmHandoff,
  confirmReceived,
  createOrder,
  fetchCashouts,
  fetchConversationOrder,
  fetchDisputeDecision,
  fetchEarnings,
  fetchHandoffCode,
  fetchMeetupSpots,
  fetchOrder,
  fetchOrderEvents,
  fetchOrders,
  fetchQuote,
  fetchReviews,
  openDispute,
  refreshPayouts,
  setMeetupSpot,
  submitReview,
} from './api';
import { trackHandoffCompleted, type HandedOffOrder } from './funnel';

export const orderKeys = {
  all: ['orders'] as const,
  list: (userId: string | undefined, open: boolean) => ['orders', 'list', userId, open] as const,
  detail: (id: string) => ['orders', 'detail', id] as const,
  events: (id: string) => ['orders', 'events', id] as const,
  code: (id: string) => ['orders', 'code', id] as const,
  decision: (id: string) => ['orders', 'decision', id] as const,
  conversation: (id: string) => ['orders', 'conversation', id] as const,
  quote: (listingId: string) => ['orders', 'quote', listingId] as const,
  spots: (userId: string | undefined) => ['orders', 'spots', userId] as const,
  earnings: (userId: string | undefined) => ['earnings', userId] as const,
  cashouts: (userId: string | undefined) => ['earnings', 'cashouts', userId] as const,
  reviews: (userId: string) => ['reviews', userId] as const,
};

// Reading ------------------------------------------------------------------------------------

export function useOrder(id: string | undefined) {
  return useQuery({
    queryKey: orderKeys.detail(id ?? ''),
    enabled: !!id,
    queryFn: () => fetchOrder(id!),
  });
}

export function useOrders(open: boolean) {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: orderKeys.list(userId, open),
    enabled: !!userId,
    queryFn: () => fetchOrders(open),
  });
}

export function useConversationOrder(conversationId: string | undefined) {
  return useQuery({
    queryKey: orderKeys.conversation(conversationId ?? ''),
    enabled: !!conversationId,
    queryFn: () => fetchConversationOrder(conversationId!),
  });
}

export function useOrderEvents(orderId: string | undefined) {
  return useQuery({
    queryKey: orderKeys.events(orderId ?? ''),
    enabled: !!orderId,
    queryFn: () => fetchOrderEvents(orderId!),
  });
}

/** The buyer's handoff code, once they've paid. */
/** Loaded once Cirqlu has decided the reported problem. */
export function useDisputeDecision(orderId: string | undefined, decided: boolean) {
  return useQuery({
    queryKey: orderKeys.decision(orderId ?? ''),
    enabled: !!orderId && decided,
    queryFn: () => fetchDisputeDecision(orderId!),
  });
}

export function useHandoffCode(orderId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: orderKeys.code(orderId ?? ''),
    enabled: !!orderId && enabled,
    queryFn: () => fetchHandoffCode(orderId!),
    staleTime: Infinity,
  });
}

export function useQuote(listingId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: orderKeys.quote(listingId ?? ''),
    enabled: !!listingId && enabled,
    queryFn: () => fetchQuote(listingId!),
  });
}

export function useMeetupSpots() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: orderKeys.spots(userId),
    enabled: !!userId,
    queryFn: fetchMeetupSpots,
    staleTime: 60 * 60 * 1000,
  });
}

export function useEarnings(enabled = true) {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: orderKeys.earnings(userId),
    enabled: !!userId && enabled,
    queryFn: fetchEarnings,
  });
}

export function useCashouts() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: orderKeys.cashouts(userId),
    enabled: !!userId,
    queryFn: fetchCashouts,
  });
}

export function useReviews(userId: string | undefined) {
  return useQuery({
    queryKey: orderKeys.reviews(userId ?? ''),
    enabled: !!userId,
    queryFn: () => fetchReviews(userId!),
  });
}

// Live updates -------------------------------------------------------------------------------

/** Refetches everything that shows an order, after it changed. */
export function refreshOrder(
  queryClient: QueryClient,
  order: { id: string; conversation_id?: string | null } | null,
) {
  if (order) {
    void queryClient.invalidateQueries({ queryKey: orderKeys.detail(order.id) });
    void queryClient.invalidateQueries({ queryKey: orderKeys.events(order.id) });
    void queryClient.invalidateQueries({ queryKey: orderKeys.code(order.id) });
    void queryClient.invalidateQueries({ queryKey: orderKeys.decision(order.id) });
    if (order.conversation_id) {
      void queryClient.invalidateQueries({
        queryKey: orderKeys.conversation(order.conversation_id),
      });
    }
  }
  void queryClient.invalidateQueries({ queryKey: ['orders', 'list'] });
  void queryClient.invalidateQueries({ queryKey: ['earnings'] });
  // Orders reserve listings, and cancelling puts them back on sale.
  void queryClient.invalidateQueries({ queryKey: ['listings', 'detail'] });
}

/**
 * Keeps orders current while signed in: the database broadcasts every change to an order
 * to both people (the `order` event on `user:<id>`). Mounted once, with the tabs.
 */
export function useOrdersLive() {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) return;
    return listenToTopic(
      `user:${userId}`,
      (event, payload) => {
        if (event !== 'order' || typeof payload.id !== 'string') return;
        refreshOrder(queryClient, {
          id: payload.id,
          conversation_id:
            typeof payload.conversation_id === 'string' ? payload.conversation_id : null,
        });
      },
      () => {
        void queryClient.invalidateQueries({ queryKey: orderKeys.all });
        void queryClient.invalidateQueries({ queryKey: ['earnings'] });
      },
    );
  }, [userId, queryClient]);
}

// Changes ------------------------------------------------------------------------------------

export function useCreateOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createOrder,
    onSuccess: (orderId) => refreshOrder(queryClient, { id: orderId }),
  });
}

/** Runs an order change, then refetches the order everywhere it shows. */
function useOrderMutation<T, R>(
  orderId: string,
  conversationId: string | null,
  run: (input: T) => Promise<R>,
  onSuccess?: (result: R) => void,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    ...(onSuccess ? { onSuccess } : {}),
    onSettled: () => refreshOrder(queryClient, { id: orderId, conversation_id: conversationId }),
  });
}

type OrderRef = { id: string; conversation_id: string | null };

export function useSetMeetupSpot(order: OrderRef) {
  return useOrderMutation(order.id, order.conversation_id, (spotId: string) =>
    setMeetupSpot(order.id, spotId),
  );
}

export function useConfirmHandoff(order: OrderRef & HandedOffOrder) {
  return useOrderMutation(
    order.id,
    order.conversation_id,
    (code: string) => confirmHandoff(order.id, code),
    (result) => {
      if (result.confirmed) trackHandoffCompleted(order);
    },
  );
}

export function useCancelOrder(order: OrderRef) {
  return useOrderMutation(order.id, order.conversation_id, () => cancelOrder(order.id));
}

export function useConfirmReceived(order: OrderRef) {
  return useOrderMutation(order.id, order.conversation_id, () => confirmReceived(order.id));
}

export function useOpenDispute(order: OrderRef) {
  return useOrderMutation(
    order.id,
    order.conversation_id,
    ({ reason, details }: { reason: DisputeReason; details: string }) =>
      openDispute(order.id, reason, details),
  );
}

export function useSubmitReview(order: OrderRef) {
  return useOrderMutation(
    order.id,
    order.conversation_id,
    ({ rating, body }: { rating: number; body?: string }) => submitReview(order.id, rating, body),
  );
}

export function useCashOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: cashOut,
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ['earnings'] }),
  });
}

/** Asks Stripe how payout setup went; money waiting for it goes out. */
export function useRefreshPayouts() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: refreshPayouts,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['earnings'] });
      void queryClient.invalidateQueries({ queryKey: ['orders', 'list'] });
    },
  });
}
