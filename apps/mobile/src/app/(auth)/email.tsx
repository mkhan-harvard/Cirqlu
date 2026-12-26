import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { emailSchema } from '@cirqlu/shared';

import { PolicyLink } from '@/components/app/policy-link';
import { Button, Screen, Text, TextField } from '@/components/ui';
import { checkEmailDomain, sendSignInCode } from '@/features/auth/api';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

export default function EmailScreen() {
  const { spacing } = useTheme();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    setSubmitting(true);
    try {
      const check = await checkEmailDomain(parsed.data);
      if (!check.supported) {
        router.push({
          pathname: '/waitlist',
          params: { email: parsed.data, domain: check.valid ? check.domain : '' },
        });
        return;
      }
      if (check.password) {
        router.push({
          pathname: '/password',
          params: { email: parsed.data, campus: check.campus?.name ?? '' },
        });
        return;
      }
      await sendSignInCode(parsed.data);
      router.push({
        pathname: '/verify',
        params: { email: parsed.data, campus: check.campus?.name ?? '' },
      });
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen
      edges={['bottom']}
      footer={
        <View style={{ gap: spacing.sm }}>
          <Button title="Send code" onPress={submit} loading={submitting} />
          <Text variant="small" color="textSecondary" align="center" testID="terms-notice">
            By continuing, you agree to Cirqlu's{' '}
            <PolicyLink slug="terms">Terms of Service</PolicyLink> and{' '}
            <PolicyLink slug="privacy">Privacy Policy</PolicyLink>.
          </Text>
        </View>
      }
    >
      <View style={{ gap: spacing.sm }}>
        <Text variant="title">What's your school email?</Text>
        <Text color="textSecondary">
          We'll email you a 6-digit code. Your email stays private; classmates only see your name.
        </Text>
      </View>
      <TextField
        label="School email"
        placeholder="you@college.edu"
        value={email}
        onChangeText={setEmail}
        error={error}
        autoFocus
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={submit}
        testID="email-input"
      />
    </Screen>
  );
}
