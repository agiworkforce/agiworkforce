import {
  RESPONDABLE_INTERACTIVE_CARD_KIND,
  readMailSendRecords,
  type MailSendRecord,
} from '@agiworkforce/cloud-contracts';
import {
  isAutoModeModelId,
  isSafetyStopErrorCode,
  replayedReplyEffort,
  SAFETY_DECLINED_ANSWER,
  type Effort,
  type InteractiveCard,
} from '@agiworkforce/types';
import { listEditableAssistantFences } from '@agiworkforce/unified-chat/assistant-fence-edits';
import {
  EMAIL_BLOCK_LANGUAGE,
  promoteProseEmailDraft,
} from '@agiworkforce/unified-chat/rich-blocks';
import {
  hasVisibleHistoryText,
  replayAssistantReply,
  type ReplayedToolCall,
} from '@agiworkforce/unified-chat/tool-history-replay';
import type { Message } from '@shared/stores/web-chat-store';

import { cardOnlyAssistantTurnContent } from '@/features/chat/lib/assistant-history-turn';
import {
  buildApiMessageContent,
  createdFilesHistoryTurn,
  type ApiContentPart,
} from '@/features/chat/lib/persisted-attachments';
import { isChatImageMimeType } from '@/lib/chat-attachment-policy';
import { researchTurnHistoryContent } from '@/features/chat/utils/research-plan';

const CLARIFY_ANSWERED_PREAMBLE = 'The user answered the clarifying questions:';
const CLARIFY_DISMISSED_PREAMBLE = 'The user declined the clarifying questions and said instead:';
const CLARIFY_DISMISSED_SILENTLY = 'The user declined the clarifying questions without answering.';

export type ModelHistoryContent = string | ApiContentPart[];

export type ModelHistoryToolCall = ReplayedToolCall;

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

/**
 * Names a card by its place among the reply's email cards. `blockIndex` counts
 * every editable fence of the reply as shown, and the transcript shows prose
 * drafts promoted to email cards, so the fences are read the same way here.
 */
function emailCardName(content: string, blockIndex: number): string {
  const emails = listEditableAssistantFences(promoteProseEmailDraft(content)).filter(
    (fence) => fence.language === EMAIL_BLOCK_LANGUAGE,
  );
  const position = emails.findIndex((fence) => fence.index === blockIndex);
  if (position === -1) return 'an email card';
  return emails.length === 1 ? 'the email card' : `email card ${position + 1} of ${emails.length}`;
}

/**
 * A `pending` record is a send whose outcome the server never learned (a
 * failed send removes its record), so it is never reported as sent.
 */
function mailSendLine(record: MailSendRecord, card: string): string {
  if (record.status === 'sent') {
    return `The user sent an email from ${card} in the previous assistant reply${
      record.sentAt ? ` at ${record.sentAt}` : ''
    }.`;
  }
  return `The user pressed Send on ${card} in the previous assistant reply at ${record.claimedAt}; whether that email went out is not known.`;
}

/**
 * What the person did with the reply's email cards, from the send records the
 * host wrote. Only the card's place and the time are said: never an address or
 * any text of the email.
 */
function mailSendTurn(message: Message): ModelHistoryMessage | null {
  if (message.role !== 'assistant') return null;
  const records = readMailSendRecords(message.metadata);
  if (records.length === 0) return null;
  const lines = records
    .map((record) => ({ record, at: record.sentAt ?? record.claimedAt }))
    .sort((a, b) => a.record.blockIndex - b.record.blockIndex || a.at.localeCompare(b.at))
    .map(({ record }) => mailSendLine(record, emailCardName(message.content, record.blockIndex)));
  return { role: 'user', content: [...new Set(lines)].join('\n') };
}

function turnsAfterReply(message: Message): ModelHistoryMessage[] {
  return [
    createdFilesHistoryTurn(message),
    settledInteractiveCardTurn(message),
    mailSendTurn(message),
  ].filter((turn): turn is ModelHistoryMessage => turn !== null);
}

/**
 * A reply the provider's safety layer blocked before any content, saved before
 * such turns were stored as the declined sentence, replays as that sentence:
 * the request was answered (with a no), never left open or shown as a failure.
 */
function safetyDeclinedReplyContent(message: Message): string | null {
  if (message.role !== 'assistant' || hasVisibleHistoryText(message.content)) return null;
  const code = message.metadata?.streamError?.code ?? message.metadata?.errorCode;
  return isSafetyStopErrorCode(code) ? SAFETY_DECLINED_ANSWER : null;
}

