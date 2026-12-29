import { readPersistedInteractiveCards } from '@agiworkforce/cloud-contracts';
import {
  SAFETY_DECLINED_ANSWER,
  isAutoModeModelId,
  replayedReplyEffort,
  type Effort,
} from '@agiworkforce/types';
import {
  replayAssistantReply,
  type ReplayedToolCall,
} from '@agiworkforce/unified-chat/tool-history-replay';

import {
  getMessageStreamErrorCode,
  hasMessageStreamError,
} from '@/src/features/chat/utils/messageStreamError';
import { isSafetyDeclinedTurn } from '@/src/features/chat/utils/safetyDeclinedTurn';
import { settledClarifyTurn } from '@/src/features/chat/utils/clarifyCard';
import type { ConversationExecutionMode } from '@/src/features/chat/utils/conversationMode';
import { councilReferenceOf, isOpenCouncil } from '@/src/features/council/presentation';
import type { ChatMessage, MessageAttachment } from '@/types/chat';

import { toolTimelineEntriesForSync } from './toolTimelineMetadata';

type WireContentPart = {
  type: string;
  text?: string;
  image_url?: { url: string };
  file?: { asset_id: string };
};

export type WireHistoryEntry = {
  role: string;
  content: string | WireContentPart[];
  tool_calls?: ReplayedToolCall[];
  tool_call_id?: string;
  /** On an assistant reply: the effort it ran at (`replayedReplyEffort`). */
  effort?: Effort;
};

/**
 * The reply's saved tool entries: the row's own `tools` once it is read back,
 * otherwise the phone's steps in the same shape (`toolTimelineEntriesForSync`).
 */
function replyToolEntries(reply: ChatMessage): unknown {
  const stored = reply.metadata?.['tools'];
  if (Array.isArray(stored) && stored.length > 0) return stored;
  return toolTimelineEntriesForSync(reply.toolCalls);
}

/**
 * A Cloud reply as the turns the model is shown: the tool calls it made and
 * their results (`replayAssistantReply`, shared with web), its text, and the
 * pages it cited, so a later turn can rely on what this one actually did.
 */
function cloudReplyTurns(
  reply: ChatMessage,
  content: string | WireContentPart[],
  effort: Pick<WireHistoryEntry, 'effort'>,
  usedCallIds: Set<string>,
  continuing: boolean,
): WireHistoryEntry[] {
  return replayAssistantReply<WireContentPart>(
    {
      id: reply.id,
      content,
      storedText: reply.content,
      tools: replyToolEntries(reply),
      searchResults: reply.metadata?.['searchResults'] ?? reply.citations,
      agentActivity: reply.metadata?.['agentActivity'],
      toolTextOffsets: reply.metadata?.['toolTextOffsets'] as readonly number[] | undefined,
      // A continuation carries on from the reply's last character, so nothing follows it.
      sourcesInContent: continuing,
      textPart: (text) => ({ type: 'text', text }),
    },
    usedCallIds,
  ).map((turn) => (turn.role === 'assistant' ? { ...turn, ...effort } : turn));
}

/**
 * The code a reply carries when a provider refused a picture the server's own
 * decode accepted. It names no file, so the history stops sending the pictures
 * the refused request carried that the refusing model had not already read,
 * the same rule the web history builder (`buildModelHistory`) applies: unread
 * pictures first, then unread PDFs (whose pages went as pictures), and read
 * pictures only when nothing else could have been refused. Nothing is left out
 * when the reply had already run a tool: the refused picture was then one the
 * turn made, never one the history replays.
 */
const PROVIDER_REFUSED_IMAGE_CODE = 'provider_refused_image';
const MAX_REFUSED_ATTACHMENT_NAME_CHARS = 120;

function isImageAttachment(attachment: MessageAttachment): boolean {
  return attachment.mimeType.startsWith('image/');
}

function isPdfAttachment(attachment: MessageAttachment): boolean {
  return attachment.mimeType === 'application/pdf' || /\.pdf$/i.test(attachment.fileName);
}

