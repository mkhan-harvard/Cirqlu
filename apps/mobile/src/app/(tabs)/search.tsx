import { EmptyState, Screen } from '@/components/ui';

export default function SearchScreen() {
  return (
    <Screen edges={['top']}>
      <EmptyState
        icon="search"
        title="Search your campus"
        body="Find items and services from verified classmates."
      />
    </Screen>
  );
}
