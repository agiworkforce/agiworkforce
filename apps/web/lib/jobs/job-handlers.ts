import 'server-only';

import { driveImageGenerationJob } from '@/app/api/media/image/lib/image-job-drain';
import { runVoiceFundingCheckJob } from '@/app/api/voice/live/sessions/lib/voice-session-schedule';
import { retryAccountProviderStep } from '@/lib/server/admin-account-actions';
import { deliverContentReportAlert } from '@/lib/server/content-report-alerts';
import { createClaimedUserScopedDb } from '@/lib/server/claimed-user-scope-db';
import {
  buildDataExportArchiveVolume,
  expireDataExportArchive,
  sendDataExportReadyEmailJob,
} from '@/lib/server/data-export-archive';
import { deletePrivateObject } from '@/lib/server/object-storage';
import {
  deleteProjectKnowledgeObject,
  isProjectKnowledgeUploadKey,
} from '@/lib/server/project-knowledge-object-storage';
import { runProjectKnowledgeCleanup } from '@/lib/server/project-knowledge-cleanup';
import {
  eraseScheduledAccount,
  reEraseTombstonedAccount,
} from '@/lib/server/scheduled-account-erasure';
import { drainAuditDestination } from '@/lib/services/audit-streaming-service';
import {
  deliverDeveloperWebhookJob,
  queueDeveloperWebhookEvent,
} from '@/lib/services/developer-webhook-service';
import { logger } from '@/lib/logger';
import { recordNotificationDelivery } from '@/lib/observability/metrics';
import { sendScheduleCompletionEmail } from '@/lib/services/notification-email-service';
import { resumeDeferredPush, type PushMessage } from '@/lib/services/push-notification-service';
import { deliverProductUpdatePage } from '@/lib/services/product-update-notification-service';
import { recordResearchReportSettledCost } from '@/lib/services/research-report-service';
import {
  loadSchedulePreferences,
  notifyScheduleCompleted,
  scheduleNoticeKey,
  scheduleNoticeUrl,
  scheduleQuietHoursType,
} from '@/lib/services/schedule-notification-service';
import {
  readScheduleNoticeReason,
  type ScheduleNoticeReason,
} from '@/lib/services/schedule-notice-reasons';
import { QuietHoursUnreadableError, quietHoursEndFor } from '@/lib/services/quiet-hours-service';
import { deliverWorkspaceDeletionNotice } from '@/lib/services/workspace-deletion-notice-service';
import { fireEventTriggerJob } from '@/lib/triggers/trigger-fire';
import { runMcpTaskPollJob } from '@/lib/connectors/mcp-background-task-jobs';
import { analyzeReportJob } from '@/lib/improvement/intake/analyze-report-job';
import { notifyReporterJob } from '@/lib/improvement/notices/notify-reporter-job';
import {
  DEVICE_REVOCATION_REASONS,
  revocationIsStale,
  sendRelayRevocation,
  type DeviceRevocationReason,
  type RegistrationSinceRevocation,
} from '@/lib/device-steps/device-registry';

import type { JobHandlerContext, JobHandlerRegistry } from './job-drain';
import { PermanentJobError, enqueueJob } from './job-service';

type ScheduleNoticeStatus =
  'success' | 'failed' | 'timeout' | 'awaiting_approval' | 'paused' | 'skipped';

interface ScheduleNoticePayload {
  taskId: string;
  taskName: string;
  status: ScheduleNoticeStatus;
  runId: string;
  reason?: ScheduleNoticeReason;
  approvalStep?: number;
  approvalSummary?: string;
}

const SCHEDULE_NOTICE_STATUSES: readonly ScheduleNoticeStatus[] = [
  'success',
  'failed',
  'timeout',
  'awaiting_approval',
  'paused',
  'skipped',
];

function requireAccount(context: JobHandlerContext): string {
  if (!context.job.userId) throw new PermanentJobError('This job carries no account to act for');
  return context.job.userId;
}

