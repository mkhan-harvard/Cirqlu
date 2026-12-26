import { Image } from 'expo-image';
import { ActivityIndicator, View } from 'react-native';

import { Icon } from '@/components/ui';
import { useChatImageUrl } from '@/features/chat/queries';
import { useTheme } from '@/theme';

const WIDTH = 220;

/** A photo in a chat: from the device while sending, then through a signed link. */
export function ChatImage({
  path,
  localUri,
  width,
  height,
  label,
}: {
  path: string | null;
  localUri?: string | undefined;
  width: number | null;
  height: number | null;
  label: string;
}) {
  const { colors, radii } = useTheme();
  const signed = useChatImageUrl(localUri ? null : path);
  const uri = localUri ?? signed.data;
  const ratio = width && height ? width / height : 4 / 3;
  const box = {
    width: WIDTH,
    height: Math.min(320, Math.max(120, Math.round(WIDTH / ratio))),
    borderRadius: radii.md,
  };

  if (!uri) {
    return (
      <View
        accessibilityLabel={label}
        style={[
          box,
          { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
        ]}
      >
        {signed.isError ? (
          <Icon name="photo" color="textMuted" />
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </View>
    );
  }
  return (
    <Image
      // Signed links change; cache by the file's path instead.
      source={{ uri, ...(path && !localUri ? { cacheKey: path } : {}) }}
      style={[box, { backgroundColor: colors.surface }]}
      contentFit="cover"
      transition={150}
      accessibilityLabel={label}
    />
  );
}
