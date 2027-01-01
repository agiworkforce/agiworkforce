import 'server-only';

import { ManagedCloudScheduleNotificationSettingsSchema } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { productLinkUrl, type NotificationTarget } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { SITE_URL } from '@/lib/seo/site';
import { sendPushToUser } from './push-notification-service';
import { sendScheduleCompletionEmail } from './notification-email-service';
import { recordNotification } from './notification-service';
import {
  SCHEDULE_EVENTS_DURING_APPROVAL_TEXT,
  SCHEDULE_PAUSED_FOR_CREDIT_CAP_TEXT,
  scheduleSkipReasonText,
  type ScheduleNoticeReason,
} from './schedule-notice-reasons';

export const SCHEDULE_PUSH_PREFERENCE_KEY = 'mobilePushScheduleDone';
export const SCHEDULE_EMAIL_PREFERENCE_KEY = 'emailScheduleDone';

/** A pause or a skip reaches the person as a failure does: same switch, same quiet hours. */
function isFailureNotice(status: ScheduleCompletionNotice['status']): boolean {
  return status === 'failed' || status === 'timeout' || status === 'paused' || status === 'skipped';
}

export interface SchedulePreferences {
  push: boolean;
  email: boolean;
  email_address: string | null;
  enabled: boolean;
  chatId?: string | null;
  /** A trigger of the schedule is on, so events start runs while an approval waits. */
  startsOnEvents?: boolean;
}

export async function loadSchedulePreferences(
  db: DatabaseAdapter,
  userId: string,
  notice?: Pick<ScheduleCompletionNotice, 'taskId' | 'status'>,
): Promise<SchedulePreferences> {
  let row:
    | {
        notifications: unknown;
        email: string | null;
        schedule_notifications?: unknown;
        schedule_exists?: boolean;
        schedule_chat_id?: string | null;
        starts_on_events?: boolean;
      }
    | undefined;
  try {
    [row] = await db.query<NonNullable<typeof row>>(
      `select coalesce(us.settings -> 'notifications', '{}'::jsonb) as notifications,
              p.email as email,
              (select st.metadata -> 'notificationSettings' from public.scheduled_tasks st
                where st.id = $2 and st.user_id = $1
                  and st.organization_id is not distinct from public.current_app_org_id()) as schedule_notifications,
              ($2::uuid is null or exists (select 1 from public.scheduled_tasks st where st.id = $2 and st.user_id = $1
                  and st.organization_id is not distinct from public.current_app_org_id())) as schedule_exists,
              (select chat.id from public.scheduled_tasks st
                 join public.web_conversations chat on chat.id = st.answer_conversation_id
                where st.id = $2 and st.user_id = $1
                  and st.organization_id is not distinct from public.current_app_org_id()
                  and chat.user_id = $1 and chat.deleted_at is null and chat.archived = false) as schedule_chat_id,
              exists (select 1 from public.event_triggers event_trigger
                where event_trigger.task_id = $2 and event_trigger.user_id = $1
                  and event_trigger.is_enabled) as starts_on_events
         from public.profiles as p
         left join public.user_settings as us on us.user_id = p.id
        where p.id = $1
        limit 1`,
      [userId, notice?.taskId ?? null],
    );
  } catch (error) {
    logger.warn({ error, userId }, '[notifications] could not read preferences');
    throw error;
  }
  const disabled = { push: false, email: false, email_address: null, enabled: false };
  const parsed = ManagedCloudScheduleNotificationSettingsSchema.safeParse(
    row?.schedule_notifications ?? {},
  );
  if (!parsed.success) {
    logger.warn({ userId }, '[notifications] stored schedule notification settings are invalid');
    return disabled;
  }
  const schedule = parsed.data;
  const preferences =
    row?.notifications && typeof row.notifications === 'object' && !Array.isArray(row.notifications)
      ? (row.notifications as Record<string, unknown>)
      : {};
  const enabled =
    row !== undefined &&
    row.schedule_exists !== false &&
    (!notice ||
      (notice.status === 'success'
        ? schedule.onSuccess
        : notice.status === 'awaiting_approval'
          ? schedule.onApproval
          : schedule.onFailure));
  return {
    enabled,
    push: enabled && schedule.push && preferences[SCHEDULE_PUSH_PREFERENCE_KEY] !== false,
    email: enabled && schedule.email && preferences[SCHEDULE_EMAIL_PREFERENCE_KEY] !== false,
    email_address: typeof row?.email === 'string' ? row.email : null,
    // Only an answer is written into the task's chat. Everything else, a failure and its reason
    // included, stands on the task itself.
    chatId:
      (notice && notice.status !== 'success') || typeof row?.schedule_chat_id !== 'string'
        ? null
        : row.schedule_chat_id,
    startsOnEvents: row?.starts_on_events === true,
  };
}

export function scheduleQuietHoursType(
  status: ScheduleCompletionNotice['status'],
): string | undefined {
  if (status === 'awaiting_approval') return 'agent_approval_needed';
  if (isFailureNotice(status)) return 'agent_failed';
  return undefined;
}

function shortTitle(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 60 ? `${trimmed.slice(0, 57)}…` : trimmed;
}

export interface ScheduleCompletionNotice {
  userId: string;
  taskId: string;
  taskName: string;
  status:
    'success' | 'failed' | 'timeout' | 'cancelled' | 'awaiting_approval' | 'paused' | 'skipped';
  runId?: string;
  reason?: ScheduleNoticeReason;
  approvalStep?: number;
  approvalSummary?: string;
}

