/**
 * The console's settings, from NEXT_PUBLIC_* variables (see .env.example). Next.js writes
 * their values into the build, so they must be read as literal `process.env.NAME`.
 */
function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env.local.`);
  return value;
}

export const env = {
  get supabaseUrl() {
    return required('NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL);
  },
  get supabaseKey() {
    return required(
      'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    );
  },
  /** Where the Edge Functions are: <supabase url>/functions/v1 unless set. */
  get functionsUrl() {
    return (
      process.env.NEXT_PUBLIC_FUNCTIONS_URL ||
      `${required('NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL)}/functions/v1`
    ).replace(/\/$/, '');
  },
};
