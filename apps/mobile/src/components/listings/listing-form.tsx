import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm, useWatch, type Resolver } from 'react-hook-form';
import { View } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import {
  centsToInput,
  CONDITION_LABELS,
  ITEM_CONDITIONS,
  listingFormSchema,
  PRICE_UNIT_LABELS,
  SERVICE_PRICE_UNITS,
  type ItemCondition,
  type ListingFormValues,
  type ListingKind,
  type ListingStatus,
} from '@cirqlu/shared';

import {
  Button,
  Chip,
  Screen,
  SegmentedControl,
  SwitchRow,
  Text,
  TextField,
} from '@/components/ui';
import type { ListingDetail } from '@/features/listings/api';
import type { PhotoDraft } from '@/features/listings/save';
import { friendlyError } from '@/lib/errors';
import { useTheme } from '@/theme';

import { CategoryChips } from './category-chips';
import { PhotoPicker } from './photo-picker';

/**
 * Everything the form holds. It keeps the fields of both kinds, so switching between item
 * and service keeps what was typed; the schema checks only the chosen kind's fields.
 */
export type ListingFormState = {
  kind: ListingKind;
  categoryId: string;
  title: string;
  description: string;
  price: string;
  negotiable: boolean;
  locationNote: string;
  shopId: string | null;
  condition: ItemCondition | null;
  priceUnit: (typeof SERVICE_PRICE_UNITS)[number];
  durationMinutes: string;
};

export function emptyListingForm(shopId: string | null = null): ListingFormState {
  return {
    kind: 'item',
    categoryId: '',
    title: '',
    description: '',
    price: '',
    negotiable: false,
    locationNote: '',
    shopId,
    condition: null,
    priceUnit: 'session',
    durationMinutes: '',
  };
}

export function listingToForm(listing: ListingDetail): ListingFormState {
  return {
    kind: listing.kind,
    categoryId: listing.category_id,
    title: listing.title,
    description: listing.description,
    price: centsToInput(listing.price_cents),
    negotiable: listing.negotiable,
    locationNote: listing.location_note ?? '',
    shopId: listing.shop_id,
    condition: listing.condition,
    priceUnit: listing.price_unit === 'hour' ? 'hour' : 'session',
    durationMinutes: listing.duration_minutes ? String(listing.duration_minutes) : '',
  };
}

export function listingToPhotos(listing: ListingDetail): PhotoDraft[] {
  return listing.media.map((photo) => ({
    key: photo.id,
    kind: 'saved',
    id: photo.id,
    path: photo.path,
    thumbPath: photo.thumb_path,
    position: photo.position,
  }));
}

const resolver = zodResolver(listingFormSchema) as unknown as Resolver<
  ListingFormState,
  unknown,
  ListingFormValues
>;

const PHOTO_REQUIRED = 'Add at least one photo before posting an item.';

const kindOptions = [
  { value: 'item', label: 'An item' },
  { value: 'service', label: 'A service' },
] as const;

export type ListingFormSubmit = {
  values: ListingFormValues;
  photos: PhotoDraft[];
  publish: boolean;
};

