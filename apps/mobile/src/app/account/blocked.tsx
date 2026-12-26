import { FlatList, View } from 'react-native';

import { Avatar, Button, EmptyState, ErrorState, LoadingState, Text } from '@/components/ui';
import { publicImageUrl } from '@/features/media/images';
import { useBlockedUsers, useSetBlocked } from '@/features/safety/queries';
import { friendlyError } from '@/lib/errors';
import { maxContentWidth, useTheme } from '@/theme';

export default function BlockedScreen() {
  const { colors, spacing } = useTheme();
  const blocked = useBlockedUsers();
  const setBlocked = useSetBlocked();

  return (
    <FlatList
      style={{ backgroundColor: colors.background }}
      data={blocked.data ?? []}
      keyExtractor={(person) => person.user_id}
      ListHeaderComponent={
        <Text color="textSecondary" style={{ paddingVertical: spacing.lg }}>
          People you block can't message you or make offers, and you won't see each other's
          listings. They aren't told.
        </Text>
      }
      renderItem={({ item }) => (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.md,
            paddingVertical: spacing.md,
          }}
        >
          <Avatar
            name={item.display_name}
            uri={publicImageUrl('avatars', item.avatar_path)}
            size={44}
          />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{item.display_name}</Text>
            {item.username ? (
              <Text variant="small" color="textSecondary">
                @{item.username}
              </Text>
            ) : null}
          </View>
          <Button
            title="Unblock"
            variant="secondary"
            size="md"
            fullWidth={false}
            disabled={setBlocked.isPending}
            onPress={() => setBlocked.mutate({ userId: item.user_id, blocked: false })}
            testID={`unblock-${item.user_id}`}
          />
        </View>
      )}
      ListEmptyComponent={
        blocked.isPending ? (
          <LoadingState />
        ) : blocked.isError ? (
          <ErrorState
            message={friendlyError(blocked.error)}
            onRetry={() => void blocked.refetch()}
          />
        ) : (
          <EmptyState
            icon="block"
            title="No one blocked"
            body="You can block someone from their profile or a chat."
          />
        )
      }
      contentContainerStyle={{
        flexGrow: 1,
        paddingHorizontal: spacing.xl,
        width: '100%',
        maxWidth: maxContentWidth,
        alignSelf: 'center',
      }}
      testID="blocked-list"
    />
  );
}
