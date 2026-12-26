/** The task is no longer this runner's to do. Nothing more is started for it. */
export class TaskStopped extends Error {
  override readonly name = 'TaskStopped';
}

/** The work did not succeed. Another attempt may. */
export class TaskFailed extends Error {
  override readonly name = 'TaskFailed';
}

/** A rule stopped the work. Another attempt would end the same way, so a person decides. */
export class TaskBlocked extends Error {
  override readonly name = 'TaskBlocked';
}

/** Something the runner was given is wrong or missing. */
export class ConfigurationError extends Error {
  override readonly name = 'ConfigurationError';
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
