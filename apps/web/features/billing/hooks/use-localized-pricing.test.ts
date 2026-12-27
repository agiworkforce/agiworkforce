import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const read = vi.hoisted(() => vi.fn());
vi.mock('../services/localized-pricing', () => ({ readLocalizedPricing: read }));

import { RECHECK_INTERVAL_MS } from './use-recheck-while';
import { useLocalizedPricing } from './use-localized-pricing';

beforeEach(() => {
  vi.useFakeTimers();
  read.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useLocalizedPricing', () => {
  it('reads the prices again by itself after a failure, then stops', async () => {
    read.mockRejectedValueOnce(new Error('HTTP 503')).mockResolvedValue({ plans: {} });
    const { result } = renderHook(() => useLocalizedPricing());
    await act(async () => undefined);
    expect(result.current.pricingStatus).toBe('error');

    await act(async () => vi.advanceTimersByTimeAsync(RECHECK_INTERVAL_MS));
    expect(result.current.pricingStatus).toBe('ready');

    await act(async () => vi.advanceTimersByTimeAsync(RECHECK_INTERVAL_MS * 4));
    expect(read).toHaveBeenCalledTimes(2);
  });
});
