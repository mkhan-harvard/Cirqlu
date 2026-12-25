import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { MAX_LISTING_PHOTOS } from '@cirqlu/shared';

import { Icon, IconButton, Text, type IconName } from '@/components/ui';
import type { PhotoDraft } from '@/features/listings/save';
import { publicImageUrl, type LocalImage } from '@/features/media/images';
import { pickPhotos, takePhoto } from '@/features/media/pick';
import { useTheme } from '@/theme';

const TILE = 92;

function photoUri(photo: PhotoDraft) {
  return photo.kind === 'saved' ? publicImageUrl('listing-media', photo.thumbPath) : photo.uri;
}

function toDrafts(images: LocalImage[]): PhotoDraft[] {
  return images.map((image) => ({ key: randomUUID(), kind: 'new', ...image }));
}

/**
 * Up to 10 photos. The first is the cover; tapping another photo makes it the cover.
 * Photos are resized and uploaded when the listing is saved.
 */
export function PhotoPicker({
  photos,
  onChange,
  error,
}: {
  photos: PhotoDraft[];
  onChange: (photos: PhotoDraft[]) => void;
  error?: string | undefined;
}) {
  const { colors, radii, spacing } = useTheme();
  const [pickError, setPickError] = useState<string | null>(null);
  const remaining = MAX_LISTING_PHOTOS - photos.length;

  const add = async (source: 'library' | 'camera') => {
    setPickError(null);
    try {
      const picked =
        source === 'library'
          ? await pickPhotos(remaining)
          : await takePhoto().then((photo) => (photo ? [photo] : []));
      if (picked.length > 0) onChange([...photos, ...toDrafts(picked)]);
    } catch (e) {
      setPickError(e instanceof Error ? e.message : 'Could not open your photos.');
    }
  };

  const makeCover = (index: number) => {
    const next = [...photos];
    const [photo] = next.splice(index, 1);
    if (photo) onChange([photo, ...next]);
  };

  const message = pickError ?? error;

  return (
    <View style={{ gap: spacing.xs }}>
      <Text variant="caption" color="textSecondary">
        Photos · {photos.length}/{MAX_LISTING_PHOTOS}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.xl }}
        style={{ marginHorizontal: -spacing.xl, flexGrow: 0 }}
      >
        {photos.map((photo, index) => (
          <View key={photo.key} testID={`photo-${index}`}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={index === 0 ? 'Cover photo' : `Make photo ${index + 1} the cover`}
              onPress={() => makeCover(index)}
              disabled={index === 0}
            >
              <Image
                source={{ uri: photoUri(photo) ?? undefined }}
                style={{
                  width: TILE,
                  height: TILE,
                  borderRadius: radii.md,
                  backgroundColor: colors.surface,
                }}
                contentFit="cover"
              />
              {index === 0 ? (
                <View
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    paddingVertical: spacing.xxs,
                    borderBottomLeftRadius: radii.md,
                    borderBottomRightRadius: radii.md,
                    backgroundColor: colors.overlay,
                  }}
                >
                  <Text variant="small" align="center" style={{ color: '#FFFFFF' }}>
                    Cover
                  </Text>
                </View>
              ) : null}
            </Pressable>
            <View style={{ position: 'absolute', top: -6, right: -6 }}>
              <IconButton
                icon="close"
                label={`Remove photo ${index + 1}`}
                size={26}
                filled
                onPress={() => onChange(photos.filter((p) => p.key !== photo.key))}
                testID={`remove-photo-${index}`}
              />
            </View>
          </View>
        ))}
        {remaining > 0 ? (
          <AddTile
            icon="addPhoto"
            label={photos.length === 0 ? 'Add photos' : 'Add more'}
            onPress={() => void add('library')}
            testID="add-photos"
          />
        ) : null}
        {remaining > 0 && Platform.OS !== 'web' ? (
          <AddTile icon="camera" label="Camera" onPress={() => void add('camera')} />
        ) : null}
      </ScrollView>
      {message ? (
        <Text variant="small" color="danger" accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : (
        <Text variant="small" color="textMuted">
          The first photo is the cover. Tap another photo to make it the cover.
        </Text>
      )}
    </View>
  );
}

function AddTile({
  icon,
  label,
  onPress,
  testID,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  const { colors, radii, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => ({
        width: TILE,
        height: TILE,
        borderRadius: radii.md,
        borderWidth: 1.5,
        borderStyle: 'dashed',
        borderColor: colors.borderStrong,
        backgroundColor: pressed ? colors.surface : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        gap: spacing.xs,
      })}
    >
      <Icon name={icon} size={24} color="primary" />
      <Text variant="small" color="primary">
        {label}
      </Text>
    </Pressable>
  );
}
