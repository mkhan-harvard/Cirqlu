import { randomUUID } from 'node:crypto';

import type { RealtimeChannel } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { deliverPushes, type SendBatch } from '@cirqlu/functions/push-delivery';
import { supabasePushStore } from '@cirqlu/functions/supabase-push-store';

import { adminClient, publicClient } from './env';
import { JPEG, postItem } from './fixtures';
import { signUpStudent, type Student } from './students';

type Broadcast = { event: string; payload: Record<string, unknown> };
type Listener = { channel: RealtimeChannel; received: Broadcast[]; status: string };

let seller: Student;
let buyer: Student;
let classmate: Student;
let outsider: Student;
let listingId: string;
let conversationId: string;
const listingPaths: string[] = [];
const chatPaths: string[] = [];

beforeAll(async () => {
  [seller, buyer, classmate, outsider] = await Promise.all([
    signUpStudent('college.harvard.edu', 'Chat Seller'),
    signUpStudent('college.harvard.edu', 'Chat Buyer'),
    signUpStudent('college.harvard.edu', 'Chat Classmate'),
    signUpStudent('demo.edu', 'Chat Outsider'),
  ]);
  const listing = await postItem(seller, {
    title: `Realtime desk lamp ${randomUUID().slice(0, 6)}`,
    priceCents: 2000,
  });
  listingId = listing.id;
  listingPaths.push(...listing.paths);

  const { data, error } = await buyer.client.rpc('start_conversation', { p_listing_id: listingId });
  if (error) throw error;
  conversationId = data;

  await warmUpRealtime();
}, 150_000);

/**
 * Right after the stack starts or the database is reset, Realtime takes a while to start
 * passing on broadcasts from the database. Wait for one (the buyer reading the chat) so the
 * tests below can expect delivery within seconds.
 */
