import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';

import { ListingGrid } from '@/components/listings/listing-grid';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  Notice,
  Text,
} from '@/components/ui';
import { useLiveListings } from '@/features/listings/queries';
import { publicImageUrl } from '@/features/media/images';
import { useShop } from '@/features/shops/queries';
import { friendlyError } from '@/lib/errors';
import { usePullToRefresh } from '@/lib/use-pull-to-refresh';
import { useAuth } from '@/providers/auth-provider';
import { useTheme } from '@/theme';

export default function ShopScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { colors, radii, spacing } = useTheme();
  const { session } = useAuth();
  const shop = useShop(slug);
  const listings = useLiveListings(shop.data ? { shopId: shop.data.id } : null);
  const { refreshing, onRefresh } = usePullToRefresh(listings.refetch);

  if (shop.isPending) return <LoadingState />;
  if (shop.isError) {
    return <ErrorState message={friendlyError(shop.error)} onRetry={() => void shop.refetch()} />;
  }
  if (!shop.data) {
    return (
      <EmptyState
        icon="storefront"
        title="Shop not found"
        body="It may be closed, or it's on another campus."
      />
    );
  }
  const data = shop.data;
  const isMine = data.owner_id === session?.user.id;
  const banner = publicImageUrl('shop-media', data.banner_path);

  const header = (
    <View style={{ gap: spacing.lg, paddingBottom: spacing.xl }}>
      <View style={{ marginHorizontal: -spacing.xl }}>
        {banner ? (
          <Image
            source={{ uri: banner }}
            style={{ width: '100%', aspectRatio: 3, backgroundColor: colors.surface }}
            contentFit="cover"
            accessibilityLabel={`${data.name} banner`}
          />
        ) : (
          <View style={{ width: '100%', height: 72, backgroundColor: colors.primarySoft }} />
        )}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
        <View
          style={{
            marginTop: -spacing.xxxl,
            borderRadius: radii.pill,
            borderWidth: 3,
            borderColor: colors.background,
          }}
        >
          <Avatar name={data.name} uri={publicImageUrl('shop-media', data.logo_path)} size={80} />
        </View>
        <Text variant="title" style={{ flex: 1 }} testID="shop-name">
          {data.name}
        </Text>
      </View>
      {!data.is_active ? (
        <Notice
          tone="warning"
          title="Paused"
          body="Classmates can't see your shop until you reopen it."
        />
      ) : null}
      {data.about ? <Text>{data.about}</Text> : null}
      {data.owner ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Run by ${data.owner.display_name}`}
          onPress={() => router.push({ pathname: '/user/[id]', params: { id: data.owner_id } })}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.sm,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Avatar
            name={data.owner.display_name}
            uri={publicImageUrl('avatars', data.owner.avatar_path)}
            size={28}
          />
          <Text variant="caption" color="textSecondary" style={{ flex: 1 }}>
            Run by {data.owner.display_name}
          </Text>
          <Icon name="chevronRight" size={16} color="textMuted" />
        </Pressable>
      ) : null}
      {isMine ? (
        <Button
          title="Edit shop"
          variant="secondary"
          size="md"
          onPress={() => router.push('/account/shop')}
        />
      ) : null}
    </View>
  );

  return (
    <>
      <Stack.Screen options={{ title: data.name }} />
      <ListingGrid
        listings={listings.data ?? []}
        header={header}
        empty={
          listings.isPending ? (
            <LoadingState />
          ) : (
            <EmptyState
              icon="tag"
              title="No listings yet"
              body={isMine ? `Turn on “List in ${data.name}” when you post.` : 'Check back soon.'}
            />
          )
        }
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
    </>
  );
}
