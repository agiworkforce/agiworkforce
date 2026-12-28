'use client';

import React, {
  useRef,
  useEffect,
  useLayoutEffect,
  useState,
  useCallback,
  useMemo,
  useSyncExternalStore,
  memo,
} from 'react';
import { MessageSearch } from './MessageSearch';
import { matchingGroupIndexes, type RenderedTextCache } from '../../lib/message-search';
import { FREE_QUOTA_EXHAUSTED_CODE } from '@/features/models/lib/free-quota-types';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import Link from 'next/link';
import {
  List,
  useDynamicRowHeight,
  type ListImperativeAPI,
  type RowComponentProps,
} from 'react-window';
import type { ChatMessage } from '@agiworkforce/unified-chat';
import {
  WritingLineageContext,
  buildWritingLineageFromTurns,
  type WritingTurn,
} from '@agiworkforce/unified-chat';
import type { AssistantFenceEdit } from '@agiworkforce/unified-chat/assistant-fence';
import { hasUnavailableWebSearch } from '@agiworkforce/client-runtime';
import {
  awaitsTurnOutcome,
  buildStreamAnnouncement,
  NO_RESPONSE_MESSAGE,
  readAgentActivityStatus,
  RESPONSE_STOPPED_MESSAGE,
} from './stream-announcement';
import {
  LOWEST_PAID_PLAN_TIER,
  formatUsageResetIn,
  getPlanMaxScheduledTasks,
  isFreeBillingPlanTier,
  SAFETY_STOPPED_NOTE,
} from '@agiworkforce/types';
import { useBillingStore } from '@shared/stores/web-auth-store';
import {
  ScheduleFromTurnProvider,
  promptBeforeReply,
  type ScheduleFromTurn,
} from '@/features/schedules/components/schedule-from-turn';
import { isAccountWideUsageBlock } from '@features/chat/stores/account-usage-block';
import { isOpenCouncilReference } from '@/features/council/lib/council-reference';
import { useCouncilStartStore } from '@/features/council/stores/council-start-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import type { MessageMetadata, MessageToolEntry } from '@shared/stores/web-chat-store';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import type { VariantInfo, VariantInfoByMessageId } from '@/features/chat/lib/messageThread';
import type { WebChatMessageMetadata } from '../../types/message-metadata';
import type { ImageRevisionRequest } from '@features/chat/lib/imageGenerationOptions';
import { MessageBubble, type RegenerateModelOption } from './MessageBubble';
import { openModelPicker } from '@features/chat/lib/model-picker-trigger';
import { pickStandardModel, serverAlternative } from '@features/chat/lib/eligible-model';
import { turnWaitsToGoOn } from '../../lib/pending-approval';
import { hasCompatibleFreeErrorRecoveryModel } from '../../lib/free-error-model-recovery';
import type { ResearchPlanDecision, ResearchPlanOptions } from '../research/ResearchActivity';
import type { AgiWorkPlanDecision } from '../work-session/AgiWorkPlanReview';
import {
  InlinePaywallCard,
  normalizePaywallFeature,
  normalizeRequiredTier,
  type PaywallRecoveryAction,
  type RequiredTier,
  type UserTier,
} from '../InlinePaywallCard';
import { TypingIndicator } from './TypingIndicator';
import { FollowUpSuggestions } from '../FollowUpSuggestions';
import {
  SAVE_AS_SKILL_PROMPT,
  SaveAsSkillProvider,
  useSkillAuthoringCapability,
  type SaveAsSkill,
} from '@/features/skills/components/save-as-skill';
import { useGeneratedFollowUps } from '../../hooks/use-generated-follow-ups';
import { collectMessageResearchSources } from '@agiworkforce/unified-chat/message-sources';
import { GreetingBanner } from '../GreetingBanner/GreetingBanner';
import { ComposerFeedbackDialog } from '../Composer/ComposerFeedbackDialog';
import { useSoftKeyboardInset } from '../Composer/soft-keyboard-inset';
import { TranscriptNotice } from './TranscriptNotice';
import { useApprovalDock } from '../approvals/ApprovalDock';
import { useVoiceModeActive } from '@/features/chat/stores/voice-session-store';
import { ChevronDown, CircleAlert, RefreshCw, ShieldAlert, Square } from '@agiworkforce/icons';
import { cn } from '@shared/lib/utils';
import { useTTS } from '@/lib/hooks/useTTS';
import { currentReadAloudMessage, messageReadAloudUnavailable } from '@/lib/read-aloud-policy';
import {
  isLengthLimitedMessage,
  isMessageContinuable,
  hasStreamError,
  hasVisibleContent,
  getStreamErrorMessage,
  LENGTH_LIMIT_NOTICE,
} from '../../lib/continue-generation';
import {
  INCOMPLETE_TURN_CAUSE_BY_ERROR_CODE,
  isContextWindowFullTurn,
  isRefusalFinish,
  isStoppedTurn,
  withTurnErrorReference,
  type IncompleteTurnCause,
  turnFailureRowReason,
  turnRowOwnsFailure,
} from '../../lib/turn-error-notice';
import { isBehindModalLayer } from '@agiworkforce/ui';
import { translateUi } from '@agiworkforce/ui/translate';
import { conversationHref } from '@shared/components/layout/sidebar-session-actions';
import {
  conversationSwitched,
  latestTurnMinHeight,
  nextTranscriptScroll,
  questionJustAsked,
  userScrollKeepsPin,
} from '../../lib/transcriptPin';

const STREAM_ERROR_CONNECTION_DETAIL = 'the connection to the model was interrupted.';

/**
 * Substrings no sentence written for a reader contains, and every serialized
 * error body does. This is the last line of defence rather than the fix: every
 * server path that reports a failure maps it to the reason taxonomy first, and
 * this catches a producer that forgets, because a provider's raw payload in the
 * transcript is worse than a less specific sentence.
 */
const RAW_PAYLOAD_MARKERS = ['{', '}', '":'];

const STREAM_ERROR_REASON_BY_CAUSE: Readonly<Record<IncompleteTurnCause, string>> = {
  rateLimit: 'this model is receiving too many requests right now.',
  providerOutage: 'this model is unavailable right now for a reason on our side.',
  timeout: 'the model took too long to respond.',
  modelRestriction: 'the selected model could not complete this request.',
  contextLength: 'this conversation is too long for the selected model.',
  messageLength: 'this message is too long for the selected model.',
  contextFull: 'this chat is full.',
  outputLimit: "the answer reached this model's maximum length and stopped there.",
  attachment: 'this model could not read one of the attachments.',
  imageRefused: 'the model could not read an image in this chat.',
  toolCall: 'the model produced a tool call this request could not accept.',
  contentFiltered: "the provider's safety system declined this request.",
  planRestriction: 'the selected model is not part of your plan.',
  workspacePolicy: 'your workspace administrator has turned this off for your account.',
  twoFactorRequired: 'your workspace requires two-factor authentication.',
  sessionExpired: 'your session ended before this turn finished.',
  accountLimit: 'you have reached a usage limit on your account.',
  interrupted: 'the response stopped part way through; the part that arrived is kept above.',
  sharedFreeAllowance:
    'the free model has used up the allowance everyone on the Free plan shares, which is not a limit on your account.',
  timeBudget: 'this answer needed more time than one run allows and stopped before it was written.',
  emptyResponse: 'no response was returned.',
};

function isPlainReason(reason: string): boolean {
  return !RAW_PAYLOAD_MARKERS.some((marker) => reason.includes(marker));
}

function isMediaGenerationTurn(message: ChatMessage): boolean {
  const toolType = message.metadata?.['toolType'];
  return toolType === 'image-generation' || toolType === 'video-generation';
}

function streamErrorCode(message: ChatMessage): string | undefined {
  const streamError = (message.metadata as { streamError?: unknown } | undefined)?.streamError;
  const code =
    streamError && typeof streamError === 'object'
      ? (streamError as { code?: unknown }).code
      : undefined;
  return typeof code === 'string' ? code : undefined;
}

/**
 * The detail on its own. The row that carries it already leads with the run's
 * own status, so repeating "No response was returned" there would say the same
 * thing twice in one line.
 */
function streamErrorReason(message: ChatMessage): string {
  const reported = getStreamErrorMessage(message);
  if (reported && isPlainReason(reported)) return withTurnErrorReference(reported, message);
  const code = streamErrorCode(message);
  const cause = code ? INCOMPLETE_TURN_CAUSE_BY_ERROR_CODE[code] : undefined;
  return withTurnErrorReference(
    cause
      ? translateUi('errors', `turn.reason.${cause}`, STREAM_ERROR_REASON_BY_CAUSE[cause])
      : translateUi('errors', 'turn.reason.connection', STREAM_ERROR_CONNECTION_DETAIL),
    message,
  );
}

const TURN_NOTICE_LINK_CLASS =
  'flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-md px-2 py-1 font-medium text-foreground underline-offset-2 transition-colors hover:bg-muted hover:underline pointer-coarse:min-h-11 pointer-coarse:min-w-11';
const SWITCH_MODEL_ACTION_LABEL = 'Switch model';
const RETRY_ACTION_LABEL = 'Retry';
const RETRY_ACTION_ARIA = 'Retry this response';
const CONTINUE_ACTION_ARIA = 'Continue generating this response';

const MODEL_SWITCH_WORTHY_STREAM_ERROR_CODES = new Set([
  'provider_quota_exhausted',
  'provider_overloaded',
  'provider_unreachable',
  'provider_error',
  'provider_billing_exhausted',
  'model_not_found',
]);

/**
 * A provider that refused a picture refuses the same request again, so Retry
 * would fail the same way; the next message is sent without the picture
 * (`refusedAttachmentsByMessage` in model-history.ts), which the reason says.
 */
function streamErrorRetriesTheSameWay(message: ChatMessage): boolean {
  const code = streamErrorCode(message) ?? errorCodeOf(message);
  return code !== undefined && INCOMPLETE_TURN_CAUSE_BY_ERROR_CODE[code] === 'imageRefused';
}

function errorCodeOf(message: ChatMessage): string | undefined {
  const code = (message.metadata as { errorCode?: unknown } | undefined)?.errorCode;
  return typeof code === 'string' ? code : undefined;
}

function streamErrorNeedsModelSwitch(message: ChatMessage): boolean {
  const code = streamErrorCode(message);
  return code !== undefined && MODEL_SWITCH_WORTHY_STREAM_ERROR_CODES.has(code);
}

export interface ChatMessageListProps {
  messages: ChatMessage[];
  transcriptPatch?: { previous: readonly ChatMessage[]; index: number } | null;
  currentTier?: UserTier;
  conversationId?: string | null;
  isLoading?: boolean;
  onRegenerate?: (messageId: string) => void;
  onRetryResearch?: (messageId: string) => void;
  onResearchPlanDecision?: (
    messageId: string,
    decision: ResearchPlanDecision,
    options?: ResearchPlanOptions,
  ) => void;
  onAgiWorkPlanDecision?: (id: string, decision: AgiWorkPlanDecision) => void;
  retryingResearchMessageId?: string | null;
  onContinue?: (messageId: string) => void;
  onEdit?: (messageId: string, newContent: string) => void;
  onDelete?: (messageId: string) => void;
  onDeleteVariant?: (messageId: string) => void;
  countVariantFollowers?: (messageId: string) => number;
  onReact?: (messageId: string, reactionType: 'up' | 'down' | null) => void;
  onPin?: (messageId: string) => void;
  onFenceEdit?: (messageId: string, edit: AssistantFenceEdit) => Promise<void>;
  branchGroupsByMessageId?: Readonly<Record<string, MessageBranchGroup>>;
  branchingMessageId?: string | null;
  onBranch?: (messageId: string, kind: 'branch') => void;
  onSwitchBranch?: (conversationId: string) => void;
  /** Pager state per visible message; empty for a conversation with no variants. */
  variantInfoByMessageId?: VariantInfoByMessageId;
  onSelectVariant?: (messageId: string) => void;
  /**
   * The row the visible path ends at. Folded into the virtualization key because
   * react-window v2 caches measured heights BY INDEX with no partial
   * invalidation: after a switch, index 4 is a different message of a different
   * height, and the cached value would place every row below it wrong.
   */
  activeLeafId?: string | null;
  /**
   * The sibling the reader just paged to. Its group is scrolled into view on a
   * leaf change instead of the transcript jumping to the bottom, the reader is
   * comparing answers at the branch point, not following a new one.
   */
  variantAnchorMessageId?: string | null;
  /**
   * A message opened from search. Its row may not be mounted in a long
   * transcript, so the list scrolls to it by index instead of by element.
   */
  jumpToMessageId?: string | null;
  isConversationStreaming?: boolean;
  onRegenerateImage?: (messageId: string, opts: ImageRevisionRequest) => Promise<string>;
  onResumeVideo?: (messageId: string) => void;
  onRetryVideo?: (messageId: string) => void;
  onSendMessage?: (content: string) => void;
  isUserTyping?: boolean;
  className?: string;
  onPaywallUpgrade?: (
    messageId: string,
    requiredTier: RequiredTier,
    recoveryAction: PaywallRecoveryAction,
  ) => void;
  onPaywallDismiss?: (messageId: string) => void;
  /**
   * Sends a prompt as the user's next turn. onSendMessage fills the composer for
   * follow-up suggestions; Save as skill sends at once, as Claude's does.
   */
  onSubmitPrompt?: (prompt: string) => void;
  temporaryChat?: boolean;
  /** Drawn above the first turn, such as the header of a chat that continues a full one. */
  transcriptHeader?: React.ReactNode;
  /** Opens the schedule dialog prefilled with the request that produced a reply. */
  onScheduleTurn?: (prompt: string) => void;
  onRegenerateWithModel?: (messageId: string, modelId: string) => void;
  regenerateModelOptions?: ReadonlyArray<RegenerateModelOption>;
  /**
   * The turn-error notice is resolved and rendered in the composer column, so
   * the transcript is told that it is on screen rather than deciding it again.
   * Follow-up suggestions read it: a turn that already carries Retry must not
   * also be offered questions picked from the words of its own error sentence.
   */
  turnErrorActive?: boolean;
}