async function warmUpRealtime() {
  const room = await listen(seller.client, `conversation:${conversationId}`);
  if (room.status !== 'SUBSCRIBED') throw new Error(`Realtime join failed: ${room.status}`);
  const deadline = Date.now() + 60_000;
  while (!room.received.some((message) => message.event === 'read')) {
    if (Date.now() > deadline) throw new Error('Realtime never delivered a broadcast');
    const { error } = await buyer.client.rpc('mark_read', { p_conversation_id: conversationId });
    if (error) throw error;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  await seller.client.removeChannel(room.channel);
}

afterAll(async () => {
  const admin = adminClient();
  for (const student of [seller, buyer, classmate, outsider]) {
    if (student) await student.client.removeAllChannels();
  }
  if (chatPaths.length > 0) await admin.storage.from('chat-media').remove(chatPaths);
  if (listingPaths.length > 0) await admin.storage.from('listing-media').remove(listingPaths);
  for (const student of [seller, buyer, classmate, outsider]) {
    if (student) await admin.auth.admin.deleteUser(student.userId);
  }
});

/** Joins a private channel and collects what is broadcast on it. */
async function listen(client: Student['client'], topic: string): Promise<Listener> {
  await client.realtime.setAuth();
  // A client keeps one channel per topic and hands back the joined one; start fresh.
  for (const existing of client.getChannels()) {
    if (existing.topic === `realtime:${topic}`) await client.removeChannel(existing);
  }
  const received: Broadcast[] = [];
  const channel = client.channel(topic, { config: { private: true } });
  channel.on('broadcast', { event: '*' }, (message) => {
    received.push({ event: message.event, payload: message.payload as Record<string, unknown> });
  });
  const status = await new Promise<string>((resolve) => {
    channel.subscribe((state) => resolve(state));
  });
  // A refused channel keeps retrying the join; stop it.
  if (status !== 'SUBSCRIBED') await client.removeChannel(channel);
  return { channel, received, status };
}

async function waitFor<T>(what: string, find: () => T | undefined, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = find();
    if (found !== undefined) return found;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

const broadcast = (
  listener: Listener,
  event: string,
  match: (payload: Record<string, unknown>) => boolean,
) =>
  waitFor(`a "${event}" broadcast`, () =>
    listener.received.find((message) => message.event === event && match(message.payload)),
  );

describe('realtime chat', () => {
  it('delivers a message to the other person as it is sent', async () => {
    const sellerRoom = await listen(seller.client, `conversation:${conversationId}`);
    const sellerInbox = await listen(seller.client, `user:${seller.userId}`);
    expect(sellerRoom.status).toBe('SUBSCRIBED');
    expect(sellerInbox.status).toBe('SUBSCRIBED');

    const body = `Is the lamp still available? ${randomUUID().slice(0, 4)}`;
    const { data: sent, error } = await buyer.client
      .from('messages')
      .insert({ conversation_id: conversationId, kind: 'text', body })
      .select('id, sender_id')
      .single();
    expect(error).toBeNull();
    expect(sent!.sender_id).toBe(buyer.userId);

    const live = await broadcast(sellerRoom, 'message', (payload) => payload.id === sent!.id);
    expect(live.payload).toMatchObject({ body, kind: 'text', sender_id: buyer.userId });
    await broadcast(sellerInbox, 'inbox', (payload) => payload.conversation_id === conversationId);
    await broadcast(sellerInbox, 'notification', (payload) => payload.kind === 'message');

    const { data: unread } = await seller.client.rpc('unread_counts');
    expect(unread).toEqual([{ conversations: 1, notifications: 0 }]);
  });

  it('negotiates an offer to acceptance, live on both sides', async () => {
    const sellerRoom = await listen(seller.client, `conversation:${conversationId}`);
    const buyerRoom = await listen(buyer.client, `conversation:${conversationId}`);

    const { data: offerId, error: offerError } = await buyer.client.rpc('make_offer', {
      p_conversation_id: conversationId,
      p_amount_cents: 1500,
    });
    expect(offerError).toBeNull();
    await broadcast(
      sellerRoom,
      'offer',
      (offer) => offer.id === offerId && offer.status === 'pending',
    );
    await broadcast(
      sellerRoom,
      'message',
      (message) => message.kind === 'offer' && message.offer_id === offerId,
    );

    const { data: counterId, error: counterError } = await seller.client.rpc('respond_to_offer', {
      p_offer_id: offerId!,
      p_action: 'counter',
      p_amount_cents: 1800,
    });
    expect(counterError).toBeNull();
    await broadcast(
      buyerRoom,
      'offer',
      (offer) => offer.id === offerId && offer.status === 'countered',
    );
    const counter = await broadcast(buyerRoom, 'offer', (offer) => offer.id === counterId);
    expect(counter.payload).toMatchObject({
      amount_cents: 1800,
      status: 'pending',
      created_by: seller.userId,
    });

    const { error: acceptError } = await buyer.client.rpc('respond_to_offer', {
      p_offer_id: counterId!,
      p_action: 'accept',
    });
    expect(acceptError).toBeNull();
    await broadcast(
      sellerRoom,
      'offer',
      (offer) => offer.id === counterId && offer.status === 'accepted',
    );
    const notice = await broadcast(sellerRoom, 'message', (message) => message.kind === 'system');
    expect(notice.payload.body).toBe('Offer accepted: $18');

    const { data: sellerNotifications } = await seller.client
      .from('notifications')
      .select('kind, title, body')
      .in('kind', ['offer_received', 'offer_accepted'])
      .order('created_at');
    expect(sellerNotifications).toEqual([
      {
        kind: 'offer_received',
        title: 'New offer',
        body: expect.stringMatching(/^Chat Buyer offered \$15 for Realtime desk lamp/),
      },
      {
        kind: 'offer_accepted',
        title: 'Offer accepted',
        body: expect.stringMatching(/^Chat Buyer accepted your \$18 offer for Realtime desk lamp/),
      },
    ]);
  });
});

describe('people outside the conversation', () => {
  it('cannot listen to it, even on the same campus', async () => {
    const anonymous = publicClient();
    const topics = [`conversation:${conversationId}`, `user:${seller.userId}`];
    // Realtime takes a few seconds to refuse a join and handles one join per connection at
    // a time, so try each client's topics in turn and the clients side by side.
    const statuses = await Promise.all(
      [classmate.client, outsider.client, anonymous].map(async (client) => {
        const results: string[] = [];
        for (const topic of topics) results.push((await listen(client, topic)).status);
        return results;
      }),
    );
    expect(statuses).toEqual(Array(3).fill(['CHANNEL_ERROR', 'CHANNEL_ERROR']));
  });

  it('cannot read or write it', async () => {
    const { data: conversation } = await classmate.client
      .from('conversations')
      .select('id')
      .eq('id', conversationId)
      .maybeSingle();
    expect(conversation).toBeNull();

    const { data: messages } = await classmate.client
      .from('messages')
      .select('id')
      .eq('conversation_id', conversationId);
    expect(messages).toEqual([]);

    const { error: insertError } = await classmate.client
      .from('messages')
      .insert({ conversation_id: conversationId, kind: 'text', body: 'Let me in' });
    expect(insertError?.message).toBe('Conversation not found.');

    const { error: offerError } = await classmate.client.rpc('make_offer', {
      p_conversation_id: conversationId,
      p_amount_cents: 100,
    });
    expect(offerError?.message).toBe('Conversation not found.');
  });
});

describe('chat photos', () => {
  it('are shared through signed URLs with the conversation only', async () => {
    const path = `${conversationId}/${buyer.userId}/${randomUUID()}.jpg`;
    const { error: uploadError } = await buyer.client.storage
      .from('chat-media')
      .upload(path, JPEG, { contentType: 'image/jpeg' });
    expect(uploadError).toBeNull();
    chatPaths.push(path);

    const { error: messageError } = await buyer.client.from('messages').insert({
      conversation_id: conversationId,
      kind: 'image',
      image_path: path,
      image_width: 1,
      image_height: 1,
    });
    expect(messageError).toBeNull();

    const { data: signed, error: signError } = await seller.client.storage
      .from('chat-media')
      .createSignedUrl(path, 60);
    expect(signError).toBeNull();
    const response = await fetch(signed!.signedUrl);
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer()).equals(JPEG)).toBe(true);

    const { data: publicUrl } = seller.client.storage.from('chat-media').getPublicUrl(path);
    expect((await fetch(publicUrl.publicUrl)).status).toBeGreaterThanOrEqual(400);

    for (const student of [classmate, outsider]) {
      const { data, error } = await student.client.storage
        .from('chat-media')
        .createSignedUrl(path, 60);
      expect(data).toBeNull();
      expect(error).not.toBeNull();
    }
  });

  it('can only be uploaded by participants, into their own folder', async () => {
    const intoSellerFolder = await buyer.client.storage
      .from('chat-media')
      .upload(`${conversationId}/${seller.userId}/${randomUUID()}.jpg`, JPEG, {
        contentType: 'image/jpeg',
      });
    expect(intoSellerFolder.error?.message).toMatch(/row-level security/i);

    const byClassmate = await classmate.client.storage
      .from('chat-media')
      .upload(`${conversationId}/${classmate.userId}/${randomUUID()}.jpg`, JPEG, {
        contentType: 'image/jpeg',
      });
    expect(byClassmate.error?.message).toMatch(/row-level security/i);
  });
});

