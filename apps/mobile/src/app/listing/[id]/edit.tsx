import { useLocalSearchParams, useRouter } from 'expo-router';

import { listingFormToRow } from '@cirqlu/shared';

import { ListingForm, listingToForm, listingToPhotos } from '@/components/listings/listing-form';
import { EmptyState, ErrorState, LoadingState, Notice } from '@/components/ui';
import { useListing, useSaveListing } from '@/features/listings/queries';
import { useMyShop } from '@/features/shops/queries';
import { friendlyError } from '@/lib/errors';
import { useAuth } from '@/providers/auth-provider';

export default function EditListingScreen() {
  const { id, notice } = useLocalSearchParams<{ id: string; notice?: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const listing = useListing(id);
  const shop = useMyShop();
  const save = useSaveListing();

  if (listing.isPending || shop.isPending) return <LoadingState />;
  if (listing.isError) {
    return (
      <ErrorState message={friendlyError(listing.error)} onRetry={() => void listing.refetch()} />
    );
  }
  const data = listing.data;
  if (data.seller_id !== session?.user.id) {
    return (
      <EmptyState
        icon="lock"
        title="Not your listing"
        body="You can only edit your own listings."
      />
    );
  }
  if (data.status === 'sold' || data.status === 'reserved') {
    return (
      <EmptyState
        icon="lock"
        title="This listing can't change"
        body={
          data.status === 'sold'
            ? 'Sold listings stay as they were sold.'
            : "It can't change while an order is in progress."
        }
      />
    );
  }

  // Offer the shop if it's open, or if the listing is already in it.
  const myShop = shop.data;
  const shopOption =
    myShop && (myShop.is_active || data.shop_id === myShop.id)
      ? { id: myShop.id, name: myShop.name }
      : null;

  return (
    <ListingForm
      mode="edit"
      status={data.status}
      initial={listingToForm(data)}
      initialPhotos={listingToPhotos(data)}
      shop={shopOption}
      progress={save.progress}
      edges={['bottom']}
      intro={notice ? <Notice tone="warning" title="Saved as a draft" body={notice} /> : null}
      onSubmit={async ({ values, photos, publish }) => {
        await save.mutateAsync({
          listing: { id: data.id, status: data.status, photoIds: data.media.map((m) => m.id) },
          row: listingFormToRow(values),
          photos,
          publish,
        });
        // Coming from a failed post, there's no listing page behind this one yet.
        if (!notice && router.canGoBack()) router.back();
        else router.replace({ pathname: '/listing/[id]', params: { id: data.id } });
      }}
    />
  );
}