function readScheduleNotice(payload: Record<string, unknown>): ScheduleNoticePayload {
  const taskId = typeof payload['taskId'] === 'string' ? payload['taskId'] : '';
  const runId = typeof payload['runId'] === 'string' ? payload['runId'] : '';
  const taskName = typeof payload['taskName'] === 'string' ? payload['taskName'] : '';
  const status = SCHEDULE_NOTICE_STATUSES.find((candidate) => candidate === payload['status']);
  if (!taskId || !runId || !status) {
    throw new PermanentJobError('Schedule notification payload is malformed');
  }
  const reason = readScheduleNoticeReason(status, payload['reason']);
  if ((status === 'paused' || status === 'skipped') && !reason) {
    throw new PermanentJobError('Schedule notification payload names no reason');
  }
  const approvalStep = payload['approvalStep'];
  const approvalSummary = payload['approvalSummary'];
  return {
    taskId,
    runId,
    taskName,
    status,
    ...(reason ? { reason } : {}),
    ...(typeof approvalStep === 'number' ? { approvalStep } : {}),
    ...(typeof approvalSummary === 'string' ? { approvalSummary } : {}),
  };
}

function readString(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  if (typeof value !== 'string' || !value.trim()) {
    throw new PermanentJobError(`Job payload is missing ${key}`);
  }
  return value.trim();
}

async function announceScheduleCompletion(
  context: JobHandlerContext,
): Promise<Record<string, unknown>> {
  const userId = requireAccount(context);
  const notice = readScheduleNotice(context.job.payload);
  const scopedDb = createClaimedUserScopedDb(context.db, {
    userId,
    organizationId: context.job.organizationId,
  });

  const preferences = await loadSchedulePreferences(scopedDb, userId, notice);
  let emailQueued = false;
  if (preferences.email && preferences.email_address) {
    const heldUntil = await quietHoursEndFor(
      scopedDb,
      userId,
      new Date(),
      scheduleQuietHoursType(notice.status),
    ).catch((error: unknown) => {
      if (error instanceof QuietHoursUnreadableError) return null;
      throw error;
    });
    await enqueueJob(context.db, {
      kind: 'email.schedule-completed',
      userId,
      organizationId: context.job.organizationId,
      idempotencyKey: scheduleNoticeKey('schedule-email', notice),
      payload: { ...notice },
      ...(heldUntil ? { runAfter: heldUntil } : {}),
    });
    emailQueued = true;
  }

  const delivered = await notifyScheduleCompleted(
    scopedDb,
    { userId, ...notice },
    { email: false, preferences },
  );
  // Developer webhooks describe runs that ended. A schedule its credit cap
  // paused, or an occurrence a policy skipped, has no event of its own yet.
  if (notice.status === 'paused' || notice.status === 'skipped') {
    return { pushed: delivered.pushed, emailQueued };
  }
  await queueDeveloperWebhookEvent(
    scopedDb,
    userId,
    notice.status === 'awaiting_approval'
      ? 'task_run.needs_approval'
      : notice.status === 'success'
        ? 'task_run.completed'
        : 'task_run.failed',
    {
      task_id: notice.taskId,
      task_name: notice.taskName,
      run_id: notice.runId,
      status: notice.status,
      ...(notice.approvalSummary ? { approval_summary: notice.approvalSummary } : {}),
    },
    { attemptAfterResponse: false },
  );
  return { pushed: delivered.pushed, emailQueued };
}

async function sendScheduleCompletionEmailJob(
  context: JobHandlerContext,
): Promise<Record<string, unknown>> {
  const userId = requireAccount(context);
  const notice = readScheduleNotice(context.job.payload);
  const scopedDb = createClaimedUserScopedDb(context.db, {
    userId,
    organizationId: context.job.organizationId,
  });

  const preferences = await loadSchedulePreferences(scopedDb, userId, notice);
  if (!preferences.email || !preferences.email_address) return { skipped: 'opted_out' };

  let heldUntil: Date | null;
  try {
    heldUntil = await quietHoursEndFor(
      scopedDb,
      userId,
      new Date(),
      scheduleQuietHoursType(notice.status),
    );
  } catch (error) {
    if (!(error instanceof QuietHoursUnreadableError) || !context.isFinalAttempt) throw error;
    logger.error(
      { error, userId, runId: notice.runId },
      '[notifications] quiet hours stayed unreadable; the schedule email is not sent',
    );
    recordNotificationDelivery({
      channel: 'email',
      outcome: 'failed',
      reason: 'quiet_hours_unreadable_expired',
    });
    return { skipped: 'quiet_hours_unreadable' };
  }
  if (heldUntil) {
    await enqueueJob(context.db, {
      kind: 'email.schedule-completed',
      userId,
      organizationId: context.job.organizationId,
      idempotencyKey: `${scheduleNoticeKey('schedule-email', notice)}:quiet:${heldUntil.toISOString()}`,
      payload: { ...notice },
      runAfter: heldUntil,
    });
    return { deferredUntil: heldUntil.toISOString() };
  }

  const result = await sendScheduleCompletionEmail({
    to: preferences.email_address,
    taskName: notice.taskName,
    status: notice.status,
    ...(notice.reason ? { reason: notice.reason } : {}),
    scheduleUrl: scheduleNoticeUrl(notice.taskId, preferences.chatId ?? null),
    idempotencyKey: scheduleNoticeKey('schedule-email', notice),
    ...(notice.approvalSummary ? { approvalSummary: notice.approvalSummary } : {}),
    startsOnEvents: preferences.startsOnEvents === true,
  });
  if (result.delivered) return { delivered: true, providerMessageId: result.providerMessageId };
  if (result.reason === 'not_configured') return { skipped: 'not_configured' };
  if (
    result.reason === 'invalid_recipient' ||
    (result.reason === 'rejected' && !result.retryable)
  ) {
    throw new PermanentJobError(`The provider refused the message: ${result.detail}`);
  }
  throw new Error(`Schedule email could not be sent (${result.reason}): ${result.detail}`);
}

