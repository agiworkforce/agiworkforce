import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  AGI_WORK_MODE,
  PRODUCT_NAMES,
  productLinkPath,
  type CloudCodeAgentStopReason,
} from '@agiworkforce/types';
import {
  AGENT_THREAD_CARD_TITLE_MAX_CHARS,
  DEFAULT_AGENT_THREAD_SETTINGS,
  codeSessionActivityNotice,
  type AgentNotifyLevel,
  type AgentThreadCard,
  type LocalCodeSessionActivity,
} from '@agiworkforce/cloud-contracts';
import { logger } from '@/lib/logger';
import type { NotificationSeverity } from '@/features/notifications/lib/notification-target';
import { recordNotification } from './notification-service';
import { toolApprovalLabel } from '@/lib/tool-copy';
import { sendPushToUser } from './push-notification-service';
import { trackProductAnalyticsEvent } from '@/lib/server/product-analytics';

/**
 * Preference key for cloud agent lifecycle push.
 *
 * `schedule-notification-service` gates on an opt-IN key because a scheduled
 * run is a background convenience the user may never have asked to hear about.
 * An agent run the user started themselves, and that is now blocked on them,
 * or has just stopped, is operational, so this key is opt-OUT: only an
 * explicit `false` silences it. The device still has the final say, because
 * mobile's `notificationPrefsStore` categories suppress display per event type.
 */
export const AGENT_PUSH_PREFERENCE_KEY = 'mobilePushAgentActivity';

export type AgentRunNotificationEvent =
  'approval_required' | 'input_required' | 'completed' | 'failed';

/**
 * `data.type` values `apps/mobile/services/notifications.ts` switches on. A
 * value outside this set falls through the client's `default:` branch and
 * opens app home, so these must stay in step with `NotificationEventType`.
 */
const MOBILE_NOTIFICATION_TYPE: Record<AgentRunNotificationEvent, string> = {
  approval_required: 'agent_approval_needed',
  input_required: 'agent_approval_needed',
  completed: 'task_completed',
  failed: 'agent_failed',
};

/** Mirrors the priorities `companionNotifications.ts` uses for the same events. */
const MOBILE_PRIORITY: Record<AgentRunNotificationEvent, string> = {
  approval_required: 'high',
  input_required: 'high',
  completed: 'normal',
  failed: 'critical',
};

/** Routes mobile's `isAllowedRoute` accepts; anything else the client drops. */
const MOBILE_RUN_ROUTE = '/(app)/tasks';

const FEED_SEVERITY: Record<AgentRunNotificationEvent, NotificationSeverity> = {
  approval_required: 'warning',
  input_required: 'warning',
  completed: 'success',
  failed: 'error',
};

const RESEARCH_MOBILE_ROUTE = '/(app)/reports';

const RESEARCH_WORK_MODE = 'research';

const CHAT_WORK_MODE = 'chat';

async function loadAgentPushPreference(db: DatabaseAdapter, userId: string): Promise<boolean> {
  try {
    const [row] = await db.query<{ notifications: unknown }>(
      `select coalesce(us.settings -> 'notifications', '{}'::jsonb) as notifications
         from public.profiles as p
         left join public.user_settings as us on us.user_id = p.id
        where p.id = $1
        limit 1`,
      [userId],
    );
    const preferences =
      row?.notifications &&
      typeof row.notifications === 'object' &&
      !Array.isArray(row.notifications)
        ? (row.notifications as Record<string, unknown>)
        : {};
    return preferences[AGENT_PUSH_PREFERENCE_KEY] !== false;
  } catch (error) {
    // Fail open: the send itself reads `mobile_devices`, so a database outage
    // still ends in a no-op rather than an unwanted push.
    logger.warn({ error, userId }, '[notifications] could not read agent push preference');
    return true;
  }
}

function shortLabel(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 60 ? `${trimmed.slice(0, 57)}…` : trimmed;
}

export interface AgentRunNotice {
  userId: string;
  runId: string;
  event: AgentRunNotificationEvent;
  /** Qualified name of the tool the run is blocked on, when there is one. */
  toolName?: string | null;
  workMode?: string;
}

