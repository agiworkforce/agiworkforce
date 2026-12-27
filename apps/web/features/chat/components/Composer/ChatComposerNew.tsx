'use client';

import React, {
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  useMemo,
  useSyncExternalStore,
  memo,
} from 'react';
import {
  Plus,
  X,
  Clock,
  BookOpen,
  ChevronRight,
  ChevronDown,
  Check,
  Image as ImageIcon,
  ImageOff,
  Palette,
  Pencil,
  Square,
  Video,
  FileText,
  Terminal,
  Folder,
  FolderOpen,
  Telescope,
  Scale,
  Brain,
  Maximize2,
  Minimize2,
  CircleAlert,
} from '@agiworkforce/icons';
import { onDemand } from '@shared/components/OnDemand';
import { cn } from '@shared/lib/utils';
import { toUserMessage } from '@/lib/user-error-message';
import { formatUsageResetMoment } from '@/lib/usage-reset-moment';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { isBillingPolicyReady } from '@shared/stores/billing-policy';
import { SlashCommandMenu, type SlashCommandMenuHandle } from './SlashCommandMenu';
import { useSettingsModal } from '@features/settings/components/SettingsModalProvider';
import { useSettingsStore } from '@shared/stores/web-settings-store';
import { useAgiWorkAccess } from '@features/chat/lib/use-agi-work-access';
import type {
  UpgradeContext,
  UpgradeTarget,
} from '@/features/chat/components/dialogs/UpgradePlanDialog';
import type { CouncilConfig, CouncilSpendLimit } from '@agiworkforce/cloud-contracts';
import { SendButton } from './SendButton';
import { ComposerInput } from './ComposerInput';
import { composerFocusEvents, markAutomaticFocus } from '@agiworkforce/unified-chat/composer-focus';
import { ImageMaskDialog, type ImageMaskResult } from './ImageMaskDialog';
import { ComposerFooter } from './ComposerFooter';
import { StyleMenu, useActiveStyleName } from './StyleMenu';
import { TaskRerunPanel } from './TaskRerunPanel';
import { PHONE_TOUCH_HIT_AREA_CLASS } from './touchHitArea';
import { WorkUsageCard } from '../WorkUsageCard';
import { freeQuotaSelection } from '../../lib/free-quota-selection';
import { useFreeModelPromotion } from '@features/chat/hooks/use-free-model-promotion';
import {
  freeModelAttachmentKind,
  freeModelHandoffReason,
  freeQuotaChatOffering,
} from '../../lib/free-model-handoff';
import { freeModelTurnNotes } from '../../lib/free-model-turn-notes';
import { FreeModelTurnNotes } from './FreeModelTurnNotes';
import { OfficialConnectorLogo } from '@/features/connectors/components/OfficialConnectorLogo';
import { DragDropOverlay } from './DragDropOverlay';
import { VoiceInputButton } from './VoiceInputButton';
import { VoiceEntryButton } from './VoiceEntryButton';
import { offerSideChatSlot } from '@/features/desktop-host/lib/side-chat-slot';
import { DictationStrip } from './DictationStrip';
import { DOCKED_APPROVAL_SELECTOR, takeDockedApprovalFocus } from '../approvals/DockedApproval';
import { useBoxYieldsToQuestion, writesOn } from '../../hooks/use-box-yields-to-question';
import type { RequestAuthority } from '@/lib/identity/request-authority';
import { useReadonlyIdentityLifetime } from '@/lib/identity/useSessionSnapshot';
import { getProviderModeForModel } from '@shared/lib/provider-mode-for-model';
import { getConversationProviderMode } from '@features/chat/lib/localByokHandoff';
import { conversationHoldsLocalTurns } from '@features/chat/lib/local-origin';
import {
  DICTATION_DISABLED_IN_SETTINGS,
  dictationSwitchedOffReason,
  useDictation,
} from '@features/chat/hooks/use-dictation';
import {
  DesktopRuntimeError,
  LOCAL_ATTACHMENT_REFUSAL,
  type WorkspaceRoot,
} from '@agiworkforce/local-runtime-contract';
import {
  BrowserToolsDialog,
  LocalCommandDialog,
  LocalFolderAttachDialog,
  clipboardAttachments,
  readHostClipboard,
  useDesktopHost,
  useDesktopVoiceHotkey,
  useDesktopWindowHidden,
  useLocalModelSelection,
} from '@/features/desktop-host';
import { isQuickAskPath } from '@features/chat/lib/new-chat-entry';
import { DICTATION_STATUS } from '@features/chat/lib/dictation-machine';
import { useLeaveLocalModel } from '@features/chat/hooks/useLeaveLocalModel';
import { useFreeTrialStore } from '@features/chat/stores/freeTrialStore';
import { AttachmentPreview, type AttachmentUploadVisualStatus } from './AttachmentPreview';
import { AnchoredComposerMenu } from './AnchoredComposerMenu';
import { MODEL_MENU_WIDTH_CLASS } from './composer-menu';
import { VideoCostEstimate } from './VideoCostEstimate';
import {
  isVideoInputImage,
  readVideoInputImages,
  videoInputImageLimit,
  videoInputKindFor,
  type VideoInputKind,
} from './video-input-images';
import type { VideoInputImages } from '@features/media/services/media-api-service';
import {
  MEDIA_IMAGE_TOO_LARGE_MESSAGE,
  MediaImageTooLargeError,
} from '@features/media/lib/media-image-refs';
import {
  ComposerApprovalModeControl,
  ComposerPlusMenu,
  attachmentUnavailableNotice,
  connectorToggleId,
  onLocalFolderAttachRequest,
  type ComposerPlusMenuConnector,
} from './ComposerPlusMenu';
import {
  useConnectorsNeedUpgrade,
  useImageGenerationAllowed,
} from '@features/chat/hooks/use-home-starter-eligibility';
import {
  COMPOSER_FILES_ATTACH_FAILED_COPY,
  COMPOSER_FILES_LOADING_LABEL,
  libraryFileGlyph,
  libraryItemToFile,
  useLibraryFiles,
} from './library-files';
import { getAcceptAttribute, useAttachments } from '@features/chat/hooks/use-attachments';
import {
  useStagedChatAttachments,
  type ResolveChatAttachmentStaging,
} from '@features/chat/hooks/use-staged-chat-attachments';
import { releaseStagedChatAttachment } from '@features/chat/services/chat-attachment-upload';
import { chatDraftRefusalNotes } from '@features/chat/lib/attachment-metadata';
import { preloadTranscriptMarkdown } from '@features/chat/lib/preload-transcript-markdown';
import { isChatImageMimeType } from '@/lib/chat-attachment-policy';
import { useSkillsList, type SkillItem } from '@features/chat/hooks/use-skills-list';
import { readFolderForMention, useMentionFolders } from '@features/chat/hooks/use-mention-folders';
import { useMediaModelAvailability } from '@features/chat/hooks/use-media-model-availability';
import { usePromotionalMediaModels } from '@features/chat/hooks/use-promotional-media-models';
import { useWorkspacePolicy } from '@shared/hooks/use-workspace-policy';
import { freeMediaAccess, freeMediaOfferNote } from '@/features/models/lib/free-media';
import {
  planCapabilityEntitlementHint,
  planCapabilityUpgradeRequest,
} from '@/features/billing/lib/plan-capability-release';
import { useSearchAllowance } from '@features/chat/hooks/use-search-allowance';
import {
  useChatStore,
  DEFAULT_COMPOSER_TOGGLES,
  PENDING_CONVERSATION_KEY,
  selectDraftContent,
  selectQueuedFollowUps,
  selectDeferredUnsentDraft,
  selectParkedSends,
  firstParkedSend,
  type ComposerImageSettings,
  type ComposerToggleState,
} from '@shared/stores/web-chat-store';
import { conversationContinues } from '@shared/stores/conversation-continuity';
import { useModelStore } from '@shared/stores/model-store';
import {
  getAllowedAutoModesForTier,
  getBestAutoModeForTier,
  getModelMetadata,
  getSelectableModels,
  isModelAllowedForTier,
  isAutoModeModelId,
} from '@shared/config/llm';
import { useThinkingStore } from '@shared/stores/thinking-store';
import {
  describePlanCountReset,
  interactionMode,
  resolveModelEffort,
  resolveThinkingSendPolicy,
  resolveRequestedThinking,
  type Effort,
} from '@agiworkforce/types';
import { useAccountResponseStyles } from '@features/chat/hooks/useAccountResponseStyles';
import { useStyleStore, getStyleInstruction } from '@features/chat/stores/style-store';
import { containsSecrets } from '@/lib/security/secrets-audit';
import {
  LOCAL_MODEL_PROJECT_REFUSAL,
  TEMPORARY_CHAT_END_CONFIRMATION,
  TEMPORARY_CHAT_PROJECT_NOTICE,
  resolveNewChatTemporary,
  temporaryChatAllowedIn,
} from '@/lib/temporary-chat-policy';
import { Spinner, useConfirmAction, useUiTranslation } from '@agiworkforce/ui';
import { CHAT_OUTPUT_FORMAT_LABEL, type ChatOutputFormat } from '@/lib/chat-output-format';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import {
  canUseBillingPlanCapability,
  connectorReleased,
  describeCapabilityDenial,
  getBillingPlanPricing,
  getModels,
  getPlanMaxAttachmentBytes,
  isExecutableVideoModel,
  isFreeBillingPlanTier,
  normalizeBillingPlanTier,
  AGI_WORK_MODE,
  CLOUD_WORK_MODE_AUTO,
  type CloudWorkModeRequest,
  type SendPreviewPresentation,
} from '@agiworkforce/types';
import { asksForWebSearch, hasExplicitWebFetchIntent } from '@agiworkforce/search';
import { isWebSearchAvailable } from '@/lib/web-search-support';
import { TranscriptNotice } from '../messages/TranscriptNotice';
import {
  isMemoryCapabilityEnabled,
  subscribeMemoryCapability,
} from '@/lib/runtime/memory-capability';
import {
  BUILT_IN_SLASH_COMMANDS,
  COMPOSER_FOLLOW_UP_INVERT_SHORTCUT,
  decideComposerPaste,
  findShortcut,
  largePasteToFile,
  matchMentionQuery,
  matchesShortcut,
  pastedCodeFence,
  resolveFollowUpState,
  useCapability,
  useCapabilityDecision,
  useOnlineStatus,
} from '@agiworkforce/unified-chat';
import { safePlatform } from '@shared/utils/browser-utils';
import { openModelPicker } from '@features/chat/lib/model-picker-trigger';
import {
  availableChatSlashCommands,
  CHAT_SLASH_DONE,
  type AvailableChatSlashCommand,
  type ChatSlashActions,
  type ChatStatusLine,
} from '@features/chat/lib/chat-slash-commands';
import { isImeComposingKey } from '@agiworkforce/unified-chat/composer-editor';
import type {
  ComposerAttachmentPasteDecision,
  ComposerCodePaste,
  ComposerEditorHandle,
  ComposerMentionCommit,
  ComposerMentionConfig,
} from '@agiworkforce/unified-chat/composer-editor';
import { parkUnsentDraft } from '@features/chat/lib/parked-draft';
import { keepWordsGoingBack, settleWordsGoingBack } from '@features/chat/lib/unsent-questions';
import {
  clearPendingDraftClear,
  markPendingDraftClear,
} from '@features/chat/lib/pending-draft-clear';
import {
  clearPersistedDraft,
  onKeptDraftsAdopted,
  readPersistedDraft,
  readPersistedDraftAttachments,
  readPersistedQueue,
  writePersistedDraft,
  writePersistedDraftAttachments,
  writePersistedQueue,
} from './composer-draft-storage';
import {
  restoreQueuedFollowUp,
  toStoredQueuedMessage,
  type QueuedFollowUp,
  type QueuedFollowUpArgs,
} from '@features/chat/lib/queued-follow-ups';
import { onPageWordsForgotten, pageAuthorId } from '@shared/stores/page-account';
import { composerTextWithIncoming } from '@agiworkforce/utils/composer-incoming';
import { useClipboardDraftLifetime } from './use-clipboard-draft-lifetime';
import type { DraftReplacement } from '@features/chat/hooks/use-conversation-draft-sync';
import { modelSupportsResearch } from '@features/chat/lib/research-capability-gate';
import { routeVisualRequest } from '@features/chat/components/artifacts/structuredVisualArtifact';
import { composerAttachmentLimits } from '@features/chat/lib/composer-attachment-limits';
import { useCoworkFolderStore, supportsDirectoryPicker } from '@shared/stores/cowork-folder-store';
import {
  MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH,
  MANAGED_MEDIA_MAX_IMAGE_REFERENCES,
  MANAGED_OFFICE_FILE_TOOL_NAME,
  chatAttachmentSizeLabel,
  cloudAgentRunSteerProgressId,
  isCloudAgentRunSteerProgressId,
  type LibraryItem,
} from '@agiworkforce/cloud-contracts';
import { buildAgiWorkGoalInput, type AgiWorkGoalInput } from '@/features/chat/utils/agiwork-plan';
import {
  getImageAspectOptionsForModel,
  IMAGE_MODEL_AUTOMATIC,
  IMAGE_MODEL_AUTOMATIC_LABEL,
  IMAGE_MODELS,
  IMAGE_STYLE_PRESETS,
  isImageAspectRatioSupported,
  downscaleReferenceImage,
  fitEditImages,
  selectEditCapableImageModel,
  type ImageAspectRatio,
  type ImageEditRequest,
} from '../../lib/imageGenerationOptions';
import {
  formatUsageResetIn,
  getVideoAspectOptionsForModel,
  getVideoDurationOptionsForModel,
  getVideoQualityOptionsForModel,
} from '@agiworkforce/types';
import {
  consumePendingMcpContextSelection,
  MCP_CONTEXT_SELECTED_EVENT,
  type McpContextSelection,
} from '@/features/connectors/lib/mcp-context-selection';
import { useConnectors } from '@/features/connectors/hooks/use-connectors';
import { CONNECTORS } from '@/features/connectors/data/connectors';
import { useSoftKeyboardInset } from './soft-keyboard-inset';
import {
  USAGE_RESET_REMINDER_COPY,
  type UsageResetReminderOutcome,
} from '@/features/chat/lib/usage-reset-reminder';

/**
 * The operations a composer offers for an attached image. `outpaint` is not
 * here: it needs a canvas larger than the source and a mask describing the new
 * area, which this composer has no way to author, and offering a control that
 * cannot produce a valid request is worse than not offering it.
 */
const IMAGE_EDIT_OPERATIONS = [
  { id: 'edit', label: 'Edit', hint: 'Change the attached image with your prompt' },
  { id: 'variation', label: 'Variation', hint: 'A new take on the attached image' },
  { id: 'inpaint', label: 'Mask edit', hint: 'Redraw only where the second image is masked' },
] as const;

type ImageEditOperation = (typeof IMAGE_EDIT_OPERATIONS)[number]['id'];

/**
 * The same ceiling the cloud message contract enforces
 * (`ManagedCloudCreateMessageRequestSchema`), not a second hand-picked number.
 */
const COMPOSER_MAX_CHARS = MANAGED_CLOUD_CHAT_MAX_MESSAGE_LENGTH;
/** Show the counter only once the message is long enough for it to matter. */
const COMPOSER_COUNTER_THRESHOLD = Math.floor(COMPOSER_MAX_CHARS * 0.75);

export interface ComposerStarterRequest {
  id: number;
  kind: 'image' | 'attach';
}

const NO_QUEUED_FOLLOW_UPS: readonly QueuedFollowUp[] = [];
const NO_COUNCILS: readonly string[] = [];

function queuedFollowUpPreview(queued: QueuedFollowUp): string {
  return queued.args[0].trim() || queued.lostFiles?.join(', ') || 'Attachment';
}

/**
 * While a response runs the field is for the next turn, not for a rule about
 * when it will be sent. The queueing behaviour is unchanged; the chip on the
 * send control is what says a message is waiting.
 */
const TURN_ACTIVE_PLACEHOLDER = 'Add a message. It waits until this is done.';
const TURN_STEERED_PLACEHOLDER = 'Add a message';

const NOTICE_ACTION_CLASSES =
  'flex min-h-6 shrink-0 items-center rounded-md px-2 py-1 font-medium text-foreground transition-colors hover:bg-muted pointer-coarse:min-h-11';
const QUICK_ASK_HIDDEN_DICTATION_NOTE =
  'Recording stopped and was discarded when this window closed. Try again.';
const LOCAL_FOLDER_ATTACH_UNAVAILABLE_NOTICE =
  'Files cannot be attached with the current mode or model.';

/**
 * The chip on the send control already says a message is waiting, so this row
 * only has to name which message and keep its Edit and Cancel reachable.
 */
const QUEUED_ROW_LEAD = 'Queued';
const STEERED_ROW_LEAD = 'Sent to the running reply';
const QUEUED_ROW_BUTTON_CLASS =
  'shrink-0 rounded-compact px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11 pointer-coarse:min-w-11';

type SkillToolToggle = 'officeCreationEnabled' | 'codeExecutionEnabled';
const SKILL_TOOL_TOGGLES: Readonly<Record<string, SkillToolToggle>> = {
  [MANAGED_OFFICE_FILE_TOOL_NAME]: 'officeCreationEnabled',
};

const WORK_BAR_LABELS = {
  project: 'Project',
  files: 'Files',
  plugins: 'Connectors',
} as const;

const CONNECTOR_MARK_FALLBACK_BG = 'from-muted to-muted';
const WORK_BAR_ITEM_CLASS =
  'flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium sm:h-8 sm:px-2 sm:text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50';
const WORK_BAR_ITEM_ACTIVE_CLASS = 'text-foreground';
const WORK_BAR_GLYPH_CLASS = 'h-4 w-4 shrink-0';
const MISTAKES_REMINDER = 'AGI can make mistakes';
const MEDIA_MODEL_MENU_CLASS = `${MODEL_MENU_WIDTH_CLASS} p-1`;
const DEFAULT_IMAGE_COMPOSER_SETTINGS: ComposerImageSettings = Object.freeze({
  modelId: IMAGE_MODEL_AUTOMATIC,
  explicitModelId: IMAGE_MODEL_AUTOMATIC,
  aspectRatio: 'auto',
  transparent: false,
});
const MEDIA_MODEL_NAME_CLASS = 'block break-words';

// One shared empty array for "this conversation has no disabled connectors",
// so the store selector returns a stable reference and cannot loop under
// useSyncExternalStore (mirrors EMPTY_MESSAGES in the chat store).
const EMPTY_DISABLED_CONNECTOR_IDS: string[] = [];

export interface ComposerCouncil {
  /** Null for the Default Council. */
  config: CouncilConfig | null;
  /** Where the figures the person was shown say it stops. Absent when none were shown. */
  limit?: CouncilSpendLimit;
}

export interface ComposerSendMeta {
  /** 'auto' lets the server decide; 'agiwork' only when the draft runs a past task again. */
  workMode: CloudWorkModeRequest;
  /** Project scoping the send (threads into conversation creation). */
  projectId: string | null;
  webSearchEnabled?: boolean;
  /** Asked for a search, not merely allowed one. `webSearchEnabled` is ambient:
   * it tracks model capability, so it cannot express intent. */
  searchRequested?: boolean;
  thinkingEnabled?: boolean;
  thinkingEffort?: Effort;
  codeExecutionEnabled?: boolean;
  officeCreationEnabled?: boolean;
  officeOutputFormat?: ChatOutputFormat;
  /** Deep Research mode: server injects research system prompt and forces web search. */
  researchEnabled?: boolean;
  /** Set when a council answers this message. */
  council?: ComposerCouncil;
  /** Resolved Response-Style instruction (preset or custom) from StyleMenu. */
  styleInstruction?: string;
  /** Hidden output contract for an explicitly requested structured artifact. */
  artifactInstruction?: string;
  /** Model-only note naming files this draft refused; never part of the person's message. */
  attachmentRefusalNote?: string;
  /** Exact server-catalog skill name; the server resolves and loads its body. */
  skillName?: string;
  /** Explicit user-selected MCP Prompt/Resources for this one turn. */
  mcpContext?: McpContextSelection;
  /** The goal and limits of a past task this draft runs again. */
  agiWorkGoal?: AgiWorkGoalInput;
  /** Connector ids switched off for this conversation; their tools are not offered to the model. */
  disabledConnectorIds?: string[];
  /** Whether at least one account connector remains enabled after the connector list has loaded. */
  connectorToolsEnabled?: boolean;
  /** Per-chat Memory override. False skips injecting and writing account memories for this turn. */
  memoryEnabled?: boolean;
  /** Exact promotional media offering for this turn; never applied to text chat by default. */
  modelOverrideId?: string;
  /** Delivered from the follow-up queue: the composer no longer holds this text, so a host that
   * holds the send back owes it to the reader. */
  queuedFollowUp?: boolean;
}

export interface ComposerAttachmentUploadAttempt {
  id: string;
  content: string;
  files: File[];
  statuses: AttachmentUploadVisualStatus[];
}

interface ChatComposerProps {
  onSend: (
    content: string,
    attachments?: File[],
    skillId?: string,
    meta?: ComposerSendMeta,
    isCurrent?: () => boolean,
  ) => ComposerSendResult | Promise<ComposerSendResult>;
  /**
   * Conversation this composer is currently editing for (`null` on the
   * new-chat surface).
   *
   * The follow-up queue captures this at queue time, so a message composed for
   * chat A can never be flushed into chat B by the `isTurnActive` true->false
   * edge that navigating away produces. The half-typed input is parked under
   * this id and restored per conversation.
   */
  conversationId?: string | null;
  /**
   * Where a new-chat composer keeps its mode and tool choices when it is not
   * the home composer (a project page's, for one). Without it every new-chat
   * composer shares the home composer's choices.
   */
  toggleScope?: string;
  /**
   * Null where this chat may ask a council, a reason where it may not. Absent
   * on a host that cannot start one, which then shows no Council at all.
   */
  councilBlockedReason?: string | null;
  projectId?: string | null;
  isLoading?: boolean;
  /** AGI stopped to ask and can still be answered; set without a question once it is set aside. */
  awaitingApproval?: boolean;
  /** What AGI waits on. It takes the place of the message box, which keeps its draft. */
  question?: React.ReactNode;
  /**
   * True while an SSE stream is actively generating output.
   * Combined with isLoading so Stop remains available for the entire turn and
   * typed follow-ups queue until the stream finishes.
   */
  isGenerating?: boolean;
  /** The message of the council that starts or works now: what is queued meanwhile waits for it. */
  councilAtWork?: string | null;
  /** The messages whose council still has to answer. One that is held leaves the composer free. */
  unsettledCouncils?: readonly string[];
  placeholder?: string;
  disabled?: boolean;
  /** Pre-fill the textarea with this text (e.g. from empty-state pills). */
  prefillText?: string;
  /** Callback fired after prefillText has been consumed and applied. */
  onPrefillConsumed?: () => void;
  /** A one-shot request from the empty home's starters; each new `id` is handled once. */
  starterRequest?: ComposerStarterRequest;
  draftReplacement?: DraftReplacement | null;
  onDraftReplacementApplied?: (nonce: number) => void;
  /** Files dropped onto the message area that should be added as attachments. */
  droppedFiles?: File[] | null;
  /** Callback fired after droppedFiles have been consumed and added to attachments. */
  onDroppedFilesConsumed?: () => void;
  attachmentUploadAttempt?: ComposerAttachmentUploadAttempt | null;
  onRetryAttachmentUpload?: (index: number) => void;
  onRemoveAttachmentUpload?: (index: number) => void;
  /** Where a file starts uploading the moment it is attached; absent, files upload on Send. */
  resolveAttachmentStaging?: ResolveChatAttachmentStaging;
  /** Fires when the input transitions between empty and non-empty (debounced 500ms on clear). */
  onTypingChange?: (isTyping: boolean) => void;
  /** Called when the user clicks the stop button. */
  onStop?: () => void;
  onSteerQueuedMessage?: (message: string) => Promise<string | null>;
  /**
   * Set in an agent's thread: a message sent while the agent works steers that
   * run whatever the person's follow-up setting, and the field says so.
   */
  agentRedirect?: { agentName: string };
  /** ArrowUp on an empty composer opens the last user message for editing, as both leaders do. */
  onEditLastMessage?: () => void;
  /**
   * Enters conversational voice mode. When supplied, the trailing round button
   * carries voice entry while the field is empty and hands the slot back to
   * Send the moment it has text.
   */
  onEnterVoiceMode?: () => void;
  /** Increment to clear composer state after a parent-owned deferred send. */
  clearSignal?: number;
  /** Larger, centered composer presentation used on the empty new-chat state. */
  emptyState?: boolean;
  /** Shows "AGI can make mistakes" once the conversation has a sent message. */
  showMistakesReminder?: boolean;
  /**
   * Per-file privacy label rendered as a chip on each attachment thumbnail
   * (e.g. "Local", "BYOK", "Managed"). Sourced from the host's SendPreview
   * presentation.
   */
  /**
   * Compact, on-demand outbound-route disclosure shown below the input. This
   * preserves the Local/BYOK/Managed trust boundary without a persistent banner
   * above the textarea.
   */
  sendPreviewPresentation?: SendPreviewPresentation;
  /** Opens the upgrade plan dialog from locked model/usage upgrade affordances. */
  onUpgradeRequest?: (targetTier?: UpgradeTarget | null, context?: UpgradeContext) => void;
  /**
   * Conversation actions the slash menu may run. A command is listed only when
   * its action is supplied here; `/model` is added by the composer itself while
   * its model picker is on screen.
   */
  chatSlashActions?: ChatSlashActions;
  /** The workspace has not turned fast mode on for this account. */
  fastModeDisabledByWorkspace?: boolean;
  /** Persists a model switch for the active conversation before it becomes current. */
  onModelChange?: (modelId: string) => Promise<boolean>;
  /**
   * Called when the user submits in image-generation mode. The parent owns the
   * async flow and message injection. `false` means it took nothing, and the
   * draft stays; `files` are what the draft held, for a parent that has to give
   * the request back later.
   */
  onGenerateImage?: (
    prompt: string,
    options: {
      aspectRatio: ImageAspectRatio;
      modelId: string;
      edit?: ImageEditRequest;
      transparentBackground?: boolean;
      files?: File[];
    },
  ) => false | void;
  /**
   * Called when the user submits in video-generation mode. Same contract as
   * `onGenerateImage`; the parent owns the async task (POST + status polling)
   * and the message injection.
   */
  onGenerateVideo?: (
    prompt: string,
    options?: {
      modelId?: string;
      aspectRatio?: string;
      resolution?: string;
      durationSecs?: number;
      inputImages?: VideoInputImages;
      files?: File[];
    },
  ) => false | void;
  /** Website free-plan state. The server owns the unpublished usage ceiling. */
  freeTrial?: {
    enabled: boolean;
    limitReached: boolean;
  };
  /** Rendered as the top section of the composer card, so it shares its border and radius. */
  notice?: React.ReactNode;
  /**
   * Account-wide capacity the plan has spent. Unlike a refusal about one
   * request, it applies to every next send, so it is stated here and the
   * composer stays blocked until the account state changes. `onRecover` runs
   * the same recovery the inline card's CTA runs.
   */
  usageBlock?: {
    reason: string;
    /** ISO instant the capacity returns, when the refusal carried one. */
    resetAt?: string;
    actionLabel?: string;
    onRecover?: () => void;
    /** The block clears outside the chat, so sending stays possible and is how it clears. */
    allowsRetry?: boolean;
    onRemindAtReset?: () => Promise<UsageResetReminderOutcome>;
    creditTopUpTier?: string;
  };
  onSetTemporaryChat?: (isTemporary: boolean) => Promise<boolean>;
  /** Deletes the open temporary chat on the server; false when it could not. */
  onEndTemporaryChat?: (conversationId: string) => Promise<boolean>;
  /**
   * "Project or folder" picker (Claude-composer parity). Provided only by hosts
   * with real project data for a NEW chat (web /chat empty state). Selecting a
   * project scopes the next created conversation (the host threads it into
   * createConversation → POST projectId). On working-directory-capable surfaces
   * (desktop) the same picker also offers a local folder; a chat is scoped to a
   * project OR a folder, never both. Absent prop = no picker rendered.
   */
  projectPicker?: ComposerProjectPicker;
  suppressAutoFocus?: boolean;
}

export interface ComposerProjectPicker {
  /** Real projects from the host's project store (id + display name). */
  projects: Array<{ id: string; name: string }>;
  activeProjectId: string | null;
  onSelectProject: (projectId: string | null) => void;
  onCreateProject: () => void;
}

export interface VideoModelOption {
  id: string;
  label: string;
  provider: string;
}

// Video-generation models for the in-composer picker, derived entirely from the
// canonical executable-video contract. Deployment-specific provider keys,
// release policy, durable storage, and schema readiness are applied by the
// authenticated availability handshake below. Adding a provider or model must
// remain a catalog/adapter change, never another composer allowlist edit.
export const VIDEO_MODELS: VideoModelOption[] = getModels({ modelTypes: ['video'] })
  .filter(isExecutableVideoModel)
  .map((model) => ({ id: model.id, label: model.name, provider: model.provider }));

// Default = first video model in catalog order, same contract as images.
const VIDEO_MODEL_DEFAULT = VIDEO_MODELS[0]?.id ?? '';

const VIDEO_INPUT_OPTIONS: ReadonlyArray<{ id: VideoInputKind; label: string; hint: string }> = [
  { id: 'first_frame', label: 'First frame', hint: 'The video opens on this image' },
  { id: 'reference', label: 'Reference image', hint: 'The image guides how the video looks' },
];

function splitSlashCommand(value: string): { token: string; argument: string } | null {
  const match = /^\/([A-Za-z0-9][A-Za-z0-9_-]*)(?:[ \t]+([\s\S]*))?$/.exec(value);
  if (!match) return null;
  return { token: match[1] ?? '', argument: (match[2] ?? '').trim() };
}

/** The text a command should leave behind once its token is consumed. */
function stripSlashCommandToken(value: string): string {
  const parsed = splitSlashCommand(value);
  if (parsed) return parsed.argument;
  // The menu opens on anything the draft predicate accepts, which includes a
  // lone `/` that `splitSlashCommand` cannot parse, since it wants a token.
  // Returning the whole value for those wrote the slash straight back on
  // commit, so the menu closed and the token stayed in the message. A draft
  // with no parseable token has no argument to keep either.
  return isSlashCommandDraft(value) ? '' : value;
}

const SLASH_COMMAND_PREFIX = '/';
const SLASH_COMMAND_ARGUMENT_SEPARATOR = ' ';

/**
 * The command menu opens for a bare, unspaced `/token` measured against the
 * WHOLE message, so deleting back into shape reopens it. Both input arms read
 * this one predicate, since a second copy is how the two would drift.
 */
function isSlashCommandDraft(value: string): boolean {
  return (
    value.startsWith(SLASH_COMMAND_PREFIX) && !value.includes(SLASH_COMMAND_ARGUMENT_SEPARATOR)
  );
}

function slashCommandQuery(value: string): string {
  return value.slice(SLASH_COMMAND_PREFIX.length);
}

const VOICE_TRANSCRIPT_SEPARATOR = ' ';
const COMPOSER_CARET_END = 'end';
const MENTION_INDEX_FIRST = 0;
const NO_MENTION_FILES: readonly LibraryItem[] = [];
const MENTION_CONNECTOR_LIMIT = 6;
const KEY_ARROW_DOWN = 'ArrowDown';
const KEY_ARROW_UP = 'ArrowUp';
const KEY_ENTER = 'Enter';
const KEY_TAB = 'Tab';
/** Focus after the commit that caused it has been painted, not during it. */
const FOCUS_AFTER_COMMIT_MS = 0;
const PRESS_BURST_MS = 500;

const PLAN_CHECKING_NOTICE = 'Checking your plan…';
const PLAN_RETRYING_NOTICE = "Couldn't verify your plan. Retrying…";
const PLAN_UNVERIFIED_NOTICE = "Couldn't verify your plan.";
const IMAGE_CHECKING_NOTICE = 'Checking image model availability…';
const VIDEO_CHECKING_NOTICE = 'Checking video model availability…';
const CHECK_NOTICES: ReadonlySet<string | null> = new Set([
  PLAN_CHECKING_NOTICE,
  PLAN_RETRYING_NOTICE,
  PLAN_UNVERIFIED_NOTICE,
  IMAGE_CHECKING_NOTICE,
  VIDEO_CHECKING_NOTICE,
]);
const withoutCheckNotice = (notice: string | null) => (CHECK_NOTICES.has(notice) ? null : notice);

type ComposerPress = 'send' | 'queue' | 'stop' | 'voice' | 'dictate';

/**
 * Send, Send update, Stop, voice and the microphone take each other's place under the pointer, so
 * quick presses that began on one of the first three must not reach the control that moved in.
 * Held by the document: the first send of a new chat puts another composer on screen.
 */
let pressBurst: { press: ComposerPress; at: number } | null = null;

/**
 * The chat whose queue the last composer of this document showed. Going from one saved chat to
 * another builds a new composer, which has to know what was left behind.
 */
let queueOwnerShown: string | null | undefined;
function matchesComposerShortcut(event: React.KeyboardEvent, id: string): boolean {
  const shortcut = findShortcut(id);
  return shortcut !== undefined && matchesShortcut(event, shortcut, safePlatform.isMac());
}

/** Dictation settles its own transcript before the caret is moved. */
const FOCUS_AFTER_TRANSCRIPT_MS = 50;

const COMPOSER_AUTO_HEIGHT = 'auto';
const COMPOSER_MAX_HEIGHT_PX = 240;
const COMPOSER_EXPANDABLE_HEIGHT_PX = 120;
const COMPOSER_STACKED_LINE_RATIO = 1.5;
const COMPOSER_EDITOR_CONTENT_SELECTOR = '.ProseMirror';
const KEY_ESCAPE = 'Escape';
/**
 * An existing chat's one-row rest state: 36px content row + the card's 12px
 * top/bottom padding and border lands inside the 48-52px parity range.
 */
const COMPOSER_RESTING_HEIGHT_PX = 36;
/** The home composer's own row, its second row (mode toggle) sits below it. */
const COMPOSER_RESTING_HEIGHT_EMPTY_PX = 40;
/** M11: the mobile step of the same box the `sm:` utilities carry. */
const COMPOSER_RESTING_HEIGHT_COMPACT_PX = 36;
const COMPOSER_COMPACT_MEDIA_QUERY = '(max-width: 639px)';
/**
 * Narrower than this, the chips beside the textbox leave it a few characters
 * ("Messa" in a 480 px Quick Ask window, "Message A" beside a long model name),
 * so the field takes its own row above the controls until the card grows past
 * the width it stacked at.
 */
const COMPOSER_MIN_INLINE_FIELD_PX = 240;
const COMPOSER_AUTOFOCUS_MEDIA_QUERY = '(min-width: 768px) and (pointer: fine)';
const USAGE_RESET_TICK_MS = 60_000;
const MAX_TIMER_DELAY_MS = 2 ** 31 - 1;
/** Reset times this page saw while they were still ahead, until they lift. */
const resetsSeenAhead = new Set<string>();
const FREE_LIMIT_NOTICE = 'Free limit reached.';
const FREE_LIMIT_LEAD = 'Limit reached. ';

/**
 * When the Free limit lifts, on the reader's own clock, from the reset time the
 * refusal carried (Settings > Usage writes the same moment the same way, in
 * full). One line has to hold it beside Upgrade at 320 px, so a reset beyond
 * the coming week is the day alone, and non-breaking spaces keep the moment
 * from splitting. Null when the refusal named no usable time.
 */
function freeLimitResetMoment(resetAt: string, nowMs: number): string | null {
  const moment = formatUsageResetMoment(resetAt, nowMs, { brief: true });
  return moment ? moment.replace(/\s/g, '\u00a0') : null;
}

const RESTORED_DRAFT_NOTICE = "Couldn't send. Restored here so you can try again.";
/**
 * A draft's files stay with the page that attached them, so they can only be
 * missing on the first arrival at a draft in a document: after a reload, a
 * reopened tab or a duplicated one.
 */
const draftAttachmentOwnersRead = new Set<string | null>();

function lostAttachmentsNotice(names: readonly string[]): string {
  const list = new Intl.ListFormat('en', { type: 'conjunction' }).format(names);
  return names.length === 1
    ? `${list} is no longer attached to this draft. Attach it again to send it.`
    : `${list} are no longer attached to this draft. Attach them again to send them.`;
}

const UPLOAD_CANCELED_NOTICE = 'Upload canceled. Your message is back here to edit or send again.';
const RESTORED_BLOCKED_SEND_NOTICE =
  'Your previous message was still starting, so this one is back here. Send it again.';
const DRAFT_NOT_SAVED_NOTICE =
  "This browser's storage is full, so this draft will not come back if you reload. Copy it somewhere safe.";

/**
 * Distinct from a plain `false`: an earlier send (not this composer's own)
 * still owns the module-scope send-pending flag, so `handleSubmit` must skip
 * `setSendPendingFlag(false)` along with the clear -- flipping it here would
 * hide the "Sending..." state of the send that is still actually in flight.
 * A ceremony intercept still returns plain `false`, since nothing else in
 * that case holds the flag.
 */
export const SEND_GUARD_BLOCKED = 'guard-blocked' as const;
const DEEP_RESEARCH_PILL_LABEL = interactionMode('research').label;
const DEEP_RESEARCH_PILL_REMOVE_LABEL = `Turn off ${DEEP_RESEARCH_PILL_LABEL}`;
const COUNCIL_LABEL = interactionMode('council').label;
const CouncilComposerCost = onDemand(() =>
  import('@/features/council/components/CouncilComposerCost').then(
    (module) => module.CouncilComposerCost,
  ),
);
const CouncilSetup = onDemand(() =>
  import('@/features/council/components/CouncilSetup').then((module) => module.CouncilSetup),
);
export type ComposerSendResult = void | false | typeof SEND_GUARD_BLOCKED;

// The send control looks the same while shut, so the reason goes to assistive technology.
const SEND_REASON = {
  usageBlocked: 'You have reached your usage limit, so this message cannot be sent.',
  trialExhausted: 'Your trial has run out, so this message cannot be sent.',
  unavailable: 'Sending is unavailable right now.',
  modelUnavailable: 'The selected model is unavailable, so this message cannot be sent.',
  attachmentConflict: 'This attachment cannot be sent with the mode that is on.',
  searchAllowanceExhausted: 'This Free account has reached its web-search allowance.',
  attachmentUploading: 'Your files are still uploading. Send once they finish.',
  attachmentFailed: 'A file did not upload. Retry it or remove it, then send.',
  offline: 'You are offline. Your draft is saved here and can be sent after you reconnect.',
} as const;

const RETRY_DRAFT_CHANGED_NOTICE =
  'This draft changed. Remove the file that did not upload to send the new text and files.';

/** A notice about the attached files describes their state when shown, so it follows that state. */
function followAttachmentState(
  notice: string | null,
  attachmentSendBlock: string | null,
): string | null {
  if (notice === SEND_REASON.attachmentFailed || notice === SEND_REASON.attachmentUploading) {
    return attachmentSendBlock;
  }
  if (
    notice === RETRY_DRAFT_CHANGED_NOTICE &&
    attachmentSendBlock !== SEND_REASON.attachmentFailed
  ) {
    return null;
  }
  return notice;
}