function readDeferredPush(payload: Record<string, unknown>): {
  message: PushMessage;
  transports: { expo: boolean; web: boolean };
} {
  const message = payload['message'];
  const transports = payload['transports'];
  if (typeof message !== 'object' || message === null || Array.isArray(message)) {
    throw new PermanentJobError('Deferred push payload carries no message');
  }
  const { title, body, data, quietHoursType } = message as Record<string, unknown>;
  if (typeof title !== 'string' || typeof body !== 'string') {
    throw new PermanentJobError('Deferred push payload is malformed');
  }
  const flags = (typeof transports === 'object' && transports !== null ? transports : {}) as Record<
    string,
    unknown
  >;
  const readable = (value: unknown): value is Record<string, string> =>
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.values(value).every((entry) => typeof entry === 'string');
  return {
    message: {
      title,
      body,
      ...(readable(data) ? { data } : {}),
      ...(typeof quietHoursType === 'string' ? { quietHoursType } : {}),
    },
    transports: { expo: flags['expo'] === true, web: flags['web'] === true },
  };
}

async function deliverDeferredPush(context: JobHandlerContext): Promise<Record<string, unknown>> {
  const userId = requireAccount(context);
  const { message, transports } = readDeferredPush(context.job.payload);
  return resumeDeferredPush(userId, message, transports, context.isFinalAttempt);
}

async function deliverAuditStream(context: JobHandlerContext): Promise<Record<string, unknown>> {
  const organizationId = context.job.organizationId;
  if (!organizationId) throw new PermanentJobError('Audit stream job carries no workspace');
  const result = await drainAuditDestination(context.db, organizationId);
  if (result.status === 'failed') {
    throw new Error(result.error ?? 'The destination did not accept the delivery');
  }
  return {
    delivered: result.delivered,
    status: result.status,
    ...(result.error ? { detail: result.error } : {}),
  };
}

async function eraseAccountOnSchedule(
  context: JobHandlerContext,
): Promise<Record<string, unknown>> {
  const subjectUserId = readString(context.job.payload, 'subjectUserId');
  const mode = context.job.payload['mode'] === 'resweep' ? 'resweep' : 'scheduled';
  const result =
    mode === 'resweep'
      ? await reEraseTombstonedAccount(subjectUserId)
      : await eraseScheduledAccount(subjectUserId);
  if (result.status === 'failed') {
    throw new Error(`Account erasure stopped at the ${result.stage} stage: ${result.detail}`);
  }
  return { mode, ...result };
}

const CHAT_ATTACHMENTS_PREFIX = 'chat-attachments/';

async function purgeUploadObject(context: JobHandlerContext): Promise<Record<string, unknown>> {
  const objectKey = readString(context.job.payload, 'objectKey');
  const isChatUpload =
    context.job.payload['projectId'] === undefined && objectKey.startsWith(CHAT_ATTACHMENTS_PREFIX);
  if (isChatUpload) {
    await deletePrivateObject(objectKey);
    return { objectKey, deleted: true };
  }
  const projectId = readString(context.job.payload, 'projectId');
  // A sealed key holds bytes that stored rows reference, and another project's
  // upload is not this job's to remove.
  if (
    !isProjectKnowledgeUploadKey(objectKey) ||
    !objectKey.startsWith(`knowledge-files/projects/${projectId}/`)
  ) {
    throw new PermanentJobError('The object is not an upload of the project this job names');
  }
  await deleteProjectKnowledgeObject(objectKey);
  return { objectKey, deleted: true };
}

