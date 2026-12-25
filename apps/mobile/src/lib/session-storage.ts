import AsyncStorage from '@react-native-async-storage/async-storage';
import aesjs from 'aes-js';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/**
 * Stores the Supabase session encrypted at rest on iOS and Android.
 *
 * The session is too large for the Keychain/Keystore (SecureStore caps values at ~2 KB),
 * so it is encrypted with a fresh 256-bit AES key on every write. The key lives in
 * SecureStore and the ciphertext in AsyncStorage. A new key per write means the CTR
 * counter is never reused with the same key.
 *
 * Writes to the same key are queued so two overlapping writes can't leave the key from
 * one next to the ciphertext of the other.
 */
export const sessionStorage = {
  getItem(key: string): Promise<string | null> {
    return queued(key, async () => {
      const ciphertext = await AsyncStorage.getItem(key);
      if (!ciphertext) return null;
      const keyHex = await SecureStore.getItemAsync(storeKey(key));
      if (!keyHex) return null;
      try {
        const cipher = new aesjs.ModeOfOperation.ctr(
          aesjs.utils.hex.toBytes(keyHex),
          new aesjs.Counter(1),
        );
        return utf8Decode(cipher.decrypt(aesjs.utils.hex.toBytes(ciphertext)));
      } catch {
        // Unreadable (e.g. the key was restored without its ciphertext): treat as signed out.
        return null;
      }
    });
  },

  setItem(key: string, value: string): Promise<void> {
    return queued(key, async () => {
      const encryptionKey = getRandomBytes(32);
      const cipher = new aesjs.ModeOfOperation.ctr(encryptionKey, new aesjs.Counter(1));
      const ciphertext = cipher.encrypt(aesjs.utils.utf8.toBytes(value));
      await SecureStore.setItemAsync(storeKey(key), aesjs.utils.hex.fromBytes(encryptionKey));
      await AsyncStorage.setItem(key, aesjs.utils.hex.fromBytes(ciphertext));
    });
  },

  removeItem(key: string): Promise<void> {
    return queued(key, async () => {
      await AsyncStorage.removeItem(key);
      await SecureStore.deleteItemAsync(storeKey(key));
    });
  },
};

const queues = new Map<string, Promise<unknown>>();

/** Runs storage operations on the same key one at a time, in call order. */
function queued<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.then(operation, operation);
  queues.set(
    key,
    next.catch(() => undefined),
  );
  return next;
}

/** SecureStore keys may only contain letters, digits, ".", "-" and "_". */
function storeKey(key: string): string {
  return key.replace(/[^A-Za-z0-9._-]/g, '_');
}

/**
 * UTF-8 bytes to a string. aes-js's own decoder mangles 4-byte sequences such as emoji,
 * and this avoids relying on TextDecoder being present in the JS engine.
 */
function utf8Decode(bytes: Uint8Array): string {
  let encoded = '';
  for (const byte of bytes) encoded += `%${byte.toString(16).padStart(2, '0')}`;
  return decodeURIComponent(encoded);
}