/**
 * A reply as the turns a provider is shown, its tool calls and their results
 * included (`replayAssistantReply`). A continuation sends the stored text, to
 * which nothing may be added; a research reply's content lists its sources.
 */
function assistantTurns(
  message: Message,
  content: ModelHistoryContent,
  mode: ModelHistoryContentMode,
  effort: Pick<ModelHistoryMessage, 'effort'>,
  used: Set<string>,
): ModelHistoryMessage[] {
  return replayAssistantReply<ApiContentPart>(
    {
      id: message.id,
      content,
      storedText: message.content,
      tools: message.metadata?.tools,
      searchResults: message.metadata?.searchResults,
      agentActivity: message.metadata?.agentActivity,
      toolTextOffsets: message.metadata?.toolTextOffsets,
      sourcesInContent: mode === 'stored' || researchTurnHistoryContent(message) !== null,
      textPart: (text) => ({ type: 'text', text }),
    },
    used,
  ).map((turn) => (turn.role === 'assistant' ? { ...turn, ...effort } : turn));
}

function messageContent(message: Message, mode: ModelHistoryContentMode): ModelHistoryContent {
  if (mode === 'stored') return cardOnlyAssistantTurnContent(message) ?? message.content;
  return (
    safetyDeclinedReplyContent(message) ??
    researchTurnHistoryContent(message) ??
    cardOnlyAssistantTurnContent(message) ??
    buildApiMessageContent(message)
  );
}

/**
 * The code a reply carries when a provider refused a picture the server's own
 * decode accepted (`PROVIDER_REFUSED_IMAGE_CODE` in the completions route's
 * upstream error copy). It names no file, and a picture replayed in history
 * goes out again with every later request, so the history leaves out the
 * suspects (`refusedAttachmentsByMessage`). A file the server itself refused
 * (`unreadable_attachment`, too many, too large together, unsupported) is not
 * handled here: the server names it, and on a later turn reads only that file
 * down to a note and sends the rest. A model-specific refusal
 * (`attachment_too_large`) is not either, since the model the person moves to
 * may read the file.
 */
const PROVIDER_REFUSED_IMAGE_CODE = 'provider_refused_image';
const MAX_REFUSED_ATTACHMENT_NAME_CHARS = 120;

/**
 * The reply that stands for a person's message: the last assistant reply to it.
 * A conversation read whole from storage holds every branch in creation order,
 * so a failed reply can be followed by a regenerated one to the same message,
 * and only the latest decides. Where messages name their parent, only replies
 * to this message count.
 */
function latestReplyTo(messages: readonly Message[], index: number): Message | undefined {
  const own = messages[index];
  let latest: Message | undefined;
  for (let next = index + 1; next < messages.length; next += 1) {
    const candidate = messages[next];
    if (!candidate || candidate.role !== 'assistant') break;
    if (own && candidate.parentId && candidate.parentId !== own.id) continue;
    latest = candidate;
  }
  return latest;
}

/**
 * A refused picture the history must stop sending: the reply failed with the
 * provider's image refusal before its first model call returned. A reply that
 * ran a tool got past that call, so every picture the history and the message
 * sent was read; the refused one was made during the turn (a screenshot, a
 * rendered page) and is never replayed. The page saves the calls as `tools`;
 * a row the server saves itself marks a tool run in `toolInvocations.observed`.
 */
