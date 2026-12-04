export interface TimedReasoningBlock {
  isStreaming?: boolean;
  startedAt?: string | null;
  completedAt?: string | null;
  durationSeconds?: number;
}

const MS_PER_SECOND = 1_000;

export function reasoningBlockSeconds(block: TimedReasoningBlock): number | undefined {
  if (typeof block.durationSeconds === 'number' && Number.isFinite(block.durationSeconds)) {
    return Math.max(1, Math.round(block.durationSeconds));
  }
  if (block.isStreaming || !block.completedAt || !block.startedAt) return undefined;
  const elapsedMs = Date.parse(block.completedAt) - Date.parse(block.startedAt);
  return Number.isFinite(elapsedMs)
    ? Math.max(1, Math.round(elapsedMs / MS_PER_SECOND))
    : undefined;
}

export function turnThinkingSeconds(blocks: readonly TimedReasoningBlock[]): number | undefined {
  let total: number | undefined;
  for (const block of blocks) {
    const seconds = reasoningBlockSeconds(block);
    if (seconds !== undefined) total = (total ?? 0) + seconds;
  }
  return total;
}

/** What every surface shows while a turn has produced nothing yet, with no step of its own to name. */
export const WAITING_ACTIVITY_LABEL = 'Thinking';

/** A wait shorter than this reads as quick, so no counter is shown beside the label. */
export const LIVE_COUNTER_AFTER_MS = 5_000;

const SECONDS_PER_MINUTE = 60;
const MIN_REPORTED_DURATION_SECONDS = 1;

export function formatElapsedDuration(startedAtMs: number, endedAtMs: number): string {
  const totalSeconds = Math.max(
    MIN_REPORTED_DURATION_SECONDS,
    Math.round((endedAtMs - startedAtMs) / MS_PER_SECOND),
  );
  const minutes = Math.floor(totalSeconds / SECONDS_PER_MINUTE);
  const seconds = totalSeconds % SECONDS_PER_MINUTE;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

export function formatWaitingLabel(label: string, startedAtMs: number, nowMs: number): string {
  return nowMs - startedAtMs >= LIVE_COUNTER_AFTER_MS
    ? `${label} ${formatElapsedDuration(startedAtMs, nowMs)}`
    : label;
}
