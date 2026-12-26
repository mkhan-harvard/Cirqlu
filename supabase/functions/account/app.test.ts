import { describe, expect, it, vi } from 'vitest';

import { DatabaseError } from '../_shared/order-store.ts';
import { BUYER, stubAccounts } from '../_shared/test-stubs.ts';
import { createAccountApp } from './app.ts';

function setup(accounts = stubAccounts()) {
  const app = createAccountApp({
    accounts,
    authenticate: async (token) => (token === 'buyer-token' ? { id: BUYER } : null),
  });
  const remove = (token: string | null = 'buyer-token') =>
    app.request('/account/delete', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  return { app, accounts, remove };
}

describe('account deletion', () => {
  it('asks for a valid access token', async () => {
    const { remove, accounts } = setup();
    for (const token of [null, 'expired-token']) {
      const response = await remove(token);
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: 'Sign in again to continue.' });
    }
    expect(accounts.deleteAccountData).not.toHaveBeenCalled();
  });

  it('deletes the data, then the photos, then the sign-in', async () => {
    const { remove, accounts } = setup();
    const steps: string[] = [];
    accounts.deleteAccountData.mockImplementation(async () => void steps.push('data'));
    accounts.deleteFiles.mockImplementation(async () => (steps.push('files'), 4));
    accounts.deleteSignIn.mockImplementation(async () => void steps.push('sign-in'));

    const response = await remove();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deleted: true });
    expect(steps).toEqual(['data', 'files', 'sign-in']);
    expect(accounts.deleteSignIn).toHaveBeenCalledWith(BUYER);
  });

  it('says what stops the deletion, and deletes nothing', async () => {
    const { remove, accounts } = setup();
    accounts.deleteAccountData.mockRejectedValue(
      new DatabaseError('You have an order in progress. Finish or cancel it first.', '22023'),
    );
    const response = await remove();
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: 'You have an order in progress. Finish or cancel it first.',
    });
    expect(accounts.deleteFiles).not.toHaveBeenCalled();
    expect(accounts.deleteSignIn).not.toHaveBeenCalled();
  });

  it('keeps the sign-in when the photos fail, so the request can be sent again', async () => {
    const { remove, accounts } = setup();
    accounts.deleteFiles.mockRejectedValueOnce(new Error('storage is down'));
    vi.spyOn(console, 'error').mockImplementation(() => {});

    const failed = await remove();
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ error: 'Something went wrong. Try again.' });
    expect(accounts.deleteSignIn).not.toHaveBeenCalled();

    const retried = await remove();
    expect(retried.status).toBe(200);
    expect(accounts.deleteAccountData).toHaveBeenCalledTimes(2);
    expect(accounts.deleteSignIn).toHaveBeenCalledTimes(1);
  });
});
