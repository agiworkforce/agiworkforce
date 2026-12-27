import type { SearchResponse, SearchResult } from './search-media';
import {
  isEffort,
  thinkingOnByDefault,
  type CloudWorkMode,
  type CloudWorkModeRequest,
  type Effort,
} from '@agiworkforce/types';
import type {
  FreeLimitReason,
  ToolApprovalRequestContext,
  ToolApprovalReview,
  WorkWithheldReason,
} from '@agiworkforce/cloud-contracts';
import type { ArtifactDerivationPolicy } from '@agiworkforce/artifacts';
import type { CitationOffsets } from '@agiworkforce/unified-chat/message-sources';
import { isChatOutputFormat, type ChatOutputFormat } from '@/lib/chat-output-format';
export type { SearchResponse, SearchResult, MediaGenerationResult } from './search-media';
export type WebSearchResults = SearchResponse | SearchResult[];
export type WebChatStyleMode = 'concise' | 'formal' | 'explanatory';

export type DocumentFormat = 'markdown' | 'pdf' | 'docx';

export interface GeneratedDocument {
  title: string;
  content: string;
  metadata: {
    type: string;
    generatedAt: Date;
    wordCount: number;
    tokensUsed?: number;
    model?: string;
  };
}

export interface SendReplayMetadata {
  webSearchEnabled?: boolean;
  thinkingEnabled?: boolean;
  thinkingEffort?: Effort;
  codeExecutionEnabled?: boolean;
  officeCreationEnabled?: boolean;
  officeOutputFormat?: ChatOutputFormat;
  workMode?: CloudWorkMode;
  styleMode?: WebChatStyleMode;
  hasSkillInstruction?: boolean;
  skillName?: string;
}

export function isWebSearchResponse(value: unknown): value is SearchResponse {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Array.isArray((value as { results?: unknown }).results)
  );
}

export function countWebSearchSources(searchResults: WebSearchResults | undefined): number {
  if (!searchResults) return 0;
  if (Array.isArray(searchResults)) {
    return searchResults.filter((result) => Boolean(result.url)).length;
  }

  const resultUrls = searchResults.results.filter((result) => Boolean(result.url)).length;
  const sourceUrls = (searchResults.sources ?? []).filter(Boolean).length;
  return resultUrls + sourceUrls;
}

export function hasWebSearchSources(searchResults: WebSearchResults | undefined): boolean {
  return countWebSearchSources(searchResults) > 0;
}

function isWebChatStyleMode(value: unknown): value is WebChatStyleMode {
  return value === 'concise' || value === 'formal' || value === 'explanatory';
}

/**
 * The switch position a saved turn was sent with, or undefined when nobody picked one. Messages
 * saved before the switch worked on a model that starts on hold an off that was only the default,
 * and a picked off is saved with the `none` effort.
 */
export function replayedThinking(
  modelId: string | null | undefined,
  replay: SendReplayMetadata | undefined,
): boolean | undefined {
  if (
    replay?.thinkingEnabled === false &&
    replay.thinkingEffort !== 'none' &&
    thinkingOnByDefault(modelId)
  ) {
    return undefined;
  }
  return replay?.thinkingEnabled;
}

export function createSendReplayMetadata(params: {
  webSearchEnabled?: boolean;
  thinkingEnabled?: boolean;
  thinkingEffort?: Effort;
  codeExecutionEnabled?: boolean;
  officeCreationEnabled?: boolean;
  officeOutputFormat?: ChatOutputFormat;
  workMode?: CloudWorkModeRequest;
  styleMode?: string;
  hasSkillInstruction?: boolean;
  skillName?: string;
}): SendReplayMetadata | undefined {
  const replay: SendReplayMetadata = {};
  if (typeof params.webSearchEnabled === 'boolean')
    replay.webSearchEnabled = params.webSearchEnabled;
  if (typeof params.thinkingEnabled === 'boolean') replay.thinkingEnabled = params.thinkingEnabled;
  if (isEffort(params.thinkingEffort)) replay.thinkingEffort = params.thinkingEffort;
  if (typeof params.codeExecutionEnabled === 'boolean') {
    replay.codeExecutionEnabled = params.codeExecutionEnabled;
  }
  if (typeof params.officeCreationEnabled === 'boolean') {
    replay.officeCreationEnabled = params.officeCreationEnabled;
  }
  if (isChatOutputFormat(params.officeOutputFormat)) {
    replay.officeOutputFormat = params.officeOutputFormat;
  }
  if (params.workMode === 'chat' || params.workMode === 'agiwork') {
    replay.workMode = params.workMode;
  }
  if (isWebChatStyleMode(params.styleMode)) replay.styleMode = params.styleMode;
  if (params.hasSkillInstruction) replay.hasSkillInstruction = true;
  // The name is what makes the turn replayable; without it Regenerate can only
  // refuse, because it cannot reproduce the instructions the answer was given.
  if (params.skillName) replay.skillName = params.skillName;
  return Object.keys(replay).length > 0 ? replay : undefined;
}

/**
 * What the free lane's refusal adds to the card, and nothing more.
 *
 * Its presence is what selects the free-capacity variant: this is a shared pool
 * with a clock on it, not a plan limit, so the card owes the reader a countdown
 * and a way out that is not buying anything. `retryAt` is absent when the server
 * could not name an instant, and the card degrades to an enabled retry.
 */
export interface FreeCapacitySlot {
  retryAt?: string;
  /** The server's own BYOK destination; web never invents one. */
  byokHref?: string;
}

export interface FreeLimitSlot {
  modelId: string;
  modelName: string;
  reason: FreeLimitReason;
  alternativeModel?: { id: string; name: string };
  byokHref?: string;
}

