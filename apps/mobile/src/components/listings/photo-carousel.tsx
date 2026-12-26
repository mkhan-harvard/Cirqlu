import { Image } from 'expo-image';
import { useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { IconButton, Text, type IconName } from '@/components/ui';
import type { ListingPhoto } from '@/features/listings/api';
import { publicImageUrl } from '@/features/media/images';
import { maxContentWidth, useTheme } from '@/theme';

import { ListingImage } from './listing-image';

/** Thumbnails under the photo in the desktop layout. */
const THUMB_SIZE = 64;

/**
 * Swipeable full-size photos with a "2/5" counter. With `controls` (the desktop layout,
 * where there's a mouse rather than a finger), arrows and thumbnails move between them.
 */
export function PhotoCarousel({
  photos,
  fallbackIcon,
  title,
  width: fixedWidth,
  controls = false,
}: {
  photos: ListingPhoto[];
  fallbackIcon: IconName;
  title: string;
  /** How wide to draw it. Otherwise the screen's width, up to the content's. */
  width?: number;
  controls?: boolean;
}) {
  const { colors, radii, spacing } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const width = fixedWidth ?? Math.min(windowWidth, maxContentWidth);
  const [index, setIndex] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const rounded = controls ? { borderRadius: radii.lg, overflow: 'hidden' as const } : null;

  if (photos.length === 0) {
    return (
      <View style={[{ width, alignSelf: 'center' }, rounded]}>
        <ListingImage
          path={null}
          fallbackIcon={fallbackIcon}
          style={{ width, aspectRatio: 4 / 3 }}
          label={title}
        />
      </View>
    );
  }

  const show = (next: number) => {
    const target = Math.max(0, Math.min(photos.length - 1, next));
    scroller.current?.scrollTo({ x: target * width, animated: true });
    setIndex(target);
  };

  return (
    <View style={{ width, alignSelf: 'center', gap: spacing.md }}>
      <View style={rounded}>
        <ScrollView
          ref={scroller}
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
        {controls && photos.length > 1 ? (
          <>
            {index > 0 ? <Arrow side="left" onPress={() => show(index - 1)} /> : null}
            {index < photos.length - 1 ? (
              <Arrow side="right" onPress={() => show(index + 1)} />
            ) : null}
          </>
        ) : null}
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
      {controls && photos.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {photos.map((photo, i) => (
            <Pressable
              key={photo.id}
              accessibilityRole="button"
              accessibilityLabel={`Show photo ${i + 1} of ${photos.length}`}
              onPress={() => show(i)}
              testID={`photo-thumb-${i}`}
              style={{
                borderRadius: radii.md,
                borderWidth: 2,
                borderColor: i === index ? colors.primary : 'transparent',
                overflow: 'hidden',
              }}
            >
              <Image
                source={{ uri: publicImageUrl('listing-media', photo.thumb_path) ?? undefined }}
                style={{
                  width: THUMB_SIZE,
                  height: THUMB_SIZE,
                  backgroundColor: colors.surface,
                }}
                contentFit="cover"
              />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Arrow({ side, onPress }: { side: 'left' | 'right'; onPress: () => void }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{
        position: 'absolute',
        top: '50%',
        marginTop: -22,
        [side]: spacing.md,
        borderRadius: 22,
        backgroundColor: colors.background,
        opacity: 0.9,
      }}
    >
      <IconButton
        icon={side === 'left' ? 'chevronLeft' : 'chevronRight'}
        label={side === 'left' ? 'Previous photo' : 'Next photo'}
        onPress={onPress}
        testID={`photo-${side === 'left' ? 'previous' : 'next'}`}
      />
    </View>
  );
}
