import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ShopFormValues } from '@cirqlu/shared';

import { removeImages, uploadImage, type LocalImage } from '@/features/media/images';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/providers/auth-provider';

const SHOP_COLUMNS =
  'id, owner_id, name, slug, about, logo_path, banner_path, is_active, owner:profiles(id, display_name, username, avatar_path)';

export const shopKeys = {
  all: ['shops'] as const,
  mine: (userId: string | undefined) => ['shops', 'mine', userId] as const,
  owner: (ownerId: string) => ['shops', 'owner', ownerId] as const,
  slug: (slug: string) => ['shops', 'slug', slug] as const,
};

async function fetchShopByOwner(ownerId: string) {
  const { data, error } = await supabase
    .from('shops')
    .select(SHOP_COLUMNS)
    .eq('owner_id', ownerId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export type Shop = NonNullable<Awaited<ReturnType<typeof fetchShopByOwner>>>;

/** The signed-in student's shop, or null if they haven't opened one. */
export function useMyShop() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: shopKeys.mine(userId),
    enabled: !!userId,
    queryFn: () => fetchShopByOwner(userId!),
  });
}

/** Another student's shop, if it's open. */
export function useShopByOwner(ownerId: string | undefined) {
  return useQuery({
    queryKey: shopKeys.owner(ownerId ?? ''),
    enabled: !!ownerId,
    queryFn: () => fetchShopByOwner(ownerId!),
  });
}

export function useShop(slug: string | undefined) {
  return useQuery({
    queryKey: shopKeys.slug(slug ?? ''),
    enabled: !!slug,
    queryFn: async () => {
      // Slugs are unique per campus, and students only see shops on their own campus.
      const { data, error } = await supabase
        .from('shops')
        .select(SHOP_COLUMNS)
        .eq('slug', slug!)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

export type SaveShopInput = {
  values: ShopFormValues;
  isActive: boolean;
  /** A newly picked logo or banner, uploaded before the shop is saved. */
  logo?: LocalImage | null;
  banner?: LocalImage | null;
};

/** Opens the student's shop, or saves changes to it. */
export function useSaveShop() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ values, isActive, logo, banner }: SaveShopInput) => {
      const existing = queryClient.getQueryData<Shop | null>(shopKeys.mine(userId));
      const logoPath = logo ? (await uploadImage('shop-media', userId!, logo, 512)).path : null;
      const bannerPath = banner
        ? (await uploadImage('shop-media', userId!, banner, 1600)).path
        : null;
      const changes = {
        name: values.name,
        slug: values.slug,
        about: values.about === '' ? null : values.about,
        ...(logoPath ? { logo_path: logoPath } : {}),
        ...(bannerPath ? { banner_path: bannerPath } : {}),
      };

      if (existing) {
        const { data, error } = await supabase
          .from('shops')
          .update({ ...changes, is_active: isActive })
          .eq('id', existing.id)
          .select('slug')
          .single();
        if (error) throw error;
        await removeImages(
          'shop-media',
          [logoPath ? existing.logo_path : null, bannerPath ? existing.banner_path : null].filter(
            (path): path is string => !!path,
          ),
        );
        return data.slug;
      }

      const { data, error } = await supabase.from('shops').insert(changes).select('slug').single();
      if (error) throw error;
      return data.slug;
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: shopKeys.all }),
        // Listing pages show the shop's name and logo.
        queryClient.invalidateQueries({ queryKey: ['listings'] }),
      ]),
  });
}
