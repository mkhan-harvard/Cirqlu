import { Image } from 'expo-image';
import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import { Text, type IconName } from '@/components/ui';
import type { ListingPhoto } from '@/features/listings/api';
import { publicImageUrl } from '@/features/media/images';
import { maxContentWidth, useTheme } from '@/theme';

import { ListingImage } from './listing-image';

/** Swipeable full-size photos with a "2/5" counter. */
export function PhotoCarousel({
  photos,
  fallbackIcon,
  title,
}: {
  photos: ListingPhoto[];
  fallbackIcon: IconName;
  title: string;
}) {
  const { colors, radii, spacing } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.min(windowWidth, maxContentWidth);
  const [index, setIndex] = useState(0);

  if (photos.length === 0) {
    return (
      <View style={{ width, alignSelf: 'center' }}>
        <ListingImage
          path={null}
          fallbackIcon={fallbackIcon}
          style={{ width, aspectRatio: 4 / 3 }}
          label={title}
        />
      </View>
    );
  }

  return (
    <View style={{ width, alignSelf: 'center' }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) =>
          setIndex(Math.round(event.nativeEvent.contentOffset.x / width))
        }
        onScroll={(event) => setIndex(Math.round(event.nativeEvent.contentOffset.x / width))}
        scrollEventThrottle={100}
        testID="photo-carousel"
      >
        {photos.map((photo, i) => (
          <Image
            key={photo.id}
            source={{ uri: publicImageUrl('listing-media', photo.path) ?? undefined }}
            placeholder={{ uri: publicImageUrl('listing-media', photo.thumb_path) ?? undefined }}
            placeholderContentFit="contain"
            style={{ width, aspectRatio: 1, backgroundColor: colors.surface }}
            contentFit="contain"
            transition={150}
            accessibilityLabel={`${title}, photo ${i + 1} of ${photos.length}`}
          />
        ))}
      </ScrollView>
      {photos.length > 1 ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            right: spacing.md,
            bottom: spacing.md,
            paddingHorizontal: spacing.sm,
            paddingVertical: spacing.xxs,
            borderRadius: radii.pill,
            backgroundColor: colors.overlay,
          }}
        >
          <Text variant="small" style={{ color: '#FFFFFF' }}>
            {index + 1}/{photos.length}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
