import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
type OriginalModule1 = typeof import('../../../api/cloudAccountSettings');

const mocks = vi.hoisted(() => ({ getCloudPreferenceNamespace: vi.fn() }));

vi.mock('../../../api/cloudAccountSettings', async (importOriginal) => ({
  ...(await importOriginal<OriginalModule1>()),
  getCloudPreferenceNamespace: mocks.getCloudPreferenceNamespace,
}));

import { useShowModelName } from '../useShowModelName';

beforeEach(() => {
  mocks.getCloudPreferenceNamespace.mockReset();
});

describe('the desktop reply footer preference', () => {
  it('reads the account appearance choice', async () => {
    mocks.getCloudPreferenceNamespace.mockResolvedValue({ showModelName: true });

    const { result } = renderHook(() => useShowModelName(true, 'user-1', 1));

    await waitFor(() => expect(result.current).toBe(true));
    expect(mocks.getCloudPreferenceNamespace).toHaveBeenCalledWith('appearance');
  });

  it('keeps the model name hidden when the account document cannot be read', async () => {
    mocks.getCloudPreferenceNamespace.mockRejectedValue(new Error('offline'));

    const { result } = renderHook(() => useShowModelName(true, 'user-1', 1));

    await waitFor(() => expect(mocks.getCloudPreferenceNamespace).toHaveBeenCalled());
    expect(result.current).toBe(false);
  });

  it('reads nothing and keeps it hidden without a signed-in Managed Cloud account', () => {
    const { result } = renderHook(() => useShowModelName(false, null, null));

    expect(mocks.getCloudPreferenceNamespace).not.toHaveBeenCalled();
    expect(result.current).toBe(false);
  });
});
