import 'server-only';

import type { StreamChunk } from '@agiworkforce/types';

export interface UsageAccumulator {
  inputTokens: number;
  outputTokens: number;
  reasoningOutputTokens?: number;
  cacheReadInputTokens?: number;
  cacheCreationInputTokens?: number;
  cacheCreation1hInputTokens?: number;
  /** The part of `cacheCreationInputTokens` written with OpenAI's 12-hour lifetime. */
  cacheCreation12hInputTokens?: number;
  providerReportedCostUsd?: number;
  webSearchRequests?: number;
  webFetchRequests?: number;
  codeExecutionRequests?: number;
  codeExecutionContainerIds?: string[];
  speed?: 'standard' | 'fast';
}

function maxCount(current: number | undefined, next: number | undefined): number | undefined {
  if (next === undefined || !Number.isFinite(next) || next < 0) return current;
  return Math.max(current ?? 0, next);
}

export function createUsageAccumulator(): UsageAccumulator {
  return { inputTokens: 0, outputTokens: 0 };
}

export function ingestUsageChunk(acc: UsageAccumulator, chunk: StreamChunk): void {
  if (chunk.type !== 'usage') return;
  if (chunk.inputTokens !== undefined) {
    acc.inputTokens = Math.max(acc.inputTokens, chunk.inputTokens);
  }
  if (chunk.outputTokens !== undefined) {
    acc.outputTokens = Math.max(acc.outputTokens, chunk.outputTokens);
  }
  if (chunk.cacheReadTokens !== undefined) {
    acc.cacheReadInputTokens = chunk.cacheReadTokens;
  }
  if (chunk.cacheWriteTokens !== undefined) {
    acc.cacheCreationInputTokens = chunk.cacheWriteTokens;
  }
  if (chunk.cacheWrite1hTokens !== undefined) {
    acc.cacheCreation1hInputTokens = chunk.cacheWrite1hTokens;
  }
  if (chunk.cacheWrite12hTokens !== undefined) {
    acc.cacheCreation12hInputTokens = chunk.cacheWrite12hTokens;
  }
  if (chunk.reasoningTokens !== undefined) {
    acc.reasoningOutputTokens = chunk.reasoningTokens;
  }
  const reportedCost = chunk.providerReportedCostUsd ?? chunk.costUsd;
  if (reportedCost !== undefined) {
    acc.providerReportedCostUsd = reportedCost;
  }
  if (chunk.speed !== undefined) acc.speed = chunk.speed;
  acc.webSearchRequests = maxCount(acc.webSearchRequests, chunk.webSearchRequests);
  acc.webFetchRequests = maxCount(acc.webFetchRequests, chunk.webFetchRequests);
  acc.codeExecutionRequests = maxCount(acc.codeExecutionRequests, chunk.codeExecutionRequests);
  if (chunk.codeExecutionContainerIds?.length) {
    acc.codeExecutionContainerIds = [
      ...new Set([...(acc.codeExecutionContainerIds ?? []), ...chunk.codeExecutionContainerIds]),
    ];
  }
}
