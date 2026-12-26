import { SCHEDULED_RUN_BUDGET_MS, SCHEDULED_RUN_MIN_WAVE_MS } from '@/lib/deadline-policy';

export interface JobQueuePolicy {
  maxConcurrency: number;
  maxAttempts: number;
  backoffBaseSeconds: number;
  backoffMaxSeconds: number;
  leaseSeconds: number;
  /** The least time a drain must have left to start one of these jobs. Its full lease when unset. */
  minStartSeconds?: number;
  retainFinishedDays: number;
  /**
   * How long a dead letter waits for review in the admin background-jobs view
   * before it is deleted. A dead event-trigger or routine job can carry Google
   * user data (Gmail From, To, Subject and snippet), which Limited Use lets us
   * keep no longer than the work needs, so no queue may exceed 30 days: the
   * longest window any queue already keeps a settled job.
   */
  retainDeadDays: number;
}

export const JOB_QUEUE_POLICIES = {
  notifications: {
    maxConcurrency: 10,
    maxAttempts: 6,
    backoffBaseSeconds: 30,
    backoffMaxSeconds: 1_800,
    leaseSeconds: 30,
    retainFinishedDays: 7,
    retainDeadDays: 30,
  },
  email: {
    maxConcurrency: 5,
    maxAttempts: 8,
    backoffBaseSeconds: 60,
    backoffMaxSeconds: 6 * 3_600,
    leaseSeconds: 30,
    retainFinishedDays: 7,
    retainDeadDays: 30,
  },
  webhooks: {
    maxConcurrency: 4,
    maxAttempts: 10,
    backoffBaseSeconds: 60,
    backoffMaxSeconds: 6 * 3_600,
    leaseSeconds: 45,
    retainFinishedDays: 7,
    retainDeadDays: 30,
  },
  'data-deletion': {
    maxConcurrency: 2,
    maxAttempts: 12,
    backoffBaseSeconds: 300,
    backoffMaxSeconds: 24 * 3_600,
    leaseSeconds: 240,
    retainFinishedDays: 30,
    retainDeadDays: 30,
  },
  'file-processing': {
    maxConcurrency: 5,
    maxAttempts: 8,
    backoffBaseSeconds: 60,
    backoffMaxSeconds: 6 * 3_600,
    leaseSeconds: 30,
    retainFinishedDays: 7,
    retainDeadDays: 30,
  },
  research: {
    maxConcurrency: 5,
    maxAttempts: 6,
    backoffBaseSeconds: 60,
    backoffMaxSeconds: 3_600,
    leaseSeconds: 30,
    retainFinishedDays: 7,
    retainDeadDays: 30,
  },
  /**
   * A job here holds a whole scheduled run, so its lease is a run on the clock's
   * budget. Asking for all of it would let only the jobs claimed first in a drain
   * start, so one may start with the time the schedule sweep gives a later wave.
   */
  'event-triggers': {
    maxConcurrency: 4,
    maxAttempts: 10,
    backoffBaseSeconds: 60,
    backoffMaxSeconds: 3_600,
    leaseSeconds: SCHEDULED_RUN_BUDGET_MS / 1_000,
    minStartSeconds: SCHEDULED_RUN_MIN_WAVE_MS / 1_000,
    retainFinishedDays: 14,
    retainDeadDays: 30,
  },
  'media-generation': {
    maxConcurrency: 3,
    maxAttempts: 4,
    backoffBaseSeconds: 30,
    backoffMaxSeconds: 900,
    leaseSeconds: 180,
    retainFinishedDays: 7,
    retainDeadDays: 30,
  },
  'data-export': {
    maxConcurrency: 2,
    maxAttempts: 4,
    backoffBaseSeconds: 60,
    backoffMaxSeconds: 1_800,
    leaseSeconds: 240,
    retainFinishedDays: 7,
    retainDeadDays: 30,
  },
  /**
   * Polling connector tool calls a remote MCP server runs as a task. One job
   * is one poll; the next poll is a new job at the server's pollIntervalMs, so
   * a slow server never holds a lease and the concurrency cap is the
   * backpressure on every remote server at once.
   */
  'mcp-tasks': {
    maxConcurrency: 8,
    maxAttempts: 5,
    backoffBaseSeconds: 15,
    backoffMaxSeconds: 600,
    leaseSeconds: 60,
    retainFinishedDays: 2,
    retainDeadDays: 30,
  },
  /**
   * Reading one report and matching it to known problems, and one notice to a person
   * whose problem was fixed. Few at a time: each spends the company's own money.
   */
  improvement: {
    maxConcurrency: 3,
    maxAttempts: 5,
    backoffBaseSeconds: 60,
    backoffMaxSeconds: 3_600,
    leaseSeconds: 90,
    retainFinishedDays: 7,
    retainDeadDays: 30,
  },
  /**
   * Ending a live voice session at the provider once its funded time is up,
   * and finishing its settlement. Short backoff: every minute a session runs
   * unfunded is paid for by the company.
   */
  voice: {
    maxConcurrency: 10,
    maxAttempts: 6,
    backoffBaseSeconds: 15,
    backoffMaxSeconds: 300,
    leaseSeconds: 60,
    retainFinishedDays: 2,
    retainDeadDays: 30,
  },
} as const satisfies Record<string, JobQueuePolicy>;

