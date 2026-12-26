import * as Linking from 'expo-linking';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  CONDITION_LABELS,
  formatDuration,
  formatListingPrice,
  formatMoney,
  timeAgo,
} from '@cirqlu/shared';

import { ListingBanner } from '@/components/ads/listing-banner';
import { PhotoCarousel } from '@/components/listings/photo-carousel';
import { PromotionCard } from '@/components/promotions/promotion-card';
import { AccountNotice } from '@/components/safety/account-notice';
import { ReportSheet } from '@/components/safety/report-sheet';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorState,
  Icon,
  IconButton,
  LoadingState,
  Notice,
  Text,
} from '@/components/ui';
import { useSuspension } from '@/features/account/queries';
import { useStartConversation } from '@/features/chat/queries';
import type { ListingDetail } from '@/features/listings/api';
import {
  categoryIcon,
  useDeleteListing,
  useIsSaved,
  useListing,
  useSetListingStatus,
  useToggleSaved,
} from '@/features/listings/queries';
import { publicImageUrl } from '@/features/media/images';
import { useCreateOrder, useOrders, useQuote } from '@/features/orders/queries';
import { confirmAction } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { useAuth } from '@/providers/auth-provider';
import { MAX_WIDE_CONTENT_WIDTH, maxContentWidth, useIsDesktop, useTheme } from '@/theme';

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const listing = useListing(id);

  if (listing.isPending) return <LoadingState />;
  if (listing.isError) {
    return (
      <ErrorState message={friendlyError(listing.error)} onRetry={() => void listing.refetch()} />
    );
  }
  return (
    <ListingView listing={listing.data} isOwner={listing.data.seller_id === session?.user.id} />
  );
}

const canShare =
  Platform.OS !== 'web' ||
  (typeof navigator !== 'undefined' && typeof navigator.share === 'function');

async function shareListing(listing: ListingDetail, price: string) {
  const url = Linking.createURL(`/listing/${listing.id}`);
  try {
    await Share.share({ message: `${listing.title} (${price}) on Cirqlu: ${url}` });
  } catch {
    // Closed without sharing.
  }
}

function ListingView({ listing, isOwner }: { listing: ListingDetail; isOwner: boolean }) {
  const { colors, spacing } = useTheme();
  const desktop = useIsDesktop();
  const [reporting, setReporting] = useState(false);
  const [photoWidth, setPhotoWidth] = useState(0);
  const price = formatListingPrice(listing.price_cents, listing.price_unit);
  const actions = isOwner ? <OwnerActions listing={listing} /> : <BuyerActions listing={listing} />;

  const header = (
    <Stack.Screen
      options={{
        title: '',
        headerRight: canShare
          ? () => (
              <IconButton
                icon="share"
                label="Share"
                onPress={() => void shareListing(listing, price)}
              />
            )
          : undefined,
      }}
    />
  );
  const report = (
    <ReportSheet
      target={reporting ? { kind: 'listing', listingId: listing.id, title: listing.title } : null}
      onClose={() => setReporting(false)}
    />
  );

  // Desktop: the photos on the left; the details, with the buttons near the top, on the right.
  if (desktop) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {header}
        <ScrollView contentContainerStyle={{ padding: spacing.xxl }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: spacing.xxl,
              width: '100%',
              maxWidth: MAX_WIDE_CONTENT_WIDTH,
              alignSelf: 'center',
            }}
          >
            <View
              style={{ flex: 3 }}
              onLayout={(event) => setPhotoWidth(Math.floor(event.nativeEvent.layout.width))}
            >
              {photoWidth > 0 ? (
                <PhotoCarousel
                  photos={listing.media}
                  fallbackIcon={categoryIcon(listing.category)}
                  title={listing.title}
                  width={photoWidth}
                  controls
                />
              ) : null}
            </View>
            <View style={{ flex: 2, gap: spacing.lg }} testID="listing-details">
              <Summary listing={listing} isOwner={isOwner} price={price} />
              <View style={{ gap: spacing.sm }}>{actions}</View>
              <About listing={listing} isOwner={isOwner} onReport={() => setReporting(true)} />
            </View>
          </View>
        </ScrollView>
        {report}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {header}
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }}>
        <PhotoCarousel
          photos={listing.media}
          fallbackIcon={categoryIcon(listing.category)}
          title={listing.title}
        />
        <View
          style={{
            padding: spacing.xl,
            gap: spacing.lg,
            width: '100%',
            maxWidth: maxContentWidth,
            alignSelf: 'center',
          }}
        >
          <Summary listing={listing} isOwner={isOwner} price={price} />
          <About listing={listing} isOwner={isOwner} onReport={() => setReporting(true)} />
        </View>
      </ScrollView>
      {report}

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
            paddingHorizontal: spacing.xl,
            paddingVertical: spacing.md,
            width: '100%',
            maxWidth: maxContentWidth,
            alignSelf: 'center',
          }}
        >
          {actions}
        </View>
      </SafeAreaView>
    </View>
  );
}

