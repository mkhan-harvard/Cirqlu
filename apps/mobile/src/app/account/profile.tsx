import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, View } from 'react-native';

import { profileEditSchema, type ProfileEditInput, type ProfileEditValues } from '@cirqlu/shared';

import { Avatar, Button, LoadingState, Screen, Text, TextField } from '@/components/ui';
import { publicImageUrl, type LocalImage } from '@/features/media/images';
import { pickSquarePhoto } from '@/features/media/pick';
import { useMyProfile, useUpdateProfile, type MyProfile } from '@/features/profile/queries';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

export default function EditProfileScreen() {
  const { data: profile } = useMyProfile();
  if (!profile) return <LoadingState />;
  return <EditProfileForm profile={profile} />;
}

function EditProfileForm({ profile }: { profile: MyProfile }) {
  const router = useRouter();
  const { spacing } = useTheme();
  const update = useUpdateProfile();
  const [avatar, setAvatar] = useState<LocalImage | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const { control, handleSubmit, formState, setError } = useForm<
    ProfileEditInput,
    unknown,
    ProfileEditValues
  >({
    resolver: zodResolver(profileEditSchema),
    defaultValues: {
      displayName: profile.display_name,
      username: profile.username ?? '',
      bio: profile.bio ?? '',
      gradYear: profile.grad_year ?? undefined,
    },
  });

  const choosePhoto = async () => {
    setPhotoError(null);
    try {
      const photo = await pickSquarePhoto();
      if (photo) setAvatar(photo);
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Could not open your photos.');
    }
  };

  const submit = handleSubmit(async (values) => {
    try {
      await update.mutateAsync({ values, avatar });
      router.back();
    } catch (e) {
      const message = friendlyError(e);
      setError(/taken|username/i.test(message) ? 'username' : 'root', {
        message: /taken/i.test(message) ? 'That username is taken.' : message,
      });
    }
  });

  return (
    <Screen
      edges={['bottom']}
      footer={
        <View style={{ gap: spacing.sm }}>
          {formState.errors.root?.message ? (
            <Text variant="caption" color="danger" align="center">
              {formState.errors.root.message}
            </Text>
          ) : null}
          <Button
            title="Save"
            onPress={() => void submit()}
            loading={formState.isSubmitting}
            testID="save-profile"
          />
        </View>
      }
    >
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change photo"
          onPress={() => void choosePhoto()}
          testID="change-avatar"
        >
          <Avatar
            name={profile.display_name}
            uri={avatar?.uri ?? publicImageUrl('avatars', profile.avatar_path)}
            size={96}
          />
        </Pressable>
        <Button
          title={profile.avatar_path || avatar ? 'Change photo' : 'Add a photo'}
          variant="ghost"
          size="md"
          fullWidth={false}
          onPress={() => void choosePhoto()}
        />
        {photoError ? (
          <Text variant="small" color="danger">
            {photoError}
          </Text>
        ) : null}
      </View>

      <Controller
        control={control}
        name="displayName"
        render={({ field, fieldState }) => (
          <TextField
            label="Your name"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            autoCapitalize="words"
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
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={20}
            testID="username-input"
          />
        )}
      />
      <Controller
        control={control}
        name="bio"
        render={({ field, fieldState }) => (
          <TextField
            label="Bio (optional)"
            placeholder="Your house, what you study, what you sell"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            multiline
            maxLength={280}
            style={{ minHeight: 96, paddingTop: spacing.md, textAlignVertical: 'top' }}
            testID="bio-input"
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
            testID="grad-year-input"
          />
        )}
      />
    </Screen>
  );
}