export type JobQueueName = keyof typeof JOB_QUEUE_POLICIES;

export const JOB_QUEUE_NAMES = Object.keys(JOB_QUEUE_POLICIES) as JobQueueName[];

export function minJobStartSeconds(queue: JobQueueName): number {
  const policy: JobQueuePolicy = JOB_QUEUE_POLICIES[queue];
  return policy.minStartSeconds ?? policy.leaseSeconds;
}

export function isJobQueueName(value: string): value is JobQueueName {
  return Object.hasOwn(JOB_QUEUE_POLICIES, value);
}

export const JOB_KINDS = {
  'notifications.schedule-completed': 'notifications',
  'notifications.deferred-push': 'notifications',
  'notifications.product-update': 'notifications',
  'notifications.workspace-deletion': 'notifications',
  'email.schedule-completed': 'email',
  'webhooks.audit-stream-delivery': 'webhooks',
  'webhooks.developer-delivery': 'webhooks',
  'data-deletion.scheduled-account-erasure': 'data-deletion',
  'data-deletion.project-knowledge-object': 'data-deletion',
  'file-processing.purge-upload-object': 'file-processing',
  'research.settle-report-cost': 'research',
  'event-triggers.fire': 'event-triggers',
  'media-generation.image-attempt': 'media-generation',
  'data-export.build-archive': 'data-export',
  'data-export.expire-archive': 'data-export',
  'email.data-export-ready': 'email',
  'email.content-report': 'email',
  'webhooks.signaling-device-revoke': 'webhooks',
  'webhooks.identity-account-status': 'webhooks',
  'voice.funding-check': 'voice',
  'mcp-tasks.poll': 'mcp-tasks',
  'improvement.analyze-report': 'improvement',
  'improvement.notify-reporter': 'improvement',
} as const satisfies Record<string, JobQueueName>;

export type JobKind = keyof typeof JOB_KINDS;

export function isJobKind(value: string): value is JobKind {
  return Object.hasOwn(JOB_KINDS, value);
}

export function queueForJobKind(kind: JobKind): JobQueueName {
  return JOB_KINDS[kind];
}

export function computeJobBackoffSeconds(
  policy: Pick<JobQueuePolicy, 'backoffBaseSeconds' | 'backoffMaxSeconds'>,
  attempts: number,
  random: () => number = Math.random,
): number {
  const exponent = Math.max(0, Math.min(30, attempts - 1));
  const ceiling = Math.min(policy.backoffMaxSeconds, policy.backoffBaseSeconds * 2 ** exponent);
  // A clamp built from min and max alone passes NaN straight through, and the
  // delay ends up in make_interval, where it is no longer a number at all.
  const roll = random();
  const bounded = Number.isFinite(roll) ? Math.min(1, Math.max(0, roll)) : 0.5;
  const jitter = 0.8 + bounded * 0.4;
  return Math.max(1, Math.round(Math.min(policy.backoffMaxSeconds, ceiling * jitter)));
}
