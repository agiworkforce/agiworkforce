import 'server-only';

import type { OpeningPromptUsage, StreamChunk } from '@agiworkforce/types';
import { OpenAIWireAssembler } from '@agiworkforce/provider-protocol';
import { createUsageAccumulator, ingestUsageChunk, type UsageAccumulator } from './adapter-usage';

export interface AdapterLlmResponse {
  model: string;
  content: string;
  tool_calls?: unknown;
  finishReason?: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  reasoningOutputTokens?: number;
  cacheCreationInputTokens?: number;
  cacheCreation1hInputTokens?: number;
  cacheCreation12hInputTokens?: number;
  cachedInputTokens?: number;
  webSearchRequests?: number;
  webFetchRequests?: number;
  codeExecutionRequests?: number;
  codeExecutionContainerIds?: string[];
  providerElapsedMs: number;
  speed?: 'standard' | 'fast';
  citations?: unknown[];
  search_results?: unknown[];
}

/** What had arrived of a call that then failed, whose counts would otherwise be lost with it. */
export interface PartialCall {
  usage: UsageAccumulator;
  openingUsage?: OpeningPromptUsage | undefined;
  text: string;
  thinking: string;
}

const partialCalls = new WeakMap<object, PartialCall>();

export function partialCallOf(error: unknown): PartialCall | undefined {
  return typeof error === 'object' && error !== null ? partialCalls.get(error) : undefined;
}

export async function drainToLlmResponse(
  chunks: AsyncIterable<StreamChunk>,
  model: string,
  mapError: (chunk: Extract<StreamChunk, { type: 'error' }>) => Error,
  wireMode: 'legacy-web' | 'openai-passthrough' = 'legacy-web',
): Promise<AdapterLlmResponse> {
  const assembler = new OpenAIWireAssembler({ model, wireMode });
  const usage = createUsageAccumulator();
  const startedAt = Date.now();
  let firstError: Extract<StreamChunk, { type: 'error' }> | undefined;
  const partial: PartialCall = { usage, text: '', thinking: '' };

  try {
    for await (const chunk of chunks) {
      if (chunk.type === 'error' && !firstError) firstError = chunk;
      if (chunk.type === 'text-delta') partial.text += chunk.delta;
      if (chunk.type === 'thinking-delta') partial.thinking += chunk.delta;
      if (chunk.type === 'response-meta' && chunk.openingUsage) {
        partial.openingUsage = chunk.openingUsage;
      }
      ingestUsageChunk(usage, chunk);
      assembler.ingest(chunk);
    }
  } catch (error) {
    if (typeof error === 'object' && error !== null) partialCalls.set(error, partial);
    throw error;
  }

  if (firstError) {
    const mapped = mapError(firstError);
    const status = firstError.code ? Number(firstError.code) : Number.NaN;
    if (Number.isInteger(status) && status >= 100 && status <= 599) {
      (mapped as Error & { status?: number }).status = status;
    }
    partialCalls.set(mapped, partial);
    throw mapped;
  }

  const response = assembler.response();
  const choices = response['choices'] as Array<Record<string, unknown>> | undefined;
  const choice = choices?.[0];
  const message = choice?.['message'] as Record<string, unknown> | undefined;

  return {
    model,
    content: typeof message?.['content'] === 'string' ? (message['content'] as string) : '',
    tool_calls: message?.['tool_calls'],
    finishReason:
      typeof choice?.['finish_reason'] === 'string'
        ? (choice['finish_reason'] as string)
        : undefined,
    promptTokens: usage.inputTokens,
    completionTokens: usage.outputTokens,
    totalTokens: usage.inputTokens + usage.outputTokens,
    reasoningOutputTokens: usage.reasoningOutputTokens,
    cacheCreationInputTokens: usage.cacheCreationInputTokens,
    cacheCreation1hInputTokens: usage.cacheCreation1hInputTokens,
    cacheCreation12hInputTokens: usage.cacheCreation12hInputTokens,
    cachedInputTokens: usage.cacheReadInputTokens,
    webSearchRequests: usage.webSearchRequests,
    webFetchRequests: usage.webFetchRequests,
    codeExecutionRequests: usage.codeExecutionRequests,
    codeExecutionContainerIds: usage.codeExecutionContainerIds,
    providerElapsedMs: Date.now() - startedAt,
    ...(usage.speed ? { speed: usage.speed } : {}),
    citations: response['citations'] as unknown[] | undefined,
    search_results: response['search_results'] as unknown[] | undefined,
  };
}
