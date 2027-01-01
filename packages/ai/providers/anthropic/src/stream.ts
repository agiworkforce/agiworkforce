import type Anthropic from '@anthropic-ai/sdk';
import { EmptyStreamError } from '@agiworkforce/provider-runtime';
import type { OpeningPromptUsage, StreamChunk, StreamChunkStop } from '@agiworkforce/types';

type MessageStreamEvent = Anthropic.MessageStreamEvent;

const SCHEMA_ENFORCEMENT_FAILED = 'schema_enforcement_failed';

function mapStopReason(
  reason: Anthropic.Message['stop_reason'] | typeof SCHEMA_ENFORCEMENT_FAILED | null | undefined,
): StreamChunkStop['reason'] {
  switch (reason) {
    case 'end_turn':
      return 'end_turn';
    case 'max_tokens':
      return 'max_tokens';
    case 'tool_use':
      return 'tool_use';
    case 'stop_sequence':
      return 'stop_sequence';
    case 'refusal':
      // Anthropic's streaming safety classifiers intervened mid-generation
      return 'refusal';
    case 'pause_turn':
      // A long-running server tool suspended a turn that is still resumable
      return 'pause_turn';
    case SCHEMA_ENFORCEMENT_FAILED:
      // A 200 whose output does not match the requested schema: not an answer.
      return 'error';
    default:
      return 'end_turn';
  }
}

interface BlockState {
  type: 'text' | 'tool_use' | 'thinking' | 'server_tool_use';
  toolUseId?: string;
}

function servedSpeed(usage: object | null | undefined): 'standard' | 'fast' | undefined {
  const speed = (usage as { speed?: unknown } | null | undefined)?.speed;
  return speed === 'fast' || speed === 'standard' ? speed : undefined;
}

function codeExecutionRequestCount(serverToolUse: object | null | undefined): number {
  if (!serverToolUse || !('code_execution_requests' in serverToolUse)) return 0;
  const counted = serverToolUse.code_execution_requests;
  return typeof counted === 'number' && Number.isFinite(counted) && counted > 0 ? counted : 0;
}

function laterCount(
  started: number | undefined,
  cumulative: number | null | undefined,
): number | undefined {
  if (typeof cumulative !== 'number' || !Number.isFinite(cumulative)) return started;
  return started === undefined ? cumulative : Math.max(started, cumulative);
}

const KNOWN_BLOCK_START_TYPES: ReadonlySet<string> = new Set([
  'tool_use',
  'text',
  'thinking',
  'redacted_thinking',
  'server_tool_use',
  'web_search_tool_result',
  'code_execution_tool_result',
  'web_fetch_tool_result',
]);

/**
 * Anthropic counts the prompt in `message_start` and the call's usage only in its
 * last event, so a stream cut in between would lose the counts it already sent.
 * They go out just ahead of the first output and never before a failure, which
 * the caller must still see first to try another route.
 */
export async function* translateAnthropicStream(
  stream: AsyncIterable<MessageStreamEvent>,
): AsyncIterable<StreamChunk> {
  const opening: { usage?: OpeningPromptUsage } = {};
  for await (const chunk of translateEvents(stream, opening)) {
    if (opening.usage && chunk.type !== 'usage' && chunk.type !== 'stop') {
      yield { type: 'response-meta', openingUsage: opening.usage };
      delete opening.usage;
    }
    yield chunk;
  }
}

