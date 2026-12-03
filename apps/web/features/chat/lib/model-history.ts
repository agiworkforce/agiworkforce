import {
  RESPONDABLE_INTERACTIVE_CARD_KIND,
  boundPersistedToolEntries,
} from '@agiworkforce/cloud-contracts';
import { replayedReplyEffort, type Effort, type InteractiveCard } from '@agiworkforce/types';
import type { Message } from '@shared/stores/web-chat-store';

import {
  EMPTY_ASSISTANT_TURN_HISTORY_TEXT,
  cardOnlyAssistantTurnContent,
  hasVisibleHistoryText,
} from '@/features/chat/lib/assistant-history-turn';
import {
  buildApiMessageContent,
  createdFilesHistoryTurn,
  type ApiContentPart,
} from '@/features/chat/lib/persisted-attachments';
import { researchTurnHistoryContent } from '@/features/chat/utils/research-plan';
import type { ToolEntry } from '@/features/chat/types/message-metadata';
import {
  MAX_TOOL_CALLS_PER_MESSAGE,
  TOOL_CALL_ID_MAX_LENGTH,
  TOOL_CALL_ID_PATTERN,
  TOOL_CALL_NAME_MAX_LENGTH,
  TOOL_CALL_NAME_PATTERN,
} from '@/lib/validations/tool-calls';

/**
 * A stored call's arguments are replayed whole up to this length. Longer ones
 * (a file body, a code cell) are cut, since every later turn pays for them and
 * the model only needs to recognise the call.
 */
const MAX_REPLAYED_TOOL_ARGUMENT_CHARS = 2_000;

const CLARIFY_ANSWERED_PREAMBLE = 'The user answered the clarifying questions:';
const CLARIFY_DISMISSED_PREAMBLE = 'The user declined the clarifying questions and said instead:';
const CLARIFY_DISMISSED_SILENTLY = 'The user declined the clarifying questions without answering.';
const TOOL_CALL_FAILED_TEXT = 'The call failed.';
const TOOL_CALL_NOT_RUN_TEXT = 'This call did not run.';
const TOOL_CALL_NO_OUTPUT_TEXT = 'The call completed with no output.';

export type ModelHistoryContent = string | ApiContentPart[];

export interface ModelHistoryToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface ModelHistoryMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: ModelHistoryContent;
  tool_calls?: ModelHistoryToolCall[];
  tool_call_id?: string;
  effort?: Effort;
}

/**
 * How a stored reply's own text is read. `model` is what a new turn sends: a
 * research reply with its sources and a message with its attachments. `stored`
 * is the reply exactly as saved, which a continuation needs because the model
 * is asked to carry on from its last character.
 */
export type ModelHistoryContentMode = 'model' | 'stored';

export interface ModelHistoryOptions {
  content?: ModelHistoryContentMode;
}

function describeSettledInteractiveCard(card: InteractiveCard): string | null {
  if (!card.recognized || card.kind !== RESPONDABLE_INTERACTIVE_CARD_KIND) return null;
  const { questions, state } = card.body;

  if (state.status === 'dismissed') {
    return state.freeText
      ? `${CLARIFY_DISMISSED_PREAMBLE} ${state.freeText}`
      : CLARIFY_DISMISSED_SILENTLY;
  }
  if (state.status !== 'answered') return null;

  const lines = state.answers.flatMap((answer) => {
    const question = questions.find((candidate) => candidate.id === answer.questionId);
    if (!question || answer.kind === 'skipped') return [];
    const value = answer.kind === 'other' ? answer.text : answer.labels.join(', ');
    return value.length > 0 ? [`- ${question.question} ${value}`] : [];
  });

  return lines.length > 0 ? [CLARIFY_ANSWERED_PREAMBLE, ...lines].join('\n') : null;
}

function settledInteractiveCardTurn(message: Message): ModelHistoryMessage | null {
  const settled = (message.metadata?.interactiveCards ?? [])
    .map(describeSettledInteractiveCard)
    .filter((entry): entry is string => entry !== null);
  return settled.length > 0 ? { role: 'user', content: settled.join('\n\n') } : null;
}

