import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

// eslint-disable-next-line import/first
import { createActivityQueue, MAX_BATCH } from '../activity';

type Send = (seen: string[], opened: string[]) => Promise<void>;

describe('createActivityQueue', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends views and opens together after a pause, once each', async () => {
    const send = jest.fn<Send>().mockResolvedValue(undefined);
    const queue = createActivityQueue(send, 3000);
    queue.seen('a');
    queue.seen('b');
    queue.seen('a');
    queue.opened('a');

    await jest.advanceTimersByTimeAsync(2999);
    expect(send).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(['a', 'b'], ['a']);

    // Nothing left: no second call.
    await jest.advanceTimersByTimeAsync(10_000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('sends at once when a batch is full, and splits what the database would refuse', async () => {
    const send = jest.fn<Send>().mockResolvedValue(undefined);
    const queue = createActivityQueue(send, 3000);
    const ids = Array.from({ length: MAX_BATCH + 5 }, (_, index) => `listing-${index}`);
    for (const id of ids.slice(0, MAX_BATCH - 1)) queue.seen(id);
    expect(send).not.toHaveBeenCalled();

    queue.seen(ids[MAX_BATCH - 1]!);
    await jest.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]![0]).toHaveLength(MAX_BATCH);

    for (const id of ids.slice(MAX_BATCH)) queue.seen(id);
    await queue.flush();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]![0]).toEqual(ids.slice(MAX_BATCH));
  });

  it('drops a batch that fails instead of retrying it', async () => {
    const send = jest.fn<Send>().mockRejectedValueOnce(new Error('offline'));
    send.mockResolvedValue(undefined);
    const queue = createActivityQueue(send, 3000);
    queue.opened('a');
    await queue.flush();
    queue.opened('b');
    await queue.flush();
    expect(send.mock.calls).toEqual([
      [[], ['a']],
      [[], ['b']],
    ]);
  });
});