export interface MessageBranchGroup {
  messageId: string;
  activeConversationId: string;
  branches: Array<{ conversationId: string; title: string }>;
}

interface MessageGroup {
  role: 'user' | 'assistant';
  messages: ChatMessage[];
  firstId: string;
  startIndex: number;
}

// Pure helpers (exported for tests)

/**
 * The first group index whose row now renders something else, or -1 when every
 * surviving row still holds what it held.
 *
 * react-window v2 caches measured row heights BY INDEX, so a row that changes
 * meaning keeps a height that describes the message it used to show. Retry and
 * variant paging only ever rewrite a SUFFIX of the transcript, and this returns
 * where that suffix starts so the rows above keep their measurements. Throwing
 * the whole cache away would put every row back on the default estimate, and
 * `scrollToRow` would then resolve the bottom of a long thread hundreds of rows
 * too high, landing the reader on an unrelated message.
 *
 * A group that only grew, which is what a streamed turn does, is not a change:
 * its stale height is a far better estimate than the default, and the resize
 * observer corrects it as soon as it is on screen.
 */
export function firstChangedGroupIndex(previous: MessageGroup[], next: MessageGroup[]): number {
  const shared = Math.min(previous.length, next.length);
  for (let index = 0; index < shared; index += 1) {
    const before = previous[index]!;
    const after = next[index]!;
    if (before.role !== after.role) return index;
    if (before.messages.length > after.messages.length) return index;
    for (let position = 0; position < before.messages.length; position += 1) {
      if (before.messages[position]?.id !== after.messages[position]?.id) return index;
    }
  }
  // A transcript that lost groups leaves the rows past its new end holding
  // heights measured for messages that are no longer on the visible path.
  return previous.length > next.length ? shared : -1;
}

export function groupMessages(messages: ChatMessage[]): MessageGroup[] {
  if (messages.length === 0) return [];

  const groups: MessageGroup[] = [];

  for (const [index, msg] of messages.entries()) {
    const role = msg.role === 'user' ? 'user' : 'assistant';
    const lastGroup = groups[groups.length - 1];

    if (lastGroup && lastGroup.role === role) {
      lastGroup.messages.push(msg);
    } else {
      groups.push({ role, messages: [msg], firstId: msg.id, startIndex: index });
    }
  }

  return groups;
}

function findMessageGroup(groups: MessageGroup[], messageIndex: number): number {
  let low = 0;
  let high = groups.length - 1;
  while (low <= high) {
    const middle = Math.floor((low + high) / 2);
    const group = groups[middle]!;
    if (messageIndex < group.startIndex) {
      high = middle - 1;
    } else if (messageIndex >= group.startIndex + group.messages.length) {
      low = middle + 1;
    } else {
      return middle;
    }
  }
  return -1;
}

export function patchMessageGroups(
  messages: ChatMessage[],
  patch: { previous: readonly ChatMessage[]; index: number },
  previousGroups: MessageGroup[],
): MessageGroup[] {
  if (patch.previous.length !== messages.length) return groupMessages(messages);
  const before = patch.previous[patch.index];
  const after = messages[patch.index];
  if (!before || !after || before.id !== after.id || before.role !== after.role) {
    return groupMessages(messages);
  }
  const groupIndex = findMessageGroup(previousGroups, patch.index);
  if (groupIndex < 0) return groupMessages(messages);
  const previousGroup = previousGroups[groupIndex]!;
  const position = patch.index - previousGroup.startIndex;
  if (previousGroup.messages[position] !== before) return groupMessages(messages);

  const nextGroupMessages = previousGroup.messages.slice();
  nextGroupMessages[position] = after;
  const groups = previousGroups.slice();
  groups[groupIndex] = { ...previousGroup, messages: nextGroupMessages };
  return groups;
}

const groupedMessageTranscripts = new WeakMap<readonly ChatMessage[], MessageGroup[]>();

function projectMessageGroups(
  messages: ChatMessage[],
  patch: { previous: readonly ChatMessage[]; index: number } | null | undefined,
): MessageGroup[] {
  const cached = groupedMessageTranscripts.get(messages);
  if (cached) return cached;
  const previousGroups = patch ? groupedMessageTranscripts.get(patch.previous) : undefined;
  const groups =
    patch && previousGroups
      ? patchMessageGroups(messages, patch, previousGroups)
      : groupMessages(messages);
  groupedMessageTranscripts.set(messages, groups);
  return groups;
}

const ScrollToBottomButton = memo(({ onClick }: { onClick: () => void }) => {
  const prefersReducedMotion = useReducedMotion();
  return (
    <motion.button
      initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.8 }}
      animate={prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1 }}
      exit={prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.8 }}
      transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.15 }}
      onClick={onClick}
      className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-popover transition-colors hover:bg-muted"
      aria-label="Scroll to bottom"
    >
      <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
    </motion.button>
  );
});
ScrollToBottomButton.displayName = 'ScrollToBottomButton';

interface MessageGroupRowProps {
  group: MessageGroup;
  isLastGroup: boolean;
  currentTier: UserTier;
  onRegenerate?: (id: string) => void;
  onRetryResearch?: (id: string) => void;
  onResearchPlanDecision?: (
    id: string,
    decision: ResearchPlanDecision,
    options?: ResearchPlanOptions,
  ) => void;
  onAgiWorkPlanDecision?: (id: string, decision: AgiWorkPlanDecision) => void;
  retryingResearchMessageId?: string | null;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  onDeleteVariant?: (id: string) => void;
  countVariantFollowers?: (id: string) => number;
  onReact?: (id: string, reactionType: 'up' | 'down' | null) => void;
  onPin?: (id: string) => void;
  /** A temporary chat keeps no server rows, so a turn cannot be rated. */
  ratingUnavailable?: boolean;
  onFenceEdit?: (messageId: string, edit: AssistantFenceEdit) => Promise<void>;
  branchGroupsByMessageId?: Readonly<Record<string, MessageBranchGroup>>;
  branchingMessageId?: string | null;
  onBranch?: (messageId: string, kind: 'branch') => void;
  onSwitchBranch?: (conversationId: string) => void;
  variantInfoByMessageId?: VariantInfoByMessageId;
  onSelectVariant?: (messageId: string) => void;
  isConversationStreaming: boolean;
  onPaywallUpgrade?: (
    messageId: string,
    requiredTier: RequiredTier,
    recoveryAction: PaywallRecoveryAction,
  ) => void;
  onPaywallDismiss?: (messageId: string) => void;
  onRegenerateImage?: (messageId: string, opts: ImageRevisionRequest) => Promise<string>;
  onResumeVideo?: (messageId: string) => void;
  onRetryVideo?: (messageId: string) => void;
  speakingMessageId: string | null;
  isReadAloudSupported: boolean;
  onReadAloud: (messageId: string, content: string) => void;
  onRegenerateWithModel?: (messageId: string, modelId: string) => void;
  regenerateModelOptions?: ReadonlyArray<RegenerateModelOption>;
  /** Sends a follow-up suggestion as the next turn. Absent, the suggestion stays text. */
  onSubmitPrompt?: (prompt: string) => void;
  /** Attached to the last assistant turn only; see MessageBubble.turnFailureReason. */
  lastTurnFailureReason?: string;
  lastTurnFailureActions?: React.ReactNode;
  resendBlockedMessageIds: ReadonlySet<string>;
  /** User messages whose reply was refused because the chat is full; see replyIsContextFull. */
  contextFullRefusedMessageIds: ReadonlySet<string>;
}

interface MessageRowProps {
  message: ChatMessage;
  isLastMessage?: boolean;
  isResendBlocked: boolean;
  /** The chat refused this message as full: a resend or a branch from it is refused the same way. */
  isRefusedAsFull: boolean;
  lastTurnFailureReason?: string;
  lastTurnFailureActions?: React.ReactNode;
  currentTier: UserTier;
  onRegenerate?: (id: string) => void;
  onRetryResearch?: (id: string) => void;
  onResearchPlanDecision?: (
    id: string,
    decision: ResearchPlanDecision,
    options?: ResearchPlanOptions,
  ) => void;
  onAgiWorkPlanDecision?: (id: string, decision: AgiWorkPlanDecision) => void;
  retryingResearchMessageId?: string | null;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  onDeleteVariant?: (id: string) => void;
  countVariantFollowers?: (id: string) => number;
  onReact?: (id: string, reactionType: 'up' | 'down' | null) => void;
  onPin?: (id: string) => void;
  /** A temporary chat keeps no server rows, so a turn cannot be rated. */
  ratingUnavailable?: boolean;
  onFenceEdit?: (messageId: string, edit: AssistantFenceEdit) => Promise<void>;
  branchGroup?: MessageBranchGroup;
  isBranching: boolean;
  onBranch?: (messageId: string, kind: 'branch') => void;
  onSwitchBranch?: (conversationId: string) => void;
  variantInfo?: VariantInfo;
  onSelectVariant?: (messageId: string) => void;
  isConversationStreaming: boolean;
  onPaywallUpgrade?: (
    messageId: string,
    requiredTier: RequiredTier,
    recoveryAction: PaywallRecoveryAction,
  ) => void;
  onPaywallDismiss?: (messageId: string) => void;
  onRegenerateImage?: (messageId: string, opts: ImageRevisionRequest) => Promise<string>;
  onResumeVideo?: (messageId: string) => void;
  onRetryVideo?: (messageId: string) => void;
  speakingMessageId: string | null;
  isReadAloudSupported: boolean;
  onReadAloud: (messageId: string, content: string) => void;
  onRegenerateWithModel?: (messageId: string, modelId: string) => void;
  regenerateModelOptions?: ReadonlyArray<RegenerateModelOption>;
  /** Sends a follow-up suggestion as the next turn. Absent, the suggestion stays text. */
  onSubmitPrompt?: (prompt: string) => void;
}

type RenderedMessageMetadata = MessageMetadata &
  Pick<WebChatMessageMetadata, 'citations' | 'videoUrl' | 'tokensUsed'>;

function getMeta(msg: ChatMessage | undefined): RenderedMessageMetadata | undefined {
  return msg?.metadata as RenderedMessageMetadata | undefined;
}

