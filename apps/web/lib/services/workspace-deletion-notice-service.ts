import 'server-only';

import { createHash } from 'node:crypto';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { notificationTargetHref } from '@/features/notifications/lib/notification-target';
import type { JobHandlerContext } from '@/lib/jobs/job-drain';
import { PermanentJobError, enqueueJob } from '@/lib/jobs/job-service';
import { logger } from '@/lib/logger';
import { absoluteUrl } from '@/lib/seo/site';
import { sendWorkspaceDeletionEmail } from './notification-email-service';
import { recordNotification } from './notification-service';

const WORKSPACE_DELETION_JOB_KIND = 'notifications.workspace-deletion';
/** How long before the erasure every member is told a second time. */
const WORKSPACE_DELETION_REMINDER_DAYS = 3;
const MEMBERS_PER_PAGE = 20;
const PAGE_BUDGET_MS = 15_000;
const EXPORT_SECTION = 'privacy';

const PHASES = ['scheduled', 'reminder', 'cancelled'] as const;
type WorkspaceDeletionPhase = (typeof PHASES)[number];

export interface WorkspaceDeletionNotice {
  organizationId: string;
  phase: WorkspaceDeletionPhase;
  /** The erasure date, or for a cancellation the moment it was cancelled. */
  at: Date;
  /** Left out of the notice: the person who did this already saw the answer. */
  actorId?: string | null;
}

function noticeKey(notice: Pick<WorkspaceDeletionNotice, 'organizationId' | 'phase' | 'at'>) {
  return `workspace-deletion:${notice.organizationId}:${notice.phase}:${notice.at.toISOString()}`;
}

/** Queues the notice for every member. The change it describes is already made, so this never throws. */
export async function startWorkspaceDeletionNotice(
  db: DatabaseAdapter,
  notice: WorkspaceDeletionNotice,
): Promise<void> {
  try {
    await enqueueJob(db, {
      kind: WORKSPACE_DELETION_JOB_KIND,
      organizationId: notice.organizationId,
      idempotencyKey: noticeKey(notice),
      payload: {
        phase: notice.phase,
        at: notice.at.toISOString(),
        actorId: notice.actorId ?? null,
        after: null,
      },
    });
  } catch (error) {
    logger.error(
      { error, organizationId: notice.organizationId, phase: notice.phase },
      'Workspace members were not told about a change to its deletion',
    );
  }
}

/** Queues one reminder for each workspace whose erasure is close. */
export async function startWorkspaceDeletionReminders(db: DatabaseAdapter): Promise<number> {
  try {
    const due = await db.query<{ id: string; scheduled_for: string | Date }>(
      `select id, deletion_scheduled_for as scheduled_for
         from public.organizations
        where deletion_scheduled_for > now()
          and deletion_scheduled_for <= now() + make_interval(days => $1)
        order by deletion_scheduled_for`,
      [WORKSPACE_DELETION_REMINDER_DAYS],
    );
    for (const workspace of due) {
      await startWorkspaceDeletionNotice(db, {
        organizationId: workspace.id,
        phase: 'reminder',
        at: new Date(workspace.scheduled_for),
      });
    }
    return due.length;
  } catch (error) {
    logger.error({ error }, 'Workspace deletion reminders could not be queued');
    return 0;
  }
}

function readNotice(context: JobHandlerContext): Required<WorkspaceDeletionNotice> & {
  after: string | null;
} {
  const { payload, organizationId } = context.job;
  const phase = PHASES.find((candidate) => candidate === payload['phase']);
  const at = new Date(typeof payload['at'] === 'string' ? payload['at'] : Number.NaN);
  if (!organizationId || !phase || Number.isNaN(at.getTime())) {
    throw new PermanentJobError('Workspace deletion notice payload is malformed');
  }
  const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
  return {
    organizationId,
    phase,
    at,
    actorId: text(payload['actorId']),
    after: text(payload['after']),
  };
}

