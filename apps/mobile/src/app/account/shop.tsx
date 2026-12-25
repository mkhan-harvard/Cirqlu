import { zodResolver } from '@hookform/resolvers/zod';
import { Image } from 'expo-image';
import { Stack, useRouter } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Pressable, View } from 'react-native';

import { shopSchema, slugify, type ShopFormInput, type ShopFormValues } from '@cirqlu/shared';

import {
  Avatar,
  Button,
  ErrorState,
  Icon,
  LoadingState,
  Screen,
  SwitchRow,
  Text,
  TextField,
} from '@/components/ui';
import { publicImageUrl, type LocalImage } from '@/features/media/images';
import { pickPhoto, pickSquarePhoto } from '@/features/media/pick';
import { useMyShop, useSaveShop, type Shop } from '@/features/shops/queries';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

export default function EditShopScreen() {
  const shop = useMyShop();
  if (shop.isPending) return <LoadingState />;
  if (shop.isError) {
    return <ErrorState message={friendlyError(shop.error)} onRetry={() => void shop.refetch()} />;
  }
  return <ShopForm shop={shop.data} />;
}

function ShopForm({ shop }: { shop: Shop | null }) {
  const router = useRouter();
  const { colors, radii, spacing } = useTheme();
  const save = useSaveShop();
  const [logo, setLogo] = useState<LocalImage | null>(null);
  const [banner, setBanner] = useState<LocalImage | null>(null);
  const [isActive, setIsActive] = useState(shop?.is_active ?? true);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // While opening a shop, the link follows the name until the person edits it.
  const [slugTouched, setSlugTouched] = useState(!!shop);

  const { control, handleSubmit, setValue, formState, setError } = useForm<
    ShopFormInput,
    unknown,
    ShopFormValues
  >({
    resolver: zodResolver(shopSchema),
    defaultValues: { name: shop?.name ?? '', slug: shop?.slug ?? '', about: shop?.about ?? '' },
  });

  const choose = async (which: 'logo' | 'banner') => {
    setPhotoError(null);
    try {
      if (which === 'logo') {
        const photo = await pickSquarePhoto();
        if (photo) setLogo(photo);
      } else {
        const photo = await pickPhoto();
        if (photo) setBanner(photo);
      }
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Could not open your photos.');
    }
  };

  const submit = handleSubmit(async (values) => {
    try {
      const slug = await save.mutateAsync({ values, isActive, logo, banner });
      router.replace({ pathname: '/shop/[slug]', params: { slug } });
    } catch (e) {
      if ((e as { code?: string }).code === '23505') {
        setError('slug', { message: 'Another shop on your campus has this link. Try another.' });
      } else {
        setError('root', { message: friendlyError(e) });
      }
    }
  });

  const bannerUri = banner?.uri ?? publicImageUrl('shop-media', shop?.banner_path);
  const logoUri = logo?.uri ?? publicImageUrl('shop-media', shop?.logo_path);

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
            title={shop ? 'Save shop' : 'Open my shop'}
            onPress={() => void submit()}
            loading={formState.isSubmitting}
            testID="save-shop"
          />
        </View>
      }
    >
      <Stack.Screen options={{ title: shop ? 'Your shop' : 'Open a shop' }} />
      {!shop ? (
        <Text color="textSecondary">
          A shop gives your listings a home: a name, a logo and a page classmates can visit. It's
          free, and you can close it any time.
        </Text>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={bannerUri ? 'Change banner' : 'Add a banner'}
          onPress={() => void choose('banner')}
          style={{
            borderRadius: radii.lg,
            overflow: 'hidden',
            backgroundColor: colors.primarySoft,
            aspectRatio: 3,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {bannerUri ? (
            <Image
              source={{ uri: bannerUri }}
              style={{ width: '100%', height: '100%' }}
              contentFit="cover"
            />
          ) : (
            <View style={{ alignItems: 'center', gap: spacing.xs }}>
              <Icon name="addPhoto" size={24} color="primary" />
              <Text variant="small" color="primary">
                Add a banner (optional)
              </Text>
            </View>
          )}
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Change logo"
            onPress={() => void choose('logo')}
          >
            <Avatar name={shop?.name ?? 'Shop'} uri={logoUri} size={64} />
          </Pressable>
          <Button
            title={logoUri ? 'Change logo' : 'Add a logo'}
            variant="ghost"
            size="md"
            fullWidth={false}
            onPress={() => void choose('logo')}
          />
        </View>
        {photoError ? (
          <Text variant="small" color="danger">
            {photoError}
          </Text>
        ) : null}
      </View>

      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <TextField
            label="Shop name"
            placeholder="e.g. Sam's Cuts"
            value={field.value}
            onChangeText={(text) => {
              field.onChange(text);
              if (!slugTouched) setValue('slug', slugify(text));
            }}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            maxLength={50}
            testID="shop-name-input"
          />
        )}
      />
      <Controller
        control={control}
        name="slug"
        render={({ field, fieldState }) => (
          <TextField
            label="Shop link"
            value={field.value}
            onChangeText={(text) => {
              setSlugTouched(true);
              field.onChange(text.toLowerCase().replace(/[^a-z0-9-]/g, ''));
            }}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            hint={field.value ? `cirqlu://shop/${field.value}` : undefined}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={40}
            testID="shop-slug-input"
          />
        )}
      />
      <Controller
        control={control}
        name="about"
        render={({ field, fieldState }) => (
          <TextField
            label="About (optional)"
            placeholder="What you sell or offer, when you're around"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            multiline
            maxLength={1000}
            style={{ minHeight: 120, paddingTop: spacing.md, textAlignVertical: 'top' }}
            testID="shop-about-input"
          />
        )}
      />
      {shop ? (
        <SwitchRow
          label="Shop is open"
          hint="Pause it to hide your shop page. Your listings stay up."
          value={isActive}
          onValueChange={setIsActive}
          testID="shop-open-switch"
        />
      ) : null}
    </Screen>
  );
}
