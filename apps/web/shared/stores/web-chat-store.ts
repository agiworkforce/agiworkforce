'use client';

/**
 * Canonical web chat store for the main chat page flow.
 *
 * Used by: WebChatPage, useChatStream, useConversations, ChatSettings,
 * CommandPalette, and localByokHandoff.
 *
 * Persist key: 'agiworkforce-web-chat' (durable chat preferences and bounded recovery state).
 *
 * Related stores (distinct purposes, different shapes -- do NOT merge):
 *   - shared/stores/chat-store.ts         (MGX-style conversation store; persist key 'agi-chat-store')
 *   - packages/ui/unified-chat/src/stores/chatStore.ts  (shared package, persist key 'agi-web-chat')
 */

import { create } from 'zustand';
import { devtools, persist, createJSONStorage } from 'zustand/middleware';
import {
  AGI_WORK_MODE,
  getModelMetadataById,
  isAutoModeModelId,
  normalizeModelId,
  type ArtifactManifest,
  type ClarifyQuestion,
  type ComputeSession,
  type GeneratedFile,
} from '@agiworkforce/types';
import type { AgentActivityState } from '@agiworkforce/client-runtime';
import type { ArtifactDerivationPolicy } from '@agiworkforce/artifacts';
import type {
  CloudAgentWorkMode,
  CloudToolApprovalProjection,
  CouncilConfig,
  CouncilMessageReference,
  ManagedCloudAgentRunReference,
  WorkWithheldReason,
} from '@agiworkforce/cloud-contracts';
import type {
  InteractiveCard,
  ProjectFileCitation,
  ResearchGap,
  ResearchRunConfig,
  ResearchStep,
} from '@agiworkforce/types';
import type { PastChatCitation } from '@agiworkforce/types';
import type { CitationOffsets } from '@agiworkforce/unified-chat/message-sources';
import type { FreeModelHandoffReasonCode } from '@/lib/chat-fallback-reason';
import type { ChatOutputFormat } from '@/lib/chat-output-format';
import type { AgentEventSource, CloudWorkMode, ManagedMemoryCitations } from '@agiworkforce/types';
import type { ManagedMediaImageAspectRatio } from '@agiworkforce/cloud-contracts';
import type { QueuedFollowUp } from '@/features/chat/lib/queued-follow-ups';
import type { ContextWindowNotice, RunningChatReference } from '@agiworkforce/cloud-contracts';
import type { ConnectorOffer } from '@agiworkforce/cloud-contracts';
import { noteConversationContinues } from './conversation-continuity';
import type {
  PaywallSlot,
  SendReplayMetadata,
  ToolEntry,
  WebSearchResults,
} from '@/features/chat/types/message-metadata';
import {
  accountUsageBlockEqual,
  type AccountUsageBlock,
} from '@/features/chat/stores/account-usage-block';
import type {
  AgiWorkExcludableTool,
  AgiWorkPlanReview,
  AgiWorkPlanStep,
} from '@/features/chat/utils/agiwork-plan';
import {
  ANSWER_DELETED_METADATA_KEY,
  appendToThread,
  lineAfterRemoval,
  questionLeftUnanswered,
  resolveLeafForSibling,
  resolveSurvivingLeaf,
  resolveVisibleThread,
  stampLinearParents,
  subtreeIds,
} from '@/features/chat/lib/messageThread';

export interface ImageVersion {
  imageUrl: string;
  prompt?: string;
  aspect?: string;
  model?: string;
}

/**
 * The composer's send options, isolated per conversation. They live here, not
 * in the composer, because `WebChatPage` renders the composer in the two
 * branches of an `isEmptyChat` ternary: the first send swaps instances, and
 * component state would reset every toggle from message 2 onward.
 */
export interface ComposerToggleState {
  webSearchEnabled: boolean;
  researchEnabled: boolean;
  /** Arms Council for the next send. Off again once that send is accepted. */
  councilEnabled?: boolean;
  /** The council the person set up for this chat; absent or null is the Default Council. */
  councilConfig?: CouncilConfig | null;
  codeExecutionEnabled: boolean;
  officeCreationEnabled: boolean;
  officeOutputFormat: ChatOutputFormat | null;
  /** Image-generation composer mode (routes to the media harness, not chat). */
  imageMode: boolean;
  /** Video-generation composer mode. Mutually exclusive with `imageMode`. */
  videoMode: boolean;
  /**
   * Exact server-catalog skill name selected for this conversation, or null.
   * Only the name is stored: it is the sole field the send path reads, and the
   * catalog owns the body.
   */
  selectedSkillName: string | null;
  pendingImageSettings: {
    modelId: string | null;
    aspectRatio: ManagedMediaImageAspectRatio | null;
  } | null;
  /** The limits of a past task whose goal is loaded to run again; null for every other draft. */
  taskRerun: TaskRerunScope | null;
  deviceStepsEnabled?: boolean;
  /**
   * Image mode's model, shape and transparency. Held here, not in component
   * state, so the first send of a new chat (which remounts the composer under
   * the new conversation) keeps them; the pending bucket is adopted as a whole.
   */
  imageSettings?: ComposerImageSettings;
}

export interface ComposerImageSettings {
  /** The model shown and sent; '' is Automatic, the server's choice. */
  modelId: string;
  /** The model the user picked, restored when a refresh briefly drops it. */
  explicitModelId: string;
  aspectRatio: 'auto' | ManagedMediaImageAspectRatio;
  transparent: boolean;
}

export interface TaskRerunScope {
  constraints: string;
  deliverable: string;
  excludedTools: AgiWorkExcludableTool[];
}

/**
 * Baseline for a conversation that has no stored composer state yet.
 *
 * Managed Web search is an ambient capability: when the selected model and
 * deployment can search, the composer keeps it enabled automatically. The
 * capability effect in ChatComposerNew turns this off only when there is no
 * honest search path for the selected model/deployment.
 */
export const DEFAULT_COMPOSER_TOGGLES: ComposerToggleState = Object.freeze({
  webSearchEnabled: true,
  researchEnabled: false,
  codeExecutionEnabled: false,
  officeCreationEnabled: false,
  officeOutputFormat: null,
  imageMode: false,
  videoMode: false,
  selectedSkillName: null,
  taskRerun: null,
  pendingImageSettings: null,
});

/**
 * Council answers with its own team, so a choice that belongs to a single
 * model's turn and an armed Council never stand together: the later one wins.
 */
function withExclusiveCouncil(updates: Partial<ComposerToggleState>): Partial<ComposerToggleState> {
  if (updates.councilEnabled) {
    return {
      ...updates,
      researchEnabled: false,
      codeExecutionEnabled: false,
      officeCreationEnabled: false,
      officeOutputFormat: null,
      imageMode: false,
      videoMode: false,
      selectedSkillName: null,
      taskRerun: null,
    };
  }
  return updates.researchEnabled ||
    updates.codeExecutionEnabled ||
    updates.officeCreationEnabled ||
    updates.imageMode ||
    updates.videoMode ||
    updates.selectedSkillName ||
    updates.taskRerun
    ? { ...updates, councilEnabled: false }
    : updates;
}

/**
 * Deep Research run state persisted on the assistant message. Populated from
 * `x_research_status` SSE events while streaming and saved with the message so
 * a research report survives reload with its activity summary intact.
 */
export interface MessageResearchState {
  phase:
    | 'planning'
    | 'awaiting_approval'
    | 'searching'
    | 'synthesizing'
    | 'paused'
    | 'complete'
    | 'error'
    | 'interrupted';
  /** Human-readable phase label (e.g. "Searching the web (round 2)"). */
  label?: string;
  iteration?: number;
  maxIterations?: number;
  /** Total web searches observed across the run. */
  searches?: number;
  /** The search cap this run is bounded by, so the count can be shown as progress. */
  maxSearches?: number;
  /** Deduped source count. */
  sources?: number;
  elapsedMs?: number;
  /** The gathering round in progress, counted from 1, and how many the run may take. */
  round?: number;
  maxRounds?: number;
  /** The request the run's report is stored under, for its settled cost. */
  requestId?: string;
  startedAt?: string;
  /** AGI credits the Cloud usage ledger settled for the run, once it has. */
  credits?: number;
  /** Honest error summary when the run failed mid-way. */
  error?: string;
  /**
   * The run's research plan (additive `x_research_plan` SSE event): the
   * queries the planning turn committed to, plus the follow-up
   * and synthesis steps the loop really executed, each with live status.
   * Absent for a run that predates the event or whose plan could not be parsed.
   */
  steps?: ResearchStep[];
  gaps?: ResearchGap[];
  /**
   * Sources this run gathered, carried forward when the user retries an
   * errored/interrupted run so the retry does not re-search what already
   * succeeded.
   */
  sourcesForRetry?: Array<{ url: string; title?: string; snippet?: string; retrievedAt?: string }>;
  runConfig?: ResearchRunConfig;
  /** Clarifying questions the plan asked; answered before the run searches. */
  questions?: string[];
  /** The same questions with choices, asked on a card before the plan is shown. */
  clarify?: ClarifyQuestion[];
  /** A short title the planning turn gave the research. */
  planTitle?: string;
  /**
   * The id the run's latest plan event carried. A continuation sends it back as
   * `research_resume.run_id`; without it the server counts a new run.
   */
  runId?: string;
}

// Types
/**
 * A single reasoning segment within one assistant turn. Multiple segments occur
 * when the model interleaves thinking with tool calls. Rendered by ThinkingBlock.
 */
export interface ThinkingSegment {
  id: string;
  content: string;
  isStreaming: boolean;
  startedAt: string;
  completedAt: string | null;
  durationSeconds?: number;
}

/**
 * One tool/provider-generated file announced by the `x_generated_files` SSE
 * delta. `uri` is the authenticated SAME-ORIGIN `/api/files/{id}` route (the
 * only url shape the PDF/image renderer gates accept), except in the
 * pre-migration fallback where it is the raw storage URL (download only).
 */
export interface GeneratedFileMetadataEntry {
  id: string;
  fileName: string;
  mimeType: string;
  uri: string;
  byteCount: number;
  /** Coarse icon kind: pdf | docx | xlsx | pptx | csv | json | markdown | html | image | archive | other */
  kind: string;
  /** SHA-256 of the stored bytes (integrity verification across surfaces). */
  checksumSha256?: string;
  renderIdentity?: string;
  /** Server-owned UI classification: editable/renderable source vs byte deliverable. */
  surface?: 'artifact' | 'file';
  /** Whether the owning surface can offer an inline preview for this descriptor. */
  previewable?: boolean;
}

export interface PendingImage {
  requestKey: string;
  requestedAt: string;
  prompt: string;
  aspect: string;
  model?: string;
}