function refusedAReplayedPicture(reply: ChatMessage | undefined): reply is ChatMessage {
  if (reply?.role !== 'assistant') return false;
  const code = reply.metadata?.['errorCode'] ?? getMessageStreamErrorCode(reply);
  if (code !== PROVIDER_REFUSED_IMAGE_CODE) return false;
  const persistedTools = reply.metadata?.['tools'];
  const invocations = reply.metadata?.['toolInvocations'] as { observed?: unknown } | undefined;
  const ranATool =
    (reply.toolCalls?.length ?? 0) > 0 ||
    (Array.isArray(persistedTools) && persistedTools.length > 0) ||
    invocations?.observed === true;
  return !ranATool;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

type ServedRoute = { model: string; provider?: string };

/** The model and provider that served a reply; Auto names no model, so it never counts. */
function servedRoute(reply: ChatMessage): ServedRoute | undefined {
  const model =
    nonEmptyString(reply.metadata?.['servedModel']) ??
    nonEmptyString(reply.model) ??
    nonEmptyString(reply.metadata?.['model']);
  if (!model || isAutoModeModelId(model)) return undefined;
  const provider = nonEmptyString(reply.metadata?.['provider']) ?? nonEmptyString(reply.provider);
  return { model, ...(provider ? { provider: provider.toLowerCase() } : {}) };
}

function sameRoute(a: ServedRoute, b: ServedRoute): boolean {
  return a.model === b.model && (!a.provider || !b.provider || a.provider === b.provider);
}

function answered(reply: ChatMessage | undefined): reply is ChatMessage {
  if (reply?.role !== 'assistant' || reply.metadata?.['errorCode']) return false;
  return !hasMessageStreamError(reply) && reply.content.trim().length > 0;
}

/** The last reply to the person's message at `index`, in a thread read as one path. */
function replyTo(messages: readonly ChatMessage[], index: number): ChatMessage | undefined {
  let reply: ChatMessage | undefined;
  for (let next = index + 1; next < messages.length; next += 1) {
    const candidate = messages[next];
    if (candidate?.role !== 'assistant') break;
    reply = candidate;
  }
  return reply;
}

function refusedAttachmentsByMessage(
  messages: readonly ChatMessage[],
): ReadonlyMap<number, ReadonlySet<MessageAttachment>> {
  const replies = messages.map((message, index) =>
    message.role === 'user' ? replyTo(messages, index) : undefined,
  );
  const withheld = new Map<number, Set<MessageAttachment>>();
  const readBy = (route: ServedRoute | undefined, from: number, before: number) => {
    if (!route) return false;
    for (let at = from; at < before; at += 1) {
      const reply = replies[at];
      if (!answered(reply)) continue;
      const served = servedRoute(reply);
      if (served && sameRoute(served, route)) return true;
    }
    return false;
  };
  messages.forEach((message, index) => {
    const reply = replies[index];
    if (message.role !== 'user' || !refusedAReplayedPicture(reply)) return;
    const route = servedRoute(reply);
    const carried = (test: (attachment: MessageAttachment) => boolean, unread: boolean) =>
      messages
        .slice(0, index + 1)
        .flatMap((sent, at) =>
          sent.role !== 'user' || (unread && readBy(route, at, index))
            ? []
            : (sent.attachments ?? [])
                .filter((attachment) => test(attachment) && !withheld.get(at)?.has(attachment))
                .map((attachment) => [at, attachment] as const),
        );
    let suspects = carried(isImageAttachment, true);
    if (suspects.length === 0) suspects = carried(isPdfAttachment, true);
    if (suspects.length === 0) suspects = carried(isImageAttachment, false);
    if (suspects.length === 0) suspects = carried(isPdfAttachment, false);
    for (const [at, attachment] of suspects) {
      const set = withheld.get(at) ?? new Set<MessageAttachment>();
      set.add(attachment);
      withheld.set(at, set);
    }
  });
  return withheld;
}

/** The line that names what was left out. The names are the person's own, quoted on one line as data. */
function refusedAttachmentsNote(refused: readonly MessageAttachment[]): string {
  const names = refused.map((attachment) =>
    JSON.stringify(
      (attachment.fileName || 'an attachment')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_REFUSED_ATTACHMENT_NAME_CHARS),
    ),
  );
  const one = names.length === 1;
  return (
    `[Not sent again: ${names.join(', ')}, attached to this message. A request that carried ` +
    `${one ? 'it' : 'them'} was refused because the model could not read an image, so ` +
    `${one ? 'it is' : 'they are'} left out from here on.]`
  );
}

export function wireHistory(
  messages: ChatMessage[],
  executionMode: ConversationExecutionMode,
  documentContextByMessage: ReadonlyMap<string, string[]> = new Map(),
  options: { continuing?: boolean } = {},
): WireHistoryEntry[] {
  // A council that still works or waits has no answer yet, only a line that says so.
  const thread = messages.filter((m) => !m.isStreaming && !isOpenCouncil(councilReferenceOf(m)));
  const refused = refusedAttachmentsByMessage(thread);
  const usedCallIds = new Set<string>();
  return thread.flatMap((m, index): WireHistoryEntry[] => {
    const settled =
      m.role === 'assistant'
        ? settledClarifyTurn(m.interactiveCards ?? readPersistedInteractiveCards(m.metadata))
        : null;
    const settledTurn = settled ? [{ role: 'user', content: settled }] : [];
    const documentContext = documentContextByMessage.get(m.id);
    const left = refused.get(index);
    const leftOut = left ? (m.attachments ?? []).filter((a) => left.has(a)) : [];
    const turnText = [
      ...(documentContext ?? []),
      // The request was answered with a no, so a later turn never reads it as left open.
      isSafetyDeclinedTurn(m) ? SAFETY_DECLINED_ANSWER : m.content,
      ...(leftOut.length > 0 ? [refusedAttachmentsNote(leftOut)] : []),
    ]
      .filter(Boolean)
      .join('\n\n');
    const replayedAttachments = m.attachments?.filter(
      (a) =>
        !left?.has(a) &&
        (executionMode === 'cloud'
          ? Boolean(a.assetId) ||
            (a.mimeType.startsWith('image/') && /^(https:|data:)/i.test(a.url))
          : a.mimeType.startsWith('image/')),
    );
    const effort = replayedReplyEffort(m.role, m.metadata?.['appliedEffort']);
    const content: string | WireContentPart[] =
      replayedAttachments && replayedAttachments.length > 0
        ? [
            ...(turnText ? [{ type: 'text', text: turnText }] : []),
            ...replayedAttachments.map((a) =>
              a.assetId
                ? { type: 'file', file: { asset_id: a.assetId } }
                : { type: 'image_url', image_url: { url: a.url } },
            ),
          ]
        : turnText;
    if (m.role === 'assistant' && executionMode === 'cloud') {
      return [
        ...cloudReplyTurns(m, content, effort, usedCallIds, options.continuing === true),
        ...settledTurn,
      ];
    }
    return typeof content === 'string'
      ? [{ role: m.role, content, ...effort }, ...settledTurn]
      : [{ role: m.role, ...effort, content }, ...settledTurn];
  });
}
