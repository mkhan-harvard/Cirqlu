import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Reads the local stack's URLs and keys from `supabase status` so no keys live in the repo.
 * Fails fast with a clear message when the stack isn't running.
 */
export default function setup(): void {
  const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
  let output: string;
  try {
    output = execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    throw new Error('Local Supabase is not running. Start it with `pnpm db:start`.');
  }
  const json = output.slice(output.indexOf('{'), output.lastIndexOf('}') + 1);
  const status = JSON.parse(json) as Record<string, string>;
  for (const key of ['API_URL', 'PUBLISHABLE_KEY', 'SECRET_KEY', 'MAILPIT_URL']) {
    if (!status[key]) throw new Error(`supabase status did not report ${key}`);
    process.env[`SUPABASE_${key}`] = status[key];
  }
}
