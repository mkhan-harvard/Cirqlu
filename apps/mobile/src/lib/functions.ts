import { env } from './env';
import { supabase } from './supabase';

/**
 * An error whose message Cirqlu wrote for the student: an Edge Function's answer, or a
 * payment the phone couldn't take. friendlyError shows its message as it is.
 */
export class AppError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AppError';
    this.status = status;
  }
}

/** POSTs to one of Cirqlu's Edge Functions with the student's access token. */
export async function callFunction<T>(name: string, path: string, body: object = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AppError('Sign in again to continue.', 401);
  const response = await fetch(`${env.functionsUrl}/${name}/${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: env.supabaseKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const json = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !json) {
    throw new AppError(json?.error ?? 'Something went wrong. Try again.', response.status);
  }
  return json;
}
