import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

import { sessionStorage } from '../session-storage';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => {
      if (!/^[A-Za-z0-9._-]+$/.test(key)) throw new Error(`Invalid SecureStore key: ${key}`);
      store.set(key, value);
    }),
    deleteItemAsync: jest.fn(async (key: string) => {
      store.delete(key);
    }),
  };
});

jest.mock('expo-crypto', () => ({
  getRandomBytes: (length: number) => globalThis.crypto.getRandomValues(new Uint8Array(length)),
}));

const KEY = 'sb-127-auth-token';
const SESSION = JSON.stringify({
  access_token: 'header.payload.signature',
  refresh_token: 'r3fr3sh',
  user: { email: 'riley@college.harvard.edu', name: 'Zoë Ñúñez 🎓' },
});

beforeEach(async () => {
  await AsyncStorage.clear();
  await sessionStorage.removeItem(KEY);
});

describe('sessionStorage', () => {
  it('reads back what it wrote', async () => {
    await sessionStorage.setItem(KEY, SESSION);
    await expect(sessionStorage.getItem(KEY)).resolves.toBe(SESSION);
  });

  it('never writes the session in plain text', async () => {
    await sessionStorage.setItem(KEY, SESSION);
    const stored = await AsyncStorage.getItem(KEY);
    expect(stored).toMatch(/^[0-9a-f]+$/);
    expect(stored).not.toContain('refresh_token');
  });

  it('uses a fresh key for every write', async () => {
    await sessionStorage.setItem(KEY, SESSION);
    const firstKey = await SecureStore.getItemAsync(KEY);
    await sessionStorage.setItem(KEY, SESSION);
    const secondKey = await SecureStore.getItemAsync(KEY);
    expect(firstKey).toMatch(/^[0-9a-f]{64}$/);
    expect(secondKey).not.toBe(firstKey);
    await expect(sessionStorage.getItem(KEY)).resolves.toBe(SESSION);
  });

  it('turns storage keys into valid SecureStore keys', async () => {
    await sessionStorage.setItem('sb:auth/token', SESSION);
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('sb_auth_token', expect.any(String));
    await expect(sessionStorage.getItem('sb:auth/token')).resolves.toBe(SESSION);
  });

  it('returns null when nothing is stored or the key is gone', async () => {
    await expect(sessionStorage.getItem(KEY)).resolves.toBeNull();
    await sessionStorage.setItem(KEY, SESSION);
    await SecureStore.deleteItemAsync(KEY);
    await expect(sessionStorage.getItem(KEY)).resolves.toBeNull();
  });

  it('removes both the ciphertext and the key', async () => {
    await sessionStorage.setItem(KEY, SESSION);
    await sessionStorage.removeItem(KEY);
    await expect(AsyncStorage.getItem(KEY)).resolves.toBeNull();
    await expect(SecureStore.getItemAsync(KEY)).resolves.toBeNull();
  });

  it('keeps overlapping writes in order', async () => {
    // Make the first write's key slow to save, so unqueued writes would interleave.
    jest.mocked(SecureStore.setItemAsync).mockImplementationOnce(async (key, value) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return SecureStore.setItemAsync(key, value);
    });
    await Promise.all([
      sessionStorage.setItem(KEY, JSON.stringify({ n: 1 })),
      sessionStorage.setItem(KEY, JSON.stringify({ n: 2 })),
    ]);
    await expect(sessionStorage.getItem(KEY)).resolves.toBe('{"n":2}');
  });
});
