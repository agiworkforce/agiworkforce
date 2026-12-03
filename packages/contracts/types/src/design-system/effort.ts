export type Effort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

/**
 * Every effort value a provider's API takes, lowest first. A level is shown by
 * this value exactly as the model's API spells it, so a person who knows the
 * API sees the word they know and a newcomer learns it; there is no second
 * set of friendly names to get out of step with the request.
 */
export const EFFORT_VALUES: readonly Effort[] = Object.freeze([
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]);

export const EFFORT_LABEL: Readonly<Record<Effort, string>> = Object.freeze(
  Object.fromEntries(EFFORT_VALUES.map((effort) => [effort, effort])) as Record<Effort, string>,
);

export function isEffort(value: unknown): value is Effort {
  return typeof value === 'string' && (EFFORT_VALUES as readonly string[]).includes(value);
}

/**
 * The effort a turn actually ran at, and the one the person picked when the
 * two differ. The picked stop is a ceiling (`TURN_EFFORT_RULES`), so a short
 * ordinary message can run below it; these headers carry that to the client so
 * the reply never claims a deeper setting than the one that ran.
 */
export const APPLIED_EFFORT_HEADER = 'X-AGI-Effort-Applied';
export const REQUESTED_EFFORT_HEADER = 'X-AGI-Effort-Requested';

export function addAppliedEffortHeaders(
  headers: Record<string, string>,
  source: { appliedEffort?: string | null; requestedEffort?: string | null },
): void {
  if (!isEffort(source.appliedEffort)) return;
  headers[APPLIED_EFFORT_HEADER] = source.appliedEffort;
  if (isEffort(source.requestedEffort) && source.requestedEffort !== source.appliedEffort) {
    headers[REQUESTED_EFFORT_HEADER] = source.requestedEffort;
  }
}

/**
 * One line for a reply that ran at another effort than the picked one; null
 * when they match. It names no cause: the turn rule, the plan, the workspace,
 * the model or a failover can each lower it, and a guessed cause would be a
 * second claim to get wrong.
 */
export function describeAppliedEffort(requested: unknown, applied: unknown): string | null {
  if (!isEffort(requested) || !isEffort(applied) || requested === applied) return null;
  return `Ran at ${EFFORT_LABEL[applied]}, not ${EFFORT_LABEL[requested]}.`;
}

/** One plain-language line per level; surfaces with i18n translate it by key. */
export const EFFORT_DESCRIPTION: Readonly<Record<Effort, string>> = Object.freeze({
  none: 'No extra reasoning; fastest replies.',
  minimal: 'Very little reasoning; fast replies.',
  low: 'Some reasoning; quick replies.',
  medium: 'Reasoning and speed in balance.',
  high: 'More reasoning; slower, counts for more usage.',
  xhigh: 'Much more reasoning; slower, counts for much more usage.',
  max: 'The most reasoning; slowest, counts for the most usage.',
});

/** The i18n key under `chat` for a level's description. */
export function effortDescriptionKey(effort: Effort): string {
  return `effort.description.${effort}`;
}

export const ANTHROPIC_THINKING_BUDGET: Readonly<
  Record<Exclude<Effort, 'none' | 'minimal'>, number>
> = Object.freeze({
  low: 4096,
  medium: 16384,
  high: 32768,
  xhigh: 49152,
  max: 65536,
});

/**
 * The effort field a client sends on a replayed message: an assistant reply's
 * own applied effort, as its X-AGI-Effort-Applied response header reported
 * it. A provider that changes effort by message rebuilds the earlier changes
 * from these at the same places every turn, so every surface that resends
 * history sends it the same way.
 */
export function replayedReplyEffort(role: string, applied: unknown): { effort?: Effort } {
  return role === 'assistant' && isEffort(applied) ? { effort: applied } : {};
}