export function ListingForm({
  mode,
  status,
  initial,
  initialPhotos = [],
  shop,
  progress,
  onSubmit,
  edges,
  intro,
}: {
  /** New listings can switch between item and service; a saved listing's kind is fixed. */
  mode: 'create' | 'edit';
  status?: ListingStatus;
  initial: ListingFormState;
  initialPhotos?: PhotoDraft[];
  shop: { id: string; name: string } | null;
  /** What the save is doing right now, e.g. "Uploading photo 2 of 3…". */
  progress: string | null;
  /** Throw to show the error on the form. */
  onSubmit: (submit: ListingFormSubmit) => Promise<void>;
  edges?: Edge[];
  intro?: React.ReactNode;
}) {
  const { spacing } = useTheme();
  const [photos, setPhotos] = useState<PhotoDraft[]>(initialPhotos);
  const [photoError, setPhotoError] = useState<string | undefined>();
  const [pending, setPending] = useState<'publish' | 'save' | null>(null);

  const { control, handleSubmit, setValue, setError, clearErrors, formState } = useForm<
    ListingFormState,
    unknown,
    ListingFormValues
  >({ resolver, defaultValues: initial });

  const kind = useWatch({ control, name: 'kind' });
  const priceUnit = useWatch({ control, name: 'priceUnit' });

  const submit = (publish: boolean) =>
    handleSubmit(async (values) => {
      const goesLive = publish || status === 'active';
      if (values.kind === 'item' && photos.length === 0 && goesLive) {
        setPhotoError(PHOTO_REQUIRED);
        return;
      }
      setPhotoError(undefined);
      setPending(publish ? 'publish' : 'save');
      try {
        await onSubmit({ values, photos, publish });
      } catch (e) {
        const message = friendlyError(e);
        if (/photo/i.test(message)) setPhotoError(message);
        else setError('root', { message });
      } finally {
        setPending(null);
      }
    })();

  const isDraft = mode === 'create' || status === 'draft';
  const busy = pending !== null;

  const footer = (
    <View style={{ gap: spacing.sm }}>
      {formState.errors.root?.message ? (
        <Text variant="caption" color="danger" align="center" accessibilityLiveRegion="polite">
          {formState.errors.root.message}
        </Text>
      ) : progress ? (
        <Text variant="caption" color="textSecondary" align="center">
          {progress}
        </Text>
      ) : null}
      {isDraft ? (
        <>
          <Button
            title="Post listing"
            onPress={() => void submit(true)}
            loading={pending === 'publish'}
            disabled={busy}
            testID="post-listing"
          />
          <Button
            title={mode === 'create' ? 'Save as draft' : 'Save draft'}
            variant="ghost"
            size="md"
            onPress={() => void submit(false)}
            loading={pending === 'save'}
            disabled={busy}
            testID="save-draft"
          />
        </>
      ) : (
        <Button
          title="Save changes"
          onPress={() => void submit(false)}
          loading={pending === 'save'}
          disabled={busy}
          testID="save-listing"
        />
      )}
    </View>
  );

  return (
    <Screen footer={footer} {...(edges ? { edges } : {})}>
      {intro}

      {mode === 'create' ? (
        <View style={{ gap: spacing.xs }}>
          <Text variant="caption" color="textSecondary">
            What are you listing?
          </Text>
          <SegmentedControl
            options={kindOptions}
            value={kind}
            onChange={(next) => {
              if (next === kind) return;
              setValue('kind', next);
              // Items and services have different categories.
              setValue('categoryId', '');
              clearErrors();
              setPhotoError(undefined);
            }}
            testID="kind-toggle"
          />
        </View>
      ) : null}

      <PhotoPicker
        photos={photos}
        onChange={(next) => {
          setPhotos(next);
          if (next.length > 0) setPhotoError(undefined);
        }}
        error={photoError}
      />

      <Controller
        control={control}
        name="title"
        render={({ field, fieldState }) => (
          <TextField
            label="Title"
            placeholder={
              kind === 'item' ? 'e.g. Desk lamp with USB port' : 'e.g. Fades and lineups'
            }
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            maxLength={80}
            testID="title-input"
          />
        )}
      />

      <Controller
        control={control}
        name="categoryId"
        render={({ field, fieldState }) => (
          <View style={{ gap: spacing.xs }}>
            <Text variant="caption" color="textSecondary">
              Category
            </Text>
            <CategoryChips
              kind={kind}
              value={field.value || null}
              onChange={(id) => field.onChange(id ?? '')}
              wrap
              testID="form-category"
            />
            {fieldState.error?.message ? (
              <Text variant="small" color="danger">
                {fieldState.error.message}
              </Text>
            ) : null}
          </View>
        )}
      />

      <Controller
        control={control}
        name="price"
        render={({ field, fieldState }) => (
          <TextField
            label={
              kind === 'service'
                ? `Price ${priceUnit === 'hour' ? 'per hour' : 'per session'}`
                : 'Price'
            }
            placeholder="$0"
            value={field.value}
            onChangeText={(text) => field.onChange(text.replace(/[^\d.,$]/g, ''))}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            hint={kind === 'item' ? 'Enter 0 to give it away.' : undefined}
            keyboardType="decimal-pad"
            maxLength={10}
            testID="price-input"
          />
        )}
      />

      {kind === 'service' ? (
        <>
          <Controller
            control={control}
            name="priceUnit"
            render={({ field }) => (
              <SegmentedControl
                options={SERVICE_PRICE_UNITS.map((unit) => ({
                  value: unit,
                  label: PRICE_UNIT_LABELS[unit],
                }))}
                value={field.value}
                onChange={field.onChange}
                testID="price-unit"
              />
            )}
          />
          <Controller
            control={control}
            name="durationMinutes"
            render={({ field, fieldState }) => (
              <TextField
                label="How long it takes, in minutes (optional)"
                placeholder="45"
                value={field.value}
                onChangeText={(text) => field.onChange(text.replace(/\D/g, '').slice(0, 3))}
                onBlur={field.onBlur}
                error={fieldState.error?.message}
                keyboardType="number-pad"
                testID="duration-input"
              />
            )}
          />
        </>
      ) : (
        <Controller
          control={control}
          name="condition"
          render={({ field, fieldState }) => (
            <View style={{ gap: spacing.xs }}>
              <Text variant="caption" color="textSecondary">
                Condition
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
                {ITEM_CONDITIONS.map((condition) => (
                  <Chip
                    key={condition}
                    label={CONDITION_LABELS[condition]}
                    selected={field.value === condition}
                    onPress={() => field.onChange(condition)}
                    testID={`condition-${condition}`}
                  />
                ))}
              </View>
              {fieldState.error?.message ? (
                <Text variant="small" color="danger">
                  {fieldState.error.message}
                </Text>
              ) : null}
            </View>
          )}
        />
      )}

      <Controller
        control={control}
        name="description"
        render={({ field, fieldState }) => (
          <TextField
            label="Description (optional)"
            placeholder={
              kind === 'item'
                ? 'Size, age, any wear, why you’re selling'
                : 'What’s included, your experience, where you work'
            }
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            multiline
            maxLength={2000}
            style={{ minHeight: 120, paddingTop: spacing.md, textAlignVertical: 'top' }}
            testID="description-input"
          />
        )}
      />

      <Controller
        control={control}
        name="locationNote"
        render={({ field, fieldState }) => (
          <TextField
            label="Where to meet (optional)"
            placeholder="e.g. Science Center plaza"
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            maxLength={80}
            testID="location-input"
          />
        )}
      />

      <Controller
        control={control}
        name="negotiable"
        render={({ field }) => (
          <SwitchRow
            label="Open to offers"
            hint="Buyers can suggest a different price."
            value={field.value}
            onValueChange={field.onChange}
            testID="negotiable-switch"
          />
        )}
      />

      {shop ? (
        <Controller
          control={control}
          name="shopId"
          render={({ field }) => (
            <SwitchRow
              label={`List in ${shop.name}`}
              hint="It also shows on your shop page."
              value={field.value === shop.id}
              onValueChange={(on) => field.onChange(on ? shop.id : null)}
              testID="shop-switch"
            />
          )}
        />
      ) : null}
    </Screen>
  );
}
