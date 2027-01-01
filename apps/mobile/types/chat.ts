import type { AgentEventSource, InteractiveCard, ToolStatus } from '@agiworkforce/types';
import type {
  ArtifactManifest,
  ChatMessage as CanonicalChatMessage,
  ComputeSession,
  GeneratedFile,
} from '@agiworkforce/types';
import type {
  ToolApprovalDecisionValue,
  ToolApprovalRead,
  ToolApprovalReview,
} from '@agiworkforce/cloud-contracts';
import type { MessageSource } from '@/src/features/chat/utils/messageSources';

export type { CanonicalChatMessage };

export type MessageRole = 'user' | 'assistant' | 'system';

export type MessageType = 'text' | 'image' | 'video';

export interface MessageAttachment {
  url: string;
  mimeType: string;
  fileName: string;
  fileSize?: number;
  assetId?: string;
}

export interface MessageSharedAttachment {
  name: string;
}

export interface Artifact {
  id: string;
  type: 'code' | 'email' | 'research' | 'image' | 'chart' | 'document';
  title: string;
  content: string;
  language?: string;
  computeSession?: ComputeSession;
  generatedFile?: GeneratedFile;
  artifactManifest?: ArtifactManifest;
  metadata?: Record<string, unknown>;
}

export interface ToolSearchResult extends AgentEventSource {
  publishedDate?: string;
}

export interface ToolCall {
  id: string;
  name: string;
  command?: string;
  filePath?: string;
  input?: string;
  output?: string;
  stderr?: string;
  exitCode?: number;
  status: ToolStatus;
  duration?: number;
  searchResults?: ToolSearchResult[];
  requiresApproval?: boolean;
  approvalDecision?: 'approved' | 'rejected';
  approvalGuidance?: string;
  approvalRiskLevel?: RiskLevel;
  approvalReview?: ToolApprovalReview;
  /** Names the exact call the server asked about; an approval of an agent's step needs it. */
  approvalActionHash?: string;
  /** What the server read for the question, such as the email a draft id stands for. */
  approvalRead?: ToolApprovalRead;
  approvalScope?: ToolApprovalDecisionValue;
  toolCallId?: string;
}

export type RiskLevel = 'low' | 'medium' | 'high';

export interface ApprovalRequest {
  id: string;
  toolName: string;
  description: string;
  riskLevel: RiskLevel;
  type: 'file_delete' | 'command' | 'api_call' | 'data_modification' | 'other';
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: string;
  expiresAt?: string;
  countdown?: number;
}

export type StepIcon = 'thinking' | 'searching' | 'coding' | 'command' | 'success' | 'error';

export interface StatusStep {
  id: string;
  icon: StepIcon;
  message: string;
  detail?: string;
  progress?: number;
  status: 'running' | 'completed' | 'failed';
}

export interface PendingToolInputCall {
  toolCallId: string;
  name: string;
  connectorId: string;
  round: number;
  inputRequests: Record<string, unknown>;
}

export interface PendingToolInput {
  runId: string;
  requestedAt: string;
  toolCalls: PendingToolInputCall[];
}

export interface ChatMessage extends Omit<CanonicalChatMessage, 'attachments'> {
  serverVersion?: string;
  /**
   * Absent on a message from a pre-threading server; `null` names a root of the
   * conversation's sibling tree. Satisfies `ThreadedMessage` so the shared
   * resolver in `@agiworkforce/cloud-contracts` reads mobile rows directly.
   */
  parentId?: string | null;
  attachments?: MessageAttachment[];
  artifacts?: Artifact[];
  toolCalls?: ToolCall[];
  pendingToolInput?: PendingToolInput;
  answeredToolInput?: PendingToolInput;
  steps?: StatusStep[];
  type?: MessageType;
  imageUrl?: string;
  imageGenPersisted?: boolean;
  revisedPrompt?: string;
  imageAspectRatio?: string;
  isGeneratingImage?: boolean;
  imageGenProgress?: number;
  imageGenStatus?: 'pending' | 'generating' | 'completed' | 'failed';
  imageGenError?: string;
  imageGenRetryAt?: number;
  imageGenPrompt?: string;
  videoUrl?: string;
  videoThumbnailUrl?: string;
  isGeneratingVideo?: boolean;
  videoGenStatus?: 'queued' | 'processing' | 'completed' | 'failed' | 'timeout' | 'cancelled';
  videoGenProgress?: number;
  videoGenError?: string;
  videoGenPrompt?: string;
  videoTaskId?: string;
  videoGenCancelRequested?: boolean;
  videoGenCancelError?: string;
  citations?: MessageSource[];
  interactiveCards?: InteractiveCard[];
  isQueued?: boolean;
  offlineQueueId?: string;
  queueFailed?: boolean;
  tokensPerSecond?: number;
  firstTokenLatencyMs?: number;
  runtimeTier?: import('@/src/features/chat/components/PerformanceChip').RuntimeTier;
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
  createdAt: string;
  messageCount: number;
  pinned: boolean;
  /** Starred on another device; synced read-only, like web's star on a chat row. */
  starred?: boolean;
  lastMessage?: string;
  model?: string;
  provider?: string;
  executionMode?: 'local' | 'cloud';
  tags?: string[];
  projectId?: string;
  /** The workspace the chat belongs to: null is Personal, absent means the server has not said. */
  organizationId?: string | null;
  temporary?: boolean;
  unread?: boolean;
  serverVersion?: string;
  userTitlePending?: boolean;
  parentConversationId?: string;
  forkPointMessageId?: string;
  /**
   * Absent means the server never sent the field and cannot thread; present.
   * including `null`, means it can. The distinction decides whether an edit or
   * a regenerate branches or replaces, so it must survive every merge.
   */
  activeLeafMessageId?: string | null;
  /**
   * The chat this one continues, as the conversation detail resolves it live.
   * Both fields are null once the original is deleted or unreadable; absent
   * means the server has not said, so a list refresh must keep the last value.
   */
  continuedFrom?: { conversationId: string | null; title: string | null } | null;
  /** The summary this chat started from; only the conversation detail carries it. */
  continuationSummary?: string | null;
}

export type ConversationGroup = 'Today' | 'Yesterday' | 'This Week' | 'Older';