export interface MessageMetadata {
  /** On a question whose last answer was deleted, so it does not read as one never answered. */
  answerDeleted?: boolean;
  /** On a question, the run last started to answer it. The server writes it. */
  answeringRunId?: string;
  contentSaveConflict?: boolean;
  assistantContentEdit?: string;
  /** The model id the composer asked for, so a reloaded turn still says Auto picked its answer. */
  requestedModel?: string;
  artifactDerivation?: ArtifactDerivationPolicy;
  /** What a question to a model on this device is about, read by that model and not shown. */
  localReference?: string;
  /**
   * D-2026-09-05-06. The model Auto left, and why, when this turn escalated off
   * the conversation's pinned model. Persisted, so the receipt survives a
   * reload; absent on every turn that did not move.
   */
  movedFromModel?: string;
  movedReason?: string;
  /** The reasoning effort this turn ran at, from `X-AGI-Effort-Applied`. */
  appliedEffort?: string;
  /** The effort the person picked, present only when the turn ran below it. */
  requestedEffort?: string;
  /** User-pinned message flag; persisted to messages.metadata and synced cross-device. */
  isPinned?: boolean;
  /** Explicit trust-boundary labels for cross-mode handoff and persisted evidence. */
  privacyMode?: 'local' | 'byok' | 'managed';
  providerMode?: 'Local' | 'DirectByok' | 'ManagedGateway' | 'ManagedNative';
  localPersonalContextMissing?: boolean;
  sharedAttachments?: Array<{ name: string; type?: string; mimeType?: string }>;
  /** Provider model label when persisted with metadata rather than the top-level message. */
  model?: string;
  /** Provider that served the turn, written into metadata by turn persistence. */
  provider?: string;
  /** The routing lane that served this turn, when the router explicitly named one. */
  routeLane?: string;
  /** The server would have run this turn as Work on a plan that includes it. */
  workWithheld?: WorkWithheldReason;
  /** The router read this turn as research; the answer offers a Deep Research run. */
  researchOffer?: boolean;
  /** On a turn the plan refused because another answer runs: the chat to open and stop it in. */
  runningChat?: RunningChatReference;
  /** Set by the server on the message of a research plan the person cancelled. */
  researchPlanCancelled?: boolean;
  /** The chat passed the share of its plan budget at which a new chat is offered; it still takes messages. */
  contextWindow?: ContextWindowNotice;
  /** The apps this reply offers to connect, from `X-AGI-Connector-Offer`. */
  connectorOffer?: ConnectorOffer;
  /** The substitution code of a reply another model wrote, saved once that reply has text. */
  fallbackReason?: string;
  /**
   * Per-turn usage, lifted from the PERSISTED `web_messages.input_tokens` /
   * `output_tokens` columns by `toChatMessage` on conversation load. There is
   * no terminal `x_usage` stream frame, one was built and reverted for
   * breaking response-builder byte parity (docs/decisions/wire-or-cut.md,
   * "Per-message token/cost"), so these arrive with the persisted row, not
   * mid-stream, and stay absent for temporary chats.
   */
  tokensUsed?: number;
  inputTokens?: number;
  outputTokens?: number;
  /** No producer today: no wire field carries either count to the client. */
  reasoningTokens?: number;
  cachedInputTokens?: number;
  /**
   * Estimated cost of this turn, in cents. No producer: managed cost stays
   * server-side (`parseManagedUsageSummaryResponse` projects `/api/usage*` to
   * percentages; the completion response omits `cost_cents`).
   */
  cost?: number;
  /** Wall-clock time from request start to stream completion, in ms. No producer yet. */
  totalDurationMs?: number;
  /** Local -> BYOK handoff evidence persisted on the fork system message. */
  handoffDraftId?: string;
  handoffPreviewHashSha256?: string;
  handoffSourceConversationId?: string;
  /** Raw extended thinking text rendered by ThinkingBlock */
  thinkingContent?: string;
  /** Collapsible thinking summary steps rendered by assistant messages. */
  thinkingSteps?: string[];
  /** True while thinking content is still streaming */
  isThinkingStreaming?: boolean;
  /** ISO timestamp when thinking started */
  thinkingStartedAt?: string;
  /** ISO timestamp when thinking completed */
  thinkingCompletedAt?: string;
  /** Stable thinking duration in seconds (persisted so reload shows "Thought for Ns"). */
  thinkingDurationSeconds?: number;
  /**
   * Ordered reasoning segments for a single turn. Populated only when the model
   * emits MORE THAN ONE `<thinking>` block (e.g. interleaved thinking around tool
   * calls) so the transcript renders each block as a flow instead of one blob.
   * Single-block turns leave this undefined and use `thinkingContent`.
   */
  thinkingSegments?: ThinkingSegment[];
  /** True while a server-managed web search is in progress */
  isSearching?: boolean;
  /** Web search results from server-managed tools */
  searchResults?: WebSearchResults;
  /**
   * Project knowledge passages this turn was given, each with the page or
   * heading trail it came from. Server-decided, so the client only carries it.
   */
  projectSources?: ProjectFileCitation[];
  /**
   * The earlier conversations this turn's recall quoted. Server-decided, so the
   * client only carries it.
   */
  pastChatSources?: PastChatCitation[];
  memoryCitations?: ManagedMemoryCitations;
  /**
   * The client's post-stream metadata save failed and was not retried, so what
   * is on screen is richer than what a reload will show.
   *
   * Client-only, and it cannot be otherwise: it describes a write that did not
   * happen. The server now persists this turn's cited sources itself, so the
   * loss this flag reports is the tool timeline, the reasoning blocks and the
   * generated-file list.
   */
  metadataNotSaved?: true;
  citations?: Array<{ type?: string; cited_text?: string; title?: string; url?: string }>;
  /** Where each citation arrived in the answer, so a `[n]` resolves to the page it closes. */
  citationOffsets?: CitationOffsets;
  /** True when this turn's request asked the model to reason, stamped at send time. */
  reasoningRequested?: boolean;
  /** True when this turn's request had web search on, stamped at send time. */
  webSearchRequested?: boolean;
  /**
   * True when the user's own words asked for a search, stamped at send time.
   * A toggle left on is a standing preference, not an instruction for this
   * turn, so only this distinguishes a search that failed the user from one
   * they never asked for.
   */
  webSearchAskedInText?: boolean;
  /**
   * True when the user asked for the sources to be listed in the answer itself,
   * stamped at send time, so the renderer keeps that list instead of dropping it
   * as a copy of the one drawn under the answer.
   */
  sourceListAskedInText?: boolean;
  /** Safe replay metadata used to regenerate a turn without storing raw skill bodies. */
  sendReplay?: SendReplayMetadata;
  /**
   * On a user message: the explicit choice that sent it to Auto while a free
   * model was selected. Regenerate and edit read it, because the replay options
   * above do not record that a search was asked for outright.
   */
  freeModelHandoff?: FreeModelHandoffReasonCode;
  /** Durable owner-scoped attachment descriptors; raw bytes stay in object storage. */
  attachments?: Attachment[];
  mcpContext?: {
    prompt?: {
      connectorId: string;
      name: string;
      arguments?: Record<string, string>;
      argumentsOmitted?: boolean;
    };
    resources?: Array<{ connectorId: string; uri: string; name?: string }>;
  };
  /** True while server-managed code execution is running */
  isExecutingCode?: boolean;
  /** Tool activity timeline rendered below assistant messages. */
  tools?: MessageToolEntry[];
  /** What a voice answer said aloud; the content keeps the written answer. */
  voiceCaption?: string;
  /**
   * Canonical Cloud agent-run activity projected from validated
   * `delta.x_agent_event` envelopes. New clients render this one inline spine;
   * `tools` remains only as a compatibility fallback while old emitters drain.
   */
  agentActivity?: AgentActivityState;
  /** Durable server run + replay cursor for reconnecting this Cloud turn. */
  cloudAgentRun?: ManagedCloudAgentRunReference;
  /**
   * Structured, answerable transcript cards produced by a server tool call.
   *
   * Typed as the parsed union, so an entry is either `recognized: true` with a
   * validated body or `recognized: false` carrying only its envelope and the
   * server-authored `fallback`. A card this build cannot render still persists
   * and still renders its fallback text, a validation gap costs the user the
   * widget, never the answer.
   */
  interactiveCards?: InteractiveCard[];
  interactiveCardTextOffsets?: Record<string, number>;
  /** Reply text length when each tool step started; text before a step is a status note. */
  toolTextOffsets?: number[];
  /** Reply text length when each provider-run tool started; read only by the bubble. */
  providerToolTextOffsets?: number[];
  interactiveCardsResumed?: boolean;
  interactiveCardSubmissionErrors?: Record<string, string>;
  /**
   * Safe cross-surface projection of a suspended approval checkpoint. The
   * server-owned run remains authoritative; null explicitly clears stale
   * approval cards after the run advances.
   */
  cloudApproval?: CloudToolApprovalProjection | null;
  /** Deep Research run state (activity header + persistence). */
  research?: MessageResearchState;
  /** The council that wrote this answer or is writing it; its state is read from the council itself. */
  council?: CouncilMessageReference;
  /**
   * Work plan queue (additive `x_agiwork_plan` SSE event): the
   * steps the planning turn committed to, with live status as execution
   * proceeds. Whole-plan, last-write-wins. Absent for a run that predates the
   * event or whose plan could not be parsed.
   */
  agiWorkPlan?: AgiWorkPlanStep[];
  /** The goal the plan was made for, and whether the run is waiting for the plan's approval. */
  agiWorkPlanReview?: AgiWorkPlanReview;
  /** Code execution result from server-managed code_execution_20260120 tool */
  codeExecutionResult?: {
    stdout: string;
    stderr: string;
    returnCode: number;
    images?: Array<{ mediaType: string; data: string }>;
  };
  /** Generated-file provenance for artifact workbench rendering. */
  computeSession?: ComputeSession;
  generatedFile?: GeneratedFile;
  artifactManifest?: ArtifactManifest;
  /**
   * Files produced by tool/provider runs this turn (`x_generated_files` SSE
   * delta). Images render inline (thumbnail + lightbox), source artifacts feed
   * the artifact workbench, PDFs feed the PDF viewer, CSVs the spreadsheet
   * renderer, and non-previewable binaries remain honest download chips.
   * Persisted in messages.metadata so a reload re-renders them.
   */
  generatedFiles?: GeneratedFileMetadataEntry[];
  documentData?: { title?: string; content?: string; [key: string]: unknown };
  /** Persisted user reaction (stored in cloud messages.metadata) */
  reaction?: 'thumbsUp' | 'thumbsDown' | null;
  /**
   * Inline paywall rendered in place of an assistant message when a gated
   * feature is requested. The shape is owned by `PaywallSlot`, which is what
   * `resolveQuotaPaywallSlot` builds and what the card consumes; the store had
   * an inline copy of it that silently dropped every field added since.
   */
  paywall?: PaywallSlot;
  /**
   * On a question the account's usage limit refused: the limit as the refusal
   * stated it, so a reload names it again instead of offering Retry.
   */
  usageRefusal?: PaywallSlot;
  /**
   * How the assistant turn ended, for the Continue Generation affordance.
   * Values: OpenAI-wire finish reasons ('stop' | 'length' | 'tool_calls' | ...),
   * the legacy Anthropic passthrough 'max_tokens', or the client-only marker
   * 'stopped' (user aborted mid-stream with partial content). Persisted with
   * the message so a truncated turn still offers Continue after reload.
   * See features/chat/lib/continue-generation.ts for the continuable predicate.
   */
  finishReason?: string;
  /**
   * Classified payload from an additive `x_stream_error` SSE delta: the
   * provider failed mid-stream (after the response had already committed a
   * 200), so the turn ends with only partial content and no other visible
   * signal (the server still sends a clean `[DONE]`; `finish_reason` cannot
   * reliably say 'error', see packages/ui/unified-chat's `hasStreamError` doc
   * comment). `code`/`retryable` are surfaced when the provider adapter
   * supplied them, so the failure stays diagnosable later and the retry
   * affordance has something to condition on. Drives a "response may be
   * incomplete" notice + regenerate affordance instead of silently
   * rendering the partial as a normal completion. Persisted so the notice
   * survives reload.
   */
  streamError?: {
    message: string;
    code?: string;
    retryable?: boolean;
    /** Present only when the upstream response itself named a wait. */
    retryAfterSeconds?: number;
    /** The id the same failure carries in the server log, for the reader to quote. */
    requestId?: string;
  };
  errorCode?: string;
  /** Media tool type for inline rendering (e.g. 'image-generation'). */
  toolType?: string;
  /** Generated image URL; displayed inline when toolType === 'image-generation'. */
  imageUrl?: string;
  /** Original prompt used to generate the image (persisted for edit/re-generate). */
  imageGenPrompt?: string;
  /** Aspect ratio requested when the image was generated. */
  imageGenAspect?: string;
  /** Model id used for image generation. */
  imageGenModel?: string;
  /** Where an image turn is while it runs; the result replaces it. */
  imageStage?: 'sending' | 'generating' | 'saving';
  /** Bounded ISO instant before which provider-directed image retry should stay disabled. */
  imageRetryAt?: string;
  /** Durable server job that Try again resumes on its existing reservation instead of starting a new generation. */
  imageJobId?: string;
  /** An image asked for and not received yet, which a reloaded page finds again by its key. */
  imagePending?: PendingImage;
  imageVersions?: ImageVersion[];
  /**
   * Generated video URL. Displayed inline when toolType === 'video-generation';
   * its ABSENCE while the tool is running is what drives MessageBubble's
   * shimmering placeholder, so it must stay unset until the task completes.
   */
  videoUrl?: string;
  /** Poster frame for the generated video, when the provider returned one. */
  thumbnailUrl?: string;
  /** Opaque owner-scoped AGI job id; safe to poll after a page reload. */
  videoTaskId?: string;
  /** Durable public job state projected by Workflow/status reconciliation. */
  videoStatus?: 'queued' | 'processing' | 'completed' | 'failed';
  /** Canonical provider identity selected by the server. */
  videoProvider?: 'google' | 'runway' | 'openrouter';
  /** Canonical catalog model identity selected by the server. */
  videoModel?: string;
  /** Aspect ratio requested when the video was generated; sizes the shimmer placeholder. */
  videoAspect?: string;
  videoResolution?: string;
  videoDurationSecs?: number;
  /** Which image conditioning the request carried; the images themselves are never persisted. */
  videoInputKind?: 'first_frame' | 'reference';
  /** Latest provider progress reported by the durable reconciler. */
  videoProgress?: number;
  /** Durable terminal error projected by the server. */
  videoError?: string;
  /** True only when the prior video attempt is terminal and safe to start again. */
  videoRetryable?: boolean;
}

