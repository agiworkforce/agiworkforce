import {
  PLACES_RESULT_NOT_SAVED_TEXT,
  cardForStorage,
  isPlacesContentTool,
  parseInteractiveCardDelta,
  toolOutputForStorage,
} from '@agiworkforce/cloud-contracts';
import type { AgentEventEnvelope } from '@agiworkforce/types/protocol';
import { z } from 'zod';

const CheckpointThinkingBlockSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('thinking'),
    thinking: z.string(),
    signature: z.string().optional(),
  }),
  z.object({
    type: z.literal('redacted_thinking'),
    data: z.string(),
  }),
]);

const CheckpointBlockOrderEntrySchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('thinking'), index: z.number().int().nonnegative() }),
  z.object({
    type: z.literal('text'),
    start: z.number().int().nonnegative(),
    end: z.number().int().nonnegative(),
  }),
  z.object({ type: z.literal('tool_use'), id: z.string().min(1).max(256) }),
]);

export const CheckpointMessageSchema = z
  .object({
    role: z.enum(['system', 'user', 'assistant', 'tool']),
    content: z.string(),
    tool_calls: z.array(z.unknown()).optional(),
    tool_call_id: z.string().optional(),
    __canonicalThinking: z.array(CheckpointThinkingBlockSchema).optional(),
    __canonicalBlockOrder: z.array(CheckpointBlockOrderEntrySchema).optional(),
    __retainedToolResultReference: z.string().uuid().optional(),
  })
  .passthrough();

export type CloudAgentCheckpointMessage = z.infer<typeof CheckpointMessageSchema>;

/**
 * What of a run's messages a checkpoint may keep. A checkpoint is replayed to the model on resume
 * and held until the run settles, and a Places tool's result in it is the words the model read,
 * which hold names, addresses and ratings; Maps Platform terms let a store keep the place ID and
 * nothing else Places returns (WEB-PLACES-CONTENT-IN-AGENT-RUN-STORES-01). A `tool` message that
 * answers a Places tool call keeps the note in place of its text, and the model that resumes can
 * search again. The tool is found from the assistant message that made the call, the only place the
 * checkpoint records the name.
 */
export function checkpointMessagesForStorage(raw: unknown[]): CloudAgentCheckpointMessage[] {
  const messages = z.array(CheckpointMessageSchema).parse(raw);
  const placesCallIds = new Set<string>();
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    for (const call of message.tool_calls ?? []) {
      if (!call || typeof call !== 'object') continue;
      const { id, function: fn } = call as { id?: unknown; function?: { name?: unknown } };
      if (typeof id === 'string' && typeof fn?.name === 'string' && isPlacesContentTool(fn.name)) {
        placesCallIds.add(id);
      }
    }
  }
  if (placesCallIds.size === 0) return messages;
  return messages.map((message) =>
    message.role === 'tool' && message.tool_call_id && placesCallIds.has(message.tool_call_id)
      ? { ...message, content: PLACES_RESULT_NOT_SAVED_TEXT }
      : message,
  );
}

export const PLACES_CARD_KINDS: ReadonlySet<string> = new Set(['places.v1', 'itinerary.v1']);

/**
 * What of an operation's result this store may keep. A tool result that carries
 * a Places or itinerary card holds Google Places content twice, in the card
 * and in the text the model read, and Maps Platform terms let an app keep the
 * place ID and nothing else Places returns (WEB-PLACES-CONTENT-IN-AGENT-RUN-STORES-01;
 * the rule and its sources are in `places-storage.ts`). The stored result keeps
 * the reduced card and the card's reduced text in place of the model text, so a
 * replay hands the model what a chat read back from storage would show. A card
 * that holds no Google place, and every other result, is stored as it came.
 *
 * A Places tool can also return its text with no card (`buildPlacesCard` returns null for a payload
 * it cannot shape), so the reduction cannot hang on the card alone. When the caller names the tool
 * and it is a Places tool, a successful result with no card keeps the note in place of the text; an
 * error result holds no Places content and is kept.
 */
export function cloudAgentOperationResultForStorage(
  result: Record<string, unknown>,
  toolName?: string,
): Record<string, unknown> {
  const raw = result['interactiveCard'];
  if (!raw || typeof raw !== 'object') {
    return toolName !== undefined &&
      isPlacesContentTool(toolName) &&
      result['isError'] !== true &&
      typeof result['content'] === 'string'
      ? { ...result, content: PLACES_RESULT_NOT_SAVED_TEXT }
      : result;
  }
  const kind = (raw as { kind?: unknown }).kind;
  if (typeof kind !== 'string' || !PLACES_CARD_KINDS.has(kind)) return result;
  const card = parseInteractiveCardDelta({ card: raw });
  // A card this version cannot read, or reads as an unrecognised kind, is not the one
  // `cardForStorage` can reduce: it comes back as the same card, so keeping `result` would keep the
  // raw body whole.
  if (!card || !card.recognized) {
    const { interactiveCard: _unreadable, ...rest } = result;
    return typeof rest['content'] === 'string'
      ? { ...rest, content: PLACES_RESULT_NOT_SAVED_TEXT }
      : rest;
  }
  const stored = cardForStorage(card);
  if (stored === card) return result;
  return {
    ...result,
    interactiveCard: stored,
    ...(typeof result['content'] === 'string' ? { content: stored.fallback.text } : {}),
  };
}

/**
 * What of an envelope the journal may keep. A Places tool's output is the words the model read,
 * which hold names, addresses and ratings, and Maps Platform terms let a store keep the place ID
 * and nothing else Places returns (WEB-PLACES-CONTENT-IN-AGENT-RUN-STORES-01), so the journal
 * keeps a note that the output was not saved. Every other envelope is stored as it came.
 */
export function agentEventForStorage(envelope: AgentEventEnvelope): AgentEventEnvelope {
  const { event } = envelope;
  if (event.type !== 'tool-execution-end' || !isPlacesContentTool(event.name)) return envelope;
  return {
    ...envelope,
    event: { ...event, output: toolOutputForStorage(event.name, event.output) },
  };
}
