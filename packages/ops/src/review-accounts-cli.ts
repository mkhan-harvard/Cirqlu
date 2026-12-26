// Sets up the account App Store and Google Play reviewers sign in with. From the repo root:
//
//   SUPABASE_URL=https://<project-ref>.supabase.co \
//   SUPABASE_SECRET_KEY=<secret key: Project settings > API keys> \
//   REVIEW_ACCOUNT_EMAIL=appreview@yourdomain.com \
//   REVIEW_ACCOUNT_PASSWORD=<a long random password> \
//   pnpm --filter @cirqlu/ops review-accounts
//
// Then put the email and password in App Store Connect (App Review Information) and Play
// Console (App access). Run it again before each review, and whenever a reviewer may have
// deleted the account. docs/launch/app-review.md has the details.
import { createClient } from '@supabase/supabase-js';

import type { Database } from '@cirqlu/shared';

import { setUpReviewAccounts } from './review-accounts.ts';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`Set ${name}. See the top of packages/ops/src/review-accounts-cli.ts.`);
    process.exit(1);
  }
  return value;
}

const url = required('SUPABASE_URL');
const secretKey = required('SUPABASE_SECRET_KEY');
const email = required('REVIEW_ACCOUNT_EMAIL');
const password = required('REVIEW_ACCOUNT_PASSWORD');

const admin = createClient<Database>(url, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

try {
  const result = await setUpReviewAccounts(admin, { email, password });
  const status = (created: boolean) => (created ? 'created' : 'updated');
  console.log(`Review campus: ${result.campusId} (closed to sign-ups)`);
  console.log(`Review account: ${result.reviewer.email} (${status(result.reviewer.created)})`);
  for (const seller of result.sellers) {
    console.log(`Demo seller: ${seller.email} (${status(seller.created)})`);
  }
  console.log(`Demo listings posted: ${result.listingsCreated}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
