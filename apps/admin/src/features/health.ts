import { supabase } from '@/lib/supabase';

export type AlertSeverity = 'critical' | 'warning';

/** An open alert from the health checks (private.health_checks). */
export type HealthAlert = {
  key: string;
  severity: AlertSeverity;
  title: string;
  detail: string;
  items: number;
  opened_at: string;
  notified_at: string | null;
};

/** What staff_alerts returns: open alerts, critical first, and when the checks last ran. */
export type Health = { checked_at: string | null; alerts: HealthAlert[] };

/** pg_cron runs the checks every 5 minutes, so 15 minutes without a run means they stopped. */
export const STALE_AFTER_MS = 15 * 60_000;

export async function fetchHealth(): Promise<Health> {
  const { data, error } = await supabase().rpc('staff_alerts');
  if (error) throw error;
  return data as unknown as Health;
}

/** True when the checks have never run, or not for 15 minutes. */
export function checksStopped(checkedAt: string | null, now: number = Date.now()): boolean {
  return checkedAt === null || now - Date.parse(checkedAt) > STALE_AFTER_MS;
}