// One shape for a tool call in a message, owned by the message metadata types.
export type MessageToolEntry = ToolEntry;

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt: string;
  /**
   * The message this one replies to, from `web_messages.parent_id`. Null or
   * absent on a conversation that has never branched, which is every
   * conversation until its first regenerate or edit.
   */
  parentId?: string | null;
  model?: string;
  provider?: string;
  /**
   * Stable substitution code from `X-AGI-Fallback-Reason` when the server served
   * this turn on a model other than the one the user picked. Set when the reply's
   * first text arrives; the saved reply keeps it as `metadata.fallbackReason`.
   */
  fallbackReason?: string;
  /**
   * Which lane served this turn, from `X-AGI-Route-Lane`. Persisted in message
   * metadata when the router names one; absent means "no claim to make" rather
   * than "managed".
   */
  routeLane?: string;
  /**
   * The model id the composer asked for, kept beside the served `model` so a
   * turn can say Auto picked its answer. Saved in the turn's metadata.
   */
  requestedModel?: string;
  /** The server ran this turn as a task. Per-turn and not persisted. */
  ranAsTask?: boolean;
  /**
   * Whether this task is running on the durable transport, from
   * `X-AGI-Tool-Loop`. Set only for a task, where the run is presented as work
   * that continues without the tab; false means it does not, and the reader is
   * owed that correction. Per-turn and not persisted.
   */
  turnDetachable?: boolean;
  /**
   * This page picked the reply up from its run after a reload, so the saved reply can hold more
   * than is shown; the next read of the chat takes it. Never saved.
   */
  followedAfterReload?: boolean;
  secretRedactionCount?: number;
  truncatedAttachments?: string[];
  /**
   * Per-turn usage as PERSISTED on the messages row (`input_tokens` /
   * `output_tokens`), written by the server's assistant-turn persistence and
   * returned by the conversation load path.
   */
  inputTokens?: number;
  outputTokens?: number;
  isStreaming?: boolean;
  attachments?: Attachment[];
  reactions?: { type: 'thumbsUp' | 'thumbsDown'; userId: string }[];
  error?: boolean;
  metadata?: MessageMetadata;
}

export interface Attachment {
  id: string;
  /** Owner-scoped media_assets id used by the server to hydrate provider input. */
  assetId?: string;
  type: 'image' | 'file';
  name: string;
  size?: number;
  mimeType?: string;
  content?: string; // Base64 data URL
  url?: string;
}

export interface ToolCall {
  id: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  arguments: Record<string, unknown>;
  startedAt?: string;
  completedAt?: string;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  serverVersion?: string;
  model?: string | null;
  selectedRouteId?: string | null;
  projectId?: string | null;
  messageCount?: number;
  isTemporary?: boolean;
  /**
   * The mode this conversation was started in, derived server-side from its
   * earliest agent run. Absent until that run exists, so the turn's own signal
   * in `workModeByConversation` is the other half of the answer.
   */
  workMode?: CloudAgentWorkMode;
  needsYou?: boolean;
  /** An answer was being written here when the list was read, whichever page asked for it. */
  isAnswering?: boolean;
  /** Pinned to top of sidebar. Persisted in web_conversations.pinned. */
  isPinned?: boolean;
  /** Starred by the user. Client-side only (no DB column in v1). */
  isStarred?: boolean;
  /** Archived (hidden from default list). Client-side only (no DB column in v1). */
  isArchived?: boolean;
  /** Standing instructions for this conversation only. */
  instructions?: string | null;
  /**
   * The full chat this one continues, as the single read resolved it: both
   * fields null once the original is deleted or unreadable. Absent when the
   * source of this row did not say (the list, a server without migration 0464).
   */
  continuedFrom?: ConversationContinuedFrom | null;
  /** The summary this chat started from; only the single read and the continuation carry it. */
  continuationSummary?: string | null;
}

export interface ConversationContinuedFrom {
  conversationId: string | null;
  title: string | null;
}

/**
 * The list does not carry a continuation's link or summary, so a list refresh
 * keeps what the single read or the continuation already said about a row.
 */
function keepContinuation(incoming: Conversation, known: Conversation | undefined): Conversation {
  if (!known) return incoming;
  const keepLink = incoming.continuedFrom === undefined && known.continuedFrom !== undefined;
  const keepSummary =
    incoming.continuationSummary === undefined && known.continuationSummary !== undefined;
  if (!keepLink && !keepSummary) return incoming;
  return {
    ...incoming,
    ...(keepLink ? { continuedFrom: known.continuedFrom } : {}),
    ...(keepSummary ? { continuationSummary: known.continuationSummary } : {}),
  };
}

export type ModelTier = 'economy' | 'balanced' | 'premium';

interface ChatState {
  // Conversations
  conversations: Conversation[];
  activeConversationId: string | null;

  // Messages
  /**
   * Per-conversation transcripts, the canonical store of record, so a stream
   * whose conversation is not displayed still writes into its own buffer.
   * Mirrors packages/ui/unified-chat/src/stores/chatStore.ts.
   */
  messagesByConversation: Record<string, Message[]>;
  /**
   * Derived mirror of `messagesByConversation[activeConversationId]`, resolved
   * to the ACTIVE PATH once that conversation has variants. Kept as a real state
   * field (rather than a computed selector) so every existing consumer of
   * `state.messages` / `useChatStore((s) => s.messages)` keeps working and keeps
   * re-rendering on identity change. Never assign it directly: write through the
   * message actions below, which target an explicit conversation and refresh
   * this mirror when that conversation is the active one.
   *
   * The bucket above holds every row; this holds the ones the reader is looking
   * at. That split is what keeps an abandoned variant out of the LLM prompt, the
   * share payload and the export, all of which read the mirror, while reaction
   * writes, artifact indexing and the pager's own counts still see the tree.
   * A conversation with no leaf resolves to the bucket BY IDENTITY, so nothing
   * downstream can tell the difference.
   */
  messages: Message[];
  /**
   * The row each conversation's visible path ends at, from
   * `web_conversations.active_leaf_message_id`. Null (or absent) means the
   * conversation has never branched and its transcript is every row in order.
   */
  activeLeafByConversation: Record<string, string | null>;

  // UI State
  isStreaming: boolean;
  /**
   * Conversation ids with a live stream. `isStreaming` above is the OR of
   * this (kept for callers that only care whether anything anywhere is
   * generating); a component that renders one conversation must key its own
   * "is this conversation generating" UI off `streamingConversationIds`
   * instead, or switching conversations mid-stream shows a stale Stop
   * button / false "generating" state for a conversation that isn't
   * actually streaming (mirrors mobile's chatExecutionStore fix).
   */
  streamingConversationIds: string[];
  /**
   * Conversation ids with a turn in flight. `isLoading` below is derived from
   * this (plus `streamingConversationIds`) for the active conversation only,
   * so a background stream can never leave it stuck true.
   */
  loadingConversationIds: string[];
  /** Derived: does the ACTIVE conversation have a turn in flight (see above). */
  isLoading: boolean;
  error: string | null;
  /**
   * A refusal that blocks the whole account rather than the turn that hit it:
   * the plan's capacity for this period is spent, or its credits are. It
   * outlives the turn and the conversation because every next send is refused
   * the same way, so the composer states it and stays blocked until the account
   * state changes, instead of leaving one card behind in one transcript.
   */
  accountUsageBlock: AccountUsageBlock | null;

  // Model selection
  selectedModel: string;
  selectedModelTier: ModelTier;

  // Draft content for input persistence
  /**
   * Unsent composer text, isolated per conversation (plus the new-chat
   * composer under `PENDING_CONVERSATION_KEY`), so a half-typed message never
   * follows the user into another chat. Mirrors `draftsByConversation` in
   * packages/ui/unified-chat/src/stores/chatStore.ts.
   */
  draftsByConversation: Record<string, string>;
  draftOwnersByConversation: Record<string, object>;
  /** Live draft for the ACTIVE conversation (derived from the map above). */
  draftContent: string;
  /**
   * Messages waiting for a running reply to end, isolated per conversation like
   * the drafts above. A missing entry means this document has not read the
   * chat's stored queue yet; an empty one means nothing waits.
   */
  queuedFollowUpsByConversation: Record<string, readonly QueuedFollowUp[]>;
  /** Failed sends waiting behind newer live text in the same conversation. */
  deferredUnsentDraftsByConversation: Record<string, string>;

  /**
   * Messages the send guard refused, keyed by their send fingerprint rather
   * than by any conversation id. A send blocked because an earlier one is
   * still starting has no id it can safely be filed under: the conversation it
   * was aimed at is a client-side placeholder that is about to be renamed to a
   * server id, and every composer-side draft slot is keyed by that id. Keying
   * on what the user was sending instead makes the slot outlive both the
   * rename and the composer remount it triggers.
   */
  parkedSendsByFingerprint: Record<string, string>;
  /** Creation time used to expire and bound persisted failed-send recovery. */
  parkedSendCreatedAtByFingerprint: Record<string, number>;

  /**
   * Composer send options per conversation. See
   * `ComposerToggleState`. Not persisted -- these describe one live
   * conversation's next turn, not a user preference.
   */
  composerTogglesByConversation: Record<string, ComposerToggleState>;

  /**
   * Per-conversation connector opt-outs: connector ids the user has switched
   * OFF for this one chat, sent with the completion request so their tools
   * are not offered to the model. Absent from the map (or an empty array)
   * means every connected connector is enabled -- the default -- so a newly
   * connected connector never has to be explicitly turned on.
   *
   * Unlike `composerTogglesByConversation`, THIS IS PERSISTED (see the
   * `partialize` below): a connector disabled for a conversation must still
   * be disabled after a reload, not just for the live tab.
   */
  disabledConnectorIdsByConversation: Record<string, string[]>;

  /**
   * Per-conversation Memory opt-out: conversation ids present with `true` have
   * Memory switched off for that chat only, overriding the settings-level
   * default. PERSISTED like `disabledConnectorIdsByConversation` (see
   * `partialize` below) so the override survives a reload.
   */
  memoryDisabledByConversation: Record<string, boolean>;

  /**
   * Conversations a turn of which ran as a task, as the server reported it.
   * PERSISTED (see `partialize` below) so the task label and panel survive a
   * reload before the conversation list refetches. Never seeds the composer.
   */
  workModeByConversation: Record<string, CloudWorkMode>;

  /**
   * The composer's "Temporary chat" toggle is armed before any conversation
   * exists to attach `isTemporary` to. This carries that intent from the
   * plus menu to `createConversation`'s POST body; `setActiveConversation`
   * clears it the moment a real conversation (new or existing) takes over.
   * A new chat shown before the server saved it keeps the choice armed until
   * `renameConversationId` gives it the saved id.
   */
  pendingTemporaryChat: boolean | null;

  temporaryChatPersonalized: boolean;