async function settleResearchReportCost(
  context: JobHandlerContext,
): Promise<Record<string, unknown>> {
  const userId = requireAccount(context);
  const requestId = readString(context.job.payload, 'requestId');
  const settledCostMicrousd = context.job.payload['settledCostMicrousd'];
  if (typeof settledCostMicrousd !== 'number' || !Number.isFinite(settledCostMicrousd)) {
    throw new PermanentJobError('Research settlement payload carries no cost');
  }
  const scopedDb = createClaimedUserScopedDb(context.db, {
    userId,
    organizationId: context.job.organizationId,
  });
  await recordResearchReportSettledCost(scopedDb, { userId, requestId, settledCostMicrousd });
  return { requestId, settledCostMicrousd };
}

/**
 * A device unlinked while the relay was down still holds a live socket; this
 * retries the relay's revoke until it answers.
 */
async function retryRelayRevocation(context: JobHandlerContext): Promise<Record<string, unknown>> {
  const deviceId = readString(context.job.payload, 'deviceId');
  const reason = readString(context.job.payload, 'reason');
  if (!(DEVICE_REVOCATION_REASONS as readonly string[]).includes(reason)) {
    throw new PermanentJobError('Device revocation job names no known reason');
  }
  const userId = requireAccount(context);
  const revokedAt =
    typeof context.job.payload['revokedAt'] === 'string'
      ? context.job.payload['revokedAt']
      : context.job.createdAt;
  // A retry can run hours later. A device re-paired since then must not be
  // revoked by the stale job, so the registry is read again first.
  const [registration] = await createClaimedUserScopedDb(context.db, {
    userId,
    organizationId: context.job.organizationId,
  }).query<RegistrationSinceRevocation>(
    `select remote_enabled, last_seen_at::text as last_seen_at
       from device_registrations
      where id = $1 and user_id = $2
      limit 1`,
    [deviceId, userId],
  );
  if (revocationIsStale(reason as DeviceRevocationReason, revokedAt, registration ?? null)) {
    return { deviceId, skipped: 'device re-paired since the revocation' };
  }
  const relay = await sendRelayRevocation(deviceId, reason as DeviceRevocationReason);
  if (!relay.configured) throw new PermanentJobError('The signaling relay is not configured');
  if (!relay.reachable) throw new Error('The signaling relay did not take the revoke');
  return { deviceId, closed: relay.closed };
}

export const BACKGROUND_JOB_HANDLERS: JobHandlerRegistry = {
  'webhooks.signaling-device-revoke': retryRelayRevocation,
  'webhooks.identity-account-status': retryAccountProviderStep,
  'notifications.schedule-completed': announceScheduleCompletion,
  'notifications.deferred-push': deliverDeferredPush,
  'notifications.product-update': async (context) => ({
    ...(await deliverProductUpdatePage(context)),
  }),
  'notifications.workspace-deletion': (context) => deliverWorkspaceDeletionNotice(context),
  'email.schedule-completed': sendScheduleCompletionEmailJob,
  'webhooks.audit-stream-delivery': deliverAuditStream,
  'webhooks.developer-delivery': deliverDeveloperWebhookJob,
  'data-deletion.scheduled-account-erasure': eraseAccountOnSchedule,
  'data-deletion.project-knowledge-object': runProjectKnowledgeCleanup,
  'file-processing.purge-upload-object': purgeUploadObject,
  'research.settle-report-cost': settleResearchReportCost,
  'event-triggers.fire': fireEventTriggerJob,
  'media-generation.image-attempt': driveImageGenerationJob,
  'data-export.build-archive': buildDataExportArchiveVolume,
  'data-export.expire-archive': expireDataExportArchive,
  'email.data-export-ready': sendDataExportReadyEmailJob,
  'email.content-report': deliverContentReportAlert,
  'voice.funding-check': runVoiceFundingCheckJob,
  'mcp-tasks.poll': runMcpTaskPollJob,
  'improvement.analyze-report': analyzeReportJob,
  'improvement.notify-reporter': notifyReporterJob,
};
