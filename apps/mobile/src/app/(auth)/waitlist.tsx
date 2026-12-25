import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Icon, Screen, Text, TextField } from '@/components/ui';
import { joinWaitlist } from '@/features/auth/api';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

export default function WaitlistScreen() {
  const { spacing } = useTheme();
  const { email = '', domain = '' } = useLocalSearchParams<{ email: string; domain: string }>();
  const [school, setSchool] = useState('');
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [joined, setJoined] = useState(false);

  async function submit() {
    setSubmitting(true);
    setError(undefined);
    try {
      await joinWaitlist(email, school.trim() || null);
      setJoined(true);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSubmitting(false);
    }
  }

  if (joined) {
    return (
      <Screen
        edges={['bottom']}
        footer={
          <Button
            title="Back to start"
            variant="secondary"
            onPress={() => router.dismissTo('/welcome')}
          />
        }
      >
        <Card>
          <Icon name="check" size={32} color="success" />
          <Text variant="heading">You're on the list</Text>
          <Text color="textSecondary">
            We'll email {email} when Cirqlu opens at your school. The more classmates who sign up,
            the sooner that happens.
          </Text>
        </Card>
      </Screen>
    );
  }

  return (
    <Screen
      edges={['bottom']}
      footer={<Button title="Join the waitlist" onPress={submit} loading={submitting} />}
    >
      <View style={{ gap: spacing.sm }}>
        <Text variant="title">Cirqlu isn't at your school yet</Text>
        <Text color="textSecondary">
          {domain ? `We don't support ${domain} addresses yet. ` : ''}
          Join the waitlist and we'll let you know when we launch there. If you have another school
          email, go back and use that one.
        </Text>
      </View>
      <TextField
        label="School name (optional)"
        placeholder="e.g. Boston University"
        value={school}
        onChangeText={setSchool}
        error={error}
        maxLength={120}
        autoCapitalize="words"
      />
    </Screen>
  );
}
