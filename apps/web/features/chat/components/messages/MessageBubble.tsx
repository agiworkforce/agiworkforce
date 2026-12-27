/**
 * MessageBubble - Clean, minimal message display
 *
 * Redesigned with:
 * - Progressive disclosure (details on hover/click)
 * - Minimal metadata inline
 * - Clean visual hierarchy
 * - Token usage hidden by default
 */

import React, {
  useState,
  useMemo,
  useEffect,
  useLayoutEffect,
  useRef,
  useCallback,
  useSyncExternalStore,
} from 'react';
import dynamic from 'next/dynamic';
import { motion, useReducedMotion, type Variants } from 'framer-motion';
import {
  Button,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  useConfirmAction,
  useUiTranslation,
  AgiMark,
} from '@agiworkforce/ui';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@agiworkforce/ui';
import {
  Brain,
  TriangleAlert,
  Check,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Copy,
  Download,
  File,
  FileText,
  Flag,
  FolderOpen,
  GitFork,
  ImageOff,
  MoreHorizontal,
  Pencil,
  Pin,
  RefreshCw,
  Share2,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  ZoomIn,
} from '@agiworkforce/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  RunningRing,
} from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import type { VariantInfo } from '@/features/chat/lib/messageThread';
import {
  ACTION_BUTTON_SIZE,
  ACTION_BUTTON_TONE,
  ACTION_ICON_SIZE,
  ACTION_ICON_SIZE_DESCENDANT,
  ACTION_ROW_MIN_HEIGHT,
  ACTION_ROW_TEXT_EDGE,
} from './messageActionRow';
import { sentAtLabel } from './sent-at-label';
import { variantDeleteConfirm } from './variantDeleteConfirm';
import {
  RESPONSE_RATING_REMOVE_FAILED,
  RESPONSE_RATING_SEND_FAILED,
  responseRatingFeedbackBody,
  responseRatingRemovePath,
  FILE_PAGE_PREVIEW_MIME_TYPES,
  filePagePreviewPath,
} from '@agiworkforce/cloud-contracts';
import {
  ResponseRatingDetails,
  ResponseRatingRequestError,
  responseRatingFailureMessage,
  type ResponseRatingDetailsInput,
} from './ResponseRatingDetails';
import { VariantPager } from './VariantPager';
import { WorkWithheldNotice } from './WorkWithheldNotice';
import { buildStreamAnnouncement, RESPONSE_STOPPED_MESSAGE } from './stream-announcement';
import { MessageContextChips } from './MessageContextChips';
import { toast } from 'sonner';
import { ReportResponseDialog } from './ReportResponseDialog';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { describeReportingClient } from '@/lib/feedback/reporting-client';
import { postFeedback } from '@/lib/feedback/post';
import { pageReaderId } from '@shared/stores/page-account';
import { toolApprovalLabel } from '@/lib/tool-copy';
import { toUserMessage } from '@/lib/user-error-message';
import { useProjectAnswerSave } from '@/features/projects/components/project-answer-save';
import { SAVE_ANSWER_AS_DOCUMENT_LABEL } from '@agiworkforce/unified-chat/answer-document';
import { useSaveAnswerAsDocument } from '../artifacts/save-answer-as-document';
import { useSaveAsSkill } from '@/features/skills/components/save-as-skill';
import { useScheduleFromTurn } from '@/features/schedules/components/schedule-from-turn';
import { TokenUsageDisplay } from '../tokens/TokenUsageDisplay';
import {
  cardLeadsProse,
  describeAppliedEffort,
  hasKnownMediaFrame,
  inAppPath,
  isAutoModeModelId,
  placeWebImageRows,
  providerModeToPrivacyMode,
  safeLinkTarget,
  type ArtifactManifest,
  type ComputeSession,
  type GeneratedFile,
  type ImageCardBody,
  type ProjectFileCitation,
  type WebImagesCardBody,
} from '@agiworkforce/types';
import { describeFallbackReason } from '@/lib/chat-fallback-reason';
import { freeModelLabel } from '@/features/chat/lib/freeLimitRecovery';
import { describeSecretRedactionNotice } from '@agiworkforce/cloud-contracts';
import {
  describeAttachmentTruncation,
  SHARED_ATTACHMENTS_NOT_COPIED,
  TOOL_APPROVAL_EXPIRED,
} from '@agiworkforce/cloud-contracts';
import { councilAnswerIn, isFreeRouteLane } from '@agiworkforce/cloud-contracts';
import {
  turnAttemptedSearch,
  turnDeclinedSearch,
  turnRanAnyTool,
  webSearchNoticeFor,
  type WebSearchNotice,
} from '@agiworkforce/unified-chat/web-search-notice';
import {
  mediaFrameStyle,
  mediaTurn,
  mediaTurnProse,
  type ImageGenerationStage,
} from '@/features/chat/lib/media-turn';
import { VoiceActivityAffordance } from '@/features/chat/components/Voice/VoiceActivityAffordance';
import {
  useVoiceModeActive,
  useVoiceSessionStore,
} from '@/features/chat/stores/voice-session-store';
import { TranscriptNotice } from './TranscriptNotice';
import {
  ASSISTANT_CONTENT_CHANGED_MESSAGE,
  createMcpBackgroundTasksClient,
} from '@agiworkforce/cloud-contracts';
import { getCsrfToken } from '@/lib/client/csrf';
import { StreamPhaseNotice } from './StreamPhaseNotice';
import { CitationPastChats } from './CitationPastChats';
import {
  AgentActivityTimeline,
  BackgroundTaskRows,
  WaitingActivityLabel,
  BranchNavigator,
  CodeBlockEditorContext,
  AnswerImageRendererContext,
  type AnswerImageRenderer,
  GeneratedFileLinksContext,
  getManagedModelPresentationLabel,
  hasCanonicalToolActivity,
  hasOpenApprovalDecision,
  hasStreamError,
  getStreamErrorMessage,
  ProjectFileCitations,
  resolveModelEscalation,
  richBlocksAsPlainText,
  StreamAnnouncer,
  WebImageStrip,
  webImageRowMatches,
  finishedAnswerFor,
  ConnectorConnectProvider,
  type BranchItem,
  type ConnectorConnectHandler,
} from '@agiworkforce/unified-chat';
import {
  hasUnavailableWebSearch,
  isGenerationProgressEntry,
  isLocalPlaceholderActivityEntry,
  withoutGenerationProgress,
  type AgentActivityState,
  type AgentActivityToolEntry,
} from '@agiworkforce/client-runtime';

import { MESSAGE_CONTENT_PENDING_ATTRIBUTE } from './message-content-pending';

const MarkdownContent = dynamic(
  () => import('@agiworkforce/unified-chat').then((mod) => mod.MarkdownContent),
  {
    loading: () => (
      <div
        {...{ [MESSAGE_CONTENT_PENDING_ATTRIBUTE]: '' }}
        className="h-4 w-32 animate-pulse rounded-compact bg-muted"
      />
    ),
  },
);

const StreamingMarkdownContent = dynamic(
  () => import('@agiworkforce/unified-chat').then((mod) => mod.StreamingMarkdownContent),
  {
    loading: () => (
      <div
        {...{ [MESSAGE_CONTENT_PENDING_ATTRIBUTE]: '' }}
        className="h-4 w-32 animate-pulse rounded-compact bg-muted"
      />
    ),
  },
);

import type { ArtifactData } from '../artifacts/ArtifactPreview';
import { InlineArtifactCards } from '../artifacts/InlineArtifactCards';
import { ArtifactCreatedRow, ArtifactCreatingRow } from '../artifacts/ArtifactCreatingRow';
import {
  codeBlockEditorArtifact,
  extractArtifacts,
  extractCodeBlocks,
  removeArtifactBlocks,
  splitProseAroundArtifacts,
  isInlineVisualizationFence,
} from '../../utils/artifact-detector';
import {
  EXPLICIT_ARTIFACT_DERIVATION_POLICY,
  computeDerivedArtifactId,
  extractTrailingUnclosedBlock,
  isExplicitlyRenderableArtifact,
  isRenderableArtifact,
  resolveOriginPrivacyMode,
} from '@agiworkforce/artifacts';
import { getProviderModeForModel } from '../../lib/localByokHandoff';
import {
  INTERRUPTED_ARTIFACT_TITLE,
  isUneditedPartial,
  useStreamingArtifactSync,
} from '../../hooks/use-streaming-artifact';
import { usePagePreviews } from '../../hooks/use-page-previews';
import { useArtifactsStore, generatedFileArtifactId } from '../../stores/artifacts-store';
import {
  useChatStore,
  selectIsAgiWorkConversation,
  AGI_WORK_MODE,
  type GeneratedFileMetadataEntry,
  type MessageMetadata as StoreMessageMetadata,
} from '@shared/stores/web-chat-store';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { ComposerFeedbackDialog } from '../Composer/ComposerFeedbackDialog';
import { AGI_WORK_FEEDBACK_LABEL, DELIVERABLES_LABEL } from '../../lib/agi-work';
import { DeliverableCard } from './DeliverableCard';
import { AgentThreadCard } from '@agiworkforce/unified-chat';
import { copyTextToClipboard } from '@agiworkforce/unified-chat/clipboard';
import { readAgentThreadCard } from '@agiworkforce/cloud-contracts';
import {
  useToolApprovalResolver,
  useToolInputResolver,
  isApprovalTurnLive,
  isInputTurnLive,
  isPausedAnswerUnsent,
  type ToolApprovalDecision,
} from '@/lib/hooks/useChatStream';
import {
  deviceWaitExpiresAtMs,
  deviceWaitOver,
  hasPendingMessageApproval,
  turnWaitsForDevice,
} from '../../lib/pending-approval';
import { deviceStepProgress, useDeviceStepProgressVersion } from '@/features/desktop-host';
import { ToolApprovalCard } from '../approvals/ToolApprovalCard';
import { useApprovalDock } from '../approvals/ApprovalDock';
import { ConnectorInputRequestForm } from '@/features/connectors/components/ConnectorInputRequestForm';
import { OfficialConnectorLogo } from '@/features/connectors/components/OfficialConnectorLogo';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import { describeMcpTool, mcpServerLabel } from '@agiworkforce/cloud-contracts';
import { ToolTimeline, type ToolEntry } from './ToolTimeline';
import type { SearchResponse, SearchResult, MediaGenerationResult } from '../../types/search-media';
import { hasWebSearchSources } from '../../types/message-metadata';
import { hasVisibleContent } from '../../lib/continue-generation';
import type { GeneratedDocument, PaywallRecoveryAction } from '../../types/message-metadata';
import { ThinkingBlock } from '../ThinkingBlock';
import { mergeAdjacentThinkingSegments } from '../../lib/mergeThinkingSegments';
import { reasoningHasArrived, timelineReasoning } from '../../lib/timelineReasoning';
import { ResponseSkeleton } from './ResponseSkeleton';
import {
  loadWorkbookSheets,
  pptxToSlidesMarkdown,
  PresentationPreviewLimitError,
  PRESENTATION_PREVIEW_TOO_LARGE,
  WorkbookPreviewLimitError,
  WORKBOOK_PREVIEW_TOO_LARGE,
} from '../../lib/office-file-preview';
import { formatBytes } from '@shared/utils/format';
import type { InteractiveCard } from '@agiworkforce/types';
import { InteractiveCardBlock } from './InteractiveCardBlock';
import { ImageToolCard } from './cards/ImageToolCard';
import { TurnPluginDraftCard } from '../PluginDraftCard';
import {
  hasResponseRatingDetails,
  useResponseRatingDraftStore,
} from '../../stores/response-rating-draft-store';
import { useReportedResponsesStore } from '../../stores/reported-responses-store';
import {
  useChatToolAllowanceStore,
  useToolsAllowedForChat,
} from '../../stores/chat-tool-allowance-store';
import { SourcesControl } from '../research/ResearchPanel';
import { useResearchPanelStore, type ResearchSource } from '../../stores/research-panel-store';
import {
  ResearchActivity,
  type ResearchPlanDecision,
  type ResearchPlanOptions,
} from '../research/ResearchActivity';
import { AgiWorkPlanReview, type AgiWorkPlanDecision } from '../work-session/AgiWorkPlanReview';
import { promoteProseEmailDraft } from '@agiworkforce/unified-chat/rich-blocks';
import { stripAgiWorkStepMarkers } from '../../utils/agiwork-plan';
import { splitToolStepNotes } from '../../utils/tool-step-notes';
import { toastCopied } from '../../lib/copied-toast';
import {
  isFailedSend,
  splitAssistantErrorContent,
  turnFailureRowReason,
  turnRowOwnsFailure,
} from '../../lib/turn-error-notice';
import { hasNewsIntent, selectNewsStories } from '../../utils/news-stories';
import { NewsStoriesCard } from './cards/NewsStoriesCard';
import { ConnectorOfferBlock } from './cards/ConnectorOfferBlock';
import { replyConnectHandler } from '@/features/connectors/hooks/use-connectors';
import {
  reconcileCitationMarkersFromSourceList,
  stripTrailingCitationOnlyBlock,
  withoutDuplicateSourceList,
} from '@agiworkforce/unified-chat/report-sources';
import type { MessageResearchState } from '@shared/stores/web-chat-store';
import type {
  AgiWorkPlanReview as AgiWorkPlanReviewState,
  AgiWorkPlanStep,
} from '../../utils/agiwork-plan';
import {
  collectMessageResearchSources,
  orderSourcesByCitation,
} from '@agiworkforce/unified-chat/message-sources';
import { rendersResearchPlan, researchTranscriptSummary } from '../../utils/research-plan';
import { ResearchOfferCard } from '../research/ResearchOfferCard';
import {
  CouncilActivity,
  CouncilStarting,
  useCouncilKeepsEarlierAnswer,
  useCouncilStartStore,
} from '@/features/council';
import { SponsoredSlot } from '@/features/ads/SponsoredSlot';
import { ImageGenerationCard } from '../ImageGenerationCard';
import { ImageLightbox } from '../ImageLightbox';
import { showMessageActionFailure } from '../../lib/message-action-notice';
import { getImageModelLabel, type ImageAspectRatio } from '../../lib/imageGenerationOptions';
import {
  editableDocumentFromReply,
  groupGeneratedImageOutputs,
  imageCardModelId,
  interactiveCardsForTurn,
  logoConceptArtifact,
} from '../../utils/turn-artifacts';
import type { ImageRevisionRequest } from '@features/chat/lib/imageGenerationOptions';
import { CodeExecutionBlock } from './CodeExecutionBlock';
import { answerFormatCardType } from '@agiworkforce/unified-chat/message-format';
import { MessageFormatCard } from '../cards/MessageFormatCard';
import { MediaGenerationPlaceholder } from './MediaGenerationPlaceholder';
import { EditableMessage } from './EditableMessage';
import { WAITING_ACTIVITY_LABEL } from '@agiworkforce/unified-chat/thinking-duration';
import { MessageMailSendScope } from '../../hooks/useMailSendCapability';
import {
  countEditableAssistantFences,
  collectInlineImageSources,
  imageResourceKey,
  type AssistantFenceEdit,
} from '@agiworkforce/unified-chat/assistant-fence-edits';

// Same-origin: the hosted app reads and cancels background tasks for the signed-in person.
const MCP_BACKGROUND_TASKS_CLIENT = createMcpBackgroundTasksClient({
  fetch: (input, init) => fetch(input, init),
  headers: async () => ({ 'x-csrf-token': await getCsrfToken() }),
});

/**
 * Inline user-message editing.
 *
 * ChatGPT parity: clicking Edit on a sent message turns THAT bubble into a
 * pre-filled textarea with Cancel/Save, rather than prefilling the composer at
 * the bottom of the page while the original sits untouched above.
 *
 * Wired the same way tool approval is: a context the chat page mounts, read here
 * via `useContext`, so MessageBubble stays provider-independent and renderable
 * standalone. With no provider the Edit action falls back to whatever `onEdit`
 * the surface passed (the composer-prefill path), so nothing regresses.
 */
export interface MessageInlineEditController {
  /**
   * Guard + permission to open the editor. Returns false when the surface
   * refuses this edit (a turn is streaming, an image turn is mid-save, the free
   * trial is spent), the controller has already told the user why, so the
   * caller must simply not enter edit mode.
   */
  beginEdit: (messageId: string) => boolean;
  /**
   * Resubmit `content` in place of `messageId`. The surface owns the rollback:
   * the edited message and everything after it are replaced only once the new
   * turn is durable.
   */
  submitEdit: (messageId: string, content: string) => void;
  /**
   * Message the surface wants opened for editing without a click on its own
   * Edit control, which is how ArrowUp on an empty composer reaches the last
   * user turn. The bubble that matches opens its editor and clears the
   * request through {@link onEditRequestHandled}.
   */
  requestedEditMessageId?: string | null;
  onEditRequestHandled?: () => void;
  /** True while the surface refuses every edit because a reply is streaming. */
  editPaused?: boolean;
  /**
   * The text of every open edit by message id. The transcript drops a row that
   * is scrolled far away, so the row cannot be the only one that holds it.
   */
  editDrafts?: Map<string, string>;
}

const MessageInlineEditContext = React.createContext<MessageInlineEditController | null>(null);
export const MessageInlineEditProvider = MessageInlineEditContext.Provider;

/** `null` when no provider is mounted (standalone render / tests). */
export function useMessageInlineEdit(): MessageInlineEditController | null {
  return React.useContext(MessageInlineEditContext);
}

/**
 * Framer-motion variants for message bubble entrance animations.
 * Exported so parent list components can apply staggered entry.
 *
 * Usage in a list:
 *   <motion.div variants={messageListVariants} initial="hidden" animate="visible">
 *     {messages.map((m, i) => (
 *       <MessageBubble key={m.id} message={m} animationIndex={i} />
 *     ))}
 *   </motion.div>
 */
export const messageListVariants: Variants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.06,
    },
  },
};

export const messageBubbleVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.18, ease: 'easeOut' },
  },
};

const MESSAGE_ENTRANCE_CACHE_LIMIT = 20_000;
const animatedMessageKeys = new Set<string>();

export function consumeMessageEntranceAnimation(key: string): boolean {
  if (animatedMessageKeys.has(key)) return false;
  animatedMessageKeys.add(key);
  while (animatedMessageKeys.size > MESSAGE_ENTRANCE_CACHE_LIMIT) {
    const oldest = animatedMessageKeys.values().next().value;
    if (oldest === undefined) break;
    animatedMessageKeys.delete(oldest);
  }
  return true;
}

interface Attachment {
  id: string;
  name: string;
  type: string;
  size: number;
  url: string;
  thumbnailUrl?: string;
}

const MAX_INLINE_GENERATED_TEXT_BYTES = 2 * 1024 * 1024;
const STEP_PREVIEW_PAGES = 2;
const TURN_FAILED_LEAD = 'Response failed';
const USER_MESSAGE_COLLAPSE_HEIGHT_PX = 320;
const VIDEO_MAX_RETRIES = 2;
const GENERATED_FILE_NOT_IN_APP = 'Generated file address is not a path of this app';

/**
 * Where an attachment or generated video may load or link: a path of this app,
 * an http(s) address, or a blob: object URL this page minted (composer previews
 * and inline generated media).
 */
function messageMediaTarget(raw: string): string | null {
  return typeof window === 'undefined'
    ? safeLinkTarget(raw)
    : safeLinkTarget(raw, { pageOrigin: window.location.origin });
}

/** Timers may fire a little before the clock reads their time. */
const TIMER_SLACK_MS = 50;

/** Whether a moment has passed, and renders again when it does. */
function useTimePassed(atMs: number | null): boolean {
  const subscribe = useCallback(
    (onPassed: () => void) => {
      if (atMs === null || Date.now() >= atMs) return () => undefined;
      const timer = setTimeout(onPassed, atMs - Date.now() + TIMER_SLACK_MS);
      return () => clearTimeout(timer);
    },
    [atMs],
  );
  return useSyncExternalStore(
    subscribe,
    () => atMs !== null && Date.now() >= atMs,
    () => false,
  );
}

const CONNECTOR_STEP_MARK_CLASS =
  'h-5 w-5 rounded-md shadow-none [&>img]:max-h-3.5 [&>img]:max-w-3.5 [&>svg]:h-3.5 [&>svg]:w-3.5';

function renderConnectorStepMark(serverId: string) {
  const connector = CONNECTORS.find((candidate) => candidate.id === serverId);
  return connector ? (
    <OfficialConnectorLogo connector={connector} className={CONNECTOR_STEP_MARK_CLASS} />
  ) : undefined;
}

function isUnresolvedToolEntry(tool: ToolEntry): boolean {
  return (
    tool.status === 'pending' ||
    tool.status === 'running' ||
    tool.status === 'awaiting_approval' ||
    tool.status === 'awaiting_device' ||
    tool.status === 'awaiting_input'
  );
}

// Generated files that open in the side panel when a live reply makes them.
// Images and charts stay inline in the thread.
const AUTO_OPEN_GENERATED_TYPES: ReadonlySet<ArtifactData['type']> = new Set<ArtifactData['type']>([
  'document',
  'spreadsheet',
  'presentation',
]);
// One page session opens each generated file at most once, so closing the panel
// sticks even though the message re-renders.
const autoOpenedGeneratedFiles = new Set<string>();

function generatedFileLanguage(file: GeneratedFileMetadataEntry): string {
  const extension = file.fileName.toLowerCase().split('.').pop() ?? '';
  if (file.kind === 'image') return extension || 'image';
  const candidate = file.kind === 'other' ? extension : file.kind;
  if (candidate === 'htm') return 'html';
  if (candidate === 'md') return 'markdown';
  if (candidate === 'mmd') return 'mermaid';
  return candidate || 'text';
}

function generatedImageArtifactTitle(prompt?: string): string {
  const normalized = prompt?.replace(/\s+/g, ' ').trim();
  if (!normalized) return 'Generated image';
  return normalized.length > 80 ? `${normalized.slice(0, 77).trimEnd()}…` : normalized;
}

function generatedFileArtifactType(file: GeneratedFileMetadataEntry): ArtifactData['type'] {
  const language = generatedFileLanguage(file);
  if (language === 'html') return 'html';
  if (language === 'svg') return 'svg';
  if (language === 'mermaid') return 'mermaid';
  if (language === 'csv' || language === 'tsv') return 'csv';
  if (language === 'markdown' || language === 'txt' || language === 'text') return 'document';
  return 'code';
}

/**
 * Close a trailing unterminated code fence. The artifact path strips a growing
 * unclosed block only for renderable artifact languages; for any other
 * language an open fence renders unstyled and the whole tail is re-lexed on
 * every token.
 *
 * A display repair only: it never mutates the stored message, and it is a
 * no-op when the fence is already closed.
 */
function closeUnterminatedFence(markdown: string): string {
  if (!extractTrailingUnclosedBlock(markdown)) return markdown;
  return markdown + (markdown.endsWith('\n') ? '' : '\n') + '```';
}

function isGeneratedTextArtifact(file: GeneratedFileMetadataEntry): boolean {
  if (file.previewable === false) return false;
  if (file.surface === 'artifact') return true;
  if (file.kind === 'csv') return true;

  // Backward-compatible fallback for descriptors emitted before `surface`
  // became mandatory on the shared generated-file contract.
  const language = generatedFileLanguage(file);
  return (
    ['html', 'svg', 'markdown', 'mermaid', 'json', 'txt', 'text'].includes(language) ||
    file.mimeType.toLowerCase().startsWith('text/')
  );
}

