import * as ImagePicker from 'expo-image-picker';

import type { LocalImage } from './images';

function toLocal(assets: ImagePicker.ImagePickerAsset[]): LocalImage[] {
  return assets.map((asset) => ({ uri: asset.uri, width: asset.width, height: asset.height }));
}

/** Opens the photo library. Returns up to `limit` photos, or [] if cancelled. */
export async function pickPhotos(limit: number): Promise<LocalImage[]> {
  if (limit <= 0) return [];
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    orderedSelection: true,
    quality: 1,
  });
  return result.canceled ? [] : toLocal(result.assets).slice(0, limit);
}

/** Opens the photo library for one photo, cropped to a square (avatars, shop logos). */
export async function pickSquarePhoto(): Promise<LocalImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });
  return result.canceled ? null : (toLocal(result.assets)[0] ?? null);
}

/** Opens the photo library for one photo, uncropped (shop banners). */
export async function pickPhoto(): Promise<LocalImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  return result.canceled ? null : (toLocal(result.assets)[0] ?? null);
}

/**
 * Opens the camera. Returns null if cancelled.
 * Throws a readable error when the person has turned off camera access.
 */
export async function takePhoto(): Promise<LocalImage | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new Error('Allow camera access for Cirqlu in Settings to take photos.');
  }
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  return result.canceled ? null : (toLocal(result.assets)[0] ?? null);
}
