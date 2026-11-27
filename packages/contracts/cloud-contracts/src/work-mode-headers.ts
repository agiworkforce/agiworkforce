import { isCloudWorkMode, type CloudWorkMode } from '@agiworkforce/types';

/**
 * The mode the server ran a turn in, sent before the first stream byte so a
 * client that asked the server to decide can show the Work panel at once.
 */
export const WORK_MODE_HEADER = 'X-AGI-Work-Mode';

/** Set when the turn would have run as Work but the account cannot use it. */
export const WORK_WITHHELD_HEADER = 'X-AGI-Work-Withheld';

/**
 * The same two signals as stream deltas, for a turn the model promotes after
 * the response headers have gone out. A client handles both forms alike.
 */
export const WORK_MODE_DELTA_KEY = 'x_work_mode';
export const WORK_WITHHELD_DELTA_KEY = 'x_work_withheld';

export const WORK_WITHHELD_REASONS = {
  planRequired: 'plan_required',
} as const;

export type WorkWithheldReason = (typeof WORK_WITHHELD_REASONS)[keyof typeof WORK_WITHHELD_REASONS];

const WORK_WITHHELD_REASON_VALUES = new Set<string>(Object.values(WORK_WITHHELD_REASONS));

export function readWorkModeSignal(value: unknown): CloudWorkMode | undefined {
  const mode = typeof value === 'string' ? value.trim() : undefined;
  return isCloudWorkMode(mode) ? mode : undefined;
}

export function readWorkWithheldSignal(value: unknown): WorkWithheldReason | undefined {
  const reason = typeof value === 'string' ? value.trim() : '';
  return WORK_WITHHELD_REASON_VALUES.has(reason) ? (reason as WorkWithheldReason) : undefined;
}
