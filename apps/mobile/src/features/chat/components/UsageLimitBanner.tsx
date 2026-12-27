import { useCallback, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { PressableBox } from '@/components/ui/PressableBox';
import { useReportUsageLimitNotice } from '@/src/features/chat/hooks/useUsageLimitNoticeVisible';
import { X } from 'lucide-react-native';
import { USAGE_RESET_REMINDER_MAX_AHEAD_MS } from '@agiworkforce/cloud-contracts';
import {
  FREE_USAGE_LIMIT_NEAR_HEADLINE,
  FREE_USAGE_LIMIT_REACHED_HEADLINE,
  selectUsageWarning,
  type ManagedUsageBucketReading,
  type ManagedUsageWarning,
} from '@agiworkforce/types';
import { Text } from '@/components/ui/Text';
import { ApiHttpError } from '@/services/apiErrors';
import { freeProgramStopMessage } from '@/services/failureCopy';
import { useAuthStore } from '@/src/features/auth/store';
import {
  requestUsageResetReminder,
  type UsageResetReminderOutcome,
} from '@/src/features/chat/services/usageResetReminder';
import { useCloudUsageStore } from '@/src/features/settings/cloud-usage/store';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';
import { contentColumn } from '@/src/shared/layout/contentColumn';
import type { UsageSnapshot } from '@/services/usage';
import { usagePercentRemaining } from '@/services/usagePercent';

/** Percentages and reset times only: a plan's allowance is never stated in credits. */
export function usageReadingsFromSnapshot(snapshot: UsageSnapshot): ManagedUsageBucketReading[] {
  return [
    {
      bucket: 'session',
      percentRemaining: usagePercentRemaining(snapshot.sessionUsagePercentage),
      resetAt: snapshot.sessionResetAt,
    },
    {
      bucket: 'weekly',
      percentRemaining: usagePercentRemaining(snapshot.weeklyUsagePercentage),
      resetAt: snapshot.weeklyResetAt,
    },
    {
      bucket: 'weeklyFlagship',
      percentRemaining: usagePercentRemaining(snapshot.flagshipWeeklyUsagePercentage),
      resetAt: snapshot.flagshipWeeklyResetAt,
    },
    {
      bucket: 'period',
      percentRemaining: usagePercentRemaining(snapshot.usagePercentage),
      resetAt: snapshot.usageResetAt,
    },
  ];
}

export function usageWarningFromSnapshot(snapshot: UsageSnapshot): ManagedUsageWarning | null {
  if (snapshot.programStop) {
    return {
      bucket: 'session',
      severity: 'critical',
      percentRemaining: 0,
      headline: freeProgramStopMessage(snapshot.programStop),
      resetLabel: null,
    };
  }
  return selectUsageWarning(usageReadingsFromSnapshot(snapshot), Date.now(), {
    planTier: snapshot.planTier,
  });
}

export const USAGE_RESET_REMINDER_ACTION = 'Notify me when it resets';
/** What the control says; the full sentence stays its accessible name. */
const USAGE_RESET_REMINDER_SHORT = 'Notify me';

/**
 * The Free headlines are full sentences written for a card. Beside a reset time
 * they overflow one phone line, so the notice says the same thing in fewer
 * words (mobile/VQ-2). The words come from the shared headline; only the form
 * differs, and any other headline is already short.
 */
const SHORT_HEADLINES: Readonly<Record<string, string>> = {
  [FREE_USAGE_LIMIT_REACHED_HEADLINE]: 'Free limit reached',
  [FREE_USAGE_LIMIT_NEAR_HEADLINE]: 'Close to the Free limit',
};

/** One line: what happened, then when it ends. */
export function usageLimitLine(warning: ManagedUsageWarning): string {
  const headline = SHORT_HEADLINES[warning.headline] ?? warning.headline;
  return warning.resetLabel ? `${headline}. ${warning.resetLabel}` : headline;
}
export const USAGE_RESET_REMINDER_SET = 'We’ll notify you';
const USAGE_RESET_REMINDER_FAILED = 'The reminder could not be set. Try again in a minute.';
const USAGE_RESET_REMINDER_REFUSED: Readonly<
  Record<Exclude<UsageResetReminderOutcome, 'set'>, string>
> = {
  blocked: 'Notifications are blocked for this app in Settings.',
  unreachable: 'This device cannot receive notifications right now. Try again in a minute.',
  not_allowed: 'Notifications are not allowed yet. Tap again to be asked.',
};

function remindableTime(at: number, now: number): string | null {
  const ahead = at - now;
  if (!(ahead > 0 && ahead <= USAGE_RESET_REMINDER_MAX_AHEAD_MS)) return null;
  return new Date(at).toISOString();
}

export function usageResumesAt(snapshot: UsageSnapshot, now: number = Date.now()): string | null {
  if (snapshot.programStop) {
    return remindableTime(Date.parse(snapshot.programStop.resets_at ?? ''), now);
  }
  const exhausted = usageReadingsFromSnapshot(snapshot).filter(
    (reading) => Number.isFinite(reading.percentRemaining) && reading.percentRemaining <= 0,
  );
  if (exhausted.length === 0) return null;
  let latest = Number.NEGATIVE_INFINITY;
  for (const reading of exhausted) {
    if (reading.resetAt === null || reading.resetAt === undefined) return null;
    const at = new Date(reading.resetAt).getTime();
    if (!Number.isFinite(at)) return null;
    latest = Math.max(latest, at);
  }
  return remindableTime(latest, now);
}

type ResetReminder =
  | { resetAt: string; state: 'pending' | 'set' }
  | { resetAt: string; state: 'error'; message: string };

const USER_SAFE_REFUSAL_STATUSES = new Set([400, 401, 409, 429]);

function reminderFailure(error: unknown): string {
  return error instanceof ApiHttpError &&
    USER_SAFE_REFUSAL_STATUSES.has(error.status) &&
    error.message.trim()
    ? error.message
    : USAGE_RESET_REMINDER_FAILED;
}

function useUsageResetReminder(warning: ManagedUsageWarning | null) {
  const clerkUserId = useAuthStore((s) => s.clerkUserId);
  const snapshot = useCloudUsageStore((s) =>
    s.ownerId !== null && s.ownerId === clerkUserId ? s.snapshot : null,
  );
  const resetAt = warning && snapshot ? usageResumesAt(snapshot) : null;
  const [reminder, setReminder] = useState<ResetReminder | null>(null);
  const current = reminder && reminder.resetAt === resetAt ? reminder : null;

  const settle = useCallback((next: ResetReminder) => {
    setReminder((previous) => (previous?.resetAt === next.resetAt ? next : previous));
    AccessibilityInfo.announceForAccessibility(
      next.state === 'error' ? next.message : USAGE_RESET_REMINDER_SET,
    );
  }, []);

  const remind = useCallback(async () => {
    if (!resetAt || current?.state === 'pending' || current?.state === 'set') return;
    setReminder({ resetAt, state: 'pending' });
    try {
      const outcome = await requestUsageResetReminder(resetAt);
      settle(
        outcome === 'set'
          ? { resetAt, state: 'set' }
          : { resetAt, state: 'error', message: USAGE_RESET_REMINDER_REFUSED[outcome] },
      );
    } catch (error) {
      settle({ resetAt, state: 'error', message: reminderFailure(error) });
    }
  }, [current?.state, resetAt, settle]);

  return { available: resetAt !== null, reminder: current, remind };
}

export function UsageLimitBanner({
  warning,
  actionLabel,
  onAction,
  onDismiss,
}: {
  warning: ManagedUsageWarning | null;
  actionLabel: string | null;
  onAction: () => void;
  onDismiss: () => void;
}) {
  const colors = useThemeColors();
  const resetReminder = useUsageResetReminder(warning);
  // The chat tab's notice stays mounted under an open thread; only the one a
  // person can see may stand in for the thread's own failure card.
  const focused = useIsFocused();
  useReportUsageLimitNotice(focused && warning !== null && warning.percentRemaining <= 0);
  if (!warning) return null;
  const reminderState = resetReminder.reminder?.state ?? null;
  const reminderError =
    resetReminder.reminder?.state === 'error' ? resetReminder.reminder.message : null;

  return (
    <View testID="chat.usage-limit.column" style={contentColumn('reading')}>
      <View
        testID="chat.usage-limit"
        accessibilityRole="summary"
        style={{
          marginHorizontal: 12,
          marginBottom: 8,
          paddingLeft: 12,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surfaceElevated,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text
            testID="chat.usage-limit.line"
            style={{
              flex: 1,
              minWidth: 0,
              paddingVertical: 6,
              color: colors.textPrimary,
              fontSize: typeScale.footnote,
              fontWeight: '500',
            }}
          >
            {usageLimitLine(warning)}
          </Text>
          {resetReminder.available && reminderState === 'set' ? (
            <Text
              testID="chat.usage-limit.reminder-set"
              numberOfLines={1}
              style={{ color: colors.textSecondary, fontSize: typeScale.caption }}
            >
              {USAGE_RESET_REMINDER_SET}
            </Text>
          ) : null}
          {resetReminder.available && reminderState !== 'set' ? (
            <PressableBox
              testID="chat.usage-limit.remind"
              onPress={() => void resetReminder.remind()}
              disabled={reminderState === 'pending'}
              accessibilityRole="button"
              accessibilityLabel={USAGE_RESET_REMINDER_ACTION}
              accessibilityState={{
                disabled: reminderState === 'pending',
                busy: reminderState === 'pending',
              }}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: colors.textPrimary,
                  fontSize: typeScale.footnote,
                  fontWeight: '600',
                  opacity: reminderState === 'pending' ? 0.6 : 1,
                }}
              >
                {USAGE_RESET_REMINDER_SHORT}
              </Text>
            </PressableBox>
          ) : null}
          {actionLabel ? (
            <PressableBox
              testID="chat.usage-limit.action"
              onPress={onAction}
              accessibilityRole="button"
              accessibilityLabel={actionLabel}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: colors.textPrimary,
                  fontSize: typeScale.footnote,
                  fontWeight: '600',
                }}
              >
                {actionLabel}
              </Text>
            </PressableBox>
          ) : null}
          <PressableBox
            onPress={onDismiss}
            accessibilityRole="button"
            accessibilityLabel="Dismiss usage warning"
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={16} color={colors.textSecondary} />
          </PressableBox>
        </View>
        {reminderError ? (
          <Text
            testID="chat.usage-limit.reminder-error"
            style={{
              color: colors.textPrimary,
              fontSize: typeScale.caption,
              paddingBottom: 8,
              paddingRight: 12,
            }}
          >
            {reminderError}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
