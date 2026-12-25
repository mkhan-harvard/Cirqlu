import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/providers/auth-provider';

export const MAX_RECENT_SEARCHES = 8;

/** Puts a search first, without repeats (ignoring case), keeping the newest few. */
export function addRecentSearch(list: readonly string[], query: string): string[] {
  const search = query.trim();
  if (!search) return [...list];
  const rest = list.filter((item) => item.toLowerCase() !== search.toLowerCase());
  return [search, ...rest].slice(0, MAX_RECENT_SEARCHES);
}

function parse(raw: string | null): string[] {
  try {
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

/** The signed-in student's recent searches, kept on this device. */
export function useRecentSearches() {
  const { session } = useAuth();
  const key = `cirqlu.recent-searches.${session?.user.id ?? 'signed-out'}`;
  const [items, setItems] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(key)
      .then((raw) => {
        if (active) setItems(parse(raw));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [key]);

  const save = useCallback(
    (next: string[]) => {
      setItems(next);
      void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => undefined);
    },
    [key],
  );

  const add = useCallback(
    (query: string) => {
      setItems((current) => {
        const next = addRecentSearch(current, query);
        void AsyncStorage.setItem(key, JSON.stringify(next)).catch(() => undefined);
        return next;
      });
    },
    [key],
  );

  const clear = useCallback(() => save([]), [save]);

  return { items, add, clear };
}
