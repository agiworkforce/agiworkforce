import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';

const mockRefreshTier = jest.fn<Promise<boolean>, []>();

jest.mock('@/src/features/billing/store', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useTierStore: create(() => ({
      lastRefreshedAt: null,
      capabilityHandshakeReceived: false,
      isRefreshing: false,
      refreshTier: () => mockRefreshTier(),
    })),
  };
});

import { useTierStore } from '@/src/features/billing/store';
import { usePlanLoadUntilKnown } from '@/src/features/model-picker/planLoad';

const FIRST_DELAY_MS = 2_000;
const SECOND_DELAY_MS = 5_000;
const LONGEST_DELAY_MS = 60_000;

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

function answersWithPlan() {
  mockRefreshTier.mockImplementation(async () => {
    useTierStore.setState({ lastRefreshedAt: '2026-12-29T00:00:00.000Z' });
    return true;
  });
}

describe('usePlanLoadUntilKnown', () => {
  const originalState = AppState.currentState;

  beforeEach(() => {
    jest.useFakeTimers();
    mockRefreshTier.mockReset().mockResolvedValue(false);
    useTierStore.setState({ lastRefreshedAt: null, capabilityHandshakeReceived: false });
    AppState.currentState = 'active';
  });

  afterEach(() => {
    AppState.currentState = originalState;
    jest.useRealTimers();
  });

  it('asks again until the plan arrives, then says so once and stops', async () => {
    const onLoaded = jest.fn();
    renderHook(() => usePlanLoadUntilKnown(true, onLoaded));

    await pass(FIRST_DELAY_MS);
    expect(mockRefreshTier).toHaveBeenCalledTimes(1);
    expect(onLoaded).not.toHaveBeenCalled();

    answersWithPlan();
    await pass(SECOND_DELAY_MS);
    expect(mockRefreshTier).toHaveBeenCalledTimes(2);
    expect(onLoaded).toHaveBeenCalledTimes(1);

    await pass(LONGEST_DELAY_MS * 3);
    expect(mockRefreshTier).toHaveBeenCalledTimes(2);
  });

  it('asks nothing while the plan is known, in Local Mode or signed out', async () => {
    useTierStore.setState({ lastRefreshedAt: '2026-12-29T00:00:00.000Z' });
    renderHook(() => usePlanLoadUntilKnown(true, jest.fn()));
    useTierStore.setState({ lastRefreshedAt: null });
    renderHook(() => usePlanLoadUntilKnown(false, jest.fn())).unmount();
    useTierStore.setState({ lastRefreshedAt: '2026-12-29T00:00:00.000Z' });

    await pass(LONGEST_DELAY_MS * 2);
    expect(mockRefreshTier).not.toHaveBeenCalled();
  });

  it('stops when the person leaves Cloud Mode', async () => {
    const { rerender } = renderHook(
      ({ active }: { active: boolean }) => usePlanLoadUntilKnown(active, jest.fn()),
      { initialProps: { active: true } },
    );
    rerender({ active: false });

    await pass(LONGEST_DELAY_MS * 2);
    expect(mockRefreshTier).not.toHaveBeenCalled();
  });

  it('waits in the background and asks once the app is in front again', async () => {
    AppState.currentState = 'background';
    renderHook(() => usePlanLoadUntilKnown(true, jest.fn()));
    await pass(FIRST_DELAY_MS + SECOND_DELAY_MS);
    expect(mockRefreshTier).not.toHaveBeenCalled();

    AppState.currentState = 'active';
    await pass(LONGEST_DELAY_MS);
    expect(mockRefreshTier).toHaveBeenCalled();
  });
});
