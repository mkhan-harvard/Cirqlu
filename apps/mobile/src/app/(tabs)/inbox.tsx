import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { InboxPane } from '@/components/chat/inbox-pane';
import { EmptyState } from '@/components/ui';
import { useIsDesktop, useTheme } from '@/theme';

export default function InboxScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const desktop = useIsDesktop();
  const open = (id: string) => router.push({ pathname: '/chat/[id]', params: { id } });

  if (!desktop) {
    return (
      <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
        <InboxPane onOpen={open} />
      </SafeAreaView>
    );
  }

  // Desktop: the conversations on the left, and the one picked opens beside them.
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.background }}>
      <InboxPane selectedId="" onOpen={open} />
      <View style={{ flex: 1, justifyContent: 'center' }} testID="inbox-placeholder">
        <EmptyState
          icon="chat"
          title="Your conversations"
          body="Pick a conversation to read it and reply here."
        />
      </View>
    </View>
  );
}
