import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Alert, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Share2 } from 'lucide-react-native';
import {
  MANAGED_CLOUD_SCHEDULES_MAX_PAGE_OFFSET,
  MANAGED_CLOUD_SCHEDULES_MAX_PAGE_SIZE,
  ManagedCloudAgentRunHttpError,
} from '@agiworkforce/cloud-contracts';
import { COMPANY_SITE_NAME } from '@agiworkforce/types';
import { Text } from '@/components/ui/Text';
import { TIMEOUTS } from '@/lib/constants';
import { FEATURES } from '@/lib/v1FeatureFlags';
import {
  CLOUD_PROVIDER_SHARING_LABEL,
  beginCloudProviderConsentWithdrawal,
  ensureCloudProviderConsent,
  hasCloudProviderConsentForCurrentAccount,
  hasCurrentCloudProviderConsent,
  markCloudProviderConsentWithdrawalStandingWorkPaused,
  withdrawCloudProviderConsent,
} from '@/services/providerConsent';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { SettingsGroup, SettingsSwitchRow } from '@/src/features/settings/Common';
import { SECURITY_LOGIN_SCREEN_TITLE } from '@/src/features/settings/screenTitles';
import { showToast } from '@/src/shared/components/Toast';
import type { StoppedCloudRun } from '@/stores/chat/chatExecutionStore';
import { useThemeColors } from '@/src/ui/theme';
import { typeScale } from '@/src/ui/theme/tokens';

export const CLOUD_PROVIDER_SHARING_TEST_ID = 'settings-cloud-provider-sharing';
export const CLOUD_PROVIDER_SHARING_CAPTION = 'AGI Cloud needs this. Off keeps Local Mode.';
export const STANDING_CLOUD_WORK_NOT_STOPPED = `Some tasks could not be paused, so pause them in ${COMPANY_SITE_NAME} on the web.`;
export const ASK_FROM_SIRI_STILL_ON = `Ask from Siri is still on, so turn it off in ${SECURITY_LOGIN_SCREEN_TITLE}.`;
export const STANDING_CLOUD_WORK_AND_ASK_FROM_SIRI_NOT_STOPPED = `Some tasks and Ask from Siri are still on, so turn them off on the web and in ${SECURITY_LOGIN_SCREEN_TITLE}.`;
export const SHARING_NOT_TURNED_OFF = 'Sharing with AI providers is still on, so try again.';