function turnsAfterReply(message: Message): ModelHistoryMessage[] {
  return [createdFilesHistoryTurn(message), settledInteractiveCardTurn(message)].filter(
    (turn): turn is ModelHistoryMessage => turn !== null,
  );
}

function messageContent(message: Message, mode: ModelHistoryContentMode): ModelHistoryContent {
  if (mode === 'stored') return cardOnlyAssistantTurnContent(message) ?? message.content;
  return (
    researchTurnHistoryContent(message) ??
    cardOnlyAssistantTurnContent(message) ??
    buildApiMessageContent(message)
  );
}

/** JSON with object keys sorted, so the same arguments are the same bytes on every turn. */
function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, nested: unknown) => {
    if (!nested || typeof nested !== 'object' || Array.isArray(nested)) return nested;
    return Object.fromEntries(
      Object.keys(nested as Record<string, unknown>)
        .sort()
        .map((key) => [key, (nested as Record<string, unknown>)[key]]),
    );
  });
}

function storedArguments(tool: ToolEntry): unknown {
  if (tool.parameters && typeof tool.parameters === 'object') return tool.parameters;
  if (tool.rawArgs && typeof tool.rawArgs === 'object') return tool.rawArgs;
  if (typeof tool.args === 'string' && tool.args.trim()) {
    try {
      return JSON.parse(tool.args) as unknown;
    } catch {
      return { arguments: tool.args };
    }
  }
  return {};
}

function replayedArguments(tool: ToolEntry): string {
  const json = canonicalJson(storedArguments(tool)) ?? '{}';
  if (json.length <= MAX_REPLAYED_TOOL_ARGUMENT_CHARS) return json;
  return canonicalJson({ truncated_arguments: json.slice(0, MAX_REPLAYED_TOOL_ARGUMENT_CHARS) });
}

function replayedToolName(name: string): string {
  if (name.length <= TOOL_CALL_NAME_MAX_LENGTH && TOOL_CALL_NAME_PATTERN.test(name)) return name;
  const safe = name.replace(/[^a-zA-Z0-9_-]/g, '_');
  const leading = /^[a-zA-Z_]/.test(safe) ? safe : `_${safe}`;
  return leading.slice(0, TOOL_CALL_NAME_MAX_LENGTH);
}

function validCallId(id: string | undefined): id is string {
  return (
    typeof id === 'string' &&
    id.length > 0 &&
    id.length <= TOOL_CALL_ID_MAX_LENGTH &&
    TOOL_CALL_ID_PATTERN.test(id)
  );
}

/**
 * The id a stored call is replayed under: the model's own when it is one every
 * provider accepts and not already used in this history, otherwise one made
 * from the message and the call's position, so it is the same on every turn.
 */
function replayedCallId(
  tool: ToolEntry,
  messageId: string,
  index: number,
  used: Set<string>,
): string {
  const own = tool.toolCallId;
  const id = validCallId(own) && !used.has(own) ? own : derivedCallId(messageId, index, used);
  used.add(id);
  return id;
}

function derivedCallId(messageId: string, index: number, used: Set<string>): string {
  const base = `call_${messageId.replace(/[^a-zA-Z0-9_-]/g, '')}_${index}`.slice(
    0,
    TOOL_CALL_ID_MAX_LENGTH,
  );
  let id = base;
  for (let suffix = 1; used.has(id); suffix += 1) {
    id = `${base.slice(0, TOOL_CALL_ID_MAX_LENGTH - `_${suffix}`.length)}_${suffix}`;
  }
  return id;
}

function replayedResult(tool: ToolEntry): string {
  if (tool.status === 'completed') {
    return hasVisibleHistoryText(tool.result) ? (tool.result as string) : TOOL_CALL_NO_OUTPUT_TEXT;
  }
  if (tool.status === 'failed') {
    if (hasVisibleHistoryText(tool.error)) return tool.error as string;
    return hasVisibleHistoryText(tool.result) ? (tool.result as string) : TOOL_CALL_FAILED_TEXT;
  }
  return TOOL_CALL_NOT_RUN_TEXT;
}

interface ReplayedCall {
  call: ModelHistoryToolCall;
  result: string;
}

