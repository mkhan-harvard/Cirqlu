import { EmptyState, Screen } from '@/components/ui';

export default function InboxScreen() {
  return (
    <Screen edges={['top']}>
      <EmptyState
        icon="inbox"
        title="No messages yet"
        body="Chats with buyers and sellers will appear here."
      />
    </Screen>
  );
}
