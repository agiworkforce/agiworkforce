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