function counted(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function pausedPhrase(schedules: number, tasks: number): string {
  const paused = [
    ...(schedules > 0 ? [counted(schedules, 'schedule', 'schedules')] : []),
    ...(tasks > 0 ? [counted(tasks, 'running task', 'running tasks')] : []),
  ];
  return `Paused ${paused.join(' and ')}`;
}

export function standingCloudWorkPausedMessage(schedules: number, tasks: number): string {
  return `${pausedPhrase(schedules, tasks)}.`;
}

type Sharing = { allowed: boolean; recorded: boolean };

function readSharing(): Sharing {
  return {
    allowed: hasCurrentCloudProviderConsent(),
    recorded: hasCloudProviderConsentForCurrentAccount(),
  };
}

const RUN_NO_LONGER_WORKING: ReadonlySet<number> = new Set([404, 409]);
const WITHDRAWAL_CONTROL = { withdrawalControl: true } as const;

// Loaded on withdrawal only, so the Privacy page never imports the Cloud clients.
/* eslint-disable @typescript-eslint/no-require-imports */
function schedulesService(): typeof import('@/src/features/schedules/service') {
  return require('@/src/features/schedules/service') as typeof import('@/src/features/schedules/service');
}

function tasksService(): typeof import('@/src/features/tasks/service') {
  return require('@/src/features/tasks/service') as typeof import('@/src/features/tasks/service');
}

function teamService(): typeof import('@/src/features/team/service') {
  return require('@/src/features/team/service') as typeof import('@/src/features/team/service');
}

function runFilters(): typeof import('@/src/features/tasks/runPresentation') {
  return require('@/src/features/tasks/runPresentation') as typeof import('@/src/features/tasks/runPresentation');
}

function askFromSiri(): typeof import('@/src/features/siri/askIntentToken') {
  return require('@/src/features/siri/askIntentToken') as typeof import('@/src/features/siri/askIntentToken');
}

function cloudModeDoor(): typeof import('@/src/features/chat/store/cloudModeDoor') {
  return require('@/src/features/chat/store/cloudModeDoor') as typeof import('@/src/features/chat/store/cloudModeDoor');
}

function liveVoice(): typeof import('@/src/features/voice/hooks/useLiveVoiceSession') {
  return require('@/src/features/voice/hooks/useLiveVoiceSession') as typeof import('@/src/features/voice/hooks/useLiveVoiceSession');
}

function chatExecution(): typeof import('@/stores/chat/chatExecutionStore') {
  return require('@/stores/chat/chatExecutionStore') as typeof import('@/stores/chat/chatExecutionStore');
}
/* eslint-enable @typescript-eslint/no-require-imports */

async function countPaused(work: readonly Promise<boolean>[]): Promise<number> {
  const results = await Promise.allSettled(work);
  if (results.some((result) => result.status === 'rejected'))
    throw new Error('Some Cloud work was not paused');
  return results.filter((result) => result.status === 'fulfilled' && result.value).length;
}

/** A withdrawal reaches one workspace at a time; without one it is the one the account has selected. */
type WithdrawalRequest = typeof WITHDRAWAL_CONTROL & { organizationId?: string | null };

async function pauseActiveSchedules(control: WithdrawalRequest): Promise<number> {
  if (!FEATURES.schedules) return 0;
  const { fetchSchedulePage, toggleSchedule } = schedulesService();
  let paused = 0;
  for (let offset = 0; ;) {
    if (offset > MANAGED_CLOUD_SCHEDULES_MAX_PAGE_OFFSET)
      throw new Error('Some Cloud work was not paused');
    const page = await fetchSchedulePage(offset, control);
    paused += await countPaused(
      page
        .filter((schedule) => schedule.isActive)
        .map((schedule) => toggleSchedule(schedule.id, false, control).then(() => true)),
    );
    if (page.length < MANAGED_CLOUD_SCHEDULES_MAX_PAGE_SIZE) return paused;
    offset += page.length;
  }
}

function pauseRun(runId: string, control: WithdrawalRequest): Promise<boolean> {
  return tasksService()
    .pauseCloudRun(runId, undefined, control)
    .then(
      () => true,
      (error: unknown) => {
        if (
          error instanceof ManagedCloudAgentRunHttpError &&
          RUN_NO_LONGER_WORKING.has(error.status)
        ) {
          return false;
        }
        throw error;
      },
    );
}

async function pauseRunningTasks(control: WithdrawalRequest): Promise<number> {
  const { listCloudRuns } = tasksService();
  const states = runFilters().cloudRunFilterStates('running');
  let paused = 0;
  let cursor: string | undefined;
  do {
    const page = await listCloudRuns({
      states,
      ...(cursor ? { cursor } : {}),
      ...control,
    });
    paused += await countPaused(page.runs.map((run) => pauseRun(run.id, control)));
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return paused;
}

function withinCleanupWindow<T>(work: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Cloud work did not stop in time')),
      TIMEOUTS.SIGN_OUT_CLEANUP,
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function stopCloudAnswers(): readonly StoppedCloudRun[] {
  let stoppedRuns: readonly StoppedCloudRun[] = [];
  try {
    liveVoice().endLiveVoiceSessions();
  } catch (error) {
    console.warn('[CloudProviderSharingGroup] live voice could not be ended:', error);
  }
  try {
    stoppedRuns = chatExecution().stopEveryCloudStream();
  } catch (error) {
    console.warn('[CloudProviderSharingGroup] an answer could not be stopped:', error);
  }
  return stoppedRuns;
}

async function pauseStoppedRuns(runs: readonly StoppedCloudRun[]): Promise<void> {
  if (runs.length === 0) return;
  try {
    await withinCleanupWindow(
      Promise.all(
        runs.map(({ runId, ...workspace }) =>
          pauseRun(runId, { ...WITHDRAWAL_CONTROL, ...workspace }),
        ),
      ),
    );
  } catch (error) {
    console.warn(
      '[CloudProviderSharingGroup] a run this device was driving was not paused:',
      error,
    );
  }
}

type StandingWork = 'not-paused' | { schedules: number; tasks: number };

async function pauseWorkIn(control: WithdrawalRequest): Promise<{
  schedules: number;
  tasks: number;
}> {
  const [schedules, tasks] = await Promise.all([
    pauseActiveSchedules(control),
    pauseRunningTasks(control),
  ]);
  return { schedules, tasks };
}

/** The permission is the account's, so its work is paused in every workspace it is in. */
async function pauseWorkOfAccount(): Promise<{ schedules: number; tasks: number }> {
  const { workspaces } = await teamService()
    .fetchWorkspaceOverview(undefined, undefined, WITHDRAWAL_CONTROL)
    .catch(async (error: unknown) => {
      await pauseWorkIn(WITHDRAWAL_CONTROL).catch(() => undefined);
      throw error;
    });
  const paused = await Promise.allSettled(
    [null, ...workspaces.map(({ id }) => id)].map((organizationId) =>
      pauseWorkIn({ ...WITHDRAWAL_CONTROL, organizationId }),
    ),
  );
  return paused.reduce(
    (sum, workspace) => {
      if (workspace.status === 'rejected') throw workspace.reason;
      return {
        schedules: sum.schedules + workspace.value.schedules,
        tasks: sum.tasks + workspace.value.tasks,
      };
    },
    { schedules: 0, tasks: 0 },
  );
}

async function pauseStandingCloudWork(): Promise<StandingWork> {
  try {
    return await withinCleanupWindow(pauseWorkOfAccount());
  } catch {
    return 'not-paused';
  }
}

function askFromSiriStillOn(): boolean {
  try {
    return askFromSiri().isAskFromSiriEnabled();
  } catch {
    return true;
  }
}

function withdrawalMessage(standingWork: StandingWork): string | null {
  const siriOn = askFromSiriStillOn();
  if (standingWork === 'not-paused') {
    return siriOn
      ? STANDING_CLOUD_WORK_AND_ASK_FROM_SIRI_NOT_STOPPED
      : STANDING_CLOUD_WORK_NOT_STOPPED;
  }
  const paused =
    standingWork.schedules + standingWork.tasks > 0
      ? pausedPhrase(standingWork.schedules, standingWork.tasks)
      : null;
  if (siriOn) return paused ? `${paused}, but ${ASK_FROM_SIRI_STILL_ON}` : ASK_FROM_SIRI_STILL_ON;
  return paused ? `${paused}.` : null;
}

const NOTHING_TO_PAUSE: StandingWork = { schedules: 0, tasks: 0 };

export type SharingWithdrawalScope = 'account' | 'this-device';

export async function withdrawSharingWithProviders(
  scope: SharingWithdrawalScope = 'account',
): Promise<void> {
  const reachesStandingWork = scope === 'account' && hasCloudProviderConsentForCurrentAccount();
  let standingWork: StandingWork = reachesStandingWork ? 'not-paused' : NOTHING_TO_PAUSE;
  try {
    beginCloudProviderConsentWithdrawal();
    const stoppedRuns = stopCloudAnswers();
    const drivenRunsPaused = scope === 'this-device' ? pauseStoppedRuns(stoppedRuns) : null;
    await withinCleanupWindow(cloudModeDoor().askFromSiriTokenForgotten()).catch(() => undefined);
    if (reachesStandingWork) standingWork = await pauseStandingCloudWork();
    await drivenRunsPaused;
    if (standingWork !== 'not-paused') markCloudProviderConsentWithdrawalStandingWorkPaused();
  } finally {
    withdrawCloudProviderConsent();
  }
  await withinCleanupWindow(cloudModeDoor().askFromSiriTurnedOff()).catch(() => undefined);
  if (scope === 'this-device') return;
  const message = withdrawalMessage(standingWork);
  if (message) showToast(message);
}

function sharingStillAllowed(): boolean {
  try {
    return hasCurrentCloudProviderConsent();
  } catch {
    return true;
  }
}

export function CloudProviderSharingGroup() {
  const colors = useThemeColors();
  const { t } = useTranslation(['settings', 'common']);
  const isCloud = useChatAppModeStore((s) => s.appMode) === 'cloud';
  const askingRef = useRef(false);
  const [sharing, setSharing] = useState<Sharing>(readSharing);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setSharing(readSharing());
    }, []),
  );

  const follow = useCallback(() => {
    setSharing((current) => {
      const next = readSharing();
      return { allowed: next.allowed, recorded: current.recorded || next.recorded };
    });
  }, []);

  const allow = useCallback(async () => {
    setBusy(true);
    await ensureCloudProviderConsent().catch(() => false);
    setBusy(false);
    follow();
  }, [follow]);

  const withdraw = useCallback(async () => {
    setBusy(true);
    setSharing((current) => ({ ...current, allowed: false }));
    try {
      await withdrawSharingWithProviders();
    } catch (error) {
      console.warn('[CloudProviderSharingGroup] the withdrawal did not finish:', error);
      if (sharingStillAllowed()) showToast(SHARING_NOT_TURNED_OFF);
    } finally {
      setBusy(false);
      follow();
    }
  }, [follow]);

  const askToWithdraw = useCallback(() => {
    if (askingRef.current) return;
    askingRef.current = true;
    setBusy(true);
    const keepSharing = () => {
      askingRef.current = false;
      setBusy(false);
    };
    const message = [
      t('settings:providerSharingOff.body'),
      ...(askFromSiriStillOn() ? [t('settings:providerSharingOff.siri')] : []),
    ].join(' ');
    Alert.alert(
      t('settings:providerSharingOff.title'),
      message,
      [
        { text: t('common:cancel'), style: 'cancel', onPress: keepSharing },
        {
          text: t('settings:providerSharingOff.confirm'),
          style: 'destructive',
          onPress: () => {
            askingRef.current = false;
            void withdraw();
          },
        },
      ],
      { cancelable: true, onDismiss: keepSharing },
    );
  }, [t, withdraw]);

  const onValueChange = useCallback(
    (next: boolean) => {
      if (next) void allow();
      else askToWithdraw();
    },
    [allow, askToWithdraw],
  );

  if (!isCloud && !sharing.recorded) return null;

  return (
    <View style={{ marginBottom: 18 }}>
      <Text
        accessibilityRole="header"
        style={{
          color: colors.textMuted,
          fontSize: typeScale.caption,
          fontWeight: '700',
          marginBottom: 8,
          paddingHorizontal: 2,
        }}
      >
        AI providers
      </Text>
      <SettingsGroup>
        <SettingsSwitchRow
          testID={CLOUD_PROVIDER_SHARING_TEST_ID}
          label={CLOUD_PROVIDER_SHARING_LABEL}
          icon={Share2}
          value={sharing.allowed}
          onValueChange={onValueChange}
          disabled={busy}
          isLast
        />
      </SettingsGroup>
      <Text
        style={{
          color: colors.textMuted,
          fontSize: typeScale.caption,
          lineHeight: 17,
          marginTop: 8,
          paddingHorizontal: 2,
        }}
      >
        {CLOUD_PROVIDER_SHARING_CAPTION}
      </Text>
    </View>
  );
}