async function* translateEvents(
  stream: AsyncIterable<MessageStreamEvent>,
  opening: { usage?: OpeningPromptUsage },
): AsyncIterable<StreamChunk> {
  const blocksByIndex = new Map<number, BlockState>();
  let inputTokens: number | undefined;
  let cacheReadTokens: number | undefined;
  let cacheWriteTokens: number | undefined;
  let cacheWrite1hTokens: number | undefined;
  let speed: 'standard' | 'fast' | undefined;
  let answeredWebSearches = 0;
  const containerIds = new Set<string>();
  let stopEmitted = false;
  let started = false;

  for await (const event of stream) {
    started = true;
    switch (event.type) {
      case 'message_start': {
        if (event.message.container?.id) containerIds.add(event.message.container.id);
        const usage = event.message.usage;
        if (usage) {
          inputTokens = usage.input_tokens;
          cacheReadTokens = usage.cache_read_input_tokens ?? undefined;
          cacheWriteTokens = usage.cache_creation_input_tokens ?? undefined;
          cacheWrite1hTokens = usage.cache_creation?.ephemeral_1h_input_tokens ?? undefined;
          speed = servedSpeed(usage) ?? speed;
          opening.usage = {
            inputTokens,
            ...(cacheReadTokens !== undefined ? { cacheReadTokens } : {}),
            ...(cacheWriteTokens !== undefined ? { cacheWriteTokens } : {}),
            ...(cacheWrite1hTokens !== undefined ? { cacheWrite1hTokens } : {}),
          };
        }
        break;
      }
      case 'content_block_start': {
        const idx = event.index;
        const block = event.content_block;
        if (block.type === 'tool_use') {
          blocksByIndex.set(idx, { type: 'tool_use', toolUseId: block.id });
          yield {
            type: 'tool-use-start',
            toolUseId: block.id,
            name: block.name,
            vendorIndex: idx,
          };
        } else if (block.type === 'text') {
          blocksByIndex.set(idx, { type: 'text' });
        } else if (block.type === 'thinking') {
          blocksByIndex.set(idx, { type: 'thinking' });
        } else if (block.type === 'redacted_thinking') {
          yield {
            type: 'vendor-raw',
            payload: event,
            replay: { type: 'redacted_thinking', data: block.data },
          };
        } else if (block.type === 'server_tool_use') {
          blocksByIndex.set(idx, { type: 'server_tool_use', toolUseId: block.id });
          yield { type: 'server-tool-use', toolUseId: block.id, name: block.name };
        } else if (
          block.type === 'web_search_tool_result' ||
          block.type === 'code_execution_tool_result' ||
          block.type === 'web_fetch_tool_result'
        ) {
          if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
            answeredWebSearches += 1;
          }
          yield { type: 'server-tool-result', toolUseId: block.tool_use_id, payload: block };
        } else if (!KNOWN_BLOCK_START_TYPES.has(block.type)) {
          yield { type: 'vendor-raw', payload: event };
        }
        break;
      }
      case 'content_block_delta': {
        const idx = event.index;
        const state = blocksByIndex.get(idx);
        const delta = event.delta;
        if (delta.type === 'text_delta') {
          yield { type: 'text-delta', delta: delta.text };
        } else if (delta.type === 'input_json_delta') {
          if (state?.type === 'tool_use' && state.toolUseId) {
            yield {
              type: 'tool-use-delta',
              toolUseId: state.toolUseId,
              deltaJson: delta.partial_json,
            };
          }
          // else: input deltas on a server_tool_use block are dropped,
          // not passed through -- matches stream-transform.ts's explicit
          // `continue` for blockType === 'server_tool_use', which
          // forwards nothing for these at all (not even raw).
        } else if (delta.type === 'thinking_delta') {
          yield { type: 'thinking-delta', delta: delta.thinking };
        } else if (delta.type === 'signature_delta') {
          yield { type: 'thinking-delta', delta: '', signature: delta.signature };
        } else if (delta.type === 'citations_delta') {
          yield { type: 'citation-delta', blockIndex: idx, payload: delta.citation };
        } else {
          yield { type: 'vendor-raw', payload: event };
        }
        break;
      }
      case 'content_block_stop': {
        const idx = event.index;
        const state = blocksByIndex.get(idx);
        if (state?.type === 'tool_use' && state.toolUseId) {
          yield { type: 'tool-use-end', toolUseId: state.toolUseId };
        }
        blocksByIndex.delete(idx);
        break;
      }
      case 'message_delta': {
        if (stopEmitted) break;
        if (event.delta.container?.id) containerIds.add(event.delta.container.id);
        const usage = event.usage;
        const outputTokens = usage?.output_tokens;
        speed = servedSpeed(usage) ?? speed;
        // message_delta carries the request's cumulative usage. A server tool
        // (web search, web fetch) samples again after its results, so input
        // and cache counts here exceed message_start's, and the extra writes
        // are the five-minute entries Anthropic inserts after tool results
        // unasked: the hour-long share stays what message_start reported.
        inputTokens = laterCount(inputTokens, usage?.input_tokens);
        cacheReadTokens = laterCount(cacheReadTokens, usage?.cache_read_input_tokens);
        cacheWriteTokens = laterCount(cacheWriteTokens, usage?.cache_creation_input_tokens);
        const serverToolUse = usage?.server_tool_use;
        const webSearchRequests = Math.min(
          serverToolUse?.web_search_requests ?? 0,
          answeredWebSearches,
        );
        const webFetchRequests = serverToolUse?.web_fetch_requests ?? 0;
        const codeExecutionRequests = codeExecutionRequestCount(serverToolUse);
        const usageChunk: StreamChunk = {
          type: 'usage',
          ...(inputTokens !== undefined ? { inputTokens } : {}),
          ...(outputTokens !== undefined ? { outputTokens } : {}),
          ...(cacheReadTokens !== undefined ? { cacheReadTokens } : {}),
          ...(cacheWriteTokens !== undefined ? { cacheWriteTokens } : {}),
          ...(cacheWrite1hTokens !== undefined ? { cacheWrite1hTokens } : {}),
          ...(webSearchRequests > 0 ? { webSearchRequests } : {}),
          ...(webFetchRequests > 0 ? { webFetchRequests } : {}),
          ...(codeExecutionRequests > 0 ? { codeExecutionRequests } : {}),
          ...(containerIds.size > 0 ? { codeExecutionContainerIds: [...containerIds] } : {}),
          ...(speed ? { speed } : {}),
        };
        yield usageChunk;
        const stopReason: string | null | undefined = event.delta.stop_reason;
        yield {
          type: 'stop',
          reason: mapStopReason(event.delta.stop_reason),
          ...(stopReason === SCHEMA_ENFORCEMENT_FAILED ? { providerFinishReason: stopReason } : {}),
        };
        stopEmitted = true;
        break;
      }
      case 'message_stop':
        break;
    }
  }

  // The SDK iterator drained with no `message_delta` to close the turn, so the
  // stream was interrupted rather than finished. Fabricating `end_turn` here
  // made a dropped connection read as a complete answer. The caller's own catch
  // classifies and reports it.
  if (!stopEmitted) {
    throw new EmptyStreamError(started ? 'started_but_no_completion' : 'no_message_start');
  }
}
