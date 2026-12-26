import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Screen, Text, TextField } from '@/components/ui';
import { signInWithPassword } from '@/features/auth/api';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

/**
 * Password sign-in for App Store and Google Play review accounts. The email screen sends
 * only those addresses here; students always sign in with an emailed code.
 */
export default function PasswordScreen() {
  const { spacing } = useTheme();
  const { email = '', campus = '' } = useLocalSearchParams<{ email: string; campus: string }>();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (!password || submitting) return;
    setError(undefined);
    setSubmitting(true);
    try {
      // On success the session changes and the root navigator moves on by itself.
      await signInWithPassword(email, password);
    } catch (e) {
      setError(friendlyError(e));
      setSubmitting(false);
    }
  }

  return (
    <Screen
      edges={['bottom']}
      footer={
        <Button
          title="Sign in"
          onPress={submit}
          loading={submitting}
          disabled={!password}
          testID="password-sign-in"
        />
      }
    >
      <View style={{ gap: spacing.sm }}>
        <Text variant="title">Enter your password</Text>
        <Text color="textSecondary">
          <Text variant="bodyStrong">{email}</Text> is a review account, so it signs in with a
          password instead of a code{campus ? `. It's on ${campus}.` : '.'}
        </Text>
      </View>
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={error}
        autoFocus
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
        testID="password-input"
      />
      <Button
        title="Use a different email"
        variant="ghost"
        size="md"
        fullWidth={false}
        onPress={() => router.back()}
      />
    </Screen>
  );
}