function replayedCalls(message: Message, used: Set<string>): ReplayedCall[] {
  const calls: ReplayedCall[] = [];
  // The rows as a save keeps them, so a reply still in the page's memory is
  // replayed exactly as it will be once the conversation is read back.
  const tools = boundPersistedToolEntries(message.metadata?.tools);
  if (!Array.isArray(tools)) return calls;
  (tools as (ToolEntry | null | undefined)[]).forEach((tool, index) => {
    if (!tool || typeof tool.name !== 'string' || !tool.name.trim()) return;
    calls.push({
      call: {
        id: replayedCallId(tool, message.id, index, used),
        type: 'function',
        function: { name: replayedToolName(tool.name), arguments: replayedArguments(tool) },
      },
      result: replayedResult(tool),
    });
  });
  return calls;
}

/**
 * The reply's text split where its first tool call started, when the stored
 * text is what is being sent; otherwise every call comes first and the reply
 * after them, which is how a reply that reports a result reads.
 */
function splitAtFirstCall(
  message: Message,
  content: ModelHistoryContent,
): { before: string; after: ModelHistoryContent } {
  const offset = message.metadata?.toolTextOffsets?.[0];
  if (
    typeof content === 'string' &&
    content === message.content &&
    typeof offset === 'number' &&
    offset > 0 &&
    offset < content.length
  ) {
    return { before: content.slice(0, offset), after: content.slice(offset) };
  }
  return { before: '', after: content };
}

function carriesText(content: ModelHistoryContent): boolean {
  if (typeof content === 'string') return hasVisibleHistoryText(content);
  return content.length > 0;
}

/**
 * A reply that called tools, as the assistant turns and tool results a
 * provider is shown: the text it wrote first, the calls (in groups a request
 * accepts), each call's stored result, then the rest of the reply. The reply
 * always ends on assistant text, so the person's next message never directly
 * follows a tool result.
 */
function assistantTurns(
  message: Message,
  content: ModelHistoryContent,
  effort: Pick<ModelHistoryMessage, 'effort'>,
  used: Set<string>,
): ModelHistoryMessage[] {
  const calls = replayedCalls(message, used);
  if (calls.length === 0) return [{ role: 'assistant', content, ...effort }];

  const { before, after } = splitAtFirstCall(message, content);
  const turns: ModelHistoryMessage[] = [];
  for (let start = 0; start < calls.length; start += MAX_TOOL_CALLS_PER_MESSAGE) {
    const group = calls.slice(start, start + MAX_TOOL_CALLS_PER_MESSAGE);
    turns.push({
      role: 'assistant',
      content: start === 0 ? before : '',
      tool_calls: group.map(({ call }) => call),
      ...effort,
    });
    for (const { call, result } of group) {
      turns.push({ role: 'tool', tool_call_id: call.id, content: result });
    }
  }
  turns.push({
    role: 'assistant',
    content: carriesText(after) ? after : EMPTY_ASSISTANT_TURN_HISTORY_TEXT,
    ...effort,
  });
  return turns;
}

/**
 * The conversation as a model reads it, built once for every caller: the page
 * sending a turn or continuing one, and the server starting a turn itself.
 *
 * Each stored message becomes its text (or text with attachments); a reply
 * that only showed cards becomes the sentence that says so; a research reply
 * carries its sources; the files a reply created and the answers to its
 * questions follow it as turns of their own. A reply that called tools is
 * replayed with those calls and their stored results in the shape every
 * provider family accepts, so a later turn on any model knows what was done.
 * The output depends only on the stored messages, so an unchanged history is
 * the same bytes on every turn and stays a prompt-cache prefix.
 */
export function buildModelHistory(
  messages: readonly Message[],
  options: ModelHistoryOptions = {},
): ModelHistoryMessage[] {
  const mode = options.content ?? 'model';
  const usedCallIds = new Set<string>();
  return messages.flatMap((message): ModelHistoryMessage[] => {
    const content = messageContent(message, mode);
    const effort = replayedReplyEffort(message.role, message.metadata?.appliedEffort);
    const own: ModelHistoryMessage[] =
      message.role === 'assistant'
        ? assistantTurns(message, content, effort, usedCallIds)
        : [{ role: message.role, content, ...effort }];
    return [...own, ...turnsAfterReply(message)];
  });
}
