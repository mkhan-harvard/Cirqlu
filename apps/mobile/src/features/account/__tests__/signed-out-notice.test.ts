import { describe, expect, it } from '@jest/globals';
import { act, renderHook } from '@testing-library/react-native';

import { setSignedOutNotice, useSignedOutNotice } from '../signed-out-notice';

describe('useSignedOutNotice', () => {
  it('shows the message set at sign-out until it is dismissed', async () => {
    const { result } = await renderHook(() => useSignedOutNotice());
    expect(result.current[0]).toBeNull();

    await act(() => setSignedOutNotice('Your account was deleted.'));
    expect(result.current[0]).toBe('Your account was deleted.');

    await act(() => result.current[1]());
    expect(result.current[0]).toBeNull();
  });
});
