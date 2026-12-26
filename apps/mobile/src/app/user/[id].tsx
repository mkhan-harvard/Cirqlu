import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ListingGrid } from '@/components/listings/listing-grid';
import { ReviewItem } from '@/components/orders/review-item';
import { RatingLine } from '@/components/orders/star-rating';
import { ReportSheet } from '@/components/safety/report-sheet';
import {
  ActionMenu,
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  ListRow,
  LoadingState,
  Notice,
  Text,
} from '@/components/ui';
import { useLiveListings } from '@/features/listings/queries';
import { publicImageUrl } from '@/features/media/images';
import { useReviews } from '@/features/orders/queries';
import { useProfile } from '@/features/profile/queries';
import { useHaveBlocked, useSetBlocked, type ReportTarget } from '@/features/safety/queries';
import { useShopByOwner } from '@/features/shops/queries';
import { confirmAction } from '@/lib/confirm';
import { friendlyError } from '@/lib/errors';
import { usePullToRefresh } from '@/lib/use-pull-to-refresh';
import { useAuth } from '@/providers/auth-provider';
import { useTheme } from '@/theme';

const memberSince = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });

export default function UserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { spacing } = useTheme();
  const { session } = useAuth();
  const profile = useProfile(id);
  const shop = useShopByOwner(id);
  const reviews = useReviews(id);
  const listings = useLiveListings(id ? { sellerId: id } : null);
  const { refreshing, onRefresh } = usePullToRefresh(listings.refetch);
  const haveBlocked = useHaveBlocked(id);
  const setBlocked = useSetBlocked();
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (profile.isPending) return <LoadingState />;
  if (profile.isError) {
    return (
      <ErrorState message={friendlyError(profile.error)} onRetry={() => void profile.refetch()} />
    );
  }
  const person = profile.data;
  const isMe = person.id === session?.user.id;
  const firstName = person.display_name.split(' ')[0] ?? person.display_name;

  const toggleBlock = async () => {
    setError(null);
    const blocking = !haveBlocked;
    const ok = await confirmAction(
      blocking
        ? {
            title: `Block ${firstName}?`,
            message: `You won't see each other's listings or be able to message or make offers. ${firstName} won't be told.`,
            confirmLabel: 'Block',
            destructive: true,
          }
        : {
            title: `Unblock ${firstName}?`,
            message: 'You will see each other’s listings and can message again.',
            confirmLabel: 'Unblock',
          },
    );
    if (!ok) return;
    try {
      await setBlocked.mutateAsync({ userId: person.id, blocked: blocking });
    } catch (e) {
      setError(friendlyError(e));
    }
  };
  const facts = [
    person.username ? `@${person.username}` : null,
    person.grad_year ? `Class of ${person.grad_year}` : null,
  ].filter(Boolean);

  const header = (
    <View style={{ gap: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xl }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <Avatar
          name={person.display_name}
          uri={publicImageUrl('avatars', person.avatar_path)}
          size={72}
        />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text variant="heading">{person.display_name}</Text>
          {facts.length > 0 ? <Text color="textSecondary">{facts.join(' · ')}</Text> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <RatingLine average={Number(person.rating_avg)} count={person.rating_count} />
            {person.sales_count > 0 ? (
              <Text variant="caption" color="textSecondary">
                {person.sales_count === 1 ? '1 sale' : `${person.sales_count} sales`}
              </Text>
            ) : null}
          </View>
          <Badge label="Verified student" tone="success" icon="check" />
        </View>
      </View>
      {haveBlocked ? (
        <Notice
          icon="block"
          body={`You blocked ${firstName}. Their listings are hidden from you.`}
        />
      ) : null}
      {error ? (
        <Text variant="caption" color="danger">
          {error}
        </Text>
      ) : null}
      {person.bio ? <Text>{person.bio}</Text> : null}
      <Text variant="small" color="textMuted">
        On Cirqlu since {memberSince.format(new Date(person.created_at))}
      </Text>
      {reviews.data && reviews.data.length > 0 ? (
        <View style={{ gap: spacing.md }} testID="profile-reviews">
          <Text variant="heading">Reviews</Text>
          {reviews.data.map((review) => (
            <ReviewItem key={review.id} review={review} />
          ))}
        </View>
      ) : null}
      {isMe ? (
        <Button
          title="Edit profile"
          variant="secondary"
          size="md"
          onPress={() => router.push('/account/profile')}
        />
      ) : null}
      {shop.data ? (
        <ListRow
          icon="storefront"
          label={shop.data.name}
          value="Shop"
          onPress={() =>
            router.push({ pathname: '/shop/[slug]', params: { slug: shop.data!.slug } })
          }
        />
      ) : null}
      <Text variant="heading">Listings</Text>
    </View>
  );

  return (
    <>
      <Stack.Screen
        options={{
          title: person.display_name,
          headerRight: isMe
            ? undefined
            : () => (
                <IconButton
                  icon="more"
                  label="More options"
                  onPress={() => setMenuOpen(true)}
                  testID="profile-menu"
                />
              ),
        }}
      />
      <ActionMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        actions={[
          {
            label: `Report ${firstName}`,
            icon: 'flag',
            onPress: () =>
              setReportTarget({ kind: 'user', userId: person.id, name: person.display_name }),
            testID: 'menu-report',
          },
          {
            label: haveBlocked ? `Unblock ${firstName}` : `Block ${firstName}`,
            icon: 'block',
            destructive: !haveBlocked,
            onPress: () => void toggleBlock(),
            testID: 'menu-block',
          },
        ]}
      />
      <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
      <ListingGrid
        listings={listings.data ?? []}
        header={header}
        empty={
          listings.isPending ? (
            <LoadingState />
          ) : listings.isError ? (
            <ErrorState
              message={friendlyError(listings.error)}
              onRetry={() => void listings.refetch()}
            />
          ) : (
            <EmptyState
              icon="tag"
              title="Nothing for sale right now"
              body={isMe ? 'Your live listings show up here.' : 'Check back later.'}
            />
          )
        }
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
    </>
  );
}