  // Actions - Conversations
  setConversations: (conversations: Conversation[]) => void;
  addConversation: (conversation: Conversation) => void;
  upsertConversation: (conversation: Conversation) => void;
  updateConversation: (id: string, updates: Partial<Conversation>) => void;
  deleteConversation: (id: string) => void;
  setActiveConversation: (id: string | null) => void;
  setPendingTemporaryChat: (value: boolean | null) => void;
  setTemporaryChatPersonalized: (value: boolean) => void;
  setActiveConversationWithMessages: (
    id: string,
    messages: Message[],
    activeLeafMessageId?: string | null,
  ) => void;
  /**
   * Repoints every per-conversation bucket from a client-generated id to the
   * server id that turned out to name the same conversation -- the fresh-chat
   * send path paints its optimistic turn under a local id before the create
   * call resolves, and this is the reconciliation once it does.
   */
  renameConversationId: (fromId: string, toId: string) => void;

  // Actions - Message thread (in-thread response variants)
  /**
   * Move one conversation's visible path to end at `leafId`, recomputing the
   * derived mirror. Null returns the conversation to its linear reading.
   */
  setActiveLeaf: (conversationId: string | null | undefined, leafId: string | null) => void;
  /**
   * Give a conversation that has only ever been linear the parent pointers its
   * history implies, ahead of the first write that branches it. The client
   * mirror of the server's conversion; server rows win on the next load.
   */
  ensureLocalThreadParents: (conversationId?: string) => void;
  /**
   * Put `messageId` back on the visible path, moving the leaf to the end of its
   * own tail when it sits on an abandoned variant. A no-op for a message that is
   * already visible, so a search jump into a linear conversation costs nothing.
   */
  revealMessage: (messageId: string, conversationId?: string) => void;

  // Actions - Messages
  /**
   * Every message writer takes an optional trailing
   * `conversationId` naming the transcript it targets. A stream writer MUST
   * pass the conversation its stream belongs to -- otherwise a turn that
   * outlives the user's navigation writes into whatever chat happens to be on
   * screen. Omitting it targets the active conversation, which is the correct
   * default for user-driven UI edits (message actions, artifact panel, ...)
   * that can only act on what is currently rendered.
   */
  setMessages: (messages: Message[], conversationId?: string) => void;
  /**
   * A row that names no parent continues a chat with versions from where the
   * reader is and becomes the end of what they see, as the server's
   * `resolveParentId` places it. One that names its parent leaves the reader alone.
   * The chat was used when the row was written, so the lists order it anew at once.
   */
  addMessage: (message: Message, conversationId?: string) => void;
  updateMessage: (id: string, updates: Partial<Message>, conversationId?: string) => void;
  appendToMessage: (id: string, content: string, conversationId?: string) => void;
  appendToThinking: (id: string, thinking: string, conversationId?: string) => void;
  setSearching: (id: string, isSearching: boolean, conversationId?: string) => void;
  setProjectSources: (
    id: string,
    sources: ProjectFileCitation[] | undefined,
    conversationId?: string,
  ) => void;
  setPastChatSources: (
    id: string,
    sources: PastChatCitation[] | undefined,
    conversationId?: string,
  ) => void;
  setMemoryCitations: (
    id: string,
    citations: ManagedMemoryCitations | undefined,
    conversationId?: string,
  ) => void;
  setSearchResults: (
    id: string,
    results: Array<AgentEventSource & { snippet: string }>,
    conversationId?: string,
  ) => void;
  setExecutingCode: (id: string, isExecuting: boolean, conversationId?: string) => void;
  setToolTimeline: (id: string, tools: MessageToolEntry[], conversationId?: string) => void;
  /** Merge Deep Research run state into the message metadata. */
  setResearchState: (id: string, research: MessageResearchState, conversationId?: string) => void;
  /** Replace the Work plan queue on the message metadata (last-write-wins). */
  setAgiWorkPlan: (id: string, agiWorkPlan: AgiWorkPlanStep[], conversationId?: string) => void;
  /** Update a single tool entry by toolCallId within the message's tool timeline. */
  updateToolEntry: (
    messageId: string,
    toolCallId: string,
    updates: Partial<MessageToolEntry>,
    conversationId?: string,
  ) => void;
  setCodeExecutionResult: (
    id: string,
    result: NonNullable<MessageMetadata['codeExecutionResult']>,
    conversationId?: string,
  ) => void;
  /**
   * Mirror of the delete route's default mode: the message's children are handed
   * to its own parent so the turns around it close up, and a reader standing on
   * it moves to the newest version left beside it, or up to that parent. A
   * linear conversation has neither, so it sees only the row leave, exactly as
   * it always has. `serverLeafId` is the route's own answer, when there is one.
   *
   * `askedFor` says that a person deleted it, which is what lets its question stand
   * without an answer. A placeholder of a turn that never started leaves without it,
   * so the question still reports that turn.
   */
  deleteMessage: (
    id: string,
    conversationId?: string,
    deletion?: { askedFor?: boolean; serverLeafId?: string | null },
  ) => void;
  /**
   * Mirror of the delete route's `?subtree=true` mode: the message goes with
   * everything that continued from it, and a reader inside it moves to `leafId`.
   *
   * That leaf is the route's own answer rather than a locally derived one. A
   * client holding one page of a long conversation cannot see the sibling the
   * server landed on, and guessing would leave the reader somewhere the next
   * load moves them away from.
   */
  deleteMessageSubtree: (id: string, leafId: string | null, conversationId?: string) => void;
  clearMessages: (conversationId?: string) => void;

  // Actions - Streaming
  startStreaming: (messageId: string, conversationId: string) => void;
  /**
   * `conversationId` omitted = the user-initiated Stop path, which always
   * targets whatever conversation is currently active. Callers tearing down
   * a specific stream's completion (natural finish, error, abort) MUST pass
   * the conversation that stream belongs to, so an orphaned background
   * stream's teardown can't clear a different, genuinely-active stream.
   */
  stopStreaming: (conversationId?: string) => void;
  /**
   * Records or clears "a turn is in flight" for one
   * conversation. `conversationId` defaults to the active conversation; a
   * caller driving a turn that can outlive the user's navigation MUST pass its
   * own conversation id for BOTH the `true` and the `false` write. A write
   * that resolves to no conversation at all (new-chat surface with nothing
   * active) is a no-op rather than a global flag flip -- there is no turn to
   * attribute it to, and this store's loading flag means "turn in flight",
   * never "some fetch is happening" (see useConversations, which keeps its own
   * local fetch-loading state).
   */
  setLoading: (loading: boolean, conversationId?: string) => void;
  /**
   * Set the visible banner error for one conversation. When `conversationId`
   * is supplied, a late completion from a background conversation is ignored
   * instead of leaking into the conversation currently on screen.
   */
  setError: (error: string | null, conversationId?: string) => void;
  setAccountUsageBlock: (block: AccountUsageBlock | null) => void;

  // Actions - Model
  setSelectedModel: (modelId: string, tier: ModelTier) => void;

  // Actions - Draft
  /**
   * Write one conversation's draft. `conversationId`
   * defaults to the active conversation; pass it explicitly to park the text
   * of a conversation the user is leaving.
   */
  setDraftContent: (content: string, conversationId?: string | null) => void;
  /** Read one conversation's parked draft ('' when there is none). */
  getDraftContent: (conversationId?: string | null) => string;
  /** Discard one conversation's parked draft. */
  clearDraftContent: (conversationId?: string | null) => void;
  /** Discard a failed send after its composer has restored it. */
  /** Leaves words waiting above the composer of a chat, after any that wait there already. */
  deferUnsentDraft: (content: string, conversationId: string | null) => void;
  clearDeferredUnsentDraft: (conversationId?: string | null) => void;
  /** Replace the messages waiting in one conversation. */
  setQueuedFollowUps: (
    conversationId: string | null,
    update: (current: readonly QueuedFollowUp[]) => readonly QueuedFollowUp[],
  ) => void;

  // Actions - Blocked sends
  /**
   * Hold a message the send guard refused so a composer can hand it back. Re-
   * parking the same fingerprint is a no-op, so a repeated block never
   * multiplies the slot.
   */
  parkBlockedSend: (fingerprint: string, content: string, temporary?: boolean) => void;
  /**
   * Drop one parked send. Matching on the fingerprint is what makes this
   * exactly-once: a composer clearing the message it restored can never
   * discard a different one parked behind it.
   */
  clearParkedSend: (fingerprint: string) => void;

  // Actions - Composer toggles
  /**
   * Read one conversation's composer send options, seeded from the durable
   * defaults when that conversation has none yet. Never returns undefined, so
   * the composer has no "first render has no toggles" hole.
   */
  getComposerToggles: (conversationId?: string | null) => ComposerToggleState;
  /**
   * Merge a partial update into one conversation's composer send options.
   * `conversationId` defaults to the active conversation.
   */
  setComposerToggles: (
    updates: Partial<ComposerToggleState>,
    conversationId?: string | null,
  ) => void;
  /** Move the new-chat toggles onto the conversation the first send created. */
  adoptPendingComposerToggles: (
    conversationId: string | null | undefined,
    /** The chat they were chosen for: the next new one, or one left before it was saved. */
    fromId?: string,
  ) => void;
  /** Record that a turn in this conversation ran as Work; a later chat turn never clears it. */
  markConversationWork: (conversationId: string | null | undefined) => void;

  // Actions - Per-conversation connector opt-outs
  /** Connector ids disabled for one conversation ([] when none are). */
  getDisabledConnectorIds: (conversationId?: string | null) => string[];
  /** Enable or disable one connector's tools for one conversation. */
  setConnectorEnabled: (
    connectorId: string,
    enabled: boolean,
    conversationId?: string | null,
  ) => void;

  // Actions - Per-conversation Memory opt-out
  /** True unless this conversation has an explicit Memory opt-out recorded. */
  getMemoryEnabled: (conversationId?: string | null) => boolean;
  /** Switch Memory on or off for one conversation only. */
  setMemoryEnabled: (enabled: boolean, conversationId?: string | null) => void;

  // Actions - Sidebar

  // Utility
  resetOnWorkspaceSwitch: () => void;
  reset: () => void;
}

const initialState = {
  conversations: [],
  activeConversationId: null,
  messagesByConversation: {} as Record<string, Message[]>,
  messages: [],
  activeLeafByConversation: {} as Record<string, string | null>,
  isStreaming: false,
  streamingConversationIds: [] as string[],
  loadingConversationIds: [] as string[],
  isLoading: false,
  error: null,
  accountUsageBlock: null as AccountUsageBlock | null,
  selectedModel: 'auto',
  selectedModelTier: 'balanced' as ModelTier,
  draftsByConversation: {} as Record<string, string>,
  draftOwnersByConversation: {} as Record<string, object>,
  queuedFollowUpsByConversation: {} as Record<string, readonly QueuedFollowUp[]>,
  draftContent: '',
  deferredUnsentDraftsByConversation: {} as Record<string, string>,
  parkedSendsByFingerprint: {} as Record<string, string>,
  parkedSendCreatedAtByFingerprint: {} as Record<string, number>,
  composerTogglesByConversation: {} as Record<string, ComposerToggleState>,
  disabledConnectorIdsByConversation: {} as Record<string, string[]>,
  memoryDisabledByConversation: {} as Record<string, boolean>,
  workModeByConversation: {} as Record<string, CloudWorkMode>,
  pendingTemporaryChat: null,
  temporaryChatPersonalized: true,
};

/**
 * Bucket key for a transcript composed before its
 * conversation row exists (the empty /chat surface). Mirrors
 * `NEW_CONVERSATION_DRAFT_KEY` in packages/ui/unified-chat's chatStore. Using a
 * real key instead of "whatever `messages` happens to hold" means a pre-create
 * write is still attributable and cannot be confused with a real conversation.
 */
export const PENDING_CONVERSATION_KEY = '__new_conversation__';

const MAX_PERSISTED_PARKED_SENDS = 8;
const PARKED_SEND_MAX_AGE_MS = 24 * 60 * 60 * 1_000;