function failedRunNotice(workMode: string | undefined): { title: string; body: string } {
  if (workMode === AGI_WORK_MODE) {
    return {
      title: `${PRODUCT_NAMES.work} task failed`,
      body: `Your ${PRODUCT_NAMES.work} task stopped before it finished.`,
    };
  }
  if (workMode === RESEARCH_WORK_MODE) {
    return { title: 'Research failed', body: 'Your research stopped before it finished.' };
  }
  return { title: 'Agent run failed', body: 'Your agent stopped before it finished.' };
}

function describeAgentRunEvent(notice: AgentRunNotice): { title: string; body: string } {
  // The notice carries the tool's id (execute_code); the person knows the
  // label the approval card shows (Run code).
  const tool = notice.toolName
    ? shortLabel(toolApprovalLabel(notice.toolName) ?? notice.toolName)
    : null;
  switch (notice.event) {
    case 'approval_required':
      return {
        title: 'Approval needed',
        body: tool
          ? `Your agent is waiting for you to approve: ${tool}.`
          : 'Your agent is waiting for your approval.',
      };
    case 'input_required':
      return {
        title: 'Your agent has a question',
        body: tool
          ? `“${tool}” needs more information before it can continue.`
          : 'Your agent needs more information before it can continue.',
      };
    case 'completed':
      return { title: 'Agent run finished', body: 'Your agent finished its run.' };
    case 'failed':
      return failedRunNotice(notice.workMode);
  }
}

function isTerminalRunEvent(event: AgentRunNotice['event']): boolean {
  return event === 'completed' || event === 'failed';
}

export function trackAgentRunOutcome(notice: Pick<AgentRunNotice, 'userId' | 'event'>): void {
  if (!isTerminalRunEvent(notice.event)) return;
  trackProductAnalyticsEvent(
    { userId: notice.userId },
    {
      name: 'work_run_finished',
      surface: 'web',
      outcome: notice.event === 'completed' ? 'succeeded' : 'failed',
    },
  );
}

/**
 * What a person is told about, in the words the notify level is set in: a run
 * that needs them, a deliverable to look over, a failure, or a plain finish.
 */
export type AgentPushOutcome = 'needs_you' | 'ready_for_review' | 'failed' | 'done';

const PUSH_OUTCOMES_BY_NOTIFY_LEVEL: Readonly<
  Record<AgentNotifyLevel, ReadonlySet<AgentPushOutcome>>
> = {
  all: new Set<AgentPushOutcome>(['needs_you', 'ready_for_review', 'failed', 'done']),
  needs_me: new Set<AgentPushOutcome>(['needs_you', 'ready_for_review', 'failed']),
  off: new Set<AgentPushOutcome>(),
};

/** Whether a person at this notify level for an agent gets a push for this outcome. */
export function agentPushWanted(level: AgentNotifyLevel, outcome: AgentPushOutcome): boolean {
  return PUSH_OUTCOMES_BY_NOTIFY_LEVEL[level].has(outcome);
}

interface AgentRunContext {
  agentId: string;
  state: string;
  title: string | null;
  workMode: string;
}

async function loadAgentRunContext(
  db: DatabaseAdapter,
  notice: AgentRunNotice,
): Promise<AgentRunContext | null> {
  try {
    const [row] = await db.query<{
      agent_id: string | null;
      state: string;
      title: string | null;
      work_mode: string;
    }>(
      `select runs.agent_id::text as agent_id, runs.state, runs.work_mode, conversation.title
         from public.cloud_agent_runs as runs
         left join public.web_conversations as conversation
           on conversation.id = runs.conversation_id
          and conversation.organization_id is not distinct from runs.organization_id
          and conversation.deleted_at is null
        where runs.id = $1 and runs.user_id = $2
        limit 1`,
      [notice.runId, notice.userId],
    );
    return row?.agent_id
      ? { agentId: row.agent_id, state: row.state, title: row.title, workMode: row.work_mode }
      : null;
  } catch (error) {
    logger.warn({ error, runId: notice.runId }, '[notifications] could not read the run’s agent');
    return null;
  }
}

function pushOutcomeOf(event: AgentRunNotificationEvent, runState: string): AgentPushOutcome {
  if (event === 'approval_required' || event === 'input_required') return 'needs_you';
  if (event === 'failed') return 'failed';
  return runState === 'ready_for_review' ? 'ready_for_review' : 'done';
}

