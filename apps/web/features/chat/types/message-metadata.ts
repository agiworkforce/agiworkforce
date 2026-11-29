import type { SearchResponse, SearchResult } from './search-media';
import {
  isEffort,
  type CloudWorkMode,
  type CloudWorkModeRequest,
  type Effort,
} from '@agiworkforce/types';
import type { FreeLimitReason, WorkWithheldReason } from '@agiworkforce/cloud-contracts';
import type { ArtifactDerivationPolicy } from '@agiworkforce/artifacts';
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
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  durationMs?: number;
  args?: string;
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

  citations?: Array<{
    type?: string;
    cited_text?: string;
    title?: string;
    url?: string;
  }>;

  reaction?: string;

  isPinned?: boolean;

  privacyMode?: string;
  providerMode?: string;
  handoffDraftId?: string;
  handoffPreviewHashSha256?: string;
  handoffSourceConversationId?: string;
}
