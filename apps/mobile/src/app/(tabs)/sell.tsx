import { EmptyState, Screen } from '@/components/ui';

export default function SellScreen() {
  return (
    <Screen edges={['top']}>
      <EmptyState
        icon="sell"
        title="Sell something"
        body="List an item or a service for students on your campus."
      />
    </Screen>
  );
}