function toolEntriesEqual(
  prev: MessageToolEntry[] | undefined,
  next: MessageToolEntry[] | undefined,
): boolean {
  if (prev === next) return true;
  if (!prev || !next) return false;
  if (prev.length !== next.length) return false;
  for (let index = 0; index < prev.length; index += 1) {
    const a = prev[index];
    const b = next[index];
    if (!a || !b) return false;
    if (
      a.id !== b.id ||
      a.toolCallId !== b.toolCallId ||
      a.name !== b.name ||
      a.status !== b.status ||
      a.approved !== b.approved ||
      a.requiresApproval !== b.requiresApproval ||
      a.durationMs !== b.durationMs ||
      a.args !== b.args ||
      a.error !== b.error ||
      a.result !== b.result ||
      a.statusPhrase !== b.statusPhrase ||
      a.parallelGroup !== b.parallelGroup
    ) {
      return false;
    }
  }
  return true;
}

function renderedMetadataEqual(
  prev: RenderedMessageMetadata | undefined,
  next: RenderedMessageMetadata | undefined,
): boolean {
  if (prev === next) return true;
  return (
    prev?.thinkingContent === next?.thinkingContent &&
    prev?.isThinkingStreaming === next?.isThinkingStreaming &&
    prev?.thinkingSegments === next?.thinkingSegments &&
    prev?.thinkingSteps === next?.thinkingSteps &&
    prev?.reaction === next?.reaction &&
    prev?.isPinned === next?.isPinned &&
    prev?.paywall === next?.paywall &&
    prev?.finishReason === next?.finishReason &&
    prev?.streamError === next?.streamError &&
    prev?.agentActivity === next?.agentActivity &&
    prev?.cloudApproval === next?.cloudApproval &&
    prev?.research === next?.research &&
    prev?.council === next?.council &&
    prev?.generatedFiles === next?.generatedFiles &&
    prev?.searchResults === next?.searchResults &&
    prev?.isSearching === next?.isSearching &&
    prev?.codeExecutionResult === next?.codeExecutionResult &&
    prev?.isExecutingCode === next?.isExecutingCode &&
    prev?.citations === next?.citations &&
    prev?.documentData === next?.documentData &&
    prev?.artifactManifest === next?.artifactManifest &&
    prev?.generatedFile === next?.generatedFile &&
    prev?.computeSession === next?.computeSession &&
    prev?.imageUrl === next?.imageUrl &&
    prev?.videoUrl === next?.videoUrl &&
    prev?.videoTaskId === next?.videoTaskId &&
    prev?.videoStatus === next?.videoStatus &&
    prev?.videoProvider === next?.videoProvider &&
    prev?.videoModel === next?.videoModel &&
    prev?.videoProgress === next?.videoProgress &&
    prev?.imageStage === next?.imageStage &&
    prev?.videoError === next?.videoError &&
    prev?.model === next?.model &&
    prev?.tokensUsed === next?.tokensUsed &&
    toolEntriesEqual(prev?.tools, next?.tools)
  );
}

function messageRenderEqual(prevMessage: ChatMessage, nextMessage: ChatMessage): boolean {
  return (
    prevMessage.id === nextMessage.id &&
    prevMessage.content === nextMessage.content &&
    prevMessage.role === nextMessage.role &&
    prevMessage.createdAt === nextMessage.createdAt &&
    prevMessage.isStreaming === nextMessage.isStreaming &&
    attachmentsEqual(prevMessage.attachments, nextMessage.attachments) &&
    renderedMetadataEqual(getMeta(prevMessage), getMeta(nextMessage))
  );
}

function attachmentsEqual(
  prev: ChatMessage['attachments'],
  next: ChatMessage['attachments'],
): boolean {
  if (prev === next) return true;
  const a = prev ?? [];
  const b = next ?? [];
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index];
    const right = b[index];
    if (!left || !right) return false;
    if (
      left.id !== right.id ||
      left.name !== right.name ||
      left.type !== right.type ||
      left.size !== right.size ||
      left.url !== right.url
    ) {
      return false;
    }
  }
  return true;
}

const UNKNOWN_MESSAGE_TIMESTAMP = new Date(0);

function messageBubbleAttachments(message: ChatMessage) {
  return (message.attachments ?? []).flatMap((attachment) => {
    if (!attachment.url) return [];
    const persisted = attachment as typeof attachment & { mimeType?: string };
    const mimeType =
      persisted.mimeType ??
      (attachment.type === 'image'
        ? 'image/*'
        : attachment.type === 'file'
          ? 'application/octet-stream'
          : attachment.type);
    return [
      {
        id: attachment.id,
        name: attachment.name,
        type: mimeType,
        size: attachment.size ?? 0,
        url: attachment.url,
      },
    ];
  });
}

function paywallResetLabel(paywall: { showResetTime?: boolean; resetAt?: string }): string {
  if (!paywall.showResetTime || !paywall.resetAt) return '';
  return formatUsageResetIn(paywall.resetAt) ?? '';
}

const MESSAGE_ROW_MESSAGE_KEY = 'message';

function messageRowPropsEqual(prev: MessageRowProps, next: MessageRowProps): boolean {
  if (!messageRenderEqual(prev.message, next.message)) return false;
  const keys = Object.keys(next) as Array<keyof MessageRowProps>;
  if (keys.length !== Object.keys(prev).length) return false;
  return keys.every((key) => key === MESSAGE_ROW_MESSAGE_KEY || prev[key] === next[key]);
}

const MessageRow = memo(function MessageRow({
  message,
  isLastMessage,
  isResendBlocked,
  isRefusedAsFull,
  lastTurnFailureReason,
  lastTurnFailureActions,
  currentTier,
  onRegenerate,
  onRetryResearch,
  onResearchPlanDecision,
  onAgiWorkPlanDecision,
  retryingResearchMessageId,
  onEdit,
  onDelete,
  onDeleteVariant,
  countVariantFollowers,
  onReact,
  onPin,
  ratingUnavailable = false,
  onFenceEdit,
  branchGroup,
  isBranching,
  onBranch,
  onSwitchBranch,
  variantInfo,
  onSelectVariant,
  isConversationStreaming,
  onPaywallUpgrade,
  onPaywallDismiss,
  onRegenerateImage,
  onResumeVideo,
  onRetryVideo,
  speakingMessageId,
  isReadAloudSupported,
  onReadAloud,
  onRegenerateWithModel,
  regenerateModelOptions,
  onSubmitPrompt,
}: MessageRowProps) {
  const meta = getMeta(message);
  const paywall = meta?.paywall;
  const requiredTier = normalizeRequiredTier(paywall?.requiredTier ?? LOWEST_PAID_PLAN_TIER);

  const timestamp = useMemo(
    () => (message.createdAt ? new Date(message.createdAt) : UNKNOWN_MESSAGE_TIMESTAMP),
    [message.createdAt],
  );

  const attachments = useMemo(() => messageBubbleAttachments(message), [message]);

  const councilStarting = useCouncilStartStore(({ starts }) => message.id in starts);
  const handleRegenerate = useCallback(
    () => onRegenerate?.(message.id),
    [onRegenerate, message.id],
  );
  const handleDelete = useCallback(() => onDelete?.(message.id), [onDelete, message.id]);
  const handleEdit = useCallback(() => onEdit?.(message.id), [onEdit, message.id]);
  const handleBranch = useCallback(() => onBranch?.(message.id, 'branch'), [onBranch, message.id]);
  const handlePaywallUpgrade = useCallback(
    () => onPaywallUpgrade?.(message.id, requiredTier, paywall?.recoveryAction ?? 'upgrade'),
    [onPaywallUpgrade, message.id, paywall?.recoveryAction, requiredTier],
  );
  const handlePaywallDismiss = useCallback(
    () => onPaywallDismiss?.(message.id),
    [onPaywallDismiss, message.id],
  );
  const paywallAlternative = useMemo(
    () =>
      paywall?.suggestStandardModel && onRegenerateWithModel && regenerateModelOptions
        ? (serverAlternative(regenerateModelOptions, paywall.alternativeModelId) ??
          pickStandardModel(regenerateModelOptions, meta?.model))
        : null,
    [
      paywall?.suggestStandardModel,
      paywall?.alternativeModelId,
      onRegenerateWithModel,
      regenerateModelOptions,
      meta?.model,
    ],
  );
  const handlePaywallSwitchModel = useCallback(
    (modelId: string) => onRegenerateWithModel?.(message.id, modelId),
    [onRegenerateWithModel, message.id],
  );
  // Retry is the whole point of this variant, so it is offered only where the
  // transcript can actually resend, `handleRegenerate` resolves the user turn
  // behind this row and replays it, the same path the retry affordance uses.
  // Without a resend the card falls back to the ordinary refusal rather than
  // rendering a button that does nothing.
  const freeCapacityRecovery = useMemo(
    () =>
      paywall?.freeCapacity && onRegenerate
        ? { ...paywall.freeCapacity, onRetry: handleRegenerate }
        : undefined,
    [paywall?.freeCapacity, onRegenerate, handleRegenerate],
  );
  const freeLimitRecovery = useMemo(
    () =>
      paywall?.freeLimit
        ? {
            modelName: paywall.freeLimit.modelName,
            reason: paywall.freeLimit.reason,
            ...(paywall.freeLimit.alternativeModel
              ? { alternativeModel: paywall.freeLimit.alternativeModel }
              : {}),
            ...(paywall.freeLimit.byokHref ? { byokHref: paywall.freeLimit.byokHref } : {}),
            ...(onRegenerateWithModel ? { onSwitchModel: handlePaywallSwitchModel } : {}),
          }
        : undefined,
    [paywall?.freeLimit, onRegenerateWithModel, handlePaywallSwitchModel],
  );
  const handleRegenerateImage = useCallback(
    (opts: ImageRevisionRequest) => onRegenerateImage!(message.id, opts),
    [onRegenerateImage, message.id],
  );
  const branchNavigation = useMemo(
    () =>
      branchGroup && onSwitchBranch
        ? {
            branches: branchGroup.branches.map((branch) => ({
              id: branch.conversationId,
              name: branch.title,
              forkPointMessageId: message.id,
            })),
            activeBranchId: branchGroup.activeConversationId,
            onSwitch: onSwitchBranch,
          }
        : undefined,
    [branchGroup, message.id, onSwitchBranch],
  );

  // An account-wide block is stated once, on the composer, and stays there
  // until the account state changes. Repeating it here left a card behind in
  // whichever transcript happened to hit the limit and said nothing in any
  // other conversation, which is the whole defect. Per-turn refusals, the ones
  // a different request can answer, keep their card on the turn that caused
  // them.
  // A limit that stopped a turn after it produced work keeps the answer and
  // sits under it; only a turn that never ran gives its place to the card.
  const keepsPartialAnswer = paywall?.keepsPartialAnswer === true;
  if (paywall && !keepsPartialAnswer && isAccountWideUsageBlock(paywall)) return null;
  // A turn the plan's context cap refused has no answer to show, and a resend
  // is refused the same way: the card above the composer says why and offers
  // New chat and Upgrade, so no failure row, Regenerate or Branch is drawn.
  if (isContextWindowFullTurn(message)) return null;
  const paywallCard = paywall ? (
    // The card takes the transcript's column. Rendered bare it spanned the
    // full surface, 206px past the message and composer edges on either side.
    <div className="message-row">
      <div className="message-inner">
        <div className="min-w-0 flex-1">
          <InlinePaywallCard
            feature={normalizePaywallFeature(paywall.feature)}
            currentTier={currentTier}
            requiredTier={requiredTier}
            reason={paywall.reason}
            showUpgradeCta={paywall.showUpgradeCta ?? true}
            suggestStandardModel={paywall.suggestStandardModel ?? false}
            resetLabel={paywallResetLabel(paywall)}
            recoveryAction={paywall.recoveryAction ?? 'upgrade'}
            {...(freeCapacityRecovery ? { freeCapacity: freeCapacityRecovery } : {})}
            {...(freeLimitRecovery ? { freeLimit: freeLimitRecovery } : {})}
            {...(paywallAlternative
              ? { alternativeModel: paywallAlternative, onSwitchModel: handlePaywallSwitchModel }
              : {})}
            onUpgrade={handlePaywallUpgrade}
            onDismiss={handlePaywallDismiss}
          />
        </div>
      </div>
    </div>
  ) : null;
  if (paywallCard && !keepsPartialAnswer) return paywallCard;

  const displayRole = message.role === 'system' ? 'assistant' : message.role;
  const partialAnswerCard =
    paywallCard && keepsPartialAnswer && paywall && !isAccountWideUsageBlock(paywall)
      ? paywallCard
      : null;

  return (
    <>
      <MessageBubble
        message={{
          id: message.id,
          role: displayRole,
          content: message.content,
          timestamp,
          isStreaming: message.isStreaming,
          attachments,
          metadata: message.metadata as Parameters<typeof MessageBubble>[0]['message']['metadata'],
        }}
        onFollowUp={displayRole === 'assistant' ? onSubmitPrompt : undefined}
        onRegenerate={
          onRegenerate &&
          !isResendBlocked &&
          (displayRole !== 'assistant' ||
            (message.metadata?.['errorCode'] !== FREE_QUOTA_EXHAUSTED_CODE &&
              !isOpenCouncilReference(getMeta(message)?.council) &&
              !councilStarting))
            ? handleRegenerate
            : undefined
        }
        onRetryResearch={
          onRetryResearch && displayRole === 'assistant' && message.metadata?.['research']
            ? onRetryResearch
            : undefined
        }
        onResearchPlanDecision={
          onResearchPlanDecision && displayRole === 'assistant' && message.metadata?.['research']
            ? onResearchPlanDecision
            : undefined
        }
        onAgiWorkPlanDecision={
          onAgiWorkPlanDecision && displayRole === 'assistant' && message.metadata?.['agiWorkPlan']
            ? onAgiWorkPlanDecision
            : undefined
        }
        isRetryingResearch={retryingResearchMessageId === message.id}
        onEdit={onEdit && displayRole === 'user' ? handleEdit : undefined}
        onDelete={onDelete ? handleDelete : undefined}
        onDeleteVariant={onDeleteVariant}
        countVariantFollowers={countVariantFollowers}
        onReact={onReact && displayRole === 'assistant' ? onReact : undefined}
        onPin={onPin}
        ratingUnavailable={ratingUnavailable}
        onFenceEdit={onFenceEdit}
        onBranch={onBranch && !isRefusedAsFull ? handleBranch : undefined}
        isBranching={isBranching}
        branchNavigation={branchNavigation}
        variantInfo={variantInfo}
        onSelectVariant={onSelectVariant}
        isConversationStreaming={isConversationStreaming}
        onRegenerateImage={onRegenerateImage ? handleRegenerateImage : undefined}
        onResumeVideo={onResumeVideo}
        onRetryVideo={onRetryVideo}
        onReadAloud={displayRole === 'assistant' ? onReadAloud : undefined}
        readAloudUnavailableReason={messageReadAloudUnavailable(message)}
        isReadingAloud={speakingMessageId === message.id}
        isReadAloudSupported={isReadAloudSupported}
        isLatestTurn={displayRole === 'assistant' && Boolean(isLastMessage)}
        isSuperseded={!isLastMessage}
        {...(displayRole === 'assistant' && isLastMessage && lastTurnFailureReason
          ? { turnFailureReason: lastTurnFailureReason }
          : {})}
        {...(displayRole === 'assistant' && isLastMessage && lastTurnFailureActions
          ? { turnFailureActions: lastTurnFailureActions }
          : {})}
        onRegenerateWithModel={
          onRegenerateWithModel && displayRole === 'assistant' ? onRegenerateWithModel : undefined
        }
        regenerateModelOptions={regenerateModelOptions}
      />
      {partialAnswerCard}
    </>
  );
}, messageRowPropsEqual);

