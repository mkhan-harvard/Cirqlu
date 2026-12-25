import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { adminClient } from './env';
import { signUpStudent, type Student } from './students';

// A tiny valid JPEG (1x1 pixel).
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
  'base64',
);

let seller: Student;
let classmate: Student;
let outsider: Student;
const uploaded: string[] = [];

beforeAll(async () => {
  [seller, classmate, outsider] = await Promise.all([
    signUpStudent('college.harvard.edu', 'Storage Seller'),
    signUpStudent('college.harvard.edu', 'Storage Classmate'),
    signUpStudent('demo.edu', 'Storage Outsider'),
  ]);
}, 60_000);

afterAll(async () => {
  const admin = adminClient();
  if (uploaded.length > 0) await admin.storage.from('listing-media').remove(uploaded);
  for (const student of [seller, classmate, outsider]) {
    if (student) await admin.auth.admin.deleteUser(student.userId);
  }
});

async function upload(student: Student, path: string, body: Buffer, contentType = 'image/jpeg') {
  const result = await student.client.storage
    .from('listing-media')
    .upload(path, body, { contentType, upsert: false });
  if (!result.error) uploaded.push(path);
  return result;
}

describe('photo uploads', () => {
  it('lets a student upload into their own folder, served at a public URL', async () => {
    const path = `${seller.userId}/${randomUUID()}.jpg`;
    const { error } = await upload(seller, path, JPEG);
    expect(error).toBeNull();

    const url = seller.client.storage.from('listing-media').getPublicUrl(path).data.publicUrl;
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect(Buffer.from(await response.arrayBuffer()).equals(JPEG)).toBe(true);
  });

  it("refuses uploads into another student's folder", async () => {
    const { error } = await upload(classmate, `${seller.userId}/${randomUUID()}.jpg`, JPEG);
    expect(error?.message).toMatch(/row-level security/i);
  });

  it('refuses files that are not images, and images over 5 MB', async () => {
    const text = await upload(
      seller,
      `${seller.userId}/${randomUUID()}.txt`,
      Buffer.from('hi'),
      'text/plain',
    );
    expect(text.error?.message).toMatch(/mime type/i);

    const huge = await upload(
      seller,
      `${seller.userId}/${randomUUID()}.jpg`,
      Buffer.alloc(5 * 1024 * 1024 + 1),
    );
    expect(huge.error?.message).toMatch(/size/i);
  });

  it('lets only the owner delete a file', async () => {
    const path = `${seller.userId}/${randomUUID()}.jpg`;
    expect((await upload(seller, path, JPEG)).error).toBeNull();

    // Storage reports success but removes nothing the caller may not delete.
    const { data: notRemoved } = await classmate.client.storage
      .from('listing-media')
      .remove([path]);
    expect(notRemoved).toEqual([]);

    const { data: removed, error } = await seller.client.storage
      .from('listing-media')
      .remove([path]);
    expect(error).toBeNull();
    expect(removed?.map((file) => file.name)).toEqual([path]);
  });
});

describe('a listing with photos, through the API', () => {
  it('goes live with its cover photo and is visible only on its campus', async () => {
    const { data: category } = await seller.client
      .from('categories')
      .select('id')
      .eq('slug', 'furniture')
      .single();

    const { data: listing, error: insertError } = await seller.client
      .from('listings')
      .insert({
        kind: 'item',
        category_id: category!.id,
        title: `Integration futon ${randomUUID().slice(0, 6)}`,
        price_cents: 4000,
        condition: 'good',
        status: 'draft',
      })
      .select('id, seller_id, campus_id, status')
      .single();
    expect(insertError).toBeNull();
    expect(listing).toMatchObject({ seller_id: seller.userId, status: 'draft' });

    const id = randomUUID();
    const path = `${seller.userId}/${id}.jpg`;
    const thumbPath = `${seller.userId}/${id}_thumb.jpg`;
    expect((await upload(seller, path, JPEG)).error).toBeNull();
    expect((await upload(seller, thumbPath, JPEG)).error).toBeNull();

    const { error: mediaError } = await seller.client.from('listing_media').insert({
      listing_id: listing!.id,
      path,
      thumb_path: thumbPath,
      width: 1,
      height: 1,
      position: 0,
    });
    expect(mediaError).toBeNull();

    const { data: live, error: publishError } = await seller.client
      .from('listings')
      .update({ status: 'active' })
      .eq('id', listing!.id)
      .select('status, photo_count, cover_thumb_path, published_at')
      .single();
    expect(publishError).toBeNull();
    expect(live).toMatchObject({ status: 'active', photo_count: 1, cover_thumb_path: thumbPath });
    expect(live!.published_at).toBeTruthy();

    const { data: classmateView } = await classmate.client
      .from('listings')
      .select('id, media:listing_media(path)')
      .eq('id', listing!.id)
      .maybeSingle();
    expect(classmateView?.media).toEqual([{ path }]);

    const { data: outsiderView } = await outsider.client
      .from('listings')
      .select('id')
      .eq('id', listing!.id)
      .maybeSingle();
    expect(outsiderView).toBeNull();
  });
});