/** The workspace's name while the notice is still true, or null once the schedule moved on. */
async function readWorkspace(
  db: DatabaseAdapter,
  notice: WorkspaceDeletionNotice,
): Promise<string | null> {
  const [row] = await db.query<{ name: string }>(
    `select name
       from public.organizations
      where id = $1
        and case when $2 = 'cancelled' then deletion_scheduled_for is null
                 else date_trunc('milliseconds', deletion_scheduled_for) = $3::timestamptz end`,
    [notice.organizationId, notice.phase, notice.at.toISOString()],
  );
  return row?.name ?? null;
}

function noticeCopy(
  name: string,
  notice: Pick<WorkspaceDeletionNotice, 'phase' | 'at'>,
): { title: string; message: string } {
  if (notice.phase === 'cancelled') {
    return {
      title: `${name} will not be deleted`,
      message: `The deletion of the workspace ${name} was cancelled. Nothing in it was erased, and you can keep working as before.`,
    };
  }
  const date = notice.at.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return {
    title:
      notice.phase === 'reminder'
        ? `${name} will be deleted on ${date}`
        : `${name} is scheduled for deletion`,
    message:
      `The owner of the workspace ${name} asked us to delete it on ${date}. Your chats, projects, ` +
      'files, memories, schedules, connections and API keys in it will be erased and cannot be ' +
      'restored. To keep a copy, export your data in Settings > Privacy before that date. The ' +
      'owner can cancel the deletion until then.',
  };
}

export async function deliverWorkspaceDeletionNotice(
  context: JobHandlerContext,
  now: () => number = Date.now,
): Promise<Record<string, unknown>> {
  const notice = readNotice(context);
  const name = await readWorkspace(context.db, notice);
  if (!name) return { skipped: 'schedule_changed' };

  const members = await context.db.query<{ user_id: string; email: string | null }>(
    `select member.user_id, profile.email
       from public.organization_members member
       left join public.profiles profile on profile.id = member.user_id
      where member.organization_id = $1
        and member.status = 'active'
        and ($2::text is null or member.user_id <> $2)
        and ($3::text is null or member.user_id > $3)
      order by member.user_id
      limit $4`,
    [notice.organizationId, notice.actorId, notice.after, MEMBERS_PER_PAGE + 1],
  );

  const { title, message } = noticeCopy(name, notice);
  const key = noticeKey(notice);
  const exportHref =
    notice.phase === 'cancelled' ? null : notificationTargetHref('settings', EXPORT_SECTION);
  const startedAt = now();
  let last: string | null = null;
  let told = 0;
  let unsent = 0;
  for (const member of members.slice(0, MEMBERS_PER_PAGE)) {
    if (context.signal.aborted) throw new Error('Workspace deletion notice page ran out of time');
    if (told > 0 && now() - startedAt >= PAGE_BUDGET_MS) break;
    const { failed } = await recordNotification(context.db, {
      userId: member.user_id,
      category: 'general',
      severity: notice.phase === 'cancelled' ? 'info' : 'warning',
      title,
      message,
      target: exportHref ? { kind: 'settings', id: EXPORT_SECTION } : null,
      dedupeKey: key,
    });
    const sent = member.email
      ? await sendWorkspaceDeletionEmail({
          to: member.email,
          title,
          message,
          exportUrl: exportHref ? absoluteUrl(exportHref) : null,
          idempotencyKey: `${key}:${createHash('sha256').update(member.user_id).digest('hex').slice(0, 32)}`,
        })
      : null;
    if (failed || (sent && !sent.delivered && sent.retryable === true)) unsent += 1;
    last = member.user_id;
    told += 1;
  }

  if (last !== null && told < members.length) {
    await enqueueJob(context.db, {
      kind: WORKSPACE_DELETION_JOB_KIND,
      organizationId: notice.organizationId,
      idempotencyKey: `${key}:after:${createHash('sha256').update(last).digest('hex').slice(0, 32)}`,
      payload: { ...context.job.payload, after: last },
    });
  }
  // A second pass repeats nobody: the notice and the email both carry a key of their own.
  if (unsent > 0) {
    throw new Error(`Workspace deletion notice did not reach ${unsent} member(s); it runs again`);
  }
  return { phase: notice.phase, told };
}
