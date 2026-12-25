import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { OnboardingValues } from '@cirqlu/shared';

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