function threadCardFor(
  notice: AgentRunNotice,
  run: AgentRunContext,
  copy: { title: string; body: string },
  outcome: AgentPushOutcome,
): AgentThreadCard {
  const needsYou = outcome === 'needs_you';
  const status = needsYou ? 'needs_input' : outcome === 'done' ? 'done' : outcome;
  return {
    kind: needsYou ? 'question' : 'result',
    source: { type: 'run', runId: notice.runId },
    title: run.title?.trim().slice(0, AGENT_THREAD_CARD_TITLE_MAX_CHARS) || copy.title,
    summary: copy.body,
    status,
    link: productLinkPath('work', notice.runId),
  };
}

interface AgentThreadReport {
  agentId: string;
  conversationId: string;
  push: boolean;
}

/**
 * Reports the event to the thread of the agent the run belongs to, and decides
 * from that person's notify level whether it also earns a push. Null for a run
 * no agent owns, an agent with no thread to report to, or a card that could not
 * be written: the caller then notifies the way it did before agents.
 *
 * A background run gets a card. A chat turn waiting on the person does not: it
 * is in the thread already, showing its own approval, and a card posted behind
 * it would take the end of the thread while the turn is still streaming. It
 * still gets the thread's link and the person's notify level.
 *
 * Needs-you events push every time they arrive, as they always did. A result
 * pushes only when its card is new, so a replayed completion stays quiet.
 */
async function reportToAgentThread(
  db: DatabaseAdapter,
  notice: AgentRunNotice,
  copy: { title: string; body: string },
): Promise<AgentThreadReport | null> {
  const run = await loadAgentRunContext(db, notice);
  if (!run) return null;
  const outcome = pushOutcomeOf(notice.event, run.state);
  try {
    // Loaded on use: the thread service reaches the run service through the
    // agent-stop module, and this module is imported by the run service.
    const { readAgentThread } = await import('./custom-agent-service');
    let conversationId: string | undefined;
    let fresh = true;
    if (run.workMode !== CHAT_WORK_MODE) {
      const { postAgentThreadCard } = await import('@/lib/agents/agent-thread-cards');
      const posted = await postAgentThreadCard(db, {
        agentId: run.agentId,
        userId: notice.userId,
        card: threadCardFor(notice, run, copy, outcome),
      });
      if (posted.status === 'no_thread') return null;
      conversationId = posted.conversationId;
      fresh = outcome === 'needs_you' || posted.status === 'posted';
    }
    const thread = await readAgentThread(db, run.agentId, notice.userId).catch((error: unknown) => {
      logger.warn({ error, runId: notice.runId }, '[notifications] could not read the thread');
      return null;
    });
    conversationId ??= thread?.conversationId;
    if (!conversationId) return null;
    const level = thread?.settings.notifyLevel ?? DEFAULT_AGENT_THREAD_SETTINGS.notifyLevel;
    return {
      agentId: run.agentId,
      conversationId,
      push: fresh && agentPushWanted(level, outcome),
    };
  } catch (error) {
    logger.warn({ error, runId: notice.runId }, '[notifications] thread card was not posted');
    return null;
  }
}

/**
 * `data` of a push about an agent run: the thread's conversation id, which the
 * browser's service worker and the phone both open, and the agent id. No run
 * id and no route: either would send a phone to the task list instead.
 */
function agentThreadPushData(
  event: AgentRunNotificationEvent,
  report: AgentThreadReport,
): Record<string, string> {
  return {
    type: MOBILE_NOTIFICATION_TYPE[event],
    priority: MOBILE_PRIORITY[event],
    agentId: report.agentId,
    conversationId: report.conversationId,
    target: 'chat',
    targetId: report.conversationId,
  };
}

