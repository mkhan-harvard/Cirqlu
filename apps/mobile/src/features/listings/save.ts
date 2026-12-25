import type { ListingStatus, ListingWrite } from '@cirqlu/shared';

import {
  removeImages,
  uploadListingPhoto,
  type LocalImage,
  type UploadedImage,
} from '@/features/media/images';
import { supabase } from '@/lib/supabase';

/** A photo in the sell form: one already on the listing, or one just picked. */
export type PhotoDraft =
  | { key: string; kind: 'saved'; id: string; path: string; thumbPath: string; position: number }
  | ({ key: string; kind: 'new' } & LocalImage);

export type SaveListingInput = {
  userId: string;
  /** Set when editing. Without it a new listing is created. */
  listing?: { id: string; status: ListingStatus; photoIds: string[] };
  row: ListingWrite;
  /** In display order: the first is the cover. */
  photos: PhotoDraft[];
  /** Post the listing (draft or archived -> active) once it's saved. */
  publish: boolean;
  onProgress?: (message: string) => void;
  /** Swappable in tests. */
  upload?: (userId: string, image: LocalImage) => Promise<UploadedImage & { thumbPath: string }>;
};

/** Thrown when a new listing was created but a later step failed. */
export class ListingSaveError extends Error {
  readonly listingId: string;

  constructor(listingId: string, cause: unknown) {
    super('The listing was saved as a draft, but not everything went through.', { cause });
    this.name = 'ListingSaveError';
    this.listingId = listingId;
  }
}

/**
 * Creates or updates a listing with its photos:
 * 1. resize and upload new photos (nothing is written to the database if this fails);
 * 2. insert the listing as a draft, or update it;
 * 3. remove deleted photos, add new ones and save the order;
 * 4. post it if asked. The database checks the rules again at every step.
 * Returns the listing id.
 */
export async function saveListing(input: SaveListingInput): Promise<string> {
  const { userId, listing, row, photos, publish, onProgress } = input;
  const upload = input.upload ?? uploadListingPhoto;

  const fresh = photos.filter((p) => p.kind === 'new');
  const uploaded = new Map<string, UploadedImage & { thumbPath: string }>();
  for (const [index, photo] of fresh.entries()) {
    onProgress?.(
      fresh.length === 1 ? 'Uploading photo…' : `Uploading photo ${index + 1} of ${fresh.length}…`,
    );
    uploaded.set(photo.key, await upload(userId, photo));
  }
  onProgress?.('Saving…');

  let listingId = listing?.id;
  if (!listingId) {
    const { data, error } = await supabase
      .from('listings')
      .insert({ ...row, status: 'draft' })
      .select('id')
      .single();
    if (error) throw error;
    listingId = data.id;
  } else {
    // A listing's kind never changes, so it isn't sent on updates.
    const { kind: _kind, ...changes } = row;
    const { error } = await supabase
      .from('listings')
      .update(changes)
      .eq('id', listingId)
      .select('id')
      .single();
    if (error) throw error;
  }

  try {
    await syncPhotos(listingId, listing?.photoIds ?? [], photos, uploaded);
    const canPost = !listing || listing.status === 'draft' || listing.status === 'archived';
    if (publish && canPost) {
      const { error } = await supabase
        .from('listings')
        .update({ status: 'active' })
        .eq('id', listingId)
        .select('id')
        .single();
      if (error) throw error;
    }
  } catch (error) {
    if (!listing) throw new ListingSaveError(listingId, error);
    throw error;
  }
  return listingId;
}

async function syncPhotos(
  listingId: string,
  originalIds: string[],
  photos: PhotoDraft[],
  uploaded: Map<string, UploadedImage & { thumbPath: string }>,
) {
  const kept = new Set(photos.flatMap((p) => (p.kind === 'saved' ? [p.id] : [])));
  const removedIds = originalIds.filter((id) => !kept.has(id));

  let removedPaths: string[] = [];
  if (removedIds.length > 0) {
    const { data, error } = await supabase
      .from('listing_media')
      .delete()
      .in('id', removedIds)
      .select('path, thumb_path');
    if (error) throw error;
    removedPaths = data.flatMap((m) => [m.path, m.thumb_path]);
  }

  const inserts = photos.flatMap((photo, position) => {
    const file = photo.kind === 'new' ? uploaded.get(photo.key) : undefined;
    return file
      ? [
          {
            listing_id: listingId,
            path: file.path,
            thumb_path: file.thumbPath,
            width: file.width,
            height: file.height,
            position,
          },
        ]
      : [];
  });
  if (inserts.length > 0) {
    const { error } = await supabase.from('listing_media').insert(inserts);
    if (error) throw error;
  }

  // Saved photos that moved take their new places, so the cover is first.
  for (const [position, photo] of photos.entries()) {
    if (photo.kind !== 'saved' || photo.position === position) continue;
    const { error } = await supabase.from('listing_media').update({ position }).eq('id', photo.id);
    if (error) throw error;
  }

  await removeImages('listing-media', removedPaths);
}
