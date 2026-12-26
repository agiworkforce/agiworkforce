import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  bindArtifactAccount,
  commitArtifactCloudCursor,
  readArtifactCloudCursor,
  useArtifactsStore,
} from '../stores/artifacts-store';

const authState = vi.hoisted(() => ({
  isLoaded: true,
  userId: 'user-1' as string | null,
  getToken: vi.fn(async () => 'test-token' as string | null),
}));

const pullArtifactCloudChanges = vi.hoisted(() => vi.fn());
const pushArtifactCloudChanges = vi.hoisted(() => vi.fn(async () => null));

const ArtifactSyncCursorRejectedError = vi.hoisted(
  () => class ArtifactSyncCursorRejectedError extends Error {},
);

vi.mock('@/lib/identity/client', () => ({
  useSession: () => authState,
}));

vi.mock('../services/artifact-cloud-sync', () => ({
  ArtifactSyncCursorRejectedError,
  pullArtifactCloudChanges,
  pushArtifactCloudChanges,
}));

import { useArtifactCloudSync } from './use-artifact-cloud-sync';

describe('useArtifactCloudSync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    authState.isLoaded = true;
    authState.userId = 'user-1';
    useArtifactsStore.getState().clearArtifacts();
  });

  it('starts at cursor zero and exposes a successful background sync state', async () => {
    pullArtifactCloudChanges.mockResolvedValueOnce('12');

    const { unmount } = renderHook(() => useArtifactCloudSync());

    await waitFor(() => expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(1));
    expect(pullArtifactCloudChanges).toHaveBeenCalledWith(
      expect.objectContaining({ cursor: '0', getToken: authState.getToken }),
    );
    await waitFor(() => expect(useArtifactsStore.getState().cloudSyncStatus).toBe('synced'));

    unmount();
    expect(useArtifactsStore.getState().cloudSyncStatus).toBe('idle');
  });

  it('pushes locally created artifacts to the cloud after each pull', async () => {
    pullArtifactCloudChanges.mockResolvedValue('12');
    useArtifactsStore.getState().addArtifact({
      id: '00000000-0000-4000-8000-00000000a001',
      type: 'html',
      title: 'Local artifact',
      language: 'html',
      content: '<main>Local</main>',
      messageId: '00000000-0000-4000-8000-00000000d001',
      conversationId: '00000000-0000-4000-8000-00000000c001',
    });

    const { unmount } = renderHook(() => useArtifactCloudSync());

    await waitFor(() => expect(pushArtifactCloudChanges).toHaveBeenCalledTimes(1));
    expect(pushArtifactCloudChanges).toHaveBeenCalledWith(
      expect.objectContaining({
        getToken: authState.getToken,
        artifacts: [
          expect.objectContaining({
            id: '00000000-0000-4000-8000-00000000a001',
            conversationId: '00000000-0000-4000-8000-00000000c001',
            content: '<main>Local</main>',
            baseVersion: '0',
          }),
        ],
      }),
    );

    act(() => unmount());
  });

  it('stops polling while the tab is hidden, and resumes the moment it returns', async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('visible');
    pullArtifactCloudChanges.mockResolvedValue('1');

    const { unmount } = renderHook(() => useArtifactCloudSync());
    await vi.waitFor(() => expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(1));

    // Hidden: the loop must not schedule another round, however long we wait.
    visibility.mockReturnValue('hidden');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(1);

    // Visible again: sync immediately rather than waiting out the interval.
    visibility.mockReturnValue('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(0);
    });
    await vi.waitFor(() => expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(2));

    unmount();
    visibility.mockRestore();
    vi.useRealTimers();
  });

  it('answers a burst of visibility and online events with one pull inside the minimum gap', async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('visible');
    pullArtifactCloudChanges.mockResolvedValue('1');

    const { unmount } = renderHook(() => useArtifactCloudSync());
    await vi.waitFor(() => expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(1));

    for (let tick = 0; tick < 6; tick += 1) {
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        window.dispatchEvent(new Event('online'));
        await vi.advanceTimersByTimeAsync(2_000);
      });
    }
    expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(2);

    unmount();
    visibility.mockRestore();
    vi.useRealTimers();
  });

  it('polls while someone uses the page, stops once it is left untouched, and catches up on the next touch', async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('visible');
    pullArtifactCloudChanges.mockResolvedValue('1');

    const { unmount } = renderHook(() => useArtifactCloudSync());
    await vi.waitFor(() => expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(1));
    for (let minute = 0; minute < 5; minute += 1) {
      await act(async () => {
        document.dispatchEvent(new Event('keydown'));
        await vi.advanceTimersByTimeAsync(30_000);
        document.dispatchEvent(new Event('keydown'));
        await vi.advanceTimersByTimeAsync(30_000);
      });
    }
    expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(11);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(12 * 60 * 60_000);
    });
    const afterLeaving = pullArtifactCloudChanges.mock.calls.length;
    expect(afterLeaving).toBeLessThanOrEqual(12);

    await act(async () => {
      document.dispatchEvent(new Event('keydown'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(afterLeaving + 1);

    unmount();
    visibility.mockRestore();
    vi.useRealTimers();
  });

  it('still sends an artifact finished after the person walked away, and gives up retrying it until they return', async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('visible');
    pullArtifactCloudChanges.mockResolvedValue('1');

    const { unmount } = renderHook(() => useArtifactCloudSync());
    await vi.waitFor(() => expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000);
    });
    pushArtifactCloudChanges.mockClear();
    pushArtifactCloudChanges.mockRejectedValue(new Error('refused'));
    await act(async () => {
      useArtifactsStore.getState().addArtifact({
        id: '00000000-0000-4000-8000-00000000a002',
        type: 'html',
        title: 'Finished later',
        language: 'html',
        content: '<main>Later</main>',
        messageId: '00000000-0000-4000-8000-00000000d002',
        conversationId: '00000000-0000-4000-8000-00000000c002',
      });
      await vi.advanceTimersByTimeAsync(3_000);
    });
    expect(pushArtifactCloudChanges).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(12 * 60 * 60_000);
    });
    const attempts = pushArtifactCloudChanges.mock.calls.length;
    expect(attempts).toBeGreaterThan(1);
    expect(attempts).toBeLessThanOrEqual(5);

    pushArtifactCloudChanges.mockResolvedValue(null);
    await act(async () => {
      document.dispatchEvent(new Event('keydown'));
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(pushArtifactCloudChanges).toHaveBeenCalledTimes(attempts + 1);

    unmount();
    visibility.mockRestore();
    vi.useRealTimers();
  });

  it('carries the advanced cursor into the next pull when the server changed', async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('visible');
    pullArtifactCloudChanges.mockResolvedValueOnce('12').mockResolvedValue('13');

    const { unmount } = renderHook(() => useArtifactCloudSync());
    await vi.waitFor(() => expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(1));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    await act(async () => {
      document.dispatchEvent(new Event('keydown'));
      await vi.advanceTimersByTimeAsync(30_000);
    });

    expect(pullArtifactCloudChanges).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ cursor: '12' }),
    );
    expect(pullArtifactCloudChanges).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ cursor: '13' }),
    );

    unmount();
    visibility.mockRestore();
    vi.useRealTimers();
  });

  it('surfaces a failed pull as retrying instead of silently claiming sync', async () => {
    pullArtifactCloudChanges.mockRejectedValueOnce(new Error('network unavailable'));

    const { unmount } = renderHook(() => useArtifactCloudSync());

    await waitFor(() => expect(useArtifactsStore.getState().cloudSyncStatus).toBe('error'));
    expect(useArtifactsStore.getState().cloudSyncError).toBe('network unavailable');

    act(() => unmount());
  });

  it('keeps the pulled cursor and resumes from it on the next mount', async () => {
    pullArtifactCloudChanges.mockResolvedValueOnce('12');
    const first = renderHook(() => useArtifactCloudSync());
    await waitFor(() => expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(readArtifactCloudCursor()).toBe('12'));
    act(() => first.unmount());

    pullArtifactCloudChanges.mockResolvedValueOnce('12');
    const second = renderHook(() => useArtifactCloudSync());
    await waitFor(() => expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(2));
    expect(pullArtifactCloudChanges).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ cursor: '12' }),
    );

    act(() => second.unmount());
  });

  it('does not reuse a cursor persisted for a different signed-in user', async () => {
    bindArtifactAccount('user-1');
    commitArtifactCloudCursor('99');
    authState.userId = 'user-2';
    pullArtifactCloudChanges.mockResolvedValueOnce('5');

    const { unmount } = renderHook(() => useArtifactCloudSync());
    await waitFor(() => expect(pullArtifactCloudChanges).toHaveBeenCalledTimes(1));
    expect(pullArtifactCloudChanges).toHaveBeenCalledWith(expect.objectContaining({ cursor: '0' }));

    act(() => unmount());
  });

  it('discards a rejected cursor and retries from the beginning', async () => {
    bindArtifactAccount('user-1');
    commitArtifactCloudCursor('999999999999999');
    pullArtifactCloudChanges.mockRejectedValueOnce(new ArtifactSyncCursorRejectedError());
    pullArtifactCloudChanges.mockResolvedValueOnce('3');

    const { unmount } = renderHook(() => useArtifactCloudSync());
    await waitFor(() => expect(useArtifactsStore.getState().cloudSyncStatus).toBe('error'));
    expect(readArtifactCloudCursor()).toBe('0');

    act(() => unmount());
  });
});