function groupContentEqual(
  prev: MessageGroup | undefined,
  next: MessageGroup | undefined,
): boolean {
  if (prev === next) return true;
  if (!prev || !next) return false;
  return (
    prev.firstId === next.firstId &&
    prev.messages.length === next.messages.length &&
    prev.messages.every((prevMessage, index) => {
      const nextMessage = next.messages[index];
      if (!nextMessage) return false;
      return messageRenderEqual(prevMessage, nextMessage);
    })
  );
}

const MessageGroupRow = memo(
  ({
    group,
    isLastGroup,
    currentTier,
    onRegenerate,
    onRetryResearch,
    onResearchPlanDecision,
    onAgiWorkPlanDecision,
    retryingResearchMessageId,
    onEdit,
    onDelete,
    onDeleteVariant,
    countVariantFollowers,
    onReact,
    onPin,
    ratingUnavailable,
    onFenceEdit,
    branchGroupsByMessageId,
    branchingMessageId,
    onBranch,
    onSwitchBranch,
    variantInfoByMessageId,
    onSelectVariant,
    isConversationStreaming,
    onPaywallUpgrade,
    onPaywallDismiss,
    onRegenerateImage,
    onResumeVideo,
    onRetryVideo,
    speakingMessageId,
    isReadAloudSupported,
    onReadAloud,
    onRegenerateWithModel,
    regenerateModelOptions,
    onSubmitPrompt,
    lastTurnFailureReason,
    lastTurnFailureActions,
    resendBlockedMessageIds,
    contextFullRefusedMessageIds,
  }: MessageGroupRowProps) => {
    return (
      <div
        className={cn('message-group', group.role === 'user' ? 'user-group' : 'assistant-group')}
      >
        {group.messages.map((message, index) => (
          <MessageRow
            key={message.id}
            message={message}
            isLastMessage={isLastGroup && index === group.messages.length - 1}
            isResendBlocked={resendBlockedMessageIds.has(message.id)}
            isRefusedAsFull={contextFullRefusedMessageIds.has(message.id)}
            {...(isLastGroup && index === group.messages.length - 1
              ? { lastTurnFailureReason, lastTurnFailureActions }
              : {})}
            currentTier={currentTier}
            onRegenerate={onRegenerate}
            onRetryResearch={onRetryResearch}
            onResearchPlanDecision={onResearchPlanDecision}
            onAgiWorkPlanDecision={onAgiWorkPlanDecision}
            retryingResearchMessageId={retryingResearchMessageId}
            onEdit={onEdit}
            onDelete={onDelete}
            onDeleteVariant={onDeleteVariant}
            countVariantFollowers={countVariantFollowers}
            onReact={onReact}
            onPin={onPin}
            ratingUnavailable={ratingUnavailable}
            onFenceEdit={onFenceEdit}
            branchGroup={branchGroupsByMessageId?.[message.id]}
            isBranching={branchingMessageId === message.id}
            onBranch={onBranch}
            onSwitchBranch={onSwitchBranch}
            variantInfo={variantInfoByMessageId?.[message.id]}
            onSelectVariant={onSelectVariant}
            isConversationStreaming={isConversationStreaming}
            onPaywallUpgrade={onPaywallUpgrade}
            onPaywallDismiss={onPaywallDismiss}
            onRegenerateImage={onRegenerateImage}
            onResumeVideo={onResumeVideo}
            onRetryVideo={onRetryVideo}
            speakingMessageId={speakingMessageId}
            isReadAloudSupported={isReadAloudSupported}
            onReadAloud={onReadAloud}
            onRegenerateWithModel={onRegenerateWithModel}
            regenerateModelOptions={regenerateModelOptions}
            onSubmitPrompt={onSubmitPrompt}
          />
        ))}
      </div>
    );
  },
  (prev, next) => {
    return (
      groupContentEqual(prev.group, next.group) &&
      prev.isLastGroup === next.isLastGroup &&
      prev.currentTier === next.currentTier &&
      prev.onRegenerate === next.onRegenerate &&
      prev.onRetryResearch === next.onRetryResearch &&
      prev.onResearchPlanDecision === next.onResearchPlanDecision &&
      prev.onAgiWorkPlanDecision === next.onAgiWorkPlanDecision &&
      prev.retryingResearchMessageId === next.retryingResearchMessageId &&
      prev.onEdit === next.onEdit &&
      prev.onDelete === next.onDelete &&
      prev.onDeleteVariant === next.onDeleteVariant &&
      prev.countVariantFollowers === next.countVariantFollowers &&
      prev.onReact === next.onReact &&
      prev.onPin === next.onPin &&
      prev.ratingUnavailable === next.ratingUnavailable &&
      prev.onFenceEdit === next.onFenceEdit &&
      prev.branchGroupsByMessageId === next.branchGroupsByMessageId &&
      prev.branchingMessageId === next.branchingMessageId &&
      prev.onBranch === next.onBranch &&
      prev.onSwitchBranch === next.onSwitchBranch &&
      // An omitted prop is an update this comparator silently swallows. The
      // page holds the map's identity stable while only
      // its content is unchanged, so comparing by reference is enough here and
      // still catches the regenerate that turns 1/1 into 2/2.
      prev.variantInfoByMessageId === next.variantInfoByMessageId &&
      prev.onSelectVariant === next.onSelectVariant &&
      prev.isConversationStreaming === next.isConversationStreaming &&
      prev.onPaywallUpgrade === next.onPaywallUpgrade &&
      prev.onPaywallDismiss === next.onPaywallDismiss &&
      prev.onRegenerateImage === next.onRegenerateImage &&
      prev.onResumeVideo === next.onResumeVideo &&
      prev.onRetryVideo === next.onRetryVideo &&
      prev.speakingMessageId === next.speakingMessageId &&
      prev.isReadAloudSupported === next.isReadAloudSupported &&
      prev.onReadAloud === next.onReadAloud &&
      prev.onRegenerateWithModel === next.onRegenerateWithModel &&
      prev.regenerateModelOptions === next.regenerateModelOptions &&
      prev.onSubmitPrompt === next.onSubmitPrompt &&
      prev.resendBlockedMessageIds === next.resendBlockedMessageIds &&
      prev.contextFullRefusedMessageIds === next.contextFullRefusedMessageIds
    );
  },
);
MessageGroupRow.displayName = 'MessageGroupRow';

interface VirtualizedTranscriptRowData {
  groups: MessageGroup[];
  groupProps: Omit<MessageGroupRowProps, 'group' | 'isLastGroup'>;
  latestTurnMinHeight: number;
  footer: React.ReactNode;
  header: React.ReactNode;
}

type TranscriptRowComponent = (
  props: RowComponentProps<VirtualizedTranscriptRowData>,
) => React.ReactElement | null;

function shallowEqualRecord<T extends object>(prev: T | undefined, next: T | undefined): boolean {
  if (prev === next) return true;
  if (!prev || !next) return false;
  const keys = Object.keys(prev) as Array<keyof T>;
  if (keys.length !== Object.keys(next).length) return false;
  return keys.every((key) => Object.is(prev[key], next[key]));
}

function transcriptRowPropsEqual(
  prev: RowComponentProps<VirtualizedTranscriptRowData>,
  next: RowComponentProps<VirtualizedTranscriptRowData>,
): boolean {
  if (prev.index !== next.index) return false;
  if (!shallowEqualRecord(prev.style, next.style)) return false;
  if (!shallowEqualRecord(prev.ariaAttributes, next.ariaAttributes)) return false;
  const wasLastGroup = prev.index === prev.groups.length - 1;
  const isLastGroup = next.index === next.groups.length - 1;
  if (
    (wasLastGroup || isLastGroup) &&
    (wasLastGroup !== isLastGroup || prev.latestTurnMinHeight !== next.latestTurnMinHeight)
  ) {
    return false;
  }
  if (prev.footer !== next.footer) return false;
  if (next.index === 0 && prev.header !== next.header) return false;
  if (prev.groupProps !== next.groupProps) return false;

  return groupContentEqual(prev.groups[next.index], next.groups[next.index]);
}

const ROW_TRANSLATE_Y_PATTERN = /^translateY\((-?\d+(?:\.\d+)?)px\)$/;

function rowStyleWithoutTransform(style: React.CSSProperties): React.CSSProperties {
  const match =
    typeof style.transform === 'string' ? ROW_TRANSLATE_Y_PATTERN.exec(style.transform) : null;
  if (!match) return style;
  const { transform: _transform, ...rest } = style;
  return { ...rest, top: Number(match[1]) };
}

// react-window marks each row as a listitem with its position, for a List whose
// container is role=list. This one is role=log, where listitem has no list
// parent (axe aria-required-parent, critical), and the count would include the
// footer row, so the rows stay plain.
const VirtualizedTranscriptRow = memo(function VirtualizedTranscriptRow({
  index,
  style: positionedStyle,
  groups,
  groupProps,
  latestTurnMinHeight,
  footer,
  header,
}: RowComponentProps<VirtualizedTranscriptRowData>) {
  const style = rowStyleWithoutTransform(positionedStyle);
  const groupIndex = index;
  const group = groups[groupIndex];

  if (!group) {
    return (
      <div
        style={style}
        className="min-w-0 pb-24 [body:has([data-docked-approval])_&]:pb-6"
        data-testid="transcript-end"
      >
        {footer}
      </div>
    );
  }

  const isLastGroup = groupIndex === groups.length - 1;
  return (
    <div
      style={
        isLastGroup && latestTurnMinHeight > 0
          ? { ...style, minHeight: latestTurnMinHeight }
          : style
      }
      className="min-w-0"
    >
      {groupIndex === 0 ? header : null}
      <MessageGroupRow group={group} isLastGroup={isLastGroup} {...groupProps} />
    </div>
  );
}, transcriptRowPropsEqual);
VirtualizedTranscriptRow.displayName = 'VirtualizedTranscriptRow';