function pruneParkedSends(
  sends: Record<string, string> | undefined,
  createdAtByFingerprint: Record<string, number> | undefined,
  now = Date.now(),
): {
  parkedSendsByFingerprint: Record<string, string>;
  parkedSendCreatedAtByFingerprint: Record<string, number>;
} {
  const retained = Object.entries(sends ?? {})
    .flatMap(([fingerprint, content]) => {
      const createdAt = createdAtByFingerprint?.[fingerprint];
      return typeof content === 'string' &&
        content.trim() &&
        typeof createdAt === 'number' &&
        Number.isFinite(createdAt) &&
        createdAt >= now - PARKED_SEND_MAX_AGE_MS
        ? [{ fingerprint, content, createdAt }]
        : [];
    })
    .sort((left, right) => left.createdAt - right.createdAt)
    .slice(-MAX_PERSISTED_PARKED_SENDS);

  return {
    parkedSendsByFingerprint: Object.fromEntries(
      retained.map(({ fingerprint, content }) => [fingerprint, content]),
    ),
    parkedSendCreatedAtByFingerprint: Object.fromEntries(
      retained.map(({ fingerprint, createdAt }) => [fingerprint, createdAt]),
    ),
  };
}

function conversationKey(conversationId: string | null | undefined): string {
  return conversationId ?? PENDING_CONVERSATION_KEY;
}

type MessageStateSlice = Pick<
  ChatState,
  'messages' | 'messagesByConversation' | 'activeConversationId' | 'activeLeafByConversation'
>;

export interface MessageArrayPatch {
  previous: readonly Message[];
  index: number;
}

const messageArrayPatches = new WeakMap<Message[], MessageArrayPatch>();
const messageIndexes = new WeakMap<readonly Message[], ReadonlyMap<string, number>>();

export function readMessageArrayPatch(messages: readonly Message[]): MessageArrayPatch | null {
  return messageArrayPatches.get(messages as Message[]) ?? null;
}

function indexMessages(messages: readonly Message[]): ReadonlyMap<string, number> {
  const cached = messageIndexes.get(messages);
  if (cached) return cached;
  const index = new Map(messages.map((message, position) => [message.id, position]));
  messageIndexes.set(messages, index);
  return index;
}

function patchOneMessage(
  messages: Message[],
  messageId: string,
  updater: (message: Message) => Message,
): Message[] {
  const index = indexMessages(messages).get(messageId);
  if (index === undefined) return messages;
  const current = messages[index];
  if (!current) return messages;
  const updated = updater(current);
  if (updated === current) return messages;
  const next = messages.slice();
  next[index] = updated;
  messageIndexes.set(
    next,
    updated.id === current.id
      ? indexMessages(messages)
      : new Map(next.map((message, position) => [message.id, position])),
  );
  messageArrayPatches.set(next, { previous: messages, index });
  return next;
}

/**
 * Current transcript for `key`. When the bucket is missing but `key` IS the
 * active conversation, fall back to the derived `messages` mirror: that mirror
 * is by definition the active conversation's transcript, so this makes a direct
 * `useChatStore.setState({ messages, activeConversationId })` seed (used by
 * tests and by any consumer predating the per-conversation model) behave
 * exactly as if it had gone through `setMessages`.
 */
function readConversationMessages(state: MessageStateSlice, key: string): Message[] {
  const bucket = state.messagesByConversation[key];
  if (bucket) return bucket;
  return key === conversationKey(state.activeConversationId) ? state.messages : [];
}

/**
 * Write `next` into `key`'s bucket, refreshing the derived mirror when visible.
 *
 * The single place the active path is recomputed. Every writer already funnels
 * through here, so a variant added by any of them lands in the bucket and shows
 * up in the mirror only if it is on the path the reader has selected.
 */
function writeConversationMessages(
  state: MessageStateSlice,
  key: string,
  next: Message[],
): Pick<ChatState, 'messagesByConversation'> & Partial<Pick<ChatState, 'messages'>> {
  return {
    messagesByConversation: { ...state.messagesByConversation, [key]: next },
    ...(key === conversationKey(state.activeConversationId)
      ? { messages: resolveVisibleThread(next, state.activeLeafByConversation[key] ?? null) }
      : {}),
  };
}

/**
 * Write one conversation's rows and the leaf they are read through in a single
 * store write. `writeConversationMessages` reads the leaf from state, which is
 * exactly what a delete cannot do, its rows and its reader position change
 * together, and taking them in two writes renders the frame between them.
 */
function writeThread(
  state: MessageStateSlice,
  key: string,
  next: Message[],
  leafId: string | null,
): Pick<ChatState, 'messagesByConversation'> &
  Partial<Pick<ChatState, 'messages' | 'activeLeafByConversation'>> {
  return {
    messagesByConversation: { ...state.messagesByConversation, [key]: next },
    ...((state.activeLeafByConversation[key] ?? null) === leafId
      ? {}
      : { activeLeafByConversation: { ...state.activeLeafByConversation, [key]: leafId } }),
    ...(key === conversationKey(state.activeConversationId)
      ? { messages: resolveVisibleThread(next, leafId) }
      : {}),
  };
}

function withLastUse(
  conversations: Conversation[],
  id: string,
  usedAt: string,
): Pick<ChatState, 'conversations'> | undefined {
  const used = conversations.find((conversation) => conversation.id === id);
  if (!used || !(Date.parse(usedAt) > Date.parse(used.updatedAt))) return undefined;
  return {
    conversations: conversations.map((conversation) =>
      conversation === used ? { ...used, updatedAt: usedAt } : conversation,
    ),
  };
}

/** Says on the question a deleted answer leaves behind that the answer was deleted. */
function withAnswerDeleted(
  rows: Message[],
  answerId: string,
  readerLeafId: string | null,
): Message[] {
  const questionId = questionLeftUnanswered(rows, answerId, readerLeafId);
  return questionId === null
    ? rows
    : rows.map((row) =>
        row.id === questionId
          ? { ...row, metadata: { ...row.metadata, [ANSWER_DELETED_METADATA_KEY]: true } }
          : row,
      );
}

/** Apply `mapper` to one conversation's transcript (active one when unscoped). */
function updateConversationMessages(
  state: MessageStateSlice,
  conversationId: string | undefined,
  mapper: (messages: Message[]) => Message[],
) {
  const key = conversationKey(conversationId ?? state.activeConversationId);
  return writeConversationMessages(state, key, mapper(readConversationMessages(state, key)));
}

/** Merge a metadata patch onto one message inside one conversation. */
function patchMessageMetadata(
  state: MessageStateSlice,
  conversationId: string | undefined,
  messageId: string,
  patch: Partial<MessageMetadata>,
) {
  return updateConversationMessages(state, conversationId, (messages) =>
    patchOneMessage(messages, messageId, (message) => ({
      ...message,
      metadata: { ...message.metadata, ...patch },
    })),
  );
}

/**
 * `isLoading` is the active conversation's busy flag,
 * derived from the two per-conversation ledgers so it can never be left stuck
 * true by a background conversation's turn.
 */
function deriveIsLoading(state: {
  activeConversationId: string | null;
  loadingConversationIds: string[];
  streamingConversationIds: string[];
}): boolean {
  const active = state.activeConversationId;
  if (!active) return false;
  return (
    state.loadingConversationIds.includes(active) || state.streamingConversationIds.includes(active)
  );
}

