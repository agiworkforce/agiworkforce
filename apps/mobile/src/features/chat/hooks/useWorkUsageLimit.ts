import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  earliestExhaustedUsageResetAt,
  resolveExhaustedUsageRecovery,
  resolvePlanUsageRecovery,
  workUsageRecoveryActionLabel,
  dismissUsageWarning,
  isUsageWarningDismissed,
  type ManagedUsageWarning,
  type WorkUsageRecovery,
} from '@agiworkforce/types';
import { NATIVE_PURCHASES_AVAILABLE } from '@/src/features/billing/nativePurchaseAvailability';
import { useAuthStore } from '@/src/features/auth/store';
import { useCloudUsageStore } from '@/src/features/settings/cloud-usage/store';
import {
  usageReadingsFromSnapshot,
  usageWarningFromSnapshot,
} from '@/src/features/chat/components/UsageLimitBanner';
import {
  saveUsageWarningDismissals,
  useUsageWarningDismissals,
} from '@/src/features/chat/usageWarningDismissals';
import type { UsageSnapshot } from '@/services/usage';

export const USAGE_RECOVERY_ROUTE = '/(app)/settings/cloud-billing';
const RESET_RECHECK_MAX_MS = 60_000;

export function exhaustedUsageRecoveryFromSnapshot(
  snapshot: UsageSnapshot,
  now: number = Date.now(),
): WorkUsageRecovery | null {
  // Nothing of the account's own is spent, and the notice above the message box says what is.
  if (snapshot.programStop) return null;
  return resolveExhaustedUsageRecovery(
    {
      planTier: snapshot.planTier,
      hasUsageRemaining: snapshot.hasUsageRemaining,
      usageAllocation: snapshot.usageAllocation ?? null,
      credits: snapshot.prepaidCredits,
      readings: usageReadingsFromSnapshot(snapshot),
    },
    now,
  );
}

export interface WorkUsageLimit {
  snapshot: UsageSnapshot | null;
  warning: ManagedUsageWarning | null;
  exhaustedRecovery: WorkUsageRecovery | null;
  actionLabel: string | null;
  openRecovery: () => void;
  dismissWarning: () => void;
}

export function useWorkUsageLimit({
  metered,
  isStreaming = false,
  refreshKey,
}: {
  metered: boolean;
  isStreaming?: boolean;
  refreshKey?: unknown;
}): WorkUsageLimit {
  const router = useRouter();
  const clerkUserId = useAuthStore((s) => s.clerkUserId);
  const ownSnapshot = useCloudUsageStore((s) =>
    s.ownerId !== null && s.ownerId === clerkUserId ? s.snapshot : null,
  );
  const usageError = useCloudUsageStore((s) => s.error);
  const refresh = useCloudUsageStore((s) => s.refresh);
  const dismissals = useUsageWarningDismissals(clerkUserId);
  const [now, setNow] = useState(() => Date.now());
  const [dismissedStop, setDismissedStop] = useState<string | null>(null);

  useEffect(() => {
    if (metered && !isStreaming) void refresh();
  }, [metered, isStreaming, refreshKey, clerkUserId, refresh]);

  useFocusEffect(
    useCallback(() => {
      if (metered) void refresh();
    }, [metered, refresh]),
  );

  useEffect(() => {
    if (!metered) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setNow(Date.now());
        void refresh();
      }
    });
    return () => subscription.remove();
  }, [metered, refresh]);

  const snapshot = metered ? ownSnapshot : null;
  const pending = snapshot?.usageAllocation === 'pending';
  const liveWarning = useMemo(
    () => (snapshot && !pending ? usageWarningFromSnapshot(snapshot) : null),
    [pending, snapshot],
  );
  const exhaustedRecovery =
    snapshot && usageError === null ? exhaustedUsageRecoveryFromSnapshot(snapshot, now) : null;
  const programStop = snapshot?.programStop;
  const stopKey = programStop ? `${programStop.reason}|${programStop.resets_at ?? ''}` : null;
  const nextResetAt = programStop
    ? programStop.resets_at
      ? Date.parse(programStop.resets_at)
      : null
    : snapshot && exhaustedRecovery
      ? earliestExhaustedUsageResetAt(usageReadingsFromSnapshot(snapshot))
      : null;

  useEffect(() => {
    if (nextResetAt === null) return;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
        if (Date.now() >= nextResetAt && AppState.currentState === 'active') void refresh();
      },
      Math.max(1_000, Math.min(nextResetAt - Date.now() + 1_000, RESET_RECHECK_MAX_MS)),
    );
    return () => clearTimeout(timer);
  }, [nextResetAt, now, refresh]);

  const recovery =
    exhaustedRecovery ?? (snapshot ? resolvePlanUsageRecovery(snapshot.planTier) : null);

  const openRecovery = useCallback(() => {
    router.push(USAGE_RECOVERY_ROUTE as Parameters<typeof router.push>[0]);
  }, [router]);

  const dismissWarning = useCallback(() => {
    if (!liveWarning || !snapshot) return;
    if (stopKey) {
      setDismissedStop(stopKey);
      return;
    }
    saveUsageWarningDismissals(
      clerkUserId,
      dismissUsageWarning(dismissals, liveWarning, usageReadingsFromSnapshot(snapshot)),
    );
  }, [clerkUserId, dismissals, liveWarning, snapshot, stopKey]);

  const dismissed = stopKey
    ? dismissedStop === stopKey
    : liveWarning !== null && isUsageWarningDismissed(dismissals, liveWarning);

  return {
    snapshot,
    warning: dismissed ? null : liveWarning,
    exhaustedRecovery,
    actionLabel:
      NATIVE_PURCHASES_AVAILABLE && recovery ? workUsageRecoveryActionLabel(recovery) : null,
    openRecovery,
    dismissWarning,
  };
}