/**
 * The legacy textarea's resting height is pinned in JS, so the `sm:` step its
 * classes carry can never reach it; this is the one density value that cannot
 * be a responsive class. jsdom has no `matchMedia`, which resolves to the
 * desktop non-empty number the existing first-paint test measures.
 */
function composerRestingHeightPx(emptyState: boolean): number {
  const compact = window.matchMedia?.(COMPOSER_COMPACT_MEDIA_QUERY).matches === true;
  if (compact) return COMPOSER_RESTING_HEIGHT_COMPACT_PX;
  return emptyState ? COMPOSER_RESTING_HEIGHT_EMPTY_PX : COMPOSER_RESTING_HEIGHT_PX;
}

/**
 * `Blob.text()` is not universally present; jsdom is the case that matters
 * here; and the undo copy is only worth what the read returns, so a failed
 * read degrades to an empty banner rather than throwing inside a paste.
 */
/** Where in the message a paste landed, as character offsets. */
interface PasteSelection {
  start: number;
  end: number;
}

function readPastedText(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsText(file);
  });
}

/** Outcome of resolving a slash command against the current capability set. */
type SlashCommandOutcome =
  | { status: 'unavailable'; notice: string }
  | {
      status: 'applied';
      /** Message body once the command token is consumed. */
      content: string;
      /** Per-conversation toggles the command turns on. */
      toggles: Partial<ComposerToggleState>;
      /** Extended thinking lives in its own store, so it is reported separately. */
      enableThinking?: boolean;
      /** The command asked for a search outright, not merely for the tool to be offered. */
      searchRequested?: boolean;
      codeExecutionRequested?: boolean;
    };

/**
 * Sending the first message of a brand-new chat flips `isEmptyChat` in
 * WebChatPage the instant a client-only conversation id is claimed --
 * synchronously, before the attachment upload that triggered the send even
 * starts -- which unmounts this composer and mounts a second instance in the
 * other branch of that page's ternary. A component-local `useState` for "is a
 * send in flight" is wiped out by that remount before it ever paints,
 * reopening the exact gap it exists to close. Module scope survives the
 * remount; `sendPendingListeners` exists so the mounted instance re-renders
 * when an earlier, already-unmounted instance changed the flag.
 */
let sendPendingFlag = false;
let sendPendingRevision = 0;
const sendPendingListeners = new Set<() => void>();
function setSendPendingFlag(next: boolean): void {
  sendPendingRevision += 1;
  if (sendPendingFlag === next) return;
  sendPendingFlag = next;
  for (const listener of sendPendingListeners) listener();
}
function subscribeSendPendingFlag(listener: () => void): () => void {
  sendPendingListeners.add(listener);
  return () => sendPendingListeners.delete(listener);
}
function getSendPendingFlag(): boolean {
  return sendPendingFlag;
}
/** Test-only: the flag and the press burst are module scope by design (see above), so a
 *  suite that renders more than one send must reset them between cases itself. */
export function resetSendPendingFlagForTests(): void {
  pressBurst = null;
  setSendPendingFlag(false);
}

let uploadCancelNoticePending = false;
function holdUploadCancelNotice(pending: boolean): void {
  uploadCancelNoticePending = pending;
}
function restoredDraftNotice(): string {
  if (!uploadCancelNoticePending) return RESTORED_DRAFT_NOTICE;
  uploadCancelNoticePending = false;
  return UPLOAD_CANCELED_NOTICE;
}