export async function notifyAgentRunEvent(
  db: DatabaseAdapter,
  notice: AgentRunNotice,
): Promise<{ pushed: boolean }> {
  const none = { pushed: false };
  try {
    // `AGENT_PUSH_PREFERENCE_KEY` is the mobile app's own switch and governs
    // only the mobile transport. A browser is registered from the web settings
    // toggle and turned off from the same place, so it carries its own consent
    // and is not silenced by a preference set on a phone.
    const { title, body } = describeAgentRunEvent(notice);
    const terminal = isTerminalRunEvent(notice.event);
    trackAgentRunOutcome(notice);
    const thread = await reportToAgentThread(db, notice, { title, body });
    await recordNotification(db, {
      userId: notice.userId,
      category: 'agent_run',
      severity: FEED_SEVERITY[notice.event],
      title,
      message: body,
      target: thread ? { kind: 'agent', id: thread.agentId } : { kind: 'work', id: notice.runId },
      ...(thread ? { agentId: thread.agentId } : {}),
      dedupeKey: terminal ? `agent-run:${notice.runId}:${notice.event}` : null,
    });
    if (thread && !thread.push) return none;

    const toExpo = await loadAgentPushPreference(db, notice.userId);
    const result = await sendPushToUser(
      notice.userId,
      {
        title,
        body,
        data: thread
          ? agentThreadPushData(notice.event, thread)
          : {
              type: MOBILE_NOTIFICATION_TYPE[notice.event],
              priority: MOBILE_PRIORITY[notice.event],
              route: MOBILE_RUN_ROUTE,
              runId: notice.runId,
            },
      },
      { expo: toExpo, web: true },
    ).catch(() => null);

    return { pushed: (result?.sent ?? 0) > 0 };
  } catch (error) {
    logger.warn({ error, runId: notice.runId }, '[notifications] agent notify failed');
    return none;
  }
}

export interface ResearchReportNotice {
  userId: string;
  reportId: string;
  requestId: string;
  title: string;
  status: string;
  sourcesConsulted: number;
  conversationId?: string | null;
  runId?: string | null;
}

function researchReadyPushData(notice: ResearchReportNotice): Record<string, string> {
  return {
    type: 'research_completed',
    priority: 'normal',
    route: RESEARCH_MOBILE_ROUTE,
    target: 'research',
    targetId: notice.reportId,
    ...(notice.conversationId ? { conversationId: notice.conversationId } : {}),
    ...(notice.runId ? { runId: notice.runId } : {}),
  };
}

export async function notifyResearchReportSettled(
  db: DatabaseAdapter,
  notice: ResearchReportNotice,
): Promise<{ recorded: boolean; pushed: boolean }> {
  const none = { recorded: false, pushed: false };
  if (notice.status !== 'completed' && notice.status !== 'failed') return none;
  try {
    const completed = notice.status === 'completed';
    trackProductAnalyticsEvent(
      { userId: notice.userId },
      {
        name: 'research_run_finished',
        surface: 'web',
        outcome: completed ? 'succeeded' : 'failed',
      },
    );
    const label = shortLabel(notice.title) || 'Your research';
    const title = completed ? 'Research report ready' : 'Research did not finish';
    const body = completed
      ? `“${label}” is ready, drawn from ${notice.sourcesConsulted} ${notice.sourcesConsulted === 1 ? 'source' : 'sources'}.`
      : `“${label}” stopped before the report was written.`;

    const { recorded } = await recordNotification(db, {
      userId: notice.userId,
      category: 'research',
      severity: completed ? 'success' : 'error',
      title,
      message: body,
      target: { kind: 'research', id: notice.reportId },
      dedupeKey: `research:${notice.requestId}:${notice.status}`,
    });
    if (!recorded) return none;

    const toExpo = await loadAgentPushPreference(db, notice.userId);
    const result = await sendPushToUser(
      notice.userId,
      {
        title,
        body,
        data: completed
          ? researchReadyPushData(notice)
          : {
              type: 'agent_failed',
              priority: 'critical',
              route: RESEARCH_MOBILE_ROUTE,
              target: 'research',
              targetId: notice.reportId,
            },
      },
      { expo: toExpo, web: true },
    ).catch(() => null);

    return { recorded, pushed: (result?.sent ?? 0) > 0 };
  } catch (error) {
    logger.warn({ error, reportId: notice.reportId }, '[notifications] research notify failed');
    return none;
  }
}

export type CloudCodeTurnNotificationEvent = Extract<
  AgentRunNotificationEvent,
  'approval_required' | 'completed' | 'failed'
>;

export function cloudCodeTurnNotificationEvent(
  stopReason: CloudCodeAgentStopReason,
): CloudCodeTurnNotificationEvent | null {
  switch (stopReason) {
    case 'awaiting_approval':
      return 'approval_required';
    case 'done':
      return 'completed';
    case 'error':
    case 'timeout':
    case 'max_steps':
      return 'failed';
    case 'cancelled':
    case 'denied':
      return null;
  }
}

