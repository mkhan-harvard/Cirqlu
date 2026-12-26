import { Stack, useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatMeetupTime, formatPrice, type OfferTerms } from '@cirqlu/shared';

import { Composer } from '@/components/chat/composer';
import { InboxPane } from '@/components/chat/inbox-pane';
import { ListingStrip } from '@/components/chat/listing-strip';
import { MessageBubble, SystemNotice } from '@/components/chat/message-bubble';
import { OfferCard, type OfferListing } from '@/components/chat/offer-card';
import { OfferSheet, type OfferSheetMode } from '@/components/chat/offer-sheet';
import { OrderBanner } from '@/components/orders/order-banner';
import { AccountNotice } from '@/components/safety/account-notice';
import { ReportSheet } from '@/components/safety/report-sheet';
import {
  ActionMenu,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  Notice,
  Text,
  type MenuAction,
} from '@/components/ui';
import { useSuspension } from '@/features/account/queries';
import { setActiveConversation } from '@/features/chat/active';
import type { ChatMessage, ConversationSummary, Offer } from '@/features/chat/api';
import { flattenMessages, lastSeenMessageId, pendingOffer } from '@/features/chat/cache';
import {
  newMessageId,
  useConversation,
  useConversationLive,
  useMakeOffer,
  useMarkRead,
  useMessages,
  useOffers,
  useRespondToOffer,
  useSendPhoto,
  useSendText,
} from '@/features/chat/queries';
import { pickPhotos } from '@/features/media/pick';
import { useConversationOrder } from '@/features/orders/queries';
import { useHaveBlocked, useSetBlocked, type ReportTarget } from '@/features/safety/queries';
import { confirmAction } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { useAuth } from '@/providers/auth-provider';
import { maxContentWidth, useIsDesktop, useTheme } from '@/theme';

/** How far apart two messages can be and still share one timestamp. */
const GROUP_GAP_MS = 5 * 60_000;

export default function ChatScreen() {
  const { id, compose } = useLocalSearchParams<{ id: string; compose?: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const desktop = useIsDesktop();
  const thread = <ChatThread id={id} startWithOffer={compose === 'offer'} desktop={desktop} />;

  // Desktop: the inbox stays on the left, and picking another conversation swaps the chat
  // beside it. The header moves into the chat's own pane.
  return (
    <>
      <Stack.Screen options={{ headerShown: !desktop }} />
      {desktop ? (
        <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.background }}>
          <InboxPane
            selectedId={id}
            onOpen={(next) => {
              if (next !== id) router.setParams({ id: next, compose: undefined });
            }}
          />
          <View style={{ flex: 1 }}>{thread}</View>
        </View>
      ) : (
        thread
      )}
    </>
  );
}

function ChatThread({
  id,
  startWithOffer,
  desktop,
}: {
  id: string;
  startWithOffer: boolean;
  desktop: boolean;
}) {
  const conversation = useConversation(id);

  if (conversation.isPending) return <LoadingState />;
  if (conversation.isError) {
    return (
      <>
        <Stack.Screen options={{ title: 'Chat' }} />
        <ErrorState
          message={friendlyError(conversation.error)}
          onRetry={() => void conversation.refetch()}
        />
      </>
    );
  }
  return (
    <Chat
      // Each conversation starts with its own state (drafts, open sheets, errors).
      key={conversation.data.id}
      conversation={conversation.data}
      startWithOffer={startWithOffer}
      desktop={desktop}
    />
  );
}

