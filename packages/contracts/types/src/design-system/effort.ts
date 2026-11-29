export type Effort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export const EFFORT_LABEL: Readonly<Record<Effort, string>> = Object.freeze({
  none: 'Direct',
  minimal: 'Brief',
  low: 'Quick',
  medium: 'Balanced',
  high: 'Deep',
  xhigh: 'Extended',
  max: 'Maximum',
});

export function isEffort(value: unknown): value is Effort {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(EFFORT_LABEL, value);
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

export const EFFORT_DESCRIPTION: Readonly<Record<Effort, string>> = Object.freeze({
  none: 'No extra reasoning for straightforward replies.',
  minimal: 'Minimal extra reasoning for simple tasks.',
  low: 'A short reasoning pass with less waiting.',
  medium: 'A balance of reasoning depth and response time.',
  high: 'More reasoning for complex tasks; may take longer.',
  xhigh: 'Additional reasoning for difficult tasks; may take longer.',
  max: 'The highest available reasoning setting; expect the longest wait.',
});

export const ANTHROPIC_THINKING_BUDGET: Readonly<
  Record<Exclude<Effort, 'none' | 'minimal'>, number>
> = Object.freeze({
  low: 4096,
  medium: 16384,
  high: 32768,
  xhigh: 49152,
  max: 65536,
});
