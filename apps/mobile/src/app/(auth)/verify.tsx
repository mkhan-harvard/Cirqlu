import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { OTP_LENGTH } from '@cirqlu/shared';

import { Button, Screen, Text, TextField } from '@/components/ui';
import { sendSignInCode, verifySignInCode } from '@/features/auth/api';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

// Supabase Auth sends one code a minute per address (max_frequency in supabase/config.jsonc).
const RESEND_SECONDS = 60;

export default function VerifyScreen() {
  const { spacing } = useTheme();
  const { email = '', campus = '' } = useLocalSearchParams<{ email: string; campus: string }>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [verifying, setVerifying] = useState(false);
  const [resendIn, setResendIn] = useState(RESEND_SECONDS);
  const [notice, setNotice] = useState<string>();

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  async function verify(value: string) {
    if (value.length !== OTP_LENGTH || verifying) return;
    setError(undefined);
    setVerifying(true);
    try {
      // On success the session changes and the root navigator moves on by itself.
      await verifySignInCode(email, value);
    } catch (e) {
      setError(friendlyError(e));
      setVerifying(false);
    }
  }

  async function resend() {
    setNotice(undefined);
    setError(undefined);
    try {
      await sendSignInCode(email);
      setResendIn(RESEND_SECONDS);
      setNotice('We sent a new code.');
    } catch (e) {
      setError(friendlyError(e));
    }
  }

  return (
    <Screen
      edges={['bottom']}
      footer={
        <View style={{ gap: spacing.sm }}>
          <Button
            title="Sign in"
            onPress={() => verify(code)}
            loading={verifying}
            disabled={code.length !== OTP_LENGTH}
          />
          <Button
            title={resendIn > 0 ? `Send a new code in ${resendIn}s` : 'Send a new code'}
            variant="ghost"
            onPress={resend}
            disabled={resendIn > 0}
          />
        </View>
      }
    >
      <View style={{ gap: spacing.sm }}>
        <Text variant="title">Check your email</Text>
        <Text color="textSecondary">
          Enter the {OTP_LENGTH}-digit code we sent to <Text variant="bodyStrong">{email}</Text>
          {campus ? `. You'll join ${campus}.` : '.'}
        </Text>
      </View>
      <TextField
        label="Code"
        value={code}
        onChangeText={(text) => {
          const digits = text.replace(/\D/g, '').slice(0, OTP_LENGTH);
          setCode(digits);
          if (digits.length === OTP_LENGTH) void verify(digits);
        }}
        error={error}
        hint={notice}
        autoFocus
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        maxLength={OTP_LENGTH}
        placeholder="123456"
        style={{ fontSize: 24, letterSpacing: 8 }}
        testID="code-input"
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