const LOCAL_BOUNDARY_LABEL = 'Local';
const LOCAL_BOUNDARY_TITLE =
  'Answered by a model running on this device. Nothing you wrote in this chat was sent to Cloud or a provider, and it used none of your plan.';
const LOCAL_PERSONAL_CONTEXT_MISSING =
  'Answered without your instructions and memory: they could not be loaded onto this device.';

function reactionRating(reaction: string | null | undefined): 'up' | 'down' | null {
  if (reaction === 'thumbsUp') return 'up';
  if (reaction === 'thumbsDown') return 'down';
  return null;
}

const PROVIDER_MODE_BY_PRIVACY_MODE = {
  local: 'Local',
  byok: 'DirectByok',
  managed: 'ManagedGateway',
} as const satisfies Record<
  NonNullable<StoreMessageMetadata['privacyMode']>,
  GeneratedFile['providerMode']
>;

/**
 * The privacy chip on a generated file is the label the user relies on to know
 * where the bytes went, and the Artifacts panel reads it back as the artifact's
 * origin, so a Local or BYOK turn must never be stamped `managed`. Only the
 * Local→BYOK handoff writes `metadata.privacyMode`, so the boundary is derived
 * from every signal the turn really carries: its declared labels, then the
 * model that served it. `managed`
 * survives only as the display fallback for a turn with no signal at all;
 * `resolveArtifactOriginPrivacyMode` refuses to treat it as origin evidence.
 */
function messageTrustBoundary(
  metadata: Message['metadata'],
  model: string | undefined,
  conversationModel: string | null | undefined,
): {
  privacyMode: GeneratedFile['privacyMode'];
  providerMode: GeneratedFile['providerMode'];
} {
  const privacyMode =
    resolveOriginPrivacyMode([
      metadata?.privacyMode,
      metadata?.providerMode,
      getProviderModeForModel(model ?? metadata?.model),
      getProviderModeForModel(conversationModel),
    ]) ?? 'managed';
  const declared = metadata?.providerMode;
  return {
    privacyMode,
    providerMode:
      declared && providerModeToPrivacyMode(declared) === privacyMode
        ? declared
        : PROVIDER_MODE_BY_PRIVACY_MODE[privacyMode],
  };
}

interface Message {
  id: string;
  sessionId?: string;
  content: string;
  role: 'user' | 'assistant';
  timestamp: Date;
  /** Provider/model string set by useChatStream (for example, `provider/model-id`). */
  model?: string;
  employeeId?: string;
  employeeName?: string;
  employeeAvatar?: string;
  employeeColor?: string;
  isStreaming?: boolean;
  reactions?: Array<{ type: string; userId: string }>;
  attachments?: Attachment[];
  metadata?: {
    artifactDerivation?: StoreMessageMetadata['artifactDerivation'];
    /** Trust-boundary labels persisted with the turn (Local/BYOK handoff evidence). */
    privacyMode?: StoreMessageMetadata['privacyMode'];
    providerMode?: StoreMessageMetadata['providerMode'];
    localPersonalContextMissing?: StoreMessageMetadata['localPersonalContextMissing'];
    sharedAttachments?: StoreMessageMetadata['sharedAttachments'];
    finishReason?: StoreMessageMetadata['finishReason'];
    streamError?: StoreMessageMetadata['streamError'];
    errorCode?: StoreMessageMetadata['errorCode'];
    /** The run a Task feedback report is filed against. */
    cloudAgentRun?: StoreMessageMetadata['cloudAgentRun'];
    cloudApproval?: StoreMessageMetadata['cloudApproval'];
    isPinned?: boolean;
    requestId?: string;
    tokensUsed?: number;
    inputTokens?: number;
    outputTokens?: number;
    model?: string;
    /** `X-AGI-Fallback-Reason` code for a turn served on a substituted model. */
    fallbackReason?: string;
    /** The model Auto left, and why, when this turn escalated off the pin. */
    movedFromModel?: string;
    movedReason?: string;
    /** The reasoning effort this turn ran at, and the picked one when it ran below it. */
    appliedEffort?: string;
    requestedEffort?: string;
    /** `X-AGI-Route-Lane` value naming the lane that served this turn. */
    routeLane?: string;
    /** The server would have run this turn as Work on a plan that includes it. */
    workWithheld?: string;
    /** False when an Work turn did not get the durable transport. */
    turnDetachable?: boolean;
    /** The model id the composer asked for, which Auto may have routed away from. */
    requestedModel?: string;
    secretRedactionCount?: number;
    truncatedAttachments?: string[];
    provider?: string;
    cost?: number;
    reasoningTokens?: number;
    cachedInputTokens?: number;
    totalDurationMs?: number;
    selectionReason?: string;
    thinkingSteps?: string[];
    /** Raw extended thinking text (used by ThinkingBlock) */
    thinkingContent?: string;
    /** True while the thinking content is still streaming */
    isThinkingStreaming?: boolean;
    researchOffer?: boolean;
    /** The apps this reply offers to connect; read through `readConnectorOffer`. */
    connectorOffer?: unknown;
    /** ISO timestamp when thinking started */
    thinkingStartedAt?: string;
    /** ISO timestamp when thinking completed */
    thinkingCompletedAt?: string;
    /** Duration of thinking phase in seconds */
    thinkingDurationSeconds?: number;
    /** Multi-segment interleaved thinking blocks (ordered with tool calls) */
    thinkingSegments?: Array<{
      id: string;
      content: string;
      isStreaming: boolean;
      startedAt: string;
      completedAt: string | null;
      durationSeconds?: number;
    }>;
    isStreaming?: boolean;
    searchResults?: SearchResponse | SearchResult[];
    isSearching?: boolean;
    /** True when this turn's request asked the model to reason (see useChatStream). */
    reasoningRequested?: boolean;
    /** True when this turn's request had web search on (see useChatStream). */
    webSearchRequested?: boolean;
    /** True when the user's own words asked for a search (see useChatStream). */
    webSearchAskedInText?: boolean;
    /** True when the user asked for the sources listed in the answer (see useChatStream). */
    sourceListAskedInText?: boolean;
    tools?: ToolEntry[];
    /** Canonical Cloud activity spine; preferred over legacy `tools`. */
    agentActivity?: AgentActivityState;
    /** True while provider-managed code execution is in progress. */
    isExecutingCode?: StoreMessageMetadata['isExecutingCode'];
    /** Persisted provider-managed stdout/stderr and inline plot output. */
    codeExecutionResult?: StoreMessageMetadata['codeExecutionResult'];
    toolResult?: boolean;
    toolType?: string;
    imageUrl?: string;
    /** Original prompt used for image generation (used by edit/re-generate flow). */
    imageGenPrompt?: string;
    /** Aspect ratio that was used when generating the image. */
    imageGenAspect?: string;
    /** Model id used for image generation. */
    imageGenModel?: string;
    /** Bounded provider/gateway retry instant for explicit image regeneration. */
    imageRetryAt?: string;
    imageVersions?: StoreMessageMetadata['imageVersions'];
    imageData?: MediaGenerationResult;
    videoUrl?: string;
    thumbnailUrl?: string;
    videoTaskId?: string;
    videoStatus?: 'queued' | 'processing' | 'completed' | 'failed';
    videoProvider?: 'google' | 'runway' | 'openrouter';
    videoModel?: string;
    /** Aspect ratio requested when the video was generated; sizes the shimmer placeholder. */
    videoAspect?: string;
    videoProgress?: number;
    imageStage?: ImageGenerationStage;
    videoError?: string;
    videoRetryable?: boolean;
    documentData?: GeneratedDocument;
    computeSession?: ComputeSession;
    generatedFile?: GeneratedFile;
    artifactManifest?: ArtifactManifest;
    /** Tool/provider-generated files (x_generated_files) with same-origin /api/files uris. */
    generatedFiles?: GeneratedFileMetadataEntry[];
    /** Project knowledge passages this turn read, each with where it came from. */
    projectSources?: ProjectFileCitation[];
    pastChatSources?: StoreMessageMetadata['pastChatSources'];
    memoryCitations?: StoreMessageMetadata['memoryCitations'];
    /** Web search citations from server-managed tools (e.g., Anthropic web_search) */
    citations?: Array<{
      type?: string;
      cited_text?: string;
      title?: string;
      url?: string;
    }>;
    citationOffsets?: StoreMessageMetadata['citationOffsets'];
    sendReplay?: StoreMessageMetadata['sendReplay'];
    mcpContext?: StoreMessageMetadata['mcpContext'];
    /** Persisted thumbs-up/down reaction from the user (stored in cloud messages.metadata). */
    reaction?: 'thumbsUp' | 'thumbsDown' | null;
    /** Paywall feature that triggered a capability gate message. */
    paywall?: {
      feature: string;
      requiredTier: string;
      recoveryAction?: PaywallRecoveryAction;
    };
    /**
     * Parsed interactive cards. The union already encodes whether a body was
     * validated, so this renderer never sees an unvalidated payload, an
     * unrecognized card carries only its envelope and its authored fallback.
     */
    interactiveCards?: InteractiveCard[];
    interactiveCardTextOffsets?: Record<string, number>;
    toolTextOffsets?: number[];
    providerToolTextOffsets?: number[];
    /** Deep Research run state (activity header + persistence). */
    research?: MessageResearchState;
    /** The council that writes this answer; its progress is shown above it. */
    council?: StoreMessageMetadata['council'];
    /** Work plan steps with their status, and the goal and approval state they belong to. */
    agiWorkPlan?: AgiWorkPlanStep[];
    agiWorkPlanReview?: AgiWorkPlanReviewState;
    /**
     * The client's post-stream metadata save failed. What is on screen is
     * richer than what a reload will show, and the notice below says so.
     */
    metadataNotSaved?: true;
    contentSaveConflict?: boolean;
  };
}

const INTERRUPTED_ARTIFACT_NOTICE = 'This was saved from a partial response and may be incomplete.';
const ARTIFACT_PROSE_SLOT = '\u2063agi-artifact-slot\u2063';
const INTERRUPTED_ARTIFACT_ACTION = 'Regenerate';

export interface RegenerateModelOption {
  id: string;
  name: string;
}

interface MessageBubbleProps {
  message: Message;
  onEdit?: (messageId: string) => void;
  onFenceEdit?: (messageId: string, edit: AssistantFenceEdit) => Promise<void>;
  onRegenerate?: (messageId: string) => void;
  /**
   * Re-run a Deep Research turn that errored or was stopped.
   * Absent when the surface cannot send, so no dead Retry control is rendered.
   */
  onRetryResearch?: (messageId: string) => void;
  /**
   * Answer a Deep Research run paused for plan approval: start the searches the
   * plan lists, or drop the plan. Absent when the surface cannot send.
   */
  onResearchPlanDecision?: (
    messageId: string,
    decision: ResearchPlanDecision,
    options?: ResearchPlanOptions,
  ) => void;
  /** Answer an Work plan: start it as edited, cancel it, or retry from a stopped step. */
  onAgiWorkPlanDecision?: (messageId: string, decision: AgiWorkPlanDecision) => void;
  /** True while a research retry or approved start for THIS message is in flight. */
  isRetryingResearch?: boolean;
  onDelete?: (messageId: string) => void;
  /**
   * Delete this version and everything that continued from it, leaving its
   * siblings in place. Only offered on a message that has siblings; absent when
   * the surface cannot delete variants.
   */
  onDeleteVariant?: (messageId: string) => void;
  /**
   * How many rows continue from this one, for the confirm copy. Read at confirm
   * time rather than passed as a value, so the walk costs one click rather than
   * one render of every message on the path.
   */
  countVariantFollowers?: (messageId: string) => number;
  onPin?: (messageId: string) => void;
  /** Hides the rating buttons, for a turn the server keeps no row for (a temporary chat). */
  ratingUnavailable?: boolean;
  onReact?: (messageId: string, reactionType: 'up' | 'down' | null) => void;
  onBranch?: (messageId: string) => void;
  isBranching?: boolean;
  branchNavigation?: {
    branches: BranchItem[];
    activeBranchId: string;
    onSwitch: (branchId: string) => void;
  };
  /** Browser-native speech control owned by the parent message list. */
  onReadAloud?: (messageId: string, content: string) => void;
  /** True only for the single response currently being spoken. */
  isReadingAloud?: boolean;
  /** Keeps an unavailable browser capability out of the action row. */
  isReadAloudSupported?: boolean;
  readAloudUnavailableReason?: string | null;
  isLatestTurn?: boolean;
  /** A newer message follows, so nothing goes on with this one. */
  isSuperseded?: boolean;
  /**
   * Why this turn failed, and what to do about it. Both ride on the run's own
   * summary row inside the trace rather than on a row of their own, so one
   * failure reads as one line.
   */
  turnFailureReason?: string;
  turnFailureActions?: React.ReactNode;
  onRegenerateWithModel?: (messageId: string, modelId: string) => void;
  regenerateModelOptions?: ReadonlyArray<RegenerateModelOption>;
  hasBranches?: boolean;
  /**
   * This message's place among its siblings, the other answers to the same
   * question, or the other revisions of the same message. Absent, or with a
   * total of one, nothing is rendered.
   */
  variantInfo?: VariantInfo;
  /**
   * Page to another sibling. The page owns which leaf that implies, so this only
   * has to name the sibling the reader asked for.
   */
  onSelectVariant?: (messageId: string) => void;
  /** True while the conversation streams: paging mid-turn is not offered. */
  isConversationStreaming?: boolean;
  /** Re-generates an image result in-place (edit/aspect-ratio change). */
  onRegenerateImage?: (opts: ImageRevisionRequest) => Promise<string>;
  /** Resume status observation for an already-started durable video task. */
  onResumeVideo?: (messageId: string) => void;
  /** Start a new generation only after a durable video task is terminally failed. */
  onRetryVideo?: (messageId: string) => void;
  /** Sends a follow-up suggestion as the next turn. Absent, the suggestion stays text. */
  onFollowUp?: (text: string) => void;
  /**
   * When provided and the parent renders a motion container with
   * `messageListVariants`, this prop is unused (stagger is driven by the
   * parent). When the bubble renders standalone (no motion parent), the
   * index drives a custom delay so rapid-mount sequences look staggered.
   */
  animationIndex?: number;
}

