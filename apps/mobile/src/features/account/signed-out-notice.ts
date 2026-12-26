import { useCallback, useSyncExternalStore } from 'react';

// A message for the sign-in screen after the app signs someone out on purpose, such as
// "Your account was deleted." Kept in memory only: it's for the next screen, not for later.
let notice: string | null = null;
const listeners = new Set<() => void>();

export function setSignedOutNotice(message: string | null) {
  notice = message;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The message, if there is one, and a function to dismiss it. */
export function useSignedOutNotice(): [string | null, () => void] {
  const current = useSyncExternalStore(subscribe, () => notice);
  const dismiss = useCallback(() => setSignedOutNotice(null), []);
  return [current, dismiss];
}
