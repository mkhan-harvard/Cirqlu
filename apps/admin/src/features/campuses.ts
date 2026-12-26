import type { Tables } from '@cirqlu/shared';

import { supabase } from '@/lib/supabase';

export type Campus = Tables<'campuses'>;
export type FeeSchedule = Tables<'fee_schedules'>;

export async function fetchCampuses(): Promise<Campus[]> {
  const { data, error } = await supabase().from('campuses').select('*').order('name');
  if (error) throw error;
  return data;
}

/** Each campus's fee schedule in effect now: the newest one that has started. */
export async function fetchCurrentFees(): Promise<Map<string, FeeSchedule>> {
  const { data, error } = await supabase()
    .from('fee_schedules')
    .select('*')
    .lte('effective_from', new Date().toISOString())
    .order('effective_from', { ascending: false });
  if (error) throw error;
  const current = new Map<string, FeeSchedule>();
  for (const row of data) if (!current.has(row.campus_id)) current.set(row.campus_id, row);
  return current;
}

export type CampusInput = {
  id: string | null;
  name: string;
  slug: string;
  emailDomains: string[];
  timezone: string;
  isActive: boolean;
};

export async function saveCampus(input: CampusInput): Promise<string> {
  const { data, error } = await supabase().rpc('admin_save_campus', {
    // A new campus has no id yet; the function creates one.
    p_campus_id: input.id as string,
    p_name: input.name,
    p_slug: input.slug,
    p_email_domains: input.emailDomains,
    p_timezone: input.timezone,
    p_is_active: input.isActive,
  });
  if (error) throw error;
  return data;
}

export type FeeInput = {
  campusId: string;
  buyerFeeBps: number;
  buyerFeeFixedCents: number;
  promoFeeBps: number;
  protectionHours: number;
};

export async function setFees(input: FeeInput): Promise<void> {
  const { error } = await supabase().rpc('admin_set_fees', {
    p_campus_id: input.campusId,
    p_buyer_fee_bps: input.buyerFeeBps,
    p_buyer_fee_fixed_cents: input.buyerFeeFixedCents,
    p_promo_fee_bps: input.promoFeeBps,
    p_protection_hours: input.protectionHours,
  });
  if (error) throw error;
}