/** What it is and what it costs: the top of the listing. */
function Summary({
  listing,
  isOwner,
  price,
}: {
  listing: ListingDetail;
  isOwner: boolean;
  price: string;
}) {
  const { spacing } = useTheme();
  return (
    <>
      <StatusNotice listing={listing} isOwner={isOwner} />

      <View style={{ gap: spacing.xs }}>
        <Text variant="title" testID="listing-title">
          {listing.title}
        </Text>
        <Text variant="heading" color="primary" testID="listing-price">
          {price}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {listing.category ? (
          <Badge label={listing.category.name} icon={categoryIcon(listing.category)} />
        ) : null}
        {listing.kind === 'item' && listing.condition ? (
          <Badge label={CONDITION_LABELS[listing.condition]} />
        ) : null}
        {listing.kind === 'service' && listing.duration_minutes ? (
          <Badge label={formatDuration(listing.duration_minutes)} icon="clock" />
        ) : null}
        {listing.negotiable && listing.price_cents > 0 ? (
          <Badge label="Open to offers" tone="primary" />
        ) : null}
      </View>

      {listing.location_note ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Icon name="location" size={18} color="textSecondary" />
          <Text color="textSecondary" style={{ flex: 1 }}>
            {listing.location_note}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/** The description, the seller, and for buyers the safety tip, an ad and Report. */
function About({
  listing,
  isOwner,
  onReport,
}: {
  listing: ListingDetail;
  isOwner: boolean;
  onReport: () => void;
}) {
  const { spacing } = useTheme();
  const posted = listing.published_at
    ? `Posted ${timeAgo(listing.published_at)}`
    : `Created ${timeAgo(listing.created_at)}`;
  const saves = listing.favorites_count === 1 ? '1 save' : `${listing.favorites_count} saves`;

  return (
    <>
      {listing.description ? <Text>{listing.description}</Text> : null}

      <Text variant="small" color="textMuted">
        {posted} · {saves}
      </Text>

      {isOwner ? <PromotionCard listing={listing} /> : null}

      <SellerCard listing={listing} />

      {!isOwner ? (
        <>
          <Notice
            icon="shield"
            body="Meet somewhere public on campus, like a library lobby or dining hall, and check what you're buying before you pay."
          />
          <ListingBanner />
          <Pressable
            accessibilityRole="button"
            onPress={onReport}
            testID="report-listing"
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.sm,
              alignSelf: 'flex-start',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Icon name="flag" size={16} color="textSecondary" />
            <Text variant="caption" color="textSecondary">
              Report this listing
            </Text>
          </Pressable>
        </>
      ) : null}
    </>
  );
}

function StatusNotice({ listing, isOwner }: { listing: ListingDetail; isOwner: boolean }) {
  switch (listing.status) {
    case 'draft':
      return (
        <Notice title="Draft" body="Only you can see this. Post it when it's ready." icon="edit" />
      );
    case 'archived':
      return (
        <Notice
          title="Archived"
          body="Classmates can't see this. Relist it to put it back in the feed."
          icon="archive"
        />
      );
    case 'reserved':
      return <Notice tone="warning" title="Reserved" body="Someone is buying this right now." />;
    case 'removed':
      // Only the seller (and Cirqlu staff) can open a listing that was taken down.
      return listing.removal_kind === 'account' ? (
        <Notice
          tone="warning"
          title="Hidden"
          icon="lock"
          body="Classmates can't see your listings while your account is suspended. They come back if Cirqlu lifts it."
        />
      ) : (
        <Notice
          tone="danger"
          title="Taken down by Cirqlu"
          icon="flag"
          body={`${listing.removed_reason ?? 'It broke the community guidelines.'} If you think this is a mistake, contact Cirqlu support from the Me tab.`}
        />
      );
    case 'sold':
      return (
        <Notice
          tone="success"
          title="Sold"
          body={
            isOwner && listing.sold_at
              ? `You marked this sold ${timeAgo(listing.sold_at)}.`
              : 'This listing has sold.'
          }
        />
      );
    default:
      return null;
  }
}

function SellerCard({ listing }: { listing: ListingDetail }) {
  const router = useRouter();
  const { spacing } = useTheme();
  const seller = listing.seller;
  if (!seller) return null;

  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${seller.display_name}'s profile`}
        onPress={() => router.push({ pathname: '/user/[id]', params: { id: seller.id } })}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          opacity: pressed ? 0.6 : 1,
        })}
        testID="seller-card"
      >
        <Avatar
          name={seller.display_name}
          uri={publicImageUrl('avatars', seller.avatar_path)}
          size={48}
        />
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <Text variant="bodyStrong">{seller.display_name}</Text>
          <Text variant="small" color="textSecondary">
            {[
              seller.username ? `@${seller.username}` : null,
              seller.grad_year ? `Class of ${seller.grad_year}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Badge label="Verified student" tone="success" icon="check" />
        </View>
        <Icon name="chevronRight" size={16} color="textMuted" />
      </Pressable>
      {listing.shop ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Visit ${listing.shop.name}`}
          onPress={() =>
            router.push({ pathname: '/shop/[slug]', params: { slug: listing.shop!.slug } })
          }
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Icon name="storefront" size={18} color="primary" />
          <Text variant="caption" color="primary" style={{ flex: 1 }}>
            From {listing.shop.name}
          </Text>
          <Icon name="chevronRight" size={16} color="textMuted" />
        </Pressable>
      ) : null}
    </Card>
  );
}