const ChatComposerNewComponent = ({
  onSend,
  conversationId = null,
  toggleScope,
  question,
  awaitingApproval = false,
  isLoading = false,
  isGenerating = false,
  councilAtWork = null,
  unsettledCouncils = NO_COUNCILS,
  placeholder = 'Ask anything. Type / for commands',
  disabled = false,
  prefillText,
  onPrefillConsumed,
  starterRequest,
  draftReplacement = null,
  onDraftReplacementApplied,
  droppedFiles,
  onDroppedFilesConsumed,
  attachmentUploadAttempt,
  onRetryAttachmentUpload,
  onRemoveAttachmentUpload,
  resolveAttachmentStaging,
  onTypingChange,
  onStop,
  onSteerQueuedMessage,
  agentRedirect,
  onEditLastMessage,
  onEnterVoiceMode,
  clearSignal,
  emptyState = false,
  showMistakesReminder = false,
  onUpgradeRequest,
  fastModeDisabledByWorkspace = false,
  onModelChange,
  freeTrial,
  usageBlock: usageBlockProp,
  notice,
  onGenerateImage,
  onGenerateVideo,
  projectPicker,
  projectId = null,
  councilBlockedReason,
  onSetTemporaryChat,
  onEndTemporaryChat,
  suppressAutoFocus = false,
  chatSlashActions,
}: ChatComposerProps) => {
  const online = useOnlineStatus();
  const isTurnActive = isLoading || isGenerating;
  const [message, setMessage] = useState('');
  /**
   * True from the moment `handleSubmit` hands a real chat send to `onSend`
   * until the parent-visible turn actually starts (`isTurnActive`) or the
   * send is handed back through one of the composer's existing restoration
   * channels (prefillText, droppedFiles, the parked-draft store slot). Covers
   * the gap between pressing Send and the turn appearing -- attachment
   * upload plus conversation creation happen in that gap with no other
   * visible signal, so the composer otherwise looks identical to its idle
   * state for the whole window.
   */
  const isSendPending = useSyncExternalStore(
    subscribeSendPendingFlag,
    getSendPendingFlag,
    getSendPendingFlag,
  );
  useEffect(() => {
    if (isTurnActive) setSendPendingFlag(false);
  }, [isTurnActive]);
  // A composer that mounts on the bare landing surface (no conversation
  // claimed yet) never carries a real in-flight send of its own -- the
  // remount that DOES carry one forward (see the module comment above) always
  // arrives with the client-only conversation id already attached. Without
  // this, a send that fails before its content is ever handed back through
  // prefillText/droppedFiles (a message that already reached the transcript
  // needs no hand-back -- see `abandonSend`'s `survived` check) leaves the
  // flag set with nothing left to clear it, permanently disabling Send.
  useEffect(() => {
    if (emptyState && conversationId === null) setSendPendingFlag(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  useEffect(() => {
    if (online === false) return;
    setLocalNotice((notice) => (notice === SEND_REASON.offline ? null : notice));
  }, [online]);
  const [statusLines, setStatusLines] = useState<readonly ChatStatusLine[] | null>(null);
  const [pastedTextUndo, setPastedTextUndo] = useState<{ file: File; text: string } | null>(null);
  /**
   * A paste that would take the message past its limit, kept whole instead of
   * truncated or dropped, for the conversation it was pasted into.
   */
  const [heldPaste, setHeldPaste] = useState<{ text: string; owner: string | null } | null>(null);
  const [pastedCodeUndo, setPastedCodeUndo] = useState<{ fenced: string; raw: string } | null>(
    null,
  );
  // Reset per message so each new draft gets its own warning.
  const secretWarningAcknowledgedRef = useRef(false);
  const { t: tChat } = useTranslation('chat');
  const activeStyleName = useActiveStyleName();
  /**
   * Mirror of `message` readable from effects without adding
   * it to their dependency arrays -- used to park the outgoing conversation's
   * half-typed text on a conversation switch.
   */
  const messageRef = useRef(message);
  messageRef.current = message;
  const setDraftContent = useChatStore((state) => state.setDraftContent);
  const clearDraftContent = useChatStore((state) => state.clearDraftContent);
  const captureDraftIdentity = useReadonlyIdentityLifetime();
  const parkedDraft = useChatStore(selectDraftContent(conversationId));
  const deferredUnsentDraft = useChatStore(selectDeferredUnsentDraft(conversationId));
  const deferUnsentDraft = useChatStore((state) => state.deferUnsentDraft);
  const clearDeferredUnsentDraft = useChatStore((state) => state.clearDeferredUnsentDraft);
  const seenParkedDraftRef = useRef(parkedDraft);
  const parkedSends = useChatStore(selectParkedSends);
  const clearParkedSend = useChatStore((state) => state.clearParkedSend);
  const parkedSend = useMemo(() => firstParkedSend(parkedSends), [parkedSends]);
  /** Fingerprint of the parked send this composer is currently holding. */
  const restoredParkedSendRef = useRef<string | null>(null);
  const queueOwner = conversationId ?? null;
  const knownQueue = useChatStore(selectQueuedFollowUps(queueOwner));
  const queuedFollowUps = knownQueue ?? NO_QUEUED_FOLLOW_UPS;
  const queuedFollowUpsRef = useRef<readonly QueuedFollowUp[]>(queuedFollowUps);
  queuedFollowUpsRef.current = queuedFollowUps;
  const changeQueue = useCallback(
    (update: (current: readonly QueuedFollowUp[]) => readonly QueuedFollowUp[]) => {
      useChatStore.getState().setQueuedFollowUps(queueOwner, update);
      queuedFollowUpsRef.current =
        selectQueuedFollowUps(queueOwner)(useChatStore.getState()) ?? NO_QUEUED_FOLLOW_UPS;
    },
    [queueOwner],
  );
  /** Set while a queued message is being edited, so re-sending replaces its slot. */
  const editingQueuedIdRef = useRef<string | null>(null);
  const [editingQueuedId, setEditingQueuedIdState] = useState<string | null>(null);
  const setEditingQueuedId = useCallback((id: string | null) => {
    editingQueuedIdRef.current = id;
    setEditingQueuedIdState(id);
  }, []);
  const turnSeenRef = useRef<{ owner: string | null; active: boolean }>({
    owner: queueOwner,
    active: false,
  });
  const attachmentPlanTier = useBillingStore((s) => normalizeBillingPlanTier(s.subscription?.tier));
  const publishedAttachmentLimits = useBillingStore((s) => s.attachmentLimits);
  const attachmentLimits = composerAttachmentLimits(publishedAttachmentLimits, attachmentPlanTier);
  const attachmentsPerMessage = attachmentLimits.maxFilesPerMessage;
  const attachLimitNote = `Up to ${attachmentsPerMessage} files, ${chatAttachmentSizeLabel(
    attachmentLimits.maxFileBytes,
  )} each`;
  const awaitedMediaModeRef = useRef<'image' | 'video' | null>(null);
  const deferredSendRef = useRef<{ invertFollowUp: boolean } | null>(null);
  const searchDeferredSendRef = useRef<{
    text: string;
    attachments: File[];
    invertFollowUp: boolean;
  } | null>(null);
  const {
    readingClipboard,
    retire: retireClipboardDraft,
    begin: beginClipboardRead,
  } = useClipboardDraftLifetime({
    conversationId,
    projectId,
    pickerProjectId: projectPicker?.activeProjectId ?? null,
    pickerOwned: projectPicker !== undefined,
    onRetire: () => {
      deferredSendRef.current = null;
      searchDeferredSendRef.current = null;
    },
  });
  const {
    attachments,
    previews,
    refused: refusedAttachments,
    preparing: preparingAttachments,
    addFiles,
    admitFiles,
    admitRecoverableFile,
    removeFile,
    clearAll: clearAttachmentDraft,
  } = useAttachments({
    maxFiles: attachmentsPerMessage,
    maxFileSize: attachmentLimits.maxFileBytes,
    maxImageSize: attachmentLimits.maxImageBytes,
    maxTotalBytes: attachmentLimits.maxMessageBytes,
    planFileLimitBytes: getPlanMaxAttachmentBytes(attachmentPlanTier),
    planLabel: getBillingPlanPricing(attachmentPlanTier).label,
    onError: (message) => setLocalNotice(message),
  });
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  const clearAttachments = useCallback(() => {
    // A sent file was already taken by its send, so this deletes only what a
    // dropped draft stored on attach.
    for (const file of attachmentsRef.current) {
      void releaseStagedChatAttachment(file).catch(() => undefined);
    }
    retireClipboardDraft();
    deferredSendRef.current = null;
    searchDeferredSendRef.current = null;
    clearAttachmentDraft();
  }, [clearAttachmentDraft, retireClipboardDraft]);
  const uploadAttemptId = attachmentUploadAttempt?.id;
  const uploadAttemptFiles = attachmentUploadAttempt?.files;
  const [uploadAttemptPreviews, setUploadAttemptPreviews] = useState<
    import('@features/chat/hooks/use-attachments').AttachmentPreview[]
  >([]);
  useEffect(() => {
    if (!uploadAttemptId || !uploadAttemptFiles?.length) {
      setUploadAttemptPreviews([]);
      return;
    }
    const next = uploadAttemptFiles.map((file) => ({
      file,
      url: URL.createObjectURL(file),
      type: file.type.startsWith('image/') ? ('image' as const) : ('document' as const),
    }));
    setUploadAttemptPreviews(next);
    return () => {
      for (const preview of next) URL.revokeObjectURL(preview.url);
    };
  }, [uploadAttemptFiles, uploadAttemptId]);
  const softKeyboardInset = useSoftKeyboardInset();
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
  // The Connectors row's own submenu (list of connected connectors, each with
  // an enable/disable checkbox). Collapsed whenever the plus-menu closes, so
  // it never reopens already expanded.
  const [connectorsSubmenuOpen, setConnectorsSubmenuOpen] = useState(false);
  useEffect(() => {
    if (!showOverflowMenu) setConnectorsSubmenuOpen(false);
  }, [showOverflowMenu]);
  // Settings-modal opener for the plus-menu Skills/Connectors/Plugins entries
  // (founder directive 2026-07-10: entries open the modal pane, no inline lists).
  const { openSettings } = useSettingsModal();
  const {
    connectedIds: connectedConnectorIds,
    sources: connectorSources,
    customNames: connectorCustomNames,
    toolConnectorIds,
    loading: connectorsLoading,
    error: connectorsError,
  } = useConnectors();
  const customCommands = useSettingsStore((s) => s.customCommands);
  const { plural } = useUiTranslation('chat');
  const [showMentions, setShowMentions] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionStartIndex, setMentionStartIndex] = useState(-1);
  const [mentionIndex, setMentionIndex] = useState(0);
  const { skills: availableSkills, loading: skillsLoading, error: skillsError } = useSkillsList();
  const [selectedMcpContext, setSelectedMcpContext] = useState<McpContextSelection | null>(null);
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [slashQuery, setSlashQuery] = useState('');
  const folderName = useCoworkFolderStore((s) => s.folderName);
  const pickFolder = useCoworkFolderStore((s) => s.pickFolder);
  const clearFolder = useCoworkFolderStore((s) => s.clearFolder);
  const canPickFolder = supportsDirectoryPicker();
  const router = useRouter();
  const isFreeTrial = freeTrial?.enabled ?? false;

  useEffect(() => {
    const apply = (selection: McpContextSelection | null) => {
      if (!selection) return;
      setSelectedMcpContext((current) => ({
        ...(current ?? {}),
        ...(selection.prompt ? { prompt: selection.prompt } : {}),
        ...(selection.resources
          ? {
              resources: [...(current?.resources ?? []), ...selection.resources]
                .filter(
                  (resource, index, all) =>
                    all.findIndex(
                      (candidate) =>
                        candidate.connectorId === resource.connectorId &&
                        candidate.uri === resource.uri,
                    ) === index,
                )
                .slice(0, 4),
            }
          : {}),
      }));
    };
    apply(consumePendingMcpContextSelection());
    const listener = (event: Event) => {
      const selected = consumePendingMcpContextSelection();
      apply(selected ?? (event as CustomEvent<McpContextSelection>).detail);
    };
    window.addEventListener(MCP_CONTEXT_SELECTED_EVENT, listener);
    return () => window.removeEventListener(MCP_CONTEXT_SELECTED_EVENT, listener);
  }, []);

  const subscriptionTier = useBillingStore((s) => normalizeBillingPlanTier(s.subscription?.tier));
  const composerSelectedModelId = useModelStore((s) => s.selectedModelId);
  const mediaWorkspacePolicy = useWorkspacePolicy();
  const billingUserId = useBillingStore((s) => s.user?.id ?? null);
  const entitlementTier = isFreeTrial ? normalizeBillingPlanTier(null) : subscriptionTier;
  const billingPolicyReady = useBillingStore(isBillingPolicyReady);
  // The store keeps a failure until the server answers the next read, so while one runs it is
  // the last read's: a press that waits for this one is answered when it comes back failed.
  const billingPolicyError = useBillingStore((s) => (s.isLoading ? null : s.error));
  const refreshBillingPolicy = useBillingStore((s) => s.refreshUser);
  const videoCapability = useCapability('canUseVideoGeneration');
  const imageDecision = useCapabilityDecision('canUseImages');
  const videoDecision = useCapabilityDecision('canUseVideoGeneration');
  const connectorsNeedUpgrade = useConnectorsNeedUpgrade();
  const canUseAgiWork = useAgiWorkAccess(isFreeTrial);
  const canUseImageGeneration = useImageGenerationAllowed(isFreeTrial);
  const canUseVideoGeneration =
    billingPolicyReady &&
    !isFreeTrial &&
    videoCapability &&
    (videoDecision !== null || canUseBillingPlanCapability(subscriptionTier, 'video_generation'));
  // A host must own the actual media turn. ChatComposerNew is also used by the
  // project-detail handoff composer, which deliberately has no generation
  // callbacks; rendering media controls there would accept and then discard a
  // prompt through optional chaining.
  const hostCanGenerateImage = typeof onGenerateImage === 'function';
  const hostCanGenerateVideo = typeof onGenerateVideo === 'function';

  // One key for every per-chat choice this composer keeps (toggles, connector
  // opt-outs, Memory, style, thinking), so a scoped composer shares none of
  // them with the home composer.
  const composerToggleKey = conversationId ?? toggleScope ?? null;
  const toggleBucketKey = composerToggleKey ?? PENDING_CONVERSATION_KEY;
  const storedComposerToggles = useChatStore(
    (s) => s.composerTogglesByConversation[toggleBucketKey],
  );
  const setComposerTogglesInStore = useChatStore((s) => s.setComposerToggles);
  // Fallback is memoised (never rebuilt inside the selector) so the subscription
  // returns a stable reference and cannot loop under useSyncExternalStore.
  const composerToggles = useMemo<ComposerToggleState>(
    () => storedComposerToggles ?? { ...DEFAULT_COMPOSER_TOGGLES },
    [storedComposerToggles],
  );
  const setComposerToggles = useCallback(
    (updates: Partial<ComposerToggleState>) => {
      setComposerTogglesInStore(updates, composerToggleKey);
    },
    [setComposerTogglesInStore, composerToggleKey],
  );
  const {
    webSearchEnabled,
    researchEnabled,
    councilEnabled = false,
    councilConfig = null,
    codeExecutionEnabled,
    officeCreationEnabled,
    officeOutputFormat,
    imageMode,
    videoMode,
    selectedSkillName,
    taskRerun,
    pendingImageSettings,
    deviceStepsEnabled,
  } = composerToggles;
  // The two media modes are mutually exclusive: the send path checks image
  // first, so leaving both on would silently send a video prompt to the image
  // route. Entering one always leaves the other.
  const setImageMode = useCallback(
    (enabled: boolean) => setComposerToggles({ imageMode: enabled, videoMode: false }),
    [setComposerToggles],
  );
  const setVideoMode = useCallback(
    (enabled: boolean) => setComposerToggles({ videoMode: enabled, imageMode: false }),
    [setComposerToggles],
  );
  const setSelectedSkillName = useCallback(
    (name: string | null) => setComposerToggles({ selectedSkillName: name }),
    [setComposerToggles],
  );
  const stagedAttachments = useStagedChatAttachments(
    attachments,
    resolveAttachmentStaging,
    !imageMode && !videoMode,
  );
  const releaseStagedAttachment = stagedAttachments.release;
  const removeDraftFile = useCallback(
    (index: number) => {
      const file = attachments[index];
      if (file) {
        releaseStagedAttachment(file).catch((error: unknown) =>
          setLocalNotice(toUserMessage(error, `Could not delete ${file.name}.`)),
        );
      }
      removeFile(index);
    },
    [attachments, releaseStagedAttachment, removeFile],
  );
  const attachmentSendBlock =
    stagedAttachments.failed ||
    attachmentUploadAttempt?.statuses.some((status) => status.phase === 'failed') === true
      ? SEND_REASON.attachmentFailed
      : stagedAttachments.uploading
        ? SEND_REASON.attachmentUploading
        : null;
  useEffect(() => {
    setLocalNotice((notice) => followAttachmentState(notice, attachmentSendBlock));
  }, [attachmentSendBlock]);

  // Per-conversation connector opt-out (persisted, unlike the toggles above --
  // see `disabledConnectorIdsByConversation` in the chat store).
  const disabledConnectorIds = useChatStore(
    (s) => s.disabledConnectorIdsByConversation[toggleBucketKey] ?? EMPTY_DISABLED_CONNECTOR_IDS,
  );
  const setConnectorEnabledInStore = useChatStore((s) => s.setConnectorEnabled);
  const setConnectorEnabled = useCallback(
    (connectorId: string, enabled: boolean) =>
      setConnectorEnabledInStore(connectorId, enabled, composerToggleKey),
    [setConnectorEnabledInStore, composerToggleKey],
  );

  // Per-conversation Memory opt-out (persisted, mirrors the connector opt-out
  // above -- see `memoryDisabledByConversation` in the chat store). The
  // settings-level switch is the global default; this overrides it for one
  // conversation only.
  const memoryEnabledForChat = useChatStore(
    (s) => s.memoryDisabledByConversation[toggleBucketKey] !== true,
  );
  const setMemoryEnabledInStore = useChatStore((s) => s.setMemoryEnabled);
  const setMemoryEnabledForChat = useCallback(
    (enabled: boolean) => setMemoryEnabledInStore(enabled, composerToggleKey),
    [setMemoryEnabledInStore, composerToggleKey],
  );
  const [memoryCapabilityEnabled, setMemoryCapabilityEnabled] = useState(false);
  useEffect(() => {
    let cancelled = false;
    const read = () => {
      void isMemoryCapabilityEnabled().then((enabled) => {
        if (!cancelled) setMemoryCapabilityEnabled(enabled);
      });
    };
    read();
    const unsubscribe = subscribeMemoryCapability(read);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);
  const connectedConnectorOptions = useMemo(
    () =>
      Array.from(connectedConnectorIds)
        .filter((id) => connectorReleased(toolConnectorIds[id] ?? id))
        .map((id) => {
          const known = CONNECTORS.find((connector) => connector.id === id);
          const label =
            connectorSources[id] === 'custom'
              ? (connectorCustomNames[id] ?? id)
              : (known?.name ?? id);
          return {
            id,
            toolId: toolConnectorIds[id] ?? id,
            label,
            name: label,
            iconBg: known?.iconBg ?? CONNECTOR_MARK_FALLBACK_BG,
            iconText: label.slice(0, 1).toUpperCase(),
            ...(known ? { description: known.capabilitySummary } : {}),
          };
        })
        .sort((a, b) => a.label.localeCompare(b.label)),
    [connectedConnectorIds, connectorSources, connectorCustomNames, toolConnectorIds],
  );

  const [showProjectPicker, setShowProjectPicker] = useState(false);
  const [projectQuery, setProjectQuery] = useState('');

  const pickerActiveProjectId = projectPicker?.activeProjectId ?? null;

  const canUseWorkingDirectory = useCapability('canUseWorkingDirectory');

  // Image generation mode state (imageMode itself is per-conversation, above)
  const imageSettings = composerToggles.imageSettings ?? DEFAULT_IMAGE_COMPOSER_SETTINGS;
  const updateImageSettings = useCallback(
    (patch: (current: ComposerImageSettings) => Partial<ComposerImageSettings>) => {
      const current =
        useChatStore.getState().composerTogglesByConversation[toggleBucketKey]?.imageSettings ??
        DEFAULT_IMAGE_COMPOSER_SETTINGS;
      setComposerToggles({ imageSettings: { ...current, ...patch(current) } });
    },
    [setComposerToggles, toggleBucketKey],
  );
  const imageAspectRatio: ImageAspectRatio = imageSettings.aspectRatio;
  const setImageAspectRatio = useCallback(
    (aspectRatio: ImageAspectRatio) => updateImageSettings(() => ({ aspectRatio })),
    [updateImageSettings],
  );
  const imageModelId = imageSettings.modelId;
  const setImageModelId = useCallback(
    (modelId: string) => updateImageSettings(() => ({ modelId })),
    [updateImageSettings],
  );
  const setExplicitImageModel = useCallback(
    (explicitModelId: string) => updateImageSettings(() => ({ explicitModelId })),
    [updateImageSettings],
  );
  const [videoModelId, setVideoModelId] = useState<string>(VIDEO_MODEL_DEFAULT);
  const [videoInputKind, setVideoInputKind] = useState<VideoInputKind>('first_frame');
  const [showVideoInputMenu, setShowVideoInputMenu] = useState(false);
  const [showImageAspectMenu, setShowImageAspectMenu] = useState(false);
  const [showImageStyleMenu, setShowImageStyleMenu] = useState(false);
  const [showImageModelMenu, setShowImageModelMenu] = useState(false);
  /**
   * What an attached image means in image mode. The media route already serves
   * every one of these; the composer refused the attachment outright, so the
   * whole family was unreachable from the web.
   */
  const [imageOperation, setImageOperation] = useState<ImageEditOperation>('edit');
  const [showImageOperationMenu, setShowImageOperationMenu] = useState(false);
  const [maskDialogFile, setMaskDialogFile] = useState<File | null>(null);
  const imageTransparentBackground = imageSettings.transparent;
  const setImageTransparentBackground = useCallback(
    (next: boolean | ((current: boolean) => boolean)) =>
      updateImageSettings((current) => ({
        transparent: typeof next === 'function' ? next(current.transparent) : next,
      })),
    [updateImageSettings],
  );
  const [showCompatibleModels, setShowCompatibleModels] = useState(false);
  const {
    status: mediaAvailabilityStatus,
    error: mediaAvailabilityError,
    admissionFor: mediaAdmissionFor,
    retry: retryMediaAvailability,
  } = useMediaModelAvailability();
  const [freeMediaOfferRequested, setFreeMediaOfferRequested] = useState(false);
  useEffect(() => {
    if (showOverflowMenu || showSlashMenu) setFreeMediaOfferRequested(true);
  }, [showOverflowMenu, showSlashMenu]);
  const {
    models: promotionalMediaModels,
    issuer: promotionalMediaIssuer,
    limited: limitedMedia,
    availability: promotionalMediaAvailability,
    status: promotionalMediaStatus,
    retry: retryPromotionalMedia,
    refresh: refreshPromotionalMedia,
  } = usePromotionalMediaModels(
    canUseImageGeneration ||
      canUseVideoGeneration ||
      (billingPolicyReady &&
        (hostCanGenerateImage || hostCanGenerateVideo) &&
        (freeMediaOfferRequested || showOverflowMenu || showSlashMenu || imageMode || videoMode)),
    JSON.stringify([
      billingUserId,
      subscriptionTier,
      conversationId,
      composerSelectedModelId,
      pickerActiveProjectId,
      mediaWorkspacePolicy.policy?.organizationId,
      mediaWorkspacePolicy.policy?.revision,
    ]),
  );
  const imageAccess = freeMediaAccess({
    planIncludes: canUseImageGeneration,
    offer: limitedMedia.image,
    availability: promotionalMediaAvailability.image,
  });
  const videoAccess = freeMediaAccess({
    planIncludes: canUseVideoGeneration,
    offer: limitedMedia.video,
    availability: promotionalMediaAvailability.video,
  });
  const imageOfferLimited = imageAccess.label === 'limited';
  const videoOfferLimited = videoAccess.label === 'limited';
  const freeMediaOfferChecking = promotionalMediaStatus === 'loading';
  const limitedMediaListed = imageOfferLimited || videoOfferLimited;
  const overflowMenuWasOpenRef = useRef(false);
  useEffect(() => {
    if (showOverflowMenu && !overflowMenuWasOpenRef.current && limitedMediaListed) {
      refreshPromotionalMedia();
    }
    overflowMenuWasOpenRef.current = showOverflowMenu;
  }, [showOverflowMenu, limitedMediaListed, refreshPromotionalMedia]);
  const mediaModelsReady =
    mediaAvailabilityStatus === 'ready' ||
    ((canUseImageGeneration || canUseVideoGeneration || limitedMediaListed) &&
      promotionalMediaStatus === 'ready');
  const mediaModelsSettled =
    mediaAvailabilityStatus !== 'loading' && promotionalMediaStatus !== 'loading';
  const availableImageModels = useMemo(
    () => [
      ...promotionalMediaModels
        .filter((model) => model.category === 'image')
        .map((model) => ({
          id: model.key,
          label: model.displayName,
          source: 'promotional' as const,
        })),
      ...(mediaAvailabilityStatus === 'ready' && !imageOfferLimited
        ? IMAGE_MODELS.filter((model) => mediaAdmissionFor(model.id)?.state === 'enabled').map(
            (model) => ({ ...model, source: 'paid' as const }),
          )
        : []),
    ],
    [imageOfferLimited, mediaAdmissionFor, mediaAvailabilityStatus, promotionalMediaModels],
  );
  const availableVideoModels = useMemo(
    () => [
      ...promotionalMediaModels
        .filter((model) => model.category === 'video')
        .map((model) => ({
          id: model.key,
          label: model.displayName,
          source: 'promotional' as const,
        })),
      ...(mediaAvailabilityStatus === 'ready' && !videoOfferLimited
        ? VIDEO_MODELS.filter((model) => mediaAdmissionFor(model.id)?.state === 'enabled').map(
            (model) => ({ ...model, source: 'paid' as const }),
          )
        : []),
    ],
    [mediaAdmissionFor, mediaAvailabilityStatus, promotionalMediaModels, videoOfferLimited],
  );
  const selectedImageIsPromotional = availableImageModels.some(
    (model) => model.id === imageModelId && model.source === 'promotional',
  );
  const selectedVideoIsPromotional = availableVideoModels.some(
    (model) => model.id === videoModelId && model.source === 'promotional',
  );
  const imageAspectOptions = useMemo(
    () => getImageAspectOptionsForModel(imageModelId),
    [imageModelId],
  );
  /**
   * Edit support is the catalogue's answer, published per model by the media
   * availability endpoint, so a second model on the same image API lights these
   * controls up without a line changing here.
   */
  const editCapableImageModel = selectEditCapableImageModel(
    availableImageModels,
    mediaAdmissionFor,
  );
  const paidImageModelAvailable = availableImageModels.some(
    (model) => model.source !== 'promotional',
  );
  const imageModelSupportsEdit =
    imageModelId === IMAGE_MODEL_AUTOMATIC
      ? editCapableImageModel !== undefined
      : !selectedImageIsPromotional && mediaAdmissionFor(imageModelId)?.supports_edit === true;
  const [imageSourceFile, imageMaskFile] = imageMode
    ? attachments.filter((file) => isChatImageMimeType(file.type))
    : [];
  const imageOperationOptions = useMemo(
    () =>
      IMAGE_EDIT_OPERATIONS.filter(
        (option) => option.id !== 'inpaint' || imageMaskFile !== undefined,
      ),
    [imageMaskFile],
  );
  const handleImageMaskDone = useCallback(
    ({ mask, source }: ImageMaskResult) => {
      setMaskDialogFile(null);
      if (source) {
        removeFile(0);
        addFiles([source, mask]);
      } else {
        addFiles([mask]);
      }
      setImageOperation('inpaint');
    },
    [addFiles, removeFile],
  );
  const effectiveImageOperation: ImageEditOperation = imageOperationOptions.some(
    (option) => option.id === imageOperation,
  )
    ? imageOperation
    : 'edit';
  // A model switch can invalidate the previous ratio. Derive the safe value
  // during render (no state-setting effect or transient unsupported send), and
  // also reset it in the model-selection event below for a truthful label.
  const effectiveImageAspectRatio: ImageAspectRatio = imageAspectOptions.some(
    (option) => option.id === imageAspectRatio,
  )
    ? imageAspectRatio
    : 'auto';

  // Video generation mode state (videoMode itself is per-conversation, above).
  const [showVideoModelMenu, setShowVideoModelMenu] = useState(false);
  const [videoAspectRatio, setVideoAspectRatio] = useState<string>('16:9');
  const [videoResolution, setVideoResolution] = useState<string>('720p');
  const [showVideoAspectMenu, setShowVideoAspectMenu] = useState(false);
  const [showVideoQualityMenu, setShowVideoQualityMenu] = useState(false);
  const [videoDurationChoice, setVideoDurationChoice] = useState<number | null>(null);
  const [showVideoDurationMenu, setShowVideoDurationMenu] = useState(false);

  const videoAspectOptions = useMemo(
    () => getVideoAspectOptionsForModel(videoModelId),
    [videoModelId],
  );
  const effectiveVideoAspectRatio =
    videoAspectOptions.find((option) => option.id === videoAspectRatio)?.id ??
    videoAspectOptions[0]?.id ??
    '16:9';
  const videoQualityOptions = useMemo(
    () => getVideoQualityOptionsForModel(videoModelId, effectiveVideoAspectRatio),
    [videoModelId, effectiveVideoAspectRatio],
  );
  const effectiveVideoQuality =
    videoQualityOptions.find((option) => option.id === videoResolution) ?? videoQualityOptions[0];
  const effectiveVideoResolution = effectiveVideoQuality?.id ?? '720p';
  const videoDurationOptions = useMemo(
    () => getVideoDurationOptionsForModel(videoModelId, effectiveVideoQuality),
    [videoModelId, effectiveVideoQuality],
  );
  const effectiveVideoDurationSecs =
    videoDurationChoice !== null && videoDurationOptions.includes(videoDurationChoice)
      ? videoDurationChoice
      : videoDurationOptions[0];

  // Catalog entries are candidates, not proof of this deployment's keys and
  // durable storage. Once the server handshake resolves, keep each selection
  // on an admitted model or an honest empty state.
  // A pick that is briefly missing from the list (availability refetching
  // around a send) comes back when it reappears; only a pick the account can no
  // longer run falls back, and it falls back to Automatic, not the first model.
  useEffect(() => {
    if (!mediaModelsSettled) return;
    const wanted = imageSettings.explicitModelId;
    const wantedAvailable =
      wanted === IMAGE_MODEL_AUTOMATIC
        ? paidImageModelAvailable
        : availableImageModels.some((model) => model.id === wanted);
    if (wantedAvailable && imageModelId !== wanted) {
      setImageModelId(wanted);
      return;
    }
    // Automatic is the server's choice among paid models; with only a free
    // promotional model on offer, that model is the one to show.
    const fallback = paidImageModelAvailable
      ? IMAGE_MODEL_AUTOMATIC
      : (availableImageModels[0]?.id ?? IMAGE_MODEL_AUTOMATIC);
    const currentAvailable =
      imageModelId === IMAGE_MODEL_AUTOMATIC
        ? paidImageModelAvailable
        : availableImageModels.some((model) => model.id === imageModelId);
    if (!currentAvailable && imageModelId !== fallback) {
      setImageModelId(fallback);
      setImageAspectRatio('auto');
    }
  }, [
    availableImageModels,
    imageModelId,
    imageSettings.explicitModelId,
    mediaModelsSettled,
    paidImageModelAvailable,
    setImageAspectRatio,
    setImageModelId,
  ]);

  useEffect(() => {
    if (!mediaModelsSettled || !pendingImageSettings) return;
    const { modelId, aspectRatio } = pendingImageSettings;
    const requested =
      modelId && availableImageModels.some((candidate) => candidate.id === modelId)
        ? modelId
        : imageModelId;
    const requestedCanEdit =
      availableImageModels.some(
        (candidate) => candidate.id === requested && candidate.source !== 'promotional',
      ) && mediaAdmissionFor(requested)?.supports_edit === true;
    const model = requestedCanEdit || !editCapableImageModel ? requested : editCapableImageModel.id;
    if (model !== imageModelId) setExplicitImageModel(model);
    setImageModelId(model);
    setImageAspectRatio(
      aspectRatio &&
        getImageAspectOptionsForModel(model).some((option) => option.id === aspectRatio)
        ? aspectRatio
        : 'auto',
    );
    setComposerToggles({ pendingImageSettings: null });
  }, [
    availableImageModels,
    editCapableImageModel,
    imageModelId,
    mediaAdmissionFor,
    mediaModelsSettled,
    pendingImageSettings,
    setComposerToggles,
    setExplicitImageModel,
    setImageAspectRatio,
    setImageModelId,
  ]);

  useEffect(() => {
    if (!mediaModelsSettled) return;
    if (!availableVideoModels.some((model) => model.id === videoModelId)) {
      setVideoModelId(availableVideoModels[0]?.id ?? '');
    }
  }, [availableVideoModels, mediaModelsSettled, videoModelId]);

  // Capability gating: enable/disable composer affordances based on the SELECTED
  // model's capabilities so a user never sends an input the model can't handle
  // (e.g. an image to a text-only model, or web search to a no-search model).
  const selectedFreeOffering = freeQuotaSelection(composerSelectedModelId);
  const freeQuotaSelected = Boolean(selectedFreeOffering);
  const promotionalTextOnlyChat = selectedFreeOffering?.quotaProbeProtocol === 'chat';
  const promotionalVisionChat =
    promotionalTextOnlyChat && selectedFreeOffering?.quotaChatImageInput === true;
  const handsOverToAuto = freeQuotaChatOffering(composerSelectedModelId) !== null;
  const restrictedFreeChat = promotionalTextOnlyChat && !handsOverToAuto;
  const freeQuotaMediaSelected = freeQuotaSelected && !promotionalTextOnlyChat;
  const usageBlockResetAt = usageBlockProp?.resetAt;
  const [usageBlockNowMs, setUsageBlockNowMs] = useState(() => Date.now());
  const [liftedResetAt, setLiftedResetAt] = useState<string | null>(null);
  /**
   * A limit lifts at the reset time it named, so the notice that promised it
   * does not outlast it. Only a reset this page saw while it was still ahead
   * can lift it, even if the composer was not mounted when it passed: a
   * refusal whose reset already looks past to this clock is trusted over the
   * clock.
   */
  useEffect(() => {
    setLiftedResetAt(null);
    if (!usageBlockResetAt) return;
    const resetMs = Date.parse(usageBlockResetAt);
    if (Number.isFinite(resetMs) && resetMs > Date.now()) resetsSeenAhead.add(usageBlockResetAt);
    const armed = resetsSeenAhead.has(usageBlockResetAt);
    const tick = () => {
      const now = Date.now();
      setUsageBlockNowMs(now);
      if (armed && now >= resetMs) setLiftedResetAt(usageBlockResetAt);
    };
    tick();
    const interval = setInterval(tick, USAGE_RESET_TICK_MS);
    const timeout = armed
      ? setTimeout(tick, Math.min(resetMs - Date.now(), MAX_TIMER_DELAY_MS))
      : undefined;
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(interval);
      if (timeout !== undefined) clearTimeout(timeout);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [usageBlockResetAt]);
  const usageLimitLifted = Boolean(usageBlockResetAt) && liftedResetAt === usageBlockResetAt;
  useEffect(() => {
    if (!liftedResetAt) return;
    resetsSeenAhead.delete(liftedResetAt);
    useFreeTrialStore.getState().clearLimitReached();
    const chatState = useChatStore.getState();
    if (chatState.accountUsageBlock?.resetAt === liftedResetAt) {
      chatState.setAccountUsageBlock(null);
    }
  }, [liftedResetAt]);
  const usageBlock = usageLimitLifted ? undefined : usageBlockProp;
  const trialExhausted =
    !freeQuotaSelected && isFreeTrial && (freeTrial?.limitReached ?? false) && !usageLimitLifted;
  useEffect(() => {
    if (freeQuotaMediaSelected && (imageMode || videoMode)) {
      setComposerToggles({ imageMode: false, videoMode: false });
    }
  }, [freeQuotaMediaSelected, imageMode, videoMode, setComposerToggles]);
  const setComposerSelectedModelId = useModelStore((s) => s.setSelectedModelId);
  const selectCompatibleModel = useCallback(
    async (modelId: string): Promise<boolean> => {
      if (!onModelChange) {
        setComposerSelectedModelId(modelId);
        return true;
      }
      try {
        const saved = await onModelChange(modelId);
        if (!saved) setLocalNotice('Could not save this conversation’s model. Try again.');
        return saved;
      } catch {
        setLocalNotice('Could not save this conversation’s model. Try again.');
        return false;
      }
    },
    [onModelChange, setComposerSelectedModelId],
  );
  const isAutoSelected = isAutoModeModelId(composerSelectedModelId);
  const selectedModelMeta = getModelMetadata(composerSelectedModelId);
  const selectedModelCaps = selectedModelMeta?.capabilities;
  const modelSupportsVision = selectedModelCaps?.vision ?? false;
  const modelCanAcceptImages =
    isAutoModeModelId(composerSelectedModelId) ||
    modelSupportsVision ||
    promotionalVisionChat ||
    handsOverToAuto;
  /**
   * Two classes: binary attachments (images and PDFs) travel as
   * provider media/document blocks and need a multimodal model; text and code
   * files are inlined as text and every model can read them.
   */
  const binaryAttachments = attachments.filter(
    (file) => isChatImageMimeType(file.type) || file.type === 'application/pdf',
  );
  const hasImageAttachments = binaryAttachments.some((file) => isChatImageMimeType(file.type));
  const hasDocumentAttachments = binaryAttachments.some((file) => file.type === 'application/pdf');
  // Image mode answers to the image model's edit support, not to the chat
  // model's vision flag, so an attached picture there is never a conflict here.
  const promotionalAttachmentConflict =
    !imageMode &&
    !videoMode &&
    restrictedFreeChat &&
    attachments.some((file) => !promotionalVisionChat || !isChatImageMimeType(file.type));
  const hasAttachmentConflict =
    promotionalAttachmentConflict ||
    (!imageMode && !videoMode && binaryAttachments.length > 0 && !modelCanAcceptImages);
  const attachmentConflictKind: 'image' | 'document' | 'mixed' =
    hasImageAttachments && hasDocumentAttachments
      ? 'mixed'
      : hasDocumentAttachments
        ? 'document'
        : 'image';
  const mediaModeActive = imageMode || videoMode;
  const mediaModeNoun = imageMode ? 'Image' : 'Video';
  const videoInputLimitFor = useCallback(
    (modelId: string) => videoInputImageLimit(mediaAdmissionFor(modelId), modelId),
    [mediaAdmissionFor],
  );
  const videoInputLimit = selectedVideoIsPromotional ? 0 : videoInputLimitFor(videoModelId);
  const videoInputCapableModel =
    availableVideoModels.find(
      (model) => model.source !== 'promotional' && videoInputLimitFor(model.id) > 0,
    ) ?? null;
  const effectiveVideoInputKind = videoInputKindFor(attachments.length, videoInputKind);
  const videoInputUnusable =
    attachments.length > videoInputLimit || !attachments.every(isVideoInputImage);
  // Image mode takes an attachment now, as the picture an edit works from, and
  // video takes up to the model's image limit, so the attach rows close only
  // for a video or image model that cannot read a source image.
  const attachmentsUnavailable =
    (videoMode && videoInputLimit === 0) ||
    (imageMode && !imageModelSupportsEdit) ||
    (restrictedFreeChat && !promotionalVisionChat);
  const attachmentUnavailableTitle =
    restrictedFreeChat && !promotionalVisionChat
      ? 'This free model accepts text only. Choose Free Auto to attach files.'
      : undefined;
  const unusedMediaAttachments = imageMode
    ? attachments.filter((file) => !isChatImageMimeType(file.type))
    : videoMode && (videoInputLimit === 0 || videoInputUnusable)
      ? attachments
      : [];
  const mediaAttachmentConflict = unusedMediaAttachments.length > 0;
  const imageEditConflict =
    imageMode &&
    attachments.length > 0 &&
    !imageModelSupportsEdit &&
    unusedMediaAttachments.length === 0;
  const localSelection = useLocalModelSelection((state) => state.selected);
  const { leaveLocalModel, dialog: leaveLocalModelDialog } = useLeaveLocalModel();
  const localAttachmentConflict = localSelection !== null && attachments.length > 0;
  const newChatProjectId = projectId ?? pickerActiveProjectId;
  const localProjectConflict =
    localSelection !== null && conversationId === null && !temporaryChatAllowedIn(newChatProjectId);
  const compatibleModels = getSelectableModels().filter(
    (model) => model.capabilities.vision && isModelAllowedForTier(model.id, entitlementTier),
  );
  const genericWebSearchConfigured = useBillingStore(
    (s) => s.featureFlags?.generic_web_search ?? false,
  );
  const canUseWebSearch = useCapability('canUseWebSearch');
  // Auto is a routing alias, not a catalog model, so it has no provider or
  // capability row until the server resolves the turn. The configured generic
  // backend is the route-independent guarantee that every Auto candidate can
  // still receive the platform web_search tool.
  const modelSupportsSearch =
    canUseWebSearch &&
    !promotionalTextOnlyChat &&
    (isAutoModeModelId(composerSelectedModelId)
      ? genericWebSearchConfigured
      : isWebSearchAvailable({
          provider: selectedModelMeta?.provider,
          modelSupportsNativeSearch: selectedModelCaps?.search,
          modelSupportsTools: selectedModelCaps?.tools,
          genericBackendConfigured: genericWebSearchConfigured,
        }));
  const autoSearchConfigured = canUseWebSearch && genericWebSearchConfigured;
  const researchAvailableForModel =
    !restrictedFreeChat &&
    (isAutoSelected ||
      handsOverToAuto ||
      modelSupportsResearch(selectedModelCaps, selectedModelMeta?.contextWindow));
  const researchDecision = useCapabilityDecision('canUseDeepResearch');
  const researchNeedsUpgrade = isFreeTrial || researchDecision?.reason === 'requires_upgrade';
  const researchAllowed =
    billingPolicyReady && !researchNeedsUpgrade && (researchDecision?.allowed ?? true);
  const researchDenialTitle =
    researchDecision && !researchDecision.allowed && researchDecision.reason
      ? describeCapabilityDenial(researchDecision.reason).message
      : null;
  const councilOffered = councilBlockedReason !== undefined;
  const councilDecision = useCapabilityDecision('canUseCouncil');
  const councilNeedsUpgrade = isFreeTrial || councilDecision?.reason === 'requires_upgrade';
  const councilUnavailableReason =
    councilBlockedReason ??
    (councilDecision && !councilDecision.allowed && councilDecision.reason
      ? describeCapabilityDenial(councilDecision.reason).message
      : null);
  const councilAllowed =
    councilOffered &&
    billingPolicyReady &&
    !councilNeedsUpgrade &&
    councilUnavailableReason === null;
  const councilArmed = councilEnabled && councilAllowed;
  const councilAttachmentConflict = councilArmed && attachments.length > 0;
  const [councilSetupOpen, setCouncilSetupOpen] = useState(false);
  // Where the figures shown last say the council stops, and what they were for.
  const councilShownRef = useRef<{
    config: CouncilConfig | null;
    conversationId: string | null;
    limit: CouncilSpendLimit | null;
  } | null>(null);
  const keepCouncilLimit = useCallback(
    (limit: CouncilSpendLimit) => {
      councilShownRef.current = { config: councilConfig, conversationId, limit };
    },
    [conversationId, councilConfig],
  );
  const councilToSend = useCallback((): ComposerCouncil => {
    const shown = councilShownRef.current;
    const known = shown?.config === councilConfig && shown.conversationId === conversationId;
    return { config: councilConfig, ...(known && shown.limit ? { limit: shown.limit } : {}) };
  }, [conversationId, councilConfig]);
  const modelSupportsThinkingCap = selectedModelCaps?.thinking ?? false;
  const canUseCloudExecution = useCapability('canUseCloudExecution');
  const deploymentCodeExecution = billingPolicyReady && canUseCloudExecution;
  // Whether this model can run code is a registry capability
  // (selectedModelCaps.codeExecution, curated per-model in models.curation.json),
  // never a provider-name allowlist: request-processor.ts gates the server turn
  // on `resolvedModelCaps?.codeExecution === true` alone, and the catalog
  // marks codeExecution true for live models across providers, so a provider
  // allowlist here would hide the control for a model the server honors.
  const modelSupportsCodeExecution =
    !promotionalTextOnlyChat &&
    (isAutoSelected ||
      (selectedModelCaps?.codeExecution ?? false) ||
      ((selectedModelCaps?.tools ?? false) && deploymentCodeExecution));
  const modelSupportsOfficeCreation =
    !restrictedFreeChat &&
    (isAutoSelected || handsOverToAuto || (selectedModelCaps?.tools ?? false));
  const draftCommand = handsOverToAuto ? splitSlashCommand(message)?.token.toLowerCase() : null;
  const handoffSearchRequested = draftCommand === 'search' && autoSearchConfigured;
  const handoffReason = mediaModeActive
    ? null
    : freeModelHandoffReason(composerSelectedModelId, {
        searchRequested: handoffSearchRequested,
        research: researchEnabled,
        codeExecution: codeExecutionEnabled || draftCommand === 'code',
        officeCreation: officeCreationEnabled,
        skillName: selectedSkillName,
        mcpContext: selectedMcpContext,
        attachments: attachments.map(freeModelAttachmentKind),
      });
  // Only a search the person asked for in words holds a Free send; a time word
  // alone never does, and the server answers such a turn without search.
  const explicitSearchRequest = asksForWebSearch(message) || hasExplicitWebFetchIntent(message);
  const { promotion: freeModelPromotion } = useFreeModelPromotion(
    isFreeBillingPlanTier(entitlementTier),
  );
  const promotedModelSelected =
    freeModelPromotion !== null && freeModelPromotion.modelId === composerSelectedModelId;
  const checkFreeSearchAllowance =
    isFreeBillingPlanTier(entitlementTier) &&
    !promotedModelSelected &&
    ((explicitSearchRequest && modelSupportsSearch) || handoffReason === 'free_model_web_search');
  const { allowance: searchAllowance, retry: retrySearchAllowance } = useSearchAllowance(
    checkFreeSearchAllowance,
    billingUserId,
  );
  const searchAllowanceChecking = checkFreeSearchAllowance && searchAllowance.status === 'checking';
  const searchAllowanceBlocksSend =
    checkFreeSearchAllowance && searchAllowance.status === 'exhausted';

  // Managed Web search is ambient (ChatGPT automatic-search behavior). Keep it
  // on whenever the selected model/deployment has an honest search path, and
  // turn it off only when no such path exists.
  useEffect(() => {
    if (!billingPolicyReady) return;
    if (webSearchEnabled !== modelSupportsSearch) {
      setComposerToggles({ webSearchEnabled: modelSupportsSearch });
    }
  }, [billingPolicyReady, webSearchEnabled, modelSupportsSearch, setComposerToggles]);

  // Clear Research if the model loses research support.
  useEffect(() => {
    if (!billingPolicyReady) return;
    if (researchEnabled && (!researchAllowed || !researchAvailableForModel)) {
      setComposerToggles({ researchEnabled: false });
    }
  }, [
    billingPolicyReady,
    researchAllowed,
    researchEnabled,
    researchAvailableForModel,
    setComposerToggles,
  ]);

  useEffect(() => {
    if (!billingPolicyReady) return;
    if (councilEnabled && !councilAllowed) setComposerToggles({ councilEnabled: false });
  }, [billingPolicyReady, councilAllowed, councilEnabled, setComposerToggles]);

  // If the user switches to a model that can't execute code, clear the toggle.
  useEffect(() => {
    if (!billingPolicyReady) return;
    if (codeExecutionEnabled && !modelSupportsCodeExecution)
      setComposerToggles({ codeExecutionEnabled: false });
  }, [billingPolicyReady, codeExecutionEnabled, modelSupportsCodeExecution, setComposerToggles]);

  useEffect(() => {
    if (!billingPolicyReady) return;
    if (officeCreationEnabled && !modelSupportsOfficeCreation)
      setComposerToggles({ officeCreationEnabled: false, officeOutputFormat: null });
  }, [billingPolicyReady, officeCreationEnabled, modelSupportsOfficeCreation, setComposerToggles]);

  // A downgrade (or a stale per-conversation flag) must not
  // leave the composer in image mode once the account has neither the plan
  // capability nor a ready limited free offering, because that send is always
  // refused. It waits for the offer read so a limited account keeps its mode.
  useEffect(() => {
    if (!billingPolicyReady || freeMediaOfferChecking) return;
    if (imageMode && imageAccess.label === 'upgrade') setComposerToggles({ imageMode: false });
  }, [
    billingPolicyReady,
    freeMediaOfferChecking,
    imageMode,
    imageAccess.label,
    setComposerToggles,
  ]);

  // Same guarantee for video, whose plan capability is narrower still: a stale
  // per-conversation flag must not survive a downgrade into a send that is
  // always refused, while a ready limited free offering keeps the mode.
  useEffect(() => {
    if (!billingPolicyReady || freeMediaOfferChecking) return;
    if (videoMode && videoAccess.label === 'upgrade') setComposerToggles({ videoMode: false });
  }, [
    billingPolicyReady,
    freeMediaOfferChecking,
    videoMode,
    videoAccess.label,
    setComposerToggles,
  ]);

  // A deployment can lose a provider key/storage independently of the user's
  // tier. Do not leave a persisted media mode active once the no-store server
  // handshake proves that it has no executable model.
  useEffect(() => {
    if (!mediaModelsSettled) return;
    if (
      imageMode &&
      imageAccess.label !== 'unknown' &&
      (!hostCanGenerateImage || availableImageModels.length === 0)
    ) {
      setComposerToggles({ imageMode: false });
    }
    if (
      videoMode &&
      videoAccess.label !== 'unknown' &&
      (!hostCanGenerateVideo || availableVideoModels.length === 0)
    ) {
      setComposerToggles({ videoMode: false });
    }
  }, [
    imageAccess.label,
    videoAccess.label,
    availableImageModels.length,
    availableVideoModels.length,
    imageMode,
    hostCanGenerateImage,
    hostCanGenerateVideo,
    mediaModelsSettled,
    setComposerToggles,
    videoMode,
  ]);

  const activeConversationId = useChatStore((s) => s.activeConversationId);
  const newChatsTemporary = useSettingsStore((s) => s.newChatsTemporary);
  const dictationEnabled = useSettingsStore((s) => s.dictationEnabled);
  const followUpSetting = useSettingsStore((s) => s.followUpBehavior);
  const followUpBehavior = agentRedirect ? 'steer' : followUpSetting;
  const sendWithEnter = useSettingsStore((s) => s.sendWithEnter);
  const dictationSwitchedOff = useBillingStore((s) =>
    dictationSwitchedOffReason(s.disabledFeatures),
  );
  const setPendingTemporaryChat = useChatStore((s) => s.setPendingTemporaryChat);
  const openConversationIsSaved = useChatStore((s) =>
    s.conversations.some((c) => c.id === s.activeConversationId),
  );
  const isIncognito = useChatStore((s) => {
    const id = s.activeConversationId;
    if (!id) {
      return resolveNewChatTemporary(s.pendingTemporaryChat, newChatsTemporary, newChatProjectId);
    }
    // A chat shown before the server saved it has no row yet; its choice is still armed.
    const conversation = s.conversations.find((c) => c.id === id);
    return conversation ? (conversation.isTemporary ?? false) : s.pendingTemporaryChat === true;
  });
  const temporaryChatUnsaved =
    isIncognito && Boolean(activeConversationId) && !openConversationIsSaved;
  const chatProjectId = useChatStore((s) => {
    const id = s.activeConversationId;
    return id ? (s.conversations.find((c) => c.id === id)?.projectId ?? null) : newChatProjectId;
  });
  const temporaryChatAvailable = isIncognito || temporaryChatAllowedIn(chatProjectId);
  const temporaryPreferenceSetAside = useChatStore(
    (s) =>
      conversationId === null &&
      !localProjectConflict &&
      !temporaryChatAllowedIn(newChatProjectId) &&
      (s.pendingTemporaryChat ?? newChatsTemporary),
  );
  const [isSavingIncognito, setIsSavingIncognito] = useState(false);
  const handleIncognitoToggle = useCallback(async () => {
    // No conversation exists yet: arm the flag createConversation reads at
    // creation. Nothing to save server-side until that POST happens.
    if (!activeConversationId) {
      setPendingTemporaryChat(!isIncognito);
      return;
    }
    if (!onSetTemporaryChat) return;
    setIsSavingIncognito(true);
    try {
      // The host performs the PATCH and writes the server's
      // value back into the store, so the checkmark can only appear once the
      // database actually holds the flag.
      const saved = await onSetTemporaryChat(!isIncognito);
      if (!saved) {
        setLocalNotice(
          'Could not change temporary chat. This conversation is still being saved normally.',
        );
      }
    } finally {
      setIsSavingIncognito(false);
    }
  }, [activeConversationId, isIncognito, onSetTemporaryChat, setPendingTemporaryChat]);
  const canToggleIncognito =
    (activeConversationId ? Boolean(onSetTemporaryChat) : true) &&
    !temporaryChatUnsaved &&
    !isTurnActive &&
    !disabled &&
    !isSavingIncognito;
  const deleteConversationFromStore = useChatStore((s) => s.deleteConversation);
  const { confirm: confirmEndTemporaryChat, dialog: endTemporaryChatDialog } = useConfirmAction();
  const canEndTemporaryChat =
    isIncognito &&
    Boolean(activeConversationId) &&
    !temporaryChatUnsaved &&
    Boolean(onEndTemporaryChat) &&
    !isTurnActive;

  // Thinking / effort store
  // Styles and response length live on the account, not just in localStorage,
  // so they follow the user to another device. The store renders immediately
  // from its local cache and reconciles with the signed-in account here.
  useAccountResponseStyles(billingUserId);

  const bindStyleConversation = useStyleStore((s) => s.bindConversation);
  useLayoutEffect(() => {
    bindStyleConversation(toggleBucketKey);
  }, [bindStyleConversation, toggleBucketKey]);

  const responseStyle = useStyleStore((s) => s.style);
  const responseLength = useStyleStore((s) => s.length);
  const activeCustomStyleId = useStyleStore((s) => s.activeCustomStyleId);
  const globalThinkingEnabled = useThinkingStore((s) => s.enabled);
  const globalThinkingEffort = useThinkingStore((s) => s.effort) ?? undefined;
  const conversationThinking = useThinkingStore((s) => s.byConversation?.[toggleBucketKey]);
  const thinkingEnabled = conversationThinking?.enabled ?? globalThinkingEnabled ?? undefined;
  const thinkingEffort = conversationThinking?.effort ?? globalThinkingEffort;
  const setConversationThinkingEnabled = useThinkingStore((s) => s.setConversationEnabled);
  const setThinkingEnabled = useCallback(
    (enabled: boolean) => {
      setConversationThinkingEnabled(toggleBucketKey, enabled);
    },
    [toggleBucketKey, setConversationThinkingEnabled],
  );
  const thinkingPolicy = resolveThinkingSendPolicy({
    modelId: composerSelectedModelId,
    requestedThinking: promotedModelSelected
      ? false
      : resolveRequestedThinking(composerSelectedModelId, thinkingEnabled, thinkingEffort),
    requestedEffort: promotedModelSelected ? undefined : thinkingEffort,
  });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  /**
   * Null unless the editor arm is mounted, which is what makes every write
   * below a single path: `setMessage` keeps the mirror (counter, hasContent,
   * secrets audit, drafts) authoritative on both arms, and the handle call is
   * a no-op on the legacy one.
   */
  const composerEditorRef = useRef<ComposerEditorHandle | null>(null);
  const mentionCommitRef = useRef<ComposerMentionCommit | null>(null);
  /**
   * The mention popover anchors to the input row rather than to the textarea,
   * because the editor arm has no textarea to measure. Same box either way;
   * the input is `w-full` inside it.
   */
  const composerRowRef = useRef<HTMLDivElement>(null);
  const composerCardRef = useRef<HTMLDivElement>(null);
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [composerExpandable, setComposerExpandable] = useState(false);
  const [composerWrapsLines, setComposerWrapsLines] = useState(false);
  const [composerNarrow, setComposerNarrow] = useState(false);
  const narrowStackedAtRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Set only by the Summarize starter and cleared by every other path that
  // opens the chooser, so a cancelled chooser cannot leak into a later attach.
  const starterAttachArmedRef = useRef(false);
  const [showStylePanel, setShowStylePanel] = useState(false);
  const overflowRef = useRef<HTMLDivElement>(null);
  // The "+" trigger and its portaled menu. The menu is not a DOM
  // descendant of `overflowRef` (see AnchoredComposerMenu), so the
  // outside-click handler has to consult both or every click inside the menu
  // would read as a click outside it and close the menu mid-interaction.
  const overflowTriggerRef = useRef<HTMLButtonElement>(null);
  const overflowMenuRef = useRef<HTMLDivElement>(null);
  const projectPickerRef = useRef<HTMLDivElement>(null);
  const mentionsRef = useRef<HTMLDivElement>(null);
  const projectPickerTriggerRef = useRef<HTMLButtonElement>(null);
  const projectPickerMenuRef = useRef<HTMLDivElement>(null);
  const imageAspectTriggerRef = useRef<HTMLButtonElement>(null);
  const imageStyleTriggerRef = useRef<HTMLButtonElement>(null);
  const imageModelTriggerRef = useRef<HTMLButtonElement>(null);
  const imageOperationTriggerRef = useRef<HTMLButtonElement>(null);
  const videoAspectTriggerRef = useRef<HTMLButtonElement>(null);
  const videoQualityTriggerRef = useRef<HTMLButtonElement>(null);
  const videoDurationTriggerRef = useRef<HTMLButtonElement>(null);
  const videoModelTriggerRef = useRef<HTMLButtonElement>(null);
  const videoInputTriggerRef = useRef<HTMLButtonElement>(null);
  const slashMenuRef = useRef<SlashCommandMenuHandle>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasTypingRef = useRef(false);
  const lastClearSignalRef = useRef(clearSignal);

  // Track empty <-> non-empty transitions with 500ms debounce on clearing
  useEffect(() => {
    const hasContent = message.trim().length > 0;

    if (hasContent && !wasTypingRef.current) {
      wasTypingRef.current = true;
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
      onTypingChange?.(true);
    } else if (!hasContent && wasTypingRef.current) {
      if (typingTimerRef.current) {
        clearTimeout(typingTimerRef.current);
      }
      typingTimerRef.current = setTimeout(() => {
        wasTypingRef.current = false;
        onTypingChange?.(false);
        typingTimerRef.current = null;
      }, 500);
    }
  }, [message, onTypingChange]);

  // Cleanup typing timer on unmount
  useEffect(() => {
    const timer = typingTimerRef;
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    };
  }, []);

  /**
   * Every external write to the message goes through one of these three. The
   * mirror stays authoritative on both arms; the counter, `hasContent`, the
   * secrets audit and the draft store all read it; and the handle call
   * replays the same text into the uncontrolled editor when that arm is
   * mounted. `setText` and `clear` also purge undo history, so Cmd+Z cannot
   * resurrect a sent message or another conversation's draft.
   *
   * Each one moves `messageRef` too. The render-time assignment alone is a
   * commit behind, and the composer is frequently unmounted by the same commit
   * that clears it; sending the first message of a new chat swaps the
   * empty-state instance for the in-conversation one; so the unmount would
   * park text the user had already sent.
   */
  const writeComposerMessage = useCallback((next: string) => {
    messageRef.current = next;
    setMessage(next);
    composerEditorRef.current?.setText(next);
  }, []);

  // The server-rendered textarea is a real, natively interactive form
  // control, so a click, a typed draft and even Enter can land in the DOM
  // before hydration attaches the controlled onChange. Once it does, the
  // next render would otherwise force the DOM value back to the still-empty
  // `message` state and erase what was typed. Adopt it instead.
  useLayoutEffect(() => {
    const node = textareaRef.current;
    if (!node || !node.value || messageRef.current) return;
    writeComposerMessage(node.value);
    const end = node.value.length;
    node.setSelectionRange(end, end);
  }, [writeComposerMessage]);

  const appendComposerMessage = useCallback((suffix: string) => {
    messageRef.current += suffix;
    setMessage((current) => current + suffix);
    composerEditorRef.current?.appendText(suffix);
  }, []);

  const focusComposer = useCallback(() => {
    const editor = composerEditorRef.current;
    if (editor) {
      editor.focus();
      return;
    }
    textareaRef.current?.focus();
  }, []);

  /** For a button that goes away when it is pressed: pressed by a key, it had the focus. */
  const focusComposerAfterKey = useCallback(
    (event: React.MouseEvent) => {
      if (event.detail === 0) focusComposer();
    },
    [focusComposer],
  );

  const focusComposerEnd = useCallback(() => {
    const editor = composerEditorRef.current;
    if (editor) {
      editor.focus(COMPOSER_CARET_END);
      return;
    }
    const node = textareaRef.current;
    if (!node) return;
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
  }, []);

  const appendDictatedText = useCallback(
    (text: string) => {
      const separator = messageRef.current.trim() ? VOICE_TRANSCRIPT_SEPARATOR : '';
      appendComposerMessage(separator + text);
    },
    [appendComposerMessage],
  );

  const handleDictationInsert = useCallback(
    (text: string) => {
      appendDictatedText(text);
      setTimeout(focusComposerEnd, FOCUS_AFTER_TRANSCRIPT_MS);
    },
    [appendDictatedText, focusComposerEnd],
  );

  const dictationSendRef = useRef<RequestAuthority | null>(null);
  const handleDictationSend = useCallback(
    (text: string, owner: RequestAuthority) => {
      dictationSendRef.current = owner;
      appendDictatedText(text);
    },
    [appendDictatedText],
  );

  const dictation = useDictation({
    scope: JSON.stringify([
      conversationId,
      newChatProjectId,
      composerSelectedModelId,
      localSelection,
    ]),
    isAvailable: () => {
      if (useLocalModelSelection.getState().selected !== null) return false;
      const selectedMode = getProviderModeForModel(useModelStore.getState().selectedModelId);
      if (selectedMode === 'Local' || selectedMode === 'DirectByok') return false;
      if (!conversationId) return true;
      const chat = useChatStore.getState();
      const conversation = chat.conversations.find((entry) => entry.id === conversationId);
      if (!conversation) return false;
      const messages = chat.messagesByConversation[conversationId] ?? [];
      const mode = getConversationProviderMode(conversation, messages);
      return (
        mode !== 'Local' &&
        mode !== 'DirectByok' &&
        !conversationHoldsLocalTurns(messages) &&
        !messages.some(
          (entry) =>
            entry.metadata?.privacyMode === 'byok' ||
            entry.metadata?.providerMode === 'Local' ||
            entry.metadata?.providerMode === 'DirectByok',
        )
      );
    },
    onInsert: handleDictationInsert,
    onSend: handleDictationSend,
  });

  const startDictation = dictation.start;
  const stopDictation = dictation.stop;
  const dictationActive = dictation.isActive;
  const canUseVoice = useCapability('canUseVoice');
  const enterVoiceMode = useCallback(() => {
    onEnterVoiceMode?.();
  }, [onEnterVoiceMode]);

  const desktopHost = useDesktopHost();
  const [localFolderPickerOpen, setLocalFolderPickerOpen] = useState(false);
  const [localCommandOpen, setLocalCommandOpen] = useState(false);
  const [browserToolsOpen, setBrowserToolsOpen] = useState(false);
  useEffect(() => {
    if (desktopHost === null) return undefined;
    return onLocalFolderAttachRequest(() => {
      if (attachmentsUnavailable) {
        setLocalNotice(LOCAL_FOLDER_ATTACH_UNAVAILABLE_NOTICE);
        return;
      }
      setLocalFolderPickerOpen(true);
    });
  }, [attachmentsUnavailable, desktopHost]);
  useDesktopVoiceHotkey(() => {
    if (dictation.isActive) dictation.stop();
    else startDictation();
  });
  useDesktopWindowHidden(() => {
    if (!isQuickAskPath(window.location.pathname)) return;
    dictation.interrupt(QUICK_ASK_HIDDEN_DICTATION_NOTE);
  }, dictation.status === DICTATION_STATUS.recording);

  const takeIdleFocus = useCallback(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia(COMPOSER_AUTOFOCUS_MEDIA_QUERY).matches) return;
    const active = document.activeElement;
    if (active && active !== document.body) {
      if (active.closest('[role="dialog"], [role="menu"]')) return;
      const tag = active.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (active as HTMLElement).isContentEditable)
        return;
    }
    markAutomaticFocus(composerCardRef.current);
    focusComposer();
  }, [focusComposer]);

  useEffect(() => {
    if (suppressAutoFocus) return;
    takeIdleFocus();
  }, [suppressAutoFocus, takeIdleFocus]);

  const asked = Boolean(question);
  const {
    yielded,
    takeBack,
    composition: boxComposition,
  } = useBoxYieldsToQuestion(asked, Boolean(message.trim()) || attachments.length > 0);
  const boxHidden = yielded && !dictation.isActive;
  const boxWasHiddenRef = useRef(false);
  const wasAskedRef = useRef(asked);
  const writingOnRef = useRef(false);
  const handleQuestionKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const onQuestion = (event.target as HTMLElement).matches(DOCKED_APPROVAL_SELECTOR);
      if (!onQuestion || !writesOn(event.nativeEvent)) return;
      event.preventDefault();
      event.stopPropagation();
      writingOnRef.current = true;
      appendComposerMessage(event.key);
      takeBack();
    },
    [appendComposerMessage, takeBack],
  );
  useEffect(() => {
    if (!writingOnRef.current || boxHidden) return;
    writingOnRef.current = false;
    focusComposerEnd();
  }, [attachments.length, boxHidden, focusComposerEnd, message]);
  useEffect(() => {
    const setAside = wasAskedRef.current && !asked && awaitingApproval;
    wasAskedRef.current = asked;
    if (!setAside) return undefined;
    takeDockedApprovalFocus();
    // The menu that held this choice gives the keyboard back once more after it closes.
    const timer = setTimeout(focusComposerEnd, 0);
    return () => clearTimeout(timer);
  }, [asked, awaitingApproval, focusComposerEnd]);
  useEffect(() => {
    if (boxHidden) {
      const active = document.activeElement;
      if (!active || active === document.body || composerCardRef.current?.contains(active)) {
        document.querySelector<HTMLElement>(DOCKED_APPROVAL_SELECTOR)?.focus({
          preventScroll: true,
        });
      }
    } else if (boxWasHiddenRef.current && !asked && takeDockedApprovalFocus()) {
      takeIdleFocus();
    }
    boxWasHiddenRef.current = boxHidden;
  }, [asked, boxHidden, takeIdleFocus]);

  const wasTurnActiveRef = useRef(isTurnActive);
  useEffect(() => {
    const wasTurnActive = wasTurnActiveRef.current;
    wasTurnActiveRef.current = isTurnActive;
    if (wasTurnActive && !isTurnActive) takeIdleFocus();
  }, [isTurnActive, takeIdleFocus]);

  const handlePress = useCallback(
    (press: ComposerPress, act: () => void) => {
      const now = performance.now();
      if (pressBurst && pressBurst.press !== press && now - pressBurst.at < PRESS_BURST_MS) {
        pressBurst.at = now;
        return;
      }
      const isTurnPress = press === 'send' || press === 'queue' || press === 'stop';
      pressBurst = isTurnPress ? { press, at: now } : null;
      act();
      if (isTurnPress) setTimeout(takeIdleFocus, FOCUS_AFTER_COMMIT_MS);
    },
    [takeIdleFocus],
  );

  const clearComposerState = useCallback(() => {
    messageRef.current = '';
    setMessage('');
    setComposerExpanded(false);
    holdUploadCancelNotice(false);
    composerEditorRef.current?.clear();
    // A sent or cleared composer must not leave a stale parked
    // draft that reappears when the user returns to this conversation.
    clearDraftContent(conversationId);
    clearPersistedDraft(conversationId ?? null);
    if (conversationId && !isIncognito) markPendingDraftClear(conversationId);
    // The blocked send this composer was holding has now left, by a send or by
    // an explicit clear. Releasing it by fingerprint is what makes the handback
    // exactly-once: a different send parked behind it is untouched.
    const restoredFingerprint = restoredParkedSendRef.current;
    if (restoredFingerprint) {
      restoredParkedSendRef.current = null;
      clearParkedSend(restoredFingerprint);
    }
    clearAttachments();
    setComposerToggles({ selectedSkillName: null, taskRerun: null });
    setSelectedMcpContext(null);
    awaitedMediaModeRef.current = null;
    setLocalNotice(null);
    // A new draft gets its own secret warning.
    secretWarningAcknowledgedRef.current = false;
    // Aspect ratio and the chosen media model ride with the mode above: a user
    // shooting a sequence at 16:9 on a catalog-selected video model should stay
    // there, not have both snap back to defaults between sends. The mode pill's
    // × restores them.
    setShowCompatibleModels(false);

    if (textareaRef.current) {
      textareaRef.current.style.height = COMPOSER_AUTO_HEIGHT;
    }
  }, [
    clearAttachments,
    clearDraftContent,
    clearParkedSend,
    conversationId,
    isIncognito,
    setComposerToggles,
  ]);

  /**
   * A temporary chat has no history row to come back to, so walking away from
   * it and destroying it are the same act. This is the one that says so first
   * and then finishes the job: the server deletes the chat, and the transcript,
   * its drafts and its send options leave the store with it.
   */
  const handleEndTemporaryChat = useCallback(() => {
    confirmEndTemporaryChat({
      ...TEMPORARY_CHAT_END_CONFIRMATION,
      onConfirm: async () => {
        const ended = activeConversationId;
        if (ended && !(await onEndTemporaryChat?.(ended))) {
          setLocalNotice('This temporary chat could not be ended. Try again.');
          return;
        }
        clearComposerState();
        setPendingTemporaryChat(null);
        if (ended) deleteConversationFromStore(ended);
        router.push('/chat');
      },
    });
  }, [
    activeConversationId,
    clearComposerState,
    confirmEndTemporaryChat,
    deleteConversationFromStore,
    onEndTemporaryChat,
    router,
    setPendingTemporaryChat,
  ]);

  useEffect(() => {
    if (!isFreeTrial || !researchEnabled) return;
    setComposerToggles({ researchEnabled: false });
  }, [isFreeTrial, researchEnabled, setComposerToggles]);

  useEffect(() => {
    if (clearSignal === undefined || clearSignal === lastClearSignalRef.current) return;
    lastClearSignalRef.current = clearSignal;
    clearComposerState();
    if (!suppressAutoFocus) takeIdleFocus();
  }, [clearComposerState, clearSignal, suppressAutoFocus, takeIdleFocus]);

  /**
   * Whether the current mode takes this file at all. Image mode, video mode and
   * a text-only free model take pictures or nothing, so a long paste that would
   * become a text file is left as text instead of being refused.
   */
  const modeAdmitsFile = useCallback(
    (file: File): boolean => {
      if (videoMode) return videoInputLimit > 0 && isVideoInputImage(file);
      if (imageMode) return isChatImageMimeType(file.type);
      if (restrictedFreeChat) return promotionalVisionChat && isChatImageMimeType(file.type);
      return !councilArmed;
    },
    [
      councilArmed,
      imageMode,
      promotionalVisionChat,
      restrictedFreeChat,
      videoInputLimit,
      videoMode,
    ],
  );

  const addChatAttachments = useCallback(
    (files: File[]): Promise<File[]> => {
      if (files.length === 0) return Promise.resolve([]);
      if (videoMode && videoInputLimit === 0) {
        setLocalNotice(
          plural('counts.videoModeAttachments', files.length, {
            one: 'Video generation works from your prompt only. Attached files are not sent to the video model. Leave video mode first if you want to send this file to the chat model.',
            other:
              'Video generation works from your prompt only. Attached files are not sent to the video model. Leave video mode first if you want to send these files to the chat model.',
          }),
        );
        return Promise.resolve([]);
      }
      if (videoMode) {
        const images = files.filter(modeAdmitsFile);
        if (images.length === 0) {
          setLocalNotice(
            'Video takes PNG, JPEG or WebP images only. Leave video mode to send this file to the chat model.',
          );
          return Promise.resolve([]);
        }
        const accepted = images.slice(0, Math.max(0, videoInputLimit - attachments.length));
        setLocalNotice(
          accepted.length < files.length
            ? `Video takes up to ${videoInputLimit} PNG, JPEG or WebP images, so only ${accepted.length} of ${files.length} were attached.`
            : null,
        );
        return accepted.length > 0 ? admitFiles(accepted) : Promise.resolve([]);
      }
      if (imageMode) {
        const images = files.filter(modeAdmitsFile);
        if (images.length === 0) {
          setLocalNotice(
            'Image mode takes images only. Attach a picture to edit it, or leave image mode to send this file to the chat model.',
          );
          return Promise.resolve([]);
        }
        setLocalNotice(
          images.length < files.length
            ? 'Only the images were attached. Image mode edits pictures, so the other files were left out.'
            : null,
        );
        return admitFiles(images);
      }
      if (restrictedFreeChat) {
        if (!promotionalVisionChat) {
          setLocalNotice('This free model accepts text only. Choose Free Auto to attach files.');
          return Promise.resolve([]);
        }
        const images = files.filter(modeAdmitsFile);
        if (images.length === 0) {
          setLocalNotice(
            'This free model accepts images, but not this file type. Choose Free Auto for other files.',
          );
          return Promise.resolve([]);
        }
        setLocalNotice(
          images.length < files.length
            ? 'Only images were attached. This free model cannot read the other file types.'
            : null,
        );
        return admitFiles(images);
      }
      setLocalNotice(null);
      return admitFiles(files);
    },
    [
      admitFiles,
      attachments.length,
      imageMode,
      modeAdmitsFile,
      plural,
      restrictedFreeChat,
      promotionalVisionChat,
      videoInputLimit,
      videoMode,
    ],
  );

  const handleFileDrop = useCallback(
    (files: File[]) => addChatAttachments(files),
    [addChatAttachments],
  );

  /**
   * The host reads the clipboard only on this click. A page cannot ask the
   * shell for it on its own, and the shell asks the user for the clipboard
   * permission the first time, so nothing is read in the background.
   */
  const addClipboardAttachmentsRef = useRef(addChatAttachments);
  addClipboardAttachmentsRef.current = addChatAttachments;
  const handleAttachClipboard = useCallback(async () => {
    setShowOverflowMenu(false);
    const operation = beginClipboardRead();
    try {
      const snapshot = await readHostClipboard();
      if (!operation.isCurrent()) return;
      const files = clipboardAttachments(snapshot, Date.now());
      if (files.length === 0) {
        setLocalNotice('Your clipboard is empty, so there was nothing to attach.');
        return;
      }
      addClipboardAttachmentsRef.current(files);
      if (snapshot.text && snapshot.textTruncated) {
        setLocalNotice(
          'The clipboard text was too long, so only the first part was attached. Attach the original file to include all of it.',
        );
      }
    } catch (cause) {
      if (!operation.isCurrent()) return;
      setLocalNotice(
        cause instanceof DesktopRuntimeError
          ? `The clipboard was not attached. ${toUserMessage(cause, 'The desktop could not read it.')}`
          : 'The clipboard could not be read.',
      );
    } finally {
      operation.finish();
    }
  }, [beginClipboardRead]);

  // A capture, a clipboard read and a picture's metadata removal land their file after an
  // await; an Enter pressed meanwhile would send without it. The send waits instead.
  const attachmentPreparing = readingClipboard || preparingAttachments;

  const attachmentNames = useMemo(() => attachments.map((file) => file.name), [attachments]);

  const holdPaste = useCallback(
    (text: string) => {
      if (text.length > 0) setHeldPaste({ text, owner: conversationId });
    },
    [conversationId],
  );

  /**
   * Puts pasted text into the message only when all of it fits, and keeps it
   * whole otherwise, because both arms enforce the limit by losing text: the
   * textarea drops whatever runs past it and the editor refuses the whole
   * insert. `at` is where the paste happened, the caret as it is now, or the
   * end of the message.
   */
  const putBackPastedText = useCallback(
    (text: string, at: PasteSelection | 'caret' | 'end') => {
      if (text.length === 0) return;
      const base = messageRef.current;
      const editor = composerEditorRef.current;
      if (editor) {
        if (base.length + text.length > COMPOSER_MAX_CHARS) {
          holdPaste(text);
          return;
        }
        if (at === 'end') editor.appendText(text);
        else editor.insertText(text);
        return;
      }
      const node = textareaRef.current;
      const where =
        at === 'end'
          ? { start: base.length, end: base.length }
          : at === 'caret'
            ? {
                start: node?.selectionStart ?? base.length,
                end: node?.selectionEnd ?? base.length,
              }
            : at;
      const start = Math.min(where.start, base.length);
      const end = Math.min(Math.max(where.end, start), base.length);
      const next = `${base.slice(0, start)}${text}${base.slice(end)}`;
      if (next.length > COMPOSER_MAX_CHARS) {
        holdPaste(text);
        return;
      }
      writeComposerMessage(next);
    },
    [holdPaste, writeComposerMessage],
  );

  /**
   * A long paste turning into a file is a reasonable default and a surprising
   * one: the composer emptied and a chip appeared, with Remove as the only
   * affordance and nothing saying what had happened. Say it, and keep the text
   * so the choice is reversible.
   *
   * The editor arm cannot hand over the clipboard; ProseMirror owns the event
   * and reports only the decision; but the attachment IS the pasted text, so
   * the undo copy is recovered from the file itself.
   *
   * Returns false when the mode takes no text file, so the paste lands in the
   * message box as text. When the draft has no room for the file the text goes
   * back where it was pasted, with no refusal on record, since nothing is
   * missing from the message; and a draft sent or cleared while the file
   * waited gets nothing back.
   */
  const applyComposerPasteDecision = useCallback(
    (
      decision: ComposerAttachmentPasteDecision,
      plainText?: string,
      selection?: PasteSelection,
    ): boolean => {
      if (decision.kind === 'files') {
        void addChatAttachments(decision.files);
        return true;
      }
      const { file } = decision;
      if (!modeAdmitsFile(file)) return false;
      setLocalNotice(null);
      const text = plainText !== undefined ? Promise.resolve(plainText) : readPastedText(file);
      void Promise.all([admitRecoverableFile(file), text]).then(([outcome, pasted]) => {
        if (outcome === 'taken') setPastedTextUndo({ file, text: pasted });
        else if (outcome === 'refused') putBackPastedText(pasted, selection ?? 'caret');
      });
      return true;
    },
    [addChatAttachments, admitRecoverableFile, modeAdmitsFile, putBackPastedText],
  );

  const handlePaste = useCallback(
    (e: React.ClipboardEvent<HTMLElement>) => {
      if (disabled) return;
      const plain = e.clipboardData.getData('text/plain');
      const node = e.currentTarget instanceof HTMLTextAreaElement ? e.currentTarget : null;
      const base = messageRef.current;
      const start = node?.selectionStart ?? base.length;
      const end = node?.selectionEnd ?? start;
      // The paste decision itself is shared, so the same
      // clipboard produces the same attachment on web, the unified composer and
      // the extension. `text` leaves the event alone so ordinary text still
      // inserts as text.
      if (!trialExhausted) {
        const decision = decideComposerPaste(e.clipboardData, {
          existingFileNames: attachmentNames,
        });
        if (
          decision.kind !== 'text' &&
          applyComposerPasteDecision(decision, plain, { start, end })
        ) {
          e.preventDefault();
          return;
        }
      }
      const fenced = trialExhausted ? null : pastedCodeFence(e.clipboardData);
      const leading = fenced && start > 0 && !base.slice(0, start).endsWith('\n') ? '\n' : '';
      const inserted = fenced ? `${leading}${fenced.text}` : plain;
      if (base.length - (end - start) + inserted.length > COMPOSER_MAX_CHARS) {
        e.preventDefault();
        holdPaste(plain);
        return;
      }
      if (!fenced) return;
      e.preventDefault();
      writeComposerMessage(`${base.slice(0, start)}${inserted}${base.slice(end)}`);
      setPastedCodeUndo({ fenced: inserted, raw: plain });
    },
    [
      applyComposerPasteDecision,
      attachmentNames,
      disabled,
      holdPaste,
      trialExhausted,
      writeComposerMessage,
    ],
  );

  const handleQuestionPaste = useCallback(
    (event: React.ClipboardEvent<HTMLDivElement>) => {
      writingOnRef.current = true;
      handlePaste(event);
      if (disabled || event.defaultPrevented) return;
      event.preventDefault();
      appendComposerMessage(event.clipboardData.getData('text/plain'));
    },
    [appendComposerMessage, disabled, handlePaste],
  );

  const handleEditorPasteDecision = useCallback(
    (decision: ComposerAttachmentPasteDecision): boolean => {
      if (disabled || trialExhausted) return false;
      return applyComposerPasteDecision(decision);
    },
    [applyComposerPasteDecision, disabled, trialExhausted],
  );

  const visibleHeldPaste = heldPaste && heldPaste.owner === conversationId ? heldPaste.text : null;
  const heldPasteAttachable = useMemo(
    () =>
      visibleHeldPaste !== null &&
      modeAdmitsFile(new File([], 'held-paste.txt', { type: 'text/plain' })),
    [modeAdmitsFile, visibleHeldPaste],
  );
  const attachHeldPaste = useCallback(() => {
    if (visibleHeldPaste === null) return;
    const text = visibleHeldPaste;
    const file = largePasteToFile(text, { threshold: 0, existingFileNames: attachmentNames });
    if (!file || !modeAdmitsFile(file)) return;
    // The text stays held until the file is in, so a refusal records nothing
    // against the message and only says why.
    void admitRecoverableFile(file).then((outcome) => {
      if (outcome === 'taken') {
        setHeldPaste((current) => (current?.text === text ? null : current));
        setPastedTextUndo({ file, text });
        return;
      }
      if (outcome === 'refused') {
        setLocalNotice(
          tChat('composerPaste.noRoom', {
            defaultValue: 'This message has no room for another file. Remove one, then attach it.',
          }),
        );
      }
    });
  }, [admitRecoverableFile, attachmentNames, modeAdmitsFile, tChat, visibleHeldPaste]);

  const handleEditorPasteCode = useCallback((paste: ComposerCodePaste) => {
    setPastedCodeUndo({ fenced: paste.text, raw: paste.text.split('\n').slice(1, -1).join('\n') });
  }, []);

  const handleEditorDropFiles = useCallback(
    (files: readonly File[]) => {
      handleFileDrop([...files]);
    },
    [handleFileDrop],
  );

  // Handle droppedFiles prop · same derived-state-from-props pattern as prefillText.
  // When the parent passes files dropped onto the message area, feed them into the
  // attachment hook and notify the parent so it can clear the pending state.
  // This is an effect, not a render-time state update: render-phase updates can
  // loop under concurrent React and produced act warnings in every unit test.
  const lastDroppedFilesRef = useRef<File[] | null>(null);
  useEffect(() => {
    if (
      !droppedFiles ||
      droppedFiles.length === 0 ||
      droppedFiles === lastDroppedFilesRef.current
    ) {
      return;
    }
    lastDroppedFilesRef.current = droppedFiles;
    handleFileDrop(droppedFiles);
    onDroppedFilesConsumed?.();
    setSendPendingFlag(false);
  }, [droppedFiles, handleFileDrop, onDroppedFilesConsumed]);

  // Auto-resize textarea. This and the two measurements below are layout
  // effects: as passive effects their state updates rendered this large
  // component again concurrently, and a keystroke landing in that render had
  // its controlled value restored to the previous text (the burst lost the
  // character typed as the draft first wrapped).
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    // On a narrow first paint the empty-state flex layout can temporarily make
    // an `auto`-height textarea report the 240px container ceiling as its
    // scrollHeight. Once the user types, the next measurement corrects itself,
    // but the initial mobile composer has already consumed most of the screen.
    // Empty content never needs measurement, so keep its stable one-line height
    // and reserve scrollHeight reads for real text.
    if (composerExpanded) {
      textarea.style.height = '';
      return;
    }
    const resting = composerRestingHeightPx(Boolean(emptyState));
    if (message.length === 0) {
      textarea.style.height = `${resting}px`;
      return;
    }
    textarea.style.height = COMPOSER_AUTO_HEIGHT;
    const newHeight = Math.min(Math.max(textarea.scrollHeight, resting), COMPOSER_MAX_HEIGHT_PX);
    textarea.style.height = `${newHeight}px`;
  }, [message, emptyState, composerExpanded]);

  useLayoutEffect(() => {
    if (composerExpanded) return;
    if (!message.trim()) {
      setComposerExpandable(false);
      return;
    }
    const field =
      textareaRef.current ??
      composerRowRef.current?.querySelector<HTMLElement>(COMPOSER_EDITOR_CONTENT_SELECTOR);
    if (!field) return;
    setComposerExpandable(field.scrollHeight > COMPOSER_EXPANDABLE_HEIGHT_PX);
  }, [message, emptyState, composerExpanded]);

  useEffect(() => {
    const card = composerCardRef.current;
    const field = composerRowRef.current;
    if (!card || !field || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const cardWidth = card.getBoundingClientRect().width;
      const fieldWidth = field.getBoundingClientRect().width;
      setComposerNarrow((narrow) => {
        if (narrow) {
          const stackedAt = narrowStackedAtRef.current;
          if (stackedAt !== null && cardWidth > stackedAt) {
            narrowStackedAtRef.current = null;
            return false;
          }
          return true;
        }
        if (fieldWidth > 0 && fieldWidth < COMPOSER_MIN_INLINE_FIELD_PX) {
          narrowStackedAtRef.current = cardWidth;
          return true;
        }
        return false;
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(card);
    observer.observe(field);
    return () => observer.disconnect();
  }, []);

  // The widened field would hold on one line what wrapped in the narrow one, so
  // the stacked layout is left only when the draft is cleared, never re-measured.
  useLayoutEffect(() => {
    if (!message.trim()) {
      setComposerWrapsLines(false);
      return;
    }
    if (composerWrapsLines || composerExpanded) return;
    const field =
      textareaRef.current ??
      composerRowRef.current?.querySelector<HTMLElement>(COMPOSER_EDITOR_CONTENT_SELECTOR);
    if (!field) return;
    const oneLine = composerRestingHeightPx(Boolean(emptyState));
    if (field.scrollHeight > oneLine * COMPOSER_STACKED_LINE_RATIO) setComposerWrapsLines(true);
  }, [message, emptyState, composerExpanded, composerWrapsLines]);

  // Close popover on outside click or Escape
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      // The "+" menu is portaled to document.body, so "inside" means inside
      // the trigger wrapper OR inside the menu content.
      const insideOverflow =
        overflowRef.current?.contains(target) || overflowMenuRef.current?.contains(target);
      if (!insideOverflow) {
        setShowOverflowMenu(false);
      }
      if (mentionsRef.current && !mentionsRef.current.contains(e.target as Node)) {
        setShowMentions(false);
      }
      const insideProjectPicker =
        projectPickerRef.current?.contains(target) ||
        projectPickerMenuRef.current?.contains(target);
      if (projectPickerRef.current && !insideProjectPicker) {
        setShowProjectPicker(false);
      }
    }
    // The composer textarea's onKeyDown only fires while the textarea has focus; once the
    // "+" menu opens, focus moves into the popover, so Escape must be handled at the
    // document level to close the menu (otherwise it stays open until an outside click).
    function handleEscapeKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      setShowOverflowMenu(false);
      setShowMentions(false);
      setShowProjectPicker(false);
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscapeKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscapeKey);
    };
  }, []);

  const handleResearchToggle = useCallback(() => {
    setComposerToggles({ researchEnabled: !researchEnabled });
  }, [researchEnabled, setComposerToggles]);

  const handleCouncilToggle = useCallback(() => {
    setComposerToggles({ councilEnabled: !councilArmed });
    if (!councilArmed) setSelectedMcpContext(null);
  }, [councilArmed, setComposerToggles]);

  const handleCodeExecutionToggle = useCallback(() => {
    setComposerToggles({ codeExecutionEnabled: !codeExecutionEnabled });
  }, [codeExecutionEnabled, setComposerToggles]);

  const handleSelectOfficeOutput = useCallback(
    (format: ChatOutputFormat | null) => {
      setComposerToggles({ officeCreationEnabled: format !== null, officeOutputFormat: format });
    },
    [setComposerToggles],
  );

  const handleMemoryToggle = useCallback(() => {
    setMemoryEnabledForChat(!memoryEnabledForChat);
  }, [memoryEnabledForChat, setMemoryEnabledForChat]);

  const closeMenu = useCallback(() => {
    setShowOverflowMenu(false);
  }, []);
  const closeStylePanel = useCallback(() => setShowStylePanel(false), []);
  const requestCouncilUpgrade = useCallback(() => {
    closeMenu();
    const upgrade = planCapabilityUpgradeRequest('council');
    onUpgradeRequest?.(upgrade.target, upgrade.context);
  }, [closeMenu, onUpgradeRequest]);

  const handleCreateImageFromMenu = useCallback(() => {
    closeMenu();
    const awaited = awaitedMediaModeRef.current === 'image';
    awaitedMediaModeRef.current = null;
    if (!billingPolicyReady) {
      if (billingPolicyError && awaited) {
        setLocalNotice(PLAN_UNVERIFIED_NOTICE);
        return;
      }
      awaitedMediaModeRef.current = 'image';
      if (billingPolicyError) {
        setLocalNotice(PLAN_RETRYING_NOTICE);
        void refreshBillingPolicy();
      } else {
        setLocalNotice(PLAN_CHECKING_NOTICE);
      }
      return;
    }
    if (imageAccess.label === 'unknown') {
      setLocalNotice('Free image availability could not be checked. Please retry.');
      retryPromotionalMedia();
      return;
    }
    if (!mediaModelsReady) {
      setLocalNotice(
        mediaAvailabilityStatus === 'error'
          ? (mediaAvailabilityError ?? 'Could not check image model availability.')
          : IMAGE_CHECKING_NOTICE,
      );
      if (mediaAvailabilityStatus === 'error') retryMediaAvailability();
      else awaitedMediaModeRef.current = 'image';
      if (promotionalMediaStatus === 'error') retryPromotionalMedia();
      return;
    }
    if (availableImageModels.length === 0) {
      setLocalNotice(
        mediaModelsSettled
          ? 'This deployment is not ready for image generation.'
          : IMAGE_CHECKING_NOTICE,
      );
      if (!mediaModelsSettled) awaitedMediaModeRef.current = 'image';
      return;
    }
    if (imageDecision?.reason && imageDecision.reason !== 'requires_upgrade') {
      setLocalNotice(describeCapabilityDenial(imageDecision.reason).message);
      return;
    }
    if (imageAccess.label === 'upgrade') {
      if (freeMediaOfferChecking) {
        awaitedMediaModeRef.current = 'image';
        setLocalNotice(IMAGE_CHECKING_NOTICE);
        return;
      }
      const reason = isFreeTrial ? null : (imageDecision?.reason ?? null);
      if (reason && reason !== 'requires_upgrade') {
        setLocalNotice(describeCapabilityDenial(reason).message);
      } else {
        const upgrade = planCapabilityUpgradeRequest('image_generation');
        onUpgradeRequest?.(upgrade.target, upgrade.context);
      }
      return;
    }
    setLocalNotice(withoutCheckNotice);
    setImageMode(true);
    setTimeout(awaited ? takeIdleFocus : focusComposer, FOCUS_AFTER_COMMIT_MS);
  }, [
    closeMenu,
    billingPolicyReady,
    billingPolicyError,
    refreshBillingPolicy,
    mediaModelsReady,
    mediaAvailabilityStatus,
    promotionalMediaStatus,
    mediaAvailabilityError,
    retryMediaAvailability,
    retryPromotionalMedia,
    availableImageModels,
    mediaModelsSettled,
    imageAccess.label,
    freeMediaOfferChecking,
    isFreeTrial,
    imageDecision,
    onUpgradeRequest,
    setImageMode,
    focusComposer,
    takeIdleFocus,
  ]);

  const handleCreateVideoFromMenu = useCallback(() => {
    closeMenu();
    const awaited = awaitedMediaModeRef.current === 'video';
    awaitedMediaModeRef.current = null;
    if (!billingPolicyReady) {
      if (billingPolicyError && awaited) {
        setLocalNotice(PLAN_UNVERIFIED_NOTICE);
        return;
      }
      awaitedMediaModeRef.current = 'video';
      if (billingPolicyError) {
        setLocalNotice(PLAN_RETRYING_NOTICE);
        void refreshBillingPolicy();
      } else {
        setLocalNotice(PLAN_CHECKING_NOTICE);
      }
      return;
    }
    if (videoAccess.label === 'unknown') {
      setLocalNotice('Free video availability could not be checked. Please retry.');
      retryPromotionalMedia();
      return;
    }
    if (!mediaModelsReady) {
      setLocalNotice(
        mediaAvailabilityStatus === 'error'
          ? (mediaAvailabilityError ?? 'Could not check video model availability.')
          : VIDEO_CHECKING_NOTICE,
      );
      if (mediaAvailabilityStatus === 'error') retryMediaAvailability();
      else awaitedMediaModeRef.current = 'video';
      if (promotionalMediaStatus === 'error') retryPromotionalMedia();
      return;
    }
    if (availableVideoModels.length === 0) {
      setLocalNotice(
        mediaModelsSettled
          ? 'This deployment is not ready for video generation.'
          : VIDEO_CHECKING_NOTICE,
      );
      if (!mediaModelsSettled) awaitedMediaModeRef.current = 'video';
      return;
    }
    if (videoDecision?.reason && videoDecision.reason !== 'requires_upgrade') {
      setLocalNotice(describeCapabilityDenial(videoDecision.reason).message);
      return;
    }
    if (videoAccess.label === 'upgrade') {
      if (freeMediaOfferChecking) {
        awaitedMediaModeRef.current = 'video';
        setLocalNotice(VIDEO_CHECKING_NOTICE);
        return;
      }
      const reason = isFreeTrial ? null : (videoDecision?.reason ?? null);
      if (reason && reason !== 'requires_upgrade') {
        setLocalNotice(describeCapabilityDenial(reason).message);
      } else {
        const upgrade = planCapabilityUpgradeRequest('video_generation');
        onUpgradeRequest?.(upgrade.target, upgrade.context);
      }
      return;
    }
    setLocalNotice(withoutCheckNotice);
    setVideoMode(true);
    setTimeout(awaited ? takeIdleFocus : focusComposer, FOCUS_AFTER_COMMIT_MS);
  }, [
    closeMenu,
    billingPolicyReady,
    billingPolicyError,
    refreshBillingPolicy,
    mediaModelsReady,
    mediaAvailabilityStatus,
    promotionalMediaStatus,
    mediaAvailabilityError,
    retryMediaAvailability,
    retryPromotionalMedia,
    availableVideoModels,
    mediaModelsSettled,
    videoAccess.label,
    freeMediaOfferChecking,
    isFreeTrial,
    videoDecision,
    onUpgradeRequest,
    setVideoMode,
    focusComposer,
    takeIdleFocus,
  ]);

  // Create image and Create video can be pressed before the plan and the models are known. The
  // press is answered once they are.
  useEffect(() => {
    if (awaitedMediaModeRef.current === 'image') handleCreateImageFromMenu();
  }, [handleCreateImageFromMenu]);
  useEffect(() => {
    if (awaitedMediaModeRef.current === 'video') handleCreateVideoFromMenu();
  }, [handleCreateVideoFromMenu]);
  useEffect(() => {
    if (!billingPolicyError) return;
    setLocalNotice((notice) => (notice === PLAN_RETRYING_NOTICE ? PLAN_UNVERIFIED_NOTICE : notice));
  }, [billingPolicyError]);
  useEffect(() => {
    if (billingPolicyReady && awaitedMediaModeRef.current === null) {
      setLocalNotice(withoutCheckNotice);
    }
  }, [billingPolicyReady]);
  useEffect(
    () => () => {
      awaitedMediaModeRef.current = null;
      setLocalNotice(withoutCheckNotice);
    },
    [conversationId],
  );

  const videoChipModel =
    !selectedVideoIsPromotional && videoInputLimitFor(videoModelId) > 0
      ? (availableVideoModels.find((model) => model.id === videoModelId) ?? null)
      : videoInputCapableModel;
  const videoChipOffered =
    !mediaModeActive &&
    hostCanGenerateVideo &&
    billingPolicyReady &&
    mediaModelsReady &&
    videoAccess.label === 'included' &&
    !freeQuotaMediaSelected &&
    videoChipModel !== null &&
    attachments.length > 0 &&
    attachments.length <= videoInputLimitFor(videoChipModel.id) &&
    attachments.every(isVideoInputImage);

  const handleMakeVideoFromAttachments = useCallback(() => {
    if (!videoChipModel) return;
    setVideoModelId(videoChipModel.id);
    setVideoInputKind('first_frame');
    setVideoMode(true);
    setTimeout(focusComposer, FOCUS_AFTER_COMMIT_MS);
  }, [videoChipModel, setVideoMode, focusComposer]);

  const activePickerProject = projectPicker
    ? (projectPicker.projects.find((p) => p.id === projectPicker.activeProjectId) ?? null)
    : null;
  // The folder half of the chip label only exists on working-directory surfaces;
  // on web the cowork folder store is never populated through this control.
  const pickerFolderName = canUseAgiWork && canUseWorkingDirectory ? folderName : null;
  const pickerHasSelection = Boolean(activePickerProject || pickerFolderName);
  const pickerPlaceholder = canUseAgiWork ? 'Project or folder' : 'Project';
  const pickerLabel = activePickerProject?.name ?? pickerFolderName ?? pickerPlaceholder;
  const activeTaskRerun = canUseAgiWork && !imageMode && !videoMode ? taskRerun : null;
  const sendWorkMode = activeTaskRerun ? AGI_WORK_MODE : CLOUD_WORK_MODE_AUTO;
  const filteredPickerProjects = projectPicker
    ? projectPicker.projects.filter((p) =>
        p.name.toLowerCase().includes(projectQuery.trim().toLowerCase()),
      )
    : [];

  const closeProjectPicker = useCallback(() => {
    setShowProjectPicker(false);
    setProjectQuery('');
  }, []);

  const handlePickProject = useCallback(
    (projectId: string) => {
      projectPicker?.onSelectProject(projectId);
      // A chat is scoped to a project OR a local folder, never both.
      clearFolder();
      closeProjectPicker();
    },
    [projectPicker, clearFolder, closeProjectPicker],
  );

  const handleClearPickerSelection = useCallback(() => {
    projectPicker?.onSelectProject(null);
    clearFolder();
  }, [projectPicker, clearFolder]);

  const handlePickFolderFromPicker = useCallback(() => {
    closeProjectPicker();
    void pickFolder().then(() => {
      // Only displace the project selection when a folder was actually chosen
      // (pickFolder resolves without setting state if the user cancels).
      if (useCoworkFolderStore.getState().folderName) {
        projectPicker?.onSelectProject(null);
      }
    });
  }, [closeProjectPicker, pickFolder, projectPicker]);

  const syncSlashMenu = useCallback((value: string) => {
    if (isSlashCommandDraft(value)) {
      setShowSlashMenu(true);
      setSlashQuery(slashCommandQuery(value));
      return true;
    }
    setShowSlashMenu(false);
    return false;
  }, []);

  /** The box of a saved chat holds these words now, so they are what its draft is saved as. */
  const syncDraft = useCallback(
    (words: string) => {
      if (!words.trim() || !conversationId || isIncognito) return;
      clearPendingDraftClear(conversationId);
      seenParkedDraftRef.current = words;
      setDraftContent(words, conversationId);
    },
    [conversationId, isIncognito, setDraftContent],
  );

  const handleUserDraftEdit = useCallback(
    (value: string) => {
      const restoredFingerprint = restoredParkedSendRef.current;
      if (restoredFingerprint && value !== messageRef.current) {
        restoredParkedSendRef.current = null;
        clearParkedSend(restoredFingerprint);
      }
      if (!value.trim() && messageRef.current.trim()) {
        clearDraftContent(conversationId);
        clearPersistedDraft(conversationId ?? null);
        if (conversationId && !isIncognito) markPendingDraftClear(conversationId);
      } else syncDraft(value);
      messageRef.current = value;
      setMessage(value);
      setLocalNotice((current) =>
        current === RESTORED_DRAFT_NOTICE ||
        current === RESTORED_BLOCKED_SEND_NOTICE ||
        current === UPLOAD_CANCELED_NOTICE
          ? null
          : current,
      );
    },
    [clearDraftContent, clearParkedSend, conversationId, isIncognito, syncDraft],
  );

  // Handle input change: detect @mention and /command.
  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const value = e.target.value;
      const cursorPos = e.target.selectionStart || 0;
      handleUserDraftEdit(value);

      if (syncSlashMenu(value)) {
        setShowMentions(false);
        return;
      }

      const mention = matchMentionQuery(value, cursorPos);
      if (mention) {
        setShowMentions(true);
        setMentionQuery(mention.query);
        setMentionStartIndex(mention.startIndex);
        setMentionIndex(MENTION_INDEX_FIRST);
        return;
      }
      setShowMentions(false);
    },
    [handleUserDraftEdit, syncSlashMenu],
  );

  /**
   * The editor arm's mirror. Mentions are owned by the suggestion plugin on
   * this arm; it is the only thing that knows where the caret is; so the
   * slash predicate is all that crosses here.
   */
  const handleComposerTextChange = useCallback(
    (value: string) => {
      handleUserDraftEdit(value);
      syncSlashMenu(value);
    },
    [handleUserDraftEdit, syncSlashMenu],
  );

  const mentionMatches = useCallback(
    (haystack: string) => {
      return haystack.toLowerCase().includes(mentionQuery.toLowerCase());
    },
    [mentionQuery],
  );

  const filteredSkills = useMemo(
    () =>
      availableSkills
        .filter((skill) => mentionMatches(skill.name) || mentionMatches(skill.description))
        .slice(0, 12),
    [availableSkills, mentionMatches],
  );

  const projectScopeSelectable = Boolean(projectPicker && !imageMode);

  const filteredMentionProjects = useMemo(
    () =>
      projectScopeSelectable && projectPicker
        ? projectPicker.projects.filter((project) => mentionMatches(project.name)).slice(0, 8)
        : [],
    [projectScopeSelectable, projectPicker, mentionMatches],
  );

  const filteredMentionConnectors = useMemo(
    () =>
      connectedConnectorOptions
        .filter((connector) => mentionMatches(connector.label))
        .slice(0, MENTION_CONNECTOR_LIMIT),
    [connectedConnectorOptions, mentionMatches],
  );

  const mentionFiles = useLibraryFiles(showMentions && !attachmentsUnavailable, mentionQuery);
  const mentionFileItems = attachmentsUnavailable ? NO_MENTION_FILES : mentionFiles.items;
  const mentionFolders = useMentionFolders(
    showMentions && desktopHost !== null && !attachmentsUnavailable,
    mentionQuery,
  );

  const mentionItems = useMemo(
    () => [
      ...filteredSkills.map((skill) => ({ kind: 'skill' as const, skill })),
      ...filteredMentionProjects.map((project) => ({ kind: 'project' as const, project })),
      ...filteredMentionConnectors.map((connector) => ({
        kind: 'connector' as const,
        connector,
      })),
      ...mentionFolders.map((folder) => ({ kind: 'folder' as const, folder })),
      ...mentionFileItems.map((file) => ({ kind: 'file' as const, file })),
    ],
    [
      filteredSkills,
      filteredMentionProjects,
      filteredMentionConnectors,
      mentionFolders,
      mentionFileItems,
    ],
  );

  const activeMentionIndex =
    mentionItems.length === 0 ? -1 : Math.min(mentionIndex, mentionItems.length - 1);

  const replaceMentionToken = useCallback(() => {
    // On the editor arm the suggestion plugin owns the range: it is the only
    // thing that knows where the query sits once paragraph breaks are in play.
    // It restores focus itself, at the caret the removal collapsed to;
    // focusComposer would drag the caret to the end of the document.
    const commit = mentionCommitRef.current;
    if (commit) {
      commit.removeQuery();
      mentionCommitRef.current = null;
      setShowMentions(false);
      return;
    }
    if (mentionStartIndex === -1) return;
    const before = message.substring(0, mentionStartIndex);
    const cursorPos = textareaRef.current?.selectionStart || message.length;
    const after = message.substring(cursorPos);
    // The `@query` is only a picker affordance and must not leak into the
    // user's prompt. Keep the text on either side while normalizing only the
    // whitespace at the removed token boundary.
    const left = before.replace(/[ \t]+$/, '');
    const right = after.replace(/^[ \t]+/, '');
    const newMessage = left && right ? `${left} ${right}` : left || right;
    const nextCursor = left ? left.length + (right ? 1 : 0) : 0;
    setMessage(newMessage);
    setShowMentions(false);
    setTimeout(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(nextCursor, nextCursor);
    }, 0);
  }, [message, mentionStartIndex]);

  const insertMentionReference = useCallback(
    (id: string, label: string) => {
      const commit = mentionCommitRef.current;
      if (commit) {
        commit.insertMention({ id, label });
        mentionCommitRef.current = null;
        setShowMentions(false);
        return;
      }
      if (mentionStartIndex === -1) return;
      const before = message.substring(0, mentionStartIndex);
      const cursorPos = textareaRef.current?.selectionStart || message.length;
      const after = message.substring(cursorPos).replace(/^[ \t]+/, '');
      const reference = `@${label} `;
      const nextCursor = before.length + reference.length;
      setMessage(`${before}${reference}${after}`);
      setShowMentions(false);
      setTimeout(() => {
        textareaRef.current?.focus();
        textareaRef.current?.setSelectionRange(nextCursor, nextCursor);
      }, 0);
    },
    [message, mentionStartIndex],
  );

  const enableSkillRequirements = useCallback(
    (skill: SkillItem) => {
      const needed = new Set(
        (skill.requiredTools ?? []).flatMap((tool) => {
          const toggle = SKILL_TOOL_TOGGLES[tool];
          return toggle ? [toggle] : [];
        }),
      );
      if (needed.has('officeCreationEnabled') && modelSupportsOfficeCreation) {
        setComposerToggles({ officeCreationEnabled: true });
      }
      if (needed.has('codeExecutionEnabled')) {
        setComposerToggles({ codeExecutionEnabled: true });
      }
    },
    [modelSupportsOfficeCreation, setComposerToggles],
  );

  const handleMentionSelect = useCallback(
    (skill: SkillItem) => {
      replaceMentionToken();
      setSelectedSkillName(skill.name);
      enableSkillRequirements(skill);
    },
    [replaceMentionToken, setSelectedSkillName, enableSkillRequirements],
  );

  const handleMentionProjectSelect = useCallback(
    (projectId: string) => {
      replaceMentionToken();
      projectPicker?.onSelectProject(projectId);
      clearFolder();
    },
    [replaceMentionToken, projectPicker, clearFolder],
  );

  const handleMentionConnectorSelect = useCallback(
    (connector: ComposerPlusMenuConnector) => {
      const toggleId = connectorToggleId(connector);
      if (disabledConnectorIds.includes(toggleId)) setConnectorEnabled(toggleId, true);
      insertMentionReference(toggleId, connector.label);
    },
    [disabledConnectorIds, setConnectorEnabled, insertMentionReference],
  );

  const handleMentionFileSelect = useCallback(
    (file: LibraryItem) => {
      replaceMentionToken();
      void libraryItemToFile(file)
        .then((attachment) => handleFileDrop([attachment]))
        .catch((caught: unknown) =>
          setLocalNotice(toUserMessage(caught, COMPOSER_FILES_ATTACH_FAILED_COPY)),
        );
    },
    [replaceMentionToken, handleFileDrop],
  );

  const handleMentionFolderSelect = useCallback(
    (folder: WorkspaceRoot) => {
      replaceMentionToken();
      void readFolderForMention(folder, attachmentsPerMessage - attachments.length)
        .then(({ files, leftOut, unreadable }) => {
          if (files.length === 0 && leftOut === 0 && unreadable === 0) {
            setLocalNotice(`${folder.name} has no files this chat can read.`);
            return;
          }
          handleFileDrop(files);
          const skipped = leftOut + unreadable;
          if (skipped > 0) {
            setLocalNotice(
              plural(
                'counts.folderFilesLeftOut',
                skipped,
                {
                  one: '{{count}} file in {{folder}} was not attached. Attach it from a local folder.',
                  other:
                    '{{count}} files in {{folder}} were not attached. Attach them from a local folder.',
                },
                { folder: folder.name },
              ),
            );
          }
        })
        .catch(() => setLocalNotice(COMPOSER_FILES_ATTACH_FAILED_COPY));
    },
    [replaceMentionToken, attachmentsPerMessage, attachments.length, handleFileDrop, plural],
  );

  const commitActiveMention = useCallback(() => {
    const item = mentionItems[activeMentionIndex];
    if (!item) return;
    if (item.kind === 'skill') handleMentionSelect(item.skill);
    else if (item.kind === 'project') handleMentionProjectSelect(item.project.id);
    else if (item.kind === 'connector') handleMentionConnectorSelect(item.connector);
    else if (item.kind === 'folder') handleMentionFolderSelect(item.folder);
    else handleMentionFileSelect(item.file);
  }, [
    mentionItems,
    activeMentionIndex,
    handleMentionSelect,
    handleMentionProjectSelect,
    handleMentionConnectorSelect,
    handleMentionFolderSelect,
    handleMentionFileSelect,
  ]);

  /**
   * The editor arm's mention menu. The suggestion plugin owns the trigger and
   * the range; this only mirrors its query into the AnchoredComposerMenu state
   * the textarea arm already drives, and answers whether the menu took a key.
   *
   * That answer is load-bearing. The plugin consumes a key from the keymap only
   * when this returns true, so an open-but-empty menu can never swallow the
   * Enter that was meant to send. Escape deliberately falls through to the
   * document-level closers, exactly as it does on the textarea arm.
   *
   * Rebuilt every render rather than memoized: the editor reads it live at
   * keystroke time, and a missed dependency here would be a stale commit.
   */
  const composerMention: ComposerMentionConfig = {
    menu: {
      onOpen: (state) => {
        mentionCommitRef.current = state.commit;
        setMentionQuery(state.query);
        setMentionIndex(MENTION_INDEX_FIRST);
        setShowMentions(true);
      },
      onUpdate: (state) => {
        mentionCommitRef.current = state.commit;
        setMentionQuery(state.query);
        setShowMentions(true);
      },
      onClose: () => {
        mentionCommitRef.current = null;
        setShowMentions(false);
      },
      onKeyDown: (event) => {
        if (!showMentions || mentionItems.length === 0) return false;
        if (event.key === KEY_ARROW_DOWN) {
          setMentionIndex((prev) =>
            prev >= mentionItems.length - 1 ? MENTION_INDEX_FIRST : prev + 1,
          );
          return true;
        }
        if (event.key === KEY_ARROW_UP) {
          setMentionIndex((prev) =>
            prev <= MENTION_INDEX_FIRST ? mentionItems.length - 1 : prev - 1,
          );
          return true;
        }
        if ((event.key === KEY_ENTER && !event.shiftKey) || event.key === KEY_TAB) {
          commitActiveMention();
          return true;
        }
        return false;
      },
    },
  };

  const resolveSlashCommand = useCallback(
    (commandId: string, argument: string): SlashCommandOutcome => {
      const custom = customCommands.find((c) => c.id === commandId || c.name === commandId);
      if (custom) {
        const template = custom.template.trim();
        // `{{input}}` lets a template place the typed argument; templates
        // without it get the argument appended so nothing the user typed is
        // thrown away.
        const content = template.includes('{{input}}')
          ? template.replaceAll('{{input}}', argument)
          : [template, argument].filter(Boolean).join('\n\n');
        return { status: 'applied', content, toggles: {} };
      }

      switch (commandId) {
        case 'search':
          if (handsOverToAuto && autoSearchConfigured) {
            return { status: 'applied', content: argument, toggles: {}, searchRequested: true };
          }
          if (!modelSupportsSearch) {
            return {
              status: 'unavailable',
              notice:
                '/search needs a model that can search the web. Switch to Auto or a search-capable model, then try again.',
            };
          }
          return {
            status: 'applied',
            content: argument,
            toggles: { webSearchEnabled: true },
            searchRequested: true,
          };
        case 'think':
          if (!isAutoModeModelId(composerSelectedModelId) && !modelSupportsThinkingCap) {
            return {
              status: 'unavailable',
              notice:
                '/think needs a model with extended reasoning. Switch to Auto or a reasoning model, then try again.',
            };
          }
          return { status: 'applied', content: argument, toggles: {}, enableThinking: true };
        case 'image':
          if (!hostCanGenerateImage) {
            return {
              status: 'unavailable',
              notice: 'Image generation is not available from this chat.',
            };
          }
          if (!mediaModelsReady || availableImageModels.length === 0) {
            return {
              status: 'unavailable',
              notice:
                mediaAvailabilityStatus === 'error'
                  ? (mediaAvailabilityError ?? 'Could not check image model availability.')
                  : 'No image model is currently available in this deployment.',
            };
          }
          if (imageAccess.label === 'unknown') {
            return {
              status: 'unavailable',
              notice: 'Free image availability could not be checked. Please retry.',
            };
          }
          if (imageAccess.label === 'upgrade') {
            return {
              status: 'unavailable',
              notice: freeMediaOfferChecking
                ? 'Checking image model availability…'
                : planCapabilityEntitlementHint('image_generation'),
            };
          }
          return { status: 'applied', content: argument, toggles: { imageMode: true } };
        case 'code':
          if (handsOverToAuto) {
            return {
              status: 'applied',
              content: argument,
              toggles: {},
              codeExecutionRequested: true,
            };
          }
          if (!modelSupportsCodeExecution) {
            return {
              status: 'unavailable',
              notice:
                '/code needs a model that can run code on this deployment. Switch models, then try again.',
            };
          }
          return { status: 'applied', content: argument, toggles: { codeExecutionEnabled: true } };
        default:
          return {
            status: 'unavailable',
            notice: `"/${commandId}" isn't available on this surface.`,
          };
      }
    },
    [
      customCommands,
      handsOverToAuto,
      autoSearchConfigured,
      modelSupportsSearch,
      modelSupportsThinkingCap,
      modelSupportsCodeExecution,
      imageAccess.label,
      freeMediaOfferChecking,
      composerSelectedModelId,
      hostCanGenerateImage,
      mediaModelsReady,
      mediaAvailabilityStatus,
      mediaAvailabilityError,
      availableImageModels.length,
    ],
  );

  /** Commit a resolved command's effects. Returns the new message body. */
  const commitSlashCommand = useCallback(
    (outcome: Extract<SlashCommandOutcome, { status: 'applied' }>) => {
      if (Object.keys(outcome.toggles).length > 0) setComposerToggles(outcome.toggles);
      if (outcome.enableThinking) setThinkingEnabled(true);
      return outcome.content;
    },
    [setComposerToggles, setThinkingEnabled],
  );

  const chatCommands = useMemo(
    () =>
      availableChatSlashCommands({
        ...chatSlashActions,
        ...(!imageMode && !videoMode
          ? {
              model: {
                run: () =>
                  openModelPicker()
                    ? CHAT_SLASH_DONE
                    : { kind: 'notice', message: 'The model picker is not available right now.' },
              },
            }
          : {}),
      }),
    [chatSlashActions, imageMode, videoMode],
  );

  const pendingChatCommand = useMemo(() => {
    const parsed = splitSlashCommand(message);
    if (!parsed) return null;
    const token = parsed.token.toLowerCase();
    const command = chatCommands.find((candidate) => candidate.id === token);
    return command ? { command, argument: parsed.argument } : null;
  }, [message, chatCommands]);

  const runChatCommand = useCallback(
    (command: AvailableChatSlashCommand, argument: string) => {
      const outcome = command.action.run(argument);
      if (outcome.kind === 'notice') {
        setLocalNotice(outcome.message);
        return;
      }
      setLocalNotice(null);
      setStatusLines(outcome.kind === 'status' ? outcome.lines : null);
      writeComposerMessage('');
    },
    [writeComposerMessage],
  );

  const handleSlashSelect = useCallback(
    (commandId: string) => {
      setShowSlashMenu(false);
      const chatCommand = chatCommands.find((command) => command.id === commandId);
      if (chatCommand) {
        const argument = stripSlashCommandToken(messageRef.current);
        if (chatCommand.takesArgument && !argument) {
          writeComposerMessage(`${chatCommand.label} `);
          setTimeout(focusComposer, FOCUS_AFTER_COMMIT_MS);
          return;
        }
        runChatCommand(chatCommand, argument);
        return;
      }
      const outcome = resolveSlashCommand(commandId, stripSlashCommandToken(messageRef.current));
      if (outcome.status === 'unavailable') {
        // A command that will not run must not clear the input.
        setLocalNotice(outcome.notice);
        return;
      }
      setLocalNotice(null);
      const body = commitSlashCommand(outcome);
      // A free model has no switch for these commands to turn on, so the
      // command stays in the draft and is applied when the message is sent.
      writeComposerMessage(
        handsOverToAuto && (outcome.searchRequested || outcome.codeExecutionRequested)
          ? `/${commandId} ${body}`
          : body,
      );
      setTimeout(focusComposer, FOCUS_AFTER_COMMIT_MS);
    },
    [
      chatCommands,
      runChatCommand,
      resolveSlashCommand,
      commitSlashCommand,
      writeComposerMessage,
      focusComposer,
      handsOverToAuto,
    ],
  );

  const handleSkillSelect = useCallback(
    (skillName: string) => {
      const skill = availableSkills.find((candidate) => candidate.name === skillName);
      if (!skill) return;
      setSelectedSkillName(skill.name);
      enableSkillRequirements(skill);
      // Keep whatever the user already typed after the command token.
      writeComposerMessage(stripSlashCommandToken(messageRef.current));
      setShowSlashMenu(false);
      setTimeout(focusComposer, FOCUS_AFTER_COMMIT_MS);
    },
    [
      availableSkills,
      setSelectedSkillName,
      enableSkillRequirements,
      writeComposerMessage,
      focusComposer,
    ],
  );

  /**
   * What the next send (immediate or queued) will actually
   * carry. One list drives the queued-follow-up chip and the send-preview
   * summary, so they can never describe different tool sets.
   */
  const activeToolLabels = useMemo(() => {
    const labels: string[] = [];
    if (webSearchEnabled) labels.push('Web search');
    if (researchEnabled) labels.push('Deep Research');
    if (councilArmed) return [COUNCIL_LABEL];
    if (codeExecutionEnabled) labels.push('Run code');
    if (officeCreationEnabled) {
      labels.push(
        officeOutputFormat ? CHAT_OUTPUT_FORMAT_LABEL[officeOutputFormat] : 'Office files',
      );
    }
    if (thinkingPolicy.thinkingEnabled) labels.push('Extended thinking');
    if (selectedSkillName) labels.push(`/${selectedSkillName}`);
    if (selectedMcpContext?.prompt) labels.push(`Prompt: ${selectedMcpContext.prompt.name}`);
    if (selectedMcpContext?.resources?.length) {
      labels.push(
        plural('counts.connectorResources', selectedMcpContext.resources.length, {
          one: '{{count}} connector resource',
          other: '{{count}} connector resources',
        }),
      );
    }
    return labels;
  }, [
    webSearchEnabled,
    researchEnabled,
    councilArmed,
    codeExecutionEnabled,
    officeCreationEnabled,
    officeOutputFormat,
    thinkingPolicy.thinkingEnabled,
    selectedSkillName,
    selectedMcpContext,
    plural,
  ]);

  const handleStop = useCallback(() => {
    onStop?.();
  }, [onStop]);

  const handleRemoveAttachmentUpload = useCallback(
    (index: number) => {
      if (!attachmentUploadAttempt || !onRemoveAttachmentUpload) return;
      if (!attachmentUploadAttempt.statuses.some((status) => status.phase === 'failed')) {
        holdUploadCancelNotice(true);
      }
      onRemoveAttachmentUpload(index);
    },
    [attachmentUploadAttempt, onRemoveAttachmentUpload],
  );

  const handleRetryAttachmentUpload = useCallback(
    (index: number) => {
      if (!attachmentUploadAttempt || !onRetryAttachmentUpload) return;
      const currentDraft = messageRef.current.trim();
      if (
        attachments.length > 0 ||
        (currentDraft && currentDraft !== attachmentUploadAttempt.content.trim())
      ) {
        setLocalNotice(RETRY_DRAFT_CHANGED_NOTICE);
        return;
      }
      setSendPendingFlag(true);
      onRetryAttachmentUpload(index);
    },
    [attachmentUploadAttempt, attachments.length, onRetryAttachmentUpload],
  );

  const pendingSlashCommand = useMemo(() => {
    if (pendingChatCommand) return null;
    const parsed = splitSlashCommand(message);
    if (!parsed) return null;
    const token = parsed.token.toLowerCase();
    const builtIn = BUILT_IN_SLASH_COMMANDS.find(
      (command) => command.id === token && !command.requiredCapability,
    );
    if (builtIn) {
      return { commandId: builtIn.id, label: builtIn.label, argument: parsed.argument };
    }
    const custom = customCommands.find((command) => command.name.toLowerCase() === token);
    if (custom) {
      return { commandId: custom.id, label: `/${custom.name}`, argument: parsed.argument };
    }
    return null;
  }, [message, customCommands, pendingChatCommand]);
  const pendingSlashOutcome = useMemo(
    () =>
      pendingSlashCommand
        ? resolveSlashCommand(pendingSlashCommand.commandId, pendingSlashCommand.argument)
        : null,
    [pendingSlashCommand, resolveSlashCommand],
  );

  const sendDraftScopeKey = JSON.stringify([
    billingUserId,
    conversationId,
    composerSelectedModelId,
    pickerActiveProjectId,
    mediaWorkspacePolicy.policy?.organizationId,
    mediaWorkspacePolicy.policy?.revision,
  ]);
  const sendDraftScopeRef = useRef({ key: sendDraftScopeKey });
  if (sendDraftScopeRef.current.key !== sendDraftScopeKey) {
    sendDraftScopeRef.current = { key: sendDraftScopeKey };
  }
  const queuedAdmissionRef = useRef(new Map<string, { active: boolean }>());
  const sendDraftFilesRef = useRef(attachments);
  sendDraftFilesRef.current = attachments;
  useEffect(
    () => () => {
      sendDraftScopeRef.current = { key: '' };
    },
    [],
  );
  const editedQueueAdmission = useCallback(() => {
    const id = editingQueuedIdRef.current;
    if (!id) return undefined;
    const previous = queuedAdmissionRef.current.get(id);
    if (previous) previous.active = false;
    const admission = { active: true };
    queuedAdmissionRef.current.set(id, admission);
    const scope = sendDraftScopeRef.current;
    return () =>
      admission.active &&
      sendDraftScopeRef.current === scope &&
      editingQueuedIdRef.current === id &&
      queuedFollowUpsRef.current.some((item) => item.id === id);
  }, []);

  const settleComposerSend = useCallback(
    (result: ComposerSendResult | Promise<ComposerSendResult>) => {
      const scope = sendDraftScopeRef.current;
      const pendingRevision = sendPendingRevision;
      const releasePending = () => {
        if (sendPendingRevision === pendingRevision) setSendPendingFlag(false);
      };
      const editedQueueId = editingQueuedIdRef.current;
      const editedAdmission = editedQueueId
        ? queuedAdmissionRef.current.get(editedQueueId)
        : undefined;
      const submittedText = messageRef.current;
      const submittedFiles = sendDraftFilesRef.current;
      const finish = (outcome: ComposerSendResult) => {
        if (editedQueueId && queuedAdmissionRef.current.get(editedQueueId) === editedAdmission) {
          queuedAdmissionRef.current.delete(editedQueueId);
        }
        if (outcome === SEND_GUARD_BLOCKED) return;
        if (sendDraftScopeRef.current !== scope) {
          releasePending();
          return;
        }
        if (outcome === false) {
          releasePending();
          return;
        }
        if (editedQueueId && editingQueuedIdRef.current === editedQueueId) {
          setEditingQueuedId(null);
          changeQueue((current) => current.filter((item) => item.id !== editedQueueId));
        }
        if (messageRef.current === submittedText && sendDraftFilesRef.current === submittedFiles) {
          clearComposerState();
        }
      };
      if (result instanceof Promise) {
        void result.then(finish, () => finish(false));
      } else {
        finish(result);
      }
    },
    [changeQueue, clearComposerState, setEditingQueuedId],
  );

  // A request with pictures leaves the box before they are read, so what is refused after that
  // comes back: into the box, or beside whatever has been typed there since.
  const returnMediaDraft = useCallback(
    (prompt: string, files: File[]) => {
      if (messageRef.current.trim()) parkUnsentDraft(conversationId, prompt);
      else writeComposerMessage(prompt);
      if (files.length > 0) void admitFiles(files);
    },
    [admitFiles, conversationId, writeComposerMessage],
  );

  const submitMessage = useCallback(
    (invertFollowUp: boolean) => {
      if (!message.trim() && attachments.length === 0) return;
      if (pendingChatCommand) {
        runChatCommand(pendingChatCommand.command, pendingChatCommand.argument);
        return;
      }
      if (online === false) {
        setLocalNotice(SEND_REASON.offline);
        return;
      }
      if (disabled) return;
      if (attachmentSendBlock) {
        setLocalNotice(attachmentSendBlock);
        return;
      }
      if (hasAttachmentConflict) return;
      if (searchAllowanceBlocksSend) return;
      if (localAttachmentConflict) return;
      if (localProjectConflict) return;
      if (councilAttachmentConflict) return;
      if (councilArmed && isTurnActive) {
        setLocalNotice(
          tChat('council.composer.busy', {
            defaultValue: 'Wait for this reply to finish, then start the council.',
          }),
        );
        return;
      }
      if (attachmentPreparing) {
        searchDeferredSendRef.current = null;
        deferredSendRef.current = { invertFollowUp };
        return;
      }
      if (searchAllowanceChecking) {
        searchDeferredSendRef.current = { text: message, attachments, invertFollowUp };
        return;
      }
      if (trialExhausted) {
        onUpgradeRequest?.();
        return;
      }
      if (usageBlock && !usageBlock.allowsRetry) {
        usageBlock.onRecover?.();
        return;
      }

      /**
       * A typed command such as `/search latest AI news` is applied at send
       * time, so the typed form and the menu form go through the same
       * capability checks.
       */
      let outgoingContent = message;
      let sendSearchRequested = false;
      let sendWebSearchEnabled = webSearchEnabled;
      let sendCodeExecutionEnabled = codeExecutionEnabled;
      let sendThinkingEnabled = thinkingEnabled;
      let sendThinkingEffort: Effort | undefined = thinkingEffort;
      let sendImageMode = imageMode;
      let artifactInstruction: string | undefined;
      if (pendingSlashCommand) {
        const outcome = resolveSlashCommand(
          pendingSlashCommand.commandId,
          pendingSlashCommand.argument,
        );
        if (outcome.status === 'unavailable') {
          setLocalNotice(outcome.notice);
          return;
        }
        outgoingContent = commitSlashCommand(outcome);
        sendWebSearchEnabled = outcome.toggles.webSearchEnabled ?? sendWebSearchEnabled;
        sendSearchRequested = outcome.searchRequested === true;
        sendCodeExecutionEnabled =
          outcome.codeExecutionRequested === true ||
          (outcome.toggles.codeExecutionEnabled ?? sendCodeExecutionEnabled);
        sendImageMode = outcome.toggles.imageMode ?? sendImageMode;
        sendThinkingEnabled = outcome.enableThinking === true || sendThinkingEnabled;
        if (outcome.enableThinking && sendThinkingEffort === 'none') {
          sendThinkingEffort = resolveModelEffort(composerSelectedModelId, undefined);
        }
        if (!outgoingContent.trim() && attachments.length === 0) {
          // On a free model these commands leave no switch on: clearing the
          // draft would drop the command with nothing to show it was typed.
          if (handsOverToAuto && (outcome.searchRequested || outcome.codeExecutionRequested)) {
            setLocalNotice(
              `Type what you want after /${pendingSlashCommand.commandId}, then send. The command applies to that one message.`,
            );
            return;
          }
          // The command was applied (its toggle is now on and visible in the "+"
          // badge); there is simply nothing to send yet.
          writeComposerMessage(outgoingContent);
          return;
        }
      }

      if (!secretWarningAcknowledgedRef.current && containsSecrets(outgoingContent)) {
        secretWarningAcknowledgedRef.current = true;
        setLocalNotice(
          'This message looks like it contains an API key or credential. Send again to continue, or edit it first.',
        );
        return;
      }

      if (freeQuotaMediaSelected) sendImageMode = false;

      if (
        !sendImageMode &&
        !videoMode &&
        freeModelHandoffReason(composerSelectedModelId, {
          searchRequested: sendSearchRequested,
          research: researchEnabled,
          codeExecution: sendCodeExecutionEnabled,
          officeCreation: officeCreationEnabled,
          skillName: selectedSkillName,
          mcpContext: selectedMcpContext,
          attachments: attachments.map(freeModelAttachmentKind),
        })
      ) {
        sendWebSearchEnabled = autoSearchConfigured;
      }

      const sendPromotionalMedia = (prompt: string, modelId: string) => {
        const decision =
          freeQuotaSelection(modelId)?.category === 'video' ? videoDecision : imageDecision;
        if (decision?.reason && decision.reason !== 'requires_upgrade') {
          setLocalNotice(describeCapabilityDenial(decision.reason).message);
          return;
        }
        setSendPendingFlag(true);
        const meta: ComposerSendMeta = {
          workMode: 'chat',
          projectId: pickerActiveProjectId,
          modelOverrideId: modelId,
          webSearchEnabled: false,
          codeExecutionEnabled: false,
        };
        const admission = editedQueueAdmission();
        const result = admission
          ? onSend(prompt, undefined, undefined, meta, admission)
          : onSend(prompt, undefined, undefined, meta);
        settleComposerSend(result);
      };

      if (sendImageMode && outgoingContent.trim()) {
        // A diagram, chart or vector is structured text the Artifacts system
        // renders exactly; a raster model draws an unreadable picture of one.
        const visualRoute = routeVisualRequest({
          prompt: outgoingContent.trim(),
          hasSourceImage: attachments.length > 0,
        });
        if (visualRoute.destination === 'artifact') {
          artifactInstruction = visualRoute.target.directive;
          sendImageMode = false;
        }
      }

      if (sendImageMode) {
        if (isTurnActive) return;
        const prompt = outgoingContent.trim();
        if (!prompt) return;
        if (selectedImageIsPromotional) {
          if (attachments.length > 0) {
            setLocalNotice(
              'This promotional image model creates a new image from text. Remove the attached files, or choose an editing model.',
            );
            return;
          }
          sendPromotionalMedia(prompt, imageModelId);
          return;
        }
        // A typed /image has only now turned the mode on, whose warning names these files.
        if (attachments.some((file) => !isChatImageMimeType(file.type))) return;
        if (imageAccess.label !== 'included') {
          setLocalNotice('No free image model is available right now. Try again in a moment.');
          return;
        }
        if (!onGenerateImage) {
          setLocalNotice('Image generation is not available from this composer.');
          return;
        }
        if (
          !mediaModelsReady ||
          (imageModelId === IMAGE_MODEL_AUTOMATIC
            ? !paidImageModelAvailable
            : mediaAdmissionFor(imageModelId)?.state !== 'enabled')
        ) {
          setLocalNotice(
            mediaAvailabilityStatus === 'error'
              ? (mediaAvailabilityError ?? 'Could not check image model availability.')
              : 'No image model is currently available in this deployment.',
          );
          return;
        }
        const sourceFile = attachments[0];
        if (sourceFile && !imageModelSupportsEdit) {
          setLocalNotice(
            'This image model cannot edit an attached picture. Choose a model that supports editing, or remove the attachment.',
          );
          return;
        }
        if (!sourceFile) {
          const taken = onGenerateImage(prompt, {
            aspectRatio: effectiveImageAspectRatio,
            modelId: imageModelId,
            ...(imageTransparentBackground && imageModelSupportsEdit
              ? { transparentBackground: true }
              : {}),
          });
          if (taken !== false) clearComposerState();
          return;
        }
        // The files are read after the composer clears: a `File` handle stays
        // valid once the state holding it is gone, and holding the composer open
        // through a multi-megabyte read would make the send feel stuck.
        const maskFile = effectiveImageOperation === 'inpaint' ? attachments[1] : undefined;
        const referenceFiles = effectiveImageOperation === 'edit' ? attachments.slice(1) : [];
        if (referenceFiles.length > MANAGED_MEDIA_MAX_IMAGE_REFERENCES) {
          setLocalNotice(
            `Attach up to ${MANAGED_MEDIA_MAX_IMAGE_REFERENCES + 1} images: the first is edited and the others guide it.`,
          );
          return;
        }
        const operation = effectiveImageOperation;
        const transparentBackground = imageTransparentBackground;
        const aspectRatio = effectiveImageAspectRatio;
        const modelId = imageModelId;
        const files = attachments;
        clearComposerState();
        void (async () => {
          try {
            const [fitted, referenceImages] = await Promise.all([
              fitEditImages(sourceFile, maskFile),
              Promise.all(referenceFiles.map(downscaleReferenceImage)),
            ]);
            const taken = onGenerateImage(prompt, {
              aspectRatio,
              modelId,
              files,
              edit: {
                operation,
                sourceImage: fitted.source,
                ...(fitted.mask ? { maskImage: fitted.mask } : {}),
                ...(referenceImages.length > 0 ? { referenceImages } : {}),
                ...(transparentBackground ? { transparentBackground: true } : {}),
              },
            });
            if (taken === false) returnMediaDraft(prompt, files);
          } catch (error) {
            returnMediaDraft(prompt, []);
            setLocalNotice(
              error instanceof MediaImageTooLargeError
                ? MEDIA_IMAGE_TOO_LARGE_MESSAGE
                : 'That image could not be read. Attach it again and retry.',
            );
          }
        })();
        return;
      }

      // Video generation mode: same delegation contract as image. The task runs
      // for a minute or more behind a status poll, so it is deliberately not part
      // of the streaming turn and is not queued.
      if (videoMode && !freeQuotaMediaSelected) {
        if (isTurnActive) return;
        // A model that takes no input images has nowhere to send an
        // attachment, and it must not be swallowed by the send.
        if (attachments.length > 0 && videoInputLimit === 0) {
          setLocalNotice(
            'Video generation works from your prompt only. Remove the attached files, or leave video mode to send them to the chat model.',
          );
          return;
        }
        if (attachments.length > 0 && videoInputUnusable) {
          setLocalNotice(
            `Video takes up to ${videoInputLimit} PNG, JPEG or WebP images. Remove the others, or leave video mode to send them to the chat model.`,
          );
          return;
        }
        const prompt = outgoingContent.trim();
        if (!prompt) {
          if (attachments.length > 0) setLocalNotice('Describe the video you want to make.');
          return;
        }
        if (selectedVideoIsPromotional) {
          sendPromotionalMedia(prompt, videoModelId);
          return;
        }
        if (videoAccess.label !== 'included') {
          setLocalNotice('No free video model is available right now. Try again in a moment.');
          return;
        }
        if (!onGenerateVideo) {
          setLocalNotice('Video generation is not available from this composer.');
          return;
        }
        if (
          !mediaModelsReady ||
          !videoModelId ||
          mediaAdmissionFor(videoModelId)?.state !== 'enabled'
        ) {
          setLocalNotice(
            mediaAvailabilityStatus === 'error'
              ? (mediaAvailabilityError ?? 'Could not check video model availability.')
              : 'No video model is currently available in this deployment.',
          );
          return;
        }
        // Carry the picked model so the picker is a real control: the route at
        // /api/media/video/generate already validates a caller-supplied model
        // (modelType must be 'video', must be live, provider must be executable)
        // and falls back to the catalog's video_generation slot when omitted.
        // Send the DERIVED tuple, not the raw state: a model switch can leave an
        // unsupported ratio/quality staged, and the derived values are the ones
        // the pills are showing.
        const videoOptions = {
          ...(videoModelId ? { modelId: videoModelId } : {}),
          aspectRatio: effectiveVideoAspectRatio,
          resolution: effectiveVideoResolution,
          ...(effectiveVideoDurationSecs !== undefined
            ? { durationSecs: effectiveVideoDurationSecs }
            : {}),
        };
        if (attachments.length === 0) {
          if (onGenerateVideo(prompt, videoOptions) !== false) clearComposerState();
          return;
        }
        const inputFiles = attachments;
        const inputKind = effectiveVideoInputKind;
        clearComposerState();
        void (async () => {
          try {
            const inputImages = await readVideoInputImages(inputFiles, inputKind);
            const taken = onGenerateVideo(prompt, {
              ...videoOptions,
              inputImages,
              files: inputFiles,
            });
            if (taken === false) returnMediaDraft(prompt, inputFiles);
          } catch {
            returnMediaDraft(prompt, []);
            setLocalNotice('That image could not be read. Attach it again and retry.');
          }
        })();
        return;
      }

      /**
       * A file this draft refused never reached the request, but the sentence
       * that asked about it still does. The model is told through its own
       * context so it does not invent contents for a file it was never sent; the
       * person's message text stays exactly what they typed. Computed here rather
       * than at the top so an image or video prompt, which refuses attachments
       * outright and returns above, never carries one.
       */
      const refusalNotes = chatDraftRefusalNotes(refusedAttachments);

      const sendArgs: QueuedFollowUpArgs = [
        outgoingContent,
        attachments.length > 0 ? attachments : undefined,
        selectedSkillName ?? undefined,
        {
          workMode: sendWorkMode,
          projectId: pickerActiveProjectId,
          webSearchEnabled: sendWebSearchEnabled,
          ...(sendSearchRequested ? { searchRequested: true } : {}),
          thinkingEnabled: sendThinkingEnabled,
          thinkingEffort: sendThinkingEffort,
          codeExecutionEnabled: sendCodeExecutionEnabled,
          officeCreationEnabled,
          ...(officeCreationEnabled && officeOutputFormat ? { officeOutputFormat } : {}),
          researchEnabled,
          ...(councilArmed ? { council: councilToSend() } : {}),
          styleInstruction: getStyleInstruction(responseStyle, activeCustomStyleId, responseLength),
          artifactInstruction,
          ...(refusalNotes.length > 0 ? { attachmentRefusalNote: refusalNotes.join('\n') } : {}),
          skillName: selectedSkillName ?? undefined,
          mcpContext: selectedMcpContext ?? undefined,
          disabledConnectorIds: disabledConnectorIds.length > 0 ? disabledConnectorIds : undefined,
          connectorToolsEnabled:
            connectorsLoading || connectorsError
              ? undefined
              : connectedConnectorOptions.some(
                  (connector) => !disabledConnectorIds.includes(connector.toolId),
                ),
          memoryEnabled: memoryEnabledForChat,
          agiWorkGoal: activeTaskRerun
            ? buildAgiWorkGoalInput(outgoingContent, activeTaskRerun)
            : undefined,
        },
      ];

      if (isTurnActive || asked) {
        const editingId = editingQueuedIdRef.current;
        setEditingQueuedId(null);
        const queued: QueuedFollowUp = {
          id: editingId ?? globalThis.crypto.randomUUID(),
          args: sendArgs,
          // Publish the queued turn's tools immediately; the sync
          // effect above only fires on a subsequent toggle change.
          toolsLabel: activeToolLabels.length > 0 ? activeToolLabels.join(', ') : null,
          invertFollowUp,
          ...(councilAtWork ? { awaits: councilAtWork } : {}),
        };
        changeQueue((current) =>
          current.some((item) => item.id === queued.id)
            ? current.map((item) => (item.id === queued.id ? queued : item))
            : [...current, queued],
        );
        clearComposerState();
        return;
      }

      setSendPendingFlag(true);
      const admission = editedQueueAdmission();
      const result = admission
        ? onSend(sendArgs[0], sendArgs[1], sendArgs[2], sendArgs[3], admission)
        : onSend(...sendArgs);

      settleComposerSend(result);
      if (researchEnabled || councilArmed) {
        void Promise.resolve(result).then((outcome) => {
          if (outcome !== false && outcome !== SEND_GUARD_BLOCKED) {
            setComposerToggles({ researchEnabled: false, councilEnabled: false });
          }
        });
      }
    },
    [
      changeQueue,
      councilAtWork,
      setEditingQueuedId,
      activeTaskRerun,
      sendWorkMode,
      settleComposerSend,
      editedQueueAdmission,
      imageDecision,
      videoDecision,
      message,
      attachments,
      refusedAttachments,
      effectiveImageOperation,
      imageModelSupportsEdit,
      imageTransparentBackground,
      selectedSkillName,
      selectedMcpContext,
      disabledConnectorIds,
      connectedConnectorOptions,
      connectorsLoading,
      connectorsError,
      memoryEnabledForChat,
      isTurnActive,
      asked,
      disabled,
      attachmentSendBlock,
      hasAttachmentConflict,
      searchAllowanceChecking,
      searchAllowanceBlocksSend,
      localAttachmentConflict,
      localProjectConflict,
      attachmentPreparing,
      trialExhausted,
      freeQuotaMediaSelected,
      imageAccess.label,
      videoAccess.label,
      onUpgradeRequest,
      imageMode,
      selectedImageIsPromotional,
      effectiveImageAspectRatio,
      imageModelId,
      mediaAdmissionFor,
      mediaAvailabilityError,
      paidImageModelAvailable,
      mediaAvailabilityStatus,
      mediaModelsReady,
      onGenerateImage,
      videoMode,
      selectedVideoIsPromotional,
      videoModelId,
      videoInputLimit,
      videoInputUnusable,
      effectiveVideoInputKind,
      effectiveVideoAspectRatio,
      effectiveVideoResolution,
      effectiveVideoDurationSecs,
      onGenerateVideo,
      pickerActiveProjectId,
      pendingSlashCommand,
      resolveSlashCommand,
      commitSlashCommand,
      // Ambient search plus research/style settings are read directly in the
      // body; keeping them here prevents the send callback from closing over a
      // stale capability projection.
      webSearchEnabled,
      autoSearchConfigured,
      handsOverToAuto,
      researchEnabled,
      councilArmed,
      councilAttachmentConflict,
      councilToSend,
      tChat,
      setComposerToggles,
      responseStyle,
      responseLength,
      activeCustomStyleId,
      thinkingEnabled,
      thinkingEffort,
      composerSelectedModelId,
      codeExecutionEnabled,
      officeCreationEnabled,
      officeOutputFormat,
      onSend,
      clearComposerState,
      returnMediaDraft,
      writeComposerMessage,
      activeToolLabels,
      usageBlock,
      online,
      pendingChatCommand,
      runChatCommand,
    ],
  );
  const handleSubmit = useCallback(() => submitMessage(false), [submitMessage]);
  const handleSubmitInverted = useCallback(() => submitMessage(true), [submitMessage]);

  useEffect(() => {
    const owner = dictationSendRef.current;
    dictationSendRef.current = null;
    if (!owner?.isCurrent()) return;
    if (!message.trim() && attachments.length === 0) return;
    handleSubmit();
  }, [message, attachments.length, handleSubmit]);

  useEffect(() => {
    const deferred = deferredSendRef.current;
    if (attachmentPreparing || !deferred) return;
    deferredSendRef.current = null;
    submitMessage(deferred.invertFollowUp);
  }, [attachmentPreparing, submitMessage]);

  // Enter pressed while the Free search allowance is being checked sends once
  // the check settles, and only the draft that was there when it was pressed.
  useEffect(() => {
    const deferred = searchDeferredSendRef.current;
    if (!deferred || searchAllowanceChecking) return;
    searchDeferredSendRef.current = null;
    if (deferred.text !== message || deferred.attachments !== attachments) return;
    submitMessage(deferred.invertFollowUp);
  }, [searchAllowanceChecking, message, attachments, submitMessage]);

  /**
   * A refresh and a crash both end the document before any cleanup runs, so
   * the draft has to already be on disk when they happen.
   *
   * Two commits are not safe to write in, and both are guarded rather than
   * hoped away. The first is the mount, whose empty `message` would erase the
   * draft the effect below is about to restore. The second is a conversation
   * switch, where `message` is still the outgoing text while `conversationId`
   * is already the incoming chat: the owner ref, which only the effect below
   * moves, says which one the text on screen belongs to, and the switch's own
   * text lands on the commit after.
   */
  const persistedDraftOwnerRef = useRef<string | null>(conversationId ?? null);
  const persistedDraftHydratedRef = useRef(false);
  const claimedArrivalDraftRef = useRef<{ owner: string | null } | null>(null);
  const pendingDraftCleanupRef = useRef<{
    owner: string | null;
    cancelled: boolean;
  } | null>(null);
  useEffect(() => {
    if (!persistedDraftHydratedRef.current) {
      persistedDraftHydratedRef.current = true;
      return;
    }
    // Mid-switch: the effect below has not moved the owner yet, so the text on
    // screen and the temporary flag belong to two different conversations.
    // Neither is safe to act on until the next commit, which this one gets.
    if (persistedDraftOwnerRef.current !== (conversationId ?? null)) return;
    // A temporary chat promises to leave nothing behind, and an unsent draft
    // outliving the tab is something behind. Arming it mid-sentence clears
    // what was already written.
    if (isIncognito) {
      clearPersistedDraft(persistedDraftOwnerRef.current);
      return;
    }
    const stored = writePersistedDraft(persistedDraftOwnerRef.current, message);
    if (stored) settleWordsGoingBack(persistedDraftOwnerRef.current, message);
    else if (message.trim()) setLocalNotice(DRAFT_NOT_SAVED_NOTICE);
  }, [conversationId, isIncognito, message]);

  // The names of files this tab holds for the draft, so a reload can say which
  // ones to attach again. Written only when the list changes, so the names an
  // arrival read back stay until the person changes the draft's files.
  const draftAttachmentNames = useMemo(() => {
    const unsent =
      attachmentUploadAttempt?.files.filter(
        (_, index) => attachmentUploadAttempt.statuses[index]?.phase !== 'complete',
      ) ?? [];
    return [...unsent, ...attachments].map((file) => file.name);
  }, [attachmentUploadAttempt, attachments]);
  const persistedAttachmentNamesRef = useRef<{ owner: string | null; names: string } | null>(null);
  const isIncognitoRef = useRef(isIncognito);
  isIncognitoRef.current = isIncognito;
  useEffect(() => {
    const owner = conversationId ?? null;
    const names = JSON.stringify(draftAttachmentNames);
    const persisted = persistedAttachmentNamesRef.current;
    if (persisted?.owner !== owner || persisted.names === names) return;
    persistedAttachmentNamesRef.current = { owner, names };
    if (isIncognito) return;
    writePersistedDraftAttachments(owner, draftAttachmentNames);
  }, [conversationId, draftAttachmentNames, isIncognito]);

  /**
   * The composer input is per-conversation. Park the outgoing
   * conversation's half-typed text under its own id and restore the incoming
   * one's, so a private draft can never follow the user into another chat.
   *
   * Parking is the cleanup rather than the next run's first act because the
   * outgoing composer usually does not survive to see the change: the
   * empty-state and in-conversation composers are separate positions in the
   * page's tree, so opening a new chat unmounts one and mounts the other, and
   * an effect body only ever runs on the instance that stays. The mount then
   * reads the draft back. The store itself is memory-only, so a refresh or a
   * crash falls through to `composer-draft-storage`, which was written as the
   * user typed rather than on the way out.
   */
  useEffect(() => {
    const owner = conversationId ?? null;
    const identity = captureDraftIdentity();
    const pendingCleanup = pendingDraftCleanupRef.current;
    if (pendingCleanup?.owner === owner) {
      pendingCleanup.cancelled = true;
      pendingDraftCleanupRef.current = null;
    }
    persistedDraftOwnerRef.current = conversationId ?? null;
    if (persistedAttachmentNamesRef.current?.owner !== owner) {
      const lost = isIncognitoRef.current ? [] : readPersistedDraftAttachments(owner);
      persistedAttachmentNamesRef.current = { owner, names: JSON.stringify(lost) };
      const firstReadInDocument = !draftAttachmentOwnersRead.has(owner);
      draftAttachmentOwnersRead.add(owner);
      if (firstReadInDocument && lost.length > 0 && attachmentsRef.current.length === 0) {
        setLocalNotice(lostAttachmentsNotice(lost));
        persistedAttachmentNamesRef.current = { owner, names: JSON.stringify([]) };
        writePersistedDraftAttachments(owner, []);
      }
    }
    retireClipboardDraft();
    // A draft is read once per arrival. A re-run for the same conversation must
    // not rewrite the box, and text typed before the first arrival wins over it.
    const previousClaim = claimedArrivalDraftRef.current;
    if (previousClaim?.owner !== owner) {
      claimedArrivalDraftRef.current = { owner };
      const typed = messageRef.current;
      if (previousClaim && typed.trim() && conversationContinues(previousClaim.owner, owner)) {
        clearPersistedDraft(previousClaim.owner);
        if (!isIncognitoRef.current) {
          writePersistedDraft(owner, typed);
          if (conversationId) {
            seenParkedDraftRef.current = typed;
            setDraftContent(typed, conversationId);
          }
        }
      } else {
        setComposerExpanded(false);
        const typedBeforeArrival = previousClaim === null && typed.trim() !== '';
        if (!typedBeforeArrival) {
          const parked = useChatStore.getState().getDraftContent(conversationId);
          writeComposerMessage(parked || readPersistedDraft(owner));
        }
      }
    }
    return () => {
      const outgoing = messageRef.current;
      const draftOwner = conversationId
        ? useChatStore.getState().draftOwnersByConversation[conversationId]
        : undefined;
      const cleanup = { owner, cancelled: false };
      pendingDraftCleanupRef.current = cleanup;
      queueMicrotask(() => {
        if (
          cleanup.cancelled ||
          !conversationId ||
          !identity.isCurrent() ||
          useChatStore.getState().draftOwnersByConversation[conversationId] !== draftOwner
        )
          return;
        setDraftContent(outgoing.trim() ? outgoing : '', conversationId);
      });
    };
  }, [
    conversationId,
    setDraftContent,
    clearDraftContent,
    writeComposerMessage,
    retireClipboardDraft,
    captureDraftIdentity,
  ]);

  // Handle prefillText prop · when the parent passes a new non-empty prefillText, copy it
  // into the local message and notify the parent it was consumed. This runs in an EFFECT,
  // not during render: onPrefillConsumed is a PARENT (WebChatPage) state setter, and calling
  // it during this component's render triggers React's "Cannot update a component while
  // rendering a different component" warning (the recurring dev-overlay "1 Issue").
  const consumedPrefillRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!prefillText || prefillText.length === 0) {
      consumedPrefillRef.current = undefined;
      return;
    }
    if (prefillText === consumedPrefillRef.current) return;
    consumedPrefillRef.current = prefillText;
    retireClipboardDraft();
    writeComposerMessage(composerTextWithIncoming(messageRef.current, prefillText));
    onPrefillConsumed?.();
    setSendPendingFlag(false);
    if (!suppressAutoFocus) setTimeout(focusComposerEnd, FOCUS_AFTER_COMMIT_MS);
  }, [
    prefillText,
    onPrefillConsumed,
    writeComposerMessage,
    retireClipboardDraft,
    suppressAutoFocus,
    focusComposerEnd,
  ]);

  const lastStarterRequestIdRef = useRef(starterRequest?.id);
  useEffect(() => {
    if (!starterRequest || starterRequest.id === lastStarterRequestIdRef.current) return;
    lastStarterRequestIdRef.current = starterRequest.id;
    if (starterRequest.kind === 'image') {
      handleCreateImageFromMenu();
      return;
    }
    if (attachmentsUnavailable) {
      setLocalNotice(
        attachmentUnavailableNotice({
          attachmentUnavailableTitle,
          mediaModeNoun,
        }),
      );
      return;
    }
    starterAttachArmedRef.current = true;
    fileInputRef.current?.click();
  }, [
    starterRequest,
    handleCreateImageFromMenu,
    attachmentsUnavailable,
    attachmentUnavailableTitle,
    mediaModeNoun,
  ]);

  const insertSummarizeStarterPrompt = useCallback(
    (accepted: File[]) => {
      if (accepted.length === 0 || messageRef.current.trim().length > 0) return;
      retireClipboardDraft();
      writeComposerMessage(tChat('homeStarters.summarize.prompt'));
      setTimeout(focusComposerEnd, FOCUS_AFTER_COMMIT_MS);
    },
    [focusComposerEnd, retireClipboardDraft, tChat, writeComposerMessage],
  );

  /**
   * A draft can also be parked while this composer is on screen; a send that
   * never reached a model hands the text back that way. Reading it only on
   * mount was why a failed send looked like the message had simply vanished:
   * the same instance stays mounted for an existing chat, and a brand-new chat
   * mounts its replacement BEFORE the save fails. Never overwrite live typing.
   *
   * Only a draft that ARRIVES while this composer is on screen is a handback.
   * One that was already parked when it mounted was restored by the mount path.
   *
   * Live typing DEFERS the handback rather than dropping it. Marking the draft
   * seen and returning stranded it: the slot still held the text but this
   * effect could never fire for it again, and the next send's
   * `clearComposerState` deleted it, so a send that failed while the user was
   * already typing their next thought lost that message with no notice. The
   * handback is held against the conversation it was written for and applied
   * the moment the composer is empty again.
   */
  const deferredHandbackRef = useRef<{ conversationId: string | null; content: string } | null>(
    null,
  );
  useEffect(() => {
    if (parkedDraft !== seenParkedDraftRef.current) {
      seenParkedDraftRef.current = parkedDraft;
      if (parkedDraft) {
        setSendPendingFlag(false);
        deferredHandbackRef.current = {
          conversationId: conversationId ?? null,
          content: parkedDraft,
        };
      }
    }
    const deferred = deferredHandbackRef.current;
    if (!deferred) return;
    if (deferred.conversationId !== (conversationId ?? null)) {
      deferredHandbackRef.current = null;
      return;
    }
    if (messageRef.current.trim()) {
      // The box of a temporary chat is known to nobody else, so what was parked did not see it.
      if (!isIncognito) return;
      deferredHandbackRef.current = null;
      deferUnsentDraft(deferred.content, conversationId ?? null);
      clearDraftContent(conversationId);
      return;
    }
    deferredHandbackRef.current = null;
    retireClipboardDraft();
    writeComposerMessage(deferred.content);
    setLocalNotice(restoredDraftNotice());
    clearDraftContent(conversationId);
  }, [
    clearDraftContent,
    conversationId,
    deferUnsentDraft,
    isIncognito,
    message,
    parkedDraft,
    writeComposerMessage,
    retireClipboardDraft,
  ]);

  const appliedDraftReplacementRef = useRef(0);
  useEffect(() => {
    if (!draftReplacement || draftReplacement.nonce === appliedDraftReplacementRef.current) return;
    if (draftReplacement.conversationId !== conversationId) return;
    if (!draftReplacement.isCurrent()) return;
    appliedDraftReplacementRef.current = draftReplacement.nonce;
    seenParkedDraftRef.current = draftReplacement.content;
    deferredHandbackRef.current = null;
    retireClipboardDraft();
    writeComposerMessage(draftReplacement.content);
    onDraftReplacementApplied?.(draftReplacement.nonce);
  }, [
    conversationId,
    draftReplacement,
    onDraftReplacementApplied,
    writeComposerMessage,
    retireClipboardDraft,
  ]);

  // The words of a saved chat are kept by whoever parks them. Those of a new chat are kept here,
  // where it is known whether that chat is temporary.
  useEffect(() => {
    if (!conversationId && deferredUnsentDraft && !isIncognito) {
      keepWordsGoingBack(null, deferredUnsentDraft);
    }
  }, [conversationId, deferredUnsentDraft, isIncognito]);

  const putDeferredDraftBack = useCallback(() => {
    const both = composerTextWithIncoming(messageRef.current, deferredUnsentDraft);
    retireClipboardDraft();
    writeComposerMessage(both);
    syncDraft(both);
    clearDeferredUnsentDraft(conversationId);
    setTimeout(focusComposerEnd, FOCUS_AFTER_COMMIT_MS);
  }, [
    clearDeferredUnsentDraft,
    conversationId,
    deferredUnsentDraft,
    focusComposerEnd,
    retireClipboardDraft,
    syncDraft,
    writeComposerMessage,
  ]);

  useEffect(() => {
    if (!deferredUnsentDraft || messageRef.current.trim()) return;
    setSendPendingFlag(false);
    retireClipboardDraft();
    writeComposerMessage(deferredUnsentDraft);
    syncDraft(deferredUnsentDraft);
    setLocalNotice(restoredDraftNotice());
    clearDeferredUnsentDraft(conversationId);
  }, [
    clearDeferredUnsentDraft,
    retireClipboardDraft,
    conversationId,
    deferredUnsentDraft,
    message,
    syncDraft,
    writeComposerMessage,
  ]);

  /**
   * A send the guard refused is parked in the store under its own fingerprint,
   * never under a conversation id, so this runs on EVERY mount and on every
   * `conversationId` change as well as when the slot itself changes. That is
   * the point: the block happens while a first turn is still creating its
   * conversation, and both the placeholder rename and the empty-state to
   * in-conversation swap land between the block and the moment a composer can
   * hold the text. Whichever instance is on screen when the dust settles reads
   * the slot and hands it back.
   *
   * Declared AFTER the conversation-draft effect so a rename cannot overwrite
   * what this restores: React runs effect bodies in declaration order within a
   * commit, and that one writes the incoming conversation's (empty) draft.
   *
   * The slot is not emptied here. It is released in `clearComposerState`, once
   * the restored text has actually left through a send or an explicit clear,
   * so a remount in between finds it still waiting.
   */
  useEffect(() => {
    if (!parkedSend) {
      restoredParkedSendRef.current = null;
      return;
    }
    const live = messageRef.current.trim();
    if (live && live !== parkedSend.content.trim()) {
      // The user typed something else in the meantime. Theirs is newer, so the
      // parked copy is stale and holding it would ambush a later remount.
      clearParkedSend(parkedSend.fingerprint);
      restoredParkedSendRef.current = null;
      return;
    }
    restoredParkedSendRef.current = parkedSend.fingerprint;
    // Only when THIS effect is the one putting the text back: the module-scope
    // pending flag is shared, and `live` already equal to `parkedSend.content`
    // means the guard's own caller never cleared the composer in the first
    // place (see `SEND_GUARD_BLOCKED` in WebChatPage's `handleSend`) -- an
    // earlier send this one collided with can still genuinely be in flight,
    // and clearing the flag here would hide its "Sending..." state instead of
    // this send's.
    if (live) return;
    setSendPendingFlag(false);
    retireClipboardDraft();
    writeComposerMessage(parkedSend.content);
    setLocalNotice(RESTORED_BLOCKED_SEND_NOTICE);
  }, [clearParkedSend, conversationId, parkedSend, writeComposerMessage, retireClipboardDraft]);

  /**
   * The queue belongs to its chat, as the draft does: leaving the chat leaves it
   * there, and a reload reads it back from the chat's draft record.
   */
  useEffect(() => {
    const left = queueOwnerShown;
    queueOwnerShown = queueOwner;
    if (left !== undefined && left !== queueOwner) {
      setEditingQueuedId(null);
      const waiting = selectQueuedFollowUps(left)(useChatStore.getState()) ?? [];
      if (waiting.some((item) => !item.steerId)) {
        setLocalNotice(
          tChat('followUps.leftWaiting', {
            defaultValue:
              'A queued message is still waiting in the chat you left. It is not sent until you open that chat again.',
          }),
        );
      }
    }
    if (isIncognitoRef.current) return;
    if (selectQueuedFollowUps(queueOwner)(useChatStore.getState()) !== undefined) return;
    const stored = readPersistedQueue(queueOwner);
    if (stored.length > 0) changeQueue(() => stored.map(restoreQueuedFollowUp));
  }, [changeQueue, queueOwner, setEditingQueuedId, tChat]);

  // Work kept through an ended session comes back once the account is known,
  // which can be after this composer has read its draft and queue.
  const draftAuthorRef = useRef(pageAuthorId());
  useEffect(
    () =>
      onKeptDraftsAdopted(() => {
        const author = pageAuthorId();
        const wasSomebodyElses =
          draftAuthorRef.current !== null && draftAuthorRef.current !== author;
        draftAuthorRef.current = author;
        if (isIncognitoRef.current) return;
        const draft = readPersistedDraft(persistedDraftOwnerRef.current);
        if ((draft || wasSomebodyElses) && draft !== messageRef.current)
          writeComposerMessage(draft);
        const stored = readPersistedQueue(queueOwner);
        if (stored.length > 0) changeQueue(() => stored.map(restoreQueuedFollowUp));
      }),
    [changeQueue, queueOwner, writeComposerMessage],
  );
  // What the account's other devices hold of this draft stays: only this page forgets it.
  useEffect(
    () =>
      onPageWordsForgotten(() => {
        retireClipboardDraft();
        clearAttachmentDraft();
        writeComposerMessage('');
        changeQueue(() => []);
      }),
    [changeQueue, clearAttachmentDraft, retireClipboardDraft, writeComposerMessage],
  );

  const queueWriteFailedRef = useRef(false);
  useEffect(() => {
    if (knownQueue === undefined) return;
    const stored = writePersistedQueue(
      queueOwner,
      isIncognito ? [] : knownQueue.map(toStoredQueuedMessage),
    );
    if (!stored && knownQueue.length > 0 && !queueWriteFailedRef.current) {
      setLocalNotice(DRAFT_NOT_SAVED_NOTICE);
    }
    queueWriteFailedRef.current = !stored;
  }, [isIncognito, knownQueue, queueOwner]);

  const deliverQueued = useCallback(
    (next: QueuedFollowUp) => {
      const [queuedContent, queuedFiles, queuedSkill, queuedMeta] = next.args;
      const scope = sendDraftScopeRef.current;
      const previous = queuedAdmissionRef.current.get(next.id);
      if (previous) previous.active = false;
      const admission = { active: true };
      queuedAdmissionRef.current.set(next.id, admission);
      const isCurrent = () =>
        admission.active &&
        sendDraftScopeRef.current === scope &&
        queuedFollowUpsRef.current.some((item) => item.id === next.id);
      const result = onSend(
        queuedContent,
        queuedFiles,
        queuedSkill,
        queuedMeta ? { ...queuedMeta, queuedFollowUp: true } : queuedMeta,
        isCurrent,
      );
      const finish = (outcome: ComposerSendResult) => {
        const currentAdmission = isCurrent();
        if (queuedAdmissionRef.current.get(next.id) === admission)
          queuedAdmissionRef.current.delete(next.id);
        if (outcome === false || outcome === SEND_GUARD_BLOCKED || !currentAdmission) return;
        changeQueue((current) => current.filter((item) => item.id !== next.id));
      };
      if (result instanceof Promise) void result.then(finish, () => finish(false));
      else finish(result);
    },
    [changeQueue, onSend],
  );

  // One message per finished turn, in the order they were written: a held one
  // keeps those behind it waiting too. A turn that stopped to ask is not finished;
  // sending now would close the question before anyone read it.
  // What was written behind a council waits for that council alone, and goes out
  // when it settles.
  const councilsSeenRef = useRef(unsettledCouncils);
  useEffect(() => {
    const seen = turnSeenRef.current;
    const councilsSeen = councilsSeenRef.current;
    turnSeenRef.current = { owner: queueOwner, active: isTurnActive };
    councilsSeenRef.current = unsettledCouncils;
    if (seen.owner !== queueOwner || isTurnActive || awaitingApproval) return;
    const settledNow = (id: string) => councilsSeen.includes(id) && !unsettledCouncils.includes(id);
    const next = queuedFollowUpsRef.current.find(({ awaits }) =>
      seen.active
        ? !awaits || !unsettledCouncils.includes(awaits)
        : awaits !== undefined && settledNow(awaits),
    );
    if (next && !next.held) deliverQueued(next);
  }, [awaitingApproval, deliverQueued, isTurnActive, queueOwner, unsettledCouncils]);

  const sendQueuedNow = useCallback(
    (id: string) => {
      const target = queuedFollowUpsRef.current.find((item) => item.id === id);
      if (!target || queuedAdmissionRef.current.get(id)?.active) return;
      deliverQueued(target);
    },
    [deliverQueued],
  );

  const cancelQueuedMessage = useCallback(
    (id: string) => {
      const admission = queuedAdmissionRef.current.get(id);
      if (admission) admission.active = false;
      if (editingQueuedIdRef.current === id) setEditingQueuedId(null);
      changeQueue((current) => current.filter((item) => item.id !== id));
    },
    [changeQueue, setEditingQueuedId],
  );

  const streamingRunId = useChatStore((state) => {
    const last = state.messages.at(-1);
    return last?.role === 'assistant' && last.isStreaming
      ? (last.metadata?.cloudAgentRun?.runId ?? null)
      : null;
  });
  const readSteerProgressIds = useChatStore((state) =>
    (state.messages.at(-1)?.metadata?.agentActivity?.entries ?? [])
      .flatMap((entry) =>
        entry.kind === 'progress' && isCloudAgentRunSteerProgressId(entry.progressId)
          ? [entry.progressId]
          : [],
      )
      .join(' '),
  );

  useEffect(() => {
    if (!readSteerProgressIds) return;
    const read = new Set(readSteerProgressIds.split(' '));
    const wasRead = (item: QueuedFollowUp) =>
      item.steerId !== undefined && read.has(cloudAgentRunSteerProgressId(item.steerId));
    if (!queuedFollowUps.some(wasRead)) return;
    changeQueue((current) => current.filter((item) => !wasRead(item)));
  }, [changeQueue, queuedFollowUps, readSteerProgressIds]);

  const steerQueuedMessage = useCallback(
    async (id: string) => {
      const target = queuedFollowUpsRef.current.find((item) => item.id === id);
      if (!target || target.steerId || !onSteerQueuedMessage) return;
      let steerId: string | null;
      try {
        steerId = await onSteerQueuedMessage(target.args[0]);
      } catch (error) {
        setLocalNotice(
          toUserMessage(error, 'Your message did not reach the running reply. It is still queued.'),
        );
        return;
      }
      if (!steerId) {
        setLocalNotice('This reply cannot take a message now, so yours sends when it finishes.');
        return;
      }
      changeQueue((current) =>
        current.map((item) => (item.id === id ? { ...item, steerId, held: false } : item)),
      );
    },
    [changeQueue, onSteerQueuedMessage],
  );

  const canSteerQueued = useCallback(
    (queued: QueuedFollowUp) =>
      Boolean(onSteerQueuedMessage) &&
      (streamingRunId !== null || (agentRedirect !== undefined && isTurnActive)) &&
      !queued.steerId &&
      queued.id !== editingQueuedId &&
      queued.args[0].trim().length > 0 &&
      !queued.args[1]?.length &&
      !queued.lostFiles,
    [onSteerQueuedMessage, streamingRunId, agentRedirect, isTurnActive, editingQueuedId],
  );

  const autoSteeredIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    for (const queued of queuedFollowUps) {
      if (queued.held || autoSteeredIdsRef.current.has(queued.id)) continue;
      const state = resolveFollowUpState(
        followUpBehavior,
        queued.invertFollowUp,
        canSteerQueued(queued),
      );
      if (state !== 'steering') continue;
      autoSteeredIdsRef.current.add(queued.id);
      void steerQueuedMessage(queued.id);
    }
  }, [canSteerQueued, followUpBehavior, queuedFollowUps, steerQueuedMessage]);

  const editQueuedMessage = useCallback(
    (id: string) => {
      const target = queuedFollowUpsRef.current.find((item) => item.id === id);
      if (!target) return;
      const admission = queuedAdmissionRef.current.get(id);
      if (admission) admission.active = false;
      setEditingQueuedId(id);
      changeQueue((current) =>
        current.map((item) => (item.id === id ? { ...item, held: true } : item)),
      );
      retireClipboardDraft();
      writeComposerMessage(target.args[0]);
      const attachmentsToRestore = target.args[1];
      if (attachmentsToRestore && attachmentsToRestore.length > 0) {
        addChatAttachments([...attachmentsToRestore]);
      }
      focusComposer();
    },
    [
      addChatAttachments,
      changeQueue,
      focusComposer,
      retireClipboardDraft,
      setEditingQueuedId,
      writeComposerMessage,
    ],
  );

  /**
   * A queued follow-up keeps its tools editable while it waits. This keeps the
   * queued snapshot in step with the controls (the snapshot exists so a queue
   * flush can never pick up options from a different conversation) and
   * publishes the resulting tool list.
   */
  useEffect(() => {
    // Only the most recently queued message follows the visible toggles: those
    // controls describe what the composer would send NOW, and rewriting an
    // older queued message's options from them would silently change a choice
    // the user already made for it.
    const pending = queuedFollowUpsRef.current.at(-1);
    if (!pending || pending.restored) return;
    const [text, files, skillId, meta] = pending.args;
    if (!meta) return;
    const { officeOutputFormat: _queuedOutputFormat, ...queuedMeta } = meta;
    const nextMeta: ComposerSendMeta = {
      ...queuedMeta,
      workMode: sendWorkMode,
      webSearchEnabled,
      researchEnabled,
      codeExecutionEnabled,
      officeCreationEnabled,
      ...(officeCreationEnabled && officeOutputFormat ? { officeOutputFormat } : {}),
      thinkingEnabled,
      thinkingEffort,
      styleInstruction: getStyleInstruction(responseStyle, activeCustomStyleId, responseLength),
    };
    const toolsLabel = activeToolLabels.length > 0 ? activeToolLabels.join(', ') : null;
    changeQueue((current) =>
      current.map((item) =>
        item.id === pending.id
          ? { ...item, args: [text, files, skillId, nextMeta], toolsLabel }
          : item,
      ),
    );
  }, [
    activeToolLabels,
    changeQueue,
    sendWorkMode,
    webSearchEnabled,
    researchEnabled,
    codeExecutionEnabled,
    officeCreationEnabled,
    officeOutputFormat,
    thinkingEnabled,
    thinkingEffort,
    composerSelectedModelId,
    modelSupportsThinkingCap,
    responseStyle,
    responseLength,
    activeCustomStyleId,
  ]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      const composing = isImeComposingKey(e.nativeEvent);

      // Forward navigation keys to SlashCommandMenu when open
      if (showSlashMenu && !composing) {
        const consumed = slashMenuRef.current?.handleKey(e.key);
        if (consumed) {
          e.preventDefault();
          return;
        }
      }

      // The mention menu only owns navigation keys while it actually has rows
      // to navigate; an empty menu must never swallow Enter and strand a
      // message the user meant to send.
      if (showMentions && mentionItems.length > 0 && !composing) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setMentionIndex((prev) => (prev >= mentionItems.length - 1 ? 0 : prev + 1));
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setMentionIndex((prev) => (prev <= 0 ? mentionItems.length - 1 : prev - 1));
          return;
        }
        if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
          e.preventDefault();
          commitActiveMention();
          return;
        }
      }

      if (
        e.key === 'ArrowUp' &&
        onEditLastMessage &&
        !message &&
        attachments.length === 0 &&
        !showMentions &&
        !showSlashMenu &&
        !composing
      ) {
        e.preventDefault();
        onEditLastMessage();
        return;
      }

      if (!composing && !showSlashMenu) {
        if (matchesComposerShortcut(e, 'composer-add-files')) {
          e.preventDefault();
          if (!attachmentsUnavailable) {
            starterAttachArmedRef.current = false;
            fileInputRef.current?.click();
          }
          return;
        }
        if (matchesComposerShortcut(e, 'composer-toggle-dictation')) {
          e.preventDefault();
          if (dictationActive) stopDictation();
          else startDictation();
          return;
        }
      }

      if (
        !composing &&
        !showSlashMenu &&
        matchesShortcut(e, COMPOSER_FOLLOW_UP_INVERT_SHORTCUT, safePlatform.isMac())
      ) {
        e.preventDefault();
        handleSubmitInverted();
        return;
      }

      // Plain Enter sends and Shift+Enter inserts a newline (the ChatGPT/Claude
      // convention); with Send with Enter off, Enter inserts a newline and only
      // Cmd/Ctrl+Enter sends. Never submit while a picker owns Enter (slash) or
      // mid-IME-composition (e.g. CJK candidates).
      if (
        e.key === 'Enter' &&
        !e.shiftKey &&
        !composing &&
        !showSlashMenu &&
        (sendWithEnter || e.metaKey || e.ctrlKey)
      ) {
        e.preventDefault();
        handleSubmit();
      }

      if (e.key === 'Escape') {
        const menuWasOpen = showMentions || showOverflowMenu || showSlashMenu;
        setShowMentions(false);
        setShowOverflowMenu(false);
        setShowSlashMenu(false);
        if (!menuWasOpen && composerExpanded) {
          e.preventDefault();
          setComposerExpanded(false);
          return;
        }
        if (!menuWasOpen && isTurnActive) {
          e.preventDefault();
          e.stopPropagation();
          handleStop();
        }
      }
    },
    [
      handleSubmit,
      sendWithEnter,
      handleSubmitInverted,
      handleStop,
      isTurnActive,
      message,
      attachments.length,
      onEditLastMessage,
      showMentions,
      showOverflowMenu,
      showSlashMenu,
      mentionItems.length,
      commitActiveMention,
      composerExpanded,
      attachmentsUnavailable,
      dictationActive,
      stopDictation,
      startDictation,
    ],
  );

  const toggleComposerExpanded = useCallback(() => {
    setComposerExpanded((current) => !current);
    focusComposer();
  }, [focusComposer]);

  const handleComposerFieldKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== KEY_ESCAPE || event.defaultPrevented || !composerExpanded) return;
      if (showMentions || showOverflowMenu || showSlashMenu) return;
      event.preventDefault();
      setComposerExpanded(false);
      focusComposer();
    },
    [composerExpanded, focusComposer, showMentions, showOverflowMenu, showSlashMenu],
  );

  const hasContent = Boolean(message.trim() || attachments.length > 0);
  const showExpandControl = composerExpanded || composerExpandable;
  const composerStacked =
    Boolean(emptyState) || composerExpanded || composerWrapsLines || composerNarrow;
  const mediaControlsWrap = imageMode || videoMode;
  const imageAspectLabel =
    imageAspectOptions.find((option) => option.id === effectiveImageAspectRatio)?.label ?? 'Auto';
  const imageOperationLabel =
    IMAGE_EDIT_OPERATIONS.find((option) => option.id === effectiveImageOperation)?.label ?? '';
  const expandControlLabel = composerExpanded
    ? tChat('composer.collapseInput', { defaultValue: 'Collapse message input' })
    : tChat('composer.expandInput', { defaultValue: 'Expand message input' });
  const usageBlockResetLabel = usageBlockResetAt
    ? formatUsageResetIn(usageBlockResetAt, usageBlockNowMs)
    : null;
  const freeLimitResetAtMoment = usageBlockResetAt
    ? freeLimitResetMoment(usageBlockResetAt, usageBlockNowMs)
    : null;
  const freeLimitNotice = freeLimitResetAtMoment ? (
    <>
      {/* Below 22rem the lead is read aloud but not shown, so the reset stays on one line beside Upgrade. */}
      <span className="sr-only @[22rem]:not-sr-only">{FREE_LIMIT_LEAD}</span>
      Resets {freeLimitResetAtMoment}
    </>
  ) : (
    FREE_LIMIT_NOTICE
  );
  const [usageResetReminder, setUsageResetReminder] = useState<
    UsageResetReminderOutcome | 'pending' | null
  >(null);
  useEffect(() => {
    setUsageResetReminder(null);
  }, [usageBlockResetAt]);
  const onRemindAtReset = usageBlockResetAt ? usageBlock?.onRemindAtReset : undefined;
  const handleRemindAtReset = useCallback(() => {
    if (!onRemindAtReset) return;
    setUsageResetReminder('pending');
    void onRemindAtReset().then(setUsageResetReminder);
  }, [onRemindAtReset]);

  const sendBlockedByUsage = Boolean(usageBlock && !usageBlock.allowsRetry);
  const composerDisabled = disabled || trialExhausted || sendBlockedByUsage;
  const selectedMediaModelUnavailable =
    (imageMode &&
      !selectedImageIsPromotional &&
      (imageModelId === IMAGE_MODEL_AUTOMATIC
        ? !paidImageModelAvailable
        : mediaAdmissionFor(imageModelId)?.state !== 'enabled')) ||
    (videoMode &&
      !selectedVideoIsPromotional &&
      mediaAdmissionFor(videoModelId)?.state !== 'enabled');

  const messageLength = message.length;
  const showCharCounter = messageLength >= COMPOSER_COUNTER_THRESHOLD;
  const charCounterExceeded = messageLength >= COMPOSER_MAX_CHARS;

  const sendButtonMode = isTurnActive ? 'stop' : 'send';

  const savedConversationProjectId = useChatStore((s) => {
    const saved = conversationId
      ? s.conversations.find((conversation) => conversation.id === conversationId)
      : undefined;
    return saved ? (saved.projectId ?? null) : undefined;
  });
  const turnProjectId =
    savedConversationProjectId === undefined ? newChatProjectId : savedConversationProjectId;
  const unsavedChatProjectId = savedConversationProjectId === undefined ? newChatProjectId : null;
  const earlierAttachments = useChatStore(
    (s) =>
      handsOverToAuto &&
      Boolean(conversationId) &&
      s.activeConversationId === conversationId &&
      s.messages.some((entry) => (entry.attachments?.length ?? 0) > 0),
  );
  const freeModelNotes = useMemo(
    () =>
      freeModelTurnNotes({
        modelId: mediaModeActive ? null : composerSelectedModelId,
        handoffReason,
        autoModelName: getModelMetadata(getBestAutoModeForTier(subscriptionTier))?.name ?? 'Auto',
        inProject: Boolean(turnProjectId),
        earlierAttachments,
        connectorsOn: connectedConnectorOptions.some(
          (connector) => !disabledConnectorIds.includes(connector.toolId),
        ),
      }),
    [
      mediaModeActive,
      composerSelectedModelId,
      handoffReason,
      subscriptionTier,
      turnProjectId,
      earlierAttachments,
      connectedConnectorOptions,
      disabledConnectorIds,
    ],
  );

  const sendDisabledReason = useMemo(() => {
    if (online === false) return SEND_REASON.offline;
    if (usageBlock && !usageBlock.allowsRetry) return usageBlock.reason || SEND_REASON.usageBlocked;
    if (trialExhausted) return SEND_REASON.trialExhausted;
    if (disabled) return SEND_REASON.unavailable;
    if (selectedMediaModelUnavailable) return SEND_REASON.modelUnavailable;
    if (
      mediaAttachmentConflict ||
      imageEditConflict ||
      hasAttachmentConflict ||
      localAttachmentConflict ||
      councilAttachmentConflict
    ) {
      return SEND_REASON.attachmentConflict;
    }
    if (localProjectConflict) return LOCAL_MODEL_PROJECT_REFUSAL;
    if (searchAllowanceBlocksSend) return SEND_REASON.searchAllowanceExhausted;
    if (attachmentSendBlock) return attachmentSendBlock;
    return undefined;
  }, [
    attachmentSendBlock,
    usageBlock,
    trialExhausted,
    disabled,
    selectedMediaModelUnavailable,
    mediaAttachmentConflict,
    imageEditConflict,
    hasAttachmentConflict,
    localAttachmentConflict,
    councilAttachmentConflict,
    localProjectConflict,
    searchAllowanceBlocksSend,
    online,
  ]);

  /**
   * + button indicator.
   *
   * The count is derived from the same explicit options that remain in this
   * menu, so the tint, badge, accessible name, and row checkmarks cannot
   * disagree. Automatic search and model-owned reasoning deliberately do not
   * count here because neither is a + menu setting.
   */
  const overflowActiveOptions: Array<{ label: string; Icon: React.ElementType }> = [];
  if (selectedSkillName) {
    overflowActiveOptions.push({ label: `Skill: ${selectedSkillName}`, Icon: BookOpen });
  }
  if (codeExecutionEnabled) {
    overflowActiveOptions.push({ label: 'Run code', Icon: Terminal });
  }
  if (officeCreationEnabled) {
    overflowActiveOptions.push({
      label: officeOutputFormat ? CHAT_OUTPUT_FORMAT_LABEL[officeOutputFormat] : 'Office files',
      Icon: FileText,
    });
  }
  if (activeStyleName) {
    overflowActiveOptions.push({
      label: `${tChat('composer.style', { defaultValue: 'Style' })}: ${activeStyleName}`,
      Icon: Palette,
    });
  }
  // Temporary chat deliberately does not join this chip: the composer face
  // keeps plus, mode pill, model trigger, mic and send, and the state already
  // surfaces in the page header instead.
  const overflowActiveCount = overflowActiveOptions.length;
  const hasOverflowActive = overflowActiveCount > 0;
  const primaryOverflowActive = overflowActiveOptions[0];
  const PrimaryOverflowIcon = primaryOverflowActive?.Icon;

  // safe-area-bottom-additive keeps the send button clear of
  // the iOS home indicator. layout.tsx sets viewportFit:'cover', which makes a
  // missing inset worse rather than neutral. The inset below is the soft
  // keyboard on a browser that does not resize the layout viewport for it.
  return (
    <div
      data-testid="chat-composer"
      className="chat-composer-container @container/composer relative w-full pb-4 safe-area-bottom-additive sticky bottom-0 z-[var(--z-content-sticky)] bg-[var(--chat-bg)] md:static md:bg-transparent"
      style={
        softKeyboardInset > 0 ? { transform: `translateY(-${softKeyboardInset}px)` } : undefined
      }
      data-soft-keyboard-inset={softKeyboardInset > 0 ? softKeyboardInset : undefined}
    >
      {showMistakesReminder && (
        <p
          data-testid="composer-mistakes-reminder-above"
          className="mb-1.5 text-center text-caption text-[var(--chat-text-muted)] @md/composer:hidden"
        >
          {MISTAKES_REMINDER}
        </p>
      )}
      <DragDropOverlay onDrop={handleFileDrop} maxFiles={attachmentsPerMessage} />
      {leaveLocalModelDialog}

      {endTemporaryChatDialog}
      {councilSetupOpen ? (
        <CouncilSetup
          config={councilConfig}
          objective={message}
          conversationId={conversationId ?? null}
          projectId={unsavedChatProjectId}
          onClose={(config, limit) => {
            setCouncilSetupOpen(false);
            councilShownRef.current = { config, conversationId, limit };
            setComposerToggles({ councilConfig: config });
          }}
          onTurnOff={() => {
            setCouncilSetupOpen(false);
            setComposerToggles({ councilEnabled: false });
          }}
          {...(onUpgradeRequest ? { onUpgradeRequest: () => onUpgradeRequest() } : {})}
        />
      ) : null}

      {councilArmed && !councilSetupOpen ? (
        <CouncilComposerCost
          config={councilConfig}
          objective={message}
          conversationId={conversationId ?? null}
          projectId={unsavedChatProjectId}
          onLimit={keepCouncilLimit}
        />
      ) : null}

      {statusLines && (
        <div
          role="status"
          data-testid="composer-status-panel"
          className="mb-2 flex items-start gap-3 rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
        >
          <dl className="grid min-w-0 flex-1 grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {statusLines.map((line) => (
              <React.Fragment key={line.label}>
                <dt>{line.label}</dt>
                <dd className="min-w-0 truncate text-foreground">{line.value}</dd>
              </React.Fragment>
            ))}
          </dl>
          <button
            type="button"
            className="shrink-0 font-medium text-[var(--chat-accent-primary-text)] underline underline-offset-2 transition-colors hover:no-underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              setStatusLines(null);
              openSettings('usage');
            }}
          >
            Usage details
          </button>
          <button
            type="button"
            aria-label="Close status"
            className="shrink-0 text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setStatusLines(null)}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {localNotice && (
        <div
          role="alert"
          className="mb-2 rounded-xl border border-border bg-card px-3 py-2 text-xs text-warning-text"
        >
          {localNotice}
        </div>
      )}

      {pastedTextUndo && attachments.includes(pastedTextUndo.file) && (
        <div
          role="status"
          data-testid="pasted-text-notice"
          className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
        >
          <span>
            That paste was long, so it was attached as {pastedTextUndo.file.name} instead of filling
            the message box.
          </span>
          <button
            type="button"
            data-testid="pasted-text-undo"
            className="font-medium text-[var(--chat-accent-primary-text)] underline underline-offset-2 transition-colors hover:no-underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              const index = attachments.indexOf(pastedTextUndo.file);
              if (index >= 0) removeDraftFile(index);
              putBackPastedText(pastedTextUndo.text, 'end');
              setPastedTextUndo(null);
              focusComposer();
            }}
          >
            Put it back in the message
          </button>
          <button
            type="button"
            aria-label="Dismiss paste notice"
            className="ms-auto text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setPastedTextUndo(null)}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {visibleHeldPaste !== null && (
        <div
          role="alert"
          data-testid="held-paste-notice"
          className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-border bg-card px-3 py-2 text-xs text-warning-text"
        >
          <span>
            {tChat('composerPaste.tooLong', {
              count: visibleHeldPaste.length.toLocaleString(),
              limit: COMPOSER_MAX_CHARS.toLocaleString(),
              defaultValue:
                'This paste has {{count}} characters, more than the {{limit}} a message can hold, so it was kept out of the message.',
            })}{' '}
            {heldPasteAttachable
              ? tChat('composerPaste.attachInstead', {
                  defaultValue: 'Attach it as a file to send all of it.',
                })
              : videoMode
                ? tChat('composerPaste.leaveVideoMode', {
                    defaultValue:
                      'Video mode cannot take it as a file. Leave video mode to attach it.',
                  })
                : imageMode
                  ? tChat('composerPaste.leaveImageMode', {
                      defaultValue:
                        'Image mode cannot take it as a file. Leave image mode to attach it.',
                    })
                  : tChat('composerPaste.textOnlyModel', {
                      defaultValue:
                        'This model takes text only. Choose Free Auto to attach it as a file.',
                    })}
          </span>
          {heldPasteAttachable && (
            <button
              type="button"
              data-testid="held-paste-attach"
              className="font-medium text-[var(--chat-accent-primary-text)] underline underline-offset-2 transition-colors hover:no-underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={attachHeldPaste}
            >
              {tChat('composerPaste.attach', { defaultValue: 'Attach as a file' })}
            </button>
          )}
          <button
            type="button"
            aria-label={tChat('composerPaste.discard', { defaultValue: 'Discard this paste' })}
            className="ms-auto text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setHeldPaste(null)}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {pastedCodeUndo && (
        <div
          role="status"
          data-testid="pasted-code-notice"
          className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
        >
          <span>That paste looked like code, so it was wrapped in a code block.</span>
          <button
            type="button"
            data-testid="pasted-code-undo"
            className="font-medium text-[var(--chat-accent-primary-text)] underline underline-offset-2 transition-colors hover:no-underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => {
              writeComposerMessage(
                messageRef.current.replace(pastedCodeUndo.fenced, pastedCodeUndo.raw),
              );
              setPastedCodeUndo(null);
              focusComposerEnd();
            }}
          >
            Paste as plain text
          </button>
          <button
            type="button"
            aria-label="Dismiss code paste notice"
            className="ms-auto text-muted-foreground transition-colors hover:text-foreground focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setPastedCodeUndo(null)}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {queuedFollowUps.length > 0 && (
        <ul aria-label="Queued messages" className="mb-2 flex flex-col gap-1.5">
          {queuedFollowUps.map((queued, index) => {
            const preview = queuedFollowUpPreview(queued);
            const editing = queued.id === editingQueuedId;
            const steered = queued.steerId !== undefined && isTurnActive;
            const canSendNow =
              !isTurnActive &&
              !editing &&
              (queued.args[0].trim().length > 0 || Boolean(queued.args[1]?.length));
            return (
              <li
                key={queued.id}
                className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
                data-testid="queued-followup"
              >
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">
                  {steered
                    ? `${agentRedirect ? `Sent to ${agentRedirect.agentName}` : STEERED_ROW_LEAD}: `
                    : editing
                      ? `${tChat('followUps.editing', { defaultValue: 'Editing' })}: `
                      : queuedFollowUps.length > 1
                        ? `${QUEUED_ROW_LEAD} ${index + 1} of ${queuedFollowUps.length}: `
                        : `${QUEUED_ROW_LEAD}: `}
                  {preview}
                  {queued.toolsLabel && (
                    <span className="ms-1 text-[var(--chat-text-muted)]">{queued.toolsLabel}</span>
                  )}
                  {queued.lostFiles && (
                    <span className="ms-1 text-[var(--chat-text-muted)]">
                      ,{' '}
                      {tChat('followUps.attachAgain', {
                        defaultValue: 'Attach again: {{files}}',
                        files: queued.lostFiles.join(', '),
                      })}
                    </span>
                  )}
                </span>
                {canSteerQueued(queued) ? (
                  <button
                    type="button"
                    onClick={() => void steerQueuedMessage(queued.id)}
                    className={QUEUED_ROW_BUTTON_CLASS}
                    aria-label={`Steer the running reply with: ${preview}`}
                  >
                    Steer
                  </button>
                ) : null}
                {canSendNow ? (
                  <button
                    type="button"
                    onClick={() => sendQueuedNow(queued.id)}
                    className={QUEUED_ROW_BUTTON_CLASS}
                    aria-label={`${tChat('followUps.sendNow', { defaultValue: 'Send now' })}: ${preview}`}
                  >
                    {tChat('followUps.sendNow', { defaultValue: 'Send now' })}
                  </button>
                ) : null}
                {steered ? null : (
                  <>
                    <button
                      type="button"
                      onClick={() => editQueuedMessage(queued.id)}
                      className={QUEUED_ROW_BUTTON_CLASS}
                      aria-label={`Edit queued message: ${preview}`}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => cancelQueuedMessage(queued.id)}
                      className={QUEUED_ROW_BUTTON_CLASS}
                      aria-label={`Cancel queued message: ${preview}`}
                    >
                      Cancel
                    </button>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {deferredUnsentDraft && (
        <div
          role="status"
          data-testid="unsent-waiting"
          className="mb-2 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground"
        >
          <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">
            {tChat('followUps.notSent', { defaultValue: 'Not sent' })}: {deferredUnsentDraft}
          </span>
          <button
            type="button"
            onClick={putDeferredDraftBack}
            className={QUEUED_ROW_BUTTON_CLASS}
            aria-label={`${tChat('followUps.putBack', { defaultValue: 'Put in the message box' })}: ${deferredUnsentDraft}`}
          >
            {tChat('followUps.putBack', { defaultValue: 'Put in the message box' })}
          </button>
        </div>
      )}

      {!trialExhausted && usageBlock && activeTaskRerun && (
        <WorkUsageCard
          creditTopUpTier={usageBlock.creditTopUpTier}
          action={
            usageBlock.onRecover && usageBlock.actionLabel
              ? { label: usageBlock.actionLabel, onSelect: usageBlock.onRecover }
              : undefined
          }
          resetLabel={usageBlockResetLabel}
          footer={
            onRemindAtReset ? (
              usageResetReminder && usageResetReminder !== 'pending' ? (
                <span role="status" data-testid="composer-usage-reminder-status">
                  {USAGE_RESET_REMINDER_COPY[usageResetReminder]}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleRemindAtReset}
                  disabled={usageResetReminder === 'pending'}
                  aria-busy={usageResetReminder === 'pending'}
                  className="inline-flex min-h-6 items-center gap-1.5 rounded-sm font-semibold text-[var(--chat-text-primary)] underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)] disabled:cursor-wait"
                >
                  {usageResetReminder === 'pending' ? <Spinner size="sm" aria-hidden /> : null}
                  Notify me when it resets
                </button>
              )
            ) : undefined
          }
        />
      )}

      {/* Selected Skill Badge */}
      {selectedSkillName && (
        <div className="mb-2 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-success-text">
            /{selectedSkillName}
            <button
              onClick={(event) => {
                focusComposerAfterKey(event);
                setSelectedSkillName(null);
              }}
              className="rounded-compact p-0.5 hover:bg-muted"
              aria-label={`Remove ${selectedSkillName} skill`}
            >
              <X className="h-4 w-4" />
            </button>
          </span>
        </div>
      )}

      {selectedMcpContext && (
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {selectedMcpContext.prompt ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-info-text">
              Prompt: {selectedMcpContext.prompt.name}
            </span>
          ) : null}
          {(selectedMcpContext.resources ?? []).map((resource) => (
            <span
              key={`${resource.connectorId}:${resource.uri}`}
              className="inline-flex max-w-64 items-center gap-1.5 truncate rounded-md border border-border bg-card px-2.5 py-1 text-xs text-info-text"
            >
              Resource: {resource.name ?? resource.uri}
            </span>
          ))}
          <button
            type="button"
            onClick={(event) => {
              focusComposerAfterKey(event);
              setSelectedMcpContext(null);
            }}
            className="rounded-compact p-1 text-muted-foreground hover:bg-muted"
            aria-label="Remove selected connector context"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Working Folder Chip, desktop-only capability; absent on web/mobile.
          When the unified "Project or folder" picker is present its chip shows
          the folder selection instead, so this standalone chip only renders on
          surfaces without the picker. */}
      {!projectPicker && canUseWorkingDirectory && folderName && (
        <div className="mb-2 flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1 text-xs text-warning-text">
            <FolderOpen className="h-4 w-4 shrink-0" />
            {folderName}
            <button
              type="button"
              onClick={clearFolder}
              className="rounded-compact p-0.5 hover:bg-muted"
              aria-label="Clear working folder"
            >
              <X className="h-4 w-4" />
            </button>
          </span>
        </div>
      )}

      {/* Files staged before the user entered image or video mode (the + menu
          switches mode without touching the attachment list) block the send
          rather than being dropped. */}
      {mediaAttachmentConflict && (
        <div
          role="alert"
          className="mb-2 rounded-xl border border-border bg-card p-3 text-sm"
          data-testid="media-attachment-conflict"
        >
          <p className="text-foreground">
            {videoMode && videoInputLimit > 0
              ? `Video takes up to ${videoInputLimit} PNG, JPEG or WebP images.`
              : plural(
                  'counts.mediaAttachmentsUnused',
                  unusedMediaAttachments.length,
                  {
                    one: 'The attached file is not used here: {{mode}} generation works from your prompt only.',
                    other:
                      'The attached files are not used here: {{mode}} generation works from your prompt only.',
                  },
                  { mode: mediaModeNoun.toLowerCase() },
                )}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {videoMode && videoInputLimit === 0 && videoInputCapableModel && (
              <button
                type="button"
                onClick={() => setVideoModelId(videoInputCapableModel.id)}
                className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium"
              >
                {`Use ${videoInputCapableModel.label}`}
              </button>
            )}
            <button
              type="button"
              onClick={(event) => {
                focusComposerAfterKey(event);
                for (let index = attachments.length - 1; index >= 0; index -= 1) {
                  if (unusedMediaAttachments.includes(attachments[index]!)) removeDraftFile(index);
                }
              }}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
            >
              {plural('counts.removeAttachments', unusedMediaAttachments.length, {
                one: 'Remove attachment',
                other: 'Remove attachments',
              })}
            </button>
            <button
              type="button"
              onClick={() => {
                if (imageMode) setImageMode(false);
                else setVideoMode(false);
              }}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium"
            >
              Leave {mediaModeNoun.toLowerCase()} mode
            </button>
          </div>
        </div>
      )}

      {councilAttachmentConflict && (
        <div
          role="alert"
          className="mb-2 rounded-xl border border-border bg-card p-3 text-sm"
          data-testid="council-attachment-conflict"
        >
          <p className="text-foreground">
            {tChat('council.composer.files', {
              defaultValue: 'Council reads the text of this chat, not attached files.',
            })}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={clearAttachments}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground pointer-coarse:min-h-11"
            >
              {plural('counts.removeAttachments', attachments.length, {
                one: 'Remove attachment',
                other: 'Remove attachments',
              })}
            </button>
            <button
              type="button"
              onClick={() => setComposerToggles({ councilEnabled: false })}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium pointer-coarse:min-h-11"
            >
              {tChat('council.setup.turnOff', { defaultValue: 'Turn off Council' })}
            </button>
          </div>
        </div>
      )}

      {imageEditConflict && (
        <div
          role="alert"
          className="mb-2 rounded-xl border border-border bg-card p-3 text-sm"
          data-testid="image-edit-conflict"
        >
          <p className="text-foreground">
            {`${availableImageModels.find((model) => model.id === imageModelId)?.label ?? 'This model'} cannot edit an attached image.`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {editCapableImageModel ? (
              <button
                type="button"
                onClick={() => {
                  setExplicitImageModel(editCapableImageModel.id);
                  setImageModelId(editCapableImageModel.id);
                }}
                className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
              >
                {`Use ${editCapableImageModel.label}`}
              </button>
            ) : null}
            <button
              type="button"
              onClick={(event) => {
                focusComposerAfterKey(event);
                clearAttachments();
              }}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium"
            >
              {plural('counts.removeAttachments', attachments.length, {
                one: 'Remove attachment',
                other: 'Remove attachments',
              })}
            </button>
          </div>
        </div>
      )}

      {localProjectConflict && (
        <div
          role="status"
          data-testid="local-model-project-conflict"
          className="mb-2 rounded-xl border border-border bg-card p-3 text-sm"
        >
          <p className="text-foreground">{LOCAL_MODEL_PROJECT_REFUSAL}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => leaveLocalModel()}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
            >
              Switch to a cloud model
            </button>
          </div>
        </div>
      )}

      {temporaryPreferenceSetAside && (
        <p role="status" className="mb-2 px-2 text-xs text-muted-foreground">
          {TEMPORARY_CHAT_PROJECT_NOTICE}
        </p>
      )}

      {localAttachmentConflict && (
        <div
          role="alert"
          data-testid="local-attachment-conflict"
          className="mb-2 rounded-xl border border-border bg-card p-3 text-sm"
        >
          <p className="text-foreground">{LOCAL_ATTACHMENT_REFUSAL}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="local-attachment-switch-cloud"
              onClick={() => leaveLocalModel()}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
            >
              Switch to a cloud model
            </button>
            <button
              type="button"
              data-testid="local-attachment-remove"
              onClick={(event) => {
                focusComposerAfterKey(event);
                clearAttachments();
              }}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium"
            >
              {plural('counts.removeAttachments', attachments.length, {
                one: 'Remove attachment',
                other: 'Remove attachments',
              })}
            </button>
          </div>
        </div>
      )}

      {checkFreeSearchAllowance && searchAllowance.status === 'exhausted' && (
        <div
          role="alert"
          className="mb-2 rounded-xl border border-border bg-card p-3 text-sm text-foreground"
        >
          Your Free plan has used its {searchAllowance.limit} web searches{' '}
          {searchAllowance.windowDays === 1 ? 'for today' : 'for this week'}. You can keep chatting
          without web search
          {searchAllowance.resetsAt
            ? `, and searches are available again on ${describePlanCountReset(new Date(searchAllowance.resetsAt))}.`
            : ' or try again later.'}
        </div>
      )}

      {checkFreeSearchAllowance && searchAllowance.status === 'checking' && (
        <p role="status" className="mb-2 px-2 text-xs text-muted-foreground">
          Checking Free web-search availability…
        </p>
      )}

      {checkFreeSearchAllowance &&
        (searchAllowance.status === 'unknown' || searchAllowance.status === 'unavailable') && (
          <div
            role="status"
            className="mb-2 rounded-xl border border-border bg-card p-3 text-sm text-foreground"
          >
            Search availability could not be checked. You can try sending, but search may be
            unavailable.{' '}
            <button
              type="button"
              onClick={retrySearchAllowance}
              className="ms-2 font-medium text-[var(--chat-accent-primary-text)] underline underline-offset-2"
            >
              Check again
            </button>
          </div>
        )}

      <FreeModelTurnNotes notes={freeModelNotes} />

      {hasAttachmentConflict && (
        <div role="alert" className="mb-2 rounded-xl border border-border bg-card p-3 text-sm">
          <p className="text-foreground">
            {promotionalAttachmentConflict
              ? promotionalVisionChat
                ? 'This free model accepts images only. Switch to Free Auto for other files, or remove the attachment.'
                : 'This free model accepts text only. Switch to Free Auto to send files, or remove the attachment.'
              : attachmentConflictKind === 'image'
                ? "The selected model can't read the attached image. Switch to Auto, choose an image-capable model, or remove the image."
                : attachmentConflictKind === 'document'
                  ? "The selected model can't read the attached document. Switch to Auto, choose a document-capable model, or remove the file."
                  : "The selected model can't read the attached image and document. Switch to Auto, choose a multimodal model, or remove the files."}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const autoModelId = getAllowedAutoModesForTier(subscriptionTier)[0];
                if (autoModelId) void selectCompatibleModel(autoModelId);
              }}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
            >
              {promotionalAttachmentConflict ? 'Use Free Auto' : 'Use Auto'}
            </button>
            <button
              type="button"
              onClick={(event) => {
                focusComposerAfterKey(event);
                clearAttachments();
                setShowCompatibleModels(false);
              }}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium"
            >
              Remove attachments
            </button>
            {!promotionalAttachmentConflict && (
              <button
                type="button"
                onClick={() => setShowCompatibleModels((open) => !open)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium"
              >
                Choose a compatible model
              </button>
            )}
          </div>
          {showCompatibleModels && !promotionalAttachmentConflict && (
            <div className="mt-2 max-h-40 overflow-y-auto rounded-lg border border-border bg-popover p-1">
              {compatibleModels.length === 0 && (
                <div className="px-2 py-2 text-xs text-muted-foreground">
                  <p>No model on your plan can read this attachment.</p>
                  {onUpgradeRequest && (
                    <button
                      type="button"
                      onClick={() => onUpgradeRequest()}
                      className="mt-1 font-medium text-[var(--chat-accent-primary-text)] underline underline-offset-2"
                    >
                      See plans with multimodal models
                    </button>
                  )}
                </div>
              )}
              {compatibleModels.map((model) => (
                <button
                  key={model.id}
                  type="button"
                  aria-label={`Use ${model.name}`}
                  onClick={() => {
                    void selectCompatibleModel(model.id).then((saved) => {
                      if (saved) setShowCompatibleModels(false);
                    });
                  }}
                  className="block w-full rounded-md px-2 py-1.5 text-start text-xs hover:bg-muted"
                >
                  {model.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {trialExhausted ? (
        <TranscriptNotice
          role="alert"
          tone="danger"
          icon={CircleAlert}
          className="@container mb-2"
          message={freeLimitNotice}
          {...(onUpgradeRequest
            ? { action: { label: 'Upgrade', onClick: () => onUpgradeRequest() } }
            : {})}
        />
      ) : usageBlock && !activeTaskRerun ? (
        <div data-testid="composer-usage-block" className="mb-2">
          <TranscriptNotice
            role="alert"
            tone="danger"
            icon={CircleAlert}
            message={
              <>
                {usageBlock.reason}
                {usageBlockResetLabel ? (
                  <span className="opacity-80"> {usageBlockResetLabel}.</span>
                ) : null}
              </>
            }
            actionSlot={
              <>
                {onRemindAtReset &&
                  (usageResetReminder && usageResetReminder !== 'pending' ? (
                    <span role="status" data-testid="composer-usage-reminder-status">
                      {USAGE_RESET_REMINDER_COPY[usageResetReminder]}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRemindAtReset}
                      disabled={usageResetReminder === 'pending'}
                      aria-busy={usageResetReminder === 'pending'}
                      className={`${NOTICE_ACTION_CLASSES} gap-1.5 disabled:cursor-wait`}
                    >
                      {usageResetReminder === 'pending' ? <Spinner size="sm" aria-hidden /> : null}
                      Notify me when it resets
                    </button>
                  ))}
                {usageBlock.onRecover && usageBlock.actionLabel && (
                  <button
                    type="button"
                    onClick={usageBlock.onRecover}
                    className={NOTICE_ACTION_CLASSES}
                  >
                    {usageBlock.actionLabel}
                  </button>
                )}
              </>
            }
          />
        </div>
      ) : null}

      {question ? (
        <div
          className={cn(!boxHidden && 'mb-2')}
          onKeyDown={handleQuestionKeyDown}
          onPaste={handleQuestionPaste}
        >
          {question}
        </div>
      ) : null}

      <div
        id="chat-composer"
        ref={composerCardRef}
        hidden={boxHidden}
        {...boxComposition}
        onFocusCapture={() => void preloadTranscriptMarkdown()}
        onPointerDownCapture={(event) => {
          composerFocusEvents.onPointerDownCapture(event);
          void preloadTranscriptMarkdown();
        }}
        onBlurCapture={composerFocusEvents.onBlurCapture}
        className={cn(
          'chat-composer-focus @container relative z-[var(--z-control)] rounded-xl border-[length:var(--chat-composer-border-width)] border-solid border-[var(--chat-border)] bg-[var(--chat-input-bg)]',
          boxHidden && 'hidden',
        )}
      >
        {notice}
        {/* Slash Command Menu */}
        {showSlashMenu && (
          <SlashCommandMenu
            ref={slashMenuRef}
            anchorRef={composerCardRef}
            query={slashQuery}
            onSelect={handleSlashSelect}
            onSkillSelect={handleSkillSelect}
            skills={availableSkills}
            imageCommandAvailable={
              hostCanGenerateImage && mediaModelsReady && availableImageModels.length > 0
            }
            codeCommandAvailable={modelSupportsCodeExecution || handsOverToAuto}
            chatCommands={chatCommands}
            onClose={() => setShowSlashMenu(false)}
          />
        )}

        {/* @Mention Dropdown */}
        <AnchoredComposerMenu
          anchorRef={composerRowRef}
          open={showMentions}
          label="Mention suggestions"
          // Typing opens this one, and the user is still typing: the query keeps
          // narrowing after it appears. Arrows and Enter reach the menu through
          // the input's own key handler, so focus never has to live here.
          autoFocusFirstItem={false}
          // The menu returns focus to its anchor, which is the input ROW, not a
          // focusable node; so say where focus actually belongs. Both arms
          // resolve to their own input.
          onRequestClose={() => {
            setShowMentions(false);
            focusComposer();
          }}
          contentRef={mentionsRef}
          className="w-72"
        >
          <div className="p-1.5" role="listbox" aria-label="Mentions">
            <div className="mb-1.5 px-3 py-1 text-caption font-medium text-muted-foreground">
              Skills
            </div>
            {skillsLoading ? (
              <p className="px-3 py-2 text-xs text-muted-foreground">Loading skills…</p>
            ) : skillsError ? (
              <p className="px-3 py-2 text-xs text-muted-foreground">
                Skills are temporarily unavailable.
              </p>
            ) : filteredSkills.length === 0 ? (
              <p className="px-3 py-2 text-xs text-muted-foreground">No matching skills.</p>
            ) : (
              filteredSkills.map((skill, i) => (
                <button
                  key={skill.name}
                  type="button"
                  role="option"
                  aria-selected={i === activeMentionIndex}
                  onMouseEnter={() => setMentionIndex(i)}
                  onClick={() => handleMentionSelect(skill)}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start transition-colors',
                    i === activeMentionIndex ? 'bg-muted' : 'hover:bg-muted',
                  )}
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-muted text-primary">
                    <span className="text-caption font-bold">
                      {skill.name.substring(0, 2).toUpperCase()}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{skill.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {skill.description}
                    </div>
                  </div>
                </button>
              ))
            )}

            {projectScopeSelectable && (
              <>
                <div className="mb-1.5 mt-2 border-t border-border px-3 pt-2 text-caption font-medium text-muted-foreground">
                  Projects
                </div>
                {filteredMentionProjects.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-muted-foreground">No matching projects.</p>
                ) : (
                  filteredMentionProjects.map((project, i) => {
                    const index = filteredSkills.length + i;
                    return (
                      <button
                        key={project.id}
                        type="button"
                        role="option"
                        aria-selected={index === activeMentionIndex}
                        onMouseEnter={() => setMentionIndex(index)}
                        onClick={() => handleMentionProjectSelect(project.id)}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start transition-colors',
                          index === activeMentionIndex ? 'bg-muted' : 'hover:bg-muted',
                        )}
                      >
                        <Folder className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                          {project.name}
                        </span>
                      </button>
                    );
                  })
                )}
              </>
            )}

            {filteredMentionConnectors.length > 0 && (
              <>
                <div className="mb-1.5 mt-2 border-t border-border px-3 pt-2 text-caption font-medium text-muted-foreground">
                  Connected apps
                </div>
                {filteredMentionConnectors.map((connector, i) => {
                  const index = filteredSkills.length + filteredMentionProjects.length + i;
                  return (
                    <button
                      key={connector.id}
                      type="button"
                      role="option"
                      aria-selected={index === activeMentionIndex}
                      onMouseEnter={() => setMentionIndex(index)}
                      onClick={() => handleMentionConnectorSelect(connector)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start transition-colors',
                        index === activeMentionIndex ? 'bg-muted' : 'hover:bg-muted',
                      )}
                    >
                      <OfficialConnectorLogo
                        connector={connector}
                        className="h-5 w-5 shrink-0 rounded-full shadow-none"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{connector.label}</div>
                        {connector.description ? (
                          <div className="truncate text-xs text-muted-foreground">
                            {connector.description}
                          </div>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </>
            )}

            {mentionFolders.length > 0 && (
              <>
                <div className="mb-1.5 mt-2 border-t border-border px-3 pt-2 text-caption font-medium text-muted-foreground">
                  Local folders
                </div>
                {mentionFolders.map((folder, i) => {
                  const index =
                    filteredSkills.length +
                    filteredMentionProjects.length +
                    filteredMentionConnectors.length +
                    i;
                  return (
                    <button
                      key={folder.id}
                      type="button"
                      role="option"
                      aria-selected={index === activeMentionIndex}
                      onMouseEnter={() => setMentionIndex(index)}
                      onClick={() => handleMentionFolderSelect(folder)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start transition-colors',
                        index === activeMentionIndex ? 'bg-muted' : 'hover:bg-muted',
                      )}
                    >
                      <FolderOpen aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{folder.name}</div>
                        <div className="truncate text-xs text-muted-foreground">{folder.path}</div>
                      </div>
                    </button>
                  );
                })}
              </>
            )}

            {!attachmentsUnavailable && (
              <>
                <div className="mb-1.5 mt-2 border-t border-border px-3 pt-2 text-caption font-medium text-muted-foreground">
                  Files
                </div>
                {mentionFiles.error ? (
                  <p className="px-3 py-2 text-xs text-muted-foreground">{mentionFiles.error}</p>
                ) : mentionFiles.loading && mentionFileItems.length === 0 ? (
                  <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                    <Spinner size="sm" aria-label={COMPOSER_FILES_LOADING_LABEL} />
                    {COMPOSER_FILES_LOADING_LABEL}
                  </div>
                ) : mentionFileItems.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-muted-foreground">No matching files.</p>
                ) : (
                  mentionFileItems.map((file, i) => {
                    const index =
                      filteredSkills.length +
                      filteredMentionProjects.length +
                      filteredMentionConnectors.length +
                      mentionFolders.length +
                      i;
                    const Glyph = libraryFileGlyph(file);
                    return (
                      <button
                        key={file.id}
                        type="button"
                        role="option"
                        aria-selected={index === activeMentionIndex}
                        onMouseEnter={() => setMentionIndex(index)}
                        onClick={() => handleMentionFileSelect(file)}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-start transition-colors',
                          index === activeMentionIndex ? 'bg-muted' : 'hover:bg-muted',
                        )}
                      >
                        <Glyph aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 flex-1 truncate text-sm font-medium">
                          {file.file_name}
                        </span>
                      </button>
                    );
                  })
                )}
              </>
            )}
          </div>
        </AnchoredComposerMenu>

        <div
          className={cn(
            'flex flex-col gap-1.5 px-[var(--chat-composer-pad-x)] py-1.5',
            emptyState && 'sm:gap-2 sm:py-space-3',
          )}
        >
          {attachmentUploadAttempt && uploadAttemptPreviews.length > 0 ? (
            <AttachmentPreview
              previews={uploadAttemptPreviews}
              statuses={attachmentUploadAttempt.statuses}
              onRetry={handleRetryAttachmentUpload}
              onRemove={handleRemoveAttachmentUpload}
              onLastRemovedByKey={focusComposer}
              disableRemove={
                !onRemoveAttachmentUpload ||
                attachmentUploadAttempt.statuses.every((status) => status.phase === 'complete')
              }
              className="px-1 pt-1 pb-0"
            />
          ) : null}
          <AttachmentPreview
            previews={previews}
            statuses={stagedAttachments.statuses}
            onRetry={stagedAttachments.retry}
            onRemove={removeDraftFile}
            onLastRemovedByKey={focusComposer}
            numberImages={
              (imageMode &&
                imageModelSupportsEdit &&
                effectiveImageOperation === 'edit' &&
                previews.length > 1) ||
              (videoMode &&
                videoInputLimit > 0 &&
                effectiveVideoInputKind === 'reference' &&
                previews.length > 1)
            }
            className="px-1 pt-1 pb-0"
          />
          {videoChipOffered && (
            <div className="flex px-1">
              <button
                type="button"
                onClick={handleMakeVideoFromAttachments}
                className="flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label={
                  attachments.length === 1
                    ? 'Make a video from the attached image'
                    : 'Make a video from the attached images'
                }
              >
                <Video className="h-4 w-4" />
                Video
              </button>
            </div>
          )}

          {/* Rest-state row: an existing chat keeps plus, textbox and the right
              cluster on one line. The home composer keeps its separate control
              row. items-end pins the controls to the textbox's last line as it
              autosizes taller.

              `flex-row` is load-bearing, not decoration: globals.css turns
              every `[class*='composer']` into a column below 641px, so any
              flex element named for the composer has to say which way it
              runs. */}
          <span className="sr-only" role="status" aria-live="polite">
            {dictation.announcement}
          </span>

          {dictation.isActive && (
            <DictationStrip
              status={dictation.status}
              bars={dictation.bars}
              error={dictation.error}
              reducedMotion={dictation.reducedMotion}
              emptyState={Boolean(emptyState)}
              onCancel={dictation.cancel}
              onStop={dictation.stop}
              onSend={dictation.send}
              onRetry={dictation.retry}
              usageLimited={dictation.usageLimited}
              waitingForMicrophone={dictation.waitingForMicrophone}
              onUpgrade={onUpgradeRequest}
            />
          )}

          <div
            className={cn(
              'chat-composer-row min-w-0 flex-row items-end gap-1 sm:gap-2',
              composerStacked ? 'flex-wrap' : 'flex-nowrap pointer-coarse:items-center',
              mediaControlsWrap && 'max-sm:flex-wrap',
              dictation.isActive ? 'hidden' : 'flex',
            )}
          >
            {/* Textbox, grows to a cap then scrolls internally; the card
                itself never changes width while it grows. */}
            <div
              ref={composerRowRef}
              onKeyDown={handleComposerFieldKeyDown}
              className={cn(
                'chat-composer-field relative -order-1 min-h-[36px] min-w-0 flex-1',
                composerStacked ? 'basis-full' : 'basis-0',
                mediaControlsWrap && 'max-sm:basis-full',
                emptyState ? 'sm:min-h-[40px]' : 'sm:min-h-[36px]',
              )}
            >
              <ComposerInput
                textareaRef={textareaRef}
                editorRef={composerEditorRef}
                value={message}
                onChange={handleInputChange}
                onTextChange={handleComposerTextChange}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                onPasteDecision={handleEditorPasteDecision}
                onPasteCode={handleEditorPasteCode}
                onPasteOverflow={holdPaste}
                onDropFiles={handleEditorDropFiles}
                onSubmit={handleSubmit}
                onAlternateSubmit={handleSubmitInverted}
                existingFileNames={attachmentNames}
                mention={composerMention}
                isSlashMenuActive={() => showSlashMenu}
                onSlashMenuKey={(key) => slashMenuRef.current?.handleKey(key) ?? false}
                placeholder={
                  isTurnActive && !imageMode && !videoMode
                    ? agentRedirect
                      ? `Tell ${agentRedirect.agentName} what to change`
                      : followUpBehavior === 'steer'
                        ? TURN_STEERED_PLACEHOLDER
                        : TURN_ACTIVE_PLACEHOLDER
                    : imageMode
                      ? imageModelSupportsEdit
                        ? 'Describe or edit an image'
                        : 'Describe the image you want'
                      : videoMode
                        ? 'Describe the video you want'
                        : placeholder
                }
                // Type-ahead: the textarea stays enabled while a turn streams so the
                // user can compose a follow-up (queued + auto-sent on completion).
                // Image mode has no streaming turn to type ahead of, so it stays gated.
                disabled={composerDisabled || ((imageMode || videoMode) && isTurnActive)}
                emptyState={Boolean(emptyState)}
                expanded={composerExpanded}
                reserveEndInset={showExpandControl}
                maxLength={COMPOSER_MAX_CHARS}
                ariaDescribedBy={showCharCounter ? 'composer-char-counter' : undefined}
              />
              {showExpandControl && (
                <button
                  type="button"
                  onClick={toggleComposerExpanded}
                  aria-expanded={composerExpanded}
                  aria-label={expandControlLabel}
                  title={expandControlLabel}
                  className="absolute end-0 top-0 z-[var(--z-content-sticky)] flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:w-11"
                >
                  {composerExpanded ? (
                    <Minimize2 className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              )}
              {showCharCounter && (
                <p
                  id="composer-char-counter"
                  role="status"
                  className={cn(
                    'absolute bottom-0 end-2 z-[var(--z-content-sticky)] text-caption tabular-nums',
                    charCounterExceeded ? 'text-danger' : 'text-muted-foreground',
                  )}
                >
                  {messageLength.toLocaleString()} / {COMPOSER_MAX_CHARS.toLocaleString()}{' '}
                  characters
                  {charCounterExceeded ? ', limit reached' : ''}
                </p>
              )}
            </div>
          </div>

          {/* Design revision 3, R3-1: the card's control row: + at the start;
              the model, dictation and one primary action at the end. */}
          <div className="chat-composer-card-controls flex min-w-0 items-center gap-1">
            <div className="-ms-1.5 flex shrink-0 items-center">
              {/* + Overflow Menu Button */}
              <div className="relative flex shrink-0 items-center gap-1" ref={overflowRef}>
                <button
                  ref={overflowTriggerRef}
                  onClick={() => {
                    const next = !showOverflowMenu;
                    setShowOverflowMenu(next);
                  }}
                  disabled={composerDisabled}
                  className={cn(
                    // D-1: a plain + at rest; 32 px on phones beside the mic, 36 px
                    // above sm. The phone hit area keeps a 44 px target. The count
                    // badge, not a tint, says tools are on.
                    'relative flex h-8 min-h-0 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                    PHONE_TOUCH_HIT_AREA_CLASS,
                    composerDisabled && 'cursor-not-allowed opacity-50',
                  )}
                  aria-label={
                    hasOverflowActive
                      ? tChat('composer.addAttachmentsAndToolsActive', {
                          count: overflowActiveCount,
                          defaultValue: `Add attachments and tools: ${overflowActiveCount} active`,
                        })
                      : tChat('composer.addAttachmentsAndTools', {
                          defaultValue: 'Add attachments and tools',
                        })
                  }
                  aria-pressed={hasOverflowActive}
                  aria-expanded={showOverflowMenu}
                >
                  <Plus className="h-5 w-5" />
                </button>
                {researchEnabled ? (
                  <button
                    type="button"
                    onClick={() => setComposerToggles({ researchEnabled: false })}
                    aria-label={DEEP_RESEARCH_PILL_REMOVE_LABEL}
                    title={DEEP_RESEARCH_PILL_REMOVE_LABEL}
                    data-testid="composer-research-pill"
                    className={cn(
                      'group relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium sm:h-9',
                      'text-[var(--chat-accent-primary-text)] transition-colors hover:bg-[var(--chat-surface-selected)]',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
                      PHONE_TOUCH_HIT_AREA_CLASS,
                    )}
                  >
                    <Telescope className="h-4 w-4 group-hover:hidden" aria-hidden="true" />
                    <X className="hidden h-4 w-4 group-hover:block" aria-hidden="true" />
                    <span>{DEEP_RESEARCH_PILL_LABEL}</span>
                  </button>
                ) : null}

                {councilArmed ? (
                  <span
                    data-testid="composer-council-pill"
                    className="inline-flex h-8 min-w-0 shrink items-center rounded-md text-sm font-medium text-[var(--chat-accent-primary-text)] sm:h-9"
                  >
                    <button
                      type="button"
                      onClick={() => setCouncilSetupOpen(true)}
                      aria-haspopup="dialog"
                      aria-label={tChat('council.composer.setUp', {
                        defaultValue: 'Set up Council',
                      })}
                      className={cn(
                        'relative inline-flex h-full min-w-0 items-center gap-1.5 rounded-s-md ps-2.5 pe-1.5 transition-colors hover:bg-[var(--chat-surface-selected)]',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
                        PHONE_TOUCH_HIT_AREA_CLASS,
                      )}
                    >
                      <Scale className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className={cn('truncate', councilConfig && 'sm:hidden')}>
                        {COUNCIL_LABEL}
                      </span>
                      {councilConfig ? (
                        <span className="hidden truncate sm:inline">
                          {tChat('council.composer.customized', { defaultValue: 'Your Council' })}
                        </span>
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerToggles({ councilEnabled: false })}
                      aria-label={tChat('council.setup.turnOff', {
                        defaultValue: 'Turn off Council',
                      })}
                      title={tChat('council.setup.turnOff', { defaultValue: 'Turn off Council' })}
                      className={cn(
                        'relative inline-flex h-full w-7 shrink-0 items-center justify-center rounded-e-md transition-colors hover:bg-[var(--chat-surface-selected)]',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]',
                        PHONE_TOUCH_HIT_AREA_CLASS,
                      )}
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </span>
                ) : null}

                {/* + Menu Popover.

            Portaled and viewport-clamped (see AnchoredComposerMenu): as an
            `absolute bottom-full` child it was clipped by the chat shell's
            overflow-hidden column, and at ordinary laptop viewport heights
            the clip removed its FIRST row, "Add photos & files", leaving
            the product with no reachable way to attach a file. */}
                <ComposerPlusMenu
                  anchorRef={overflowTriggerRef}
                  contentRef={overflowMenuRef}
                  open={showOverflowMenu}
                  onRequestClose={() => setShowOverflowMenu(false)}
                  closeMenu={closeMenu}
                  onAddFiles={() => {
                    starterAttachArmedRef.current = false;
                    fileInputRef.current?.click();
                    closeMenu();
                  }}
                  {...(!imageMode && !videoMode
                    ? {
                        onOpenStyle: () => {
                          closeMenu();
                          setShowStylePanel(true);
                        },
                      }
                    : {})}
                  onAttachLibraryFile={(file) =>
                    handleFileDrop([file]).then((taken) => taken.length > 0)
                  }
                  showLocalFolderRow={desktopHost !== null}
                  onAttachFromLocalFolder={() => {
                    setLocalFolderPickerOpen(true);
                    closeMenu();
                  }}
                  showDesktopActionRows={desktopHost !== null}
                  isReadingClipboard={readingClipboard}
                  onAttachClipboard={() => {
                    void handleAttachClipboard();
                    closeMenu();
                  }}
                  onRunLocalCommand={() => {
                    setLocalCommandOpen(true);
                    closeMenu();
                  }}
                  onUseBrowser={() => {
                    setBrowserToolsOpen(true);
                    closeMenu();
                  }}
                  deviceStepsEnabled={deviceStepsEnabled !== false}
                  onToggleDeviceSteps={() =>
                    setComposerToggles({ deviceStepsEnabled: deviceStepsEnabled === false })
                  }
                  mediaModeActive={mediaModeActive}
                  attachmentsUnavailable={attachmentsUnavailable}
                  attachmentUnavailableTitle={attachmentUnavailableTitle}
                  attachLimitNote={attachLimitNote}
                  mediaModeNoun={mediaModeNoun}
                  billingPolicyReady={billingPolicyReady}
                  billingPolicyError={Boolean(billingPolicyError)}
                  mediaAvailabilityStatus={
                    mediaModelsReady ? 'ready' : mediaModelsSettled ? 'error' : 'loading'
                  }
                  hostCanGenerateImage={hostCanGenerateImage}
                  imageModelsAvailable={availableImageModels.length > 0}
                  canUseImageGeneration={canUseImageGeneration}
                  imageAccess={imageAccess}
                  imageOfferNote={
                    limitedMedia.image ? freeMediaOfferNote(limitedMedia.image) : null
                  }
                  freeMediaOfferChecking={freeMediaOfferChecking}
                  imageMode={imageMode}
                  onCreateImage={handleCreateImageFromMenu}
                  hostCanGenerateVideo={hostCanGenerateVideo}
                  videoModelsAvailable={availableVideoModels.length > 0}
                  canUseVideoGeneration={canUseVideoGeneration}
                  videoAccess={videoAccess}
                  videoOfferNote={
                    limitedMedia.video ? freeMediaOfferNote(limitedMedia.video) : null
                  }
                  videoMode={videoMode}
                  onCreateVideo={handleCreateVideoFromMenu}
                  showWorkingFolderRow={!projectPicker && canUseWorkingDirectory}
                  canPickFolder={canPickFolder}
                  folderName={folderName}
                  onPickFolder={() => {
                    pickFolder();
                    closeMenu();
                  }}
                  onClearFolder={clearFolder}
                  selectedSkillName={selectedSkillName}
                  onOpenSettings={openSettings}
                  connectorsSubmenuOpen={connectorsSubmenuOpen}
                  onToggleConnectorsSubmenu={() => setConnectorsSubmenuOpen((open) => !open)}
                  connectorsNeedUpgrade={connectorsNeedUpgrade}
                  connectorsLoading={connectorsLoading}
                  connectors={connectedConnectorOptions}
                  disabledConnectorIds={disabledConnectorIds}
                  onSetConnectorEnabled={setConnectorEnabled}
                  webSearchEnabled={webSearchEnabled}
                  researchEnabled={researchEnabled}
                  researchDisabled={disabled || !researchAllowed || !researchAvailableForModel}
                  researchTitle={
                    !billingPolicyReady
                      ? billingPolicyError
                        ? "Couldn't verify your plan."
                        : 'Checking your plan…'
                      : researchNeedsUpgrade
                        ? 'Upgrade to use Deep Research'
                        : researchDenialTitle
                          ? researchDenialTitle
                          : !researchAvailableForModel
                            ? "Deep Research isn't available for this model. Choose Auto or a model that supports Deep Research."
                            : undefined
                  }
                  onToggleResearch={() => {
                    handleResearchToggle();
                    closeMenu();
                  }}
                  {...(billingPolicyReady && researchNeedsUpgrade && !disabled && onUpgradeRequest
                    ? {
                        onResearchUpgrade: () => {
                          closeMenu();
                          const upgrade = planCapabilityUpgradeRequest('deep_research');
                          onUpgradeRequest(upgrade.target, upgrade.context);
                        },
                      }
                    : {})}
                  {...(!billingPolicyReady && billingPolicyError && !disabled
                    ? {
                        onResearchRetryPlan: () => {
                          closeMenu();
                          setLocalNotice(PLAN_RETRYING_NOTICE);
                          void refreshBillingPolicy();
                        },
                      }
                    : {})}
                  {...(councilOffered
                    ? {
                        council: {
                          enabled: councilArmed,
                          onToggleCouncil: () => {
                            handleCouncilToggle();
                            closeMenu();
                          },
                          ...(disabled
                            ? { unavailableReason: SEND_REASON.unavailable }
                            : councilBlockedReason
                              ? { unavailableReason: councilBlockedReason }
                              : !billingPolicyReady
                                ? billingPolicyError
                                  ? {
                                      onRetryPlan: () => {
                                        closeMenu();
                                        setLocalNotice("Couldn't verify your plan. Retrying…");
                                        void refreshBillingPolicy();
                                      },
                                    }
                                  : { unavailableReason: 'Checking your plan…' }
                                : councilNeedsUpgrade && onUpgradeRequest
                                  ? { onUpgrade: requestCouncilUpgrade }
                                  : councilUnavailableReason
                                    ? { unavailableReason: councilUnavailableReason }
                                    : {}),
                        },
                      }
                    : {})}
                  codeExecutionEnabled={codeExecutionEnabled}
                  codeExecutionDisabled={disabled || !modelSupportsCodeExecution}
                  codeExecutionTitle={
                    !modelSupportsCodeExecution
                      ? "Run code isn't available for this model on this deployment. Choose Auto or a model that can run code."
                      : undefined
                  }
                  onToggleCodeExecution={() => {
                    handleCodeExecutionToggle();
                    closeMenu();
                  }}
                  officeOutputFormat={officeCreationEnabled ? officeOutputFormat : null}
                  officeCreationDisabled={disabled || !modelSupportsOfficeCreation}
                  officeCreationTitle={
                    !modelSupportsOfficeCreation
                      ? "Office file creation isn't available for this model."
                      : undefined
                  }
                  onSelectOfficeOutput={(format) => {
                    handleSelectOfficeOutput(format);
                    closeMenu();
                  }}
                  memoryEnabled={memoryCapabilityEnabled && memoryEnabledForChat && !isIncognito}
                  memoryDisabled={disabled || !memoryCapabilityEnabled || isIncognito}
                  memoryTitle={
                    isIncognito
                      ? 'Temporary chats never read or save memory.'
                      : !memoryCapabilityEnabled
                        ? 'Turn on Memory in Settings > Personalization to use it here.'
                        : undefined
                  }
                  onToggleMemory={() => {
                    handleMemoryToggle();
                    closeMenu();
                  }}
                  showTemporaryChat={
                    temporaryChatAvailable && (!activeConversationId || Boolean(onSetTemporaryChat))
                  }
                  temporaryChatSaving={isSavingIncognito}
                  isIncognito={isIncognito}
                  canToggleIncognito={canToggleIncognito}
                  onToggleIncognito={() => {
                    void handleIncognitoToggle();
                    closeMenu();
                  }}
                  canEndTemporaryChat={canEndTemporaryChat}
                  onEndTemporaryChat={() => {
                    handleEndTemporaryChat();
                    closeMenu();
                  }}
                  skills={availableSkills}
                  onSelectSkill={handleSkillSelect}
                />
                <StyleMenu
                  open={showStylePanel}
                  anchorRef={overflowTriggerRef}
                  onClose={closeStylePanel}
                />
              </div>
            </div>
            <span className="min-w-0 flex-1" />
            {/* Design revision 3, R3-1: the model selector sits in the card,
            before dictation and the primary action; in image mode the image-model
            picker takes its place. The textbox above carries the row's
            `flex-1`, so these right-cluster controls need no `ms-auto` of
            their own to reach the right edge.

            Video mode is excluded for the same reason as image mode, and it used
            not to be: the video pill above documents that video resolves its model
            from the catalog's `video_generation` slot rather
            than from this picker, but the picker still rendered, so entering video
            mode left an unrelated text-model label displayed beside
            "Describe the video you want". That label named a model which had no part
            in the generation the send button would actually run, which is exactly the
            stale-model-label class the capability-honesty rule forbids. Showing no
            model here is strictly better than showing the wrong one; surfacing the
            resolved video model as a read-only label is the follow-up. */}
            {/* A council chooses its models itself, so one named here would be the wrong one. */}
            {!imageMode && !videoMode && !councilArmed && (
              <ComposerFooter
                conversationId={conversationId}
                thinkingScope={toggleScope}
                inline
                className="min-w-0 shrink"
                showModelSelector
                lockModelSelector={false}
                pendingAttachmentCount={attachments.length}
                onUpgradeRequest={onUpgradeRequest}
                onModelChange={onModelChange}
                fastModeDisabledByWorkspace={fastModeDisabledByWorkspace}
              />
            )}
            {imageMode && (
              <div className="relative min-w-0 shrink">
                <button
                  ref={imageModelTriggerRef}
                  type="button"
                  onClick={() => {
                    setShowImageModelMenu((p) => !p);
                    setShowImageAspectMenu(false);
                  }}
                  className="flex h-8 max-w-full items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  aria-label="Select image model"
                  title="Image model"
                >
                  <ImageIcon
                    className="hidden h-4 w-4 shrink-0 @max-[26rem]:block"
                    aria-hidden="true"
                  />
                  <span className="max-w-[120px] truncate @max-[26rem]:max-w-[6.5rem]">
                    {imageModelId === IMAGE_MODEL_AUTOMATIC && paidImageModelAvailable
                      ? IMAGE_MODEL_AUTOMATIC_LABEL
                      : (availableImageModels.find((m) => m.id === imageModelId)?.label ??
                        (!mediaModelsSettled
                          ? 'Checking image models…'
                          : 'No image model available'))}
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0 @max-[26rem]:hidden" />
                </button>
                <AnchoredComposerMenu
                  anchorRef={imageModelTriggerRef}
                  open={showImageModelMenu}
                  label="Image model"
                  onRequestClose={() => setShowImageModelMenu(false)}
                  align="end"
                  className={MEDIA_MODEL_MENU_CLASS}
                >
                  {availableImageModels.some((m) => m.source !== 'promotional') && (
                    <button
                      type="button"
                      aria-label={IMAGE_MODEL_AUTOMATIC_LABEL}
                      aria-describedby="image-model-route-automatic"
                      onClick={() => {
                        setExplicitImageModel(IMAGE_MODEL_AUTOMATIC);
                        setImageModelId(IMAGE_MODEL_AUTOMATIC);
                        if (!isImageAspectRatioSupported(IMAGE_MODEL_AUTOMATIC, imageAspectRatio)) {
                          setImageAspectRatio('auto');
                        }
                        setShowImageModelMenu(false);
                      }}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors',
                        imageModelId === IMAGE_MODEL_AUTOMATIC
                          ? 'bg-muted text-primary'
                          : 'hover:bg-muted',
                      )}
                    >
                      <span className="min-w-0 flex-1 text-start">
                        <span className={MEDIA_MODEL_NAME_CLASS}>
                          {IMAGE_MODEL_AUTOMATIC_LABEL}
                        </span>
                        <span
                          id="image-model-route-automatic"
                          className="block text-caption text-muted-foreground"
                        >
                          Your Settings choice
                        </span>
                      </span>
                      {imageModelId === IMAGE_MODEL_AUTOMATIC && (
                        <Check className="h-4 w-4 shrink-0 text-primary" />
                      )}
                    </button>
                  )}
                  {availableImageModels.map((m, index) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-label={m.label}
                      aria-describedby={`image-model-route-${index}`}
                      onClick={() => {
                        setExplicitImageModel(m.id);
                        setImageModelId(m.id);
                        if (!isImageAspectRatioSupported(m.id, imageAspectRatio)) {
                          setImageAspectRatio('auto');
                        }
                        setShowImageModelMenu(false);
                      }}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors',
                        imageModelId === m.id ? 'bg-muted text-primary' : 'hover:bg-muted',
                      )}
                    >
                      <span className="min-w-0 flex-1 text-start">
                        <span className={MEDIA_MODEL_NAME_CLASS}>{m.label}</span>
                        <span
                          id={`image-model-route-${index}`}
                          className="block text-caption text-muted-foreground"
                        >
                          {m.source === 'promotional'
                            ? `Free, ${promotionalMediaIssuer ?? 'provider'} quota`
                            : `Paid, ${m.provider}`}
                        </span>
                      </span>
                      {imageModelId === m.id && <Check className="h-4 w-4 shrink-0 text-primary" />}
                    </button>
                  ))}
                  {mediaAvailabilityStatus === 'error' && (
                    <button
                      type="button"
                      onClick={retryMediaAvailability}
                      className="w-full rounded-lg px-3 py-2 text-start text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      Retry model availability
                    </button>
                  )}
                  {promotionalMediaStatus === 'error' && (
                    <button
                      type="button"
                      onClick={retryPromotionalMedia}
                      className="w-full rounded-lg px-3 py-2 text-start text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      Retry free model availability
                    </button>
                  )}
                  {mediaModelsSettled && availableImageModels.length === 0 && (
                    <p className="px-3 py-2 text-xs text-muted-foreground">
                      This deployment is not ready for image generation.
                    </p>
                  )}
                </AnchoredComposerMenu>
              </div>
            )}
            {/* Voice input is part of free chat and remains capability-neutral. */}
            <div className="relative shrink-0">
              {/* Dictation follows the textarea, which stays enabled during
                  streaming so a queued follow-up can be dictated. */}
              <VoiceInputButton
                onStart={() => handlePress('dictate', startDictation)}
                active={dictation.isActive}
                disabled={composerDisabled || !dictationEnabled || dictationSwitchedOff !== null}
                disabledReason={
                  dictationSwitchedOff ??
                  (!dictationEnabled ? DICTATION_DISABLED_IN_SETTINGS : undefined)
                }
              />
            </div>

            {/* Design revision 3, R3-2: one primary action. Idle with nothing to
                send it starts a voice conversation; a draft makes it Send; a
                running turn makes it Stop, or Send update once an update is typed. */}
            <div className="chat-composer-send flex shrink-0 flex-row items-center gap-1">
              {/* While a turn runs: Stop, plus Queue once there is something to
                  send. Enter queues as before; nothing is sent by typing. */}
              {sendButtonMode === 'stop' && hasContent ? (
                <SendButton
                  mode="queue"
                  hasContent={hasContent}
                  queuedCount={queuedFollowUps.length}
                  disabled={composerDisabled || online === false || hasAttachmentConflict}
                  onClick={() => handlePress('queue', handleSubmit)}
                  className="shrink-0"
                />
              ) : null}
              {onEnterVoiceMode && canUseVoice && sendButtonMode !== 'stop' && !hasContent ? (
                <VoiceEntryButton
                  onStart={() => handlePress('voice', enterVoiceMode)}
                  disabled={composerDisabled}
                  primary
                />
              ) : (
                <SendButton
                  mode={sendButtonMode}
                  isSending={isSendPending}
                  hasContent={hasContent}
                  queuedCount={sendButtonMode === 'stop' && hasContent ? 0 : queuedFollowUps.length}
                  disabled={
                    composerDisabled ||
                    (sendButtonMode !== 'stop' &&
                      (online === false ||
                        hasAttachmentConflict ||
                        searchAllowanceBlocksSend ||
                        mediaAttachmentConflict ||
                        imageEditConflict ||
                        localAttachmentConflict ||
                        councilAttachmentConflict ||
                        localProjectConflict ||
                        selectedMediaModelUnavailable ||
                        attachmentSendBlock !== null))
                  }
                  disabledReason={sendDisabledReason}
                  onClick={() =>
                    sendButtonMode === 'stop'
                      ? handlePress('stop', handleStop)
                      : handlePress('send', handleSubmit)
                  }
                  className={cn(
                    'shrink-0',
                    // Beside Queue, Stop is the quieter control so the two are told apart.
                    sendButtonMode === 'stop' &&
                      hasContent &&
                      'border border-[var(--chat-border-strong)] bg-transparent text-foreground hover:bg-muted',
                  )}
                />
              )}
            </div>
          </div>

          {pendingChatCommand && (
            <p className="px-2 text-caption text-muted-foreground" role="status">
              <span className="font-medium text-foreground">
                {pendingChatCommand.command.label}
              </span>{' '}
              runs on send
              {pendingChatCommand.argument ? ` with: ${pendingChatCommand.argument}` : ''}
            </p>
          )}
          {pendingSlashCommand && pendingSlashOutcome && (
            <p className="px-2 text-caption text-muted-foreground" role="status">
              {pendingSlashOutcome.status === 'unavailable' ? (
                pendingSlashOutcome.notice
              ) : (
                <>
                  <span className="font-medium text-foreground">{pendingSlashCommand.label}</span>{' '}
                  runs on send
                  {pendingSlashCommand.argument ? ` with: ${pendingSlashCommand.argument}` : ''}
                </>
              )}
            </p>
          )}
        </div>

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={getAcceptAttribute()}
          disabled={composerDisabled || (restrictedFreeChat && !promotionalVisionChat)}
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files || []);
            const summarize = starterAttachArmedRef.current;
            starterAttachArmedRef.current = false;
            const taken = handleFileDrop(files);
            if (summarize) void taken.then(insertSummarizeStarterPrompt);
            e.target.value = '';
          }}
          aria-label="File upload"
        />

        <LocalFolderAttachDialog
          open={localFolderPickerOpen}
          onClose={() => setLocalFolderPickerOpen(false)}
          onAttach={addChatAttachments}
        />

        <LocalCommandDialog
          open={localCommandOpen}
          onClose={() => setLocalCommandOpen(false)}
          onAttach={addChatAttachments}
        />

        <BrowserToolsDialog
          open={browserToolsOpen}
          onClose={() => setBrowserToolsOpen(false)}
          onAttach={addChatAttachments}
        />
      </div>

      {/* Design revision 3, R3-3: the footer on the page background: Project,
          the reminder, and the approvals control. */}
      <div className="chat-composer-footer @container mt-1.5 flex min-w-0 ps-[var(--chat-composer-inset-x)]">
        <div
          className={cn(
            'chat-composer-controls me-[var(--chat-composer-trailing-offset)] flex w-full min-w-0 flex-row flex-nowrap items-center gap-x-1 gap-y-1 sm:gap-x-2',
            videoMode && 'max-sm:flex max-sm:w-full max-sm:flex-wrap max-sm:gap-y-1.5',
            imageMode && '@max-md/composer:flex-wrap',
          )}
        >
          <div
            className={cn(
              'chat-composer-leading-end flex min-w-0 flex-row items-center gap-1 sm:gap-2',
              videoMode ? 'max-sm:me-0' : 'shrink',
              imageMode && '@max-md/composer:basis-full',
            )}
          >
            {projectPicker && !videoMode && (
              <div className="relative -ms-1.5 min-w-0 shrink" ref={projectPickerRef}>
                <div
                  data-testid="composer-project-tab"
                  className="flex w-fit min-w-0 max-w-full items-center gap-0.5"
                >
                  <button
                    ref={projectPickerTriggerRef}
                    type="button"
                    onClick={() => {
                      setShowProjectPicker((prev) => !prev);
                      setProjectQuery('');
                    }}
                    disabled={isTurnActive || composerDisabled}
                    className={cn(
                      WORK_BAR_ITEM_CLASS,
                      'min-w-0 shrink',
                      pickerHasSelection && WORK_BAR_ITEM_ACTIVE_CLASS,
                    )}
                    aria-label={
                      pickerHasSelection ? `${pickerPlaceholder}: ${pickerLabel}` : pickerLabel
                    }
                    aria-expanded={showProjectPicker}
                    title={pickerLabel}
                  >
                    {pickerFolderName ? (
                      <FolderOpen className={WORK_BAR_GLYPH_CLASS} />
                    ) : (
                      <Folder className={WORK_BAR_GLYPH_CLASS} />
                    )}
                    <span className="max-w-[180px] truncate">
                      {pickerHasSelection ? pickerLabel : WORK_BAR_LABELS.project}
                    </span>
                  </button>

                  {pickerHasSelection && (
                    <button
                      type="button"
                      onClick={(event) => {
                        if (event.detail === 0) projectPickerTriggerRef.current?.focus();
                        handleClearPickerSelection();
                      }}
                      className="shrink-0 rounded-compact p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      aria-label="Clear project or folder selection"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <AnchoredComposerMenu
                  anchorRef={projectPickerTriggerRef}
                  open={showProjectPicker}
                  label="Project or folder"
                  onRequestClose={() => setShowProjectPicker(false)}
                  contentRef={projectPickerMenuRef}
                  className="w-72 p-1.5"
                >
                  <input
                    type="text"
                    value={projectQuery}
                    onChange={(e) => setProjectQuery(e.target.value)}
                    placeholder="Search projects..."
                    aria-label="Search projects"
                    autoFocus
                    className="mb-1.5 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-[color:var(--rule-strong)]"
                  />
                  <div className="max-h-56 overflow-y-auto">
                    {filteredPickerProjects.length === 0 && (
                      <div className="px-3 py-2 text-sm text-muted-foreground">
                        {projectPicker.projects.length === 0
                          ? 'No projects yet'
                          : 'No projects found'}
                      </div>
                    )}
                    {filteredPickerProjects.map((project) => (
                      <button
                        key={project.id}
                        type="button"
                        onClick={() => handlePickProject(project.id)}
                        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-muted"
                      >
                        <span className="min-w-0 flex-1 truncate text-start">{project.name}</span>
                        {projectPicker.activeProjectId === project.id && (
                          <Check className="h-4 w-4 shrink-0 text-foreground" />
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="my-1 border-t border-border" />

                  {/* Local folder, working-directory surfaces (desktop) only.
                      Render-gated by the capability matrix so web never shows a
                      folder option; canPickFolder only disables when the desktop
                      browser shell lacks the File System Access API. */}
                  {canUseAgiWork && canUseWorkingDirectory && (
                    <button
                      type="button"
                      disabled={!canPickFolder}
                      onClick={handlePickFolderFromPicker}
                      title={
                        canPickFolder ? undefined : 'Folder access is not supported in this browser'
                      }
                      className={cn(
                        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-muted',
                        !canPickFolder && 'cursor-not-allowed opacity-50',
                      )}
                    >
                      <FolderOpen className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="flex-1 text-start">Choose a different folder</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      closeProjectPicker();
                      projectPicker.onCreateProject();
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-muted"
                  >
                    <Plus className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="flex-1 text-start">Create new project</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      closeProjectPicker();
                      router.push('/chat/projects');
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors hover:bg-muted"
                  >
                    <Folder className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="flex-1 text-start">View all projects</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </button>
                </AnchoredComposerMenu>
              </div>
            )}
            {/* Image-mode chips: below the card, after Project; each one shrinks to its symbol before the row can wrap. */}
            {imageMode && (
              <div className="flex min-w-0 shrink-0 items-center gap-1">
                {/* Image pill: click to exit image mode */}
                <button
                  type="button"
                  onClick={() => {
                    setImageMode(false);
                    setImageAspectRatio('auto');
                    setExplicitImageModel(IMAGE_MODEL_AUTOMATIC);
                    setImageModelId(IMAGE_MODEL_AUTOMATIC);
                  }}
                  className="flex h-8 items-center gap-1.5 rounded-md bg-muted px-2.5 text-xs font-medium sm:text-sm text-primary transition-colors hover:bg-surface-active"
                  aria-label="Exit image generation mode"
                  title="Click to exit image generation mode"
                >
                  <ImageIcon className="h-4 w-4" />
                  <span className="@max-2xl/composer:hidden">Image</span>
                  <X className="h-4 w-4 opacity-60" />
                </button>

                {/* Aspect ratio selector */}
                {!selectedImageIsPromotional && (
                  <div className="relative">
                    <button
                      ref={imageAspectTriggerRef}
                      type="button"
                      onClick={() => {
                        setShowImageAspectMenu((p) => !p);
                        setShowImageStyleMenu(false);
                        setShowImageModelMenu(false);
                      }}
                      className="flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium sm:text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      aria-label={`Select aspect ratio: ${imageAspectLabel}`}
                      title={`Aspect ratio: ${imageAspectLabel}`}
                    >
                      <Square
                        className="hidden h-4 w-4 @max-2xl/composer:block"
                        aria-hidden="true"
                      />
                      <span className="@max-2xl/composer:hidden">{imageAspectLabel}</span>
                      <ChevronDown className="h-4 w-4 @max-2xl/composer:hidden" />
                    </button>
                    <AnchoredComposerMenu
                      anchorRef={imageAspectTriggerRef}
                      open={showImageAspectMenu}
                      label="Image aspect ratio"
                      onRequestClose={() => setShowImageAspectMenu(false)}
                      className="w-44 p-1"
                    >
                      {imageAspectOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setImageAspectRatio(opt.id);
                            setShowImageAspectMenu(false);
                          }}
                          className={cn(
                            'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors',
                            effectiveImageAspectRatio === opt.id
                              ? 'bg-muted text-primary'
                              : 'hover:bg-muted',
                          )}
                        >
                          <span className="flex-1 text-start">{opt.label}</span>
                          {effectiveImageAspectRatio === opt.id && (
                            <Check className="h-4 w-4 shrink-0 text-primary" />
                          )}
                        </button>
                      ))}
                    </AnchoredComposerMenu>
                  </div>
                )}

                <div className="relative">
                  <button
                    ref={imageStyleTriggerRef}
                    type="button"
                    onClick={() => {
                      setShowImageStyleMenu((p) => !p);
                      setShowImageAspectMenu(false);
                      setShowImageModelMenu(false);
                    }}
                    className="flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium sm:text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label="Add a style to the prompt"
                    title="Add a style to the prompt"
                  >
                    <Palette
                      className="hidden h-4 w-4 @max-2xl/composer:block"
                      aria-hidden="true"
                    />
                    <span className="@max-2xl/composer:hidden">Style</span>
                    <ChevronDown className="h-4 w-4 @max-2xl/composer:hidden" />
                  </button>
                  <AnchoredComposerMenu
                    anchorRef={imageStyleTriggerRef}
                    open={showImageStyleMenu}
                    label="Image style"
                    onRequestClose={() => setShowImageStyleMenu(false)}
                    className="w-56 p-1"
                  >
                    {IMAGE_STYLE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          appendComposerMessage(
                            `${messageRef.current.trim() ? ', ' : ''}${preset.phrase}`,
                          );
                          setShowImageStyleMenu(false);
                          focusComposer();
                        }}
                        className="flex w-full flex-col items-start gap-0.5 rounded-lg px-3 py-1.5 text-start text-xs transition-colors hover:bg-muted"
                      >
                        <span className="font-medium text-foreground">{preset.label}</span>
                        <span className="text-muted-foreground">{preset.phrase}</span>
                      </button>
                    ))}
                  </AnchoredComposerMenu>
                </div>

                {imageSourceFile && imageModelSupportsEdit && (
                  <div className="relative">
                    <button
                      ref={imageOperationTriggerRef}
                      type="button"
                      onClick={() => {
                        setShowImageOperationMenu((p) => !p);
                        setShowImageAspectMenu(false);
                        setShowImageModelMenu(false);
                      }}
                      className="flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium sm:text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      aria-label={`What to do with the attached image: ${imageOperationLabel}`}
                      title={`Attached image: ${imageOperationLabel}`}
                    >
                      <Pencil
                        className="hidden h-4 w-4 @max-2xl/composer:block"
                        aria-hidden="true"
                      />
                      <span className="@max-2xl/composer:hidden">{imageOperationLabel}</span>
                      <ChevronDown className="h-4 w-4 @max-2xl/composer:hidden" />
                    </button>
                    <AnchoredComposerMenu
                      anchorRef={imageOperationTriggerRef}
                      open={showImageOperationMenu}
                      label="Attached image action"
                      onRequestClose={() => setShowImageOperationMenu(false)}
                      className="w-64 p-1"
                    >
                      {imageOperationOptions.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => {
                            setImageOperation(option.id);
                            setShowImageOperationMenu(false);
                          }}
                          className={cn(
                            'flex w-full items-start gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors',
                            effectiveImageOperation === option.id
                              ? 'bg-muted text-primary'
                              : 'hover:bg-muted',
                          )}
                        >
                          <span className="flex-1 text-start">
                            <span className="block font-medium">{option.label}</span>
                            <span className="block text-muted-foreground">{option.hint}</span>
                          </span>
                          {effectiveImageOperation === option.id && (
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          )}
                        </button>
                      ))}
                      {imageMaskFile === undefined && attachments.length === 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowImageOperationMenu(false);
                            setMaskDialogFile(imageSourceFile ?? null);
                          }}
                          className="flex w-full flex-col items-start gap-0.5 rounded-lg px-3 py-1.5 text-start text-xs transition-colors hover:bg-muted"
                        >
                          <span className="font-medium text-foreground">Select an area</span>
                          <span className="text-muted-foreground">
                            Paint over the part to redraw
                          </span>
                        </button>
                      )}
                    </AnchoredComposerMenu>
                    <ImageMaskDialog
                      file={maskDialogFile}
                      onClose={() => setMaskDialogFile(null)}
                      onDone={handleImageMaskDone}
                    />
                  </div>
                )}

                {imageModelSupportsEdit && (
                  <button
                    type="button"
                    aria-pressed={imageTransparentBackground}
                    onClick={() => setImageTransparentBackground((current) => !current)}
                    className={cn(
                      'flex h-8 items-center rounded-md border px-2.5 text-xs font-medium sm:text-sm transition-colors',
                      imageTransparentBackground
                        ? 'border-border bg-muted text-primary'
                        : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                    aria-label="Transparent background"
                    title="Return the image on a transparent background"
                  >
                    <ImageOff
                      className="hidden h-4 w-4 @max-2xl/composer:block"
                      aria-hidden="true"
                    />
                    <span className="@max-2xl/composer:hidden">Transparent</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Design revision 3, R3-3: the reminder sits between Project and the
              approvals control once a message has been sent; a narrow composer
              shows it above the card instead (see the container query). */}
          <span
            data-testid="composer-mistakes-reminder"
            className="hidden min-w-0 flex-1 truncate text-center text-caption text-[var(--chat-text-muted)] @md/composer:block"
          >
            {showMistakesReminder ? MISTAKES_REMINDER : null}
          </span>
          <span className="min-w-0 flex-1 @md/composer:hidden" />

          {desktopHost !== null && <span ref={offerSideChatSlot} className="contents" />}
          {!videoMode && <ComposerApprovalModeControl disabled={composerDisabled} />}

          {/* Per-chat Memory-off marker: visible without opening the menu,
            silent when memory is on (the common case). */}
          {memoryCapabilityEnabled && !memoryEnabledForChat && (
            <span
              data-testid="memory-indicator"
              data-active="false"
              title="Memory is off for this conversation. This turn neither reads nor saves account memories."
              className="inline-flex shrink-0 items-center self-center text-[var(--chat-text-muted)]"
            >
              <Brain className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">Memory off</span>
            </span>
          )}

          {primaryOverflowActive && PrimaryOverflowIcon && (
            <div
              role="status"
              aria-label={`Active options: ${overflowActiveOptions
                .map((option) => option.label)
                .join(', ')}`}
              title={overflowActiveOptions.map((option) => option.label).join(', ')}
              className="flex h-8 min-w-0 shrink items-center gap-1.5 rounded-md border border-border bg-[var(--chat-surface-selected)] px-2 text-caption font-medium text-foreground"
            >
              <PrimaryOverflowIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
              <span className="hidden max-w-24 truncate sm:inline">
                {primaryOverflowActive.label}
              </span>
              {overflowActiveCount > 1 && (
                <span aria-hidden="true" className="shrink-0 tabular-nums">
                  +{overflowActiveCount - 1}
                </span>
              )}
            </div>
          )}

          {/* Video-mode controls. Aspect/quality come from the selected
          model's catalog output tuples; restricted qualities carry their
          required duration on send. Exit resets the whole media choice. */}
          {videoMode && (
            <div className={cn('flex shrink-0 items-center gap-1 max-sm:contents')}>
              <button
                type="button"
                onClick={() => {
                  setVideoMode(false);
                  setVideoModelId(availableVideoModels[0]?.id ?? '');
                  setVideoAspectRatio('16:9');
                  setVideoResolution('720p');
                  setShowVideoAspectMenu(false);
                  setShowVideoQualityMenu(false);
                }}
                className="flex h-8 items-center gap-1.5 rounded-md bg-muted px-2.5 text-xs font-medium sm:text-sm text-primary transition-colors hover:bg-surface-active"
                aria-label="Exit video generation mode"
                title="Click to exit video generation mode"
              >
                <Video className="h-4 w-4" />
                <span>Video</span>
                <X className="h-4 w-4 opacity-60" />
              </button>

              {videoInputLimit > 0 &&
                attachments.length > 0 &&
                !videoInputUnusable &&
                (attachments.length === 1 ? (
                  <div className="relative">
                    <button
                      ref={videoInputTriggerRef}
                      type="button"
                      onClick={() => {
                        setShowVideoInputMenu((p) => !p);
                        setShowVideoAspectMenu(false);
                        setShowVideoQualityMenu(false);
                        setShowVideoDurationMenu(false);
                        setShowVideoModelMenu(false);
                      }}
                      className="flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                      aria-label="How the attached image is used"
                    >
                      {
                        VIDEO_INPUT_OPTIONS.find((option) => option.id === effectiveVideoInputKind)
                          ?.label
                      }
                      <ChevronDown className="h-4 w-4" />
                    </button>
                    <AnchoredComposerMenu
                      anchorRef={videoInputTriggerRef}
                      open={showVideoInputMenu}
                      label="Attached image use"
                      onRequestClose={() => setShowVideoInputMenu(false)}
                      className="w-64 p-1"
                    >
                      {VIDEO_INPUT_OPTIONS.map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => {
                            setVideoInputKind(option.id);
                            setShowVideoInputMenu(false);
                          }}
                          className={cn(
                            'flex w-full items-start gap-2 rounded-lg px-3 py-1.5 text-sm transition-colors',
                            effectiveVideoInputKind === option.id
                              ? 'bg-muted text-primary'
                              : 'hover:bg-muted',
                          )}
                        >
                          <span className="flex-1 text-start">
                            <span className="block font-medium">{option.label}</span>
                            <span className="block text-muted-foreground">{option.hint}</span>
                          </span>
                          {effectiveVideoInputKind === option.id && (
                            <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                          )}
                        </button>
                      ))}
                    </AnchoredComposerMenu>
                  </div>
                ) : (
                  <span className="flex h-8 items-center rounded-md border border-border bg-card px-2.5 text-sm font-medium text-muted-foreground">
                    Reference images
                  </span>
                ))}

              {/* Aspect ratio. Options come from the model's published
                `videoGeneration.outputSizes`, so a model that offers only
                landscape shows one entry rather than a lie. */}
              {!selectedVideoIsPromotional && videoAspectOptions.length > 1 && (
                <div className="relative">
                  <button
                    ref={videoAspectTriggerRef}
                    type="button"
                    onClick={() => {
                      setShowVideoAspectMenu((p) => !p);
                      setShowVideoDurationMenu(false);
                      setShowVideoQualityMenu(false);
                      setShowVideoModelMenu(false);
                    }}
                    className="flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium sm:text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label="Select video aspect ratio"
                  >
                    {effectiveVideoAspectRatio}
                    <ChevronDown className="h-4 w-4" />
                  </button>
                  <AnchoredComposerMenu
                    anchorRef={videoAspectTriggerRef}
                    open={showVideoAspectMenu}
                    label="Video aspect ratio"
                    onRequestClose={() => setShowVideoAspectMenu(false)}
                    className="w-44 p-1"
                  >
                    {videoAspectOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setVideoAspectRatio(opt.id);
                          setShowVideoAspectMenu(false);
                        }}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors',
                          effectiveVideoAspectRatio === opt.id
                            ? 'bg-muted text-primary'
                            : 'hover:bg-muted',
                        )}
                      >
                        <span className="flex-1 text-start">{opt.label}</span>
                        {effectiveVideoAspectRatio === opt.id && (
                          <Check className="h-4 w-4 shrink-0 text-primary" />
                        )}
                      </button>
                    ))}
                  </AnchoredComposerMenu>
                </div>
              )}

              {/* Quality. Scoped to the chosen aspect because the two are not
                independent, a resolution can exist in landscape and not in
                portrait. Durations a quality restricts are surfaced inline
                so the 8s-only rule is visible BEFORE a failed send. */}
              {!selectedVideoIsPromotional && videoQualityOptions.length > 1 && (
                <div className="relative">
                  <button
                    ref={videoQualityTriggerRef}
                    type="button"
                    onClick={() => {
                      setShowVideoQualityMenu((p) => !p);
                      setShowVideoDurationMenu(false);
                      setShowVideoAspectMenu(false);
                      setShowVideoModelMenu(false);
                    }}
                    className="flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium sm:text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label="Select video quality"
                  >
                    {videoQualityOptions.find((o) => o.id === effectiveVideoResolution)?.label ??
                      effectiveVideoResolution}
                    <ChevronDown className="h-4 w-4" />
                  </button>
                  <AnchoredComposerMenu
                    anchorRef={videoQualityTriggerRef}
                    open={showVideoQualityMenu}
                    label="Video quality"
                    onRequestClose={() => setShowVideoQualityMenu(false)}
                    className="w-52 p-1"
                  >
                    {videoQualityOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setVideoResolution(opt.id);
                          setShowVideoQualityMenu(false);
                        }}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors',
                          effectiveVideoResolution === opt.id
                            ? 'bg-muted text-primary'
                            : 'hover:bg-muted',
                        )}
                      >
                        <span className="flex-1 text-start">{opt.label}</span>
                        {opt.durationSecs && (
                          <span className="shrink-0 text-caption text-muted-foreground">
                            {opt.durationSecs.join('/')}s only
                          </span>
                        )}
                        {effectiveVideoResolution === opt.id && (
                          <Check className="h-4 w-4 shrink-0 text-primary" />
                        )}
                      </button>
                    ))}
                  </AnchoredComposerMenu>
                </div>
              )}
              {!selectedVideoIsPromotional && videoDurationOptions.length > 1 && (
                <div className="relative">
                  <button
                    ref={videoDurationTriggerRef}
                    type="button"
                    onClick={() => {
                      setShowVideoDurationMenu((p) => !p);
                      setShowVideoQualityMenu(false);
                      setShowVideoAspectMenu(false);
                      setShowVideoModelMenu(false);
                    }}
                    className="flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium sm:text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    aria-label="Select video length"
                  >
                    {effectiveVideoDurationSecs}s
                    <ChevronDown className="h-4 w-4" />
                  </button>
                  <AnchoredComposerMenu
                    anchorRef={videoDurationTriggerRef}
                    open={showVideoDurationMenu}
                    label="Video length"
                    onRequestClose={() => setShowVideoDurationMenu(false)}
                    className="w-40 p-1"
                  >
                    {videoDurationOptions.map((secs) => (
                      <button
                        key={secs}
                        type="button"
                        onClick={() => {
                          setVideoDurationChoice(secs);
                          setShowVideoDurationMenu(false);
                        }}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors',
                          effectiveVideoDurationSecs === secs
                            ? 'bg-muted text-primary'
                            : 'hover:bg-muted',
                        )}
                      >
                        <span className="flex-1 text-start">{secs} seconds</span>
                        {effectiveVideoDurationSecs === secs && (
                          <Check className="h-4 w-4 shrink-0 text-primary" />
                        )}
                      </button>
                    ))}
                  </AnchoredComposerMenu>
                </div>
              )}
              {!selectedVideoIsPromotional && videoModelId && (
                <VideoCostEstimate
                  modelId={videoModelId}
                  resolution={effectiveVideoResolution}
                  aspectRatio={effectiveVideoAspectRatio}
                  {...(effectiveVideoDurationSecs !== undefined
                    ? { durationSecs: effectiveVideoDurationSecs }
                    : {})}
                />
              )}
            </div>
          )}

          {/* Video model picker. Mirrors the image picker above and takes the
            place of the text-model ComposerFooter, which is hidden in video
            mode. Before this existed, entering video mode left the TEXT
            selector on screen, so "Describe the video you want" sat beside a
            text model that had no part in the
            generation the send button ran, a stale model label. */}
          {videoMode && (
            <div className="relative shrink-0">
              <button
                ref={videoModelTriggerRef}
                type="button"
                onClick={() => setShowVideoModelMenu((p) => !p)}
                className="flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium sm:text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                aria-label="Select video model"
              >
                {/* Same contract as the image label: the catalog is the only
                  source, so an empty catalog says so instead of naming a
                  model that cannot run. */}
                <span className="max-w-[120px] truncate">
                  {availableVideoModels.find((m) => m.id === videoModelId)?.label ??
                    (!mediaModelsSettled ? 'Checking video models…' : 'No video model available')}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0" />
              </button>
              <AnchoredComposerMenu
                anchorRef={videoModelTriggerRef}
                open={showVideoModelMenu}
                label="Video model"
                onRequestClose={() => setShowVideoModelMenu(false)}
                align="end"
                className={MEDIA_MODEL_MENU_CLASS}
              >
                {availableVideoModels.map((m, index) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-label={m.label}
                    aria-describedby={`video-model-route-${index}`}
                    onClick={() => {
                      setVideoModelId(m.id);
                      setShowVideoModelMenu(false);
                    }}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors',
                      videoModelId === m.id ? 'bg-muted text-primary' : 'hover:bg-muted',
                    )}
                  >
                    <span className="min-w-0 flex-1 text-start">
                      <span className={MEDIA_MODEL_NAME_CLASS}>{m.label}</span>
                      <span
                        id={`video-model-route-${index}`}
                        className="block text-caption text-muted-foreground"
                      >
                        {m.source === 'promotional'
                          ? `Free, ${promotionalMediaIssuer ?? 'provider'} quota`
                          : `Paid, ${m.provider}`}
                      </span>
                    </span>
                    {videoModelId === m.id && <Check className="h-4 w-4 shrink-0 text-primary" />}
                  </button>
                ))}
                {mediaAvailabilityStatus === 'error' && (
                  <button
                    type="button"
                    onClick={retryMediaAvailability}
                    className="w-full rounded-lg px-3 py-2 text-start text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    Retry model availability
                  </button>
                )}
                {promotionalMediaStatus === 'error' && (
                  <button
                    type="button"
                    onClick={retryPromotionalMedia}
                    className="w-full rounded-lg px-3 py-2 text-start text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    Retry free model availability
                  </button>
                )}
                {mediaModelsSettled && availableVideoModels.length === 0 && (
                  <p className="px-3 py-2 text-xs text-muted-foreground">
                    This deployment is not ready for video generation.
                  </p>
                )}
              </AnchoredComposerMenu>
            </div>
          )}
        </div>
      </div>

      {activeTaskRerun && (
        <TaskRerunPanel
          rerun={activeTaskRerun}
          disabled={isTurnActive || composerDisabled}
          onChange={(next) => setComposerToggles({ taskRerun: next })}
        />
      )}
    </div>
  );
};