const MEDIA_GENERATION_TOOL_TYPES: ReadonlySet<unknown> = new Set([
  'image-generation',
  'video-generation',
]);
const RESEND_BLOCKED_ID_SEPARATOR = '\n';

function replyBlocksResend(reply: ChatMessage | undefined): boolean {
  if (reply?.role !== 'assistant') return false;
  const freeLimitReason = getMeta(reply)?.paywall?.freeLimit?.reason;
  return (
    MEDIA_GENERATION_TOOL_TYPES.has(reply.metadata?.['toolType']) ||
    reply.metadata?.['errorCode'] === FREE_QUOTA_EXHAUSTED_CODE ||
    isContextWindowFullTurn(reply) ||
    freeLimitReason === 'allowance_used' ||
    freeLimitReason === 'allowance_ended'
  );
}

const SCROLL_THRESHOLD_PX = 120;
const ANCHOR_SETTLE_TIMEOUT_MS = 1000;
const JUMP_TO_MESSAGE_MAX_FRAMES = 60;
const DEFAULT_TRANSCRIPT_ROW_HEIGHT = 160;
const DEFAULT_TRANSCRIPT_VIEWPORT_HEIGHT = 640;
const TRANSCRIPT_SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' ',
]);

function subscribeToPrintScope(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-print-scope'],
  });
  return () => observer.disconnect();
}

function readTranscriptPrintScope(): boolean {
  return document.documentElement.getAttribute('data-print-scope') === 'transcript';
}

function readServerPrintScope(): boolean {
  return false;
}