export const useChatStore = create<ChatState>()(
  devtools(
    persist(
      (set, get) => ({
        ...initialState,

        // Conversations
        setConversations: (conversations) =>
          set(
            (state) => {
              // A conversation opened by a direct URL can be older than the
              // first paginated sidebar response. Keep that fully-loaded active
              // row when the list request resolves later, otherwise its saved
              // model/project metadata disappears until another reload.
              const activeConversation = state.activeConversationId
                ? state.conversations.find(({ id }) => id === state.activeConversationId)
                : undefined;
              const knownById = new Map(state.conversations.map((known) => [known.id, known]));
              const merged = conversations.map((incoming) =>
                keepContinuation(incoming, knownById.get(incoming.id)),
              );
              if (!activeConversation || merged.some(({ id }) => id === activeConversation.id)) {
                return { conversations: merged };
              }
              return { conversations: [activeConversation, ...merged] };
            },
            undefined,
            'chat/setConversations',
          ),

        addConversation: (conversation) =>
          set(
            (state) => ({
              conversations: [
                conversation,
                ...state.conversations.filter(({ id }) => id !== conversation.id),
              ],
            }),
            undefined,
            'chat/addConversation',
          ),

        upsertConversation: (conversation) =>
          set(
            (state) => {
              const existingIndex = state.conversations.findIndex(
                ({ id }) => id === conversation.id,
              );
              if (existingIndex === -1) {
                return { conversations: [conversation, ...state.conversations] };
              }
              const conversations = [...state.conversations];
              const known = state.conversations[existingIndex];
              conversations[existingIndex] = {
                ...keepContinuation(conversation, known),
                // Only a list says whether a chat is being answered.
                ...(known?.isAnswering ? { isAnswering: true } : {}),
              };
              return { conversations };
            },
            undefined,
            'chat/upsertConversation',
          ),

        updateConversation: (id, updates) =>
          set(
            (state) => ({
              conversations: state.conversations.map((c) =>
                c.id === id ? { ...c, ...updates } : c,
              ),
            }),
            undefined,
            'chat/updateConversation',
          ),

        deleteConversation: (id) =>
          set(
            (state) => {
              // A deleted conversation's transcript, parked draft and composer
              // send options go with it, so a recreated id resurrects none.
              const { [id]: _removed, ...messagesByConversation } = state.messagesByConversation;
              const { [id]: _removedDraft, ...draftsByConversation } = state.draftsByConversation;
              const { [id]: _removedDraftOwner, ...draftOwnersByConversation } =
                state.draftOwnersByConversation;
              const { [id]: _removedQueue, ...queuedFollowUpsByConversation } =
                state.queuedFollowUpsByConversation;
              const { [id]: _removedToggles, ...composerTogglesByConversation } =
                state.composerTogglesByConversation;
              // A recreated id must not resurrect a dead conversation's connector opt-outs.
              const { [id]: _removedDisabledConnectors, ...disabledConnectorIdsByConversation } =
                state.disabledConnectorIdsByConversation;
              // Nor its Memory opt-out.
              const { [id]: _removedMemoryDisabled, ...memoryDisabledByConversation } =
                state.memoryDisabledByConversation;
              // Nor its persisted record of having run a task.
              const { [id]: _removedWorkMode, ...workModeByConversation } =
                state.workModeByConversation;
              // A deleted conversation's leaf dies with its transcript, or a
              // recreated id would resolve its path against a dead pointer.
              const { [id]: _removedLeaf, ...activeLeafByConversation } =
                state.activeLeafByConversation;
              const activeConversationId =
                state.activeConversationId === id ? null : state.activeConversationId;
              const nextKey = conversationKey(activeConversationId);
              return {
                conversations: state.conversations.filter((c) => c.id !== id),
                draftsByConversation,
                draftOwnersByConversation,
                queuedFollowUpsByConversation,
                composerTogglesByConversation,
                disabledConnectorIdsByConversation,
                memoryDisabledByConversation,
                workModeByConversation,
                activeLeafByConversation,
                draftContent: draftsByConversation[nextKey] ?? '',
                activeConversationId,
                messagesByConversation,
                messages:
                  state.activeConversationId === id
                    ? []
                    : resolveVisibleThread(
                        readConversationMessages({ ...state, messagesByConversation }, nextKey),
                        activeLeafByConversation[nextKey] ?? null,
                      ),
                isLoading: deriveIsLoading({ ...state, activeConversationId }),
              };
            },
            undefined,
            'chat/deleteConversation',
          ),

        setActiveConversation: (id) =>
          set(
            (state) => {
              // Switching conversations re-points the derived mirror at the
              // target conversation's own bucket rather than clearing it, so an
              // in-flight background turn keeps writing into its own
              // conversation and `loadConversation` can short-circuit on a
              // cached transcript.
              const messagesByConversation =
                id === null
                  ? (({ [PENDING_CONVERSATION_KEY]: _pending, ...rest }) => rest)(
                      state.messagesByConversation,
                    )
                  : state.messagesByConversation;
              const activeConversationId = id;
              return {
                activeConversationId,
                messagesByConversation,
                // Returning to the new-chat surface still starts from an empty
                // composer transcript (previous behaviour), so the pending
                // bucket is discarded rather than resurrected.
                messages:
                  id === null
                    ? []
                    : resolveVisibleThread(
                        readConversationMessages(state, conversationKey(id)),
                        state.activeLeafByConversation[conversationKey(id)] ?? null,
                      ),
                draftContent: state.draftsByConversation[conversationKey(id)] ?? '',
                error: null,
                isLoading: deriveIsLoading({ ...state, activeConversationId }),
                ...(id !== null ? { pendingTemporaryChat: null } : {}),
              };
            },
            undefined,
            'chat/setActiveConversation',
          ),

        setActiveConversationWithMessages: (id, messages, activeLeafMessageId) =>
          set(
            (state) => {
              // The loader hands the server's leaf in with the rows it belongs
              // to. Taking them in one write is what stops the transcript
              // rendering its whole tree for the frame between them.
              const leafId =
                activeLeafMessageId === undefined
                  ? (state.activeLeafByConversation[id] ?? null)
                  : activeLeafMessageId;
              return {
                activeConversationId: id,
                messagesByConversation: { ...state.messagesByConversation, [id]: messages },
                activeLeafByConversation: { ...state.activeLeafByConversation, [id]: leafId },
                messages: resolveVisibleThread(messages, leafId),
                draftContent: state.draftsByConversation[conversationKey(id)] ?? '',
                error: null,
                isLoading: deriveIsLoading({ ...state, activeConversationId: id }),
              };
            },
            undefined,
            'chat/setActiveConversationWithMessages',
          ),

        renameConversationId: (fromId, toId) => {
          if (fromId !== toId) noteConversationContinues(fromId, toId);
          set(
            (state) => {
              if (fromId === toId) return state;
              const messagesByConversation = { ...state.messagesByConversation };
              if (fromId in messagesByConversation) {
                messagesByConversation[toId] = messagesByConversation[fromId] ?? [];
                delete messagesByConversation[fromId];
              }
              const activeLeafByConversation = { ...state.activeLeafByConversation };
              if (fromId in activeLeafByConversation) {
                activeLeafByConversation[toId] = activeLeafByConversation[fromId] ?? null;
                delete activeLeafByConversation[fromId];
              }
              // The draft follows its conversation. Left behind under the
              // placeholder key it is unreachable: every composer reads the
              // slot for the id it is rendering, which from here on is `toId`.
              const draftsByConversation = { ...state.draftsByConversation };
              const draftOwnersByConversation = { ...state.draftOwnersByConversation };
              if (fromId in draftsByConversation) {
                draftsByConversation[toId] = draftsByConversation[fromId] ?? '';
                draftOwnersByConversation[toId] = {};
                delete draftsByConversation[fromId];
                delete draftOwnersByConversation[fromId];
              }
              const { [fromId]: fromQueue, ...otherQueues } = state.queuedFollowUpsByConversation;
              const queuedFollowUpsByConversation =
                fromQueue === undefined
                  ? state.queuedFollowUpsByConversation
                  : { ...otherQueues, [toId]: fromQueue };
              const { [fromId]: fromDeferred, ...otherDeferred } =
                state.deferredUnsentDraftsByConversation;
              const deferredUnsentDraftsByConversation =
                fromDeferred === undefined
                  ? state.deferredUnsentDraftsByConversation
                  : { ...otherDeferred, [toId]: fromDeferred };
              const { [fromId]: fromWorkMode, ...otherWorkModes } = state.workModeByConversation;
              const workModeByConversation =
                fromWorkMode === undefined
                  ? state.workModeByConversation
                  : { ...otherWorkModes, [toId]: fromWorkMode };
              const streamingConversationIds = state.streamingConversationIds.map((id) =>
                id === fromId ? toId : id,
              );
              const loadingConversationIds = state.loadingConversationIds.map((id) =>
                id === fromId ? toId : id,
              );
              const activeConversationId =
                state.activeConversationId === fromId ? toId : state.activeConversationId;
              return {
                messagesByConversation,
                activeLeafByConversation,
                draftsByConversation,
                draftOwnersByConversation,
                queuedFollowUpsByConversation,
                deferredUnsentDraftsByConversation,
                workModeByConversation,
                streamingConversationIds,
                loadingConversationIds,
                activeConversationId,
                ...(state.activeConversationId === fromId ? { pendingTemporaryChat: null } : {}),
                messages:
                  activeConversationId === toId
                    ? resolveVisibleThread(
                        messagesByConversation[toId] ?? [],
                        activeLeafByConversation[toId] ?? null,
                      )
                    : state.messages,
                isLoading: deriveIsLoading({
                  ...state,
                  activeConversationId,
                  loadingConversationIds,
                  streamingConversationIds,
                }),
              };
            },
            undefined,
            'chat/renameConversationId',
          );
        },

        // Messages
        setMessages: (messages, conversationId) =>
          set(
            (state) =>
              writeConversationMessages(
                state,
                conversationKey(conversationId ?? state.activeConversationId),
                messages,
              ),
            undefined,
            'chat/setMessages',
          ),

        addMessage: (message, conversationId) =>
          set(
            (state) => {
              const key = conversationKey(conversationId ?? state.activeConversationId);
              const rows = readConversationMessages(state, key);
              const leafId = state.activeLeafByConversation[key] ?? null;
              const next =
                message.parentId === undefined
                  ? appendToThread(rows, leafId, [message])
                  : { rows: [...rows, message], activeLeafId: leafId };
              return {
                ...writeThread(state, key, next.rows, next.activeLeafId),
                ...withLastUse(state.conversations, key, message.createdAt),
              };
            },
            undefined,
            'chat/addMessage',
          ),

        updateMessage: (id, updates, conversationId) =>
          set(
            (state) =>
              updateConversationMessages(state, conversationId, (messages) =>
                patchOneMessage(messages, id, (message) => ({ ...message, ...updates })),
              ),
            undefined,
            'chat/updateMessage',
          ),

        appendToMessage: (id, content, conversationId) =>
          set(
            (state) =>
              updateConversationMessages(state, conversationId, (messages) =>
                patchOneMessage(messages, id, (message) => ({
                  ...message,
                  content: message.content + content,
                })),
              ),
            undefined,
            'chat/appendToMessage',
          ),

        appendToThinking: (id, thinking, conversationId) =>
          set(
            (state) =>
              updateConversationMessages(state, conversationId, (messages) =>
                patchOneMessage(messages, id, (message) => ({
                  ...message,
                  metadata: {
                    ...message.metadata,
                    thinkingContent: (message.metadata?.thinkingContent ?? '') + thinking,
                  },
                })),
              ),
            undefined,
            'chat/appendToThinking',
          ),

        setSearching: (id, isSearching, conversationId) =>
          set(
            (state) => patchMessageMetadata(state, conversationId, id, { isSearching }),
            undefined,
            'chat/setSearching',
          ),

        setProjectSources: (id, sources, conversationId) =>
          set(
            (state) => patchMessageMetadata(state, conversationId, id, { projectSources: sources }),
            undefined,
            'chat/setProjectSources',
          ),

        setPastChatSources: (id, sources, conversationId) =>
          set(
            (state) =>
              patchMessageMetadata(state, conversationId, id, { pastChatSources: sources }),
            undefined,
            'chat/setPastChatSources',
          ),

        setMemoryCitations: (id, citations, conversationId) =>
          set(
            (state) =>
              patchMessageMetadata(state, conversationId, id, { memoryCitations: citations }),
            undefined,
            'chat/setMemoryCitations',
          ),

        setSearchResults: (id, results, conversationId) =>
          set(
            (state) =>
              patchMessageMetadata(state, conversationId, id, {
                searchResults: results,
                isSearching: false,
              }),
            undefined,
            'chat/setSearchResults',
          ),

        setExecutingCode: (id, isExecuting, conversationId) =>
          set(
            (state) =>
              patchMessageMetadata(state, conversationId, id, { isExecutingCode: isExecuting }),
            undefined,
            'chat/setExecutingCode',
          ),

        setToolTimeline: (id, tools, conversationId) =>
          set(
            (state) => patchMessageMetadata(state, conversationId, id, { tools }),
            undefined,
            'chat/setToolTimeline',
          ),

        setResearchState: (id, research, conversationId) =>
          set(
            (state) => patchMessageMetadata(state, conversationId, id, { research }),
            undefined,
            'chat/setResearchState',
          ),

        setAgiWorkPlan: (id, agiWorkPlan, conversationId) =>
          set(
            (state) => patchMessageMetadata(state, conversationId, id, { agiWorkPlan }),
            undefined,
            'chat/setAgiWorkPlan',
          ),

        updateToolEntry: (messageId, toolCallId, updates, conversationId) =>
          set(
            (state) =>
              updateConversationMessages(state, conversationId, (messages) =>
                patchOneMessage(messages, messageId, (message) => {
                  const tools = message.metadata?.tools ?? [];
                  const updatedTools = tools.map((t) =>
                    t.toolCallId === toolCallId ? { ...t, ...updates } : t,
                  );
                  return {
                    ...message,
                    metadata: { ...message.metadata, tools: updatedTools },
                  };
                }),
              ),
            undefined,
            'chat/updateToolEntry',
          ),

        setCodeExecutionResult: (id, result, conversationId) =>
          set(
            (state) =>
              patchMessageMetadata(state, conversationId, id, {
                codeExecutionResult: result,
                isExecutingCode: false,
              }),
            undefined,
            'chat/setCodeExecutionResult',
          ),

        deleteMessage: (id, conversationId, { askedFor = false, serverLeafId } = {}) =>
          set(
            (state) => {
              const key = conversationKey(conversationId ?? state.activeConversationId);
              const rows = readConversationMessages(state, key);
              const target = rows.find((m) => m.id === id);
              if (!target) return {};
              const parentId = target.parentId ?? null;
              let leafId = state.activeLeafByConversation[key] ?? null;
              const marked = askedFor ? withAnswerDeleted(rows, id, leafId) : rows;
              const spliced = marked.map((m) =>
                (m.parentId ?? null) === id ? { ...m, parentId } : m,
              );
              if (leafId === id) {
                leafId =
                  serverLeafId === undefined ? resolveSurvivingLeaf(spliced, id) : serverLeafId;
              }
              const shown = key === conversationKey(state.activeConversationId);
              const kept = spliced.filter((m) => m.id !== id);
              const line = lineAfterRemoval(rows, state.activeLeafByConversation[key], kept);
              return {
                ...writeThread(state, key, line?.rows ?? kept, line?.activeLeafId ?? leafId),
                // The failure this answer ended on leaves with it.
                ...(target.error && shown ? { error: null } : {}),
              };
            },
            undefined,
            'chat/deleteMessage',
          ),

        deleteMessageSubtree: (id, leafId, conversationId) =>
          set(
            (state) => {
              const key = conversationKey(conversationId ?? state.activeConversationId);
              const rows = readConversationMessages(state, key);
              const doomed = new Set(subtreeIds(rows, id));
              if (doomed.size === 0) return {};
              const readerLeafId = state.activeLeafByConversation[key] ?? null;
              const kept = withAnswerDeleted(rows, id, readerLeafId).filter(
                (m) => !doomed.has(m.id),
              );
              const line = lineAfterRemoval(rows, readerLeafId, kept);
              if (line) return writeThread(state, key, line.rows, line.activeLeafId);
              return writeThread(
                state,
                key,
                kept,
                readerLeafId !== null && !doomed.has(readerLeafId) ? readerLeafId : leafId,
              );
            },
            undefined,
            'chat/deleteMessageSubtree',
          ),

        clearMessages: (conversationId) =>
          set(
            (state) => updateConversationMessages(state, conversationId, () => []),
            undefined,
            'chat/clearMessages',
          ),

        // Message thread (in-thread response variants)
        setActiveLeaf: (conversationId, leafId) =>
          set(
            (state) => {
              const key = conversationKey(conversationId ?? state.activeConversationId);
              if ((state.activeLeafByConversation[key] ?? null) === leafId) return {};
              const activeLeafByConversation = { ...state.activeLeafByConversation, [key]: leafId };
              return {
                activeLeafByConversation,
                ...(key === conversationKey(state.activeConversationId)
                  ? {
                      messages: resolveVisibleThread(readConversationMessages(state, key), leafId),
                    }
                  : {}),
              };
            },
            undefined,
            'chat/setActiveLeaf',
          ),

        ensureLocalThreadParents: (conversationId) =>
          set(
            (state) => {
              const key = conversationKey(conversationId ?? state.activeConversationId);
              const current = readConversationMessages(state, key);
              const stamped = stampLinearParents(
                current,
                state.activeLeafByConversation[key] ?? null,
              );
              if (stamped === current) return {};
              return writeConversationMessages(state, key, stamped);
            },
            undefined,
            'chat/ensureLocalThreadParents',
          ),

        revealMessage: (messageId, conversationId) =>
          set(
            (state) => {
              const key = conversationKey(conversationId ?? state.activeConversationId);
              const rows = readConversationMessages(state, key);
              const leafId = state.activeLeafByConversation[key] ?? null;
              if (!leafId) return {};
              if (resolveVisibleThread(rows, leafId).some((m) => m.id === messageId)) return {};
              if (!rows.some((m) => m.id === messageId)) return {};
              const nextLeaf = resolveLeafForSibling(rows, messageId);
              const activeLeafByConversation = {
                ...state.activeLeafByConversation,
                [key]: nextLeaf,
              };
              return {
                activeLeafByConversation,
                ...(key === conversationKey(state.activeConversationId)
                  ? { messages: resolveVisibleThread(rows, nextLeaf) }
                  : {}),
              };
            },
            undefined,
            'chat/revealMessage',
          ),

        // Streaming
        startStreaming: (messageId, conversationId) =>
          set(
            (state) => {
              const streamingConversationIds = state.streamingConversationIds.includes(
                conversationId,
              )
                ? state.streamingConversationIds
                : [...state.streamingConversationIds, conversationId];
              return {
                streamingConversationIds,
                isStreaming: true,
                // Flip the flag inside the owning conversation's transcript.
                ...updateConversationMessages(state, conversationId, (messages) =>
                  patchOneMessage(messages, messageId, (message) => ({
                    ...message,
                    isStreaming: true,
                  })),
                ),
                isLoading: deriveIsLoading({ ...state, streamingConversationIds }),
              };
            },
            undefined,
            'chat/startStreaming',
          ),

        stopStreaming: (conversationId) =>
          set(
            (state) => {
              const targetId = conversationId ?? state.activeConversationId ?? undefined;
              const streamingConversationIds = targetId
                ? state.streamingConversationIds.filter((id) => id !== targetId)
                : state.streamingConversationIds;
              // Sweep the isStreaming flag on the ending conversation's own
              // transcript, so a background stream's bubbles do not stay
              // "streaming" after the user navigates away.
              return {
                streamingConversationIds,
                isStreaming: streamingConversationIds.length > 0,
                ...(targetId
                  ? updateConversationMessages(state, targetId, (messages) =>
                      messages.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m)),
                    )
                  : {}),
                isLoading: deriveIsLoading({ ...state, streamingConversationIds }),
              };
            },
            undefined,
            'chat/stopStreaming',
          ),

        setLoading: (loading, conversationId) =>
          set(
            (state) => {
              // Record the turn against its own conversation, not a global flag.
              const targetId = conversationId ?? state.activeConversationId;
              if (!targetId) return state;
              const alreadyLoading = state.loadingConversationIds.includes(targetId);
              if (loading === alreadyLoading) {
                // No ledger change, but the derived flag may still be stale
                // (e.g. a stream started/ended since the last write).
                return { isLoading: deriveIsLoading(state) };
              }
              const loadingConversationIds = loading
                ? [...state.loadingConversationIds, targetId]
                : state.loadingConversationIds.filter((id) => id !== targetId);
              return {
                loadingConversationIds,
                isLoading: deriveIsLoading({ ...state, loadingConversationIds }),
              };
            },
            undefined,
            'chat/setLoading',
          ),

        setError: (error, conversationId) =>
          set(
            (state) =>
              conversationId && conversationId !== state.activeConversationId ? state : { error },
            undefined,
            'chat/setError',
          ),

        setAccountUsageBlock: (accountUsageBlock) =>
          set(
            (state) =>
              accountUsageBlockEqual(state.accountUsageBlock, accountUsageBlock)
                ? state
                : { accountUsageBlock },
            undefined,
            'chat/setAccountUsageBlock',
          ),

        // Model
        setSelectedModel: (modelId, tier) =>
          set(
            { selectedModel: modelId, selectedModelTier: tier },
            undefined,
            'chat/setSelectedModel',
          ),

        // Draft
        setDraftContent: (content, conversationId) =>
          set(
            (state) => {
              const targetId =
                conversationId === undefined ? state.activeConversationId : conversationId;
              const key = conversationKey(targetId);
              const draftsByConversation = { ...state.draftsByConversation };
              const draftOwnersByConversation = { ...state.draftOwnersByConversation };
              if (content || targetId) draftsByConversation[key] = content;
              else delete draftsByConversation[key];
              if (content || targetId) {
                draftOwnersByConversation[key] =
                  state.draftsByConversation[key] === content
                    ? (state.draftOwnersByConversation[key] ?? {})
                    : {};
              } else delete draftOwnersByConversation[key];
              return {
                draftsByConversation,
                draftOwnersByConversation,
                ...(key === conversationKey(state.activeConversationId)
                  ? { draftContent: content }
                  : {}),
              };
            },
            undefined,
            'chat/setDraftContent',
          ),

        getDraftContent: (conversationId) => {
          const state = get();
          const targetId =
            conversationId === undefined ? state.activeConversationId : conversationId;
          return state.draftsByConversation[conversationKey(targetId)] ?? '';
        },

        clearDraftContent: (conversationId) =>
          set(
            (state) => {
              const targetId =
                conversationId === undefined ? state.activeConversationId : conversationId;
              const key = conversationKey(targetId);
              const draftsByConversation = { ...state.draftsByConversation };
              const draftOwnersByConversation = { ...state.draftOwnersByConversation };
              if (targetId) draftsByConversation[key] = '';
              else delete draftsByConversation[key];
              if (targetId) draftOwnersByConversation[key] = {};
              else delete draftOwnersByConversation[key];
              return {
                draftsByConversation,
                draftOwnersByConversation,
                ...(key === conversationKey(state.activeConversationId)
                  ? { draftContent: '' }
                  : {}),
              };
            },
            undefined,
            'chat/clearDraftContent',
          ),

        setQueuedFollowUps: (conversationId, update) =>
          set(
            (state) => {
              const key = conversationKey(conversationId);
              const current = state.queuedFollowUpsByConversation[key];
              const next = update(current ?? []);
              if (next === current) return state;
              return {
                queuedFollowUpsByConversation: {
                  ...state.queuedFollowUpsByConversation,
                  [key]: next,
                },
              };
            },
            undefined,
            'chat/setQueuedFollowUps',
          ),

        deferUnsentDraft: (content, conversationId) =>
          set(
            (state) => {
              const key = conversationKey(conversationId);
              const waiting = state.deferredUnsentDraftsByConversation[key];
              return {
                deferredUnsentDraftsByConversation: {
                  ...state.deferredUnsentDraftsByConversation,
                  [key]: waiting ? `${waiting}\n\n${content}` : content,
                },
              };
            },
            undefined,
            'chat/deferUnsentDraft',
          ),

        clearDeferredUnsentDraft: (conversationId) =>
          set(
            (state) => {
              const targetId =
                conversationId === undefined ? state.activeConversationId : conversationId;
              const key = conversationKey(targetId);
              if (!(key in state.deferredUnsentDraftsByConversation)) return state;
              const { [key]: _cleared, ...deferredUnsentDraftsByConversation } =
                state.deferredUnsentDraftsByConversation;
              return { deferredUnsentDraftsByConversation };
            },
            undefined,
            'chat/clearDeferredUnsentDraft',
          ),

        // Blocked sends
        parkBlockedSend: (fingerprint, content, temporary = false) =>
          set(
            (state) => {
              if (state.parkedSendsByFingerprint[fingerprint] === content) return state;
              const { [fingerprint]: _replacedCreatedAt, ...parkedSendCreatedAtByFingerprint } =
                state.parkedSendCreatedAtByFingerprint;
              return {
                parkedSendsByFingerprint: {
                  ...state.parkedSendsByFingerprint,
                  [fingerprint]: content,
                },
                parkedSendCreatedAtByFingerprint: temporary
                  ? parkedSendCreatedAtByFingerprint
                  : { ...parkedSendCreatedAtByFingerprint, [fingerprint]: Date.now() },
              };
            },
            undefined,
            'chat/parkBlockedSend',
          ),

        clearParkedSend: (fingerprint) =>
          set(
            (state) => {
              if (!(fingerprint in state.parkedSendsByFingerprint)) return state;
              const { [fingerprint]: _cleared, ...parkedSendsByFingerprint } =
                state.parkedSendsByFingerprint;
              const { [fingerprint]: _clearedCreatedAt, ...parkedSendCreatedAtByFingerprint } =
                state.parkedSendCreatedAtByFingerprint;
              return { parkedSendsByFingerprint, parkedSendCreatedAtByFingerprint };
            },
            undefined,
            'chat/clearParkedSend',
          ),

        // Composer toggles
        getComposerToggles: (conversationId) => {
          const state = get();
          const targetId =
            conversationId === undefined ? state.activeConversationId : conversationId;
          const key = conversationKey(targetId);
          return state.composerTogglesByConversation[key] ?? { ...DEFAULT_COMPOSER_TOGGLES };
        },

        setComposerToggles: (updates, conversationId) =>
          set(
            (state) => {
              const targetId =
                conversationId === undefined ? state.activeConversationId : conversationId;
              const key = conversationKey(targetId);
              const current = state.composerTogglesByConversation[key] ?? {
                ...DEFAULT_COMPOSER_TOGGLES,
              };
              return {
                composerTogglesByConversation: {
                  ...state.composerTogglesByConversation,
                  [key]: { ...current, ...withExclusiveCouncil(updates) },
                },
              };
            },
            undefined,
            'chat/setComposerToggles',
          ),

        /**
         * Carry the new-chat composer's toggles onto the conversation the first
         * send just created.
         *
         * Toggles are keyed by conversation so they cannot leak between chats,
         * and the new-chat surface writes into `PENDING_CONVERSATION_KEY`. But
         * the first send creates a real conversation and navigates to it, and
         * nothing moved the pending bucket across, so a chat started in Video
         * (or Image) reverted to a plain text composer the instant
         * its own conversation existed, mid-generation (founder 2026-08-13).
         * Drafts were already migrated this way; toggles were simply forgotten.
         *
         * Deliberately keyed to conversation CREATION rather than to any
         * activation: doing this on every `setActiveConversation` would let the
         * pending toggles bleed onto an existing chat opened from the sidebar.
         * Existing toggles on the target win, and the pending bucket is cleared
         * so the next new chat starts clean.
         *
         * Also migrates the new-chat surface's disabled-connector set for the
         * same reason: a connector switched off before the first message is
         * sent must stay off once that message creates the real conversation.
         */
        adoptPendingComposerToggles: (conversationId, fromId = PENDING_CONVERSATION_KEY) =>
          set(
            (state) => {
              const pending = state.composerTogglesByConversation[fromId];
              const pendingDisabledConnectors = state.disabledConnectorIdsByConversation[fromId];
              const pendingMemoryDisabled = state.memoryDisabledByConversation[fromId];
              if (
                (!pending && !pendingDisabledConnectors && !pendingMemoryDisabled) ||
                !conversationId
              ) {
                return {};
              }
              const targetKey = conversationKey(conversationId);
              const update: Partial<ChatState> = {};
              if (pending) {
                const existingTargetToggles = state.composerTogglesByConversation[targetKey];
                const { [fromId]: _pending, ...rest } = state.composerTogglesByConversation;
                update.composerTogglesByConversation = {
                  ...rest,
                  [targetKey]: {
                    ...pending,
                    taskRerun: null,
                    ...(existingTargetToggles ?? {}),
                  },
                };
              }
              if (pendingDisabledConnectors) {
                const { [fromId]: _pendingIds, ...rest } = state.disabledConnectorIdsByConversation;
                update.disabledConnectorIdsByConversation = {
                  ...rest,
                  [targetKey]: state.disabledConnectorIdsByConversation[targetKey] ?? [
                    ...pendingDisabledConnectors,
                  ],
                };
              }
              if (pendingMemoryDisabled !== undefined) {
                const { [fromId]: _pendingMemory, ...rest } = state.memoryDisabledByConversation;
                update.memoryDisabledByConversation = {
                  ...rest,
                  [targetKey]:
                    state.memoryDisabledByConversation[targetKey] ?? pendingMemoryDisabled,
                };
              }
              return update;
            },
            undefined,
            'chat/adoptPendingComposerToggles',
          ),

        markConversationWork: (conversationId) =>
          set(
            (state) => {
              if (!conversationId) return {};
              const key = conversationKey(conversationId);
              if (state.workModeByConversation[key] === AGI_WORK_MODE) return {};
              return {
                workModeByConversation: { ...state.workModeByConversation, [key]: AGI_WORK_MODE },
              };
            },
            undefined,
            'chat/markConversationWork',
          ),

        getDisabledConnectorIds: (conversationId) => {
          const state = get();
          const targetId =
            conversationId === undefined ? state.activeConversationId : conversationId;
          return state.disabledConnectorIdsByConversation[conversationKey(targetId)] ?? [];
        },

        setConnectorEnabled: (connectorId, enabled, conversationId) =>
          set(
            (state) => {
              const targetId =
                conversationId === undefined ? state.activeConversationId : conversationId;
              const key = conversationKey(targetId);
              const current = state.disabledConnectorIdsByConversation[key] ?? [];
              const next = enabled
                ? current.filter((id) => id !== connectorId)
                : current.includes(connectorId)
                  ? current
                  : [...current, connectorId];
              return {
                disabledConnectorIdsByConversation: {
                  ...state.disabledConnectorIdsByConversation,
                  [key]: next,
                },
              };
            },
            undefined,
            'chat/setConnectorEnabled',
          ),

        getMemoryEnabled: (conversationId) => {
          const state = get();
          const targetId =
            conversationId === undefined ? state.activeConversationId : conversationId;
          return state.memoryDisabledByConversation[conversationKey(targetId)] !== true;
        },

        setMemoryEnabled: (enabled, conversationId) =>
          set(
            (state) => {
              const targetId =
                conversationId === undefined ? state.activeConversationId : conversationId;
              const key = conversationKey(targetId);
              return {
                memoryDisabledByConversation: {
                  ...state.memoryDisabledByConversation,
                  [key]: !enabled,
                },
              };
            },
            undefined,
            'chat/setMemoryEnabled',
          ),

        setPendingTemporaryChat: (value) =>
          set({ pendingTemporaryChat: value }, undefined, 'chat/setPendingTemporaryChat'),

        setTemporaryChatPersonalized: (value) =>
          set({ temporaryChatPersonalized: value }, undefined, 'chat/setTemporaryChatPersonalized'),

        // Reset
        resetOnWorkspaceSwitch: () =>
          set(
            (state) => ({
              ...initialState,
              selectedModel: state.selectedModel,
              selectedModelTier: state.selectedModelTier,
            }),
            undefined,
            'chat/resetOnWorkspaceSwitch',
          ),
        reset: () => set(initialState, undefined, 'chat/reset'),
      }),
      {
        name: 'agiworkforce-web-chat',
        storage: createJSONStorage(() => localStorage),
        version: 5,
        partialize: (state) => {
          const parkedSends = pruneParkedSends(
            state.parkedSendsByFingerprint,
            state.parkedSendCreatedAtByFingerprint,
          );
          return {
            // Per-conversation composer toggles are deliberately NOT persisted:
            // they describe one live conversation's next turn. Managed search is
            // ambient and therefore has no stale user preference to carry.
            selectedModel: state.selectedModel,
            selectedModelTier: state.selectedModelTier,
            // Unlike the composer toggles above, a per-conversation connector
            // opt-out is a standing decision about what a chat is allowed to
            // reach, not a next-turn default -- it must survive a reload.
            disabledConnectorIdsByConversation: state.disabledConnectorIdsByConversation,
            // Same reasoning: a per-chat Memory opt-out is a standing decision
            // about that conversation, not a next-turn default.
            memoryDisabledByConversation: state.memoryDisabledByConversation,
            // Same reasoning again: a conversation that ran a task is a
            // standing fact, not a next-turn default.
            workModeByConversation: state.workModeByConversation,
            ...parkedSends,
          };
        },
        merge: (persistedState, currentState) => {
          const persisted = (persistedState ?? {}) as Partial<ChatState>;
          const parkedSends = pruneParkedSends(
            persisted.parkedSendsByFingerprint,
            persisted.parkedSendCreatedAtByFingerprint,
          );
          return {
            ...currentState,
            ...persisted,
            ...parkedSends,
            composerTogglesByConversation: currentState.composerTogglesByConversation,
          };
        },
        migrate: (persisted: unknown) => {
          const next = { ...(persisted as Record<string, unknown>) };
          // v2 persisted a user-controlled search default. Search is automatic
          // in v3, so retaining that bit could silently disable it forever.
          delete next['webSearchByDefault'];
          const persistedModel =
            typeof next['selectedModel'] === 'string' ? next['selectedModel'] : 'auto';
          const canonicalModel = normalizeModelId(persistedModel) ?? persistedModel;
          if (!isAutoModeModelId(canonicalModel) && !getModelMetadataById(canonicalModel)) {
            next['selectedModel'] = 'auto';
            next['selectedModelTier'] = 'balanced';
          } else {
            next['selectedModel'] = canonicalModel;
          }
          Object.assign(
            next,
            pruneParkedSends(
              next['parkedSendsByFingerprint'] as Record<string, string> | undefined,
              next['parkedSendCreatedAtByFingerprint'] as Record<string, number> | undefined,
            ),
          );
          return next;
        },
      },
    ),
    { name: 'ChatStore', enabled: process.env.NODE_ENV === 'development' },
  ),
);