const MessageBubbleComponent = function MessageBubble({
  message,
  onEdit,
  onFenceEdit,
  onRegenerate,
  onRetryResearch,
  onResearchPlanDecision,
  onAgiWorkPlanDecision,
  isRetryingResearch = false,
  onDelete,
  onDeleteVariant,
  countVariantFollowers,
  onPin,
  ratingUnavailable = false,
  onBranch,
  isBranching = false,
  branchNavigation,
  onReact,
  onReadAloud,
  isReadingAloud = false,
  isReadAloudSupported = false,
  readAloudUnavailableReason,
  isLatestTurn = false,
  isSuperseded = false,
  turnFailureReason,
  turnFailureActions,
  onRegenerateWithModel,
  regenerateModelOptions,
  hasBranches,
  variantInfo,
  onSelectVariant,
  isConversationStreaming = false,
  animationIndex = 0,
  onRegenerateImage,
  onResumeVideo,
  onRetryVideo,
  onFollowUp,
}: MessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const copyFeedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyFeedbackMounted = useRef(true);
  useEffect(() => {
    copyFeedbackMounted.current = true;
    return () => {
      copyFeedbackMounted.current = false;
      if (copyFeedbackTimer.current !== null) clearTimeout(copyFeedbackTimer.current);
    };
  }, []);
  const [fallbackNoticeDismissed, setFallbackNoticeDismissed] = useState(false);
  // D-2026-09-05-06. A receipt, not an alert: Auto moved off this
  // conversation's model, so the turn says so once and stays put.
  const modelEscalation = resolveModelEscalation({
    movedFromModelId: message.metadata?.movedFromModel ?? null,
    movedReason: message.metadata?.movedReason ?? null,
    servedModelId: message.model ?? message.metadata?.model ?? null,
  });
  const appliedEffortReceipt = describeAppliedEffort(
    message.metadata?.requestedEffort,
    message.metadata?.appliedEffort,
  );
  const servedModelId = message.model ?? message.metadata?.model;
  const fallbackNotice = describeFallbackReason(
    message.metadata?.fallbackReason,
    servedModelId ? freeModelLabel(servedModelId) : null,
  );
  const [secretRedactionNoticeDismissed, setSecretRedactionNoticeDismissed] = useState(false);
  const secretRedactionNotice = describeSecretRedactionNotice(
    message.metadata?.secretRedactionCount,
  );
  const attachmentTruncationNotice = describeAttachmentTruncation(
    message.metadata?.truncatedAttachments,
  );
  const [showThinking, setShowThinking] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [videoAttempt, setVideoAttempt] = useState(0);
  // Attachment image rendering (claude.ai parity): the opened lightbox image and
  // the set of attachment ids whose <img> failed to load (broken-image fallback).
  const [lightboxAttachment, setLightboxAttachment] = useState<Attachment | null>(null);
  const [openStepImages, setOpenStepImages] = useState<{
    images: { src: string; alt: string }[];
    index: number;
  } | null>(null);
  const handleOpenStepImage = useCallback(
    (images: readonly { src: string; alt: string }[], index: number) =>
      setOpenStepImages({ images: images.map((image) => ({ ...image })), index }),
    [],
  );
  const [brokenAttachmentIds, setBrokenAttachmentIds] = useState<Set<string>>(
    () => new Set<string>(),
  );
  /**
   * Framer-motion drives the staggered message entry through
   * INLINE opacity/transform styles, which the global prefers-reduced-motion
   * reset in globals.css (`transition-duration: 0.01ms !important`) cannot
   * reach, it only caps CSS transitions and animations. The preference has to
   * be read here and the entry animation skipped outright.
   */
  const prefersReducedMotion = useReducedMotion();
  const markAttachmentBroken = useCallback((id: string) => {
    setBrokenAttachmentIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);
  const isUser = message.role === 'user';

  const userContentRef = useRef<HTMLDivElement>(null);
  const [userContentOverflows, setUserContentOverflows] = useState(false);
  const [userContentExpanded, setUserContentExpanded] = useState(false);

  const { confirm: confirmDestructive, dialog: destructiveConfirmDialog } = useConfirmAction();
  const handleDeleteWithConfirm = useCallback(() => {
    if (!onDelete) return;
    confirmDestructive({
      title: 'Delete message?',
      // Only this one message is removed (deletePersistedMessages([id])), the
      // rest of the turn stays, so the copy must not imply a cascade.
      description: isUser
        ? 'This message is removed from the conversation. The reply it produced stays. This cannot be undone.'
        : 'This response is removed from the conversation. The message that prompted it stays. This cannot be undone.',
      confirmLabel: 'Delete message',
      onConfirm: () => onDelete(message.id),
    });
  }, [confirmDestructive, isUser, message.id, onDelete]);

  /**
   * Deleting one version among several, of an answer or of the reader's own
   * message, which the plain delete above cannot express: that one splices,
   * leaving what this version produced beside the other versions as if it were
   * one of them. This takes the whole branch, and it stands in for the plain one.
   *
   * Offered only where both halves of the contract are present; a surface that
   * cannot count what goes with the response would confirm a promise it has not
   * checked.
   */
  const canDeleteVariant =
    Boolean(onDeleteVariant && countVariantFollowers) && (variantInfo?.total ?? 0) > 1;
  const handleDeleteVariantWithConfirm = useCallback(() => {
    if (!onDeleteVariant || !countVariantFollowers || !variantInfo) return;
    confirmDestructive({
      ...variantDeleteConfirm({
        role: isUser ? 'user' : 'assistant',
        followerCount: countVariantFollowers(message.id),
        siblingCount: variantInfo.total - 1,
      }),
      onConfirm: () => onDeleteVariant(message.id),
    });
  }, [confirmDestructive, countVariantFollowers, isUser, message.id, onDeleteVariant, variantInfo]);

  // ---- Inline edit -----------------------------------------------------------
  // `beginEdit` runs the surface's guards and answers whether the editor may
  // open; `submitEdit` performs the replacing resend. Absent provider => the
  // legacy `onEdit` (composer prefill) still runs, so no surface loses Edit.
  const inlineEdit = useMessageInlineEdit();
  const editPaused = inlineEdit?.editPaused === true;
  const editDrafts = inlineEdit?.editDrafts;
  const [resumedDraft, setResumedDraft] = useState(() => editDrafts?.get(message.id));
  const [isEditing, setIsEditing] = useState(resumedDraft !== undefined);
  const openEditor = useCallback(() => {
    if (!editDrafts?.has(message.id)) editDrafts?.set(message.id, message.content);
    setIsEditing(true);
  }, [editDrafts, message.content, message.id]);
  const closeEditor = useCallback(() => {
    editDrafts?.delete(message.id);
    setResumedDraft(undefined);
    setIsEditing(false);
  }, [editDrafts, message.id]);

  useLayoutEffect(() => {
    if (!isUser || isEditing) return;
    const node = userContentRef.current;
    if (!node) return;
    const measure = () =>
      setUserContentOverflows(node.scrollHeight > USER_MESSAGE_COLLAPSE_HEIGHT_PX + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [isUser, isEditing, message.content]);

  const handleBeginEdit = useCallback(() => {
    if (inlineEdit) {
      if (inlineEdit.beginEdit(message.id)) openEditor();
      return;
    }
    onEdit?.(message.id);
  }, [inlineEdit, message.id, onEdit, openEditor]);
  const requestedEditMessageId = inlineEdit?.requestedEditMessageId ?? null;
  useEffect(() => {
    if (!isUser || requestedEditMessageId !== message.id) return;
    inlineEdit?.onEditRequestHandled?.();
    if (inlineEdit?.beginEdit(message.id)) openEditor();
  }, [inlineEdit, isUser, message.id, openEditor, requestedEditMessageId]);

  const handleSaveEdit = useCallback(
    (next: string) => {
      closeEditor();
      inlineEdit?.submitEdit(message.id, next);
    },
    [closeEditor, inlineEdit, message.id],
  );
  // A streaming turn started elsewhere (queued follow-up, regenerate) makes an
  // open editor stale, close it rather than let Save race the live turn.
  useEffect(() => {
    if (message.isStreaming) closeEditor();
  }, [closeEditor, message.isStreaming]);

  // Manual tool-approval wiring: an awaiting_approval tool card's approve/reject
  // buttons drive the resume request. The resolver comes from ToolApprovalContext
  // (mounted by the chat page, which owns the Clerk-authenticated resolver), via
  // useContext, so MessageBubble stays provider-independent and renderable
  // standalone. When no provider is present (standalone render / tests) the
  // resolver is null and the approve/reject affordances are simply not wired.
  const resolveToolApproval = useToolApprovalResolver();
  const handleApproveTool = useCallback(
    (toolCallId: string) => {
      void resolveToolApproval?.(message.id, toolCallId, 'approved');
    },
    [resolveToolApproval, message.id],
  );
  const handleRejectTool = useCallback(
    (toolCallId: string) => {
      void resolveToolApproval?.(message.id, toolCallId, 'rejected');
    },
    [resolveToolApproval, message.id],
  );
  // Resend re-runs the whole exchange from the original user message (same
  // mechanism as the Regenerate button) -- the only way to get a fresh,
  // resolvable tool call once the suspended turn's in-memory state is gone.
  // useCallback keeps its identity stable across renders, matching
  // handleApproveTool/handleRejectTool, so ToolTimeline's memo comparator
  // can compare it by reference instead of always re-rendering.
  const handleResendTool = useCallback(() => {
    onRegenerate?.(message.id);
  }, [onRegenerate, message.id]);
  const handleSelectPreviousVariant = useCallback(() => {
    if (variantInfo?.previousId) onSelectVariant?.(variantInfo.previousId);
  }, [onSelectVariant, variantInfo?.previousId]);
  const handleSelectNextVariant = useCallback(() => {
    if (variantInfo?.nextId) onSelectVariant?.(variantInfo.nextId);
  }, [onSelectVariant, variantInfo?.nextId]);
  const variantPager =
    variantInfo && onSelectVariant ? (
      <VariantPager
        index={variantInfo.index}
        total={variantInfo.total}
        onPrevious={handleSelectPreviousVariant}
        onNext={handleSelectNextVariant}
        disabled={isConversationStreaming}
        kind={isUser ? 'edit' : 'response'}
      />
    ) : null;
  // `pendingTurns` (the registry resolveToolApproval consults) is process-
  // memory-only and doesn't survive a reload, even though a persisted
  // awaiting_approval card does. Without this, the Approve/Reject buttons
  // below would render live-wired but silently no-op (Finding 1). Only
  // meaningful when a resolver context exists at all -- a standalone render
  // with no provider isn't "expired", it just never had approval wired.
  const awaitingApproval = hasPendingMessageApproval(message);
  const approvalTurnExpired = Boolean(resolveToolApproval) && !isApprovalTurnLive(message.id);
  const handleToolDecision = useCallback(
    (toolCallId: string, decision: ToolApprovalDecision) => {
      void resolveToolApproval?.(message.id, toolCallId, decision);
    },
    [message.id, resolveToolApproval],
  );
  const { t } = useUiTranslation('chat');
  const approvalDock = useApprovalDock();
  const askedAtMessageBox = approvalDock?.holdsTurn(message.id) ?? false;
  const questionOnShow = askedAtMessageBox && approvalDock?.shownKey != null;
  const resumeQuestion = askedAtMessageBox ? (approvalDock?.resume ?? null) : null;
  const approvalAction = useMemo(
    () =>
      resumeQuestion ? (
        <button
          type="button"
          onClick={resumeQuestion}
          className="rounded-md px-2 py-1 text-sm font-medium text-[var(--chat-accent-primary-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          {t('question.answer', 'Answer')}
        </button>
      ) : null,
    [resumeQuestion, t],
  );
  const renderApprovalRequest = useCallback(
    (toolCallId: string) => {
      if (approvalDock?.holds(message.id, toolCallId)) {
        return (
          <p className="py-1 text-muted-foreground">
            {t('question.waiting', 'Waiting for your answer')}
          </p>
        );
      }
      if (!resolveToolApproval || approvalTurnExpired) return null;
      const tool = message.metadata?.tools?.find(
        (candidate) => candidate.toolCallId === toolCallId,
      );
      if (!tool?.approvalReview) return null;
      const described = describeMcpTool(tool.name);
      return (
        <ToolApprovalCard
          toolCallId={toolCallId}
          label={
            described
              ? `${described.toolLabel} in ${described.serverLabel}`
              : (toolApprovalLabel(tool.name) ?? tool.name)
          }
          connectorName={described?.serverLabel}
          toolLabel={described?.toolLabel}
          parameters={tool.parameters}
          review={tool.approvalReview}
          request={tool.approvalRequest}
          decided={tool.approved !== undefined || tool.status !== 'awaiting_approval'}
          onDecide={handleToolDecision}
        />
      );
    },
    [
      approvalDock,
      approvalTurnExpired,
      handleToolDecision,
      message.id,
      message.metadata?.tools,
      resolveToolApproval,
      t,
    ],
  );
  const approvalHandlers = resolveToolApproval
    ? {
        renderApprovalRequest,
        approvalAskedElsewhere: askedAtMessageBox,
        approvalAction,
        onApprove: handleApproveTool,
        onReject: handleRejectTool,
        expired: approvalTurnExpired,
        onResend: onRegenerate ? handleResendTool : undefined,
      }
    : {};
  // Lazy authentication (inline Connect card): after the OAuth callback returns
  // there is nothing server-side that resumes the suspended turn, so the card's
  // Retry re-runs the exchange from the user's last message -- the same
  // mechanism Regenerate uses. Wired independently of `approvalHandlers`
  // because a connect-required result never involves the approval registry.
  const connectRetryHandler = onRegenerate ? { onRetryTurn: handleResendTool } : {};
  const resolveToolInput = useToolInputResolver();
  const asksForInput =
    !isUser &&
    (Boolean(message.metadata?.tools?.some((tool) => tool.status === 'awaiting_input')) ||
      Boolean(
        message.metadata?.agentActivity?.entries.some(
          (entry) => entry.kind === 'tool' && entry.inputRequest !== undefined,
        ),
      ));
  const inputTurnExpired =
    Boolean(resolveToolInput) && asksForInput && !isInputTurnLive(message.id);
  const leftAtDevice = turnWaitsForDevice(message);
  useDeviceStepProgressVersion();
  const stepHere = leftAtDevice
    ? message.metadata?.agentActivity?.entries.find(
        (entry): entry is AgentActivityToolEntry =>
          entry.kind === 'tool' && deviceStepProgress(entry.toolCallId) !== null,
      )
    : undefined;
  const stepHereId = stepHere?.toolCallId;
  const deviceTimePassed = useTimePassed(deviceWaitExpiresAtMs(message));
  const deviceWaitEnd = stepHere
    ? null
    : deviceWaitOver(message, { expired: deviceTimePassed, superseded: isSuperseded });
  const awaitingDevice = leftAtDevice && !deviceWaitEnd;
  /** The turn is not over, so there is no answer yet to rate or to ask for again. */
  const turnGoesOn = awaitingApproval || awaitingDevice || (asksForInput && !inputTurnExpired);
  const stepHereAsks = stepHereId ? deviceStepProgress(stepHereId)?.asking === true : false;
  const deviceStepHere = useMemo(
    () => (stepHereId ? { toolCallId: stepHereId, asking: stepHereAsks } : null),
    [stepHereId, stepHereAsks],
  );
  const renderConnectorInput = useCallback(
    (toolCallId: string, toolName: string, connectorId: string | undefined, requests: unknown) => {
      if (!requests || typeof requests !== 'object' || Array.isArray(requests)) return null;
      const described = describeMcpTool(toolName);
      return (
        <ConnectorInputRequestForm
          serverLabel={
            connectorId ? mcpServerLabel(connectorId) : (described?.serverLabel ?? toolName)
          }
          toolLabel={described?.toolLabel ?? toolName}
          inputRequests={requests as Record<string, unknown>}
          expired={inputTurnExpired}
          {...(resolveToolInput
            ? {
                onRespond: (responses: Record<string, unknown>) =>
                  resolveToolInput(message.id, toolCallId, responses),
              }
            : {})}
        />
      );
    },
    [inputTurnExpired, message.id, resolveToolInput],
  );
  const renderActivityInputRequest = useCallback(
    (entry: AgentActivityToolEntry) => {
      const answered = message.metadata?.tools?.some(
        (tool) => tool.toolCallId === entry.toolCallId && tool.status !== 'awaiting_input',
      );
      if (!entry.inputRequest || answered) return null;
      return renderConnectorInput(
        entry.toolCallId,
        entry.name,
        entry.inputRequest.connectorId,
        entry.inputRequest.inputRequests,
      );
    },
    [message.metadata?.tools, renderConnectorInput],
  );
  const renderToolInputRequest = useCallback(
    (tool: ToolEntry) =>
      tool.toolCallId
        ? renderConnectorInput(tool.toolCallId, tool.name, tool.connectorId, tool.inputRequests)
        : null,
    [renderConnectorInput],
  );

  const addArtifactForMessage = useArtifactsStore((state) => state.addArtifactForMessage);
  const getMessageArtifacts = useArtifactsStore((state) => state.getMessageArtifacts);
  const removeArtifact = useArtifactsStore((state) => state.removeArtifact);
  const upsertArtifact = useArtifactsStore((state) => state.upsertArtifact);
  // Stamp artifacts with the active conversation id (the SAME source the
  // Artifacts panel filters by). message.sessionId is often unset, so relying
  // on it left artifacts with conversationId=undefined → filtered out of every
  // panel. Falls back to message.sessionId when there's no active conversation.
  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const codeRunConversationId = message.sessionId ?? activeConversationId;
  const codeRunConversation = !isUser && codeRunConversationId ? { codeRunConversationId } : {};
  const animateEntrance = useRef(consumeMessageEntranceAnimation(message.id)).current;
  const isAgiWorkTurn = useChatStore(
    selectIsAgiWorkConversation(message.sessionId ?? activeConversationId),
  );
  const taskRunId = message.metadata?.cloudAgentRun?.runId ?? null;
  const showModelName = useSettingsStore((s) => s.showModelName);
  const activeConversationModel = useChatStore(
    (s) => s.conversations.find((c) => c.id === s.activeConversationId)?.model ?? null,
  );
  const priorUserText = useChatStore((state) => {
    const index = state.messages.findIndex((entry) => entry.id === message.id);
    if (index <= 0) return '';
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      const candidate = state.messages[cursor];
      if (candidate?.role === 'user') return candidate.content;
    }
    return '';
  });

  const [reportDialogOpen, setReportDialogOpen] = useState(false);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const reported = useReportedResponsesStore((state) => state.messageIds.includes(message.id));
  const markReported = useReportedResponsesStore((state) => state.markReported);
  const moreActionsRef = useRef<HTMLButtonElement>(null);
  const projectAnswerSave = useProjectAnswerSave();
  const saveAsSkill = useSaveAsSkill();
  const saveAnswerAsDocument = useSaveAnswerAsDocument();
  const scheduleFromTurn = useScheduleFromTurn();
  const [savingToProject, setSavingToProject] = useState(false);
  const saveToProject = useCallback(async () => {
    if (!projectAnswerSave || savingToProject) return;
    setSavingToProject(true);
    try {
      await projectAnswerSave.save({ messageId: message.id, content: message.content ?? '' });
      toast.success(`Saved to ${projectAnswerSave.projectName}`);
    } catch (error) {
      toast.error(toUserMessage(error, 'That answer could not be saved to the project'));
    } finally {
      setSavingToProject(false);
    }
  }, [message.content, message.id, projectAnswerSave, savingToProject]);
  const [ratingState, setRatingState] = useState<'idle' | 'up' | 'down'>('idle');

  const handleReported = useCallback(() => {
    markReported(message.id);
    toast.success(
      t('reportResponse.sent', 'Reported. Thank you: our trust and safety team will review it.'),
    );
  }, [markReported, message.id, t]);
  /**
   * Thumbs up / down on an assistant answer, the one signal every comparable
   * product collects on every message and this app collected nowhere. The only
   * routes out were a composer-level dialog and a refusal appeal, neither of
   * which tells us an ordinary answer was good or bad.
   *
   * Stored through /api/feedback with feedback_context 'response_rating', so it
   * lands in public.feedback and shows up in the operator dashboard's existing
   * feedback counts with no new table.
   */
  const ratingRequestsRef = useRef<Promise<void>>(Promise.resolve());
  const latestRatingActionRef = useRef(0);
  const savedRatingRef = useRef(reactionRating(message.metadata?.reaction));
  const thumbsDownRef = useRef<HTMLButtonElement>(null);
  const ratingDetailsRef = useRef<HTMLFormElement>(null);
  const ratingDetailsOpen = useResponseRatingDraftStore((state) => state.drafts.has(message.id));
  const openRatingDraft = useResponseRatingDraftStore((state) => state.openDraft);
  const closeRatingDraft = useResponseRatingDraftStore((state) => state.closeDraft);
  const setRatingDraftFailure = useResponseRatingDraftStore((state) => state.setDraftFailure);
  const [ratingDetailsFocus, setRatingDetailsFocus] = useState(false);
  const closeRatingDetails = useCallback(() => {
    if (ratingDetailsRef.current?.contains(document.activeElement)) {
      thumbsDownRef.current?.focus();
    }
    closeRatingDraft(message.id);
  }, [closeRatingDraft, message.id]);
  const queueRatingRequest = useCallback((send: () => Promise<Response>): Promise<void> => {
    const request = ratingRequestsRef.current.then(async () => {
      const response = await send();
      if (!response.ok) throw new ResponseRatingRequestError(response.status);
    });
    ratingRequestsRef.current = request.catch(() => undefined);
    return request;
  }, []);
  const postResponseRating = useCallback(
    (rating: 'up' | 'down', details?: ResponseRatingDetailsInput): Promise<void> =>
      queueRatingRequest(async () => {
        const origin = await describeReportingClient();
        const body = responseRatingFeedbackBody({
          rating,
          messageId: message.id,
          surface: origin.source,
          platform: origin.platform,
          version: origin.version,
          userAgent: origin.userAgent,
          ...(codeRunConversationId ? { conversationId: codeRunConversationId } : {}),
          ...(details?.reason ? { reason: details.reason } : {}),
          ...(details?.comment ? { comment: details.comment } : {}),
        });
        const author = pageReaderId();
        return postFeedback({
          ...body,
          ...(author === null ? {} : { written_by: author }),
          metadata: { ...body.metadata, client: origin.client },
        });
      }),
    [codeRunConversationId, message.id, queueRatingRequest],
  );
  const removeResponseRating = useCallback(
    (): Promise<void> =>
      queueRatingRequest(async () =>
        fetch(responseRatingRemovePath(message.id), {
          method: 'DELETE',
          headers: await addCsrfHeaders(),
          credentials: 'include',
        }),
      ),
    [message.id, queueRatingRequest],
  );
  /*
   * One verdict per answer. The persisted reaction on message metadata is the
   * source of truth when the host wires `onReact`; `ratingState` only stands in
   * for hosts that do not. Both sinks are fed from this single control, so an
   * answer never shows two pairs of thumbs and two independent verdicts.
   */
  const responseRating =
    reactionRating(message.metadata?.reaction) ?? (ratingState === 'idle' ? null : ratingState);

  const submitRatingDetails = useCallback(
    async (details: ResponseRatingDetailsInput) => {
      const action = ++latestRatingActionRef.current;
      try {
        await postResponseRating('down', details);
      } catch (error) {
        const saved = savedRatingRef.current;
        if (action === latestRatingActionRef.current && saved !== 'down') {
          setRatingState(saved ?? 'idle');
          if (responseRating !== saved) onReact?.(message.id, saved);
        }
        throw error;
      }
      savedRatingRef.current = 'down';
      if (action !== latestRatingActionRef.current) return;
      setRatingState('down');
      if (responseRating !== 'down') onReact?.(message.id, 'down');
    },
    [message.id, onReact, postResponseRating, responseRating],
  );

  const rateResponse = useCallback(
    (rating: 'up' | 'down') => {
      const next = responseRating === rating ? null : rating;
      const action = ++latestRatingActionRef.current;
      onReact?.(message.id, next);
      setRatingState(next ?? 'idle');
      if (next === 'down') {
        openRatingDraft(message.id);
        setRatingDetailsFocus(true);
      } else {
        closeRatingDraft(message.id);
      }
      void (next ? postResponseRating(next) : removeResponseRating()).then(
        () => {
          savedRatingRef.current = next;
        },
        (error: unknown) => {
          if (action !== latestRatingActionRef.current) return;
          const saved = savedRatingRef.current;
          onReact?.(message.id, saved);
          setRatingState(saved ?? 'idle');
          const failure = responseRatingFailureMessage(
            error,
            next ? RESPONSE_RATING_SEND_FAILED : RESPONSE_RATING_REMOVE_FAILED,
          );
          if (
            next === 'down' &&
            hasResponseRatingDetails(useResponseRatingDraftStore.getState().drafts.get(message.id))
          ) {
            setRatingDraftFailure(message.id, failure);
            return;
          }
          closeRatingDetails();
          showMessageActionFailure(
            message.id,
            t('messageActions.notRated', 'Your rating was not saved'),
            failure,
          );
        },
      );
    },
    [
      closeRatingDetails,
      closeRatingDraft,
      message.id,
      onReact,
      openRatingDraft,
      postResponseRating,
      removeResponseRating,
      responseRating,
      setRatingDraftFailure,
      t,
    ],
  );

  const artifactConversationId = message.sessionId ?? activeConversationId ?? undefined;
  // A Connect or Reconnect press on a tool step's card goes through the same
  // consent dialog as Settings, and names this reply as the one to continue.
  const connectConversationId = artifactConversationId;
  const connectHandler = useMemo<ConnectorConnectHandler>(
    () =>
      replyConnectHandler({
        conversationId: connectConversationId,
        messageId: message.id,
        isLatestTurn,
      }),
    [connectConversationId, isLatestTurn, message.id],
  );

  // Artifact handling
  const existingArtifacts = getMessageArtifacts(message.id);
  const artifactDerivationPolicy = message.metadata?.artifactDerivation;
  const messageCodeBlocks = useMemo(
    () => (isUser ? [] : extractCodeBlocks(message.content)),
    [isUser, message.content],
  );
  const extractedArtifacts = useMemo(() => {
    if (isUser) return [];
    // Pass message context so derived ids are deterministic + cross-surface
    // stable (the shared derivation keys on conversationId:messageId:ordinal).
    const derived = extractArtifacts(
      message.content,
      {
        conversationId: artifactConversationId,
        messageId: message.id,
      },
      messageCodeBlocks,
      artifactDerivationPolicy,
    );
    const document = message.isStreaming
      ? null
      : editableDocumentFromReply(priorUserText, message.content);
    const withDocument =
      document && !derived.some((artifact) => artifact.type === 'document')
        ? [
            ...derived,
            {
              id: computeDerivedArtifactId(
                artifactConversationId,
                `${message.id}:editable-document`,
                0,
              ),
              type: 'document' as const,
              language: 'markdown',
              title: document.title,
              content: document.content,
            },
          ]
        : derived;
    const logo = message.isStreaming
      ? null
      : logoConceptArtifact({
          userText: priorUserText,
          assistant: message.content,
          artifacts: withDocument,
          conversationId: artifactConversationId,
          messageId: message.id,
        });
    if (!logo) return withDocument;
    const existingIndex = withDocument.findIndex((artifact) => artifact.id === logo.id);
    if (existingIndex >= 0) {
      return withDocument.map((artifact, index) =>
        index === existingIndex
          ? {
              ...artifact,
              type: 'html' as const,
              language: 'html',
              title: logo.title,
              content: logo.content,
            }
          : artifact,
      );
    }
    return [
      ...withDocument,
      {
        id: logo.id,
        type: 'html' as const,
        language: 'html',
        title: logo.title,
        content: logo.content,
      },
    ];
  }, [
    message.content,
    isUser,
    artifactConversationId,
    message.id,
    messageCodeBlocks,
    artifactDerivationPolicy,
    message.isStreaming,
    priorUserText,
  ]);
  const legacyDerivedArtifactIds = useMemo(() => {
    if (isUser || artifactDerivationPolicy !== EXPLICIT_ARTIFACT_DERIVATION_POLICY) {
      return new Set<string>();
    }
    return new Set(
      extractArtifacts(
        message.content,
        {
          conversationId: artifactConversationId,
          messageId: message.id,
        },
        messageCodeBlocks,
      ).map((artifact) => artifact.id),
    );
  }, [
    isUser,
    artifactDerivationPolicy,
    message.content,
    artifactConversationId,
    message.id,
    messageCodeBlocks,
  ]);
  const explicitDerivedArtifactIds = useMemo(
    () => new Set(extractedArtifacts.map((artifact) => artifact.id)),
    [extractedArtifacts],
  );
  const openCodeBlockInEditor = useCallback(
    (code: string) => {
      const target = code.trimEnd();
      const block = messageCodeBlocks.find((candidate) => candidate.content.trimEnd() === target);
      if (!block) return;
      const artifact = codeBlockEditorArtifact(
        message.content,
        { conversationId: artifactConversationId, messageId: message.id },
        messageCodeBlocks,
        block.ordinal,
      );
      if (!artifact) return;
      addArtifactForMessage(message.id, artifact, artifactConversationId);
      useArtifactsStore.getState().openArtifactForEditing(artifact.id);
    },
    [addArtifactForMessage, artifactConversationId, message.content, message.id, messageCodeBlocks],
  );
  const visibleExistingArtifacts = useMemo(
    () =>
      existingArtifacts.filter(
        (artifact) =>
          !legacyDerivedArtifactIds.has(artifact.id) || explicitDerivedArtifactIds.has(artifact.id),
      ),
    [existingArtifacts, legacyDerivedArtifactIds, explicitDerivedArtifactIds],
  );

  // Live artifact streaming (Claude parity): while this assistant message is
  // still streaming and its buffer ends in an UNCLOSED renderable fence, parse
  // the partial block on every chunk. The sync hook mirrors it into the
  // ephemeral streaming-artifact store (auto-opening the Artifacts panel) so
  // the panel shows the file being written line-by-line instead of nothing.
  // Once the closing fence arrives, extractArtifacts sees the completed block,
  // the persisted artifact lands under the SAME deterministic id, and the
  // streaming overlay clears, a seamless handoff to the Preview tab.
  // Computed WITHOUT the streaming guard. Gating it on `message.isStreaming`
  // threw away the one fact that separates a turn that finished from a turn
  // that was stopped: whether the trailing fence ever closed. The sync hook
  // publishes only while streaming, and reads the same block afterwards to
  // decide whether anything was left half-written.
  const trailingArtifactBlock = useMemo(() => {
    if (isUser) return null;
    const block = extractTrailingUnclosedBlock(message.content, messageCodeBlocks);
    if (!block) return null;
    if (isInlineVisualizationFence(block.language, block.content)) return null;
    const renderable =
      artifactDerivationPolicy === EXPLICIT_ARTIFACT_DERIVATION_POLICY
        ? isExplicitlyRenderableArtifact(block.language, block.content)
        : isRenderableArtifact(block.language, block.content);
    if (!renderable) return null;
    return block;
  }, [isUser, message.content, messageCodeBlocks, artifactDerivationPolicy]);

  // What the transcript hides while it is being written: only meaningful for a
  // turn that is actually streaming.
  const streamingBlock = message.isStreaming ? trailingArtifactBlock : null;

  const settledPartial =
    !isUser &&
    !message.isStreaming &&
    !awaitingApproval &&
    (message.metadata?.finishReason === 'stopped' ||
      (message.metadata as { truncated?: unknown } | undefined)?.truncated === true);

  useStreamingArtifactSync({
    messageId: message.id,
    conversationId: artifactConversationId,
    isStreaming: Boolean(message.isStreaming),
    block: trailingArtifactBlock,
    settledPartial,
  });

  const unfinishedArtifactId = useMemo(
    () =>
      settledPartial && trailingArtifactBlock
        ? computeDerivedArtifactId(
            artifactConversationId,
            message.id,
            trailingArtifactBlock.ordinal,
          )
        : null,
    [settledPartial, trailingArtifactBlock, artifactConversationId, message.id],
  );

  // ── Tool/provider-generated files (`x_generated_files` → metadata) ────────
  // Bytes live behind the authenticated same-origin /api/files/{id} route.
  // Rendering reuses EXISTING components per kind: images → attachment
  // thumbnail + ImageLightbox; pdf → ArtifactPreview's gated PDF viewer;
  // csv → SpreadsheetArtifact (content fetched below); rest → download chip.
  const generatedFiles = useMemo<GeneratedFileMetadataEntry[]>(
    () => (isUser ? [] : (message.metadata?.generatedFiles ?? [])),
    [isUser, message.metadata?.generatedFiles],
  );
  const generatedImageOutputs = useMemo(
    () => groupGeneratedImageOutputs(generatedFiles),
    [generatedFiles],
  );
  const inlineGeneratedImageIds = useMemo(() => {
    if (!generatedFiles.some((file) => file.kind === 'image')) return new Set<string>();
    const sources = new Set(collectInlineImageSources(message.content));
    if (message.metadata?.toolType === 'image-generation' && message.metadata.imageUrl) {
      const key = imageResourceKey(message.metadata.imageUrl);
      if (key) sources.add(key);
    }
    return new Set(
      generatedFiles
        .filter((file) => file.kind === 'image' && sources.has(imageResourceKey(file.uri)))
        .map((file) => file.id),
    );
  }, [generatedFiles, message.content, message.metadata?.toolType, message.metadata?.imageUrl]);
  const duplicateGeneratedImageIds = useMemo(
    () => new Set(generatedImageOutputs.aliases.map((file) => file.id)),
    [generatedImageOutputs],
  );

  // Fetched source text per generated-file id; 'error' → honest chip fallback.
  // The same authenticated byte route powers HTML/code/text artifacts and CSV.
  // A failed load is a distinct shape, not a magic content string: `string |
  // 'error'` collapses to `string`, so a generated file whose text happened to
  // be "error" was silently dropped instead of rendered.
  const [generatedTextContent, setGeneratedTextContent] = useState<
    Record<string, string | { failed: true }>
  >({});
  useEffect(() => {
    const pending = generatedFiles.filter(
      (f) =>
        isGeneratedTextArtifact(f) &&
        f.byteCount <= MAX_INLINE_GENERATED_TEXT_BYTES &&
        generatedTextContent[f.id] === undefined,
    );
    if (pending.length === 0) return;
    let cancelled = false;
    for (const file of pending) {
      const path = inAppPath(file.uri);
      (path
        ? fetch(path, { credentials: 'same-origin' }).then((res) =>
            res.ok ? res.text() : Promise.reject(new Error(`HTTP ${res.status}`)),
          )
        : Promise.reject(new Error(GENERATED_FILE_NOT_IN_APP))
      )
        .then((text) => {
          if (!cancelled) setGeneratedTextContent((prev) => ({ ...prev, [file.id]: text }));
        })
        .catch(() => {
          if (!cancelled)
            setGeneratedTextContent((prev) => ({ ...prev, [file.id]: { failed: true } }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [generatedFiles, generatedTextContent]);

  const [officePreviews, setOfficePreviews] = useState<
    Record<string, string | { failed: true; tooLarge: boolean }>
  >({});
  useEffect(() => {
    const pending = generatedFiles.filter(
      (f) =>
        (f.kind === 'pptx' || f.kind === 'xlsx') &&
        f.byteCount <= MAX_INLINE_GENERATED_TEXT_BYTES &&
        officePreviews[f.id] === undefined,
    );
    if (pending.length === 0) return;
    let cancelled = false;
    for (const file of pending) {
      const path = inAppPath(file.uri);
      (!path
        ? Promise.reject(new Error(GENERATED_FILE_NOT_IN_APP))
        : file.kind === 'pptx'
          ? fetch(path, { credentials: 'same-origin' })
              .then((res) =>
                res.ok ? res.arrayBuffer() : Promise.reject(new Error(`HTTP ${res.status}`)),
              )
              .then(pptxToSlidesMarkdown)
          : loadWorkbookSheets(path).then((sheets) => sheets[0]?.csv ?? '')
      )
        .then((preview) => {
          if (!cancelled) setOfficePreviews((prev) => ({ ...prev, [file.id]: preview }));
        })
        .catch((error: unknown) => {
          if (!cancelled)
            setOfficePreviews((prev) => ({
              ...prev,
              [file.id]: {
                failed: true,
                tooLarge:
                  error instanceof WorkbookPreviewLimitError ||
                  error instanceof PresentationPreviewLimitError,
              },
            }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [generatedFiles, officePreviews]);

  const trustBoundary = useMemo(
    () => messageTrustBoundary(message.metadata, message.model, activeConversationModel),
    [message.metadata, message.model, activeConversationModel],
  );

  const toGeneratedFile = useCallback(
    (f: GeneratedFileMetadataEntry): GeneratedFile => ({
      id: f.id,
      computeSessionId: `generated-${message.id}`,
      ownerUserId: '',
      sourceSurface: 'web',
      privacyMode: trustBoundary.privacyMode,
      providerMode: trustBoundary.providerMode,
      kind: (f.kind || 'other') as GeneratedFile['kind'],
      fileName: f.fileName,
      mimeType: f.mimeType,
      uri: f.uri,
      byteCount: f.byteCount,
      checksumSha256: f.checksumSha256 ?? '',
      previewDerivatives: [],
      createdAt: message.timestamp.toISOString(),
    }),
    [message.id, message.timestamp, trustBoundary],
  );

  // Built once per file, outside the store-fed merge below: the artifacts
  // store compares generatedFile by identity, so a record rebuilt on each
  // merge would upsert again on every render.
  const generatedFileRecords = useMemo(
    () => new Map(generatedFiles.map((f) => [f.id, toGeneratedFile(f)])),
    [generatedFiles, toGeneratedFile],
  );

  const generatedFileArtifacts = useMemo<ArtifactData[]>(() => {
    if (isUser) return [];
    const out: ArtifactData[] = [];

    // A completed image-generation turn historically rendered only inside the
    // transcript. Project it into the same durable artifact store as code and
    // files so opening the panel (including after a reload) shows the output.
    const generatedImageUrl =
      message.metadata?.toolType === 'image-generation' &&
      typeof message.metadata.imageUrl === 'string'
        ? message.metadata.imageUrl.trim()
        : '';
    if (generatedImageUrl) {
      out.push({
        id: `generated-image-${message.id}`,
        type: 'image',
        language: 'png',
        title: generatedImageArtifactTitle(message.metadata?.imageGenPrompt),
        content: generatedImageUrl,
      });
    }

    // Renderable generated files → existing artifact renderers. Images remain
    // in the attachment grid for their transcript thumbnail, and are ALSO
    // addressable in the artifact panel.
    for (const f of generatedFiles) {
      if (f.kind === 'image') {
        if (duplicateGeneratedImageIds.has(f.id)) continue;
        out.push({
          id: generatedFileArtifactId(f.id),
          type: 'image',
          language: generatedFileLanguage(f),
          title: f.fileName,
          content: f.uri,
          generatedFile: generatedFileRecords.get(f.id),
        });
      } else if (f.kind === 'pdf') {
        out.push({
          id: generatedFileArtifactId(f.id),
          type: 'document',
          language: 'pdf',
          title: f.fileName,
          content: '',
          generatedFile: generatedFileRecords.get(f.id),
        });
      } else if (f.kind === 'docx') {
        out.push({
          id: generatedFileArtifactId(f.id),
          type: 'document',
          language: 'docx',
          title: f.fileName,
          content: f.uri,
          generatedFile: generatedFileRecords.get(f.id),
        });
      } else if (f.kind === 'pptx') {
        const preview = officePreviews[f.id];
        // Added once the slides are read (or reading failed, so rendered page
        // previews can still show): the artifact store keeps the first content
        // it is given, and an empty deck saved while the bytes load stays empty.
        if (preview === undefined && f.byteCount <= MAX_INLINE_GENERATED_TEXT_BYTES) continue;
        out.push({
          id: generatedFileArtifactId(f.id),
          type: 'presentation',
          language: 'markdown',
          title: f.fileName,
          content: typeof preview === 'string' ? preview : '',
          generatedFile: generatedFileRecords.get(f.id),
        });
      } else if (f.kind === 'xlsx') {
        const preview = officePreviews[f.id];
        if (typeof preview === 'string' && preview) {
          out.push({
            id: generatedFileArtifactId(f.id),
            type: 'spreadsheet',
            language: 'csv',
            title: f.fileName,
            content: preview,
            generatedFile: generatedFileRecords.get(f.id),
          });
        }
      } else if (isGeneratedTextArtifact(f)) {
        const source = generatedTextContent[f.id];
        if (typeof source === 'string') {
          const language = generatedFileLanguage(f);
          out.push({
            id: generatedFileArtifactId(f.id),
            type: generatedFileArtifactType(f),
            language,
            title: f.fileName,
            content: source,
            generatedFile: generatedFileRecords.get(f.id),
          });
        }
      }
    }

    const { computeSession, generatedFile, artifactManifest, documentData } =
      message.metadata ?? {};
    if (!computeSession && !generatedFile && !artifactManifest) return out;

    return [
      ...out,
      {
        id: artifactManifest?.artifactId ?? generatedFile?.id ?? `generated-file-${message.id}`,
        type: 'document',
        language: generatedFile?.kind ?? 'document',
        title:
          artifactManifest?.title ??
          generatedFile?.fileName ??
          documentData?.title ??
          'Generated file',
        content: documentData?.content ?? message.content,
        computeSession,
        generatedFile,
        artifactManifest,
        // No synthesised `versions` entry: a generated file has exactly one
        // revision here, and inventing a one-item history only ever produced a
        // "v1" label. Real history comes from the artifacts store.
      },
    ];
  }, [
    isUser,
    message.content,
    message.id,
    message.metadata,
    generatedFiles,
    generatedTextContent,
    officePreviews,
    generatedFileRecords,
    duplicateGeneratedImageIds,
  ]);

  const artifacts = useMemo(() => {
    const baseArtifacts =
      visibleExistingArtifacts.length > 0 ? visibleExistingArtifacts : extractedArtifacts;
    // Dedupe by id: the upsert effect below writes generated-file artifacts
    // into the artifacts store, so on the next render they ALSO arrive via
    // existingArtifacts, without this they would render twice. Persisted
    // SharedArtifacts intentionally omit web-only generated-file provenance,
    // so a reload must also enrich the matching persisted entry with the
    // freshly reconstructed side-map fields instead of discarding them.
    const duplicateImageArtifactSources = new Map(
      generatedImageOutputs.aliases.map((file) => [generatedFileArtifactId(file.id), file.uri]),
    );
    const merged = baseArtifacts.filter(
      (artifact) =>
        artifact.type !== 'image' ||
        duplicateImageArtifactSources.get(artifact.id) !== artifact.content,
    );
    for (const artifact of generatedFileArtifacts) {
      const existingIndex = merged.findIndex((existing) => existing.id === artifact.id);
      if (existingIndex === -1) {
        merged.push(artifact);
        continue;
      }
      const existing = merged[existingIndex];
      if (!existing) continue;
      merged[existingIndex] = {
        ...existing,
        computeSession: artifact.computeSession ?? existing.computeSession,
        generatedFile: artifact.generatedFile ?? existing.generatedFile,
        artifactManifest: artifact.artifactManifest ?? existing.artifactManifest,
      };
    }
    for (const [fileId, generatedFile] of generatedFileRecords) {
      const savedIndex = merged.findIndex(
        (existing) => existing.id === generatedFileArtifactId(fileId),
      );
      const saved = merged[savedIndex];
      if (saved && !saved.generatedFile) merged[savedIndex] = { ...saved, generatedFile };
    }
    for (const promoted of extractedArtifacts) {
      const index = merged.findIndex((existing) => existing.id === promoted.id);
      if (index === -1) {
        if (promoted.type === 'document' || promoted.type === 'html') merged.push(promoted);
        continue;
      }
      const existing = merged[index];
      if (
        existing?.interrupted &&
        promoted.content !== existing.content &&
        promoted.content.startsWith(existing.content.trimEnd()) &&
        useArtifactsStore.getState().getArtifactVersions(existing.id).length <= 1
      ) {
        merged[index] = {
          ...existing,
          content: promoted.content,
          title:
            existing.title === INTERRUPTED_ARTIFACT_TITLE
              ? (promoted.title ?? existing.title)
              : existing.title,
          interrupted: false,
        };
        continue;
      }
      if (
        existing &&
        promoted.type === 'html' &&
        promoted.content.includes('<svg') &&
        !existing.content.includes('<svg') &&
        !useArtifactsStore.getState().holdsSavedChange(existing.id)
      ) {
        merged[index] = { ...existing, content: promoted.content, title: promoted.title };
      }
    }
    if (unfinishedArtifactId === null || !trailingArtifactBlock) return merged;
    return merged.map((artifact) =>
      artifact.id === unfinishedArtifactId &&
      !artifact.interrupted &&
      isUneditedPartial(
        artifact.content,
        useArtifactsStore.getState().getArtifactVersions(artifact.id).length,
        trailingArtifactBlock.content,
      )
        ? { ...artifact, interrupted: true }
        : artifact,
    );
  }, [
    unfinishedArtifactId,
    trailingArtifactBlock,
    visibleExistingArtifacts,
    extractedArtifacts,
    generatedFileArtifacts,
    generatedFileRecords,
    generatedImageOutputs.aliases,
  ]);

  // Generated files rendered through the EXISTING attachment grid: images get
  // the thumbnail + ImageLightbox path; descriptors without a successfully
  // constructed workbench artifact remain honest download chips.
  const unprojectedGeneratedFiles = useMemo<GeneratedFileMetadataEntry[]>(() => {
    const artifactFileIds = new Set(
      artifacts
        .map((artifact) => artifact.generatedFile?.id)
        .filter((id): id is string => Boolean(id)),
    );
    return generatedFiles.filter((file) => {
      if (
        file.kind === 'image' &&
        (duplicateGeneratedImageIds.has(file.id) || inlineGeneratedImageIds.has(file.id))
      ) {
        return false;
      }
      return file.kind === 'image' || !artifactFileIds.has(file.id);
    });
  }, [generatedFiles, artifacts, duplicateGeneratedImageIds, inlineGeneratedImageIds]);

  const generatedFileAttachments = useMemo<Attachment[]>(
    () =>
      unprojectedGeneratedFiles
        .filter((file) => file.kind === 'image')
        .map((f) => ({
          id: generatedFileArtifactId(f.id),
          name: f.fileName,
          type: f.mimeType,
          size: f.byteCount,
          url: f.uri,
        })),
    [unprojectedGeneratedFiles],
  );

  const deliverables = useMemo<GeneratedFileMetadataEntry[]>(() => {
    const unprojectedIds = new Set(
      unprojectedGeneratedFiles.filter((file) => file.kind !== 'image').map((file) => file.id),
    );
    return generatedFiles.filter((file) =>
      file.kind === 'image'
        ? duplicateGeneratedImageIds.has(file.id) || inlineGeneratedImageIds.has(file.id)
        : unprojectedIds.has(file.id),
    );
  }, [
    unprojectedGeneratedFiles,
    generatedFiles,
    duplicateGeneratedImageIds,
    inlineGeneratedImageIds,
  ]);

  const displayAttachments = useMemo<Attachment[]>(
    () => [...(message.attachments ?? []), ...generatedFileAttachments],
    [message.attachments, generatedFileAttachments],
  );
  // The image set the lightbox pages through. Attachments that failed to load
  // are excluded deliberately: they render as a labelled chip rather than a
  // thumbnail, so including them would put an un-openable slot in the carousel
  // between two working images. `id` is carried so the clicked attachment can
  // be located without depending on position in `displayAttachments`.
  const lightboxImages = useMemo(
    () =>
      displayAttachments.flatMap((attachment) => {
        const src = messageMediaTarget(attachment.url);
        if (
          !src ||
          !attachment.type.startsWith('image/') ||
          brokenAttachmentIds.has(attachment.id)
        ) {
          return [];
        }
        return [
          { id: attachment.id, src, alt: attachment.name, downloadFilename: attachment.name },
        ];
      }),
    [displayAttachments, brokenAttachmentIds],
  );
  const videoTarget = message.metadata?.videoUrl
    ? messageMediaTarget(message.metadata.videoUrl)
    : null;
  // Generated images already have a purpose-built transcript card/thumbnail.
  // Keep their artifact projection panel-only so the message does not render a
  // second, visually redundant "Open artifact" card beneath the same image.
  const inlineArtifacts = useMemo(
    () =>
      artifacts.filter(
        (artifact) =>
          artifact.type !== 'image' &&
          !(
            isInlineVisualizationFence(artifact.language, artifact.content) &&
            messageCodeBlocks.some(
              (block) =>
                block.language.toLowerCase() === artifact.language?.toLowerCase() &&
                block.content.trim() === artifact.content.trim(),
            )
          ),
      ),
    [artifacts, messageCodeBlocks],
  );
  const createdArtifacts = useMemo(
    () => inlineArtifacts.filter((artifact) => !artifact.generatedFile && !artifact.interrupted),
    [inlineArtifacts],
  );
  const hasInterruptedArtifact = useMemo(
    () => inlineArtifacts.some((artifact) => artifact.interrupted === true),
    [inlineArtifacts],
  );
  const handleRegenerateInterruptedArtifact = useCallback(() => {
    if (awaitingApproval) return;
    onRegenerate?.(message.id);
  }, [awaitingApproval, onRegenerate, message.id]);

  useEffect(() => {
    if (artifactDerivationPolicy !== EXPLICIT_ARTIFACT_DERIVATION_POLICY) return;
    for (const artifact of existingArtifacts) {
      if (
        legacyDerivedArtifactIds.has(artifact.id) &&
        !explicitDerivedArtifactIds.has(artifact.id)
      ) {
        removeArtifact(artifact.id);
      }
    }
  }, [
    artifactDerivationPolicy,
    existingArtifacts,
    legacyDerivedArtifactIds,
    explicitDerivedArtifactIds,
    removeArtifact,
  ]);

  useEffect(() => {
    if (isUser || visibleExistingArtifacts.length > 0 || extractedArtifacts.length === 0) return;
    extractedArtifacts.forEach((artifact) =>
      addArtifactForMessage(message.id, artifact, artifactConversationId),
    );
  }, [
    message.id,
    artifactConversationId,
    isUser,
    visibleExistingArtifacts.length,
    extractedArtifacts,
    addArtifactForMessage,
  ]);

  useEffect(() => {
    if (isUser || message.isStreaming) return;
    for (const artifact of extractedArtifacts) {
      if (artifact.type !== 'document' && artifact.type !== 'html') continue;
      const stored = getMessageArtifacts(message.id).find((item) => item.id === artifact.id);
      if (!stored) {
        addArtifactForMessage(message.id, artifact, artifactConversationId);
        continue;
      }
      if (
        artifact.type === 'html' &&
        artifact.content.includes('<svg') &&
        !stored.content.includes('<svg') &&
        !useArtifactsStore.getState().holdsSavedChange(stored.id)
      ) {
        upsertArtifact({
          ...stored,
          content: artifact.content,
          title: artifact.title ?? stored.title,
          type: 'html',
          language: 'html',
        });
      }
    }
  }, [
    addArtifactForMessage,
    artifactConversationId,
    extractedArtifacts,
    getMessageArtifacts,
    isUser,
    message.id,
    message.isStreaming,
    upsertArtifact,
  ]);

  useEffect(() => {
    if (isUser || artifacts.length === 0) return;
    for (const artifact of artifacts) {
      upsertArtifact({
        ...artifact,
        title: artifact.title || 'Untitled',
        language: artifact.language || artifact.type,
        messageId: message.id,
        conversationId: artifactConversationId,
      });
    }
  }, [artifacts, isUser, message.id, artifactConversationId, upsertArtifact]);

  // A document, spreadsheet or deck this reply makes opens beside the chat as it
  // arrives, as a streamed artifact does. Once per file, only in the session that
  // watched the reply run (reopening an old chat never opens it), and never on a
  // phone, where the panel would cover the thread.
  const watchedLiveRef = useRef(false);
  if (message.isStreaming) watchedLiveRef.current = true;
  useEffect(() => {
    if (isUser || !watchedLiveRef.current) return;
    const fresh = generatedFileArtifacts.filter(
      (artifact) =>
        AUTO_OPEN_GENERATED_TYPES.has(artifact.type) && !autoOpenedGeneratedFiles.has(artifact.id),
    );
    const newest = fresh[fresh.length - 1];
    if (!newest) return;
    for (const artifact of fresh) autoOpenedGeneratedFiles.add(artifact.id);
    const store = useArtifactsStore.getState();
    store.selectArtifact(newest.id);
    store.autoOpenPanel();
  }, [generatedFileArtifacts, isUser]);

  const metadataSearchResults = message.metadata?.searchResults;
  const metadataCitations = message.metadata?.citations;
  const metadataCitationOffsets = message.metadata?.citationOffsets;
  const { searchSources, searchQuery, citationsByMarker } = useMemo(
    () =>
      isUser
        ? {
            searchSources: [] as ResearchSource[],
            searchQuery: undefined,
            citationsByMarker: [] as ResearchSource[],
          }
        : collectMessageResearchSources(
            {
              searchResults: metadataSearchResults,
              citations: metadataCitations,
              citationOffsets: metadataCitationOffsets,
            },
            message.content,
          ),
    [isUser, metadataSearchResults, metadataCitations, metadataCitationOffsets, message.content],
  );
  const trustedImageUrls = useMemo(
    () => [...searchSources, ...citationsByMarker].map((source) => source.url),
    [searchSources, citationsByMarker],
  );

  const media = mediaTurn(message);
  const turnFailed = !isUser && isFailedSend(message);
  // A failed turn states its reason on its own row whether or not it is the
  // latest; only the latest also offers Retry, which the list passes in.
  const failureReason =
    turnFailureReason ??
    (isUser || message.isStreaming
      ? undefined
      : hasStreamError({ metadata: message.metadata })
        ? (getStreamErrorMessage(message) ?? undefined)
        : turnRowOwnsFailure(message)
          ? turnFailureRowReason(message)
          : undefined);
  // What a council's message says without an answer is for apps that cannot show the council itself.
  const storedProse = message.metadata?.council
    ? councilAnswerIn(message.content)
    : mediaTurnProse(message);
  const proseContent = turnFailed ? splitAssistantErrorContent(storedProse).answer : storedProse;
  const toolTextOffsets = message.metadata?.toolTextOffsets;
  const providerToolTextOffsets = message.metadata?.providerToolTextOffsets;
  const councilStart = useCouncilStartStore((state) => state.starts[message.id]);
  const councilUnknown =
    councilStart?.unanswered || councilStart?.stopped ? councilStart : undefined;
  const showsEarlierAnswer = useCouncilKeepsEarlierAnswer(message.metadata?.council?.runId ?? null);
  const toolStepSplit = useMemo(
    () =>
      isUser
        ? { notes: [] as readonly string[], answer: proseContent }
        : splitToolStepNotes(proseContent, toolTextOffsets, providerToolTextOffsets),
    [isUser, proseContent, toolTextOffsets, providerToolTextOffsets],
  );
  const videoFrame =
    media?.category === 'video' && hasKnownMediaFrame(media.aspectRatio)
      ? mediaFrameStyle(media.frame, media.aspectRatio)
      : undefined;

  // A failure cuts an answer where a Stop would, so its open last block is closed the same way.
  const finishedAnswer = hasStreamError({ metadata: message.metadata })
    ? 'stopped'
    : finishedAnswerFor(message.metadata?.finishReason);
  const { cleanedContent, leadProse, trailingProse, canLinkNumericCitations } = useMemo(() => {
    // While an artifact block streams, the growing raw fence stays out of the
    // chat body (the "Creating" row stands in for it), mirroring how completed
    // artifact blocks are stripped below. Prose the model wrote after its last
    // artifact is kept apart so it renders under the artifact, where it was.
    // A turn that ended with its last artifact fence still open (Stop, a
    // dropped stream, or a reload of either) keeps that fragment out of the
    // body too: the artifact card already stands for it, and showing the raw
    // source beside the card read as a broken answer. Both cases cut the
    // answer, not the raw content: text written before a tool step already
    // shows as a step note, and the raw content would show it a second time.
    const base = streamingBlock
      ? proseBeforeOpenBlock(toolStepSplit.answer, message.content, streamingBlock.startIndex)
      : trailingArtifactBlock
        ? withoutTrailingBlock(
            toolStepSplit.answer,
            message.content,
            trailingArtifactBlock.startIndex,
          )
        : toolStepSplit.answer;
    const split =
      artifacts.length === 0 || streamingBlock || inlineArtifacts.length === 0
        ? null
        : splitProseAroundArtifacts(base, artifacts, artifactDerivationPolicy);
    const stripped =
      artifacts.length === 0
        ? base
        : split?.after
          ? `${split.before}\n\n${ARTIFACT_PROSE_SLOT}\n\n${split.after}`
          : removeArtifactBlocks(base, artifacts, artifactDerivationPolicy);
    const reconciled = isUser
      ? { markdown: stripped, canLinkNumericCitations: true }
      : reconcileCitationMarkersFromSourceList(stripped, citationsByMarker);
    const withoutDuplicateSources = withoutDuplicateSourceList(reconciled.markdown, {
      hasSources: Boolean(message.metadata?.research) || searchSources.length > 0,
      sourceListAsked: message.metadata?.sourceListAskedInText === true,
    });
    const withoutCitationTail = isUser
      ? withoutDuplicateSources
      : stripTrailingCitationOnlyBlock(withoutDuplicateSources);
    const withoutStepMarkers = isUser
      ? withoutCitationTail
      : stripAgiWorkStepMarkers(withoutCitationTail, message.metadata?.agiWorkPlan);
    // Settled replies only, so the layout does not switch while the text streams.
    const withEmailCard =
      isUser || message.isStreaming
        ? withoutStepMarkers
        : promoteProseEmailDraft(withoutStepMarkers);
    const settled = closeUnterminatedFence(withEmailCard);
    const closed = isUser
      ? settled
      : placeWebImageRows(settled, message.metadata?.interactiveCards ?? []);
    const slotAt = closed.indexOf(ARTIFACT_PROSE_SLOT);
    if (slotAt === -1) {
      return {
        cleanedContent: closed,
        leadProse: closed,
        trailingProse: '',
        canLinkNumericCitations: reconciled.canLinkNumericCitations,
      };
    }
    const lead = closed.slice(0, slotAt).trimEnd();
    const trail = closed.slice(slotAt + ARTIFACT_PROSE_SLOT.length).trim();
    return {
      cleanedContent: trail ? `${lead}\n\n${trail}` : lead,
      leadProse: lead,
      trailingProse: trail,
      canLinkNumericCitations: reconciled.canLinkNumericCitations,
    };
  }, [
    message.content,
    toolStepSplit,
    artifacts,
    inlineArtifacts.length,
    streamingBlock,
    trailingArtifactBlock,
    artifactDerivationPolicy,
    message.metadata?.research,
    isUser,
    searchSources.length,
    citationsByMarker,
    message.metadata?.agiWorkPlan,
    message.metadata?.interactiveCards,
    message.metadata?.sourceListAskedInText,
    message.isStreaming,
  ]);
  const handleFenceEdit = useMemo(
    () =>
      !isUser && onFenceEdit
        ? (edit: AssistantFenceEdit) => onFenceEdit(message.id, edit)
        : undefined,
    [isUser, onFenceEdit, message.id],
  );
  const trailingFenceIndexOffset = useMemo(
    () => (trailingProse ? countEditableAssistantFences(leadProse) : 0),
    [leadProse, trailingProse],
  );

  const interactiveCards = useMemo(
    () =>
      interactiveCardsForTurn(message.metadata?.interactiveCards ?? [], Boolean(turnFailureReason)),
    [message.metadata?.interactiveCards, turnFailureReason],
  );
  const inlineToolImages = useMemo(() => {
    const images = new Map<string, { cardId: string; assetId: string; body: ImageCardBody }>();
    if (!interactiveCards.some((card) => card.recognized && card.kind === 'image.v1'))
      return images;
    const sources = collectInlineImageSources(cleanedContent, 'gallery');
    for (const card of interactiveCards) {
      if (!card.recognized || card.kind !== 'image.v1') continue;
      for (const image of card.body.images) {
        const key = imageResourceKey(image.url);
        if (key && sources.has(key))
          images.set(key, {
            cardId: card.cardId,
            assetId: image.assetId,
            body: { ...card.body, images: [image] },
          });
      }
    }
    return images;
  }, [interactiveCards, cleanedContent]);
  const placedWebImageRows = useMemo(() => {
    const rows = new Map<string, WebImagesCardBody>();
    const showsResearchSummary =
      !message.isStreaming && message.metadata?.research?.phase === 'complete';
    if (
      showsResearchSummary ||
      !interactiveCards.some((card) => card.recognized && card.kind === 'web-images.v1')
    )
      return rows;
    const sources = [...collectInlineImageSources(cleanedContent)];
    for (const card of interactiveCards) {
      if (!card.recognized || card.kind !== 'web-images.v1') continue;
      if (sources.some((src) => webImageRowMatches(card.body, src)))
        rows.set(card.cardId, card.body);
    }
    return rows;
  }, [interactiveCards, cleanedContent, message.isStreaming, message.metadata?.research?.phase]);
  const renderInlineToolImage = useCallback<AnswerImageRenderer>(
    ({ src }) => {
      const image = inlineToolImages.get(imageResourceKey(src));
      if (image) {
        return (
          <div data-image-tool-card={image.cardId} data-image-asset={image.assetId}>
            <ImageToolCard body={image.body} />
          </div>
        );
      }
      for (const [cardId, body] of placedWebImageRows) {
        if (webImageRowMatches(body, src)) {
          return (
            <div data-web-images-card={cardId}>
              <WebImageStrip body={body} />
            </div>
          );
        }
      }
      return undefined;
    },
    [inlineToolImages, placedWebImageRows],
  );
  const separateInteractiveCards = useMemo(
    () =>
      interactiveCards.flatMap((card): InteractiveCard[] => {
        if (card.recognized && card.kind === 'web-images.v1') {
          return placedWebImageRows.has(card.cardId) ? [] : [card];
        }
        if (!card.recognized || card.kind !== 'image.v1') return [card];
        const images = card.body.images.filter(
          (image) => !inlineToolImages.has(imageResourceKey(image.url)),
        );
        return images.length === card.body.images.length
          ? [card]
          : images.length
            ? [{ ...card, body: { ...card.body, images } }]
            : [];
      }),
    [interactiveCards, inlineToolImages, placedWebImageRows],
  );
  const interactiveCardTextOffsets = message.metadata?.interactiveCardTextOffsets;
  // A news question shows its dated results as story cards, once the reply settles.
  const newsStories = useMemo(
    () =>
      isUser || message.isStreaming || !hasNewsIntent(priorUserText)
        ? []
        : selectNewsStories(searchSources),
    [isUser, message.isStreaming, priorUserText, searchSources],
  );
  const leadingInteractiveCards = useMemo(
    () =>
      separateInteractiveCards.filter((card) => cardLeadsProse(card, interactiveCardTextOffsets)),
    [separateInteractiveCards, interactiveCardTextOffsets],
  );
  const trailingInteractiveCards = useMemo(
    () =>
      separateInteractiveCards.filter((card) => !cardLeadsProse(card, interactiveCardTextOffsets)),
    [separateInteractiveCards, interactiveCardTextOffsets],
  );

  /**
   * Rich format cards (recipe / comparison / steps / calculation) for assistant
   * prose that has a clear structure.
   *
   * Deliberately NOT computed while streaming. The detector reads structural
   * signals, an "## Ingredients" heading, three "Step N:" markers, and a
   * partial answer crosses those thresholds at arbitrary moments, so running
   * it per token would flip the layout between prose and card mid-render. It
   * settles once, when the text is final.
   *
   * `MessageFormatCard` keeps the original markdown one click away, so a
   * mis-detection or a lossy parser costs a toggle rather than the answer.
   */
  const formatCardType = useMemo(() => {
    if (isUser || message.isStreaming) return null;
    return answerFormatCardType(
      cleanedContent,
      interactiveCards?.map((card) => card.kind),
    );
  }, [isUser, message.isStreaming, cleanedContent, interactiveCards]);

  /**
   * A finished assistant turn that rendered NOTHING.
   *
   * Observed live in Work: the model ran for 26s, the activity trail said
   * "Prepared the response → Done", `finishReason` was `stop`, and the turn
   * persisted the zero-width-space empty-content placeholder, so the transcript showed
   * a header, a model label and an action bar with no answer between them. The
   * user is given no way to tell "the model returned nothing" apart from "the
   * app lost my response", and in a recorded demo it simply looks broken.
   *
   * The empty placeholder is legitimate for turns whose OUTPUT is not text (a
   * generated image, a video, an artifact, a file), so every one of those
   * renderers is excluded below, this fires only when the turn truly has
   * nothing to show. Retry already lives in the action bar underneath.
   */
  const producedNoVisibleOutput = useMemo(() => {
    if (isUser || message.isStreaming || awaitingApproval) return false;
    if (message.metadata?.finishReason === 'stopped') return false;
    // A turn holding an approval has not finished, and Regenerate is the wrong
    // instruction for it: it abandons the decision and repeats the same stop.
    // Observed live on a project turn whose header read "Approvals (1 pending)"
    // and whose activity row carried Approve and Reject, under this notice.
    if (hasOpenApprovalDecision(message.metadata?.agentActivity)) return false;
    if (asksForInput || leftAtDevice) return false;
    if (hasStreamError({ metadata: message.metadata })) return false;
    if (turnFailed) return false;
    // The persisted "no text" placeholder is a zero-width space, not "". Written
    // as escapes: the literal characters are invisible in review and in a diff,
    // so a stray edit could silently delete one and quietly break the check.
    if (cleanedContent.replace(/[\u200B\uFEFF]/g, '').trim().length > 0) return false;
    if (displayAttachments.length > 0 || deliverables.length > 0 || artifacts.length > 0)
      return false;
    if (streamingBlock) return false;
    const meta = message.metadata;
    if (!meta) return true;
    if (rendersResearchPlan(meta.research)) return false;
    return !(
      meta.imageUrl ||
      meta.imageData ||
      meta.videoUrl ||
      meta.videoStatus ||
      meta.documentData ||
      meta.generatedFile ||
      meta.artifactManifest ||
      meta.computeSession ||
      meta.codeExecutionResult ||
      meta.isExecutingCode ||
      meta.interactiveCards?.length ||
      meta.paywall ||
      meta.council ||
      hasWebSearchSources(meta.searchResults) ||
      meta.toolType === 'image-generation' ||
      meta.toolType === 'video-generation'
    );
  }, [
    isUser,
    awaitingApproval,
    asksForInput,
    leftAtDevice,
    message.isStreaming,
    message.metadata,
    turnFailed,
    cleanedContent,
    displayAttachments.length,
    deliverables.length,
    artifacts.length,
    streamingBlock,
  ]);

  const handleCopy = useCallback(async () => {
    const copiedText = await copyTextToClipboard(
      isUser ? message.content : richBlocksAsPlainText(message.content),
    );
    if (!copiedText || !copyFeedbackMounted.current) return;
    setCopied(true);
    toastCopied();
    if (copyFeedbackTimer.current !== null) clearTimeout(copyFeedbackTimer.current);
    copyFeedbackTimer.current = setTimeout(() => {
      copyFeedbackTimer.current = null;
      if (copyFeedbackMounted.current) setCopied(false);
    }, 2000);
  }, [isUser, message.content]);

  // Hands the answer's text to the system share sheet; it makes no link. Where
  // the browser has no share sheet the item is not offered, because Copy
  // already does the only thing left.
  const canShareAnswerText =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const handleShareText = useCallback(async () => {
    if (typeof navigator.share !== 'function') return;
    try {
      await navigator.share({ text: richBlocksAsPlainText(message.content) });
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        toast.error(t('answerShare.failed', 'This answer could not be shared'));
      }
    }
  }, [message.content, t]);

  const hasThinkingSteps =
    message.metadata?.thinkingSteps && message.metadata.thinkingSteps.length > 0;
  const voiceModeActive = useVoiceModeActive();
  const setVoiceActivityMessageId = useVoiceSessionStore((state) => state.setActivityMessageId);
  const canonicalActivity = !isUser ? message.metadata?.agentActivity : undefined;
  const agentThreadCard = isUser ? null : readAgentThreadCard(message.metadata);
  const previewedFile = useMemo(() => {
    if (message.isStreaming) return null;
    const entries = canonicalActivity?.entries ?? [];
    for (let index = entries.length - 1; index >= 0; index -= 1) {
      const entry = entries[index];
      if (entry?.kind === 'artifact' && FILE_PAGE_PREVIEW_MIME_TYPES.includes(entry.mimeType)) {
        return { entryId: entry.id, fileId: entry.artifactId };
      }
    }
    return null;
  }, [canonicalActivity, message.isStreaming]);
  const filePreviews = usePagePreviews(previewedFile?.fileId ?? null);
  const stepImagesFor = useMemo(() => {
    if (!previewedFile || filePreviews.status !== 'ready') return undefined;
    const images = filePreviews.manifest.pages.slice(0, STEP_PREVIEW_PAGES).map((page) => ({
      src: filePagePreviewPath(previewedFile.fileId, page.page),
      alt: `Page ${page.page}`,
    }));
    return (entry: { id: string }) => (entry.id === previewedFile.entryId ? images : []);
  }, [previewedFile, filePreviews]);
  /**
   * A screen step's picture lives on the tool entry this machine wrote, never
   * on the run's event stream, so the timeline is handed a lookup rather than a
   * field: a surface that did not take the shot has none to show.
   */
  const screenshotForToolCall = useCallback(
    (toolCallId: string): string | undefined =>
      message.metadata?.tools?.find(
        (tool) => (tool.toolCallId ?? tool.id) === toolCallId && tool.resultImage,
      )?.resultImage,
    [message.metadata?.tools],
  );
  const answerTextOnScreen = cleanedContent.trim().length > 0;
  const waitingStartedAtMs = useMemo(() => {
    const startedAt = message.timestamp.getTime();
    return Number.isFinite(startedAt) ? startedAt : Date.now();
  }, [message.timestamp]);
  const researchSummary = useMemo(
    () =>
      !isUser && !message.isStreaming && message.metadata?.research?.phase === 'complete'
        ? researchTranscriptSummary(cleanedContent)
        : '',
    [isUser, message.isStreaming, message.metadata?.research?.phase, cleanedContent],
  );
  const placeholderOnlyActivity =
    canonicalActivity !== undefined &&
    !isAgiWorkTurn &&
    message.isStreaming === true &&
    !answerTextOnScreen &&
    canonicalActivity.entries.every(isLocalPlaceholderActivityEntry);
  const settledActivity = useMemo(
    () =>
      canonicalActivity && !message.isStreaming
        ? { ...canonicalActivity, entries: withoutGenerationProgress(canonicalActivity.entries) }
        : canonicalActivity,
    [canonicalActivity, message.isStreaming],
  );
  const activityTimeline = placeholderOnlyActivity ? undefined : settledActivity;
  const generationOnlyActivity =
    activityTimeline !== undefined &&
    !isAgiWorkTurn &&
    message.isStreaming === true &&
    activityTimeline.entries.every(
      (entry) => isLocalPlaceholderActivityEntry(entry) || isGenerationProgressEntry(entry),
    ) &&
    !timelineReasoning(message.id, message.metadata).some((block) => block.content.trim());
  const waitingForFirstContent =
    (placeholderOnlyActivity || generationOnlyActivity) && !answerTextOnScreen;
  const turnReasoning =
    message.metadata?.reasoningRequested === true ||
    reasoningHasArrived(message.id, message.metadata);
  const showWaitingLabel = waitingForFirstContent && turnReasoning;
  const showWaitingSkeleton = waitingForFirstContent && !turnReasoning && !media;
  const stopAnnouncedByList =
    isLatestTurn &&
    !message.isStreaming &&
    buildStreamAnnouncement(message) === RESPONSE_STOPPED_MESSAGE;
  const chatConversationId = message.sessionId ?? activeConversationId;
  const loadBackgroundTasks = useCallback(
    (signal: AbortSignal) =>
      chatConversationId
        ? MCP_BACKGROUND_TASKS_CLIENT.list(chatConversationId, signal)
        : Promise.resolve([]),
    [chatConversationId],
  );
  const toolsAllowedForChat = useToolsAllowedForChat(chatConversationId);
  const allowForChat = useChatToolAllowanceStore((state) => state.allowForChat);
  const handleApproveToolForChat = useCallback(
    (toolCallId: string) => {
      const entry = activityTimeline?.entries.find(
        (candidate) => candidate.kind === 'tool' && candidate.toolCallId === toolCallId,
      );
      const reviewed = message.metadata?.tools?.find(
        (tool) => tool.toolCallId === toolCallId,
      )?.approvalReview;
      if (reviewed) return;
      if (chatConversationId && entry?.kind === 'tool')
        allowForChat(chatConversationId, entry.name);
      handleApproveTool(toolCallId);
    },
    [
      activityTimeline,
      allowForChat,
      chatConversationId,
      handleApproveTool,
      message.metadata?.tools,
    ],
  );
  const approvedForChatRef = useRef(new Set<string>());
  useEffect(() => {
    if (!resolveToolApproval || approvalTurnExpired || toolsAllowedForChat.length === 0) return;
    for (const entry of activityTimeline?.entries ?? []) {
      if (
        entry.kind !== 'tool' ||
        entry.status !== 'awaiting-approval' ||
        entry.inputRequest !== undefined ||
        entry.approval?.decision !== undefined ||
        entry.approval?.riskLevel === 'high' ||
        message.metadata?.tools?.some(
          (tool) => tool.toolCallId === entry.toolCallId && tool.approvalReview !== undefined,
        ) ||
        !toolsAllowedForChat.includes(entry.name) ||
        approvedForChatRef.current.has(entry.toolCallId)
      ) {
        continue;
      }
      approvedForChatRef.current.add(entry.toolCallId);
      handleApproveTool(entry.toolCallId);
    }
  }, [
    activityTimeline,
    approvalTurnExpired,
    handleApproveTool,
    resolveToolApproval,
    toolsAllowedForChat,
    message.metadata?.tools,
  ]);
  /**
   * A turn the user stopped before its first token has no words and no media.
   * Copy, the two ratings and Read aloud all act on that text, so on this turn
   * they act on nothing; the notice above the composer is the statement, and
   * Regenerate, the variant pager and the message menu still apply.
   */
  const hasReadableTurn =
    isUser ||
    hasVisibleContent(turnFailed || message.metadata?.council ? proseContent : message.content) ||
    Boolean(message.attachments?.length) ||
    Boolean(message.metadata?.imageUrl) ||
    Boolean(message.metadata?.videoUrl) ||
    Boolean(message.metadata?.generatedFiles?.length) ||
    Boolean(message.metadata?.documentData);
  const answeredByModelId = !isUser ? (message.model ?? message.metadata?.model) : undefined;
  const answeredByLabel =
    answeredByModelId && !isAutoModeModelId(answeredByModelId)
      ? getManagedModelPresentationLabel(answeredByModelId, {
          freePool: isFreeRouteLane(message.metadata?.routeLane),
        })
      : undefined;
  const generatedImageLabel = !isUser
    ? getImageModelLabel(
        (typeof message.metadata?.imageGenModel === 'string'
          ? message.metadata.imageGenModel
          : undefined) ?? imageCardModelId(message.metadata?.interactiveCards),
      )
    : null;
  const answeredByChipLabel = answeredByLabel
    ? isAutoModeModelId(message.metadata?.requestedModel)
      ? `Auto chose ${answeredByLabel}`
      : answeredByLabel
    : undefined;
  const canonicalOwnsToolActivity = hasCanonicalToolActivity(canonicalActivity);
  const researchOwnsStatus = !isUser && Boolean(message.metadata?.research);
  const toolTimeline =
    !isUser && !canonicalOwnsToolActivity && message.metadata?.tools
      ? researchOwnsStatus
        ? message.metadata.tools.filter(
            (tool) =>
              tool.status === 'awaiting_approval' ||
              tool.status === 'awaiting_device' ||
              tool.status === 'awaiting_input',
          )
        : message.metadata.tools
      : [];
  const pausedForDecision =
    !isUser &&
    (awaitingApproval ||
      canonicalActivity?.status === 'awaiting-approval' ||
      Boolean(
        message.metadata?.tools?.some(
          (tool) =>
            tool.status === 'awaiting_approval' ||
            tool.status === 'awaiting_device' ||
            tool.status === 'awaiting_input',
        ),
      ));
  const proseIsStreaming = Boolean(message.isStreaming) && !pausedForDecision;
  const bareWaiting =
    proseIsStreaming &&
    !cleanedContent.trim() &&
    !streamingBlock &&
    !activityTimeline &&
    !(placeholderOnlyActivity && !voiceModeActive) &&
    // A tool card is its own step's progress indicator, same as the
    // media cards below; "Thinking..." on top claims a second step.
    toolTimeline.length === 0 &&
    !message.metadata?.council &&
    !councilUnknown &&
    !message.metadata?.isExecutingCode &&
    !message.metadata?.codeExecutionResult &&
    !media;
  // Without thinking segments there is no per-step position to attach a card
  // to, but a tool that has not returned yet cannot have prose after it, so
  // every character we hold was authored before the card and the card follows.
  const nonInterleavedTools = message.metadata?.thinkingSegments?.length ? [] : toolTimeline;
  const nonInterleavedToolsFollowProse =
    nonInterleavedTools.length > 0 && nonInterleavedTools.every(isUnresolvedToolEntry);

  // Collect web-search sources from metadata (searchResults and/or citations).
  // These feed the "Searched the web" step's result count and the compact
  // Sources control at the end of the answer.
  const { cited: citedSources, more: moreSources } = useMemo(
    () =>
      orderSourcesByCitation(
        cleanedContent,
        canLinkNumericCitations ? citationsByMarker : [],
        searchSources,
      ),
    [cleanedContent, canLinkNumericCitations, citationsByMarker, searchSources],
  );

  const turnToolNames = useMemo(
    () => message.metadata?.tools?.map((tool) => tool.name),
    [message.metadata?.tools],
  );
  const attemptedSearch = useMemo(
    () => turnAttemptedSearch(canonicalActivity, turnToolNames),
    [canonicalActivity, turnToolNames],
  );
  const ranAnyTool = useMemo(
    () => turnRanAnyTool(canonicalActivity, turnToolNames),
    [canonicalActivity, turnToolNames],
  );

  // Two different failures wearing one label. A search that ran and found
  // nothing is the model's honest limit. A search that never ran is the model
  // deciding it already knew, which reads to the user as search being broken.
  // Naming which one happened is what makes the retry make sense. A turn that
  // reached for some other tool answered with work, not recollection, so it
  // gets neither notice. An empty search is only news to a user who asked for
  // one: a toggle left on is a standing preference, and reporting its empty
  // result on a question that was never about the web is noise with a Retry
  // attached.
  const searchNotice = useMemo<WebSearchNotice | null>(
    () =>
      webSearchNoticeFor({
        isUser,
        streaming: message.isStreaming === true,
        awaitingApproval,
        webSearchRequested: message.metadata?.webSearchRequested === true,
        webSearchAskedInText: message.metadata?.webSearchAskedInText === true,
        producedNoVisibleOutput,
        rendersResearchPlan: rendersResearchPlan(message.metadata?.research),
        rendersWorkPlan: (message.metadata?.agiWorkPlan?.length ?? 0) > 0,
        hasStreamError: hasStreamError({ metadata: message.metadata }),
        // A send that failed, live or after a reload (isFailedSend). A failed
        // run alone is not one: a turn whose fetch failed still answered, and
        // its empty search is worth the notice.
        turnFailed,
        declinedSearch: turnDeclinedSearch(canonicalActivity),
        webSearchUnavailable: hasUnavailableWebSearch(canonicalActivity),
        toolAwaitingApproval:
          message.metadata?.tools?.some((tool) => tool.status === 'awaiting_approval') ?? false,
        attemptedSearch,
        ranAnyTool,
        memoryCitationCount: message.metadata?.memoryCitations?.count ?? 0,
        sourceCount: searchSources.length,
      }),
    [
      isUser,
      awaitingApproval,
      message.isStreaming,
      message.metadata,
      canonicalActivity,
      attemptedSearch,
      ranAnyTool,
      producedNoVisibleOutput,
      turnFailed,
      searchSources,
    ],
  );
  const showNoSearchResultsNotice = searchNotice === 'no-results';

  const memoryCitations = message.metadata?.memoryCitations ?? null;
  const hasTurnSources = !isUser && (searchSources.length > 0 || memoryCitations !== null);
  const setResearchSources = useResearchPanelStore((s) => s.setSources);
  const openResearchPanel = useResearchPanelStore((s) => s.openPanel);
  useEffect(() => {
    if (hasTurnSources) {
      setResearchSources(
        artifactConversationId ?? null,
        message.id,
        citedSources,
        moreSources,
        searchQuery,
        memoryCitations,
      );
    }
  }, [
    hasTurnSources,
    citedSources,
    moreSources,
    searchQuery,
    memoryCitations,
    setResearchSources,
    artifactConversationId,
    message.id,
  ]);
  const openTurnSources = useCallback(
    () =>
      openResearchPanel(
        artifactConversationId ?? null,
        message.id,
        citedSources,
        moreSources,
        searchQuery,
        memoryCitations,
      ),
    [
      openResearchPanel,
      artifactConversationId,
      message.id,
      citedSources,
      moreSources,
      searchQuery,
      memoryCitations,
    ],
  );

  const nonInterleavedToolBlock =
    nonInterleavedTools.length > 0 ? (
      <div className={nonInterleavedToolsFollowProse ? 'mt-3' : 'mb-3'}>
        <ToolTimeline
          tools={nonInterleavedTools}
          searchSources={searchSources}
          searchQuery={searchQuery}
          {...approvalHandlers}
          renderInputRequest={renderToolInputRequest}
          {...connectRetryHandler}
          {...codeRunConversation}
        />
      </div>
    ) : null;

  const unsentAnswerNote =
    !isUser && !questionOnShow && isPausedAnswerUnsent(message.id) ? (
      <p role="alert" className="mb-3 flex items-center gap-2 text-sm text-warning-text">
        <CircleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t('question.sendFailed', 'Your answer was not sent. Try again.')}
      </p>
    ) : null;

  const bubble = (
    <motion.div
      data-role={isUser ? 'user' : 'assistant'}
      data-message-id={message.id}
      variants={messageBubbleVariants}
      initial={prefersReducedMotion || !animateEntrance ? false : 'hidden'}
      animate="visible"
      transition={
        prefersReducedMotion ? { duration: 0, delay: 0 } : { delay: animationIndex * 0.06 }
      }
      className={cn(
        /* Row · py-6 px-4 matches desktop .message-row / .message-container */
        'group message-row message-bubble',
        isUser ? 'message-row-user' : 'message-row-assistant',
      )}
    >
      {/* Delete confirmation. Rendered outside the dropdown so closing the menu
          on select cannot unmount the dialog that the select just opened. */}
      {isUser ? (
        <h5 className="sr-only">You said:</h5>
      ) : (
        <h6 className="sr-only">Assistant said:</h6>
      )}
      {destructiveConfirmDialog}
      {!isUser && (
        <ReportResponseDialog
          open={reportDialogOpen}
          onOpenChange={setReportDialogOpen}
          messageId={message.id}
          conversationId={message.sessionId ?? activeConversationId ?? 'unknown'}
          answerText={message.content ?? ''}
          onReported={handleReported}
          returnFocusRef={moreActionsRef}
        />
      )}
      {/* Inner content row · constrained to max-w-3xl. No avatars: user messages
          read as a right-aligned bubble, assistant messages as a flat left column. */}
      <div className={cn('message-inner', isUser && 'flex-row-reverse')}>
        {/* Content */}
        <div
          className={cn(
            'message-body',
            isUser ? 'flex min-w-0 max-w-[75%] flex-col items-end' : 'flex-1 min-w-0',
            isEditing && 'w-full max-w-full items-stretch',
          )}
        >
          {/* Slim badge row · only rendered when a marker is present (no name/timestamp) */}
          {(message.metadata?.isPinned || hasBranches || branchNavigation) && (
            <div className="mb-1 flex items-center gap-1.5">
              {message.metadata?.isPinned && (
                <Pin className="h-3 w-3 text-accent-text" aria-hidden="true" />
              )}
              {(hasBranches || branchNavigation) && (
                <GitFork className="h-3 w-3 text-primary" aria-hidden="true" />
              )}
              {branchNavigation && (
                <BranchNavigator
                  branches={branchNavigation.branches}
                  activeBranchId={branchNavigation.activeBranchId}
                  onSwitch={branchNavigation.onSwitch}
                  messageId={message.id}
                />
              )}
            </div>
          )}

          {/* Deep Research activity header (phase, elapsed time, counts) */}
          {!isUser && message.metadata?.research && (
            <ResearchActivity
              research={message.metadata.research}
              messageId={message.id}
              servedModelId={servedModelId ?? null}
              isStreaming={message.isStreaming ?? false}
              isRetrying={isRetryingResearch}
              {...(onRetryResearch ? { onRetry: () => onRetryResearch(message.id) } : {})}
              {...(onResearchPlanDecision
                ? {
                    onPlanDecision: (
                      decision: ResearchPlanDecision,
                      options?: ResearchPlanOptions,
                    ) => onResearchPlanDecision(message.id, decision, options),
                  }
                : {})}
            />
          )}

          {!isUser && message.metadata?.council ? (
            <CouncilActivity reference={message.metadata.council} />
          ) : councilUnknown ? (
            <CouncilStarting start={councilUnknown} />
          ) : null}

          {!isUser && onAgiWorkPlanDecision && message.metadata?.agiWorkPlan?.length ? (
            <AgiWorkPlanReview
              steps={message.metadata.agiWorkPlan}
              awaitingApproval={
                isLatestTurn && message.metadata.agiWorkPlanReview?.awaitingApproval === true
              }
              runFinished={!message.isStreaming}
              busy={isRetryingResearch || (message.isStreaming ?? false)}
              onDecision={(decision) => onAgiWorkPlanDecision(message.id, decision)}
            />
          ) : null}

          {/* One canonical Cloud run spine. It is collapsed inline by default,
              expands in place, and each tool then owns its own request/response
              disclosure. Legacy tool events below are a migration fallback only. */}
          {!isUser && canonicalActivity && voiceModeActive && (
            <VoiceActivityAffordance
              activity={canonicalActivity}
              onOpen={() => setVoiceActivityMessageId(message.id)}
            />
          )}

          {!isUser && showWaitingSkeleton && !voiceModeActive && (
            <ResponseSkeleton className="mb-3" />
          )}

          {!isUser && showWaitingLabel && !voiceModeActive && (
            <p
              aria-hidden="true"
              className="mb-3 flex h-8 items-center text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)] text-muted-foreground pointer-coarse:h-11"
              data-testid="activity-row-reserve"
            >
              <RunningRing className="me-2" />
              <span className="chat-activity-shimmer">
                <WaitingActivityLabel
                  label={WAITING_ACTIVITY_LABEL}
                  startedAtMs={canonicalActivity?.startedAtMs ?? waitingStartedAtMs}
                />
              </span>
            </p>
          )}

          {!isUser &&
            activityTimeline &&
            !generationOnlyActivity &&
            !(awaitingApproval && !canonicalOwnsToolActivity) &&
            !voiceModeActive &&
            !message.metadata?.research &&
            !message.metadata?.council && (
              <AgentActivityTimeline
                className="mb-3"
                // `defaultExpanded` only seeds AgentActivityTimeline's own expand
                // state on mount -- the notice condition below only becomes true
                // once streaming ends, long after this component already mounted
                // collapsed. Keying on it forces the one remount that lets the
                // failed-tool row start open instead of needing a click.
                key={showNoSearchResultsNotice ? `${message.id}-no-sources` : message.id}
                activity={activityTimeline}
                {...(stopAnnouncedByList ? { announceStopped: false } : {})}
                {...(toolStepSplit.notes.length > 0 ? { notes: toolStepSplit.notes } : {})}
                reasoning={timelineReasoning(message.id, message.metadata)}
                answerStarted={answerTextOnScreen}
                deviceStepHere={deviceStepHere}
                deviceWaitOver={deviceWaitEnd}
                {...(isAgiWorkTurn ? { workMode: AGI_WORK_MODE } : {})}
                {...(!message.isStreaming && citedSources.length > 0
                  ? {
                      sourceCount: message.metadata?.research
                        ? searchSources.length
                        : citedSources.length,
                      citedSourceUrls: citedSources.map((source) => source.url),
                    }
                  : {})}
                defaultExpanded={showNoSearchResultsNotice}
                onApprove={resolveToolApproval ? handleApproveTool : undefined}
                onApproveForChat={
                  resolveToolApproval && chatConversationId ? handleApproveToolForChat : undefined
                }
                onReject={resolveToolApproval ? handleRejectTool : undefined}
                isApprovalExpired={() => approvalTurnExpired}
                onResend={resolveToolApproval && onRegenerate ? handleResendTool : undefined}
                {...(failureReason ? { failureReason } : {})}
                {...(turnFailureActions ? { failureActions: turnFailureActions } : {})}
                screenshotFor={screenshotForToolCall}
                onOpenStepImage={handleOpenStepImage}
                {...(stepImagesFor ? { stepImagesFor } : {})}
                renderInputRequest={renderActivityInputRequest}
                renderApprovalRequest={renderApprovalRequest}
                approvalAskedElsewhere={askedAtMessageBox}
                approvalAction={approvalAction}
                renderConnectorMark={renderConnectorStepMark}
                {...connectRetryHandler}
              />
            )}

          {!isUser && activityTimeline && chatConversationId ? (
            <BackgroundTaskRows
              className="mb-3"
              activity={activityTimeline}
              loadTasks={loadBackgroundTasks}
              cancelTask={MCP_BACKGROUND_TASKS_CLIENT.cancel}
            />
          ) : null}

          {/* A turn that failed before it produced any activity has no run
              spine to hang the reason on, so it gets the same single row on
              its own rather than losing the reason entirely. */}
          {!isUser && !canonicalActivity && failureReason && (
            <div
              role="alert"
              className="mb-3 flex w-full min-w-0 items-center gap-2 py-1.5 text-sm text-muted-foreground"
            >
              <CircleAlert className="h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">
                {`${TURN_FAILED_LEAD}: ${failureReason}`}
              </span>
              {turnFailureActions && (
                <div className="flex shrink-0 items-center">{turnFailureActions}</div>
              )}
            </div>
          )}

          {/* Interleaved reasoning + tool flow */}
          {!isUser &&
            (() => {
              const segments = message.metadata?.thinkingSegments;
              const tools = toolTimeline;
              const reasoningInActivityRow = Boolean(activityTimeline) && !voiceModeActive;

              if (segments && segments.length > 0) {
                const groups = mergeAdjacentThinkingSegments(segments, tools);
                const blocks: React.ReactNode[] = [];

                groups.forEach(({ segment: seg, toolAfter: tool }, i) => {
                  if (!reasoningInActivityRow) {
                    blocks.push(
                      <div key={`thinking-seg-${seg.id}`} className="mb-2">
                        <ThinkingBlock
                          content={seg.content}
                          isStreaming={seg.isStreaming}
                          startedAt={seg.startedAt}
                          completedAt={seg.completedAt ?? undefined}
                          durationSeconds={seg.durationSeconds}
                        />
                      </div>,
                    );
                  }

                  if (tool) {
                    blocks.push(
                      <div key={`tool-inline-${tool.id ?? i}`} className="mb-2">
                        <ToolTimeline
                          tools={[tool]}
                          compact={false}
                          searchSources={searchSources}
                          searchQuery={searchQuery}
                          {...approvalHandlers}
                          renderInputRequest={renderToolInputRequest}
                          {...connectRetryHandler}
                          {...codeRunConversation}
                        />
                      </div>,
                    );
                  }
                });

                // Any remaining tools beyond the last segment
                if (tools.length > segments.length) {
                  const remaining = tools.slice(segments.length);
                  blocks.push(
                    <div key="tool-remainder" className="mb-2">
                      <ToolTimeline
                        tools={remaining}
                        searchSources={searchSources}
                        searchQuery={searchQuery}
                        {...approvalHandlers}
                        renderInputRequest={renderToolInputRequest}
                        {...connectRetryHandler}
                        {...codeRunConversation}
                      />
                    </div>,
                  );
                }

                return blocks.length > 0 ? <div className="mb-3 space-y-0">{blocks}</div> : null;
              }

              // Legacy single-block path
              if (message.metadata?.thinkingContent && !reasoningInActivityRow) {
                return (
                  <div className="mb-3">
                    <ThinkingBlock
                      content={message.metadata.thinkingContent}
                      isStreaming={message.metadata.isThinkingStreaming ?? false}
                      startedAt={message.metadata.thinkingStartedAt}
                      completedAt={message.metadata.thinkingCompletedAt}
                      durationSeconds={message.metadata.thinkingDurationSeconds}
                    />
                  </div>
                );
              }

              return null;
            })()}

          {!nonInterleavedToolsFollowProse && nonInterleavedToolBlock}
          {!nonInterleavedToolsFollowProse && unsentAnswerNote}

          {!isUser &&
            (message.metadata?.isExecutingCode || message.metadata?.codeExecutionResult) && (
              <CodeExecutionBlock
                isExecuting={message.metadata.isExecutingCode}
                result={message.metadata.codeExecutionResult}
              />
            )}

          {/* Inline edit: the bubble ITSELF becomes the editor, so the
              message being revised never sits stale above a composer at the far
              end of the page. Replaces the rendered body rather than sitting
              beside it, two copies of the same message is the bug, not the fix. */}
          {isEditing && (
            <div className="w-full min-w-0 text-start">
              <EditableMessage
                message={{ id: message.id, content: message.content }}
                {...(resumedDraft !== undefined ? { draft: resumedDraft } : {})}
                onDraftChange={(draft) => editDrafts?.set(message.id, draft)}
                onSave={handleSaveEdit}
                onCancel={closeEditor}
              />
            </div>
          )}

          {/* A places search runs before the model writes a word, so its map
              leads the turn; every other card follows the prose that motivated
              it. */}
          {!isUser && leadingInteractiveCards.length > 0 ? (
            <InteractiveCardBlock
              cards={leadingInteractiveCards}
              assistantText={cleanedContent}
              trustedImageUrls={trustedImageUrls}
            />
          ) : null}

          {newsStories.length > 0 ? <NewsStoriesCard stories={newsStories} /> : null}

          {!isUser &&
          proseIsStreaming &&
          cleanedContent.trim() &&
          !message.metadata?.council &&
          !activityTimeline &&
          !placeholderOnlyActivity ? (
            <div className="mb-2 flex items-center">
              <AgiMark size={16} spinning />
            </div>
          ) : null}

          <div className={cn('relative min-w-0', isUser && 'max-w-full')}>
            <div
              ref={userContentRef}
              dir="auto"
              data-streaming={!isUser && proseIsStreaming ? 'true' : undefined}
              className={cn(
                'prose dark:prose-invert',
                isUser ? 'max-w-full' : 'max-w-none',
                'message-text',
                'wrap-anywhere text-start',
                // `w-fit` resolves against the min-content width, which
                // `break-words` alone does not shrink, so one unbroken URL made
                // the bubble wider than its column and hung off the left edge.
                // `wrap-anywhere` is the only one of the two that changes
                // intrinsic sizing.
                isUser && 'user-bubble wrap-anywhere',
                isEditing && 'hidden',
              )}
              style={
                isUser && userContentOverflows && !userContentExpanded
                  ? { maxHeight: USER_MESSAGE_COLLAPSE_HEIGHT_PX, overflow: 'hidden' }
                  : undefined
              }
            >
              {bareWaiting && !turnReasoning ? (
                <ResponseSkeleton className="not-prose" />
              ) : bareWaiting ? (
                <p className="not-prose m-0 flex items-center gap-2 py-0.5 text-[length:var(--chat-type-body-size)] leading-[var(--chat-type-body-height)] text-muted-foreground">
                  <RunningRing />
                  <span className="chat-activity-shimmer">
                    <WaitingActivityLabel
                      label={WAITING_ACTIVITY_LABEL}
                      startedAtMs={waitingStartedAtMs}
                    />
                  </span>
                </p>
              ) : producedNoVisibleOutput ? (
                <TranscriptNotice
                  surface="bare"
                  role="status"
                  icon={CircleAlert}
                  message="The model finished without returning a response. Use Regenerate below to run it again."
                />
              ) : agentThreadCard ? (
                <AgentThreadCard card={agentThreadCard} className="not-prose" />
              ) : (
                (() => {
                  const markdown = proseIsStreaming ? (
                    <StreamingMarkdownContent
                      content={leadProse}
                      isStreaming
                      citations={canLinkNumericCitations ? citationsByMarker : searchSources}
                      linkifyNumericCitations={canLinkNumericCitations}
                      trustedImageUrls={trustedImageUrls}
                      announce={false}
                      onFollowUp={onFollowUp}
                      footnoteScope={`${message.id}lead`}
                    />
                  ) : (
                    <CodeBlockEditorContext.Provider value={isUser ? null : openCodeBlockInEditor}>
                      <MarkdownContent
                        content={researchSummary || leadProse}
                        citations={canLinkNumericCitations ? citationsByMarker : searchSources}
                        trustedImageUrls={trustedImageUrls}
                        linkifyNumericCitations={canLinkNumericCitations}
                        literalHtml={isUser}
                        onFollowUp={onFollowUp}
                        footnoteScope={`${message.id}lead`}
                        onFenceEdit={handleFenceEdit}
                        {...(isUser ? {} : { finishedAnswer })}
                      />
                    </CodeBlockEditorContext.Provider>
                  );
                  const richMarkdown = (
                    <AnswerImageRendererContext.Provider value={renderInlineToolImage}>
                      <GeneratedFileLinksContext.Provider value={generatedFiles}>
                        {markdown}
                      </GeneratedFileLinksContext.Provider>
                    </AnswerImageRendererContext.Provider>
                  );
                  return (
                    <StreamAnnouncer
                      // An answer that was read before the council went on is not read again.
                      text={showsEarlierAnswer ? '' : cleanedContent}
                      isStreaming={proseIsStreaming}
                      flushTail={!stopAnnouncedByList}
                    >
                      {formatCardType ? (
                        <MessageFormatCard
                          content={leadProse}
                          cardType={formatCardType}
                          messageId={message.id}
                        >
                          {richMarkdown}
                        </MessageFormatCard>
                      ) : (
                        richMarkdown
                      )}
                    </StreamAnnouncer>
                  );
                })()
              )}
            </div>
            {isUser && userContentOverflows && !userContentExpanded && !isEditing && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-16"
                style={{
                  background: 'linear-gradient(to bottom, transparent, var(--chat-user-bubble-bg))',
                  borderBottomLeftRadius: 'var(--chat-user-bubble-radius)',
                  borderBottomRightRadius: 'var(--chat-user-bubble-radius)',
                }}
              />
            )}
          </div>
          {isUser && userContentOverflows && !isEditing && (
            <button
              type="button"
              onClick={() => setUserContentExpanded((expanded) => !expanded)}
              aria-expanded={userContentExpanded}
              className="mt-1.5 text-xs font-medium underline-offset-2 hover:underline"
            >
              {userContentExpanded ? 'Show less' : 'Show more'}
            </button>
          )}
          {nonInterleavedToolsFollowProse && nonInterleavedToolBlock}
          {nonInterleavedToolsFollowProse && unsentAnswerNote}

          {!isUser ? (
            <TurnPluginDraftCard
              activity={canonicalActivity}
              tools={message.metadata?.tools}
              className="mt-3"
            />
          ) : null}

          {/* Interactive cards sit AFTER the prose that motivated them and
              before the artifact chip, matching where the model emitted them.
              A card that fails to render its kind still renders its authored
              fallback, so this block never leaves a gap in the answer. */}
          {!isUser && trailingInteractiveCards.length > 0 ? (
            <InteractiveCardBlock
              cards={trailingInteractiveCards}
              assistantText={cleanedContent}
              trustedImageUrls={trustedImageUrls}
            />
          ) : null}

          {!isUser && !message.isStreaming && message.metadata?.connectorOffer ? (
            <ConnectorOfferBlock
              messageId={message.id}
              conversationId={connectConversationId}
              offer={message.metadata.connectorOffer}
              privacyMode={trustBoundary.privacyMode}
            />
          ) : null}

          {!isUser && !streamingBlock && createdArtifacts.length > 0 && (
            <ArtifactCreatedRow artifacts={createdArtifacts} />
          )}

          {!isUser && streamingBlock && (
            <ArtifactCreatingRow
              language={streamingBlock.language}
              content={streamingBlock.content}
              onShow={() => {
                useArtifactsStore.getState().setPanelOpen(true);
              }}
            />
          )}

          {(message.metadata?.sharedAttachments?.length ?? 0) > 0 && (
            <p
              data-testid="message-shared-attachments"
              className="mt-2 text-xs text-muted-foreground"
            >
              {SHARED_ATTACHMENTS_NOT_COPIED}{' '}
              {(message.metadata?.sharedAttachments ?? [])
                .map((attachment) => attachment.name)
                .join(', ')}
            </p>
          )}

          {/* Attachments (Fix 43) · image thumbnails or file-type icons.
              Image attachments render a real <img> thumbnail that opens the
              full-size ImageLightbox on click (claude.ai parity), with a
              muted loading placeholder behind the image and a graceful
              broken-image fallback when the source fails to load. Non-image
              attachments keep the icon+name chip linking to the file. */}
          {displayAttachments.length > 0 && (
            // `items-start`: a flex row defaults to `align-items: stretch`, so
            // the compact file chip was being stretched to the height of the
            // 96px image thumbnail beside it, rendering as a near-empty
            // 150x96 card with one line of text floating in the middle. The
            // chip now keeps its natural height and aligns to the thumbnail's
            // top edge.
            <div className="mt-2 flex flex-wrap items-start gap-2">
              {displayAttachments.map((attachment) => {
                const isImage = attachment.type.startsWith('image/');
                const isDoc =
                  attachment.type === 'application/pdf' ||
                  attachment.type.includes('word') ||
                  attachment.type.includes('document');
                const shouldPreview = attachment.type === 'application/pdf';
                const target = messageMediaTarget(attachment.url);

                if (isImage) {
                  // Broken-image fallback: never leave a torn-image glyph, show
                  // a labelled chip so the user still sees which file failed.
                  if (brokenAttachmentIds.has(attachment.id) || !target) {
                    return (
                      <div
                        key={attachment.id}
                        className="flex items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5"
                        title={attachment.name}
                      >
                        <ImageOff
                          className="h-4 w-4 shrink-0 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="max-w-[160px] truncate text-xs text-muted-foreground">
                          {attachment.name}
                        </span>
                      </div>
                    );
                  }
                  if (!isUser) {
                    return (
                      <button
                        key={attachment.id}
                        type="button"
                        onClick={() => setLightboxAttachment(attachment)}
                        className="group relative basis-full overflow-hidden rounded-lg border border-border bg-card text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                        aria-label={`View ${attachment.name} full size`}
                        title={attachment.name}
                      >
                        <img
                          src={target}
                          alt={attachment.name}
                          loading="lazy"
                          onError={() => markAttachmentBroken(attachment.id)}
                          className="max-h-[480px] w-auto max-w-full object-contain"
                        />
                      </button>
                    );
                  }
                  return (
                    <button
                      key={attachment.id}
                      type="button"
                      onClick={() => setLightboxAttachment(attachment)}
                      className="group relative h-24 w-24 shrink-0 overflow-hidden rounded-lg border border-border bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring"
                      aria-label={`View ${attachment.name} full size`}
                      title={attachment.name}
                    >
                      <img
                        src={
                          (attachment.thumbnailUrl &&
                            messageMediaTarget(attachment.thumbnailUrl)) ||
                          target
                        }
                        alt={attachment.name}
                        loading="lazy"
                        onError={() => markAttachmentBroken(attachment.id)}
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      />
                      <span
                        className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition-opacity group-hover:opacity-100"
                        aria-hidden="true"
                      >
                        <ZoomIn className="h-6 w-6 text-white" />
                      </span>
                    </button>
                  );
                }

                return (
                  <a
                    key={attachment.id}
                    href={target ?? undefined}
                    target={target && shouldPreview ? '_blank' : undefined}
                    rel={target && shouldPreview ? 'noopener noreferrer' : undefined}
                    download={target && !shouldPreview ? attachment.name : undefined}
                    className={cn(
                      'flex items-center gap-2 rounded-lg border border-border overflow-hidden',
                      'bg-muted transition-colors text-start no-underline',
                      target && 'hover:bg-muted',
                      'px-2.5 py-1.5',
                    )}
                    title={
                      target
                        ? `${shouldPreview ? 'Preview' : 'Download'} ${attachment.name}`
                        : attachment.name
                    }
                  >
                    {isDoc ? (
                      <FileText
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : (
                      <File className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                    <span className="flex min-w-0 flex-col">
                      <span className="max-w-[180px] truncate text-xs text-foreground">
                        {attachment.name}
                      </span>
                      {/* The size is real data the composer already showed
                          before sending; dropping it in the transcript made the
                          chip read as a placeholder. Only rendered when the
                          byte count is actually known. */}
                      {typeof attachment.size === 'number' && attachment.size > 0 && (
                        <span className="text-caption text-muted-foreground">
                          {formatBytes(attachment.size)}
                        </span>
                      )}
                    </span>
                  </a>
                );
              })}
            </div>
          )}

          {isUser && (
            <MessageContextChips
              mcpContext={message.metadata?.mcpContext}
              skillName={message.metadata?.sendReplay?.skillName}
            />
          )}

          {isUser && attachmentTruncationNotice && (
            <p
              role="status"
              data-testid="attachment-truncation-notice"
              className="mt-1.5 flex items-start gap-1.5 text-caption text-muted-foreground"
            >
              <CircleAlert className="mt-[1px] h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{attachmentTruncationNotice}</span>
            </p>
          )}

          {!isUser &&
            generatedFiles.map((file) => {
              const preview = officePreviews[file.id];
              return typeof preview === 'object' && preview.tooLarge ? (
                <p key={file.id} role="status" className="mt-2 text-sm text-muted-foreground">
                  {file.fileName}:{' '}
                  {file.kind === 'pptx'
                    ? PRESENTATION_PREVIEW_TOO_LARGE
                    : WORKBOOK_PREVIEW_TOO_LARGE}
                </p>
              ) : null;
            })}

          {deliverables.length > 0 && (
            <div
              data-testid="deliverable-cards"
              aria-label={DELIVERABLES_LABEL}
              role="list"
              className="mt-2 flex flex-col gap-2"
            >
              {deliverables.map((file) => (
                <span role="listitem" key={file.id} className="contents">
                  <DeliverableCard
                    name={file.fileName}
                    uri={file.uri}
                    kind={file.kind}
                    mimeType={file.mimeType}
                    byteCount={file.byteCount}
                  />
                </span>
              ))}
            </div>
          )}

          {/* Full-size image viewer for attachment thumbnails (Esc / backdrop to
              close, zoom + download). Rendered once per bubble; driven by which
              attachment the user clicked above. */}
          {lightboxAttachment && (
            <ImageLightbox
              images={lightboxImages}
              initialIndex={lightboxImages.findIndex((image) => image.id === lightboxAttachment.id)}
              onClose={() => setLightboxAttachment(null)}
            />
          )}
          {openStepImages && (
            <ImageLightbox
              images={openStepImages.images}
              initialIndex={openStepImages.index}
              onClose={() => setOpenStepImages(null)}
            />
          )}

          {/* Code blocks are rendered exactly once by <MarkdownContent> above
              (syntax-highlighted by Shiki, with a copy button + lang label).
              A previous <ArtifactBlock content={cleanedContent}> here
              RE-rendered every fenced block a second time, so non-renderable
              blocks (python/csv/json/generic, the ones NOT stripped from
              cleanedContent by removeArtifactBlocks) appeared twice (the visible
              "duplicate code block" bug). Renderable artifacts (html/react/svg/
              mermaid) are already stripped from cleanedContent and surfaced via
              <InlineArtifactCards> / the Artifacts panel below, so removing the
              inline ArtifactBlock loses no unique rendering. */}

          {/* Inline artifact thumbnail cards · quick visual summary, click to open panel */}
          {!isUser && inlineArtifacts.length > 0 && (
            <InlineArtifactCards artifacts={inlineArtifacts} />
          )}

          {!isUser && trailingProse && !researchSummary && (
            <div
              dir="auto"
              data-testid="message-trailing-prose"
              className="prose dark:prose-invert message-text mt-3 max-w-none wrap-anywhere text-start"
            >
              <AnswerImageRendererContext.Provider value={renderInlineToolImage}>
                <GeneratedFileLinksContext.Provider value={generatedFiles}>
                  {proseIsStreaming ? (
                    <StreamingMarkdownContent
                      content={trailingProse}
                      isStreaming
                      citations={canLinkNumericCitations ? citationsByMarker : searchSources}
                      linkifyNumericCitations={canLinkNumericCitations}
                      trustedImageUrls={trustedImageUrls}
                      announce={false}
                      onFollowUp={onFollowUp}
                      footnoteScope={`${message.id}tail`}
                    />
                  ) : (
                    <CodeBlockEditorContext.Provider value={openCodeBlockInEditor}>
                      <MarkdownContent
                        content={trailingProse}
                        citations={canLinkNumericCitations ? citationsByMarker : searchSources}
                        trustedImageUrls={trustedImageUrls}
                        linkifyNumericCitations={canLinkNumericCitations}
                        onFollowUp={onFollowUp}
                        footnoteScope={`${message.id}tail`}
                        onFenceEdit={handleFenceEdit}
                        fenceIndexOffset={trailingFenceIndexOffset}
                        finishedAnswer={finishedAnswer}
                      />
                    </CodeBlockEditorContext.Provider>
                  )}
                </GeneratedFileLinksContext.Provider>
              </AnswerImageRendererContext.Provider>
            </div>
          )}

          {!isUser && !message.isStreaming && message.metadata?.researchOffer ? (
            <ResearchOfferCard messageId={message.id} />
          ) : null}

          <SponsoredSlot message={message} isLatestTurn={isLatestTurn} />

          {!isUser && hasInterruptedArtifact && (
            <div
              className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-2"
              style={{
                borderColor: 'var(--chat-warning-border)',
                background: 'var(--chat-warning-bg)',
                color: 'var(--chat-warning-fg)',
              }}
              data-testid="interrupted-artifact-notice"
            >
              <span className="min-w-0 text-xs">
                {awaitingApproval
                  ? 'This partial copy may be incomplete while the response awaits approval.'
                  : INTERRUPTED_ARTIFACT_NOTICE}
              </span>
              {onRegenerate && !awaitingApproval && (
                <button
                  type="button"
                  onClick={handleRegenerateInterruptedArtifact}
                  className="ms-auto inline-flex min-h-6 shrink-0 items-center px-1 text-xs font-medium underline underline-offset-2"
                >
                  {INTERRUPTED_ARTIFACT_ACTION}
                </button>
              )}
            </div>
          )}

          {media?.generating && !videoError && (
            <MediaGenerationPlaceholder
              category={media.category}
              frame={media.frame}
              startedAt={message.timestamp.toISOString()}
              className={media.category === 'video' ? 'mt-4' : undefined}
              {...(media.aspectRatio ? { aspectRatio: media.aspectRatio } : {})}
              {...(media.progress === undefined ? {} : { progress: media.progress })}
              {...(media.stage ? { stage: media.stage } : {})}
              {...(media.taskId ? { taskId: media.taskId } : {})}
              {...(generatedImageLabel ? { modelLabel: generatedImageLabel } : {})}
            />
          )}

          {!isUser && message.metadata?.toolType === 'image-generation' && !media?.generating && (
            <div className="mt-4">
              <ImageGenerationCard
                imageUrl={message.metadata.imageUrl as string | undefined}
                isGenerating={message.isStreaming === true}
                prompt={message.metadata.imageGenPrompt as string | undefined}
                aspectRatio={message.metadata.imageGenAspect as ImageAspectRatio | undefined}
                modelId={message.metadata.imageGenModel as string | undefined}
                retryAt={message.metadata.imageRetryAt as string | undefined}
                previousVersions={message.metadata.imageVersions}
                reasonShown={(message.content ?? '').trim() !== ''}
                onRegenerate={onRegenerateImage}
              />
            </div>
          )}

          {!isUser &&
            message.metadata?.toolType === 'video-generation' &&
            !message.isStreaming &&
            !message.metadata?.videoUrl &&
            typeof message.metadata?.videoTaskId === 'string' &&
            (message.metadata?.videoStatus === 'queued' ||
              message.metadata?.videoStatus === 'processing') && (
              <div
                className="mt-4 flex w-full max-w-lg items-center justify-between gap-4 rounded-xl border border-border bg-card p-4"
                role="status"
                aria-live="polite"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">
                    Your video is still being generated
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {message.metadata.videoError
                      ? 'Status checking paused. The durable task is still safe to resume.'
                      : 'You can leave this chat and come back later.'}
                    {typeof message.metadata.videoProgress === 'number'
                      ? ` ${message.metadata.videoProgress}% complete.`
                      : ''}
                  </p>
                </div>
                {onResumeVideo && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onResumeVideo(message.id)}
                    className="shrink-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Resume checking
                  </Button>
                )}
              </div>
            )}

          {!isUser &&
            message.metadata?.toolType === 'video-generation' &&
            !message.isStreaming &&
            !message.metadata?.videoUrl &&
            message.metadata?.videoStatus === 'failed' && (
              <div
                className="mt-4 flex w-full max-w-lg items-center justify-between gap-4 rounded-xl border border-border bg-card p-4"
                role="status"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">Video generation ended</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {message.metadata.videoRetryable === true
                      ? 'This task is terminally failed. Trying again starts a new generation.'
                      : 'Resend the prompt to start a new generation. This older attempt cannot be replayed safely.'}
                  </p>
                </div>
                {message.metadata.videoRetryable === true && onRetryVideo && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onRetryVideo(message.id)}
                    className="shrink-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Try video again
                  </Button>
                )}
              </div>
            )}

          {!isUser &&
            message.metadata?.toolType === 'video-generation' &&
            !message.isStreaming &&
            !message.metadata?.videoUrl &&
            !message.metadata?.videoTaskId &&
            (message.metadata?.videoStatus === 'queued' ||
              message.metadata?.videoStatus === 'processing') && (
              <div
                className="mt-4 w-full max-w-lg rounded-xl border border-border bg-card p-4"
                role="status"
                aria-live="polite"
              >
                <p className="text-sm font-medium text-foreground">Video start was not confirmed</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Reload this chat once to recover a task that was accepted. If this message
                  remains, the video did not start and you can safely try again.
                </p>
              </div>
            )}

          {/* Video Result with Error Handling */}
          {!isUser &&
            message.metadata?.toolType === 'video-generation' &&
            message.metadata?.videoUrl && (
              <div className="mt-4 flex flex-col gap-2">
                {videoError || !videoTarget ? (
                  <div
                    className="flex flex-col items-center justify-center gap-3 p-8 bg-muted text-muted-foreground rounded-xl"
                    role="status"
                    aria-live="polite"
                  >
                    <span className="text-sm">Video failed to load</span>
                    {videoTarget && videoAttempt < VIDEO_MAX_RETRIES ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setVideoAttempt((current) => current + 1);
                          setVideoError(false);
                        }}
                      >
                        Retry
                      </Button>
                    ) : null}
                    {videoTarget ? (
                      <a
                        href={videoTarget}
                        download
                        className="text-sm text-primary hover:underline"
                      >
                        Download video
                      </a>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <span className="text-sm text-foreground">Your video is ready.</span>
                    <div
                      className={cn(
                        'group relative overflow-hidden rounded-xl',
                        !videoFrame && 'w-fit',
                      )}
                      style={videoFrame}
                    >
                      {/* The native controls carry their own names; the player
                          itself otherwise reads as a bare "video". */}
                      <video
                        key={videoAttempt}
                        src={videoTarget}
                        controls
                        playsInline
                        preload="metadata"
                        aria-label="Generated video"
                        className={cn('rounded-xl', videoFrame ? 'h-full w-full' : 'max-h-96')}
                        poster={message.metadata.thumbnailUrl}
                        onError={() => setVideoError(true)}
                      />
                      {/* Overlaid top-right rather than in a row below, matching
                          the reference. focus-within keeps it keyboard-reachable,
                          which hover alone would not, and motion-reduce pins it
                          visible for users who get no transition cue. A touch
                          device has no hover, so it stays visible there too. */}
                      <a
                        href={videoTarget}
                        download
                        aria-label="Download video"
                        className={cn(
                          'absolute end-2 top-2 flex h-8 w-8 items-center justify-center',
                          'rounded-md bg-black/55 text-white hover:bg-black/75',
                          'opacity-0 transition-opacity duration-quick',
                          'group-hover:opacity-100 group-focus-within:opacity-100',
                          'focus-visible:opacity-100 motion-reduce:opacity-100 [@media(hover:none)]:opacity-100',
                          '[@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11',
                        )}
                      >
                        <Download size={14} aria-hidden="true" />
                      </a>
                    </div>
                  </>
                )}
              </div>
            )}

          {/* Tool timeline rendered above prose (moved before message content section). */}

          {/* Thinking Steps (Collapsible) */}
          {hasThinkingSteps && (
            <Collapsible open={showThinking} onOpenChange={setShowThinking} className="mt-3">
              <CollapsibleTrigger asChild>
                <button
                  className="flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"
                  aria-expanded={showThinking}
                  aria-label="Toggle thinking process visibility"
                >
                  {showThinking ? (
                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ChevronRight className="h-3 w-3" aria-hidden="true" />
                  )}
                  <Brain className="h-3 w-3" aria-hidden="true" />
                  Thinking process ({message.metadata?.thinkingSteps?.length} steps)
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-2">
                <div className="space-y-2 rounded-lg bg-muted p-3">
                  {message.metadata?.thinkingSteps?.map((step, stepIndex) => (
                    <div
                      key={`thinking-step-${stepIndex}-${step.slice(0, 20)}`}
                      className="flex gap-2 text-xs text-muted-foreground"
                    >
                      <span className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-muted text-caption font-semibold text-primary">
                        {stepIndex + 1}
                      </span>
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>
          )}

          {!isUser && !message.isStreaming && modelEscalation && (
            <p
              data-testid="model-escalation-receipt"
              className="mt-1.5 text-caption leading-4 text-[var(--chat-text-muted)]"
            >
              {modelEscalation.line}
            </p>
          )}

          {!isUser && !message.isStreaming && !fallbackNoticeDismissed && fallbackNotice && (
            <div
              role="status"
              data-testid="fallback-reason-notice"
              className="mt-1.5 flex items-start gap-2 rounded-md border border-border bg-card px-2 py-1.5 text-caption text-[var(--chat-text-muted)]"
            >
              <CircleAlert className="mt-[1px] h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="flex-1">{fallbackNotice}</span>
              <button
                type="button"
                onClick={() => setFallbackNoticeDismissed(true)}
                aria-label="Dismiss model substitution notice"
                className="shrink-0 rounded-compact underline-offset-2 hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {!isUser && !message.isStreaming && message.metadata?.workWithheld && (
            <WorkWithheldNotice />
          )}

          {!isUser && message.metadata?.turnDetachable === false && (
            <div
              role="status"
              data-testid="inline-transport-notice"
              className="mt-1.5 flex items-start gap-2 rounded-md border border-border bg-card px-2 py-1.5 text-caption text-[var(--chat-text-muted)]"
            >
              <CircleAlert className="mt-[1px] h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="flex-1">
                This task is running in this tab, not in the background. Closing or reloading the
                page stops it.
              </span>
            </div>
          )}

          {!isUser &&
            !message.isStreaming &&
            !secretRedactionNoticeDismissed &&
            secretRedactionNotice && (
              <div
                role="status"
                data-testid="secret-redaction-notice"
                className="mt-1.5 flex items-start gap-2 rounded-md border border-border bg-card px-2 py-1.5 text-caption text-[var(--chat-text-muted)]"
              >
                <CircleAlert className="mt-[1px] h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="flex-1">{secretRedactionNotice}</span>
                <button
                  type="button"
                  onClick={() => setSecretRedactionNoticeDismissed(true)}
                  aria-label="Dismiss secret redaction notice"
                  className="shrink-0 rounded-compact underline-offset-2 hover:underline"
                >
                  Dismiss
                </button>
              </div>
            )}

          {!isUser && (message.metadata?.projectSources?.length ?? 0) > 0 && (
            <div className="mt-2">
              <ProjectFileCitations
                citations={message.metadata?.projectSources ?? []}
                answerText={cleanedContent}
              />
            </div>
          )}

          {!isUser && (message.metadata?.pastChatSources?.length ?? 0) > 0 && (
            <div className="mt-2">
              <CitationPastChats citations={message.metadata?.pastChatSources ?? []} />
            </div>
          )}

          {!isUser &&
            !message.isStreaming &&
            searchSources.length > 0 &&
            (awaitingApproval ||
              Boolean(message.metadata?.research) ||
              citedSources.length > 1) && (
              <div className="mt-2 flex items-center justify-end gap-2">
                {awaitingApproval && (
                  <span className="text-xs text-muted-foreground">Sources so far</span>
                )}
                <SourcesControl
                  messageId={message.id}
                  cited={citedSources}
                  more={moreSources}
                  query={searchQuery}
                  memories={memoryCitations}
                  countCitedOnly={!awaitingApproval && !message.metadata?.research}
                />
              </div>
            )}

          {awaitingApproval && !askedAtMessageBox && (
            <div className="mt-2">
              <TranscriptNotice
                role="status"
                tone="neutral"
                icon={CircleAlert}
                message={
                  approvalTurnExpired
                    ? TOOL_APPROVAL_EXPIRED
                    : 'Waiting for approval. This response is partial; review the tool request to continue.'
                }
              />
            </div>
          )}

          {!isUser && <StreamPhaseNotice messageId={message.id} workTask={isAgiWorkTurn} />}

          {!isUser && message.metadata?.contentSaveConflict && (
            <div className="mt-2">
              <TranscriptNotice
                tone="danger"
                role="alert"
                icon={TriangleAlert}
                message={ASSISTANT_CONTENT_CHANGED_MESSAGE}
                action={{
                  label: 'Reopen saved chat',
                  ariaLabel: 'Reopen saved chat',
                  onClick: () => window.location.reload(),
                }}
              />
            </div>
          )}

          {!isUser &&
            message.metadata?.metadataNotSaved &&
            !message.metadata.contentSaveConflict && (
              <div className="mt-2">
                <TranscriptNotice
                  tone="neutral"
                  icon={CircleAlert}
                  message="Steps and reasoning here won't survive a reload."
                />
              </div>
            )}

          {searchNotice && (
            <div className="mt-2">
              <TranscriptNotice
                tone="neutral"
                icon={CircleAlert}
                message={
                  searchNotice === 'no-results'
                    ? 'Web search found no results.'
                    : searchNotice === 'memory-grounded'
                      ? 'Answered from your memories.'
                      : 'Answered without a web search.'
                }
                action={
                  onRegenerate
                    ? {
                        label: searchNotice === 'no-results' ? 'Retry' : 'Search the web',
                        ariaLabel:
                          searchNotice === 'no-results'
                            ? 'Retry this response with web search'
                            : 'Send this turn again with a web search required',
                        icon: RefreshCw,
                        onClick: () => onRegenerate(message.id),
                      }
                    : undefined
                }
              />
            </div>
          )}

          {!isEditing && (
            <div
              className={cn(
                'flex flex-wrap items-center gap-x-2',
                isUser ? 'mt-1 justify-end' : 'mt-2',
              )}
            >
              {!isUser && trustBoundary.privacyMode === 'local' && (
                <span
                  data-testid="message-local-boundary"
                  className="me-1 shrink-0 rounded-compact bg-muted px-1.5 py-px text-xs font-semibold text-muted-foreground"
                  title={LOCAL_BOUNDARY_TITLE}
                >
                  {LOCAL_BOUNDARY_LABEL}
                </span>
              )}
              {isUser && variantPager}
              <div
                data-testid="message-action-row"
                className={cn(
                  'flex min-w-0 max-w-full flex-wrap items-center gap-0 transition-opacity',
                  !questionOnShow && ACTION_ROW_MIN_HEIGHT,
                  !isUser && ACTION_ROW_TEXT_EDGE,
                  isUser || !isLatestTurn
                    ? 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 has-[[aria-expanded=true]]:opacity-100 [@media(hover:none)]:opacity-100'
                    : 'opacity-100',
                )}
              >
                {!message.isStreaming && !questionOnShow && (
                  <TooltipProvider delayDuration={300}>
                    {isUser && onRegenerate && !voiceModeActive && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(ACTION_BUTTON_SIZE, ACTION_BUTTON_TONE)}
                            disabled={isConversationStreaming}
                            onClick={() => onRegenerate(message.id)}
                            aria-label="Retry from this message"
                          >
                            <RefreshCw className={ACTION_ICON_SIZE} aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Retry from here</TooltipContent>
                      </Tooltip>
                    )}

                    {isUser && onEdit && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(ACTION_BUTTON_SIZE, ACTION_BUTTON_TONE)}
                            onClick={handleBeginEdit}
                            aria-label="Edit message"
                            aria-disabled={editPaused || undefined}
                            disabled={editPaused}
                          >
                            <Pencil className={ACTION_ICON_SIZE} aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {editPaused ? 'Edit when the reply finishes' : 'Edit'}
                        </TooltipContent>
                      </Tooltip>
                    )}

                    {hasReadableTurn && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(ACTION_BUTTON_SIZE, ACTION_BUTTON_TONE)}
                            onClick={handleCopy}
                            aria-label={copied ? 'Message copied' : 'Copy message'}
                          >
                            {copied ? (
                              <Check className={ACTION_ICON_SIZE} aria-hidden="true" />
                            ) : (
                              <Copy className={ACTION_ICON_SIZE} aria-hidden="true" />
                            )}
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Copy</TooltipContent>
                      </Tooltip>
                    )}

                    {!isUser && hasReadableTurn && !ratingUnavailable && !turnGoesOn && (
                      <>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className={cn(
                                ACTION_BUTTON_SIZE,
                                ACTION_BUTTON_TONE,
                                responseRating === 'up' && 'text-[var(--chat-accent-primary-text)]',
                              )}
                              onClick={() => rateResponse('up')}
                              aria-label="Good response"
                              aria-pressed={responseRating === 'up'}
                            >
                              <ThumbsUp
                                className={cn(
                                  ACTION_ICON_SIZE,
                                  responseRating === 'up' && 'fill-current',
                                )}
                                aria-hidden="true"
                              />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {responseRating === 'up' ? 'Remove rating' : 'Good response'}
                          </TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className={cn(
                                ACTION_BUTTON_SIZE,
                                ACTION_BUTTON_TONE,
                                responseRating === 'down' &&
                                  'text-[var(--chat-accent-primary-text)]',
                              )}
                              ref={thumbsDownRef}
                              onClick={() => rateResponse('down')}
                              aria-label="Bad response"
                              aria-pressed={responseRating === 'down'}
                            >
                              <ThumbsDown
                                className={cn(
                                  ACTION_ICON_SIZE,
                                  responseRating === 'down' && 'fill-current',
                                )}
                                aria-hidden="true"
                              />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>
                            {responseRating === 'down' ? 'Remove rating' : 'Bad response'}
                          </TooltipContent>
                        </Tooltip>
                        {isAgiWorkTurn && taskRunId && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <span>
                                <ComposerFeedbackDialog
                                  variant="task"
                                  runId={taskRunId}
                                  messageId={message.id}
                                  conversationId={message.sessionId ?? activeConversationId}
                                  triggerClassName={cn(
                                    ACTION_BUTTON_SIZE,
                                    ACTION_BUTTON_TONE,
                                    'inline-flex items-center justify-center rounded-md transition-colors hover:bg-[var(--chat-surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
                                    ACTION_ICON_SIZE_DESCENDANT,
                                  )}
                                />
                              </span>
                            </TooltipTrigger>
                            <TooltipContent>{AGI_WORK_FEEDBACK_LABEL}</TooltipContent>
                          </Tooltip>
                        )}
                      </>
                    )}

                    {hasTurnSources && hasReadableTurn && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(ACTION_BUTTON_SIZE, ACTION_BUTTON_TONE)}
                            onClick={openTurnSources}
                            aria-label="Show sources"
                          >
                            <BookOpen className={ACTION_ICON_SIZE} aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Sources</TooltipContent>
                      </Tooltip>
                    )}

                    {!isUser && variantPager}

                    {!isUser &&
                      !turnGoesOn &&
                      !voiceModeActive &&
                      onRegenerate &&
                      !turnFailureActions &&
                      message.metadata?.toolType !== 'image-generation' &&
                      message.metadata?.toolType !== 'video-generation' &&
                      (onRegenerateWithModel && regenerateModelOptions?.length ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className={cn(ACTION_BUTTON_SIZE, ACTION_BUTTON_TONE)}
                              aria-label="Regenerate response"
                            >
                              <RefreshCw className={ACTION_ICON_SIZE} aria-hidden="true" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start">
                            <DropdownMenuItem onClick={() => onRegenerate(message.id)}>
                              <RefreshCw className="me-2 h-4 w-4" aria-hidden="true" />
                              Try again
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel className="text-caption font-normal text-[var(--chat-text-muted)]">
                              Try again with
                            </DropdownMenuLabel>
                            {regenerateModelOptions.map((option) => (
                              <DropdownMenuItem
                                key={option.id}
                                onClick={() => onRegenerateWithModel(message.id, option.id)}
                              >
                                <span className="min-w-0 flex-1 truncate">{option.name}</span>
                                {option.id === (message.model ?? message.metadata?.model) && (
                                  <Check className="ms-2 h-4 w-4 shrink-0" aria-hidden="true" />
                                )}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : (
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className={cn(ACTION_BUTTON_SIZE, ACTION_BUTTON_TONE)}
                              onClick={() => onRegenerate(message.id)}
                              aria-label="Regenerate response"
                            >
                              <RefreshCw className={ACTION_ICON_SIZE} aria-hidden="true" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Regenerate</TooltipContent>
                        </Tooltip>
                      ))}

                    {!isUser && !voiceModeActive && onBranch && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(ACTION_BUTTON_SIZE, ACTION_BUTTON_TONE)}
                            disabled={isBranching}
                            onClick={() => onBranch(message.id)}
                            aria-label={
                              isBranching ? 'Creating branch…' : 'Branch conversation from here'
                            }
                          >
                            <GitFork className={ACTION_ICON_SIZE} aria-hidden="true" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {isBranching
                            ? 'Creating branch…'
                            : 'Branch conversation: this chat stays unchanged'}
                        </TooltipContent>
                      </Tooltip>
                    )}

                    <DropdownMenu open={moreActionsOpen} onOpenChange={setMoreActionsOpen}>
                      <DropdownMenuTrigger asChild>
                        <Button
                          ref={moreActionsRef}
                          variant="ghost"
                          size="icon"
                          className={cn(ACTION_BUTTON_SIZE, ACTION_BUTTON_TONE)}
                          aria-label="More message actions"
                        >
                          <MoreHorizontal className={ACTION_ICON_SIZE} aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align={isUser ? 'end' : 'start'}>
                        <DropdownMenuLabel className="text-caption font-normal text-[var(--chat-text-muted)]">
                          <span className="block">
                            Sent at{' '}
                            <time
                              data-testid="message-timestamp"
                              dateTime={message.timestamp.toISOString()}
                              title={message.timestamp.toLocaleString()}
                              className="tabular-nums"
                            >
                              {sentAtLabel(message.timestamp)}
                            </time>
                          </span>
                          {answeredByLabel && (
                            <span className="block truncate">{answeredByLabel}</span>
                          )}
                          {!isUser && !message.isStreaming && appliedEffortReceipt && (
                            <span data-testid="applied-effort-receipt" className="block">
                              {appliedEffortReceipt}
                            </span>
                          )}
                        </DropdownMenuLabel>
                        <DropdownMenuSeparator />
                        {!isUser && hasReadableTurn && isReadAloudSupported && onReadAloud && (
                          <DropdownMenuItem
                            disabled={Boolean(readAloudUnavailableReason)}
                            onSelect={() => onReadAloud(message.id, message.content)}
                          >
                            {isReadingAloud ? (
                              <Square className="me-2 h-4 w-4 fill-current" aria-hidden="true" />
                            ) : (
                              <Volume2 className="me-2 h-4 w-4" aria-hidden="true" />
                            )}
                            {readAloudUnavailableReason ??
                              (isReadingAloud ? 'Stop reading message' : 'Read message aloud')}
                          </DropdownMenuItem>
                        )}
                        {onPin && (
                          <DropdownMenuItem onSelect={() => onPin(message.id)}>
                            <Pin
                              className={cn(
                                'me-2 h-4 w-4',
                                message.metadata?.isPinned && 'fill-current',
                              )}
                              aria-hidden="true"
                            />
                            {message.metadata?.isPinned ? 'Unpin message' : 'Pin message'}
                          </DropdownMenuItem>
                        )}
                        {isUser && onBranch && (
                          <DropdownMenuItem
                            disabled={isBranching}
                            onClick={() => onBranch(message.id)}
                          >
                            <GitFork className="me-2 h-4 w-4" aria-hidden="true" />
                            {isBranching ? 'Creating branch…' : 'Branch conversation from here'}
                          </DropdownMenuItem>
                        )}
                        {!isUser &&
                          hasReadableTurn &&
                          !message.isStreaming &&
                          canShareAnswerText && (
                            <DropdownMenuItem
                              onClick={() => void handleShareText()}
                              data-testid="message-share"
                            >
                              <Share2 className="me-2 h-4 w-4" aria-hidden="true" />
                              {t('answerShare.shareText', 'Share answer text')}
                            </DropdownMenuItem>
                          )}
                        {!isUser && hasReadableTurn && projectAnswerSave && (
                          <DropdownMenuItem
                            disabled={savingToProject}
                            onClick={() => void saveToProject()}
                          >
                            <FolderOpen className="me-2 h-4 w-4" aria-hidden="true" />
                            {savingToProject ? 'Saving to project…' : 'Save to project'}
                          </DropdownMenuItem>
                        )}
                        {!isUser && hasReadableTurn && !message.isStreaming && (
                          <DropdownMenuItem
                            onClick={() =>
                              saveAnswerAsDocument({
                                messageId: message.id,
                                content: message.content ?? '',
                                conversationId: message.sessionId ?? activeConversationId,
                              })
                            }
                            data-testid="message-save-as-document"
                          >
                            <FileText className="me-2 h-4 w-4" aria-hidden="true" />
                            {SAVE_ANSWER_AS_DOCUMENT_LABEL}
                          </DropdownMenuItem>
                        )}
                        {!isUser && hasReadableTurn && !message.isStreaming && scheduleFromTurn && (
                          <DropdownMenuItem onClick={() => scheduleFromTurn.schedule(message.id)}>
                            <CalendarClock className="me-2 h-4 w-4" aria-hidden="true" />
                            Run this on a schedule
                          </DropdownMenuItem>
                        )}
                        {!isUser && hasReadableTurn && !message.isStreaming && saveAsSkill && (
                          <DropdownMenuItem onClick={saveAsSkill.save}>
                            <BookOpen className="me-2 h-4 w-4" aria-hidden="true" />
                            Save as skill
                          </DropdownMenuItem>
                        )}
                        {!isUser && (
                          <DropdownMenuItem
                            disabled={reported}
                            onSelect={(event) => {
                              // Radix restores focus as the menu closes, which
                              // cancels a dialog opened in the same tick, so the
                              // menu is dismissed here instead (CodeSessionMenu).
                              event.preventDefault();
                              setMoreActionsOpen(false);
                              setReportDialogOpen(true);
                            }}
                          >
                            <Flag className="me-2 h-4 w-4" aria-hidden="true" />
                            {reported
                              ? t('reportResponse.reported', 'Reported')
                              : t('reportResponse.menuItem', 'Report this response')}
                          </DropdownMenuItem>
                        )}
                        {message.metadata?.tokensUsed ? (
                          <>
                            <DropdownMenuSeparator />
                            <div className="px-2 py-1.5">
                              <TokenUsageDisplay
                                variant="detailed"
                                tokensUsed={message.metadata.tokensUsed}
                                inputTokens={message.metadata.inputTokens}
                                outputTokens={message.metadata.outputTokens}
                                model={message.metadata.model}
                                requestId={message.metadata.requestId}
                              />
                              {typeof message.metadata.totalDurationMs === 'number' && (
                                <div className="mt-1 text-xs text-muted-foreground">
                                  {(message.metadata.totalDurationMs / 1000).toFixed(1)}s
                                </div>
                              )}
                            </div>
                          </>
                        ) : null}
                        {(onDelete || canDeleteVariant) && <DropdownMenuSeparator />}
                        {canDeleteVariant && (
                          <DropdownMenuItem
                            onClick={handleDeleteVariantWithConfirm}
                            className="text-danger-text focus:text-danger-text"
                          >
                            <Trash2 className="me-2 h-4 w-4" aria-hidden="true" />
                            {isUser
                              ? 'Delete this version and what follows'
                              : 'Delete this response and what follows'}
                          </DropdownMenuItem>
                        )}
                        {onDelete && !canDeleteVariant && (
                          <DropdownMenuItem
                            onClick={handleDeleteWithConfirm}
                            className="text-danger-text focus:text-danger-text"
                          >
                            <Trash2 className="me-2 h-4 w-4" aria-hidden="true" />
                            Delete
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TooltipProvider>
                )}
              </div>
              {!isUser && showModelName && answeredByChipLabel && (
                <span
                  data-testid="message-answered-by"
                  className="min-w-0 flex-1 basis-0 truncate text-caption leading-tight text-[var(--chat-text-muted)]"
                >
                  {answeredByChipLabel}
                </span>
              )}
              {!isUser &&
                trustBoundary.privacyMode === 'local' &&
                message.metadata?.localPersonalContextMissing === true && (
                  <span
                    data-testid="message-local-context-missing"
                    className="basis-full text-xs text-muted-foreground"
                  >
                    {LOCAL_PERSONAL_CONTEXT_MISSING}
                  </span>
                )}
              {!isUser && ratingDetailsOpen && (
                <ResponseRatingDetails
                  ref={ratingDetailsRef}
                  messageId={message.id}
                  onSubmit={submitRatingDetails}
                  onClose={closeRatingDetails}
                  autoFocus={ratingDetailsFocus}
                  className="mt-2 basis-full"
                />
              )}
            </div>
          )}
        </div>
        {/* closes .message-inner */}
      </div>
    </motion.div>
  );
  return isUser ? (
    bubble
  ) : (
    <ConnectorConnectProvider value={connectHandler}>
      <MessageMailSendScope messageId={message.id} metadata={message.metadata}>
        {bubble}
      </MessageMailSendScope>
    </ConnectorConnectProvider>
  );
};

/**
 * Attachment descriptors, compared field by field: the parent hands this
 * component a freshly built array, and a finished upload must still re-render.
 */
function attachmentsEqual(prev?: Attachment[], next?: Attachment[]): boolean {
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
      left.url !== right.url ||
      left.thumbnailUrl !== right.thumbnailUrl
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Every tool entry, not a sample of the ends: Approve or Reject flips one
 * entry, usually an interior one, and must re-render at once.
 */
function toolEntriesEqual(prev?: ToolEntry[], next?: ToolEntry[]): boolean {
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
      a.requiresApproval !== b.requiresApproval ||
      a.approvalReview !== b.approvalReview ||
      a.approved !== b.approved ||
      a.parameters !== b.parameters ||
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

/**
 * Metadata equality without serializing the bag, which runs once per streamed
 * token per visible message. Reference identity is the right test for the
 * object-valued spines because the store patches metadata immutably
 * (`{ ...m.metadata, ...patch }` in web-chat-store) and the activity reducer
 * returns a new object for every event it applies, so `!==` means "changed"
 * with no traversal.
 */
function metadataEqual(prev: Message['metadata'], next: Message['metadata']): boolean {
  if (prev === next) return true;
  return (
    prev?.isPinned === next?.isPinned &&
    prev?.reaction === next?.reaction &&
    prev?.model === next?.model &&
    prev?.requestedModel === next?.requestedModel &&
    prev?.tokensUsed === next?.tokensUsed &&
    prev?.inputTokens === next?.inputTokens &&
    prev?.outputTokens === next?.outputTokens &&
    prev?.cost === next?.cost &&
    prev?.thinkingContent === next?.thinkingContent &&
    prev?.isThinkingStreaming === next?.isThinkingStreaming &&
    prev?.thinkingDurationSeconds === next?.thinkingDurationSeconds &&
    prev?.thinkingSegments === next?.thinkingSegments &&
    prev?.thinkingSteps === next?.thinkingSteps &&
    prev?.agentActivity === next?.agentActivity &&
    prev?.cloudApproval === next?.cloudApproval &&
    prev?.research === next?.research &&
    prev?.council === next?.council &&
    prev?.agiWorkPlan === next?.agiWorkPlan &&
    prev?.agiWorkPlanReview === next?.agiWorkPlanReview &&
    prev?.generatedFiles === next?.generatedFiles &&
    prev?.generatedFile === next?.generatedFile &&
    prev?.artifactManifest === next?.artifactManifest &&
    prev?.computeSession === next?.computeSession &&
    prev?.documentData === next?.documentData &&
    prev?.searchResults === next?.searchResults &&
    prev?.isSearching === next?.isSearching &&
    prev?.isExecutingCode === next?.isExecutingCode &&
    prev?.codeExecutionResult === next?.codeExecutionResult &&
    prev?.citations === next?.citations &&
    prev?.paywall === next?.paywall &&
    prev?.interactiveCards === next?.interactiveCards &&
    prev?.connectorOffer === next?.connectorOffer &&
    prev?.imageUrl === next?.imageUrl &&
    prev?.imageData === next?.imageData &&
    prev?.imageGenPrompt === next?.imageGenPrompt &&
    prev?.imageGenAspect === next?.imageGenAspect &&
    prev?.imageGenModel === next?.imageGenModel &&
    prev?.imageRetryAt === next?.imageRetryAt &&
    prev?.videoUrl === next?.videoUrl &&
    prev?.videoTaskId === next?.videoTaskId &&
    prev?.videoStatus === next?.videoStatus &&
    prev?.videoProvider === next?.videoProvider &&
    prev?.videoModel === next?.videoModel &&
    prev?.videoProgress === next?.videoProgress &&
    prev?.imageStage === next?.imageStage &&
    prev?.videoError === next?.videoError &&
    prev?.videoRetryable === next?.videoRetryable &&
    prev?.thumbnailUrl === next?.thumbnailUrl &&
    prev?.toolResult === next?.toolResult &&
    prev?.toolType === next?.toolType &&
    prev?.sendReplay === next?.sendReplay &&
    prev?.reasoningRequested === next?.reasoningRequested &&
    prev?.mcpContext === next?.mcpContext &&
    prev?.metadataNotSaved === next?.metadataNotSaved &&
    prev?.contentSaveConflict === next?.contentSaveConflict &&
    prev?.secretRedactionCount === next?.secretRedactionCount &&
    prev?.truncatedAttachments === next?.truncatedAttachments &&
    toolEntriesEqual(prev?.tools, next?.tools)
  );
}

/**
 * MessageBubble with memoization to prevent unnecessary re-renders.
 *
 * Custom comparison function checks:
 * - message.id, message.content, message.role, message.timestamp, attachments
 * - Callback references (onEdit, onRegenerate, etc.)
 * - every metadata field the component actually renders
 */
/**
 * The answer text without an unclosed trailing block that starts at
 * `blockStart` in the raw content. The answer may be shorter than the content
 * (tool-step notes are split off its front), so the block is matched from the
 * end; if the two do not line up the answer is returned untouched.
 */
function withoutTrailingBlock(answer: string, content: string, blockStart: number): string {
  const tail = content.slice(blockStart);
  if (!tail || !answer.endsWith(tail)) return answer;
  return answer.slice(0, answer.length - tail.length).trimEnd();
}

/**
 * The answer text before a block that is still streaming. When the answer and
 * the content do not line up, the raw content before the block is used, so the
 * growing fence never reaches the chat body.
 */
function proseBeforeOpenBlock(answer: string, content: string, blockStart: number): string {
  const tail = content.slice(blockStart);
  if (tail && answer.endsWith(tail)) return answer.slice(0, answer.length - tail.length).trimEnd();
  return content.slice(0, blockStart).trimEnd();
}

export const MessageBubble = React.memo(MessageBubbleComponent, (prev, next) => {
  // Return true if props are EQUAL (skip re-render), false if different (re-render)

  // Check message identity
  if (
    prev.message.id !== next.message.id ||
    prev.message.content !== next.message.content ||
    prev.message.role !== next.message.role
  ) {
    return false;
  }

  // Check timestamp (may update for streaming messages)
  if (prev.message.timestamp.getTime() !== next.message.timestamp.getTime()) {
    return false;
  }

  // Streaming flag flip must re-render even when content is unchanged (it
  // drives the action row, the live-artifact overlay teardown, and the
  // streaming placeholder).
  if (prev.message.isStreaming !== next.message.isStreaming) {
    return false;
  }

  if (!attachmentsEqual(prev.message.attachments, next.message.attachments)) return false;

  if (!metadataEqual(prev.message.metadata, next.message.metadata)) return false;

  // Check callback references (they should be memoized by parent)
  if (prev.onEdit !== next.onEdit) return false;
  if (prev.onFenceEdit !== next.onFenceEdit) return false;
  if (prev.onRegenerate !== next.onRegenerate) return false;
  if (prev.onDelete !== next.onDelete) return false;
  if (prev.onDeleteVariant !== next.onDeleteVariant) return false;
  if (prev.countVariantFollowers !== next.countVariantFollowers) return false;
  if (prev.onPin !== next.onPin) return false;
  if (prev.ratingUnavailable !== next.ratingUnavailable) return false;
  if (prev.onReact !== next.onReact) return false;
  if (prev.onBranch !== next.onBranch) return false;
  if (prev.onReadAloud !== next.onReadAloud) return false;
  if (prev.readAloudUnavailableReason !== next.readAloudUnavailableReason) return false;
  if (prev.onRegenerateImage !== next.onRegenerateImage) return false;
  if (prev.onResumeVideo !== next.onResumeVideo) return false;
  if (prev.onRetryVideo !== next.onRetryVideo) return false;
  if (prev.onSelectVariant !== next.onSelectVariant) return false;
  if (prev.onAgiWorkPlanDecision !== next.onAgiWorkPlanDecision) return false;
  if (prev.isRetryingResearch !== next.isRetryingResearch) return false;

  // Check flags
  if (prev.isBranching !== next.isBranching) return false;
  if (prev.branchNavigation !== next.branchNavigation) return false;
  // A comparator that does not name a prop swallows every
  // update to it. Regenerating turns a 1/1 into a 2/2 without touching the
  // message, so the pager would keep reporting the count it first rendered.
  if (prev.variantInfo !== next.variantInfo) return false;
  if (prev.isConversationStreaming !== next.isConversationStreaming) return false;
  if (prev.isReadingAloud !== next.isReadingAloud) return false;
  if (prev.isReadAloudSupported !== next.isReadAloudSupported) return false;
  if (prev.isLatestTurn !== next.isLatestTurn) return false;
  if (prev.isSuperseded !== next.isSuperseded) return false;
  if (prev.onFollowUp !== next.onFollowUp) return false;
  if (prev.onRegenerateWithModel !== next.onRegenerateWithModel) return false;
  if (prev.regenerateModelOptions !== next.regenerateModelOptions) return false;
  if (prev.hasBranches !== next.hasBranches) return false;
  if (prev.animationIndex !== next.animationIndex) return false;

  // All props are equal, skip re-render
  return true;
});