describe('push notifications', () => {
  it('reach the devices of whoever the message is for, and dead devices are forgotten', async () => {
    const phone = `ExponentPushToken[it${randomUUID().replaceAll('-', '').slice(0, 20)}]`;
    const oldPhone = `ExponentPushToken[it${randomUUID().replaceAll('-', '').slice(0, 20)}]`;
    for (const token of [oldPhone, phone]) {
      const { error } = await seller.client.rpc('register_push_token', {
        p_token: token,
        p_platform: 'ios',
      });
      expect(error).toBeNull();
    }

    const body = `Can you do Friday? ${randomUUID().slice(0, 4)}`;
    const { error } = await buyer.client
      .from('messages')
      .insert({ conversation_id: conversationId, kind: 'text', body });
    expect(error).toBeNull();

    const { data: notification } = await seller.client
      .from('notifications')
      .select('id, kind, title, body, data')
      .eq('body', body)
      .single();
    expect(notification).toMatchObject({ kind: 'message', title: 'Chat Buyer' });

    const sent: Parameters<SendBatch>[0] = [];
    const send: SendBatch = async (messages) => {
      sent.push(...messages);
      return messages.map((message) =>
        message.to === oldPhone
          ? {
              status: 'error',
              message: 'not registered',
              details: { error: 'DeviceNotRegistered' },
            }
          : { status: 'ok', id: `ticket-${message.to}` },
      );
    };
    const admin = adminClient();
    const summary = await deliverPushes(supabasePushStore(admin), send, {
      ids: [notification!.id],
    });

    expect(summary).toEqual({ claimed: 1, sent: 1, skipped: 0, failed: 0, retry: 0 });
    expect(sent.map((message) => message.to).sort()).toEqual([oldPhone, phone].sort());
    expect(sent[0]).toMatchObject({
      title: 'Chat Buyer',
      body,
      channelId: 'messages',
      data: { conversation_id: conversationId, notification_id: notification!.id, kind: 'message' },
    });

    const { data: stored } = await admin
      .from('notifications')
      .select('push_status, push_attempts')
      .eq('id', notification!.id)
      .single();
    expect(stored).toEqual({ push_status: 'sent', push_attempts: 1 });

    const { data: tokens } = await admin
      .from('push_tokens')
      .select('token')
      .eq('user_id', seller.userId);
    expect(tokens).toEqual([{ token: phone }]);

    // A second run finds nothing left to send for it.
    const again = await deliverPushes(supabasePushStore(admin), send, { ids: [notification!.id] });
    expect(again.claimed).toBe(0);
  });

  it("can't be claimed by students", async () => {
    const { error } = await seller.client.rpc('claim_push_notifications', {});
    expect(error?.message).toMatch(/permission denied/i);
  });
});
