import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Icon, Logo, Notice, Screen, Text, type IconName } from '@/components/ui';
import { useSignedOutNotice } from '@/features/account/signed-out-notice';
import { useTheme } from '@/theme';

const promises: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'school',
    title: 'Only students from your school',
    body: 'Everyone signs up with a campus email address.',
  },
  {
    icon: 'shield',
    title: 'Your money is held until you have it',
    body: 'Pay in the app. The seller gets paid after you meet up and check the item.',
  },
  {
    icon: 'scissors',
    title: 'Stuff and services',
    body: 'Furniture, textbooks and tickets, plus haircuts, tutoring and more.',
  },
];

export default function WelcomeScreen() {
  const { colors, spacing, radii } = useTheme();
  // Why the app just signed someone out, such as a deleted account.
  const [notice, dismissNotice] = useSignedOutNotice();
  return (
    <Screen
      footer={<Button title="Continue with school email" onPress={() => router.push('/email')} />}
    >
      {notice ? (
        <View testID="signed-out-notice">
          <Notice body={notice} onDismiss={dismissNotice} />
        </View>
      ) : null}
      <View style={{ gap: spacing.xl, paddingTop: notice ? 0 : spacing.xxl }}>
        <Logo size={34} />
        <Text variant="display">The marketplace for your campus.</Text>
        <Text color="textSecondary">
          Buy, sell and book services with verified classmates, then meet up on campus.
        </Text>
      </View>
      <View style={{ gap: spacing.lg, marginTop: spacing.lg }}>
        {promises.map((item) => (
          <View
            key={item.title}
            style={{ flexDirection: 'row', gap: spacing.lg, alignItems: 'flex-start' }}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: radii.md,
                backgroundColor: colors.primarySoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name={item.icon} color="primary" />
            </View>
            <View style={{ flex: 1, gap: spacing.xxs }}>
              <Text variant="bodyStrong">{item.title}</Text>
              <Text variant="caption" color="textSecondary">
                {item.body}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </Screen>
  );
}
