import { randomUUID } from 'node:crypto';

import type { Student } from './students';

/** A tiny valid JPEG (1x1 pixel). */
export const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
  'base64',
);

/**
 * Posts an active item listing with one photo, the way the app does: draft, photo, publish.
 * Returns the listing id and the storage paths to clean up.
 */
export async function postItem(
  seller: Student,
  values: { title: string; priceCents: number; negotiable?: boolean; quantity?: number },
) {
  const { data: category, error: categoryError } = await seller.client
    .from('categories')
    .select('id')
    .eq('slug', 'furniture')
    .single();
  if (categoryError) throw categoryError;

  const { data: listing, error } = await seller.client
    .from('listings')
    .insert({
      kind: 'item',
      category_id: category.id,
      title: values.title,
      price_cents: values.priceCents,
      negotiable: values.negotiable ?? true,
      quantity: values.quantity ?? 1,
      condition: 'good',
      status: 'draft',
    })
    .select('id')
    .single();
  if (error) throw error;

  const id = randomUUID();
  const paths = [`${seller.userId}/${id}.jpg`, `${seller.userId}/${id}_thumb.jpg`];
  for (const path of paths) {
    const { error: uploadError } = await seller.client.storage
      .from('listing-media')
      .upload(path, JPEG, { contentType: 'image/jpeg' });
    if (uploadError) throw uploadError;
  }
  const { error: mediaError } = await seller.client.from('listing_media').insert({
    listing_id: listing.id,
    path: paths[0]!,
    thumb_path: paths[1]!,
    width: 1,
    height: 1,
    position: 0,
  });
  if (mediaError) throw mediaError;

  const { error: publishError } = await seller.client
    .from('listings')
    .update({ status: 'active' })
    .eq('id', listing.id);
  if (publishError) throw publishError;
  return { id: listing.id, paths };
}