export const ChatComposerNew = memo(ChatComposerNewComponent, (prev, next) => {
  return (
    prev.onSend === next.onSend &&
    // A conversation switch must re-render: it swaps the draft and decides
    // where a queued follow-up may be delivered.
    prev.conversationId === next.conversationId &&
    prev.isLoading === next.isLoading &&
    prev.awaitingApproval === next.awaitingApproval &&
    prev.question === next.question &&
    prev.isGenerating === next.isGenerating &&
    prev.councilAtWork === next.councilAtWork &&
    prev.unsettledCouncils === next.unsettledCouncils &&
    prev.placeholder === next.placeholder &&
    prev.disabled === next.disabled &&
    prev.prefillText === next.prefillText &&
    prev.onPrefillConsumed === next.onPrefillConsumed &&
    prev.starterRequest === next.starterRequest &&
    prev.draftReplacement === next.draftReplacement &&
    prev.onDraftReplacementApplied === next.onDraftReplacementApplied &&
    prev.onSteerQueuedMessage === next.onSteerQueuedMessage &&
    prev.agentRedirect?.agentName === next.agentRedirect?.agentName &&
    prev.onEditLastMessage === next.onEditLastMessage &&
    prev.suppressAutoFocus === next.suppressAutoFocus &&
    prev.droppedFiles === next.droppedFiles &&
    prev.onDroppedFilesConsumed === next.onDroppedFilesConsumed &&
    prev.attachmentUploadAttempt === next.attachmentUploadAttempt &&
    prev.onRetryAttachmentUpload === next.onRetryAttachmentUpload &&
    prev.onRemoveAttachmentUpload === next.onRemoveAttachmentUpload &&
    prev.resolveAttachmentStaging === next.resolveAttachmentStaging &&
    prev.onTypingChange === next.onTypingChange &&
    prev.onStop === next.onStop &&
    prev.onEnterVoiceMode === next.onEnterVoiceMode &&
    prev.clearSignal === next.clearSignal &&
    prev.emptyState === next.emptyState &&
    prev.showMistakesReminder === next.showMistakesReminder &&
    prev.sendPreviewPresentation === next.sendPreviewPresentation &&
    prev.onUpgradeRequest === next.onUpgradeRequest &&
    prev.fastModeDisabledByWorkspace === next.fastModeDisabledByWorkspace &&
    prev.onModelChange === next.onModelChange &&
    prev.onGenerateImage === next.onGenerateImage &&
    prev.onGenerateVideo === next.onGenerateVideo &&
    prev.freeTrial?.enabled === next.freeTrial?.enabled &&
    prev.freeTrial?.limitReached === next.freeTrial?.limitReached &&
    prev.usageBlock === next.usageBlock &&
    prev.notice === next.notice &&
    prev.projectPicker?.projects === next.projectPicker?.projects &&
    prev.projectPicker?.activeProjectId === next.projectPicker?.activeProjectId &&
    prev.projectPicker?.onSelectProject === next.projectPicker?.onSelectProject &&
    prev.projectPicker?.onCreateProject === next.projectPicker?.onCreateProject &&
    prev.projectId === next.projectId &&
    prev.councilBlockedReason === next.councilBlockedReason &&
    // Once a conversation exists, this handler's presence decides whether the
    // "Temporary chat" control can save.
    prev.onSetTemporaryChat === next.onSetTemporaryChat &&
    prev.onEndTemporaryChat === next.onEndTemporaryChat &&
    prev.chatSlashActions === next.chatSlashActions
  );
});

ChatComposerNew.displayName = 'ChatComposerNew';