function refusedAReplayedPicture(reply: Message | undefined): reply is Message {
  if (!reply || reply.role !== 'assistant') return false;
  const code = reply.metadata?.errorCode ?? reply.metadata?.streamError?.code;
  if (code !== PROVIDER_REFUSED_IMAGE_CODE) return false;
  const tools = reply.metadata?.tools;
  if (Array.isArray(tools) && tools.length > 0) return false;
  const invocations = (reply.metadata as Record<string, unknown> | undefined)?.['toolInvocations'];
  return (invocations as { observed?: unknown } | undefined)?.observed !== true;
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/**
 * The model and provider that served a reply, or nothing when the row does not
 * say. Auto names no model, so it never counts as one.
 */
function servedRoute(reply: Message): { model: string; provider?: string } | undefined {
  const metadata = reply.metadata as Record<string, unknown> | undefined;
  const model =
    nonEmptyString(metadata?.['servedModel']) ??
    nonEmptyString(reply.model) ??
    nonEmptyString(metadata?.['model']);
  if (!model || isAutoModeModelId(model)) return undefined;
  const provider = nonEmptyString(metadata?.['provider']) ?? nonEmptyString(reply.provider);
  return { model, ...(provider ? { provider: provider.toLowerCase() } : {}) };
}

function sameRoute(
  a: { model: string; provider?: string },
  b: { model: string; provider?: string },
): boolean {
  return a.model === b.model && (!a.provider || !b.provider || a.provider === b.provider);
}

/** A reply that answered: text and no failure. */
function answered(reply: Message | undefined): reply is Message {
  if (!reply || reply.role !== 'assistant' || reply.error) return false;
  if (reply.metadata?.errorCode || reply.metadata?.streamError) return false;
  return hasVisibleHistoryText(reply.content);
}

type MessageAttachment = NonNullable<Message['attachments']>[number];

function isImageAttachment(attachment: MessageAttachment): boolean {
  return attachment.type === 'image' || isChatImageMimeType(attachment.mimeType ?? '');
}

/** A PDF goes to the model with its pages as pictures when it has no text layer. */
function isPdfAttachment(attachment: MessageAttachment): boolean {
  return attachment.mimeType === 'application/pdf' || /\.pdf$/i.test(attachment.name ?? '');
}

/**
 * The attachments left out of the replay, by message. The refusal does not say
 * which picture failed, so the suspects are the attachments the refused request
 * carried that the refusing model had not already read: a message is read once
 * a later request that still carried it was answered on the same model and
 * provider. Pictures are taken first, all at once, so a bad picture on an
 * earlier message stops the failures in one turn. With no such picture, the
 * picture came from a PDF's pages, so those PDFs are taken. Only when every
 * suspect was already read (the route changed under the same model name, say)
 * are the read pictures taken, so the chat always heals. A request that held a
 * new picture and a scanned PDF fails once more if the PDF was the bad one.
 * Other files are never touched.
 */
function refusedAttachmentsByMessage(
  messages: readonly Message[],
): ReadonlyMap<number, ReadonlySet<MessageAttachment>> {
  const replies = messages.map((message, index) =>
    message.role === 'user' ? latestReplyTo(messages, index) : undefined,
  );
  const withheld = new Map<number, Set<MessageAttachment>>();
  const readBy = (route: ReturnType<typeof servedRoute>, from: number, before: number) => {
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

/**
 * A message sent again without the attachments left out: its text, its other
 * files, and a line naming what was left out. The names are the person's own,
 * quoted on one line as data.
 */
function withoutRefusedAttachments(
  message: Message,
  refused: ReadonlySet<MessageAttachment>,
  mode: ModelHistoryContentMode,
): ModelHistoryContent {
  const attachments = message.attachments ?? [];
  const names = attachments
    .filter((attachment) => refused.has(attachment))
    .map((attachment) =>
      JSON.stringify(
        (attachment.name || 'an attachment')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, MAX_REFUSED_ATTACHMENT_NAME_CHARS),
      ),
    );
  const one = names.length === 1;
  const note =
    `[Not sent again: ${names.join(', ')}, attached to this message. A request that carried ` +
    `${one ? 'it' : 'them'} was refused because the model could not read an image, so ` +
    `${one ? 'it is' : 'they are'} left out from here on.]`;
  const rest = messageContent(
    {
      ...message,
      attachments: attachments.filter((attachment) => !refused.has(attachment)),
    },
    mode,
  );
  if (typeof rest === 'string') return hasVisibleHistoryText(rest) ? `${rest}\n\n${note}` : note;
  return [...rest, { type: 'text', text: note }];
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
  const refused =
    mode === 'model'
      ? refusedAttachmentsByMessage(messages)
      : new Map<number, ReadonlySet<MessageAttachment>>();
  return messages.flatMap((message, index): ModelHistoryMessage[] => {
    const left = refused.get(index);
    const content = left
      ? withoutRefusedAttachments(message, left, mode)
      : messageContent(message, mode);
    const effort = replayedReplyEffort(message.role, message.metadata?.appliedEffort);
    const own: ModelHistoryMessage[] =
      message.role === 'assistant'
        ? assistantTurns(message, content, mode, effort, usedCallIds)
        : [{ role: message.role, content, ...effort }];
    return [...own, ...turnsAfterReply(message)];
  });
}
