import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { UsageDataSwitch } from '@/components/app/usage-data-switch';
import { AccountNotice } from '@/components/safety/account-notice';
import { Avatar, Badge, Button, Card, Icon, ListRow, Screen, Text } from '@/components/ui';
import { useAds } from '@/features/ads/ads-provider';
import { publicImageUrl } from '@/features/media/images';
import { useMyProfile } from '@/features/profile/queries';
import { useMyShop } from '@/features/shops/queries';
import { analyticsAvailable } from '@/lib/analytics';
import { contactSupport, SUPPORT_EMAIL } from '@/lib/support';
import { useAuth } from '@/providers/auth-provider';
import { useTheme } from '@/theme';

export default function MeScreen() {
  const router = useRouter();
  const { spacing } = useTheme();
  const { session, signOut } = useAuth();
  const { data: profile } = useMyProfile();
  const { data: shop } = useMyShop();
  const { openAdChoices } = useAds();
  if (!profile) return null;

  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'center' }}>
        <Avatar
          name={profile.display_name}
          uri={publicImageUrl('avatars', profile.avatar_path)}
          size={64}
        />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text variant="heading">{profile.display_name}</Text>
          {profile.username ? <Text color="textSecondary">@{profile.username}</Text> : null}
          <Badge label="Verified student" tone="success" icon="check" />
        </View>
      </View>
      <AccountNotice />
      <Button
        title="Edit profile"
        variant="secondary"
        size="md"
        onPress={() => router.push('/account/profile')}
        testID="edit-profile"
      />

      <Card>
        <ListRow
          icon="bag"
          label="Orders"
          onPress={() => router.push('/orders')}
          testID="orders-row"
        />
        <ListRow
          icon="wallet"
          label="Earnings and payouts"
          onPress={() => router.push('/earnings')}
          testID="earnings-row"
        />
      </Card>

      <Card>
        <ListRow
          icon="tag"
          label="Your listings"
          onPress={() => router.push('/account/listings')}
          testID="my-listings-row"
        />
        <ListRow
          icon="heart"
          label="Saved"
          onPress={() => router.push('/account/saved')}
          testID="saved-row"
        />
        <ListRow
          icon="storefront"
          label={shop ? 'Your shop' : 'Open a shop'}
          {...(shop ? { value: shop.name } : {})}
          onPress={() =>
            shop
              ? router.push({ pathname: '/shop/[slug]', params: { slug: shop.slug } })
              : router.push('/account/shop')
          }
          testID="shop-row"
        />
        <ListRow
          icon="person"
          label="Your public profile"
          onPress={() => router.push({ pathname: '/user/[id]', params: { id: profile.id } })}
        />
      </Card>

      <Card>
        <ListRow
          icon="bell"
          label="Notifications"
          onPress={() => router.push('/notifications')}
          testID="notifications-row"
        />
        <ListRow
          icon="block"
          label="Blocked people"
          onPress={() => router.push('/account/blocked')}
          testID="blocked-row"
        />
        {openAdChoices ? (
          <ListRow
            icon="shield"
            label="Ad privacy"
            onPress={() => void openAdChoices()}
            testID="ad-privacy-row"
          />
        ) : null}
      </Card>

      {analyticsAvailable ? (
        <Card>
          <UsageDataSwitch />
        </Card>
      ) : null}

      <Card>
        <Row label="Campus" value={profile.campus?.name ?? 'Staff'} />
        {profile.grad_year ? <Row label="Class of" value={String(profile.grad_year)} /> : null}
        <Row label="Email" value={session?.user.email ?? ''} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
          <Icon name="lock" size={14} color="textMuted" />
          <Text variant="small" color="textMuted">
            Only you can see your email.
          </Text>
        </View>
      </Card>

      <Card>
        <ListRow
          icon="help"
          label="Help and support"
          value={SUPPORT_EMAIL}
          onPress={() => void contactSupport()}
          testID="support-row"
        />
        <ListRow
          icon="document"
          label="Policies and legal"
          onPress={() => router.push('/account/legal')}
          testID="legal-row"
        />
        <ListRow
          icon="trash"
          label="Delete account"
          destructive
          onPress={() => router.push('/account/delete')}
          testID="delete-account-row"
        />
      </Card>

      <Button
        title="Sign out"
        variant="secondary"
        icon={<Icon name="logout" size={18} />}
        onPress={() => void signOut()}
      />
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text color="textSecondary">{label}</Text>
      <Text variant="bodyStrong" style={{ flexShrink: 1 }} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}