const CODE_SESSION_PUSH_TYPE: Record<CloudCodeTurnNotificationEvent, string> = {
  approval_required: 'code_session_needs_input',
  completed: 'code_session_completed',
  failed: 'code_session_failed',
};

export interface CloudCodeTurnNotice {
  userId: string;
  sessionId: string;
  sessionTitle: string | null;
  turnId: string;
  event: CloudCodeTurnNotificationEvent;
  approvalStepIndex?: number;
}

function describeCloudCodeTurnEvent(notice: CloudCodeTurnNotice): { title: string; body: string } {
  const session = shortLabel(notice.sessionTitle ?? '');
  return codeSessionActivityNotice(
    notice.event,
    session ? `“${session}”` : 'Your AGI Code session',
  );
}

export async function notifyCloudCodeTurnEvent(
  db: DatabaseAdapter,
  notice: CloudCodeTurnNotice,
): Promise<{ pushed: boolean }> {
  try {
    const { title, body } = describeCloudCodeTurnEvent(notice);
    const occurrence =
      notice.event === 'approval_required'
        ? `${notice.event}:${notice.approvalStepIndex ?? 0}`
        : notice.event;
    await recordNotification(db, {
      userId: notice.userId,
      category: 'agent_run',
      severity: FEED_SEVERITY[notice.event],
      title,
      message: body,
      target: { kind: 'code-session', id: notice.sessionId },
      dedupeKey: `code-turn:${notice.turnId}:${occurrence}`,
    });

    const toExpo = await loadAgentPushPreference(db, notice.userId);
    const result = await sendPushToUser(
      notice.userId,
      {
        title,
        body,
        data: {
          type: CODE_SESSION_PUSH_TYPE[notice.event],
          priority: MOBILE_PRIORITY[notice.event],
          codeSessionId: notice.sessionId,
        },
      },
      { expo: toExpo, web: true },
    ).catch(() => null);

    return { pushed: (result?.sent ?? 0) > 0 };
  } catch (error) {
    logger.warn({ error, turnId: notice.turnId }, '[notifications] code turn notify failed');
    return { pushed: false };
  }
}

export interface LocalCodeSessionNotice {
  userId: string;
  deviceName: string | null;
  activity: LocalCodeSessionActivity;
}

function describeLocalCodeSessionEvent(notice: LocalCodeSessionNotice): {
  title: string;
  body: string;
} {
  const session = shortLabel(notice.activity.sessionTitle ?? '');
  const device = shortLabel(notice.deviceName ?? '') || 'your computer';
  return codeSessionActivityNotice(
    notice.activity.event,
    session ? `“${session}” on ${device}` : `A session on ${device}`,
  );
}

export async function notifyLocalCodeSessionEvent(
  db: DatabaseAdapter,
  notice: LocalCodeSessionNotice,
): Promise<{ pushed: boolean }> {
  try {
    const { title, body } = describeLocalCodeSessionEvent(notice);
    const { event, rootId, threadId, turnId, approvalId } = notice.activity;
    const occurrence = event === 'approval_required' ? `${event}:${approvalId ?? ''}` : event;
    await recordNotification(db, {
      userId: notice.userId,
      category: 'agent_run',
      severity: FEED_SEVERITY[event],
      title,
      message: body,
      dedupeKey: `local-code-turn:${turnId}:${occurrence}`,
    });

    if (!(await loadAgentPushPreference(db, notice.userId))) return { pushed: false };
    const result = await sendPushToUser(
      notice.userId,
      {
        title,
        body,
        data: {
          type: MOBILE_NOTIFICATION_TYPE[event],
          priority: MOBILE_PRIORITY[event],
          rootId,
          threadId,
          ...(approvalId ? { approvalId } : {}),
        },
      },
      { expo: true, web: false },
    ).catch(() => null);

    return { pushed: (result?.sent ?? 0) > 0 };
  } catch (error) {
    logger.warn(
      { error, turnId: notice.activity.turnId },
      '[notifications] local code session notify failed',
    );
    return { pushed: false };
  }
}
