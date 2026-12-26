import { useSegments } from 'expo-router';
import { useEffect } from 'react';

import { identifyUser, screenName, trackScreen } from './analytics';
import { setMonitoringUser } from './monitoring';

/**
 * Names the signed-in account in analytics and error reports, by its id. Signing out
 * forgets it (see auth-provider).
 */
export function useTelemetryIdentity(
  profile: { id: string; campus_id: string | null } | undefined,
): void {
  const id = profile?.id;
  const campusId = profile?.campus_id ?? null;
  useEffect(() => {
    if (!id) return;
    identifyUser(id, campusId);
    setMonitoringUser({ id, campusId });
  }, [id, campusId]);
}

/** Records each screen a person opens, by its route. */
export function useScreenTracking(): void {
  const name = screenName(useSegments());
  useEffect(() => {
    trackScreen(name);
  }, [name]);
}
