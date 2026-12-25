import { View } from 'react-native';

import { Avatar, Badge, Button, Card, Icon, Screen, Text } from '@/components/ui';
import { useMyProfile } from '@/features/profile/queries';
import { useAuth } from '@/providers/auth-provider';
import { useTheme } from '@/theme';

export default function MeScreen() {
  const { spacing } = useTheme();
  const { session, signOut } = useAuth();
  const { data: profile } = useMyProfile();
  if (!profile) return null;

  return (
    <Screen edges={['top']}>
      <View style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'center' }}>
        <Avatar name={profile.display_name} size={64} />
        <View style={{ flex: 1, gap: spacing.xs }}>
          <Text variant="heading">{profile.display_name}</Text>
          {profile.username ? <Text color="textSecondary">@{profile.username}</Text> : null}
          <Badge label="Verified student" tone="success" icon="check" />
        </View>
      </View>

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
