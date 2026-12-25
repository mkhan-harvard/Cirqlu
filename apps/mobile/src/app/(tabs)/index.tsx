import { View } from 'react-native';

import { Badge, EmptyState, Logo, Screen, Text } from '@/components/ui';
import { useMyProfile } from '@/features/profile/queries';
import { useTheme } from '@/theme';

export default function HomeScreen() {
  const { spacing } = useTheme();
  const { data: profile } = useMyProfile();
  const firstName = profile?.display_name.split(' ')[0] ?? '';

  return (
    <Screen edges={['top']}>
      <View style={{ gap: spacing.sm }}>
        <Logo size={24} />
        <Text variant="title">Hi {firstName}</Text>
        {profile?.campus ? (
          <Badge label={profile.campus.name} tone="primary" icon="school" />
        ) : null}
      </View>
      <EmptyState
        icon="tag"
        title="Nothing listed yet"
        body="When classmates post items and services, they'll show up here."
      />
    </Screen>
  );
}