/**
 * One notice per run, and a run that also paused its schedule sends the pause
 * as a second notice, so the pause has its own key.
 */
export function scheduleNoticeKey(
  prefix: string,
  notice: Pick<ScheduleCompletionNotice, 'status' | 'approvalStep'> & { runId: string },
): string {
  if (notice.status === 'awaiting_approval') {
    return `${prefix}:${notice.runId}:approval:${notice.approvalStep ?? 0}`;
  }
  if (notice.status === 'paused') return `${prefix}:${notice.runId}:paused`;
  return `${prefix}:${notice.runId}`;
}

export function scheduleNoticeTarget(taskId: string, chatId: string | null): NotificationTarget {
  return chatId ? { kind: 'chat', id: chatId } : { kind: 'schedule', id: taskId };
}

export function scheduleNoticeUrl(taskId: string, chatId: string | null): string {
  return chatId
    ? productLinkUrl(SITE_URL, 'chat', chatId)
    : productLinkUrl(SITE_URL, 'schedule', taskId);
}

function noticeCopy(
  notice: ScheduleCompletionNotice,
  startsOnEvents: boolean,
): {
  title: string;
  body: string;
  severity: 'success' | 'error' | 'warning';
} {
  const name = shortTitle(notice.taskName);
  if (notice.status === 'awaiting_approval') {
    const waiting = startsOnEvents
      ? `A run of “${name}” is waiting for you to`
      : `“${name}” is paused until you`;
    const step = notice.approvalSummary ? `: ${notice.approvalSummary}` : ' its next step';
    return {
      title: 'Scheduled task needs your approval',
      body: `${waiting} approve or deny${step}.${startsOnEvents ? ` ${SCHEDULE_EVENTS_DURING_APPROVAL_TEXT}` : ''}`,
      severity: 'warning',
    };
  }
  if (notice.status === 'success') {
    return { title: 'Scheduled task finished', body: `“${name}” completed.`, severity: 'success' };
  }
  if (notice.status === 'paused') {
    return {
      title: 'Scheduled task paused',
      body: `“${name}” ${SCHEDULE_PAUSED_FOR_CREDIT_CAP_TEXT}`,
      severity: 'warning',
    };
  }
  if (notice.status === 'skipped') {
    return {
      title: 'Scheduled task skipped',
      body: `“${name}” did not run. ${scheduleSkipReasonText(notice.reason)}`,
      severity: 'warning',
    };
  }
  return {
    title: 'Scheduled task failed',
    body: `“${name}” ${notice.status === 'timeout' ? 'timed out' : 'failed'}.`,
    severity: 'error',
  };
}

export async function notifyScheduleCompleted(
  db: DatabaseAdapter,
  notice: ScheduleCompletionNotice,
  options: { email?: boolean; preferences?: SchedulePreferences } = {},
): Promise<{ pushed: boolean; emailed: boolean }> {
  const includeEmail = options.email ?? true;
  const none = { pushed: false, emailed: false };
  try {
    if (notice.status === 'cancelled') return none;
    const loaded =
      options.preferences ?? (await loadSchedulePreferences(db, notice.userId, notice));
    if (!loaded.enabled) return none;
    const chatId = notice.status === 'awaiting_approval' ? null : (loaded.chatId ?? null);

    const { title, body, severity } = noticeCopy(notice, loaded.startsOnEvents === true);
    const quietHoursType = scheduleQuietHoursType(notice.status);

    const recorded = await recordNotification(db, {
      userId: notice.userId,
      category: 'schedule',
      severity,
      title,
      message: body,
      target: scheduleNoticeTarget(notice.taskId, chatId),
      dedupeKey: notice.runId
        ? scheduleNoticeKey('schedule-run', { ...notice, runId: notice.runId })
        : null,
    });

    if (!recorded.recorded) return none;
    const preferences = { ...loaded, email: includeEmail && loaded.email };
    if (!preferences.push && !preferences.email) return none;

    const [pushResult, emailResult] = await Promise.all([
      preferences.push
        ? sendPushToUser(
            notice.userId,
            {
              title,
              body,
              data: {
                type: 'schedule_run',
                taskId: notice.taskId,
                ...(chatId ? { conversationId: chatId } : {}),
              },
              ...(quietHoursType ? { quietHoursType } : {}),
            },
            // The opt-in behind `preferences.push` is settings' "Mobile push",
            // described there as the AGI app on signed-in devices. Browsers
            // consent separately and are not covered by it.
            { expo: true, web: false },
          ).catch(() => null)
        : Promise.resolve(null),
      preferences.email && preferences.email_address
        ? sendScheduleCompletionEmail({
            to: preferences.email_address,
            taskName: notice.taskName,
            status: notice.status,
            ...(notice.reason ? { reason: notice.reason } : {}),
            scheduleUrl: scheduleNoticeUrl(notice.taskId, chatId),
            ...(notice.runId
              ? {
                  idempotencyKey: scheduleNoticeKey('schedule-email', {
                    ...notice,
                    runId: notice.runId,
                  }),
                }
              : {}),
            ...(notice.approvalSummary ? { approvalSummary: notice.approvalSummary } : {}),
            startsOnEvents: loaded.startsOnEvents === true,
          }).catch(() => null)
        : Promise.resolve(null),
    ]);

    return {
      pushed: (pushResult?.sent ?? 0) > 0,
      emailed: emailResult?.delivered === true,
    };
  } catch (error) {
    logger.warn({ error, taskId: notice.taskId }, '[notifications] schedule notify failed');
    return none;
  }
}
