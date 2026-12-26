import { supabase } from '@/lib/supabase';

export type Attention = {
  open_reports: number;
  flagged_listings: number;
  open_disputes: number;
  held_handoffs: number;
};

/** What staff_metrics returns: one period's totals, each day, and the queues' sizes. */
export type Metrics = {
  days: number;
  from: string;
  to: string;
  time_zone: string;
  totals: {
    orders: number;
    gross_sales_cents: number;
    buyer_fees_cents: number;
    promo_fees_cents: number;
    take_rate: number;
    refunded_orders: number;
    refunds_cents: number;
    new_users: number;
    active_listings: number;
  };
  daily: { day: string; orders: number; gross_sales_cents: number }[];
  attention: Attention;
};

export async function fetchMetrics(campusId: string | null, days: number): Promise<Metrics> {
  const { data, error } = await supabase().rpc('staff_metrics', {
    ...(campusId ? { p_campus_id: campusId } : {}),
    p_days: days,
  });
  if (error) throw error;
  return data as unknown as Metrics;
}