// Selectors for performance
export const selectMessages = (state: ChatState) => state.messages;
export const selectConversations = (state: ChatState) => state.conversations;
export const selectActiveConversationId = (state: ChatState) => state.activeConversationId;
export const selectIsStreaming = (state: ChatState) => state.isStreaming;
export const selectIsLoading = (state: ChatState) => state.isLoading;
/**
 * Whether one named conversation has a turn in flight.
 * Use this (not the derived active-only `isLoading`) anywhere a component must
 * reason about a conversation other than the one currently displayed.
 */
export const selectIsConversationLoading = (conversationId: string | null) => (state: ChatState) =>
  conversationId !== null &&
  (state.loadingConversationIds.includes(conversationId) ||
    state.streamingConversationIds.includes(conversationId));
/** Whether one route-owned conversation has a live stream. Unlike the
 * active-conversation selector below, this is safe during the short interval
 * between a URL change and the async transcript loader updating the store's
 * active id. */
export const selectIsConversationStreaming =
  (conversationId: string | null) => (state: ChatState) =>
    conversationId !== null && state.streamingConversationIds.includes(conversationId);
/**
 * One shared array for every "this conversation has no rows" answer. A selector
 * that returned a fresh `[]` would hand a subscriber a new snapshot on every
 * unrelated store write, which is a re-render per keystroke elsewhere in the app
 * and, through useSyncExternalStore, a loop.
 */
