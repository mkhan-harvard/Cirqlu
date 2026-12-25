import { Image } from 'expo-image';
import { View, type DimensionValue } from 'react-native';

import { Icon, type IconName } from '@/components/ui';
import { publicImageUrl } from '@/features/media/images';
import { useTheme } from '@/theme';

/** Size and shape; shared by the photo and the placeholder tile. */
export type ImageBoxStyle = {
  width?: DimensionValue;
  height?: DimensionValue;
  aspectRatio?: number;
  borderRadius?: number;
  flex?: number;
};

/**
 * A listing photo from the listing-media bucket. Listings without photos (services often
 * have none) show their category's icon on a tinted tile instead.
 */
export function ListingImage({
  path,
  fallbackIcon,
  style,
  recyclingKey,
  label,
}: {
  path: string | null | undefined;
  fallbackIcon: IconName;
  style?: ImageBoxStyle;
  recyclingKey?: string;
  label?: string;
}) {
  const { colors } = useTheme();
  const uri = publicImageUrl('listing-media', path);
  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={[{ backgroundColor: colors.surface }, style]}
        contentFit="cover"
        transition={150}
        recyclingKey={recyclingKey ?? null}
        accessibilityLabel={label}
      />
    );
  }
  return (
    <View
      accessibilityLabel={label}
      style={[
        { backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
        style,
      ]}
    >
      <Icon name={fallbackIcon} size={36} color="primary" />
    </View>
  );
}
