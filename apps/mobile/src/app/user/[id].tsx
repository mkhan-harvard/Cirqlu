import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { ListingGrid } from '@/components/listings/listing-grid';
import {
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  ListRow,
  LoadingState,
  Text,
} from '@/components/ui';
import { useLiveListings } from '@/features/listings/queries';
import { publicImageUrl } from '@/features/media/images';
import { useProfile } from '@/features/profile/queries';
import { useShopByOwner } from '@/features/shops/queries';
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
  const listings = useLiveListings(id ? { sellerId: id } : null);
  const { refreshing, onRefresh } = usePullToRefresh(listings.refetch);

  if (profile.isPending) return <LoadingState />;
  if (profile.isError) {
    return (
      <ErrorState message={friendlyError(profile.error)} onRetry={() => void profile.refetch()} />
    );
  }
  const person = profile.data;
  const isMe = person.id === session?.user.id;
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
          <Badge label="Verified student" tone="success" icon="check" />
        </View>
      </View>
      {person.bio ? <Text>{person.bio}</Text> : null}
      <Text variant="small" color="textMuted">
        On Cirqlu since {memberSince.format(new Date(person.created_at))}
      </Text>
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
      <Stack.Screen options={{ title: person.display_name }} />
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
