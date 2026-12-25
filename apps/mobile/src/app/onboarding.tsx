import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { View } from 'react-native';

import {
  onboardingSchema,
  suggestUsername,
  type OnboardingInput,
  type OnboardingValues,
} from '@cirqlu/shared';

import { Badge, Button, Screen, Text, TextField } from '@/components/ui';
import { useCompleteOnboarding, useMyProfile } from '@/features/profile/queries';
import { friendlyError } from '@/lib/errors';
import { useAuth } from '@/providers/auth-provider';
import { useTheme } from '@/theme';

export default function OnboardingScreen() {
  const { spacing } = useTheme();
  const { session, signOut } = useAuth();
  const { data: profile } = useMyProfile();
  const completeOnboarding = useCompleteOnboarding();

  const { control, handleSubmit, formState, setError } = useForm<
    OnboardingInput,
    unknown,
    OnboardingValues
  >({
    resolver: zodResolver(onboardingSchema),
    defaultValues: {
      displayName: '',
      username: suggestUsername(session?.user.email ?? ''),
      gradYear: undefined,
    },
  });

  const submit = handleSubmit(async (values) => {
    try {
      await completeOnboarding.mutateAsync(values);
    } catch (e) {
      const message = friendlyError(e);
      setError(/username/i.test(message) ? 'username' : 'root', { message });
    }
  });

  return (
    <Screen
      footer={
        <View style={{ gap: spacing.sm }}>
          {formState.errors.root?.message ? (
            <Text variant="caption" color="danger" align="center">
              {formState.errors.root.message}
            </Text>
          ) : null}
          <Button
            title="Start exploring"
            onPress={() => void submit()}
            loading={formState.isSubmitting}
          />
          <Button title="Sign out" variant="ghost" size="md" onPress={() => void signOut()} />
        </View>
      }
    >
      <View style={{ gap: spacing.sm, paddingTop: spacing.lg }}>
        {profile?.campus ? (
          <Badge label={profile.campus.name} tone="primary" icon="school" />
        ) : null}
        <Text variant="title">Set up your profile</Text>
        <Text color="textSecondary">
          This is how classmates will see you when you buy, sell or chat.
        </Text>
      </View>

      <Controller
        control={control}
        name="displayName"
        render={({ field, fieldState }) => (
          <TextField
            label="Your name"
            placeholder="First and last name"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            autoCapitalize="words"
            autoComplete="name"
            textContentType="name"
            maxLength={50}
            testID="name-input"
          />
        )}
      />
      <Controller
        control={control}
        name="username"
        render={({ field, fieldState }) => (
          <TextField
            label="Username"
            value={field.value}
            onChangeText={(text) => field.onChange(text.toLowerCase())}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            hint="3-20 letters, numbers, dots or underscores."
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={20}
            testID="username-input"
          />
        )}
      />
      <Controller
        control={control}
        name="gradYear"
        render={({ field, fieldState }) => (
          <TextField
            label="Graduation year (optional)"
            placeholder="2028"
            value={field.value ? String(field.value) : ''}
            onChangeText={(text) => {
              const digits = text.replace(/\D/g, '').slice(0, 4);
              field.onChange(digits ? Number(digits) : undefined);
            }}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            keyboardType="number-pad"
            maxLength={4}
            testID="grad-year-input"
          />
        )}
      />
    </Screen>
  );
}