function Chat({
  conversation,
  startWithOffer,
  desktop,
}: {
  conversation: ConversationSummary;
  startWithOffer: boolean;
  desktop: boolean;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, spacing } = useTheme();
  const { session } = useAuth();
  const me = session!.user.id;
  const otherName = conversation.other_display_name;
  const otherFirstName = otherName.split(' ')[0] ?? otherName;
  const service = conversation.listing_kind === 'service';

  const messages = useMessages(conversation.id);
  const offers = useOffers(conversation.id);
  useConversationLive(conversation.id);
  const sendText = useSendText(conversation.id);
  const sendPhoto = useSendPhoto(conversation.id);
  const makeOffer = useMakeOffer(conversation);
  const respond = useRespondToOffer(conversation);
  const { mutate: markRead } = useMarkRead(conversation.id);
  const setBlocked = useSetBlocked();
  const haveBlocked = useHaveBlocked(conversation.other_user_id);
  const order = useConversationOrder(conversation.id).data;
  // A suspended student can read the chat and finish a paid order, but not negotiate.
  const suspended = useSuspension() !== null;

  const [menuOpen, setMenuOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [sheet, setSheet] = useState<OfferSheetMode | null>(null);
  const [autoOpened, setAutoOpened] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dismissedFlag, setDismissedFlag] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  const list = flattenMessages(messages.data);
  const offerMap = new Map((offers.data ?? []).map((offer) => [offer.id, offer]));
  const waiting = pendingOffer(offers.data);
  const seenId = lastSeenMessageId(list, me, conversation);
  // The banner comes back when a newer message is flagged after it was dismissed.
  const newestFlagged = list.find((message) => message.safety_flag)?.id;
  const newestFromThem = list.find((message) => message.sender_id !== me)?.id;
  const listing: OfferListing = {
    kind: conversation.listing_kind,
    price_cents: conversation.listing_price_cents,
    price_unit: conversation.listing_price_unit,
    duration_minutes: conversation.listing_duration_minutes,
    negotiable: conversation.listing_negotiable,
    quantity: conversation.listing_quantity,
    title: conversation.listing_title,
  };
  const canOffer =
    !conversation.is_seller &&
    !conversation.is_blocked &&
    !suspended &&
    conversation.listing_status === 'active' &&
    offers.isSuccess &&
    !waiting;

  // "Expires in" labels and which times can still be picked change as time passes.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // While this chat is on screen: no pushes for it, and new messages count as read.
  const focused = useIsFocused();
  useEffect(() => {
    if (!focused) return;
    setActiveConversation(conversation.id);
    return () => setActiveConversation(null);
  }, [focused, conversation.id]);
  useEffect(() => {
    if (focused) markRead();
  }, [focused, newestFromThem, markRead]);

  // Arriving from "Make offer" on a listing opens the offer form once the offers are in
  // (there may already be one waiting). Adjusting state while rendering, as React suggests
  // for state that follows other values.
  if (startWithOffer && !autoOpened && offers.isSuccess) {
    setAutoOpened(true);
    if (canOffer) setSheet({ type: 'new' });
  }

  const run = async (action: () => Promise<unknown>) => {
    setActionError(null);
    try {
      await action();
    } catch (error) {
      setActionError(friendlyError(error));
    }
  };

  const accept = (offer: Offer, acceptedTime: string | null) =>
    void run(async () => {
      const ok = await confirmAction(
        service && acceptedTime
          ? {
              title: 'Confirm this time?',
              message: `${formatMeetupTime(acceptedTime)} for ${formatPrice(offer.amount_cents)}.`,
              confirmLabel: 'Confirm',
            }
          : {
              title: `Accept ${formatPrice(offer.amount_cents)}?`,
              message: 'You both agree to this price. Meet somewhere public on campus to swap.',
              confirmLabel: 'Accept',
            },
      );
      if (ok) {
        await respond.mutateAsync({
          offerId: offer.id,
          response: { action: 'accept', acceptedTime },
        });
      }
    });

  const decline = (offer: Offer) =>
    void run(async () => {
      const ok = await confirmAction({
        title: service ? 'Decline this request?' : 'Decline this offer?',
        message: `${otherFirstName} can still message you or send another.`,
        confirmLabel: 'Decline',
        destructive: true,
      });
      if (ok) await respond.mutateAsync({ offerId: offer.id, response: { action: 'decline' } });
    });

  const withdraw = (offer: Offer) =>
    void run(async () => {
      const ok = await confirmAction({
        title: service ? 'Withdraw your request?' : 'Withdraw your offer?',
        message: 'You can make a new one afterwards.',
        confirmLabel: 'Withdraw',
        destructive: true,
      });
      if (ok) await respond.mutateAsync({ offerId: offer.id, response: { action: 'withdraw' } });
    });

  const submitOffer = async (terms: OfferTerms) => {
    if (sheet?.type === 'counter') {
      await respond.mutateAsync({
        offerId: sheet.offer.id,
        response: { action: 'counter', amountCents: terms.amountCents, times: terms.times },
      });
    } else {
      await makeOffer.mutateAsync(terms);
    }
  };

  const sendPicked = () =>
    void run(async () => {
      const [image] = await pickPhotos(1);
      if (image) sendPhoto.mutate({ id: newMessageId(), image });
    });

  const retry = (message: ChatMessage) => {
    if (message.kind === 'text' && message.body) {
      sendText.mutate({ id: message.id, body: message.body });
    } else if (message.kind === 'image' && message.localUri) {
      sendPhoto.mutate({
        id: message.id,
        image: {
          uri: message.localUri,
          width: message.image_width ?? 0,
          height: message.image_height ?? 0,
        },
      });
    }
  };

  const toggleBlock = () =>
    void run(async () => {
      const blocking = !haveBlocked;
      const ok = await confirmAction(
        blocking
          ? {
              title: `Block ${otherFirstName}?`,
              message: `You won't see each other's listings or be able to message or make offers. ${otherFirstName} won't be told.`,
              confirmLabel: 'Block',
              destructive: true,
            }
          : {
              title: `Unblock ${otherFirstName}?`,
              message: 'You will see each other’s listings and can message again.',
              confirmLabel: 'Unblock',
            },
      );
      if (ok)
        await setBlocked.mutateAsync({ userId: conversation.other_user_id, blocked: blocking });
    });

  const menu: MenuAction[] = [
    {
      label: `View ${otherFirstName}'s profile`,
      icon: 'person',
      onPress: () =>
        router.push({ pathname: '/user/[id]', params: { id: conversation.other_user_id } }),
    },
    {
      label: 'View listing',
      icon: 'tag',
      onPress: () =>
        router.push({ pathname: '/listing/[id]', params: { id: conversation.listing_id } }),
    },
    {
      label: `Report ${otherFirstName}`,
      icon: 'flag',
      onPress: () =>
        setReportTarget({ kind: 'user', userId: conversation.other_user_id, name: otherName }),
      testID: 'menu-report',
    },
    {
      label: haveBlocked ? `Unblock ${otherFirstName}` : `Block ${otherFirstName}`,
      icon: 'block',
      destructive: !haveBlocked,
      onPress: toggleBlock,
      testID: 'menu-block',
    },
  ];

  const renderItem = ({ item, index }: { item: ChatMessage; index: number }) => {
    if (item.kind === 'system') return <SystemNotice message={item} />;
    if (item.kind === 'offer') {
      const offer = item.offer_id ? offerMap.get(item.offer_id) : undefined;
      if (!offer) return null;
      return (
        <OfferCard
          offer={offer}
          listing={listing}
          mine={offer.created_by === me}
          otherName={otherFirstName}
          busy={respond.isPending || conversation.is_blocked || suspended}
          now={now}
          onAccept={(time) => accept(offer, time)}
          onCounter={() => setSheet({ type: 'counter', offer })}
          onDecline={() => decline(offer)}
          onWithdraw={() => withdraw(offer)}
        />
      );
    }
    // The list is upside down: the item before this one is the newer message.
    const newer = list[index - 1];
    const showTime =
      !newer ||
      newer.sender_id !== item.sender_id ||
      newer.kind !== item.kind ||
      Date.parse(newer.created_at) - Date.parse(item.created_at) > GROUP_GAP_MS;
    return (
      <MessageBubble
        message={item}
        mine={item.sender_id === me}
        senderName={otherFirstName}
        showTime={showTime}
        seen={item.id === seenId}
        onRetry={() => retry(item)}
      />
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen
        options={{
          title: otherName,
          headerRight: () => (
            <IconButton
              icon="more"
              label="More options"
              onPress={() => setMenuOpen(true)}
              testID="chat-menu"
            />
          ),
        }}
      />
      {desktop ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            paddingLeft: spacing.xl,
            paddingRight: spacing.sm,
            paddingVertical: spacing.sm,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          <Text variant="heading" numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">
            {otherName}
          </Text>
          <IconButton
            icon="more"
            label="More options"
            onPress={() => setMenuOpen(true)}
            testID="chat-menu"
          />
        </View>
      ) : null}
      <ListingStrip
        conversation={conversation}
        onPress={() =>
          router.push({ pathname: '/listing/[id]', params: { id: conversation.listing_id } })
        }
      />
      {order ? (
        <OrderBanner
          order={order}
          onOpen={() => router.push({ pathname: '/order/[id]', params: { id: order.id } })}
          onPay={() =>
            router.push({ pathname: '/checkout/[orderId]', params: { orderId: order.id } })
          }
        />
      ) : null}
      {newestFlagged && newestFlagged !== dismissedFlag ? (
        <View
          style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.md }}
          testID="safety-banner"
        >
          <Notice
            tone="warning"
            title="Keep payments in Cirqlu"
            body="Only payments made in the app are covered by Buyer Protection. Be careful if someone asks you to pay with Venmo, Zelle or Cash App, or to move to texting."
            onDismiss={() => setDismissedFlag(newestFlagged)}
          />
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 44 : 0}
      >
        {messages.isPending ? (
          <LoadingState />
        ) : messages.isError ? (
          <ErrorState
            message={friendlyError(messages.error)}
            onRetry={() => void messages.refetch()}
          />
        ) : list.length === 0 ? (
          <EmptyState
            icon="chat"
            title={`Say hi to ${otherFirstName}`}
            body={
              conversation.is_seller
                ? 'Answer questions and agree on a time to meet.'
                : service
                  ? 'Ask a question, or request a time that works for you.'
                  : 'Ask a question, or make an offer.'
            }
          />
        ) : (
          <FlatList
            inverted
            data={list}
            keyExtractor={(message) => message.id}
            renderItem={renderItem}
            onEndReached={() => {
              if (messages.hasNextPage && !messages.isFetchingNextPage)
                void messages.fetchNextPage();
            }}
            onEndReachedThreshold={0.3}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: spacing.lg,
              paddingVertical: spacing.md,
              width: '100%',
              maxWidth: maxContentWidth,
              alignSelf: 'center',
            }}
            testID="message-list"
          />
        )}

        <SafeAreaView
          edges={['bottom']}
          style={{
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: colors.background,
          }}
        >
          <View
            style={{
              gap: spacing.sm,
              paddingHorizontal: spacing.lg,
              paddingVertical: spacing.sm,
              width: '100%',
              maxWidth: maxContentWidth,
              alignSelf: 'center',
            }}
          >
            {actionError ? (
              <Text variant="small" color="danger" accessibilityLiveRegion="polite">
                {actionError}
              </Text>
            ) : null}
            {conversation.is_blocked ? (
              haveBlocked ? (
                <>
                  <Notice
                    icon="block"
                    body={`You blocked ${otherFirstName}. Unblock them to message each other again.`}
                  />
                  <Button
                    title={`Unblock ${otherFirstName}`}
                    variant="secondary"
                    size="md"
                    onPress={toggleBlock}
                  />
                </>
              ) : (
                <Notice icon="block" body="You can't reply to this conversation." />
              )
            ) : suspended ? (
              <AccountNotice action="send messages" />
            ) : (
              <>
                {canOffer ? (
                  <Button
                    title={service ? 'Request a time' : 'Make an offer'}
                    variant="secondary"
                    size="md"
                    icon={<Icon name={service ? 'calendar' : 'offer'} size={18} color="primary" />}
                    onPress={() => setSheet({ type: 'new' })}
                    testID="make-offer"
                  />
                ) : null}
                <Composer
                  onSend={(body) => sendText.mutate({ id: newMessageId(), body })}
                  onPickPhoto={sendPicked}
                />
              </>
            )}
          </View>
        </SafeAreaView>
      </KeyboardAvoidingView>

      <OfferSheet
        mode={sheet}
        listing={listing}
        bySeller={conversation.is_seller}
        onClose={() => setSheet(null)}
        onSubmit={submitOffer}
      />
      <ActionMenu visible={menuOpen} actions={menu} onClose={() => setMenuOpen(false)} />
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
    </View>
  );
}
