/**
 * Account deletion as the account and jobs functions do it, with the service role. The
 * database part (public.delete_account_data) comes first; then the student's photos go,
 * and last their sign-in. Every step is safe to repeat.
 */
export type AccountStore = {
  /**
   * Deletes the student's listings, shop and the rest, and anonymizes their profile.
   * Throws a DatabaseError (22023) saying why when something stops it, such as an order
   * in progress. Does nothing if it already ran.
   */
  deleteAccountData(userId: string): Promise<void>;
  /** Deletes the photos in the student's folders and returns how many there were. */
  deleteFiles(userId: string): Promise<number>;
  /** Deletes their sign-in: Supabase Auth forgets the email and ends every session. */
  deleteSignIn(userId: string): Promise<void>;
  /** Deletions whose database part ran but that never got to the end. */
  unfinishedDeletions(): Promise<string[]>;
};

export type DeletionSummary = { done: number; failed: { user_id: string; error: string }[] };

/** The steps after the database part. If the photos can't go, the sign-in stays for now. */
export async function finishAccountDeletion(userId: string, accounts: AccountStore) {
  await accounts.deleteFiles(userId);
  await accounts.deleteSignIn(userId);
}

/** Finishes deletions that stopped halfway. The jobs function runs this. */
export async function finishUnfinishedDeletions(accounts: AccountStore): Promise<DeletionSummary> {
  const summary: DeletionSummary = { done: 0, failed: [] };
  for (const userId of await accounts.unfinishedDeletions()) {
    try {
      await finishAccountDeletion(userId, accounts);
      summary.done += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Finishing the deletion of account ${userId} failed: ${message}`);
      summary.failed.push({ user_id: userId, error: message });
    }
  }
  return summary;
}