const ChatMessageListComponent = ({
  messages,
  transcriptPatch,
  currentTier = 'free',
  conversationId = null,
  isLoading,
  onRegenerate,
  onRetryResearch,
  onResearchPlanDecision,
  onAgiWorkPlanDecision,
  retryingResearchMessageId = null,
  onContinue,
  onEdit,
  onDelete,
  onDeleteVariant,
  countVariantFollowers,
  onReact,
  onPin,
  onFenceEdit,
  branchGroupsByMessageId,
  branchingMessageId = null,
  onBranch,
  onSwitchBranch,
  variantInfoByMessageId,
  onSelectVariant,
  activeLeafId = null,
  variantAnchorMessageId = null,
  jumpToMessageId = null,
  isConversationStreaming = false,
  onRegenerateImage,
  onResumeVideo,
  onRetryVideo,
  onSendMessage,
  onSubmitPrompt,
  isUserTyping = false,
  className,
  onPaywallUpgrade,
  onPaywallDismiss,
  temporaryChat = false,
  transcriptHeader,
  onScheduleTurn,
  onRegenerateWithModel,
  regenerateModelOptions,
  turnErrorActive = false,
}: ChatMessageListProps) => {
  const listApiRef = useRef<ListImperativeAPI | null>(null);
  const { isSpeaking, isSupported: isReadAloudSupported, speak, stop } = useTTS(conversationId);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const [userScrolledUp, setUserScrolledUp] = useState(false);
  const [pinnedQuestionId, setPinnedQuestionId] = useState<string | null>(null);
  const questionPinnedRef = useRef(false);
  const pinnedScrollTopRef = useRef(0);
  const pinConversationRef = useRef<string | null>(conversationId ?? null);
  const previousMessageCountRef = useRef(-1);

  const scrolledConversationRef = useRef<string | null>(conversationId);
  const scrolledLeafRef = useRef<string | null>(activeLeafId);
  const lastUserMessageIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (scrolledConversationRef.current === conversationId) return;
    scrolledConversationRef.current = conversationId;
    // Opening a chat lands at the bottom, so the leaf it arrives with is not a
    // switch. Adopting it here, before the scroll effect below runs, which
    // effect order guarantees, is what keeps the two apart.
    scrolledLeafRef.current = activeLeafId;
    setUserScrolledUp(false);
    stop();
    setSpeakingMessageId(null);
  }, [activeLeafId, conversationId, stop]);

  const prefersReducedMotion = useReducedMotion();

  const groups = useMemo(
    () => projectMessageGroups(messages, transcriptPatch),
    [messages, transcriptPatch],
  );

  // Only a different transcript invalidates every measurement. A re-order
  // inside one transcript invalidates the rows it rewrote, and those alone: see
  // firstChangedGroupIndex and the effect that seeds them below.
  const firstGroupId = groups[0]?.firstId;
  const transcriptIdentityRef = useRef({
    conversationId,
    firstGroupId,
    key: conversationId ?? firstGroupId ?? 'empty-transcript',
  });
  if (
    transcriptIdentityRef.current.conversationId !== conversationId ||
    transcriptIdentityRef.current.firstGroupId !== firstGroupId
  ) {
    const renamedTranscript =
      firstGroupId !== undefined && transcriptIdentityRef.current.firstGroupId === firstGroupId;
    transcriptIdentityRef.current = {
      conversationId,
      firstGroupId,
      key: renamedTranscript
        ? transcriptIdentityRef.current.key
        : (conversationId ?? firstGroupId ?? 'empty-transcript'),
    };
  }
  const virtualizationKey = transcriptIdentityRef.current.key;
  const dynamicRowHeight = useDynamicRowHeight({
    defaultRowHeight: DEFAULT_TRANSCRIPT_ROW_HEIGHT,
    key: virtualizationKey,
  });
  const virtualRowCount = groups.length + 1;
  const printingTranscript = useSyncExternalStore(
    subscribeToPrintScope,
    readTranscriptPrintScope,
    readServerPrintScope,
  );
  const virtualRowCountRef = useRef(virtualRowCount);
  virtualRowCountRef.current = virtualRowCount;

  const renderedGroupsRef = useRef<MessageGroup[]>(groups);
  const renderedRowCountRef = useRef(virtualRowCount);
  const pendingRowInvalidationRef = useRef<{ from: number; through: number } | null>(null);
  if (renderedGroupsRef.current !== groups) {
    const changedIndex = firstChangedGroupIndex(renderedGroupsRef.current, groups);
    const previousRowCount = renderedRowCountRef.current;
    renderedGroupsRef.current = groups;
    renderedRowCountRef.current = virtualRowCount;
    if (changedIndex >= 0) {
      const from = changedIndex;
      const through = Math.max(previousRowCount, virtualRowCount);
      const pending = pendingRowInvalidationRef.current;
      // Several renders can land between two effects, so the widest range wins.
      pendingRowInvalidationRef.current = pending
        ? { from: Math.min(pending.from, from), through: Math.max(pending.through, through) }
        : { from, through };
    }
  }
  useLayoutEffect(() => {
    const pending = pendingRowInvalidationRef.current;
    if (!pending) return;
    pendingRowInvalidationRef.current = null;
    for (let index = pending.from; index < pending.through; index += 1) {
      dynamicRowHeight.setRowHeight(index, DEFAULT_TRANSCRIPT_ROW_HEIGHT);
    }
  }, [dynamicRowHeight, groups, virtualRowCount]);
  const [viewportHeight, setViewportHeight] = useState(DEFAULT_TRANSCRIPT_VIEWPORT_HEIGHT);
  const softKeyboardInset = useSoftKeyboardInset();
  const estimatedContentHeight = useMemo(() => {
    let height = 0;
    for (let index = 0; index < virtualRowCount; index += 1) {
      height += dynamicRowHeight.getRowHeight(index) ?? DEFAULT_TRANSCRIPT_ROW_HEIGHT;
    }
    return height;
  }, [dynamicRowHeight, virtualRowCount]);

  const lastMessage = useMemo(() => messages[messages.length - 1], [messages]);
  const writingLineageRef = useRef<{
    turns: readonly WritingTurn[];
    lineage: ReturnType<typeof buildWritingLineageFromTurns>;
  } | null>(null);
  const writingLineage = (() => {
    const settled = isConversationStreaming ? messages.slice(0, -1) : messages;
    const turns: WritingTurn[] = settled
      .filter((message) => message.role === 'assistant' || message.role === 'user')
      .map((message) => ({ role: message.role, content: message.content }));
    const previous = writingLineageRef.current;
    if (
      previous &&
      previous.turns.length === turns.length &&
      previous.turns.every(
        (turn, index) => turn.role === turns[index]?.role && turn.content === turns[index]?.content,
      )
    ) {
      return previous.lineage;
    }
    const lineage = buildWritingLineageFromTurns(turns);
    writingLineageRef.current = { turns, lineage };
    return lineage;
  })();
  const lastUserMessage = useMemo(
    () => messages.findLast((message) => message.role === 'user'),
    [messages],
  );

  const lastUserMessageId = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const candidate = messages[index];
      if (candidate?.role === 'user') return candidate.id;
    }
    return null;
  }, [messages]);

  const pinnedQuestionRowIndex = useMemo(() => {
    if (!pinnedQuestionId || pinnedQuestionId !== lastUserMessageId) return -1;
    const groupIndex = groups.findIndex((group) =>
      group.messages.some((message) => message.id === pinnedQuestionId),
    );
    return groupIndex;
  }, [groups, lastUserMessageId, pinnedQuestionId]);
  const latestTurnReserve = useMemo(
    () =>
      pinnedQuestionRowIndex < 0
        ? 0
        : latestTurnMinHeight({
            viewportHeight,
            questionRowHeight:
              dynamicRowHeight.getRowHeight(pinnedQuestionRowIndex) ??
              DEFAULT_TRANSCRIPT_ROW_HEIGHT,
            footerRowHeight:
              dynamicRowHeight.getRowHeight(virtualRowCount - 1) ?? DEFAULT_TRANSCRIPT_ROW_HEIGHT,
            questionIsLastRow: pinnedQuestionRowIndex === virtualRowCount - 2,
          }),
    [dynamicRowHeight, pinnedQuestionRowIndex, viewportHeight, virtualRowCount],
  );

  const resendBlockedKey = useMemo(() => {
    const firstQuestionIndex = messages.findIndex((message) => message.role === 'user');
    return messages
      .filter((message, index) =>
        message.role === 'user'
          ? replyBlocksResend(messages[index + 1])
          : // An answer whose question was deleted has nothing to ask again.
            firstQuestionIndex < 0 || index < firstQuestionIndex,
      )
      .map((message) => message.id)
      .join(RESEND_BLOCKED_ID_SEPARATOR);
  }, [messages]);
  const resendBlockedMessageIds = useMemo<ReadonlySet<string>>(
    () => new Set(resendBlockedKey ? resendBlockedKey.split(RESEND_BLOCKED_ID_SEPARATOR) : []),
    [resendBlockedKey],
  );
  const contextFullRefusedKey = useMemo(
    () =>
      messages
        .filter(
          (message, index) =>
            message.role === 'user' && isContextWindowFullTurn(messages[index + 1]),
        )
        .map((message) => message.id)
        .join(RESEND_BLOCKED_ID_SEPARATOR),
    [messages],
  );
  const contextFullRefusedMessageIds = useMemo<ReadonlySet<string>>(
    () =>
      new Set(
        contextFullRefusedKey ? contextFullRefusedKey.split(RESEND_BLOCKED_ID_SEPARATOR) : [],
      ),
    [contextFullRefusedKey],
  );

  const lastMessageFingerprint = useMemo(
    () => (lastMessage ? `${lastMessage.id}-${lastMessage.content.length}` : ''),
    [lastMessage],
  );

  const showTypingIndicator = isLoading && messages.length > 0 && !lastMessage?.isStreaming;
  const isGenerating = Boolean(isLoading || isConversationStreaming || lastMessage?.isStreaming);

  // A user Stop is not a truncation to keep appending to (Continue) -- it
  // routes to its own notice below instead, offering Try again.
  const showContinue = Boolean(
    onContinue && !isGenerating && !isStoppedTurn(lastMessage) && isMessageContinuable(lastMessage),
  );
  const showLengthNotice = showContinue && isLengthLimitedMessage(lastMessage);

  /**
   * User-initiated Stop (see isStoppedTurn): a distinct terminal state from a
   * model or transport failure, so it never reuses their wording or danger
   * styling. Takes priority over the other notices for the same message --
   * an aborted stream leaves no stream-error, refusal or truncation marker of
   * its own, but checks explicitly rather than relying on that.
   */
  const councilStarting = useCouncilStartStore(({ starts }) =>
    Boolean(lastMessage && starts[lastMessage.id]),
  );
  const showStoppedNotice = Boolean(
    onRegenerate && !isGenerating && !councilStarting && isStoppedTurn(lastMessage),
  );
  const voiceModeActive = useVoiceModeActive();
  // A stop before the first word leaves nothing to keep, so the notice is the only way back.
  const stoppedNoticeOffersRetry = Boolean(
    lastMessage &&
    (voiceModeActive ||
      isMediaGenerationTurn(lastMessage) ||
      !hasVisibleContent(lastMessage.content)),
  );

  /**
   * Mid-stream provider failure (additive `x_stream_error`, see
   * hasStreamError's doc comment): the turn otherwise looks like a clean
   * completion, so this is the ONLY signal that tells the user their answer
   * may be cut off for a reason other than the model finishing normally.
   * Offered only on the last message, only once streaming has actually
   * stopped (unlike isMessageContinuable, hasStreamError does not check
   * isStreaming itself, it stays a pure metadata read, so this checks it
   * explicitly, same safety bar), and mutually exclusive with Continue (a
   * turn that failed mid-stream never lands on a continuable finish_reason
   * in practice, but guard explicitly rather than relying on that).
   */
  const showStreamErrorNotice = Boolean(
    onRegenerate &&
    !isGenerating &&
    !showContinue &&
    !showStoppedNotice &&
    hasStreamError(lastMessage),
  );

  /**
   * Safety stop notice (see isRefusalFinish): the provider's safety layer
   * stopped an answer part way. The part shown stays and one short line says it
   * stopped; mutually exclusive with Continue and the stream-error notice. It
   * offers no Retry, because a resend is stopped the same way; the appeal stays.
   */
  const showRefusalNotice = Boolean(
    !isGenerating &&
    lastMessage?.role === 'assistant' &&
    !showContinue &&
    !showStoppedNotice &&
    !showStreamErrorNotice &&
    isRefusalFinish(lastMessage),
  );

  // A turn that failed on a thrown error gets the same one row as a mid-stream
  // failure: its reason beside Retry, and nothing above the composer.
  const showTurnFailureRow = Boolean(
    onRegenerate &&
    !isGenerating &&
    !showStreamErrorNotice &&
    !isContextWindowFullTurn(lastMessage) &&
    turnRowOwnsFailure(lastMessage),
  );

  // A turn that failed, was refused, stopped short, or is offering Continue
  // already has its specific next action on screen. Offering "Can you go deeper
  // on one of these points?" underneath "Video generation service is
  // temporarily unavailable" competes with that action and answers a question
  // nobody asked - the suggestions are picked by matching words in the message,
  // so an error message reads to them as an ordinary topic.
  const lastTurnFailed = Boolean(
    lastMessage?.error ||
    showStreamErrorNotice ||
    showRefusalNotice ||
    turnErrorActive ||
    showStoppedNotice ||
    showContinue ||
    readAgentActivityStatus(lastMessage) === 'failed',
  );

  const lastUserContent = useMemo(() => {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index]?.role === 'user') return messages[index]?.content;
    }
    return undefined;
  }, [messages]);

  // A searched turn earns follow-ups whether or not the keyword matcher is on:
  // the questions come from the answer and its sources, which is the case
  // ChatGPT and Perplexity show related questions for.
  const lastTurnSearched = useMemo(() => {
    if (lastMessage?.role !== 'assistant') return false;
    if (lastMessage.metadata?.['research']) return true;
    return collectMessageResearchSources(lastMessage.metadata).searchSources.length > 0;
  }, [lastMessage]);

  // Any finished answer can become a skill, as Claude offers: the menu item asks
  // for the draft, whose Save creates it. Only where the account may author
  // skills, and never in a temporary chat, which keeps nothing.
  const skillAuthoring = useSkillAuthoringCapability(Boolean(onSubmitPrompt) && !temporaryChat);
  const saveAsSkill = useMemo<SaveAsSkill | null>(
    () =>
      skillAuthoring && onSubmitPrompt && !isLoading
        ? { save: () => onSubmitPrompt(SAVE_AS_SKILL_PROMPT) }
        : null,
    [skillAuthoring, onSubmitPrompt, isLoading],
  );

  const subscriptionTier = useBillingStore((state) => state.subscription?.tier ?? 'free');
  const canSchedule =
    Boolean(onScheduleTurn) && !temporaryChat && getPlanMaxScheduledTasks(subscriptionTier) !== 0;
  const scheduleFromTurn = useMemo<ScheduleFromTurn | null>(
    () =>
      canSchedule && onScheduleTurn
        ? {
            schedule: (assistantMessageId) => {
              const prompt = promptBeforeReply(messages, assistantMessageId);
              if (prompt) onScheduleTurn(prompt);
            },
          }
        : null,
    [canSchedule, messages, onScheduleTurn],
  );

  const followUpSuggestionsEnabled = useSettingsStore((state) => state.followUpSuggestionsEnabled);
  const showFollowUps = Boolean(
    followUpSuggestionsEnabled &&
    onSendMessage &&
    !isGenerating &&
    lastMessage?.role === 'assistant' &&
    lastMessage.content.length > 20 &&
    !lastTurnFailed &&
    !turnWaitsToGoOn(lastMessage),
  );

  const cachedFollowUps = useMemo(() => {
    const stored = lastMessage?.metadata?.['followUpSuggestions'];
    return Array.isArray(stored)
      ? stored.filter((entry): entry is string => typeof entry === 'string')
      : undefined;
  }, [lastMessage]);

  const {
    suggestions: generatedFollowUps,
    pending: followUpsPending,
    revealed: followUpsRevealed,
    declined: followUpsDeclined,
  } = useGeneratedFollowUps({
    conversationId,
    messageId: lastMessage?.id,
    enabled: showFollowUps,
    generate: !temporaryChat,
    typing: isUserTyping,
    cached: cachedFollowUps,
  });
  const searchUnavailable = useMemo(() => {
    return hasUnavailableWebSearch(lastMessage?.metadata?.['agentActivity']);
  }, [lastMessage]);

  // `MessageSearch` was complete but never exported or mounted, and nothing
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentMatchIndex, setCurrentMatchIndex] = useState(0);

  const renderedTextCache = useRef<RenderedTextCache>(new Map());
  const searchMatches = useMemo(
    () => matchingGroupIndexes(groups, searchQuery, renderedTextCache.current),
    [groups, searchQuery],
  );

  const closeSearch = useCallback(() => {
    setSearchOpen(false);
    setSearchQuery('');
    setCurrentMatchIndex(0);
  }, []);

  useEffect(() => {
    setCurrentMatchIndex(0);
  }, [searchQuery]);

  const goToMatch = useCallback(
    (matchIndex: number) => {
      const rowIndex = searchMatches[matchIndex];
      if (rowIndex === undefined) return;
      listApiRef.current?.scrollToRow({ align: 'center', behavior: 'smooth', index: rowIndex });
    },
    [searchMatches],
  );

  const handleSearchNext = useCallback(() => {
    if (searchMatches.length === 0) return;
    const next = (currentMatchIndex + 1) % searchMatches.length;
    setCurrentMatchIndex(next);
    goToMatch(next);
  }, [currentMatchIndex, goToMatch, searchMatches.length]);

  const handleSearchPrev = useCallback(() => {
    if (searchMatches.length === 0) return;
    const prev = (currentMatchIndex - 1 + searchMatches.length) % searchMatches.length;
    setCurrentMatchIndex(prev);
    goToMatch(prev);
  }, [currentMatchIndex, goToMatch, searchMatches.length]);

  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === 'f'
      ) {
        if (isBehindModalLayer(rootRef.current)) return;
        event.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (event.key === 'Escape' && searchOpen) {
        closeSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [closeSearch, searchOpen]);

  const scrollFrameRef = useRef<number | null>(null);
  const pendingScrollBehaviorRef = useRef<ScrollBehavior>('smooth');
  const anchoringRef = useRef(false);
  const anchorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userScrollIntentRef = useRef(false);

  const stopAnchoring = useCallback(() => {
    anchoringRef.current = false;
    if (anchorTimerRef.current === null) return;
    clearTimeout(anchorTimerRef.current);
    anchorTimerRef.current = null;
  }, []);

  /**
   * Returning to the live answer is an intent, not a single jump. The rows the
   * reader scrolled past are unmounted, so the list scrolls to where it
   * *estimates* the bottom is; they then mount, measure taller, and the bottom
   * moves further down. Every programmatic scroll-to-bottom arms the same
   * anchor here, so `handleScroll`'s own `scroll` events, native smooth-scroll
   * fires one per animation frame short of the target, never read as the user
   * scrolling away before the target is actually reached.
   */
  const scrollToBottom = useCallback(
    (behavior: ScrollBehavior = 'smooth') => {
      const listApi = listApiRef.current;
      const rowCount = virtualRowCountRef.current;
      if (!listApi?.element || rowCount === 0) return;
      anchoringRef.current = true;
      if (anchorTimerRef.current !== null) clearTimeout(anchorTimerRef.current);
      anchorTimerRef.current = setTimeout(stopAnchoring, ANCHOR_SETTLE_TIMEOUT_MS);
      listApi.scrollToRow({
        align: 'end',
        behavior,
        index: rowCount - 1,
      });
    },
    [stopAnchoring],
  );

  const requestScrollToBottom = useCallback(
    (behavior: ScrollBehavior) => {
      pendingScrollBehaviorRef.current = behavior;
      if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') {
        scrollToBottom(behavior);
        return;
      }
      if (scrollFrameRef.current !== null) return;
      scrollFrameRef.current = window.requestAnimationFrame(() => {
        scrollFrameRef.current = null;
        scrollToBottom(pendingScrollBehaviorRef.current);
      });
    },
    [scrollToBottom],
  );

  /**
   * The list's imperative handle exists a render before its underlying
   * element is mounted (react-window populates the ref via a callback-ref
   * state update, one commit behind). A layout effect can land in that gap,
   * so this tries the synchronous path first and only defers through the
   * rAF-coalesced one when the element isn't attached yet.
   */
  const scrollToBottomFast = useCallback(
    (behavior: ScrollBehavior) => {
      if (listApiRef.current?.element) {
        scrollToBottom(behavior);
        return;
      }
      requestScrollToBottom(behavior);
    },
    [scrollToBottom, requestScrollToBottom],
  );

  const pinQuestionToTop = useCallback((rowIndex: number): boolean => {
    const listApi = listApiRef.current;
    const element = listApi?.element;
    if (!listApi || !element || rowIndex < 0) return false;
    listApi.scrollToRow({ align: 'start', behavior: 'auto', index: rowIndex });
    pinnedScrollTopRef.current = element.scrollTop;
    if (element.scrollHeight - element.scrollTop - element.clientHeight > SCROLL_THRESHOLD_PX) {
      setUserScrolledUp(true);
    }
    return true;
  }, []);

  const previousSoftKeyboardInsetRef = useRef(softKeyboardInset);
  useLayoutEffect(() => {
    if (previousSoftKeyboardInsetRef.current === softKeyboardInset) return;
    previousSoftKeyboardInsetRef.current = softKeyboardInset;
    if (userScrolledUp) return;
    if (questionPinnedRef.current && pinQuestionToTop(pinnedQuestionRowIndex)) return;
    scrollToBottomFast('auto');
  }, [
    pinQuestionToTop,
    pinnedQuestionRowIndex,
    scrollToBottomFast,
    softKeyboardInset,
    userScrolledUp,
  ]);

  const followBottom = useCallback(
    (behavior: ScrollBehavior) => {
      questionPinnedRef.current = false;
      setUserScrolledUp(false);
      requestScrollToBottom(behavior);
    },
    [requestScrollToBottom],
  );

  const askedQuestionKey = useApprovalDock()?.shownKey ?? null;
  const shownQuestionKeyRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (shownQuestionKeyRef.current === askedQuestionKey) return;
    shownQuestionKeyRef.current = askedQuestionKey;
    if (askedQuestionKey === null) return;
    if (userScrolledUp && !questionPinnedRef.current) return;
    followBottom('auto');
  }, [askedQuestionKey, followBottom, userScrolledUp]);

  useEffect(
    () => () => {
      if (scrollFrameRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
      stopAnchoring();
    },
    [stopAnchoring],
  );

  const markUserScrollIntent = useCallback(() => {
    userScrollIntentRef.current = true;
  }, []);

  const handleTranscriptKeyDown = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (TRANSCRIPT_SCROLL_KEYS.has(event.key)) userScrollIntentRef.current = true;
  }, []);

  const handleScroll = useCallback(() => {
    const el = listApiRef.current?.element;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= SCROLL_THRESHOLD_PX;
    const userInitiated = userScrollIntentRef.current;
    userScrollIntentRef.current = false;
    if (anchoringRef.current && !userInitiated && !atBottom) return;
    if (anchoringRef.current) stopAnchoring();
    if (
      userInitiated &&
      !userScrollKeepsPin({
        scrollTop: el.scrollTop,
        pinnedScrollTop: pinnedScrollTopRef.current,
        atBottom,
        thresholdPx: SCROLL_THRESHOLD_PX,
      })
    ) {
      questionPinnedRef.current = false;
    }
    setUserScrolledUp(!atBottom);
  }, [stopAnchoring]);

  const isStreamingNow = Boolean(lastMessage?.isStreaming);
  useLayoutEffect(() => {
    // Paging to another variant is not a new turn arriving, so it must not send
    // the reader to the bottom: they are comparing two answers to the same
    // question, and the place to be is the point where the two differ. A leaf
    // moved by the turn that is streaming stays on the normal path below.
    const leafChanged = scrolledLeafRef.current !== activeLeafId;
    scrolledLeafRef.current = activeLeafId;
    const previousLastUserMessageId = lastUserMessageIdRef.current;
    lastUserMessageIdRef.current = lastUserMessageId;
    const previousConversationId = pinConversationRef.current;
    pinConversationRef.current = conversationId ?? null;
    const previousMessageCount = previousMessageCountRef.current;
    previousMessageCountRef.current = messages.length;
    if (
      conversationSwitched({
        previousConversationId,
        conversationId: pinConversationRef.current,
        previousQuestionId: previousLastUserMessageId,
        questionId: lastUserMessageId,
      })
    ) {
      questionPinnedRef.current = false;
    }
    const isFreshUserTurn = questionJustAsked({
      previousConversationId,
      conversationId: pinConversationRef.current,
      previousQuestionId: previousLastUserMessageId,
      questionId: lastUserMessageId,
      previousMessageCount,
      messageCount: messages.length,
      answerInFlight: isGenerating,
      awaitingAnswer: lastMessage?.role === 'user' || isStreamingNow,
    });
    if (leafChanged && !isStreamingNow && variantAnchorMessageId) {
      const anchorGroupIndex = groups.findIndex((group) =>
        group.messages.some((message) => message.id === variantAnchorMessageId),
      );
      if (anchorGroupIndex >= 0) {
        listApiRef.current?.scrollToRow({
          align: 'start',
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
          index: anchorGroupIndex,
        });
        return;
      }
    }
    if (isFreshUserTurn && lastUserMessageId) {
      questionPinnedRef.current = true;
      if (pinnedQuestionId !== lastUserMessageId) setPinnedQuestionId(lastUserMessageId);
    }
    const scroll = nextTranscriptScroll({
      freshUserTurn: isFreshUserTurn,
      questionPinned: questionPinnedRef.current,
      userScrolledUp,
    });
    if (scroll === 'stay') return;
    if (userScrolledUp) setUserScrolledUp(false);
    if (scroll === 'pin-question' && pinQuestionToTop(pinnedQuestionRowIndex)) return;
    const behavior: ScrollBehavior =
      messages.length === 1 || isStreamingNow || prefersReducedMotion ? 'auto' : 'smooth';
    if (behavior === 'auto') {
      scrollToBottomFast('auto');
      return;
    }
    requestScrollToBottom(behavior);
  }, [
    activeLeafId,
    groups,
    variantAnchorMessageId,
    messages.length,
    lastMessage,
    lastUserMessageId,
    lastMessageFingerprint,
    isLoading,
    isStreamingNow,
    isGenerating,
    prefersReducedMotion,
    userScrolledUp,
    scrollToBottomFast,
    requestScrollToBottom,
    conversationId,
    pinnedQuestionId,
    pinnedQuestionRowIndex,
    pinQuestionToTop,
  ]);

  const measuredLayoutRef = useRef({
    contentHeight: estimatedContentHeight,
    messageCount: messages.length,
    viewportHeight,
  });
  useLayoutEffect(() => {
    const previous = measuredLayoutRef.current;
    measuredLayoutRef.current = {
      contentHeight: estimatedContentHeight,
      messageCount: messages.length,
      viewportHeight,
    };

    const layoutChanged =
      previous.contentHeight !== estimatedContentHeight ||
      previous.viewportHeight !== viewportHeight;
    if (!layoutChanged || previous.messageCount !== messages.length || userScrolledUp) return;
    if (questionPinnedRef.current && pinQuestionToTop(pinnedQuestionRowIndex)) return;
    scrollToBottomFast('auto');
  }, [
    estimatedContentHeight,
    messages.length,
    pinQuestionToTop,
    pinnedQuestionRowIndex,
    scrollToBottomFast,
    userScrolledUp,
    viewportHeight,
  ]);

  const jumpedToRef = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!jumpToMessageId) {
      jumpedToRef.current = null;
      return;
    }
    const jumpKey = `${conversationId ?? ''}:${jumpToMessageId}`;
    if (jumpedToRef.current === jumpKey) return;
    const rowIndex = groups.findIndex((group) =>
      group.messages.some((message) => message.id === jumpToMessageId),
    );
    if (rowIndex < 0) return;
    let frame: number | null = null;
    let attempts = 0;
    const settle = () => {
      frame = null;
      listApiRef.current?.scrollToRow({ align: 'center', behavior: 'auto', index: rowIndex });
    };
    const jump = () => {
      frame = null;
      const listApi = listApiRef.current;
      if (!listApi?.element) {
        attempts += 1;
        if (attempts < JUMP_TO_MESSAGE_MAX_FRAMES) frame = window.requestAnimationFrame(jump);
        return;
      }
      jumpedToRef.current = jumpKey;
      if (scrollFrameRef.current !== null) {
        window.cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
      stopAnchoring();
      questionPinnedRef.current = false;
      setUserScrolledUp(true);
      listApi.scrollToRow({ align: 'center', behavior: 'auto', index: rowIndex });
      frame = window.requestAnimationFrame(settle);
    };
    jump();
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [conversationId, groups, jumpToMessageId, stopAnchoring]);

  const awaitingApproval =
    isGenerating && readAgentActivityStatus(lastMessage) === 'awaiting-approval';
  const [streamAnnouncement, setStreamAnnouncement] = useState('');
  const announcedPhaseRef = useRef<string | null>(null);
  const settledOutcomePendingRef = useRef(false);

  useEffect(() => {
    const phase = !isGenerating ? 'settled' : awaitingApproval ? 'awaiting' : 'generating';
    if (announcedPhaseRef.current === phase) return;
    const opening = announcedPhaseRef.current === null;
    announcedPhaseRef.current = phase;
    settledOutcomePendingRef.current = phase === 'settled' && awaitsTurnOutcome(lastMessage);
    if (opening && phase === 'settled' && lastMessage?.role !== 'assistant') return;
    setStreamAnnouncement(
      phase === 'settled'
        ? useChatStore.getState().accountUsageBlock ||
          isContextWindowFullTurn(lastMessage) ||
          settledOutcomePendingRef.current
          ? ''
          : buildStreamAnnouncement(lastMessage)
        : phase === 'awaiting'
          ? 'Response paused, waiting for your approval'
          : 'Generating response',
    );
  }, [isGenerating, awaitingApproval, lastMessage]);

  useEffect(() => {
    if (isGenerating || lastMessage?.role !== 'assistant') return;
    if (settledOutcomePendingRef.current) {
      if (awaitsTurnOutcome(lastMessage)) return;
      settledOutcomePendingRef.current = false;
      setStreamAnnouncement(
        useChatStore.getState().accountUsageBlock || isContextWindowFullTurn(lastMessage)
          ? ''
          : buildStreamAnnouncement(lastMessage),
      );
      return;
    }
    if (isContextWindowFullTurn(lastMessage)) {
      setStreamAnnouncement((current) => (current === NO_RESPONSE_MESSAGE ? '' : current));
      return;
    }
    setStreamAnnouncement((current) =>
      current === NO_RESPONSE_MESSAGE ? buildStreamAnnouncement(lastMessage) : current,
    );
  }, [isGenerating, lastMessage]);

  const handleRegenerate = useCallback((id: string) => onRegenerate?.(id), [onRegenerate]);

  const handleEdit = useCallback((id: string) => onEdit?.(id, ''), [onEdit]);

  const handleDelete = useCallback((id: string) => onDelete?.(id), [onDelete]);

  const handleReact = useCallback(
    (id: string, reactionType: 'up' | 'down' | null) => onReact?.(id, reactionType),
    [onReact],
  );

  const handleReadAloud = useCallback(
    (messageId: string, _content: string) => {
      const currentMessage = () =>
        currentReadAloudMessage(
          renderedGroupsRef.current.flatMap((group) => group.messages),
          messageId,
        );
      const message = currentMessage();
      if (!message) {
        stop();
        return;
      }
      if (isSpeaking && speakingMessageId === messageId) {
        stop();
        return;
      }

      setSpeakingMessageId(messageId);
      speak(message.content, { canSpeak: () => currentMessage() !== null });
    },
    [isSpeaking, speak, speakingMessageId, stop],
  );

  const handlePaywallUpgrade = useCallback(
    (id: string, requiredTier: RequiredTier, recoveryAction: PaywallRecoveryAction) =>
      onPaywallUpgrade?.(id, requiredTier, recoveryAction),
    [onPaywallUpgrade],
  );

  const handlePaywallDismiss = useCallback(
    (id: string) => onPaywallDismiss?.(id),
    [onPaywallDismiss],
  );

  const handleRegenerateImage = useCallback(
    (messageId: string, opts: ImageRevisionRequest) => onRegenerateImage!(messageId, opts),
    [onRegenerateImage],
  );

  // One failure, one row. The reason rides on the run's own summary line inside
  // the turn and these two links sit beside it, so the transcript never shows a
  // status row and a reason line saying the same thing.
  const lastTurnFailureReason = useMemo<string | undefined>(() => {
    if (!lastMessage) return undefined;
    if (showStreamErrorNotice) return streamErrorReason(lastMessage);
    return showTurnFailureRow ? turnFailureRowReason(lastMessage) : undefined;
  }, [showStreamErrorNotice, showTurnFailureRow, lastMessage]);

  const lastTurnFailureActions = useMemo<React.ReactNode>(() => {
    if ((!showStreamErrorNotice && !showTurnFailureRow) || !lastMessage) return null;
    const { runningChat } = (lastMessage.metadata ?? {}) as Pick<MessageMetadata, 'runningChat'>;
    const runningChatId = runningChat?.conversationId;
    return (
      <>
        {streamErrorNeedsModelSwitch(lastMessage) &&
          (!isFreeBillingPlanTier(currentTier) ||
            hasCompatibleFreeErrorRecoveryModel(
              lastUserMessage,
              lastMessage.model,
              regenerateModelOptions,
            )) && (
            <button
              type="button"
              onClick={() => openModelPicker()}
              className={TURN_NOTICE_LINK_CLASS}
            >
              {SWITCH_MODEL_ACTION_LABEL}
            </button>
          )}
        {runningChatId && (
          <Link href={conversationHref(runningChatId)} className={TURN_NOTICE_LINK_CLASS}>
            {translateUi('errors', 'turn.openRunningChat', 'Open that chat')}
          </Link>
        )}
        {!streamErrorRetriesTheSameWay(lastMessage) && (
          <button
            type="button"
            onClick={() => onRegenerate?.(lastMessage.id)}
            className={TURN_NOTICE_LINK_CLASS}
            aria-label={RETRY_ACTION_ARIA}
          >
            {RETRY_ACTION_LABEL}
          </button>
        )}
      </>
    );
  }, [
    showStreamErrorNotice,
    showTurnFailureRow,
    lastMessage,
    lastUserMessage,
    currentTier,
    regenerateModelOptions,
    onRegenerate,
  ]);

  const groupProps = useMemo<Omit<MessageGroupRowProps, 'group' | 'isLastGroup'>>(
    () => ({
      currentTier,
      onRegenerate: handleRegenerate,
      onRetryResearch,
      onResearchPlanDecision,
      onAgiWorkPlanDecision,
      retryingResearchMessageId,
      onEdit: handleEdit,
      onDelete: handleDelete,
      onDeleteVariant,
      countVariantFollowers,
      // A temporary chat keeps no server rows, so rating, pinning and branching
      // a turn have nothing to act on there.
      onReact: handleReact,
      onPin: temporaryChat ? undefined : onPin,
      ratingUnavailable: temporaryChat,
      onFenceEdit,
      branchGroupsByMessageId,
      branchingMessageId,
      onBranch: temporaryChat ? undefined : onBranch,
      onSwitchBranch,
      variantInfoByMessageId,
      onSelectVariant,
      isConversationStreaming,
      onPaywallUpgrade: handlePaywallUpgrade,
      onPaywallDismiss: handlePaywallDismiss,
      onRegenerateImage: onRegenerateImage ? handleRegenerateImage : undefined,
      onResumeVideo,
      onRetryVideo,
      speakingMessageId: isSpeaking ? speakingMessageId : null,
      isReadAloudSupported,
      onReadAloud: handleReadAloud,
      onRegenerateWithModel,
      regenerateModelOptions,
      onSubmitPrompt,
      lastTurnFailureReason,
      lastTurnFailureActions,
      resendBlockedMessageIds,
      contextFullRefusedMessageIds,
    }),
    [
      temporaryChat,
      branchGroupsByMessageId,
      branchingMessageId,
      countVariantFollowers,
      handleDelete,
      handleEdit,
      handlePaywallDismiss,
      handlePaywallUpgrade,
      handleReact,
      handleReadAloud,
      handleRegenerate,
      handleRegenerateImage,
      onRetryResearch,
      onResearchPlanDecision,
      onAgiWorkPlanDecision,
      retryingResearchMessageId,
      isReadAloudSupported,
      isSpeaking,
      onBranch,
      onDeleteVariant,
      onPin,
      onFenceEdit,
      onRegenerateImage,
      onResumeVideo,
      onRetryVideo,
      onSwitchBranch,
      variantInfoByMessageId,
      onSelectVariant,
      isConversationStreaming,
      speakingMessageId,
      currentTier,
      onRegenerateWithModel,
      regenerateModelOptions,
      onSubmitPrompt,
      lastTurnFailureReason,
      lastTurnFailureActions,
      resendBlockedMessageIds,
      contextFullRefusedMessageIds,
    ],
  );

  const transcriptFooter = useMemo(
    () => (
      <>
        {showLengthNotice && lastMessage && (
          <div className="chat-column pt-1">
            <TranscriptNotice
              tone="neutral"
              icon={CircleAlert}
              message={LENGTH_LIMIT_NOTICE}
              action={{
                label: 'Continue',
                ariaLabel: CONTINUE_ACTION_ARIA,
                onClick: () => onContinue?.(lastMessage.id),
              }}
            />
          </div>
        )}

        {showContinue && !showLengthNotice && lastMessage && (
          <div className="chat-column pt-1">
            <button
              type="button"
              onClick={() => onContinue?.(lastMessage.id)}
              className="flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              aria-label={CONTINUE_ACTION_ARIA}
            >
              Continue generating
            </button>
          </div>
        )}

        {showStoppedNotice && lastMessage && (
          <div className="chat-column pt-1">
            <TranscriptNotice
              tone="neutral"
              icon={Square}
              message={RESPONSE_STOPPED_MESSAGE}
              {...(stoppedNoticeOffersRetry
                ? {
                    action: {
                      label: 'Try again',
                      icon: RefreshCw,
                      onClick: () => onRegenerate?.(lastMessage.id),
                    },
                  }
                : {})}
            />
          </div>
        )}

        {showRefusalNotice && lastMessage && (
          <div className="chat-column pt-1">
            <TranscriptNotice
              icon={ShieldAlert}
              message={translateUi('errors', 'turn.safetyStopped', SAFETY_STOPPED_NOTE)}
              actionSlot={
                <ComposerFeedbackDialog
                  variant="safety-appeal"
                  conversationId={conversationId}
                  messageId={lastMessage.id}
                  finishReason={
                    (
                      lastMessage.metadata as
                        { finishReason?: 'refusal' | 'content_filter' } | undefined
                    )?.finishReason
                  }
                />
              }
            />
          </div>
        )}

        <AnimatePresence>
          {showTypingIndicator && (
            <motion.div
              key="typing-indicator"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 4 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.15 }}
            >
              <TypingIndicator />
            </motion.div>
          )}
        </AnimatePresence>

        {showFollowUps && followUpsRevealed && lastMessage && !followUpsPending && (
          <div className="chat-column" data-testid="follow-up-suggestions-shell">
            <FollowUpSuggestions
              lastAssistantContent={lastMessage.content}
              lastUserContent={lastUserContent}
              onSelect={onSendMessage!}
              isGenerating={isLoading}
              isUserTyping={isUserTyping}
              messageCount={messages.length}
              suggestions={generatedFollowUps}
              keywordFallback={!followUpsDeclined}
              searched={lastTurnSearched}
              searchUnavailable={searchUnavailable}
            />
          </div>
        )}
      </>
    ),
    [
      showContinue,
      showLengthNotice,
      lastMessage,
      onContinue,
      showStoppedNotice,
      stoppedNoticeOffersRetry,
      onRegenerate,
      showRefusalNotice,
      conversationId,
      prefersReducedMotion,
      showTypingIndicator,
      showFollowUps,
      lastUserContent,
      onSendMessage,
      isLoading,
      isUserTyping,
      messages.length,
      generatedFollowUps,
      followUpsPending,
      followUpsRevealed,
      followUpsDeclined,
      searchUnavailable,
      lastTurnSearched,
    ],
  );

  const rowProps = useMemo<VirtualizedTranscriptRowData>(
    () => ({
      groups,
      groupProps,
      latestTurnMinHeight: latestTurnReserve,
      footer: transcriptFooter,
      header: transcriptHeader,
    }),
    [groups, groupProps, latestTurnReserve, transcriptFooter, transcriptHeader],
  );

  if (messages.length === 0 && !isLoading) {
    return (
      <div
        className={cn('relative flex h-full flex-col items-center justify-center', className)}
        data-testid="chat-message-list"
      >
        <GreetingBanner />
      </div>
    );
  }

  return (
    <WritingLineageContext.Provider value={writingLineage}>
      <SaveAsSkillProvider value={saveAsSkill}>
        <ScheduleFromTurnProvider value={scheduleFromTurn}>
          <div
            ref={rootRef}
            className={cn('relative flex h-full flex-col', className)}
            data-testid="chat-message-list"
            data-soft-keyboard-inset={softKeyboardInset > 0 ? softKeyboardInset : undefined}
            style={{
              height: softKeyboardInset > 0 ? `calc(100% - ${softKeyboardInset}px)` : '100%',
            }}
          >
            {/* The only live region on this surface: one short phrase per
          generation state change. The answer itself is read once, by the
          streaming announcer in the bubble. */}
            <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
              {streamAnnouncement}
            </p>
            {searchOpen && (
              <MessageSearch
                query={searchQuery}
                onQueryChange={setSearchQuery}
                totalMatches={searchMatches.length}
                currentMatchIndex={currentMatchIndex}
                onNext={handleSearchNext}
                onPrev={handleSearchPrev}
                onClose={closeSearch}
              />
            )}
            <List
              listRef={listApiRef}
              rowComponent={VirtualizedTranscriptRow as unknown as TranscriptRowComponent}
              rowCount={virtualRowCount}
              rowHeight={dynamicRowHeight}
              rowProps={rowProps}
              defaultHeight={DEFAULT_TRANSCRIPT_VIEWPORT_HEIGHT}
              overscanCount={printingTranscript ? virtualRowCount : 6}
              onResize={({ height }) => setViewportHeight(height)}
              role="log"
              aria-live="off"
              aria-busy={isGenerating}
              aria-label="Chat messages"
              onScroll={handleScroll}
              onWheel={markUserScrollIntent}
              onTouchMove={markUserScrollIntent}
              onKeyDown={handleTranscriptKeyDown}
              className="h-full [scrollbar-width:thin]"
              // react-window's List bounds only the y axis, unlike its Grid sibling.
              // Horizontal scroll belongs to the code block or table that needs it.
              // `contain` keeps a transcript fling from chaining into the shell scroll
              // container behind it, and kills the rubber band that showed the page
              // background under the transcript on touch.
              style={{
                height: '100%',
                overflowX: 'hidden',
                overscrollBehaviorY: 'contain',
              }}
            />

            {/* Scroll-to-bottom FAB · shown when user has scrolled up. Its screen
          position is fixed regardless of scroll offset, so the fade behind it
          is load-bearing: without it the circle sits directly on top of
          whatever transcript line happens to be there. */}
            <AnimatePresence>
              {userScrolledUp && (
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-24 items-end justify-center">
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-[var(--chat-bg)] via-[var(--chat-bg)]/85 to-transparent"
                    aria-hidden="true"
                  />
                  <div className="pointer-events-auto relative mb-3">
                    <ScrollToBottomButton
                      onClick={() => followBottom(prefersReducedMotion ? 'auto' : 'smooth')}
                    />
                  </div>
                </div>
              )}
            </AnimatePresence>
          </div>
        </ScheduleFromTurnProvider>
      </SaveAsSkillProvider>
    </WritingLineageContext.Provider>
  );
};

