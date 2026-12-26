import { randomUUID } from 'expo-crypto';
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';

import { supabase } from '@/lib/supabase';

/** Public buckets. Files live under `<user id>/`, which storage policies enforce. */
export type ImageBucket = 'listing-media' | 'shop-media' | 'avatars';

/** A photo picked on the device, before it is resized and uploaded. */
export type LocalImage = { uri: string; width: number; height: number };

export type UploadedImage = { path: string; width: number; height: number };

/** Full-size listing photos are at most this many pixels on their longest side. */
export const FULL_SIZE = 1600;
/** Thumbnails for cards are this many pixels on their shortest side. */
export const THUMB_SIZE = 400;

/** The public URL of an uploaded image. Built locally; no network request. */
export function publicImageUrl(bucket: ImageBucket, path: string | null | undefined) {
  if (!path) return null;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

type Resize = { width: number } | { height: number };

/** Shrinks the longest side to `max`. Null when the image is already small enough. */
export function fitWithin(width: number, height: number, max: number): Resize | null {
  if (width <= 0 || height <= 0 || Math.max(width, height) <= max) return null;
  return width >= height ? { width: max } : { height: max };
}

/** Shrinks the shortest side to `min`, so a square crop still looks sharp. */
export function fillAtLeast(width: number, height: number, min: number): Resize | null {
  if (width <= 0 || height <= 0 || Math.min(width, height) <= min) return null;
  return width <= height ? { width: min } : { height: min };
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

type Rendered = { ref: ImageRef; base64: string; width: number; height: number };

/**
 * Decodes, resizes and re-encodes an image as JPEG. Re-encoding also drops EXIF data,
 * including the GPS location phones add to photos.
 */
async function renderJpeg(
  source: string | ImageRef,
  resize: (width: number, height: number) => Resize | null,
  known?: { width: number; height: number },
): Promise<Rendered> {
  let width = known?.width ?? 0;
  let height = known?.height ?? 0;
  let decoded: ImageRef | null = null;
  if (typeof source !== 'string') {
    width = source.width;
    height = source.height;
  } else if (width <= 0 || height <= 0) {
    // Some pickers (the web one, for example) can't report the size; decode to find it.
    decoded = await ImageManipulator.manipulate(source).renderAsync();
    width = decoded.width;
    height = decoded.height;
  }

  const context = ImageManipulator.manipulate(decoded ?? source);
  const size = resize(width, height);
  if (size) context.resize(size);
  const ref = await context.renderAsync();
  context.release();
  decoded?.release();

  const saved = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
  if (!saved.base64) throw new Error('Could not read the resized photo.');
  return { ref, base64: saved.base64, width: saved.width, height: saved.height };
}

async function uploadJpeg(bucket: ImageBucket | 'chat-media', path: string, base64: string) {
  const { error } = await supabase.storage.from(bucket).upload(path, base64ToArrayBuffer(base64), {
    contentType: 'image/jpeg',
    // Paths are random and never reused, so the file at a path never changes.
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw error;
}

/** Resizes an image to fit `maxSize` and uploads it to `<userId>/<uuid>.jpg`. */
export async function uploadImage(
  bucket: ImageBucket,
  userId: string,
  image: LocalImage,
  maxSize: number,
): Promise<UploadedImage> {
  const rendered = await renderJpeg(image.uri, (w, h) => fitWithin(w, h, maxSize), image);
  rendered.ref.release();
  const path = `${userId}/${randomUUID()}.jpg`;
  await uploadJpeg(bucket, path, rendered.base64);
  return { path, width: rendered.width, height: rendered.height };
}

/** A listing photo: a full-size image plus a small thumbnail for cards. */
export async function uploadListingPhoto(
  userId: string,
  image: LocalImage,
): Promise<UploadedImage & { thumbPath: string }> {
  const full = await renderJpeg(image.uri, (w, h) => fitWithin(w, h, FULL_SIZE), image);
  try {
    const thumb = await renderJpeg(full.ref, (w, h) => fillAtLeast(w, h, THUMB_SIZE));
    thumb.ref.release();
    const id = randomUUID();
    const path = `${userId}/${id}.jpg`;
    const thumbPath = `${userId}/${id}_thumb.jpg`;
    await uploadJpeg('listing-media', path, full.base64);
    await uploadJpeg('listing-media', thumbPath, thumb.base64);
    return { path, thumbPath, width: full.width, height: full.height };
  } finally {
    full.ref.release();
  }
}

/**
 * A photo sent in a chat. It goes to the private `chat-media` bucket under
 * `<conversation id>/<user id>/`, which only the two people in the conversation can read.
 */
export async function uploadChatPhoto(
  conversationId: string,
  userId: string,
  image: LocalImage,
): Promise<UploadedImage> {
  const rendered = await renderJpeg(image.uri, (w, h) => fitWithin(w, h, FULL_SIZE), image);
  rendered.ref.release();
  const path = `${conversationId}/${userId}/${randomUUID()}.jpg`;
  await uploadJpeg('chat-media', path, rendered.base64);
  return { path, width: rendered.width, height: rendered.height };
}

/** Deletes files the app no longer uses. Best effort: a leftover file is harmless. */
export async function removeImages(bucket: ImageBucket, paths: string[]) {
  if (paths.length === 0) return;
  await supabase.storage
    .from(bucket)
    .remove(paths)
    .catch(() => undefined);
}