const EMPTY_MESSAGES: Message[] = [];

/**
 * One named conversation's transcript, resolved to its active path. This is the set an abandoned variant must never appear in, LLM
 * context, share, export, snapshots and the retry-banner scan all read it.
 * Anything that has to reason about the tree wants `selectConversationAllRows`.
 *
 * Resolving a branched conversation allocates, so read this imperatively
 * (`selectConversationMessages(id)(useChatStore.getState())`) rather than
 * subscribing with it; components already have the resolved path in `messages`.
 */
export const selectConversationMessages =
  (conversationId: string | null) =>
  (state: ChatState): Message[] =>
    conversationId === null
      ? EMPTY_MESSAGES
      : resolveVisibleThread(
          state.messagesByConversation[conversationId] ?? EMPTY_MESSAGES,
          state.activeLeafByConversation[conversationId] ?? null,
        );
/**
 * Every row one conversation has loaded, on the visible path or not. What the
 * pager counts siblings over; not what a prompt or an export is built from.
 * Safe to subscribe with: it returns the bucket itself, or the shared empty.
 */
export const selectConversationAllRows =
  (conversationId: string | null) =>
  (state: ChatState): Message[] =>
    conversationId === null
      ? EMPTY_MESSAGES
      : (state.messagesByConversation[conversationId] ?? EMPTY_MESSAGES);
/** The row one conversation's visible path ends at, or null when it is linear. */
export const selectActiveLeafId = (conversationId: string | null) => (state: ChatState) =>
  conversationId === null ? null : (state.activeLeafByConversation[conversationId] ?? null);
/** Whether the ACTIVE conversation specifically has a live stream -- what
 *  per-conversation UI (composer, Stop button) should key off instead of
 *  the global `isStreaming`, which stays true while any background
 *  conversation is still generating. */
export const selectIsActiveConversationStreaming = (state: ChatState) =>
  state.activeConversationId !== null &&
  state.streamingConversationIds.includes(state.activeConversationId);
export const selectSelectedModel = (state: ChatState) => state.selectedModel;
export const selectError = (state: ChatState) => state.error;
export { AGI_WORK_MODE } from '@agiworkforce/types';

/**
 * Whether a conversation ran a task, from either half of the answer: the
 * server's derived mode (durable, survives a new device) or the persisted
 * signal of the turn itself (present before the list refetches).
 * Returns a boolean so a subscriber re-renders only when the verdict changes.
 */
export const selectIsAgiWorkConversation =
  (conversationId: string | null | undefined) =>
  (state: ChatState): boolean => {
    if (!conversationId) return false;
    if (state.workModeByConversation[conversationKey(conversationId)] === AGI_WORK_MODE) {
      return true;
    }
    return state.conversations.some(
      (conversation) =>
        conversation.id === conversationId && conversation.workMode === AGI_WORK_MODE,
    );
  };

/** The messages waiting in one chat, or undefined before this document read them. */
export const selectQueuedFollowUps =
  (conversationId: string | null) =>
  (state: ChatState): readonly QueuedFollowUp[] | undefined =>
    state.queuedFollowUpsByConversation[conversationKey(conversationId)];

/** Subscribable form of `getDraftContent`, with the same key resolution. */
export const selectDraftContent =
  (conversationId?: string | null) =>
  (state: ChatState): string =>
    state.draftsByConversation[
      conversationKey(conversationId === undefined ? state.activeConversationId : conversationId)
    ] ?? '';

export const selectDeferredUnsentDraft =
  (conversationId?: string | null) =>
  (state: ChatState): string =>
    state.deferredUnsentDraftsByConversation[
      conversationKey(conversationId === undefined ? state.activeConversationId : conversationId)
    ] ?? '';

/**
 * The whole parked-send map, returned by reference so a subscriber does not
 * re-render on every unrelated store write.
 */
export const selectParkedSends = (state: ChatState): Record<string, string> =>
  state.parkedSendsByFingerprint;

/**
 * The oldest still-parked blocked send, or null. Insertion order is the order
 * the user pressed send in, so the first entry is the one owed back first.
 */
export function firstParkedSend(
  parkedSends: Record<string, string>,
): { fingerprint: string; content: string } | null {
  for (const [fingerprint, content] of Object.entries(parkedSends)) {
    return { fingerprint, content };
  }
  return null;
}
