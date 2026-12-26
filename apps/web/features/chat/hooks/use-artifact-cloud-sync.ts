'use client';

import { useEffect } from 'react';
import { isBrowserUserActive, subscribeBrowserActivity } from '@agiworkforce/client-runtime';
import { useSession } from '@/lib/identity/client';
import { logger } from '@shared/lib/logger';

import {
  ArtifactSyncCursorRejectedError,
  pullArtifactCloudChanges,
  pushArtifactCloudChanges,
} from '../services/artifact-cloud-sync';
import {
  _sharedArtifactStore,
  artifactStateEpoch,
  bindArtifactAccount,
  commitArtifactCloudCursor,
  readArtifactCloudCursor,
  useArtifactsStore,
} from '../stores/artifacts-store';

const SYNC_INTERVAL_MS = 30_000;
const RESUME_SYNC_MIN_GAP_MS = 30_000;
const LOCAL_EDIT_PUSH_DELAY_MS = 2_000;
const MAX_RETRY_DELAY_MS = 5 * 60_000;
/** An edit the server keeps refusing waits for the person rather than being retried all night. */
const UNATTENDED_PUSH_RETRIES = 3;

export function useArtifactCloudSync(): void {
  const { getToken, isLoaded, userId } = useSession();
  const applyCloudArtifactDeltas = useArtifactsStore((state) => state.applyCloudArtifactDeltas);
  const collectArtifactPushBatch = useArtifactsStore((state) => state.collectArtifactPushBatch);
  const markArtifactPushSent = useArtifactsStore((state) => state.markArtifactPushSent);
  const applyArtifactPushResult = useArtifactsStore((state) => state.applyArtifactPushResult);
  const clearCloudArtifacts = useArtifactsStore((state) => state.clearCloudArtifacts);
  const setCloudSyncStatus = useArtifactsStore((state) => state.setCloudSyncStatus);

  useEffect(() => {
    if (!isLoaded) return;
    if (!userId) {
      clearCloudArtifacts();
      return;
    }

    bindArtifactAccount(userId);
    let stopped = false;
    let inFlight = false;
    let failureCount = 0;
    let lastSyncedAt: number | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const abortController = new AbortController();

    // A hidden or untouched tab does not poll: one forgotten tab would otherwise
    // keep a 30s request going indefinitely and hold the database out of its
    // idle-suspend window. The next touch, or returning to the tab, syncs at
    // once, so nothing stays stale in front of someone.
    const worthSyncing = () =>
      isBrowserUserActive() ||
      (failureCount <= UNATTENDED_PUSH_RETRIES && collectArtifactPushBatch().length > 0);
    const schedule = (delayMs: number) => {
      if (stopped) return;
      if (timer) clearTimeout(timer);
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        timer = undefined;
        return;
      }
      timer = setTimeout(() => {
        timer = undefined;
        if (!stopped && !inFlight && worthSyncing()) void syncNow();
      }, delayMs);
    };

    const syncNow = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      setCloudSyncStatus('syncing');
      const epoch = artifactStateEpoch();
      const superseded = () => stopped || epoch !== artifactStateEpoch();
      try {
        const cursor = await pullArtifactCloudChanges({
          cursor: readArtifactCloudCursor(),
          getToken,
          applyDeltas: (deltas) => {
            if (!superseded()) applyCloudArtifactDeltas(deltas);
          },
          signal: abortController.signal,
        });
        if (stopped) return;
        let sent: ReturnType<typeof collectArtifactPushBatch> = [];
        if (!superseded()) {
          commitArtifactCloudCursor(cursor);

          sent = collectArtifactPushBatch();
          markArtifactPushSent();
          const pushResult = await pushArtifactCloudChanges({
            artifacts: sent,
            getToken,
            signal: abortController.signal,
          });
          if (stopped) return;
          if (pushResult && !superseded()) applyArtifactPushResult(pushResult);
        }

        failureCount = 0;
        lastSyncedAt = Date.now();
        setCloudSyncStatus('synced');
        const changedMeanwhile = collectArtifactPushBatch().some(
          (item) =>
            !sent.some(
              (earlier) =>
                earlier.id === item.id &&
                earlier.baseVersion === item.baseVersion &&
                earlier.title === item.title &&
                earlier.content === item.content,
            ),
        );
        schedule(changedMeanwhile ? LOCAL_EDIT_PUSH_DELAY_MS : SYNC_INTERVAL_MS);
      } catch (error) {
        if (stopped || abortController.signal.aborted) return;
        if (error instanceof ArtifactSyncCursorRejectedError) {
          clearCloudArtifacts();
        }
        failureCount += 1;
        const message = error instanceof Error ? error.message : 'Artifact sync failed';
        logger.warn('[artifact-cloud-sync] sync failed; retry scheduled', error);
        setCloudSyncStatus('error', message);
        schedule(Math.min(SYNC_INTERVAL_MS * 2 ** (failureCount - 1), MAX_RETRY_DELAY_MS));
      } finally {
        inFlight = false;
      }
    };

    const requestImmediateSync = () => {
      if (document.visibilityState === 'hidden') return;
      if (lastSyncedAt !== null && Date.now() - lastSyncedAt < RESUME_SYNC_MIN_GAP_MS) {
        if (!timer && !inFlight) schedule(RESUME_SYNC_MIN_GAP_MS - (Date.now() - lastSyncedAt));
        return;
      }
      if (timer) clearTimeout(timer);
      timer = undefined;
      void syncNow();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') requestImmediateSync();
      else if (collectArtifactPushBatch().length > 0) void syncNow();
    };

    const unsubscribeFromLocalArtifacts = _sharedArtifactStore.subscribe(() => {
      if (stopped || inFlight) return;
      if (collectArtifactPushBatch().length === 0) return;
      schedule(LOCAL_EDIT_PUSH_DELAY_MS);
    });

    const stopActivity = subscribeBrowserActivity(() => {
      if (isBrowserUserActive()) requestImmediateSync();
    });
    window.addEventListener('online', requestImmediateSync);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    void syncNow();

    return () => {
      stopped = true;
      abortController.abort();
      if (timer) clearTimeout(timer);
      unsubscribeFromLocalArtifacts();
      stopActivity();
      window.removeEventListener('online', requestImmediateSync);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      setCloudSyncStatus('idle');
    };
  }, [
    applyArtifactPushResult,
    applyCloudArtifactDeltas,
    clearCloudArtifacts,
    collectArtifactPushBatch,
    getToken,
    isLoaded,
    markArtifactPushSent,
    setCloudSyncStatus,
    userId,
  ]);
}