export const ChatMessageList = memo(ChatMessageListComponent, (prev, next) => {
  return (
    prev.conversationId === next.conversationId &&
    prev.currentTier === next.currentTier &&
    prev.messages.length === next.messages.length &&
    prev.isLoading === next.isLoading &&
    prev.isUserTyping === next.isUserTyping &&
    prev.onRegenerate === next.onRegenerate &&
    prev.onRetryResearch === next.onRetryResearch &&
    prev.onResearchPlanDecision === next.onResearchPlanDecision &&
    prev.onAgiWorkPlanDecision === next.onAgiWorkPlanDecision &&
    prev.retryingResearchMessageId === next.retryingResearchMessageId &&
    prev.onContinue === next.onContinue &&
    prev.onDelete === next.onDelete &&
    prev.onDeleteVariant === next.onDeleteVariant &&
    prev.countVariantFollowers === next.countVariantFollowers &&
    prev.onReact === next.onReact &&
    prev.onRegenerateImage === next.onRegenerateImage &&
    prev.onResumeVideo === next.onResumeVideo &&
    prev.onRetryVideo === next.onRetryVideo &&
    prev.onSendMessage === next.onSendMessage &&
    prev.onSubmitPrompt === next.onSubmitPrompt &&
    prev.className === next.className &&
    prev.onPaywallUpgrade === next.onPaywallUpgrade &&
    prev.onPaywallDismiss === next.onPaywallDismiss &&
    prev.onEdit === next.onEdit &&
    prev.onPin === next.onPin &&
    prev.onFenceEdit === next.onFenceEdit &&
    prev.branchGroupsByMessageId === next.branchGroupsByMessageId &&
    prev.branchingMessageId === next.branchingMessageId &&
    prev.onBranch === next.onBranch &&
    prev.onSwitchBranch === next.onSwitchBranch &&
    prev.temporaryChat === next.temporaryChat &&
    prev.variantInfoByMessageId === next.variantInfoByMessageId &&
    prev.onSelectVariant === next.onSelectVariant &&
    prev.activeLeafId === next.activeLeafId &&
    prev.variantAnchorMessageId === next.variantAnchorMessageId &&
    prev.jumpToMessageId === next.jumpToMessageId &&
    prev.isConversationStreaming === next.isConversationStreaming &&
    prev.turnErrorActive === next.turnErrorActive &&
    prev.transcriptHeader === next.transcriptHeader &&
    prev.onRegenerateWithModel === next.onRegenerateWithModel &&
    prev.regenerateModelOptions === next.regenerateModelOptions &&
    prev.messages === next.messages
  );
});

ChatMessageList.displayName = 'ChatMessageList';