export type PaywallRecoveryAction =
  'upgrade' | 'subscribe' | 'manage_billing' | 'view_usage' | 'top_up' | 'contact_support';

export interface PaywallSlot {
  feature: string;
  requiredTier: string;
  reason?: string;
  recoveryAction?: PaywallRecoveryAction;
  showUpgradeCta?: boolean;
  showResetTime?: boolean;
  suggestStandardModel?: boolean;
  /** The server's own pick of a model that can answer now; preferred over any local guess. */
  alternativeModelId?: string;
  /**
   * The limit stopped a turn that had already produced work. The answer stays
   * on screen and this card sits under it, instead of replacing the turn.
   */
  keepsPartialAnswer?: boolean;
  resetAt?: string;
  freeCapacity?: FreeCapacitySlot;
  freeLimit?: FreeLimitSlot;
}

export interface ToolEntry {
  id?: string;
  name: string;
  status:
    | 'pending'
    | 'running'
    | 'completed'
    | 'failed'
    | 'awaiting_approval'
    | 'awaiting_device'
    | 'awaiting_input';
  durationMs?: number;
  args?: string;
  parameters?: Record<string, unknown>;
  parallelGroup?: string;
  error?: string;
  connectorId?: string;
  inputRequests?: Record<string, unknown>;
  /** When true, this tool call is blocked on user approval before execution. */
  requiresApproval?: boolean;
  /** Approval decision recorded by the user (true = approved, false = rejected). */
  approved?: boolean;
  /** Raw tool_call_id from the model, used for the approval round-trip. */
  toolCallId?: string;
  /** The server's risk review of a call awaiting approval, and the scopes it may be granted for. */
  approvalReview?: ToolApprovalReview;
  /** The agent, reason, expiry and action hash the server sent with the request. */
  approvalRequest?: ToolApprovalRequestContext;
  /** JSON-serialized args from the model, for display in the approval card. */
  rawArgs?: Record<string, unknown>;
  /** Tool result content after execution. */
  result?: string;
  /** Playful action phrase shown in the timeline running-state header (e.g. "Running code"). */
  statusPhrase?: string;
  /** Host-authored one line naming what a device step runs and where. */
  summary?: string;
  /** Which machine a device step is waiting on, for the surfaces that are not it. */
  deviceName?: string;
  /** The step was given to another device than the one that shows this. */
  onOtherDevice?: boolean;
  /**
   * The picture a screen step returned, as a data URL. Held only here, on the
   * machine that captured it: it travels to the model as the step's result and
   * is never persisted with the transcript, so a reload shows the step without
   * it rather than a stale image of someone's desktop.
   */
  resultImage?: string;
}

export interface ThinkingSegment {
  id: string;
  content: string;
  isStreaming: boolean;
  startedAt: string;
  completedAt: string | null;
  durationSeconds?: number;
}

export interface WebChatMessageMetadata {
  contentSaveConflict?: boolean;
  assistantContentEdit?: string;
  artifactDerivation?: ArtifactDerivationPolicy;
  tokensUsed?: number;
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cachedInputTokens?: number;
  model?: string;
  provider?: string;
  routeLane?: string;
  /** The server would have run this turn as Work on a plan that includes it. */
  workWithheld?: WorkWithheldReason;
  cost?: number;
  totalDurationMs?: number;
  selectionReason?: string;

  thinkingContent?: string;
  isThinkingStreaming?: boolean;
  thinkingStartedAt?: string;
  thinkingCompletedAt?: string;
  thinkingDurationSeconds?: number;
  thinkingSegments?: ThinkingSegment[];
  thinkingSteps?: string[];

  isStreaming?: boolean;

  finishReason?: string;

  streamError?: { message: string; code?: string; retryable?: boolean };

  sendReplay?: SendReplayMetadata;

  isSearching?: boolean;
  searchResults?: WebSearchResults;
  /**
   * The client's post-stream metadata save failed and was not retried.
   *
   * Client-only: it describes a write that did not happen, so it can never
   * itself be written. It exists so the transcript can say what the reader
   * would otherwise discover by reloading and finding the sources gone.
   */
  metadataNotSaved?: true;

  isExecutingCode?: boolean;
  codeExecutionResult?: unknown;

  tools?: ToolEntry[];
  toolResult?: boolean;
  toolType?: string;

  imageUrl?: string;
  imageGenPrompt?: string;
  imageGenAspect?: string;
  imageGenModel?: string;
  imageRetryAt?: string;
  imageJobId?: string;
  imageData?: unknown;
  videoUrl?: string;
  thumbnailUrl?: string;
  videoTaskId?: string;
  videoStatus?: 'queued' | 'processing' | 'completed' | 'failed';
  videoProvider?: 'google' | 'runway' | 'openrouter';
  videoModel?: string;
  videoProgress?: number;
  videoError?: string;
  videoRetryable?: boolean;
  documentData?: unknown;
  computeSession?: unknown;
  generatedFile?: unknown;
  artifactManifest?: unknown;

  paywall?: PaywallSlot;
  /** On a question the account's usage limit refused: the limit as the refusal stated it. */
  usageRefusal?: PaywallSlot;

  citations?: Array<{
    type?: string;
    cited_text?: string;
    title?: string;
    url?: string;
  }>;
  /** Where each citation arrived in the answer, so a `[n]` resolves to the page it closes. */
  citationOffsets?: CitationOffsets;

  reaction?: string;

  isPinned?: boolean;

  privacyMode?: string;
  providerMode?: string;
  handoffDraftId?: string;
  handoffPreviewHashSha256?: string;
  handoffSourceConversationId?: string;
}