function BuyerActions({ listing }: { listing: ListingDetail }) {
  const router = useRouter();
  const { spacing } = useTheme();
  const saved = useIsSaved(listing.id);
  const toggle = useToggleSaved(listing.id);
  const start = useStartConversation();
  const createOrder = useCreateOrder();
  const [opening, setOpening] = useState<'chat' | 'offer' | 'buy' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isSaved = saved.data ?? false;
  const suspended = useSuspension() !== null;
  const firstName = listing.seller?.display_name.split(' ')[0] ?? 'seller';
  const service = listing.kind === 'service';
  // An order of mine for this listing that's still going (it may be what reserved it).
  const openOrders = useOrders(true);
  const myOrder = openOrders.data?.find(
    (order) => order.listing_id === listing.id && !order.is_seller,
  );
  // Services are booked by requesting a time; free items are arranged in the chat.
  const buyable = !service && listing.price_cents > 0 && listing.status === 'active' && !myOrder;
  const quote = useQuote(listing.id, buyable);

  const orderButton = myOrder ? (
    <Button
      title={myOrder.status === 'awaiting_payment' ? 'Continue to checkout' : 'View your order'}
      icon={<Icon name="bag" size={18} color="onPrimary" />}
      onPress={() =>
        myOrder.status === 'awaiting_payment'
          ? router.push({ pathname: '/checkout/[orderId]', params: { orderId: myOrder.id } })
          : router.push({ pathname: '/order/[id]', params: { id: myOrder.id } })
      }
      testID="my-order-button"
    />
  ) : null;

  if (listing.status !== 'active') {
    return (
      orderButton ?? (
        <Text variant="caption" color="textSecondary" align="center">
          {listing.status === 'sold' ? 'This one is gone.' : 'Not available right now.'}
        </Text>
      )
    );
  }
  if (suspended) return orderButton ?? <AccountNotice action="message, buy or make offers" />;

  // Opens the chat with the seller (made the first time), with the offer form if asked.
  const openChat = async (withOffer: boolean) => {
    setError(null);
    setOpening(withOffer ? 'offer' : 'chat');
    try {
      const id = await start.mutateAsync(listing.id);
      router.push({
        pathname: '/chat/[id]',
        params: withOffer ? { id, compose: 'offer' } : { id },
      });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setOpening(null);
    }
  };

  // Buy now holds the item while the buyer pays.
  const buyNow = async () => {
    setError(null);
    setOpening('buy');
    try {
      const orderId = await createOrder.mutateAsync(listing.id);
      router.push({ pathname: '/checkout/[orderId]', params: { orderId } });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setOpening(null);
    }
  };

  const offerButton = (
    <Button
      title={service ? 'Request a time' : 'Make an offer'}
      variant="secondary"
      size={buyable ? 'lg' : 'md'}
      // Beside Buy now there's only room for the words.
      icon={
        buyable ? undefined : (
          <Icon name={service ? 'calendar' : 'offer'} size={18} color="primary" />
        )
      }
      onPress={() => void openChat(true)}
      loading={opening === 'offer'}
      disabled={opening !== null}
      testID="offer-button"
    />
  );

  return (
    <>
      {orderButton}
      {error ? (
        <Text variant="caption" color="danger" align="center" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Button
          title={isSaved ? 'Saved' : 'Save'}
          variant="secondary"
          fullWidth={false}
          icon={
            <Icon
              name={isSaved ? 'heartFilled' : 'heart'}
              size={18}
              color={isSaved ? 'accent' : 'text'}
            />
          }
          onPress={() => toggle.mutate(!isSaved)}
          disabled={saved.isPending}
          testID="save-button"
        />
        <View style={{ flex: 1 }}>
          <Button
            title={`Message ${firstName}`}
            variant={buyable ? 'secondary' : 'primary'}
            onPress={() => void openChat(false)}
            loading={opening === 'chat'}
            disabled={opening !== null}
            testID="message-button"
          />
        </View>
      </View>
      {buyable ? (
        <>
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <View style={{ flex: 1 }}>{offerButton}</View>
            <View style={{ flex: 1 }}>
              <Button
                title="Buy now"
                onPress={() => void buyNow()}
                loading={opening === 'buy'}
                disabled={opening !== null}
                testID="buy-now"
              />
            </View>
          </View>
          {quote.data ? (
            <Text variant="small" color="textSecondary" align="center" testID="buy-now-total">
              {formatMoney(quote.data.total_cents)} total with Buyer Protection
            </Text>
          ) : null}
        </>
      ) : (
        offerButton
      )}
    </>
  );
}

function OwnerActions({ listing }: { listing: ListingDetail }) {
  const router = useRouter();
  const { spacing } = useTheme();
  const setStatus = useSetListingStatus(listing);
  const remove = useDeleteListing(listing.id);
  const [error, setError] = useState<string | null>(null);
  const busy = setStatus.isPending || remove.isPending;

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(friendlyError(e));
    }
  };

  const edit = () => router.push({ pathname: '/listing/[id]/edit', params: { id: listing.id } });

  const markSold = () =>
    run(async () => {
      const ok = await confirmAction({
        title: 'Mark as sold?',
        message: "It leaves the feed and search. You can't relist a sold listing.",
        confirmLabel: 'Mark as sold',
      });
      if (ok) await setStatus.mutateAsync('sold');
    });

  const deleteIt = () =>
    run(async () => {
      const ok = await confirmAction({
        title: 'Delete this listing?',
        message: 'This removes it and its photos for good.',
        confirmLabel: 'Delete',
        destructive: true,
      });
      if (!ok) return;
      await remove.mutateAsync();
      if (router.canGoBack()) router.back();
      else router.replace('/');
    });

  const secondary = (title: string, onPress: () => void, testID: string) => (
    <View style={{ flex: 1 }}>
      <Button
        title={title}
        variant="secondary"
        size="md"
        onPress={onPress}
        disabled={busy}
        testID={testID}
      />
    </View>
  );

  return (
    <>
      {error ? (
        <Text variant="caption" color="danger" align="center" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      {listing.status === 'draft' ? (
        <>
          <Button
            title="Post listing"
            onPress={() => void run(() => setStatus.mutateAsync('active'))}
            loading={setStatus.isPending}
            disabled={busy}
            testID="publish-listing"
          />
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            {secondary('Edit', edit, 'edit-listing')}
            {secondary('Delete', () => void deleteIt(), 'delete-listing')}
          </View>
        </>
      ) : listing.status === 'active' ? (
        <>
          <Button title="Edit listing" onPress={edit} disabled={busy} testID="edit-listing" />
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            {secondary('Mark as sold', () => void markSold(), 'mark-sold')}
            {secondary(
              'Archive',
              () => void run(() => setStatus.mutateAsync('archived')),
              'archive-listing',
            )}
          </View>
        </>
      ) : listing.status === 'archived' ? (
        <>
          <Button
            title="Relist"
            onPress={() => void run(() => setStatus.mutateAsync('active'))}
            loading={setStatus.isPending}
            disabled={busy}
            testID="relist-listing"
          />
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            {secondary('Edit', edit, 'edit-listing')}
            {secondary('Delete', () => void deleteIt(), 'delete-listing')}
          </View>
        </>
      ) : (
        <Text variant="caption" color="textSecondary" align="center">
          {listing.status === 'sold'
            ? 'Sold listings stay on your profile.'
            : listing.status === 'removed'
              ? "Listings Cirqlu took down can't be changed."
              : 'An order is in progress.'}
        </Text>
      )}
    </>
  );
}
