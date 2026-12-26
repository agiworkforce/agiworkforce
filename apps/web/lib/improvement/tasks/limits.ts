import type { ImprovementTaskKind } from '@agiworkforce/cloud-contracts/improvement';

/**
 * Bounds that follow from how the runner works, not from what the founder allows; those are
 * settings. The runner sends a heartbeat every 20 seconds, so a lease outlives several lost
 * ones and still ends within minutes of a runner that died.
 */
export const TASK_LEASE_SECONDS = 180;

export const TASK_MAX_MINUTES: Readonly<Record<ImprovementTaskKind, number>> = {
  investigate: 30,
  fix: 90,
};
/** How long past its time a task may still report, so a runner that stops itself gets to say so. */
export const TASK_OVERTIME_MINUTES = 5;

/** The schema's own ceiling on attempts, which even a person cannot pass. */
export const TASK_ATTEMPT_CEILING = 20;

/** A runner that loops would otherwise fill the table with steps. */
export const TASK_STEPS_MAX = 300;

/** Queued work is kept short, so a new severe problem never waits behind a long list. */
export const QUEUED_PER_OPEN_TASK = 2;

export const HISTORY_ENTRIES_MAX = 10;
export const HISTORY_ENTRY_CHARS = 1_500;

/** Who stopped a task when no person did. */
export const ENGINE_ID = 'engine';
