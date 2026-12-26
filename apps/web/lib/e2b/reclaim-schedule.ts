export const SANDBOX_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * A paused chat sandbox is a warm cache, not the conversation: its state can be
 * rebuilt on the next run. It still holds a slot against the per-user cap, so
 * it gives that slot up long before a running one would. A Code session's
 * sandbox holds the only copy of work not yet pushed, so it keeps
 * SANDBOX_MAX_AGE_MS whether it is paused or running.
 */
export const PAUSED_SANDBOX_MAX_AGE_MS = 2 * 60 * 60 * 1000;

/**
 * An upper bound on the gap between two runs of `/api/cron/reclaim-sandboxes`
 * as `vercel.json` schedules it. The same cron returns control the person has
 * stopped renewing, so that wait is bounded by this too. A sandbox that reaches its
 * age cap just after a sweep is reclaimed, and its open interval billed, no
 * later than this.
 */
export const RECLAIM_SWEEP_INTERVAL_MS = 60 * 60 * 1000;
