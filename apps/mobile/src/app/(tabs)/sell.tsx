import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { listingFormToRow } from '@cirqlu/shared';

import { emptyListingForm, ListingForm } from '@/components/listings/listing-form';
import { ErrorState, LoadingState, Text } from '@/components/ui';
import { useSaveListing } from '@/features/listings/queries';
import { ListingSaveError } from '@/features/listings/save';
import { useMyShop } from '@/features/shops/queries';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

export default function SellScreen() {
  const router = useRouter();
  const { spacing } = useTheme();
  const shop = useMyShop();
  const save = useSaveListing();
  // A new key gives a blank form after each listing is posted.
  const [formKey, setFormKey] = useState(0);

  if (shop.isPending) return <LoadingState />;
  if (shop.isError) {
    return <ErrorState message={friendlyError(shop.error)} onRetry={() => void shop.refetch()} />;
  }
  const openShop = shop.data?.is_active ? { id: shop.data.id, name: shop.data.name } : null;

  return (
    <ListingForm
      key={formKey}
      mode="create"
      initial={emptyListingForm(openShop?.id ?? null)}
      shop={openShop}
      progress={save.progress}
      edges={['top']}
      intro={
        <View style={{ gap: spacing.xs, paddingTop: spacing.sm }}>
          <Text variant="title">Sell something</Text>
          <Text color="textSecondary">Only students on your campus can see your listings.</Text>
        </View>
      }
      onSubmit={async ({ values, photos, publish }) => {
        try {
          const id = await save.mutateAsync({ row: listingFormToRow(values), photos, publish });
          setFormKey((key) => key + 1);
          router.push({ pathname: '/listing/[id]', params: { id } });
        } catch (error) {
          // The listing exists as a draft; finish it from the edit screen.
          if (error instanceof ListingSaveError) {
            setFormKey((key) => key + 1);
            router.push({
              pathname: '/listing/[id]/edit',
              params: { id: error.listingId, notice: friendlyError(error.cause) },
            });
            return;
          }
          throw error;
        }
      }}
    />
  );
}
