import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { OnboardingValues, ProfileEditValues } from '@cirqlu/shared';

import { removeImages, uploadImage, type LocalImage } from '@/features/media/images';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

export const profileKeys = {
  me: (userId: string | undefined) => ['profile', 'me', userId] as const,
};

/** The signed-in student's profile, with their campus. */
export function useMyProfile() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: profileKeys.me(userId),
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*, campus:campuses(id, name, slug)')
        .eq('id', userId!)
        .single();
      if (error) throw error;
      return data;
    },
  });
}

export type MyProfile = NonNullable<ReturnType<typeof useMyProfile>['data']>;

export function useCompleteOnboarding() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (values: OnboardingValues) => {
      const { error } = await supabase.rpc('complete_onboarding', {
        p_display_name: values.displayName,
        p_username: values.username,
        ...(values.gradYear ? { p_grad_year: values.gradYear } : {}),
      });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: profileKeys.me(session?.user.id) }),
  });
}

export const publicProfileKeys = {
  one: (userId: string) => ['profile', 'public', userId] as const,
};

/** A classmate's profile, as anyone on their campus sees it. */
export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: publicProfileKeys.one(userId ?? ''),
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select(
          'id, display_name, username, avatar_path, bio, grad_year, rating_avg, rating_count, sales_count, created_at',
        )
        .eq('id', userId!)
        .single();
      if (error) throw error;
      return data;
    },
  });
}

export type UpdateProfileInput = {
  values: ProfileEditValues;
  /** A newly picked photo, uploaded before the profile is saved. */
  avatar?: LocalImage | null;
};

export function useUpdateProfile() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ values, avatar }: UpdateProfileInput) => {
      const previous = queryClient.getQueryData<MyProfile>(profileKeys.me(userId));
      const avatarPath = avatar ? (await uploadImage('avatars', userId!, avatar, 512)).path : null;
      const { error } = await supabase
        .from('profiles')
        .update({
          display_name: values.displayName,
          username: values.username,
          bio: values.bio === '' ? null : values.bio,
          grad_year: values.gradYear ?? null,
          ...(avatarPath ? { avatar_path: avatarPath } : {}),
        })
        .eq('id', userId!)
        .select('id')
        .single();
      if (error) throw error;
      if (avatarPath && previous?.avatar_path) {
        await removeImages('avatars', [previous.avatar_path]);
      }
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: profileKeys.me(userId) }),
        queryClient.invalidateQueries({ queryKey: publicProfileKeys.one(userId ?? '') }),
        // Listing pages show the seller's name and photo.
        queryClient.invalidateQueries({ queryKey: ['listings'] }),
      ]),
  });
}
